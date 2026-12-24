"use strict";
const ids = ["baseline", "candidate"];
const by = id => document.getElementById(id);
const filters = by("change-filters");
const choices = [...filters.querySelectorAll("button")];
const groups = new Map([["Only in candidate", "added"], ["Only in baseline", "removed"], ["Type changed", "type"], ["Unobserved array items", "unobserved"]]);
const maxRows = 200;
let result = [], imported = null, importRequest = 0;
function displayChanges(kind) {
  filters.dataset.selected = kind;
  const counts = { all: result.length, added: 0, removed: 0, type: 0, unobserved: 0 };
  for (const item of result) counts[groups.get(item.status)]++;
  for (const control of choices) {
    const count = counts[control.dataset.kind];
    control.setAttribute("aria-pressed", String(control.dataset.kind === kind));
    control.setAttribute("aria-label", control.firstChild.textContent.trim() + " (" + count + ")");
    control.querySelector("span").textContent = count;
  }
  const matching = kind === "all" ? result : result.filter(item => groups.get(item.status) === kind);
  const fragment = document.createDocumentFragment();
  for (const item of matching.slice(0, maxRows)) {
    const row = document.createElement("li"), label = document.createElement("strong");
    label.textContent = item.status;
    row.append(label, document.createTextNode(item.path + " · " + (item.before || "not observed") + " → " + (item.after || "not observed")));
    fragment.append(row);
  }
  by("changes").replaceChildren(fragment);
  const status = by("view-status");
  status.textContent = !matching.length ? "No changes of this type." :
    matching.length > maxRows ? "Showing the first " + maxRows + " of " + matching.length + " matching changes." :
    matching.length + (matching.length === 1 ? " matching change shown." : " matching changes shown.");
}
for (const control of choices) control.addEventListener("click", () => displayChanges(control.dataset.kind));

function reset() {
  result = [];
  filters.hidden = true;
  by("view-status").hidden = true;
  by("view-status").textContent = "";
  by("changes").replaceChildren();
  for (const id of ids) {
    by(id + "-error").textContent = "";
    by(id).removeAttribute("aria-invalid");
    by(id).removeAttribute("aria-describedby");
  }
}
function run() {
  reset();
  const invalid = [], shapes = [];
  for (const id of ids) {
    try { shapes.push(id === "baseline" && imported ? imported : ShapeDesk.inspect(by(id).value)); }
    catch (error) {
      by(id + "-error").textContent = error.message;
      by(id).setAttribute("aria-invalid", "true");
      by(id).setAttribute("aria-describedby", id + "-error");
      invalid.push(id);
    }
  }
  if (invalid.length) {
    by("summary").textContent = "Fix the highlighted JSON before comparing.";
    by(invalid[0]).focus();
    return;
  }
  result = ShapeDesk.compareObservations(...shapes);
  by("summary").textContent = result.length
    ? result.length + (result.length === 1 ? " shape change detected." : " shape changes detected.")
    : "No shape changes in these samples.";
  if (!result.length) return;
  filters.hidden = false;
  by("view-status").hidden = false;
  displayChanges("all");
}
for (const id of ids) by(id).addEventListener("input", () => {
  if (id === "baseline") importRequest++;
  reset();
  by("summary").textContent = "Samples changed. Compare again to refresh the results.";
});
by("compare").addEventListener("click", run);
by("demo").addEventListener("click", () => {
  forgetBaseline();
  by("baseline").value = JSON.stringify({readings:[{temperatureC:24.2}],nickname:"Demo",sensorId:1}, null, 2);
  by("candidate").value = JSON.stringify({readings:[],sensorId:"1",batteryPct:78}, null, 2);
  run();
});
by("clear").addEventListener("click", () => {
  forgetBaseline();
  for (const id of ids) by(id).value = "";
  reset();
  by("summary").textContent = "Compare two samples or try the demo.";
  by("baseline").focus();
});

const upload = by("baseline-file"), notice = by("baseline-status");
function forgetBaseline() {
  importRequest++;
  imported = null;
  by("baseline").readOnly = false;
  by("baseline").placeholder = '{"status":"ok"}';
  by("forget-baseline").hidden = true;
  notice.textContent = "";
}
by("forget-baseline").addEventListener("click", () => {
  forgetBaseline();
  reset();
  by("summary").textContent = "Paste a baseline sample and compare again.";
  by("baseline").focus();
});
by("open-baseline").addEventListener("click", () => upload.click());
upload.addEventListener("change", async () => {
  const file = upload.files[0], ticket = ++importRequest;
  upload.value = "";
  if (!file) return;
  try {
    if (file.size > ShapeDesk.SNAPSHOT_LIMIT * 4) throw new Error("Baseline file is too large.");
    const shape = ShapeDesk.readSnapshot(await file.text());
    if (ticket !== importRequest) return;
    imported = shape;
    by("baseline").value = "";
    by("baseline").readOnly = true;
    by("baseline").placeholder = "Using a baseline file. No sample values were loaded.";
    by("forget-baseline").hidden = false;
    reset();
    notice.textContent = "Baseline loaded: " + shape.size + (shape.size === 1 ? " observed path." : " observed paths.");
    by("summary").textContent = "Compare the loaded baseline with a candidate sample.";
  } catch (error) {
    if (ticket === importRequest) notice.textContent = error.message;
  }
});
by("save-baseline").addEventListener("click", () => {
  try {
    const output = ShapeDesk.snapshot(imported || ShapeDesk.inspect(by("baseline").value));
    const ref = URL.createObjectURL(new Blob([output], { type: "application/json" }));
    const download = document.createElement("a");
    download.href = ref;
    download.download = "api-shape-baseline.json";
    document.body.append(download);
    download.click();
    download.remove();
    setTimeout(() => URL.revokeObjectURL(ref), 1000);
    notice.textContent = "Baseline downloaded. It contains field names and types, not sample values.";
  } catch (error) { notice.textContent = error.message; }
});
