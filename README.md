# API Shape Desk

An offline browser and command-line utility for comparing the structure of two JSON API response samples. See which paths appeared, disappeared, or changed type without chasing irrelevant changes to values.

Open `index.html` from the extracted directory. No server, dependency install, account, or network access is needed. Click **Load fictional demo** to see a numeric ID become a string, a missing page number, and a new cursor field.

- Each array is summarized by the observed types at each item path, not element order or frequency. Fields only observed in some sample items are still included.
- Results reflect the two samples, not a JSON Schema contract. An empty array tells the tool nothing about its possible elements. Standard JSON parsing uses the last occurrence of duplicate object keys.
- No sample values are sent or saved by the app; field names appear in results and in any baseline file you download. Avoid sharing sensitive field names or screenshots.
- Use **All**, **Added**, **Removed**, or **Type changes** to focus the results. Counts include every detected change; each view shows its first 200 matches and says when more exist. Input size and nesting are bounded for responsiveness.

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

Run the engine, interface and CLI checks with Node.js 18+:

```
node --test shape.test.js app.test.js cli.test.js
```
