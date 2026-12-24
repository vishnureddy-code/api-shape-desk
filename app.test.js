"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const ShapeDesk = require("./shape");

function session() {
  const nodes = new Map(), options = ["all", "added", "removed", "type", "unobserved"];
  const texts = ["All", "Candidate only", "Baseline only", "Type changes", "Unobserved"];
  const node = () => ({
    dataset: {}, value: "", textContent: "", attrs: {}, children: [], listeners: {},
    setAttribute(key, value) { this.attrs[key] = value; },
    removeAttribute(key) { delete this.attrs[key]; },
    addEventListener(name, run) { this.listeners[name] = run; },
    fire(name) { return this.listeners[name](); },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    focus() { this.focused = true; }
  });
  const by = id => {
    if (!nodes.has(id)) nodes.set(id, node());
    return nodes.get(id);
  };
  const controls = options.map((kind, i) => Object.assign(node(), {
    dataset: { kind }, firstChild: { textContent: texts[i] }, span: node(),
    querySelector() { return this.span; }
  }));
  by("change-filters").querySelectorAll = () => controls;
  let fileBlob, revoked;
  const downloads = [];
  vm.runInNewContext(fs.readFileSync(require.resolve("./app"), "utf8"), {
    ShapeDesk, Blob, setTimeout: fn => fn(),
    URL: { createObjectURL(blob) { fileBlob = blob; return "blob:mock"; }, revokeObjectURL(ref) { revoked = ref; } },
    document: { body: node(), getElementById: by,
      createElement: tag => Object.assign(node(), { click() { downloads.push([tag, this.href, this.download]); }, remove() {} }),
      createDocumentFragment: node, createTextNode: s => s }
  });
  return { by, controls, downloads, exported: () => fileBlob, released: () => revoked, rows: () => by("changes").children[0]?.children ?? [] };
}

test("demo groups all change types and marks the selected option", () => {
  const { by, controls, rows } = session();
  by("demo").fire("click");
  assert.equal(rows().length, 5);
  for (const i of [1, 2, 3]) {
    controls[i].fire("click");
    assert.equal(rows().length, 1);
    assert.equal(controls[i].attrs["aria-pressed"], "true");
    assert.equal(controls[0].attrs["aria-pressed"], "false");
    assert.equal(controls[i].span.textContent, 1);
  }
  assert.match(rows()[0].children[1], /sensorId.*number → string/);
  controls[4].fire("click");
  assert.equal(rows().length, 2);
  assert.equal(controls[4].attrs["aria-pressed"], "true");
  assert.equal(controls[4].span.textContent, 2);
  assert.ok(rows().every(row => row.children[0].textContent === "Unobserved array items"));
  assert.match(rows()[1].children[1], /temperatureC.*number → not observed/);
});

test("filters find matches outside the first 200 rows", () => {
  const { by, controls, rows } = session();
  by("baseline").value = '{"zzz":true}';
  by("candidate").value = JSON.stringify(Object.fromEntries(Array.from({ length: 220 }, (_, i) => ["a" + i, 1])));
  by("compare").fire("click");
  assert.equal(rows().length, 200);
  assert.match(by("view-status").textContent, /200 of 221/);
  controls[2].fire("click");
  assert.match(rows()[0].children[1], /zzz/);
  controls[3].fire("click");
  assert.equal(rows().length, 0);
  assert.equal(by("view-status").textContent, "No changes of this type.");
});

test("invalid input, edits, and identical shapes clear stale filters", () => {
  const { by, controls } = session();
  by("demo").fire("click");
  controls[2].fire("click");
  by("baseline").value = "unparseable";
  by("baseline").fire("input");
  assert.equal(by("change-filters").hidden, true);
  by("compare").fire("click");
  assert.equal(by("baseline").attrs["aria-invalid"], "true");
  assert.equal(by("baseline").focused, true);
  by("baseline").value = by("candidate").value;
  by("compare").fire("click");
  assert.equal(by("baseline").attrs["aria-describedby"], undefined);
  assert.equal(by("change-filters").hidden, true);
  by("demo").fire("click");
  assert.equal(controls[0].attrs["aria-pressed"], "true");
});


test("imported baseline compares without retaining sample values or stale results", async () => {
  const { by, rows } = session();
  const shape = ShapeDesk.snapshot(ShapeDesk.inspect('{"item":42}'));
  by("baseline-file").files = [{ size: shape.length, text: async () => shape }];
  await by("baseline-file").fire("change");
  assert.equal(by("baseline").readOnly, true);
  assert.equal(by("baseline").value, "");
  by("candidate").value = '{"item":"next"}';
  by("compare").fire("click");
  assert.equal(rows().length, 1);
  assert.match(rows()[0].children[1], /item.*number → string/);
  by("forget-baseline").fire("click");
  assert.equal(by("baseline").readOnly, false);
  assert.equal(rows().length, 0);
});

test("invalid file preserves pasted samples, and Clear cancels a pending import", async () => {
  const { by } = session();
  by("baseline").value = '{"item":1}';
  by("baseline-file").files = [{ size: 2, text: async () => '[]' }];
  await by("baseline-file").fire("change");
  assert.equal(by("baseline").value, '{"item":1}');
  assert.match(by("baseline-status").textContent, /valid API Shape Desk baseline/);
  let finish;
  by("baseline-file").files = [{ size: 100, text: () => new Promise(resolve => { finish = resolve; }) }];
  const pending = by("baseline-file").fire("change");
  by("clear").fire("click");
  finish(ShapeDesk.snapshot(ShapeDesk.inspect('{"item":1}')));
  await pending;
  assert.equal(by("baseline").readOnly, false);
  assert.equal(by("baseline-status").textContent, "");
});


test("Download shape creates a reusable JSON file without sample values", async () => {
  const { by, downloads, exported, released } = session();
  by("baseline").value = '{"item":"do not export this value"}';
  by("save-baseline").fire("click");
  assert.deepEqual(downloads, [["a", "blob:mock", "api-shape-baseline.json"]]);
  assert.equal(exported().type, "application/json");
  const output = await exported().text();
  assert.doesNotMatch(output, /do not export/);
  assert.equal(ShapeDesk.readSnapshot(output).get('["item"]').types.has("string"), true);
  assert.equal(released(), "blob:mock");
});

test("browser telemetry demo matches terminal fixture observations", () => {
  const { by, rows } = session();
  by("demo").fire("click");
  const before = JSON.parse(fs.readFileSync(require.resolve("./examples/telemetry-before.json"), "utf8"));
  const after = JSON.parse(fs.readFileSync(require.resolve("./examples/telemetry-after.json"), "utf8"));
  assert.deepEqual(JSON.parse(by("baseline").value), before);
  assert.deepEqual(JSON.parse(by("candidate").value), after);
  const expected = ShapeDesk.compareObservations(ShapeDesk.inspect(JSON.stringify(before)), ShapeDesk.inspect(JSON.stringify(after)));
  assert.equal(rows().length, expected.length);
  for (const [i, row] of rows().entries()) {
    assert.equal(row.children[0].textContent, expected[i].status);
    assert.ok(row.children[1].startsWith(expected[i].path + " · "));
  }
});
