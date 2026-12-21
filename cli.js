"use strict";

const { closeSync, constants, fstatSync, openSync, readSync } = require("node:fs");
const { TextDecoder } = require("node:util");
const { compareShapes, inspect, readSnapshot, MAX_CHARS, SNAPSHOT_LIMIT } = require("./shape");

const { CONTRACT_LIMIT, readRules, evaluateRules } = require("./contract");
const USAGE = "Usage: node cli.js [--json] [--baseline-shape] [--] BASELINE CANDIDATE" +
  "\n       node cli.js [--json] --check [--] CONTRACT CANDIDATE";
const NOTE = "Sample observations only; no contract or compatibility check was run.";
const errors = new Set([
  "Sample exceeds 250,000 characters.",
  "Invalid JSON. Check quotes, brackets and trailing commas.",
  "Sample has too many values or is nested too deeply.",
  "Sample contains too much field-path data.",
  "Choose a valid API Shape Desk baseline (version 1).",
  "Choose a valid API Shape Desk contract (version 1)."
]);

function readBounded(file, maxChars) {
  // Reject special files, including pipes, without waiting on a writer.
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NONBLOCK || 0));
  try {
    const meta = fstatSync(fd);
    if (!meta.isFile()) throw new Error("NOT_FILE");
    const maxBytes = maxChars * 3 + 3; // UTF-8 upper bound, including an optional BOM.
    if (meta.size > maxBytes) throw new Error("TOO_LARGE");
    const buf = Buffer.alloc(maxBytes + 1);
    let used = 0;
    while (used < buf.length) {
      const n = readSync(fd, buf, used, buf.length - used, null);
      if (!n) break;
      used += n;
    }
    if (used > maxBytes) throw new Error("TOO_LARGE");
    return new TextDecoder("utf-8", { fatal: true }).decode(buf.subarray(0, used));
  } finally {
    closeSync(fd);
  }
}

function readInput(file, limit, parse, role) {
  try {
    return parse(readBounded(file, limit));
  } catch (err) {
    const msg = err.message;
    const reason = errors.has(msg) ? msg :
      msg === "TOO_LARGE" ? "File exceeds the input size limit." :
      msg === "NOT_FILE" ? "Choose a regular file." :
      err.code === "ERR_ENCODING_INVALID_ENCODED_DATA" ? "File is not valid UTF-8." :
      "Could not read the file.";
    // Never include machine paths, source excerpts, or runtime errors in output.
    throw new Error(role + ": " + reason);
  }
}

function unobservedItems(left, right) {
  const labels = new Set();
  const cache = new Map([["[]", false]]);
  function absentUnderEmptyArray(path, key) {
    if (cache.has(key)) return cache.get(key);
    const parent = path.slice(0, -1);
    const parentKey = JSON.stringify(parent);
    const unobserved = !right.has(key) && (
      (path.at(-1) === null && right.get(parentKey)?.types.has("array")) ||
      absentUnderEmptyArray(parent, parentKey)
    );
    cache.set(key, unobserved);
    return unobserved;
  }
  for (const [key, row] of left) {
    if (!right.has(key) && absentUnderEmptyArray(JSON.parse(key), key)) labels.add(row.label);
  }
  return labels;
}

// Keep terminal control and text direction characters visible even in key names.
const printable = value => value.replace(/[\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g,
  c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));

function checkContract(files, json) {
  const rules = readInput(files[0], CONTRACT_LIMIT, readRules, "Contract");
  const root = readInput(files[1], MAX_CHARS, source => {
    inspect(source); // Apply the same size, depth, and value limits as sample comparison.
    return JSON.parse(source);
  }, "Candidate");
  const results = evaluateRules(rules, root);
  if (json) {
    console.log(printable(JSON.stringify({ version: 1, mode: "contract", results })));
  } else {
    const lines = results.map(row => {
      const details = [
        "expected " + row.allowedTypes.join(" | "),
        row.missing ? row.missing + " missing" : "",
        row.wrongTypes.length ? "observed wrong type(s): " + row.wrongTypes.join(" | ") : "",
        row.unobserved ? row.unobserved + " empty array branch(es)" : ""
      ].filter(Boolean);
      return row.status + ": " + printable(row.path) + " (" + details.join("; ") + ")";
    });
    console.log(["Explicit contract rules checked against this sample only.", ...lines].join("\n"));
  }
  if (results.some(row => row.status === "violation")) process.exitCode = 1;
}

function run(args) {
  if (args.length === 1 && args[0] === "--help") {
    console.log(USAGE + "\n" + NOTE);
    return;
  }
  const options = new Set();
  const files = [];
  let positional = false;
  for (const arg of args) {
    if (!positional && arg === "--") {
      positional = true;
    } else if (!positional && arg.startsWith("-")) {
      if (!["--json", "--baseline-shape", "--check"].includes(arg) || options.has(arg)) throw new Error(USAGE);
      options.add(arg);
    } else files.push(arg);
  }
  if (files.length !== 2 || (options.has("--check") && options.has("--baseline-shape"))) {
    throw new Error(USAGE);
  }
  if (options.has("--check")) return checkContract(files, options.has("--json"));
  const before = options.has("--baseline-shape") ?
    readInput(files[0], SNAPSHOT_LIMIT, readSnapshot, "Baseline") :
    readInput(files[0], MAX_CHARS, inspect, "Baseline");
  const after = readInput(files[1], MAX_CHARS, inspect, "Candidate");
  const unobserved = unobservedItems(before, after);
  const changes = compareShapes(before, after).map(change => ({
    ...change,
    status: change.status === "Added" ? "Only in candidate" :
      change.status === "Removed" ? (unobserved.has(change.path) ? "Unobserved array items" : "Only in baseline") :
      change.status
  }));
  if (options.has("--json")) {
    console.log(printable(JSON.stringify({ version: 1, mode: "sample", changes })));
  } else {
    const lines = changes.map(({ path, status, before, after }) =>
      status + ": " + printable(path) + " (" + (before || "not observed") + " -> " + (after || "not observed") + ")");
    console.log([NOTE, changes.length + " change(s).", ...lines].join("\n"));
  }
}

try {
  run(process.argv.slice(2));
} catch (err) {
  console.error(err.message);
  process.exitCode = 2;
}
