import { findGeneratedFrontendEntryPoint, normalizeGeneratedProjectFiles } from './generatedProjectFiles.js'

export const PREVIEW_PROJECT_ID_KEY = 'devpilot-current-project-id'

export function getProjectSourceFiles(files) {
  if (!Array.isArray(files)) return []
  return files.filter((file) => typeof file?.path === 'string' && file.path.trim() && typeof file?.content === 'string')
}

export function getProjectPreviewFiles(project) {
  const draftFiles = getProjectSourceFiles(project?.previewDraftFiles)
  return draftFiles.length ? draftFiles : getProjectSourceFiles(project?.generatedFiles)
}

export function canEditProjectPreview(project) {
  return project?.generationStatus === 'completed'
    || (project?.generationStatus === 'failed' && hasProjectFrontend(project))
}

export function hasProjectFrontend(project) {
  try {
    const files = normalizeGeneratedProjectFiles(getProjectPreviewFiles(project))
    const entry = findGeneratedFrontendEntryPoint(files)
    return Boolean(entry && files.get(entry)?.content.trim())
  } catch {
    return false
  }
}

export function getProjectDisplayStatus(project) {
  const status = project?.generationStatus || 'draft'
  return status !== 'completed' && hasProjectFrontend(project) ? 'frontend-ready' : status
}

export function getProjectStatusLabel(project) {
  const status = getProjectDisplayStatus(project)
  return status === 'frontend-ready' ? 'Frontend ready'
    : status === 'completed' ? 'Generation completed'
      : status.charAt(0).toUpperCase() + status.slice(1)
}

export function getProjectPreviewNotice(project) {
  if (!hasProjectFrontend(project)) return ''
  if (getProjectSourceFiles(project?.previewDraftFiles).length) {
    return project?.generationStatus === 'generating'
      ? 'Your frontend preview is ready. Final checks are still running.'
      : 'Your frontend preview is ready to use and edit. Some final checks need attention.'
  }
  if (getProjectPreviewFiles(project).length && project?.generationStatus !== 'completed') {
    return project?.generationStatus === 'generating'
      ? 'Your saved frontend preview is ready. Editing will be available when generation stops.'
      : 'Your saved frontend is ready to use and edit. The latest generation has checks to review.'
  }
  return ''
}

export function resolvePreviewProjectId(searchParams, storage) {
  const queryProjectId = searchParams?.get?.('project')
  return queryProjectId || storage?.getItem?.(PREVIEW_PROJECT_ID_KEY) || null
}

export function getPreviewProjectFromResponse(data) {
  return data?.project || data?.data?.project || data?.data || null
}
