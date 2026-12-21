"use strict";

const CONTRACT_LIMIT = 32768;
const types = new Set(["array", "boolean", "null", "number", "object", "string"]);
const kind = value => value === null ? "null" : Array.isArray(value) ? "array" : typeof value;

function readRules(input) {
  const invalid = () => new Error("Choose a valid API Shape Desk contract (version 1).");
  if (input.length > CONTRACT_LIMIT) throw invalid();
  let data;
  try { data = JSON.parse(input); } catch { throw invalid(); }
  if (!data || Object.keys(data).sort().join(",") !== "rules,version" ||
      data.version !== 1 || !Array.isArray(data.rules) ||
      !data.rules.length || data.rules.length > 128) throw invalid();

  const seen = new Set();
  for (const rule of data.rules) {
    if (!rule || Object.keys(rule).sort().join(",") !== "path,types" ||
        !Array.isArray(rule.path) || rule.path.length > 48 ||
        !rule.path.every(part => part === null || typeof part === "string") ||
        !Array.isArray(rule.types) || !rule.types.length || rule.types.length > types.size ||
        !rule.types.every(type => types.has(type)) ||
        new Set(rule.types).size !== rule.types.length) throw invalid();
    const key = JSON.stringify(rule.path);
    if (seen.has(key)) throw invalid();
    seen.add(key);
  }
  return data.rules;
}

function evaluateRules(rules, root) {
  return rules.map(({ path, types: allowed }) => {
    let matched = 0, missing = 0, unobserved = 0;
    const wrongTypes = new Set();
    function visit(value, depth) {
      if (depth === path.length) {
        const observed = kind(value);
        if (allowed.includes(observed)) matched++;
        else wrongTypes.add(observed);
        return;
      }
      const step = path[depth];
      if (step === null && Array.isArray(value)) {
        if (value.length === 0) unobserved++;
        else for (const item of value) visit(item, depth + 1);
      } else if (step !== null && kind(value) === "object" && Object.hasOwn(value, step)) {
        visit(value[step], depth + 1);
      } else missing++;
    }
    visit(root, 0);
    return {
      path: "$" + path.map(step => step === null ? "[*]" : "[" + JSON.stringify(step) + "]").join(""),
      allowedTypes: [...allowed].sort(),
      status: missing || wrongTypes.size ? "violation" : unobserved ? "unobserved" : "pass",
      matched, missing, unobserved, wrongTypes: [...wrongTypes].sort()
    };
  });
}

module.exports = { CONTRACT_LIMIT, readRules, evaluateRules };
