import assert from 'node:assert/strict'
import test from 'node:test'
import { findGeneratedFrontendEntryPoint, normalizeGeneratedProjectFiles } from '../src/services/generatedProjectFiles.js'
import { canEditProjectPreview, getPreviewProjectFromResponse, getProjectDisplayStatus, getProjectPreviewFiles, getProjectPreviewNotice, getProjectStatusLabel, PREVIEW_PROJECT_ID_KEY, resolvePreviewProjectId } from '../src/services/previewProjectState.js'
import { getWorkspaceGenerationState, getWorkspacePreviewFiles } from '../src/pages/Workspace/workspaceState.js'

const savedFiles = [
  { path: 'frontend/src/main.jsx', content: 'import "./App.jsx"', language: 'jsx' },
  { path: 'frontend/src/App.jsx', content: 'export default function App() { return <main>Saved preview</main> }', language: 'jsx' },
]

test('a failed or running generation retains the same draft preview on every page', () => {
  for (const generationStatus of ['failed', 'generating']) {
    const project = { generationStatus, generatedFiles: [], previewDraftFiles: savedFiles }
    const before = structuredClone(project)
    const files = getProjectPreviewFiles(project)
    assert.deepEqual(files, getWorkspacePreviewFiles(project))
    assert.equal(findGeneratedFrontendEntryPoint(normalizeGeneratedProjectFiles(files)), 'src/main.jsx')
    assert.equal(getWorkspaceGenerationState(project), generationStatus === 'failed' ? 'preserved' : 'generating')
    assert.match(getProjectPreviewNotice(project), /frontend preview is ready/)
    assert.equal(canEditProjectPreview(project), generationStatus !== 'generating')
    assert.equal(getProjectDisplayStatus(project), 'frontend-ready')
    assert.equal(getProjectStatusLabel(project), 'Frontend ready')
    assert.deepEqual(project, before)
  }
})

test('the current draft takes precedence over older completed output', () => {
  const project = { generationStatus: 'failed', generatedFiles: [{ ...savedFiles[0], content: 'old output' }], previewDraftFiles: savedFiles }
  assert.deepEqual(getProjectPreviewFiles(project), savedFiles)
})

test('last saved output remains viewable after a failed attempt without a draft', () => {
  const project = { generationStatus: 'failed', generatedFiles: savedFiles }
  assert.deepEqual(getProjectPreviewFiles(project), savedFiles)
  assert.match(getProjectPreviewNotice(project), /saved frontend is ready/)
  assert.equal(canEditProjectPreview(project), true)
})

test('completed output keeps manual editing available without a draft notice', () => {
  const project = { generationStatus: 'completed', generatedFiles: savedFiles }
  assert.deepEqual(getProjectPreviewFiles(project), savedFiles)
  assert.equal(getProjectPreviewNotice(project), '')
  assert.equal(canEditProjectPreview(project), true)
})

test('empty or malformed drafts fall back to saved output and empty projects stay empty', () => {
  for (const previewDraftFiles of [undefined, [], [null, { path: 'bad.jsx' }, { path: '', content: 'invalid' }]]) {
    assert.deepEqual(getProjectPreviewFiles({ generatedFiles: savedFiles, previewDraftFiles }), savedFiles)
  }
  assert.deepEqual(getProjectPreviewFiles(null), [])
  assert.deepEqual(getProjectPreviewFiles({ generationStatus: 'failed', generatedFiles: [] }), [])
  assert.equal(getProjectPreviewNotice({ generationStatus: 'failed' }), '')
  assert.equal(getProjectDisplayStatus({ generationStatus: 'failed' }), 'failed')
  assert.equal(canEditProjectPreview({ generationStatus: 'failed' }), false)
})

test('backend-only files do not claim frontend readiness or unlock manual editing', () => {
  const project = { generationStatus: 'failed', generatedFiles: [{ path: 'backend/src/server.js', content: 'server', language: 'js' }] }
  assert.equal(getProjectDisplayStatus(project), 'failed')
  assert.equal(canEditProjectPreview(project), false)
  assert.equal(getProjectPreviewNotice(project), '')
})

test('saved preview resolution prefers the project query parameter and falls back to session storage', () => {
  const storage = { getItem: (key) => key === PREVIEW_PROJECT_ID_KEY ? 'saved-project' : null }
  assert.equal(resolvePreviewProjectId(new URLSearchParams('project=query-project'), storage), 'query-project')
  assert.equal(resolvePreviewProjectId(new URLSearchParams(), storage), 'saved-project')
  assert.equal(resolvePreviewProjectId(new URLSearchParams(), { getItem: () => null }), null)
})

test('saved project response is unwrapped without mutating its generated files', () => {
  const generatedFiles = [
    { path: 'frontend/src/main.jsx', language: 'jsx', content: 'import App from "./App.jsx"; <App />' },
    { path: 'frontend/src/App.jsx', language: 'jsx', content: 'export default function App(){return <main />}' },
  ]
  const response = { data: { project: { generationStatus: 'completed', generatedFiles } } }
  const project = getPreviewProjectFromResponse(response)
  assert.strictEqual(project.generatedFiles, generatedFiles)
  assert.deepEqual(generatedFiles.map((file) => file.content), ['import App from "./App.jsx"; <App />', 'export default function App(){return <main />}'])
})

test('saved generated files enter the same normalization and entrypoint path used by preview bundling', () => {
  const normalized = normalizeGeneratedProjectFiles([
    { path: 'frontend/src/main.jsx', language: 'jsx', content: 'import App from "./App.jsx"; <App />' },
    { path: 'frontend/src/App.jsx', language: 'jsx', content: 'export default function App(){return <main />}' },
    { path: 'frontend/src/index.css', language: 'css', content: '.page { display: grid; }' },
    { path: 'frontend/index.html', language: 'html', content: '<div id="root"></div>' },
  ])
  assert.equal(findGeneratedFrontendEntryPoint(normalized), 'src/main.jsx')
  assert.equal(normalized.get('src/App.jsx').content.includes('function App'), true)
  assert.equal(normalized.get('src/index.css').content, '.page { display: grid; }')
})
