import { test, expect } from '@playwright/test'
import { buildSmokeProject } from './previewSmokeSupport.js'

const user = { id: 'preview-user', email: 'preview@example.test', userType: 'technical', subscription: { plan: 'free' } }
const projectId = 'preview-smoke-project'

test.describe.configure({ mode: 'serial' })

async function installProject(page, project, { allowEditorSaves = false } = {}) {
  const writes = []
  await page.addInitScript((user) => {
    if (window.top !== window) return
    localStorage.setItem('token', 'preview-test-token')
    localStorage.setItem('user', JSON.stringify(user))
    sessionStorage.setItem('devpilot-current-project-id', 'preview-smoke-project')
  }, user)
  await page.route('**/api/**', (route) => {
    const pathname = new URL(route.request().url()).pathname
    if (route.request().method() !== 'GET') {
      writes.push(pathname)
      if (allowEditorSaves && pathname === `/api/projects/${projectId}/editor` && route.request().method() === 'PATCH') {
        const changes = route.request().postDataJSON()
        project.editorDesign = changes.editorDesign
        return route.fulfill({ status: 200, json: { success: true, project } })
      }
      return route.fulfill({ status: 409, json: { message: 'This preview test must not change the project.' } })
    }
    const body = pathname === `/api/projects/${projectId}` ? { project }
      : pathname.endsWith('/conversation') ? { messages: [] }
        : pathname.endsWith('/generation-runs') ? { runs: [] }
          : pathname === '/api/auth/me' ? { user }
            : { success: true, subscription: user.subscription }
    return route.fulfill({ status: 200, json: body })
  })
  await page.route('https://esm.sh/**', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'export default {}; export const jsx = undefined; export const jsxs = undefined; export const Fragment = Symbol.for("react.fragment");',
  }))
  return writes
}

for (const scenario of ['failed-draft', 'running-draft', 'failed-saved-output', 'completed']) {
  test(`${scenario} shows the same saved preview in Workspace, Preview and Edit`, async ({ page }) => {
    test.setTimeout(90_000)
    const project = buildSmokeProject()
    if (scenario.endsWith('-draft')) {
      project.previewDraftFiles = project.generatedFiles
      project.generatedFiles = []
    }
    project.generationStatus = scenario === 'completed' ? 'completed' : scenario === 'running-draft' ? 'generating' : 'failed'
    if (project.generationStatus === 'generating') project.generationStartedAt = new Date().toISOString()
    const before = structuredClone(project)
    const writes = await installProject(page, project)

    for (const route of ['workspace', 'preview', 'edit']) {
      await page.goto(`/${route}?project=${projectId}&path=%2F`)
      const iframe = page.locator('iframe[title="Isolated generated application preview"], iframe[title="Editable isolated generated application"]')
      await expect(iframe).toBeVisible({ timeout: 30_000 })
      await expect(iframe.contentFrame().getByRole('heading', { name: 'Preview smoke fixture' })).toBeVisible({ timeout: 30_000 })
      await expect(page.getByText('Preview compilation failed', { exact: true })).toHaveCount(0)
      await expect(page.getByText('This project has no completed output yet', { exact: true })).toHaveCount(0)

      if (route !== 'workspace' && scenario !== 'completed') {
        await expect(page.getByRole('status').filter({ hasText: /frontend.*ready/ })).toBeVisible()
      }
      if (route === 'preview' && scenario !== 'completed') {
        await expect(page.getByText('Frontend ready', { exact: true })).toBeVisible()
        await expect(page.getByText('Failed', { exact: true })).toHaveCount(0)
      }
      if (route === 'edit') {
        await expect(page.getByRole('button', { name: 'Save Changes', exact: true })).toBeDisabled()
        if (scenario === 'running-draft') {
          await expect(page.getByRole('status').filter({ hasText: 'Unsaved changes' })).toHaveCount(0)
          await expect(page.getByText('Manual editing is paused while generation is active.', { exact: false }).first()).toBeVisible()
        }
      }
    }
    expect(writes).toEqual([])
    expect(project).toEqual(before)
  })
}

