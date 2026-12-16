"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const ShapeDesk = require("./shape");

function session() {
  const nodes = new Map(), options = ["all", "added", "removed", "type"];
  const texts = ["All", "Added", "Removed", "Type changes"];
  const node = () => ({
    dataset: {}, value: "", textContent: "", attrs: {}, children: [], listeners: {},
    setAttribute(key, value) { this.attrs[key] = value; },
    removeAttribute(key) { delete this.attrs[key]; },
    addEventListener(name, run) { this.listeners[name] = run; },
    fire(name) { this.listeners[name](); },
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
  vm.runInNewContext(fs.readFileSync(require.resolve("./app"), "utf8"), {
    ShapeDesk,
    document: { getElementById: by, createElement: node, createDocumentFragment: node, createTextNode: s => s }
  });
  return { by, controls, rows: () => by("changes").children[0]?.children ?? [] };
}

test("demo groups all change types and marks the selected option", () => {
  const { by, controls, rows } = session();
  by("demo").fire("click");
  assert.equal(rows().length, 3);
  for (const i of [1, 2, 3]) {
    controls[i].fire("click");
    assert.equal(rows().length, 1);
    assert.equal(controls[i].attrs["aria-pressed"], "true");
    assert.equal(controls[0].attrs["aria-pressed"], "false");
    assert.equal(controls[i].span.textContent, 1);
  }
  assert.match(rows()[0].children[1], /id.*number → string/);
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
