import { test, expect } from '@playwright/test'
import { createRequire } from 'node:module'
import { Writable } from 'node:stream'
import { readFile } from 'node:fs/promises'
import { inflateRawSync } from 'node:zlib'

const require = createRequire(import.meta.url)
const Project = require('../../backend/src/models/Project')
const { exportProject } = require('../../backend/src/controllers/projectController')
const projectId = '507f1f77bcf86cd799439011'
const owner = '507f1f77bcf86cd799439099'
const user = { id: owner, email: 'export@example.test', userType: 'technical', subscription: { plan: 'free' } }

function makeProject() {
  return {
    _id: projectId, user: owner, projectName: 'Saved draft export', generationStatus: 'failed', generatedFiles: [],
    previewDraftFiles: [
      { path: 'frontend/package.json', content: '{"name":"saved-draft"}', language: 'json' },
      { path: 'frontend/index.html', content: '<html><body><div id="root"></div></body></html>', language: 'html' },
      { path: 'frontend/src/main.jsx', content: 'import "./App.jsx";', language: 'jsx' },
      { path: 'frontend/src/App.jsx', content: 'export default function App(){return <h1>Draft source</h1>}', language: 'jsx' },
    ],
    editorDesign: { pages: { '/services': { elements: { 'body>div:nth-of-type(1)>h1:nth-of-type(1)': { content: 'Saved editor heading' } } } } },
  }
}

async function makeArchive(project) {
  const before = structuredClone(project)
  const originalFindOne = Project.findOne
  const chunks = []
  const res = new Writable({ write(chunk, _encoding, next) { chunks.push(Buffer.from(chunk)); next() } })
  res.status = (code) => { expect(code).toBe(200); return res }
  res.set = (headers) => { expect(headers['Content-Type']).toBe('application/zip'); return res }
  res.json = (body) => { throw new Error(`Export rejected the fixture: ${body.message}`) }
  Project.findOne = async (query) => {
    expect(query).toEqual({ _id: projectId, user: owner })
    return project
  }
  try {
    await exportProject({ params: { id: projectId }, userId: owner }, res)
    expect(project).toEqual(before)
    return Buffer.concat(chunks)
  } finally {
    Project.findOne = originalFindOne
  }
}

function zipFiles(buffer) {
  const files = new Map()
  let offset = buffer.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))
  while (offset >= 0 && offset + 46 <= buffer.length && buffer.readUInt32LE(offset) === 0x02014b50) {
    const method = buffer.readUInt16LE(offset + 10)
    const size = buffer.readUInt32LE(offset + 20)
    const nameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const localOffset = buffer.readUInt32LE(offset + 42)
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8')
    const dataStart = localOffset + 30 + buffer.readUInt16LE(localOffset + 26) + buffer.readUInt16LE(localOffset + 28)
    const data = buffer.subarray(dataStart, dataStart + size)
    files.set(name, (method === 8 ? inflateRawSync(data) : data).toString('utf8'))
    offset += 46 + nameLength + extraLength + commentLength
  }
  return files
}

async function installProject(page, project, archive) {
  await page.addInitScript((user) => {
    if (window.top !== window) return
    localStorage.setItem('token', 'export-test-token')
    localStorage.setItem('user', JSON.stringify(user))
  }, user)
  await page.route('**/api/**', (route) => {
    const pathname = new URL(route.request().url()).pathname
    if (pathname === `/api/projects/${projectId}/export`) {
      expect(route.request().headers().authorization).toBe('Bearer export-test-token')
      return route.fulfill({ contentType: 'application/zip', body: archive })
    }
    const body = pathname === '/api/auth/me' ? { user }
      : pathname === '/api/projects' ? { projects: [project] }
        : pathname === `/api/projects/${projectId}` ? { project }
          : { success: true, subscription: user.subscription }
    return route.fulfill({ json: body })
  })
}

function checkArchive(files, project) {
  expect(files.get('frontend/src/App.jsx')).toBe(project.previewDraftFiles[3].content)
  expect(files.get('frontend/src/main.jsx')).toBe(project.previewDraftFiles[2].content)
  expect(files.get('frontend/index.html')).toContain('devpilot-editor-design.js')
  expect(JSON.parse(files.get('frontend/public/devpilot-editor-design.json'))).toEqual(project.editorDesign)
}

test('Export counts the saved draft and downloads its source with the latest editor changes', async ({ page }) => {
  const project = makeProject()
  await installProject(page, project, await makeArchive(project))
  await page.goto(`/projects/${projectId}/export?path=%2Fservices`)
  await expect(page.getByText('Frontend ready', { exact: true })).toBeVisible()
  await expect(page.getByText('Files', { exact: true }).locator('..').getByText('4', { exact: true })).toBeVisible()
  await expect(page.getByText('No saved project files are available to export yet.', { exact: true })).toHaveCount(0)
  const button = page.getByRole('button', { name: 'Download ZIP', exact: true })
  await expect(button).toBeEnabled()
  const downloading = page.waitForEvent('download')
  await button.click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('Saved draft export.zip')
  checkArchive(zipFiles(await readFile(await download.path())), project)
  await expect(page.getByText('Project exported successfully. You can download it again.', { exact: true })).toBeVisible()
})

test('the project-card export action downloads the same saved draft archive', async ({ page }) => {
  const project = makeProject()
  await installProject(page, project, await makeArchive(project))
  await page.goto('/dashboard/projects')
  await page.getByRole('button', { name: `More actions for ${project.projectName}`, exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: 'Export ZIP', exact: true }).click()
  checkArchive(zipFiles(await readFile(await (await downloading).path())), project)
})

test('Export stays disabled when neither completed files nor a saved draft exists', async ({ page }) => {
  await installProject(page, { ...makeProject(), previewDraftFiles: [] }, null)
  await page.goto(`/projects/${projectId}/export`)
  await expect(page.getByText('No saved project files are available to export yet.', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download ZIP', exact: true })).toBeDisabled()
})
