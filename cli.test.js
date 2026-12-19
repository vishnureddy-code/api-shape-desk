"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { inspect, snapshot } = require("./shape");
const cli = join(__dirname, "cli.js");

function command(...args) {
  return spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", timeout: 5000 });
}

function files(t, left, right) {
  const dir = mkdtempSync(join(tmpdir(), "shape-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pair = [join(dir, "left.json"), join(dir, "right.json")];
  writeFileSync(pair[0], left);
  writeFileSync(pair[1], right);
  return pair;
}

test("fictional demo distinguishes empty arrays, optional omissions, and type changes", () => {
  const r = command("--json", join(__dirname, "examples/telemetry-before.json"), join(__dirname, "examples/telemetry-after.json"));
  assert.equal(r.status, 0);
  assert.equal(r.stderr, "");
  const data = JSON.parse(r.stdout);
  assert.equal(data.version, 1);
  assert.equal(data.mode, "sample");
  assert.deepEqual(data.changes.map(row => [row.path, row.status]), [
    ['$["batteryPct"]', "Only in candidate"],
    ['$["nickname"]', "Only in baseline"],
    ['$["readings"][*]', "Unobserved array items"],
    ['$["readings"][*]["temperatureC"]', "Unobserved array items"],
    ['$["sensorId"]', "Type changed"]
  ]);
  assert.match(r.stdout, /"before":"number","after":"string"/);
  assert.doesNotMatch(r.stdout, /24\.2|Demo|78/);
});

test("value-only edits produce no changes, including a BOM and reordered keys", t => {
  const r = command("--json", ...files(t, '\uFEFF{"id":1,"ok":false}', '{"ok":true,"id":2}'));
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout).changes, []);
});

test("null stays distinct from missing; a removed array is not an empty observed array", t => {
  const r = command(...files(t, '{"a":[3],"n":null}', '{"n":2}'));
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Only in baseline: \$\["a"\]\[\*\]/);
  assert.match(r.stdout, /Type changed: \$\["n"\] \(null -> number\)/);
  assert.doesNotMatch(r.stdout, /Unobserved array items/);
});

test("reads version 1 baselines and rejects invalid ones without outputting sample values", t => {
  const paths = files(t, snapshot(inspect('{"id":8}')), '{"id":"sensitive-example"}');
  const r = command("--baseline-shape", ...paths);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /number -> string/);
  assert.doesNotMatch(r.stdout, /sensitive-example/);
  writeFileSync(paths[0], '{"format":"api-shape-desk","version":2,"paths":[]}');
  const err = command("--baseline-shape", ...paths);
  assert.equal(err.status, 2);
  assert.match(err.stderr, /^Baseline: .*valid/);
  assert.equal(err.stdout, "");
});

test("invalid JSON and unsafe inputs have stable nonzero exits; messages omit paths and contents", t => {
  const paths = files(t, "{}", '{"token":"sample-secret",}');
  const invalid = command("--json", ...paths);
  assert.equal(invalid.status, 2);
  assert.equal(invalid.stdout, "");
  assert.match(invalid.stderr, /^Candidate: Invalid JSON/);
  assert.doesNotMatch(invalid.stderr, /sample-secret|right\.json/);
  const missing = command(paths[0], paths[1] + ".missing");
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /^Candidate: Could not read/);
  assert.doesNotMatch(missing.stderr, /right\.json/);
  writeFileSync(paths[1], Buffer.from([0xc3, 0x28]));
  assert.match(command(...paths).stderr, /not valid UTF-8/);
  writeFileSync(paths[1], " ".repeat(760000));
  assert.match(command(...paths).stderr, /size limit/);
});

test("reports are safe to read in a terminal and JSON preserves field names", t => {
  const key = "plain\u001b\u202e\u0085";
  const paths = files(t, "{}", JSON.stringify({ [key]: "private value" }));
  const r = command("--json", ...paths);
  assert.equal(r.status, 0);
  assert.doesNotMatch(r.stdout, /[\u001b\u202e\u0085]|private value/);
  assert.equal(JSON.parse(r.stdout).changes[0].path, "$[" + JSON.stringify(key) + "]");
});

test("bounds expanded path data even for small source files", t => {
  const obj = { ["x".repeat(30000)]: Object.fromEntries(Array.from({ length: 100 }, (_, n) => [n, 1])) };
  const r = command(...files(t, "{}", JSON.stringify(obj)));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /too much field-path data/);
});

test("help passes, but unexpected flags and wrong argument counts are usage errors", () => {
  const help = command("--help");
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^Usage:/);
  for (const args of [[], ["--unknown"], ["--json", "--json", "a", "b"]]) {
    const r = command(...args);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^Usage:/);
  }
});
