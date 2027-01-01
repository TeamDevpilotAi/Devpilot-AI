const assert = require("node:assert/strict");
const test = require("node:test");
const Project = require("../src/models/Project");
const User = require("../src/models/User");
const { updateEditor, moveLayoutElement } = require("../src/controllers/projectController");

const id = "507f1f77bcf86cd799439011";
const userId = "507f1f77bcf86cd799439099";
const source = '<main><section data-devpilot-container="source-section"><p data-devpilot-element="hero-copy">Hello</p></section><section data-devpilot-container="destination-section"><span data-devpilot-element="destination-copy">World</span></section></main>';
const draftFiles = [
  { path: "frontend/src/main.jsx", content: 'import "./App.jsx";', language: "jsx" },
  { path: "frontend/src/App.jsx", content: source, language: "jsx" },
];

function response() {
  return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}

async function withProject(run, overrides = {}, persona = "technical") {
  const originals = [Project.findOne, Project.findOneAndUpdate, User.findById];
  const project = {
    _id: id, user: userId, generationStatus: "failed", generationError: "Backend checks need attention.",
    updatedAt: new Date(0), generatedFiles: [{ path: "frontend/src/App.jsx", content: "last validated output", language: "jsx" }],
    previewDraftFiles: structuredClone(draftFiles), editorDesign: { pages: {} }, ...overrides,
  };
  const writes = [];
  try {
    Project.findOne = async (filter) => filter.user === userId ? project : null;
    User.findById = () => ({ select: async () => ({ userType: persona }) });
    Project.findOneAndUpdate = async (filter, update, options) => {
      writes.push({ filter, update, options });
      return { ...project, ...update.$set };
    };
    await run(project, writes);
  } finally {
    [Project.findOne, Project.findOneAndUpdate, User.findById] = originals;
  }
}

test("visual edits to a preserved frontend save without promoting generation or replacing validated files", async () => {
  await withProject(async (project, writes) => {
    const savedFiles = structuredClone(project.generatedFiles);
    const design = { pages: { "/services": { elements: { "body>main:nth-of-type(1)>h1:nth-of-type(1)": { content: "Edited heading" } } } } };
    const res = response();
    await updateEditor({ params: { id }, userId, body: { editorDesign: design } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.project.editorDesign, design);
    assert.deepEqual(res.body.project.generatedFiles, savedFiles);
    assert.deepEqual(res.body.project.previewDraftFiles, draftFiles);
    assert.equal(res.body.project.generationStatus, "failed");
    assert.equal(res.body.project.generationError, "Backend checks need attention.");
    assert.deepEqual(writes[0].filter, { _id: id, user: userId, generationStatus: "failed", updatedAt: new Date(0) });
    assert.deepEqual(Object.keys(writes[0].update.$set), ["editorDesign"]);
  }, {}, "designer");
});

test("technical file updates merge into the draft and retain its entrypoint and last validated output", async () => {
  await withProject(async (project, writes) => {
    const validatedFiles = structuredClone(project.generatedFiles);
    const res = response();
    await updateEditor({ params: { id }, userId, body: { generatedFileUpdates: [{ ...draftFiles[1], content: "manually edited source" }] } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.project.generatedFiles, validatedFiles);
    assert.equal(res.body.project.previewDraftFiles[0].content, draftFiles[0].content);
    assert.equal(res.body.project.previewDraftFiles[1].content, "manually edited source");
    assert.ok(writes[0].update.$set.previewDraftUpdatedAt instanceof Date);
    assert.equal(writes[0].update.$set.generatedFiles, undefined);
  });
});

test("preserved frontend edits enforce persona permissions and ownership", async () => {
  for (const [persona, body, expected] of [
    ["non-technical", { editorDesign: { pages: {} } }, 403],
    ["designer", { generatedFileUpdates: [draftFiles[1]] }, 403],
    ["non-technical", { generatedFileUpdates: [draftFiles[1]] }, 403],
  ]) {
    await withProject(async (_project, writes) => {
      const res = response();
      await updateEditor({ params: { id }, userId, body }, res);
      assert.equal(res.statusCode, expected);
      assert.equal(writes.length, 0);
      const otherUser = response();
      await updateEditor({ params: { id }, userId: "other-user", body }, otherUser);
      assert.equal(otherUser.statusCode, 404);
    }, {}, persona);
  }
});

test("running generations and projects without a frontend remain protected", async () => {
  for (const overrides of [{ generationStatus: "generating" }, { previewDraftFiles: [], generatedFiles: [] }]) {
    await withProject(async (_project, writes) => {
      const res = response();
      await updateEditor({ params: { id }, userId, body: { editorDesign: { pages: {} } } }, res);
      assert.equal(res.statusCode, 409);
      assert.equal(writes.length, 0);
    }, overrides);
  }
});

test("a concurrent generation or editor update rejects the stale save", async () => {
  await withProject(async () => {
    Project.findOneAndUpdate = async () => null;
    const res = response();
    await updateEditor({ params: { id }, userId, body: { editorDesign: { pages: {} } } }, res);
    assert.equal(res.statusCode, 409);
  });
});

test("draft edits retain path validation and duplicate-file protections", async () => {
  for (const generatedFileUpdates of [[{ ...draftFiles[1], path: "../unsafe.js" }], [draftFiles[1], draftFiles[1]]]) {
    await withProject(async (_project, writes) => {
      const res = response();
      await updateEditor({ params: { id }, userId, body: { generatedFileUpdates } }, res);
      assert.equal(res.statusCode, 400);
      assert.equal(writes.length, 0);
    });
  }
});

test("layout moves operate on the preserved draft with the same ownership and version guards", async () => {
  const layoutIslands = { version: 1, islands: [
    { containerId: "source-section", sourceFile: "frontend/src/App.jsx", classification: "static-content", layoutMode: "flex", elements: [{ id: "hero-copy", tag: "p" }] },
    { containerId: "destination-section", sourceFile: "frontend/src/App.jsx", classification: "static-content", layoutMode: "grid-auto", elements: [{ id: "destination-copy", tag: "span" }] },
  ] };
  await withProject(async (_project, writes) => {
    const res = response();
    await moveLayoutElement({ params: { id }, userId, body: { pagePath: "/", transaction: { version: 1, mode: "cross-container-move", elementId: "hero-copy", sourceContainerId: "source-section", destinationContainerId: "destination-section", sourceIndex: 0, destinationIndex: 1 } } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(writes[0].filter.generationStatus, "failed");
    assert.equal(writes[0].update.$set.generatedFiles, undefined);
    assert.ok(writes[0].update.$set.previewDraftFiles.some((file) => file.path === "frontend/src/App.jsx" && file.content !== source));
  }, { layoutIslands }, "designer");
});
