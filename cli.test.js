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

const check = (t, rules, sample) => command("--json", "--check",
  ...files(t, JSON.stringify({ version: 1, rules }), JSON.stringify(sample)));

test("explicit rule fails on a type change but empty array items stay unobserved", () => {
  const paths = ["telemetry-contract.json", "telemetry-before.json", "telemetry-after.json"]
    .map(file => join(__dirname, "examples", file));
  assert.equal(command("--check", paths[0], paths[1]).status, 0);
  const r = command("--json", "--check", paths[0], paths[2]);
  assert.equal(r.status, 1);
  assert.equal(r.stderr, "");
  const output = JSON.parse(r.stdout);
  assert.equal(output.mode, "contract");
  assert.deepEqual(output.results.map(row => row.status), ["violation", "unobserved"]);
  assert.doesNotMatch(r.stdout, /batteryPct|nickname|24\.2/);
});

test("no false failure on value changes, unspecified fields, or empty nested arrays", t => {
  const r = check(t, [
    { path: ["id"], types: ["number"] },
    { path: ["groups", null, "items", null, "ok"], types: ["boolean"] }
  ], { id: 700, groups: [{ items: [{ ok: true }] }, { items: [] }] });
  assert.equal(r.status, 0);
  const item = JSON.parse(r.stdout).results[1];
  assert.equal(item.status, "unobserved");
  assert.equal(item.matched, 1);
  assert.equal(item.unobserved, 1);
  assert.doesNotMatch(r.stdout, /700/);
});

test("valid items do not hide missing or wrong fields in neighboring items", t => {
  const r = check(t, [{ path: ["items", null, "id"], types: ["number"] }],
    { items: [{ id: 1 }, {}, { id: null }, false] });
  const item = JSON.parse(r.stdout).results[0];
  assert.equal(r.status, 1);
  assert.equal(item.status, "violation");
  assert.equal(item.missing, 2);
  assert.deepEqual(item.wrongTypes, ["null"]);
});

test("an absent array is missing, not unobserved; null can be explicitly allowed", t => {
  const r = check(t, [
    { path: ["items", null], types: ["object"] },
    { path: ["flag"], types: ["boolean", "null"] }
  ], { flag: null });
  assert.equal(r.status, 1);
  assert.deepEqual(JSON.parse(r.stdout).results.map(row => [row.status, row.missing]),
    [["violation", 1], ["pass", 0]]);
});

test("rules support the root and literal keys distinct from item wildcards", t => {
  const r = check(t, [
    { path: [], types: ["object"] },
    { path: ["[*]"], types: ["number"] },
    { path: ["__proto__"], types: ["null"] },
    { path: ["toString"], types: ["string"] }
  ], JSON.parse('{"[*]":2,"__proto__":null}'));
  assert.equal(r.status, 1);
  assert.deepEqual(JSON.parse(r.stdout).results.map(row => row.status),
    ["pass", "pass", "pass", "violation"]);
});

test("rejects malformed, duplicate, or oversized rules and incompatible flags", t => {
  const rule = { path: ["id"], types: ["number"] };
  const paths = files(t, "{}", "{}");
  for (const contract of [
    { version: 2, rules: [rule] },
    { version: 1, rules: [] },
    { version: 1, rules: [rule, rule] },
    { version: 1, rules: [{ path: [3], types: ["number"] }] },
    { version: 1, rules: [{ path: ["x"], types: ["integer"] }] },
    { version: 1, rules: [{ path: ["x"], types: ["number", "number"] }] },
    { version: 1, rules: [{ path: ["x".repeat(35000)], types: ["number"] }] }
  ]) {
    writeFileSync(paths[0], JSON.stringify(contract));
    const r = command("--check", ...paths);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^Contract:/);
    assert.equal(r.stdout, "");
  }
  assert.equal(command("--check", "--baseline-shape", ...paths).status, 2);
});

test("snapshot captures only paths and types, in deterministic order, and round-trips", t => {
  const before = '{"items":[{"id":111111},{"id":"private value"}],"meta":null}';
  const after = '{"meta":null,"items":[{"id":"changed"}]}';
  const paths = files(t, before, after);
  const captured = command("--snapshot", paths[0]);
  assert.equal(captured.status, 0);
  assert.equal(captured.stderr, "");
  assert.equal(captured.stdout.trimEnd(), snapshot(inspect(before)));
  assert.doesNotMatch(captured.stdout, /111111|private value/);
  writeFileSync(paths[0], captured.stdout);
  const report = command("--json", "--baseline-shape", ...paths);
  assert.equal(report.status, 0);
  assert.deepEqual(JSON.parse(report.stdout).changes, [
    { path: '$["items"][*]["id"]', status: "Type changed", before: "number | string", after: "string" }
  ]);
});

test("snapshot safely escapes terminal controls in paths while retaining import semantics", t => {
  const { readSnapshot } = require("./shape");
  const key = "literal\u001b\u202e\u0085";
  const input = JSON.stringify({ [key]: ["fictional text", 12345] });
  const paths = files(t, input, "{}");
  const captured = command("--snapshot", "--", paths[0]);
  assert.equal(captured.status, 0);
  assert.doesNotMatch(captured.stdout, /[\u001b\u202e\u0085]|fictional text|12345/);
  assert.equal(snapshot(readSnapshot(captured.stdout)), snapshot(inspect(input)));
  writeFileSync(paths[0], "\uFEFFnull");
  assert.deepEqual(JSON.parse(command("--snapshot", paths[0]).stdout).paths, [[[], ["null"]]]);
});

test("snapshot reports invalid input and rejects mixed modes without partial JSON", t => {
  const paths = files(t, '{"private":"fictional-secret",}', "{}");
  const bad = command("--snapshot", paths[0]);
  assert.equal(bad.status, 2);
  assert.equal(bad.stdout, "");
  assert.match(bad.stderr, /^Sample: Invalid JSON/);
  assert.doesNotMatch(bad.stderr, /fictional-secret|left\.json/);
  const missing = command("--snapshot", paths[0] + ".missing");
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /^Sample: Could not read/);
  for (const args of [
    ["--snapshot"], ["--snapshot", ...paths], ["--snapshot", "--json", paths[0]],
    ["--snapshot", "--baseline-shape", paths[0]], ["--snapshot", "--check", paths[0]],
    ["--snapshot", "--snapshot", paths[0]]
  ]) {
    const r = command(...args);
    assert.equal(r.status, 2);
    assert.equal(r.stdout, "");
    assert.match(r.stderr, /^Usage:/);
  }
});

test("snapshot rejects a representation too large after terminal-safe escaping", t => {
  const repeated = "\u202e".repeat(3000);
  const input = JSON.stringify({ [repeated]: Object.fromEntries(Array.from({ length: 120 }, (_, n) => [n, true])) });
  const [file] = files(t, input, "{}");
  assert.doesNotThrow(() => snapshot(inspect(input)));
  const r = command("--snapshot", file);
  assert.equal(r.status, 2);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /^Sample: This shape is too large to export/);
});
