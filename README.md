# API Shape Desk

An offline browser utility for comparing the structure of two JSON API response samples. See which paths appeared, disappeared, or changed type without chasing irrelevant changes to values.

Open `index.html` from the extracted directory. No server, dependency install, account, or network access is needed. Click **Load fictional demo** to see a numeric ID become a string, a missing page number, and a new cursor field.

- Each array is summarized by the observed types at each item path, not element order or frequency. Fields only observed in some sample items are still included.
- Results reflect the two samples, not a JSON Schema contract. An empty array tells the tool nothing about its possible elements. Standard JSON parsing uses the last occurrence of duplicate object keys.
- No input values are sent or stored by the app; field names appear in the results. Avoid production secrets in demos or screenshots.
- Use **All**, **Added**, **Removed**, or **Type changes** to focus the results. Counts include every detected change; each view shows its first 200 matches and says when more exist. Input size and nesting are bounded for responsiveness.

Run the engine and interface checks with Node.js 18+:

```
node --test shape.test.js app.test.js
```
