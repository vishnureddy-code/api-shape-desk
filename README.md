# API Shape Desk

An offline browser and command-line utility for comparing the structure of two JSON API response samples. See paths observed only in one sample, type changes, and unobserved array items without chasing irrelevant changes to values.

Open `index.html` from the extracted directory. No server, dependency install, account, or network access is needed. Click **Load fictional demo** to see a numeric sensor ID become a string, a nickname observed only in the baseline, a new battery field, and unobserved readings.

- Each array is summarized by the observed types at each item path, not element order or frequency. Fields only observed in some sample items are still included.
- Results reflect the two samples, not a JSON Schema contract. An empty array tells the tool nothing about its possible elements. Standard JSON parsing uses the last occurrence of duplicate object keys.
- No sample values are sent or saved by the app; field names appear in results and in any baseline file you download. Avoid sharing sensitive field names or screenshots.
- Use **All**, **Candidate only**, **Baseline only**, **Type changes**, or **Unobserved** to focus the results. Counts include every detected change; each view shows its first 200 matches and says when more exist. Input size and nesting are bounded for responsiveness. Browser and terminal comparison use the same observational categories; the Unobserved filter separates candidate empty-array descendants from fields observed only in the baseline. Neither outcome proves a contract violation.

## Reuse a baseline across releases

1. Paste a baseline sample and select **Download shape**. Keep the resulting JSON file somewhere you control.
2. Later, open the tool and select **Choose baseline file**, then paste a new sample in **Candidate sample**.
3. Select **Compare shapes**. **Use a JSON sample instead** switches back to editing the baseline.

The version 1 file contains only observed paths and type sets, no source values, requests, or response bodies. Field names may disclose private structure. The tool validates the file before using it and does not keep it across reloads unless you explicitly download it. Results describe observations, not compatibility: an omitted optional field and an empty array are not proof of a breaking release.

## Compare from the terminal

With Node.js 18 or newer, run from the project directory (no install):

```sh
node cli.js examples/telemetry-before.json examples/telemetry-after.json
```

The fictional example reports a sensor ID changing from number to string, an added battery field, and a nickname observed only in the baseline. The candidate's empty readings array leaves its item paths **unobserved**, not proven removed.

Use `--json` for a compact versioned result on standard output, or `--baseline-shape` if the first file is a version 1 baseline downloaded from the browser:

```sh
node cli.js --json before.json after.json
node cli.js --baseline-shape saved-shape.json after.json
```

- Exit code **0** means the report was generated, even when observations differ. Exit code **2** means an input or usage error; errors go to standard error. This can run in CI as an informational check, **not as a breaking-change gate**.
- The CLI reads local UTF-8 files only and does not write or send samples. Reports include field names and types, not values; review them before publishing CI logs or artifacts.
- Samples are limited to 250,000 characters, 48 path levels, 25,000 values, and 2 million characters of retained path keys. Baseline snapshots are limited to 2 million characters.

## Capture a baseline from the terminal

Capture the baseline from a local sample without opening the browser:

```sh
node cli.js --snapshot examples/telemetry-before.json > saved-shape.json
node cli.js --baseline-shape saved-shape.json examples/telemetry-after.json
```

The snapshot is the same version 1 format used by **Choose baseline file** in the browser. It contains paths and observed type sets, not sample values. Stable path/type ordering makes it suitable for reviewing structural differences across releases. The command writes JSON only to standard output and exits **0** on success or **2** on invalid input/usage; it does not infer required contract rules. Use `--snapshot` alone (no `--json` or other mode flags). If redirecting to a file, choose a different destination from the input: shell redirection can overwrite an existing file even if the command fails. Keep snapshots local if field names are sensitive.

## Check explicit contract rules in CI

Comparison mode never fails on a difference. Use the separate `--check` mode when you know which paths and types a candidate response must have:

```sh
node cli.js --check examples/telemetry-contract.json examples/telemetry-before.json
node cli.js --check examples/telemetry-contract.json examples/telemetry-after.json
```

The first example passes. The second exits **1** because the required sensor ID is a string. The empty readings array leaves the temperature rule **unobserved**; it is not a violation. In check mode, **0** means no demonstrated violation, not complete coverage; **2** means invalid input or usage. Add `--json` for a versioned result with per-rule status, missing counts, observed wrong types, and empty-array counts.

A contract file has `"version": 1` and a `"rules"` array. Each rule is an object with a required `"path"` (an array of literal field names; use JSON `null` for every array item and `[]` for the root) and `"types"` (one or more of `array`, `boolean`, `null`, `number`, `object`, `string`). A missing required path or disallowed type is a violation, even if other items match the same rule. A wrong or missing parent prevents reaching the required path; an existing empty array instead leaves any traversed item path unobserved. Omit optional fields from the rules. Listing `"null"` allows a present null, not omission. Limits: 128 distinct rules, 48 path levels, and 32,768 contract characters.

This does not infer rules, validate against JSON Schema, check values, or prove compatibility across all responses. Use representative fixtures and explicitly review unobserved rules. Reports still contain field names; keep private rules and logs local.

Run the engine, interface and CLI checks with Node.js 18+:

```
node --test shape.test.js app.test.js cli.test.js
```
