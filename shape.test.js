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