test('Preview keeps the unavailable state when no saved files exist', async ({ page }) => {
  await installProject(page, { _id: projectId, projectName: 'Empty project', generationStatus: 'failed', generatedFiles: [], previewDraftFiles: [] })
  await page.goto(`/preview?project=${projectId}`)
  await expect(page.getByRole('heading', { name: 'This project has no completed output yet' })).toBeVisible()
  await expect(page.locator('iframe[title="Isolated generated application preview"]')).toHaveCount(0)
})

test('a preserved frontend supports inline text editing, save and reload on a nested page', async ({ page }) => {
  const project = buildSmokeProject()
  project.generationStatus = 'failed'
  project.generationError = 'Stage 4: backend integration checks need attention.'
  project.previewDraftFiles = project.generatedFiles
  project.generatedFiles = []
  const originalFiles = structuredClone(project.previewDraftFiles)
  const writes = await installProject(page, project, { allowEditorSaves: true })
  await page.goto(`/edit?project=${projectId}&path=%2Fservices`)
  const iframe = page.frameLocator('iframe[title="Editable isolated generated application"]')
  const heading = iframe.getByRole('heading', { name: 'Preview smoke fixture' })
  await expect(heading).toBeVisible({ timeout: 30_000 })
  await heading.dblclick()
  await expect(heading).toHaveAttribute('contenteditable', 'true')
  await heading.fill('Edited services heading')
  await page.getByRole('heading', { name: 'AI project changes' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Unsaved changes' })).toBeVisible()
  const save = page.getByRole('button', { name: 'Save Changes', exact: true })
  await expect(save).toBeEnabled()
  await save.click()
  await expect(save).toBeDisabled()
  await expect(page.getByRole('status').filter({ hasText: 'Saved', hasNotText: 'Unsaved' })).toBeVisible()
  await page.reload()
  await expect(iframe.getByRole('heading', { name: 'Edited services heading' })).toBeVisible({ timeout: 30_000 })
  expect(project.editorDesign.pages['/services'].elements).toEqual(expect.objectContaining({
    [Object.keys(project.editorDesign.pages['/services'].elements)[0]]: expect.objectContaining({ content: 'Edited services heading' }),
  }))
  expect(project.previewDraftFiles).toEqual(originalFiles)
  expect(project.generatedFiles).toEqual([])
  expect(project.generationStatus).toBe('failed')
  expect(writes).toEqual([`/api/projects/${projectId}/editor`])
})

test('Generation shows frontend readiness and separates unresolved checks from the available output', async ({ page }) => {
  const project = buildSmokeProject()
  project.generationStatus = 'failed'
  project.generationError = 'BACKEND_REQUIRED_CAPABILITY_INCONCLUSIVE: backend integration.'
  project.previewDraftFiles = project.generatedFiles
  project.generatedFiles = []
  await installProject(page, project)
  await page.goto('/generation')
  await expect(page.getByRole('heading', { name: 'Your frontend is ready' })).toBeVisible()
  await expect(page.getByText('Frontend ready', { exact: true })).toBeVisible()
  await expect(page.getByText('Failed', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Preview Project', exact: true })).toBeVisible()
  await expect(page.getByText(project.generationError, { exact: true })).toBeHidden()
  await page.getByText('Validation details', { exact: true }).click()
  await expect(page.getByText(project.generationError, { exact: true })).toBeVisible()
})

test('a terminal validation result refreshes the saved frontend without requiring a page reload', async ({ page }) => {
  const project = buildSmokeProject()
  const frontendFiles = project.generatedFiles
  project.generatedFiles = []
  project.generationStatus = 'generating'
  await installProject(page, project)
  await page.route(`**/api/projects/${projectId}/generation-progress`, (route) => {
    project.previewDraftFiles = frontendFiles
    project.generationStatus = 'failed'
    project.generationError = 'Final backend checks need attention.'
    return route.fulfill({ json: { active: false, generationStatus: 'failed', generationError: project.generationError } })
  })
  await page.goto('/generation')
  await expect(page.getByRole('heading', { name: 'Your frontend is ready' })).toBeVisible()
  await expect(page.getByText('Frontend ready', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Preview Project', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Generated Files', exact: true })).toBeVisible()
})
