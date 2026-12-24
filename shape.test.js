"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { compare, inspect } = require("./shape.js");
test("ignores same-type value and key order changes", () => {
  assert.deepEqual(compare('{"a":1,"b":"hi"}','{"b":"bye","a":9}'), []);
});
test("reports add/remove/type with nested arrays", () => {
  const r=compare('{"items":[{"id":1}],"page":1}','{"items":[{"id":"1"}],"cursor":"x"}');
  assert.deepEqual(r.map(x=>x.status),["Added","Type changed","Removed"]);
  assert.equal(r[1].path,'$["items"][*]["id"]');
});
test("aggregates array item types independent of ordering and count", () => {
  assert.deepEqual(compare('[1,"a",null,null]','["b",null,2]'), []);
});
test("distinguishes null and object and literal wildcard keys", () => {
  assert.equal(compare('null','{}')[0].status,"Type changed");
  assert.equal(compare('{"*":2}','{"*":null}')[0].path,'$["*"]');
});
test("retains special field names without modifying prototypes", () => {
  assert.equal(compare('{}','{"__proto__":7}')[0].path,'$["__proto__"]');
  assert.equal({}.polluted, undefined);
});
test("rejects invalid or oversized inputs", () => {
  assert.throws(() => inspect('{"oops":}'),/Invalid JSON/);
  assert.throws(() => inspect(" ".repeat(250001)),/characters/);
  assert.throws(() => inspect("[".repeat(52)+"0"+"]".repeat(52)),/deeply/);
});


test("baseline snapshot stores structure but not sample values, and round-trips", () => {
  const engine = require("./shape");
  const input = '{"items":[{"id":112233,"token":"not-a-real-secret"}],"nullable":null}';
  const output = engine.snapshot(engine.inspect(input));
  assert.doesNotMatch(output, /not-a-real-secret|112233/);
  const candidate = '{"items":[{"id":"12"}],"nullable":null}';
  assert.deepEqual(engine.compareShapes(engine.readSnapshot(output), engine.inspect(candidate)),
    engine.compare(input, candidate));
  assert.equal(engine.snapshot(engine.readSnapshot(output)), output);
});

test("baseline reader rejects unknown versions, duplicate paths and incoherent children", () => {
  const engine = require("./shape");
  const blob = (paths, version = 1) => JSON.stringify({format: "api-shape-desk", version, paths});
  for (const bad of [
    blob([[[], ["object"]]], 2),
    blob([[[], ["object"]], [[], ["object"]]]),
    blob([[[], ["array"]], [["id"], ["string"]]]),
    blob([[[], ["object"]], [["items", null], ["number"]]]),
    blob([[[], ["object"]], [["id"], ["function"]]]),
    blob([[[], ["object"]], [["id"], ["number", "number"]]]),
    '{"format":"api-shape-desk","version":1,"paths":[[[],["null"]]],"raw":"do not accept"}',
    "{"
  ]) assert.throws(() => engine.readSnapshot(bad), /valid API Shape Desk baseline/);
});

test("an empty array reveals no item type; optional omission remains an observation", () => {
  const engine = require("./shape");
  const base = engine.readSnapshot(engine.snapshot(engine.inspect('{"items":[{"id":1}],"nickname":"Ace"}')));
  const empty = engine.readSnapshot(engine.snapshot(engine.inspect('{"items":[]}')));
  assert.equal(empty.has('["items",null]'), false);
  assert.deepEqual(engine.compareShapes(base, empty).map(r => r.status), ["Removed", "Removed", "Removed"]);
  assert.deepEqual(engine.compare('{"id":1}', '{"id":2}'), []);
});

test("observation reports retain empty-array descendants without hiding actual omissions", () => {
  const { compareObservations } = require("./shape");
  const left = inspect('{"groups":[{"readings":[{"temp":1}]}],"gone":[1],"flag":null}');
  const right = inspect('{"groups":[{"readings":[]}],"flag":2}');
  const results = compareObservations(left, right);
  assert.deepEqual(results.map(r => [r.path, r.status]), [
    ['$["flag"]', "Type changed"],
    ['$["gone"]', "Only in baseline"],
    ['$["gone"][*]', "Only in baseline"],
    ['$["groups"][*]["readings"][*]', "Unobserved array items"],
    ['$["groups"][*]["readings"][*]["temp"]', "Unobserved array items"]
  ]);
  assert.deepEqual(compareObservations(require("./shape").readSnapshot(require("./shape").snapshot(left)), right), results);
});
