# API Shape Desk

An offline browser utility for comparing the structure of two JSON API response samples. See which paths appeared, disappeared, or changed type without chasing irrelevant changes to values.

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

Run the engine and interface checks with Node.js 18+:

```
node --test shape.test.js app.test.js
```
