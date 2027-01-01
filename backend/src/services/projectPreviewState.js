const { validateGeneratedPath } = require("../generation/validators/pathValidator");

function getProjectPreviewFileField(project) {
  return Array.isArray(project?.previewDraftFiles) && project.previewDraftFiles.some(
    (file) => typeof file?.path === "string" && file.path.trim() && typeof file.content === "string",
  ) ? "previewDraftFiles" : "generatedFiles";
}

function canEditProjectPreview(project) {
  if (project?.generationStatus === "completed") return true;
  if (project?.generationStatus !== "failed") return false;
  const files = project[getProjectPreviewFileField(project)];
  return Array.isArray(files) && files.some((file) => {
    const checked = validateGeneratedPath(file?.path);
    return checked.valid && typeof file?.content === "string" && file.content.trim()
      && /^(?:frontend\/)?(?:src\/(?:main|index|client|entry)|index)\.[jt]sx?$/i.test(checked.normalizedPath);
  });
}

module.exports = { canEditProjectPreview, getProjectPreviewFileField };
