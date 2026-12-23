import { catalog } from "./api.js";
import { fill } from "./products.js";
import { $, h } from "./ui.js";

fill($("#featured"), async () => (await catalog()).filter((p) => p.active).slice(0, 4));

// The hero: a spark table like the ones in calibration software, with a pull traced through it.
const RPM = [800, 1200, 1600, 2000, 2600, 3200, 3800, 4400, 5000, 5600, 6200];
const LOAD = [20, 35, 50, 65, 80, 100, 125, 150];
const degrees = (rpm, load) => Math.round((14 + 24 * (1 - Math.exp(-rpm / 1500)) - Math.max(0, load - 30) * 0.19) * 2) / 2;
const STOPS = [[126, 166, 224], [128, 205, 196], [184, 220, 134], [250, 215, 105], [240, 142, 98]];
function heat(share) {
  const at = Math.min(0.999, Math.max(0, share)) * (STOPS.length - 1);
  const i = Math.floor(at);
  return `rgb(${STOPS[i].map((c, n) => Math.round(c + (STOPS[i + 1][n] - c) * (at - i))).join()})`;
}
const values = LOAD.map((load) => RPM.map((rpm) => degrees(rpm, load)));
const low = Math.min(...values.flat()), high = Math.max(...values.flat());
const hidden = (column) => [1, 4, 7].includes(column) ? "wide-only" : "";

const heads = RPM.map((rpm, x) => h("span", { class: `spark-axis ${hidden(x)}` }, String(rpm)));
const sides = LOAD.map((load) => h("span", { class: "spark-axis spark-side" }, `${load}%`));
const cells = values.map((row, y) => row.map((value, x) => {
  const cell = h("span", { class: `spark-cell ${hidden(x)}`, onpointerenter: () => { clearInterval(timer); point(x, y); } }, String(value));
  cell.style.backgroundColor = heat((value - low) / (high - low));
  return cell;
}));
$("#spark-table").append(h("div", { class: "spark-grid" }, h("span", { class: "spark-side" }), heads, cells.map((row, y) => [sides[y], row])));

function point(x, y) {
  for (const el of document.querySelectorAll(".spark-grid .on, .spark-grid .trace")) el.classList.remove("on", "trace");
  cells[y][x].classList.add("trace");
  heads[x].classList.add("on");
  sides[y].classList.add("on");
}
const pull = [[0, 0], [1, 1], [2, 3], [3, 5], [4, 6], [5, 7], [6, 7], [7, 7], [8, 7], [9, 7], [10, 6]];
let step = 0, timer;
if (matchMedia("(prefers-reduced-motion: reduce)").matches) point(8, 7);
else {
  point(...pull[0]);
  timer = setInterval(() => {
    step += 1;
    if (step >= pull.length) clearInterval(timer);
    else point(...pull[step]);
  }, 260);
}
