const express = require("express");

const {
  createProject,
  getProjects,
  getProject,
  updateEditor,
  moveLayoutElement,
  updateProject,
  deleteProject,
  generateProjectForUser,
  exportProject,
  getProjectConversation,
  getProjectGenerationRuns,
  getProjectGenerationProgress,
  followUpProject,
  cancelProjectGeneration,
} = require("../controllers/projectController");

const router = express.Router();

router.post("/", createProject);
router.get("/", getProjects);
router.get("/:id", getProject);
router.patch("/:id/editor", updateEditor);
router.post("/:id/editor/layout-move", moveLayoutElement);
router.get("/:id/export", exportProject);
router.get("/:id/conversation", getProjectConversation);
router.get("/:id/generation-runs", getProjectGenerationRuns);
router.get("/:id/generation-progress", getProjectGenerationProgress);
router.post("/:id/follow-up", followUpProject);
router.post("/:id/cancel-generation", cancelProjectGeneration);
router.post("/:id/generate", generateProjectForUser);
router.patch("/:id", updateProject);
router.delete("/:id", deleteProject);

module.exports = router;
