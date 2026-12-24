// The IFC reader picks its WASM loader by environment: Node only when it really is Node. A Web Worker (no window, no document) must take
// the browser path — regression of 77-01, found with Plan 2030 B2. The real worker run is tests/e2e/ifc-worker-69-21.spec.js.
import { it } from "node:test";
import assert from "node:assert/strict";
import { istNode } from "@ifc/lib/ifcImport.js";

it("Web Worker and page are not Node, Node is, an Electron renderer is not", () => {
  assert.equal(istNode({ self: {}, importScripts() {} }), false);
  assert.equal(istNode({ window: {}, document: {} }), false);
  assert.equal(istNode({ process: { versions: { node: "26" }, type: "renderer" } }), false);
  assert.equal(istNode(), true);
});
