"use strict";
(() => {
  const MAX_CHARS = 250000, MAX_DEPTH = 48, MAX_NODES = 25000;
  const kind = value => value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
  function inspect(input) {
    if (input.length > MAX_CHARS) throw new Error("Sample exceeds 250,000 characters.");
    let root;
    try { root = JSON.parse(input); }
    catch { throw new Error("Invalid JSON. Check quotes, brackets and trailing commas."); }
    const rows = new Map();
    let count = 0;
    function visit(value, path, label) {
      if (++count > MAX_NODES || path.length > MAX_DEPTH) {
        throw new Error("Sample has too many values or is nested too deeply.");
      }
      const key = JSON.stringify(path);
      if (!rows.has(key)) rows.set(key, { label, types: new Set() });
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
  function compare(baseline, candidate) {
    const left = inspect(baseline), right = inspect(candidate);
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
  const api = { compare, inspect };
  if (typeof module === "object" && module.exports) module.exports = api;
  else window.ShapeDesk = api;
})();
