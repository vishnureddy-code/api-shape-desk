"use strict";
(() => {
  const MAX_CHARS = 250000, MAX_DEPTH = 48, MAX_NODES = 25000, MAX_PATH_CHARS = 2000000;
  const kind = value => value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
  function inspect(input) {
    if (input.length > MAX_CHARS) throw new Error("Sample exceeds 250,000 characters.");
    let root;
    try { root = JSON.parse(input); }
    catch { throw new Error("Invalid JSON. Check quotes, brackets and trailing commas."); }
    const rows = new Map();
    let count = 0, pathChars = 0;
    function visit(value, path, label) {
      if (++count > MAX_NODES || path.length > MAX_DEPTH) {
        throw new Error("Sample has too many values or is nested too deeply.");
      }
      const key = JSON.stringify(path);
      if (!rows.has(key)) {
        pathChars += key.length;
        if (pathChars > MAX_PATH_CHARS) throw new Error("Sample contains too much field-path data.");
        rows.set(key, { label, types: new Set() });
      }
      const type = kind(value);
      rows.get(key).types.add(type);
      if (type === "object") {
        for (const [name, child] of Object.entries(value)) {
          visit(child, [...path, name], label + "[" + JSON.stringify(name) + "]");
        }
      } else if (type === "array") {
        for (const child of value) visit(child, [...path, null], label + "[*]");
      }
    }
    visit(root, [], "$");
    return rows;
  }
  const SNAPSHOT_LIMIT = 2000000;
  const allowedTypes = new Set(["array", "boolean", "null", "number", "object", "string"]);
  const labelFor = path => "$" + path.map(part => part === null ? "[*]" : "[" + JSON.stringify(part) + "]").join("");
  function snapshot(rows) {
    const paths = [...rows].sort(([a], [b]) => a < b ? -1 : Number(a > b))
      .map(([path, row]) => [JSON.parse(path), [...row.types].sort()]);
    const output = JSON.stringify({ format: "api-shape-desk", version: 1, paths });
    if (output.length > SNAPSHOT_LIMIT) throw new Error("This shape is too large to export.");
    return output;
  }
  function readSnapshot(input) {
    const invalid = () => new Error("Choose a valid API Shape Desk baseline (version 1).");
    if (typeof input !== "string" || input.length > SNAPSHOT_LIMIT) throw invalid();
    let data;
    try { data = JSON.parse(input); } catch { throw invalid(); }
    if (!data || Object.keys(data).sort().join(",") !== "format,paths,version" ||
        data.format !== "api-shape-desk" || data.version !== 1 || !Array.isArray(data.paths) ||
        data.paths.length < 1 || data.paths.length > MAX_NODES) throw invalid();
    const rows = new Map();
    for (const pair of data.paths) {
      if (!Array.isArray(pair) || pair.length !== 2) throw invalid();
      const [path, types] = pair;
      if (!Array.isArray(path) || path.length > MAX_DEPTH ||
          !path.every(part => part === null || typeof part === "string") ||
          !Array.isArray(types) || !types.length || types.length > allowedTypes.size ||
          !types.every(type => allowedTypes.has(type)) || new Set(types).size !== types.length ||
          (!path.length && types.length !== 1)) throw invalid();
      const key = JSON.stringify(path);
      if (rows.has(key)) throw invalid();
      rows.set(key, { label: labelFor(path), types: new Set(types) });
    }
    if (!rows.has("[]")) throw invalid();
    for (const [path] of data.paths) {
      if (!path.length) continue;
      const parent = rows.get(JSON.stringify(path.slice(0, -1)));
      if (!parent?.types.has(path.at(-1) === null ? "array" : "object")) throw invalid();
    }
    return rows;
  }
  function compare(baseline, candidate) {
    return compareShapes(inspect(baseline), inspect(candidate));
  }
  function compareShapes(left, right) {
    const changes = [];
    for (const key of new Set([...left.keys(), ...right.keys()])) {
      const a = left.get(key), b = right.get(key);
      const before = a ? [...a.types].sort().join(" | ") : "";
      const after = b ? [...b.types].sort().join(" | ") : "";
      if (before !== after) changes.push({
        path: (a || b).label, status: !a ? "Added" : !b ? "Removed" : "Type changed", before, after
      });
    }
    return changes.sort((a, b) => a.path < b.path ? -1 : Number(a.path > b.path));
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
  // Sample-only observations; an empty candidate array does not prove item removal.
  function compareObservations(left, right) {
    const unobserved = unobservedItems(left, right);
    return compareShapes(left, right).map(change => ({
      ...change,
      status: change.status === "Added" ? "Only in candidate" :
        change.status === "Removed" ? (unobserved.has(change.path) ? "Unobserved array items" : "Only in baseline") :
        change.status
    }));
  }
  const api = { compare, compareShapes, compareObservations, inspect, snapshot, readSnapshot, MAX_CHARS, SNAPSHOT_LIMIT };
  if (typeof module === "object" && module.exports) module.exports = api;
  else window.ShapeDesk = api;
})();
