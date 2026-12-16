"use strict";
const ids = ["baseline", "candidate"];
const by = id => document.getElementById(id);
function reset() {
  by("changes").replaceChildren();
  for (const id of ids) {
    by(id + "-error").textContent = "";
    by(id).removeAttribute("aria-invalid");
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
  const changes = ShapeDesk.compare(...ids.map(id => by(id).value));
  by("summary").textContent = changes.length
    ? changes.length + " change(s) detected." + (changes.length > 200 ? " Showing the first 200." : "")
    : "No shape changes in these samples.";
  const fragment = document.createDocumentFragment();
  for (const item of changes.slice(0, 200)) {
    const row = document.createElement("li"), label = document.createElement("strong");
    label.textContent = item.status;
    row.append(label, document.createTextNode(item.path + " · " + (item.before || "absent") + " → " + (item.after || "absent")));
    fragment.append(row);
  }
  by("changes").append(fragment);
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
