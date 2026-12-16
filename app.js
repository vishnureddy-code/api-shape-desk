"use strict";
const ids = ["baseline", "candidate"];
const by = id => document.getElementById(id);
const filters = by("change-filters");
const choices = [...filters.querySelectorAll("button")];
const groups = new Map([["Added", "added"], ["Removed", "removed"], ["Type changed", "type"]]);
const maxRows = 200;
let result = [];
function displayChanges(kind) {
  filters.dataset.selected = kind;
  const counts = { all: result.length, added: 0, removed: 0, type: 0 };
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
    row.append(label, document.createTextNode(item.path + " · " + (item.before || "absent") + " → " + (item.after || "absent")));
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
  const invalid = [];
  for (const id of ids) {
    try { ShapeDesk.inspect(by(id).value); }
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
  result = ShapeDesk.compare(...ids.map(id => by(id).value));
  by("summary").textContent = result.length
    ? result.length + (result.length === 1 ? " shape change detected." : " shape changes detected.")
    : "No shape changes in these samples.";
  if (!result.length) return;
  filters.hidden = false;
  by("view-status").hidden = false;
  displayChanges("all");
}
for (const id of ids) by(id).addEventListener("input", () => {
  reset();
  by("summary").textContent = "Samples changed. Compare again to refresh the results.";
});
by("compare").addEventListener("click", run);
by("demo").addEventListener("click", () => {
  by("baseline").value = JSON.stringify({items:[{id:42,status:"ready"}],page:1}, null, 2);
  by("candidate").value = JSON.stringify({items:[{id:"42",status:"ready"}],cursor:"next"}, null, 2);
  run();
});
by("clear").addEventListener("click", () => {
  for (const id of ids) by(id).value = "";
  reset();
  by("summary").textContent = "Compare two samples or try the demo.";
  by("baseline").focus();
});
