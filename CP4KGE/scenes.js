/* The scenes of the story. Every figure is built here once, from the numbers of story.js,
   and each module shows its scenes when the reader arrives: show(k, before), with the
   scene k that is entered and the scene that was left. The modules follow the screens:
   kg (1 to 3), problem (4 and 5), calib (6 to 8), conformal (9 and 10), sizes (12),
   steps (13 to 15), library (16 and 17). The scroll driver at the end calls them. */
"use strict";

/* For readers who ask their system for less motion, or with ?still in the address: every
   screen appears as it ends, without the steps in between (story.css: .still). */
const STILL = matchMedia("(prefers-reduced-motion: reduce)").matches || new URLSearchParams(location.search).has("still");
document.documentElement.classList.toggle("still", STILL);

const rank = document.getElementById("rank");
const dots = document.getElementById("dots");
const level = document.getElementById("level");
STORY.rank(rank);
STORY.dots(dots);
const legend = document.createElement("div");
legend.className = "legend";
legend.innerHTML = "<span></span><span>distance to head + predicate</span><span>score</span>";
rank.querySelector(".rows").after(legend);
const render = () => STORY.apply(document, level.value / 100);
level.addEventListener("input", render);

/* Wrap every word of the headlines, to reveal them one after the other. */
let index = 0;
function words(node) {
  for (const child of [...node.childNodes]) {
    if (child.nodeType === Node.TEXT_NODE) {
      const parts = child.textContent.split(/(\s+)/).filter(Boolean).map((part) => {
        if (/^\s+$/.test(part)) return document.createTextNode(" ");
        const span = document.createElement("span");
        span.className = "w";
        span.style.setProperty("--w", index++);
        span.textContent = part;
        return span;
      });
      child.replaceWith(...parts);
    } else if (child.dataset.s) {
      child.classList.add("w");
      child.style.setProperty("--w", index++);
    } else words(child);
  }
}
for (const line of document.querySelectorAll(".line")) {
  index = 0;
  words(line);
}

/* From symbols to vectors. The facts are triples of the UMLS training set. The vectors are
   schematic, in two dimensions and chosen so that head + treats = tail holds exactly; the
   entities nearest to the query's head + treats are those the real model ranks first for
   this query, in its order. One set of nodes has two layouts: the graph, and the plane. */
const kg = (() => {
  const wrap = document.getElementById("kg");
  const svg = wrap.querySelector("svg");
  const make = (tag, attrs = {}, parent = svg, text) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    parent.append(node);
    return node;
  };
  const LEFT = [-13, 5, "end"];
  const RIGHT = [16, 5, "start"];
  const MOVE = [0.38, -0.07]; // treats
  const X = (x) => 120 + 620 * x;
  const Y = (y) => 320 - 620 * y;
  // graph: the position in the graph; at: the vector; lit: the beat that lights it (1: always)
  // and after which delay; place: the rank for the query
  const E = {
    A: { name: "antibiotic", graph: [205, 56], at: [0.24, 0.38], label: LEFT, lit: [1, 0] },
    D: { name: "disease or syndrome", graph: [520, 54], from: "A", label: [16, -5, "start"], lit: [1, 0], place: 2 },
    M: { name: "medical device", graph: [240, 300], at: [0.27, 0.12], label: LEFT, lit: [2, 0] },
    I: { name: "injury or poisoning", graph: [590, 256], from: "M", label: RIGHT, lit: [2, 1], place: 3 },
    P: { name: "pharmacologic substance", graph: [195, 178], at: [0.25, 0.27], label: LEFT, lit: [3, 0] },
    N: { name: "neoplastic process", graph: [612, 150], at: [0.7, 0.23], label: RIGHT, lit: [3, 0.4], place: 1 },
    Q: { name: "?", graph: [405, 214], from: "P", lit: [3, 1] }, // head + treats of the query
  };
  for (const node of Object.values(E)) {
    if (node.from) node.at = E[node.from].at.map((x, i) => Math.round((x + MOVE[i]) * 100) / 100);
    node.px = [X(node.at[0]), Y(node.at[1])];
  }
  const vector = (v) => `[${v.map((x) => x.toFixed(2)).join(", ")}]`.replace(/-/g, "−");

  /* An arrow between two points, short of both: its line, its tip and its middle. */
  function arrow([x1, y1], [x2, y2], gap = 13) {
    const length = Math.hypot(x2 - x1, y2 - y1);
    const [ux, uy] = [(x2 - x1) / length, (y2 - y1) / length];
    const [sx, sy, ex, ey] = [x1 + ux * 11, y1 + uy * 11, x2 - ux * gap, y2 - uy * gap];
    return {
      line: `M${sx} ${sy}L${ex - ux * 7} ${ey - uy * 7}`,
      tip: `M${ex} ${ey}L${ex - ux * 9 - uy * 4} ${ey - uy * 9 + ux * 4}L${ex - ux * 9 + uy * 4} ${ey - uy * 9 - ux * 4}Z`,
      mid: [(sx + ex) / 2, (sy + ey) / 2],
    };
  }

  // ---- the triple as words: one row per fact, and one for the query
  const h = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const rows = wrap.querySelector(".triples");
  for (const [name, head, tail] of [["one", "A", "D"], ["two", "M", "I"], ["three", "P", "Q"]]) {
    const row = h("div", `triple ${name}`);
    const slot = (kind, word, role, v, i) => {
      const el = h("div", `slot ${kind}`);
      const sub = h("span", "sub");
      const vec = h("i", "vec", vector(v));
      vec.style.setProperty("--i", i);
      sub.append(h("i", "role", role), vec);
      el.append(h("b", "", word), sub);
      return el;
    };
    const op = (a, b) => {
      const el = h("div", "op");
      el.append(h("span", "a", a), h("span", "b", b));
      return el;
    };
    row.append(slot("h", E[head].name, "head", E[head].at, 0), op("—", "+"), slot("r", "treats", "predicate", MOVE, 1),
      op("→", "≈"), slot("t", E[tail].name, "tail", E[tail].at, 2));
    rows.append(row);
  }

  // ---- the plane, behind the drawing
  const grid = make("g", { class: "grid" });
  for (let i = 0; i <= 10; i++) make("line", { class: i ? "" : "axis", x1: X(i / 10), x2: X(i / 10), y1: Y(0), y2: Y(0.45) }, grid);
  for (let j = 0; j <= 4; j++) make("line", { class: j ? "" : "axis", x1: X(0), x2: X(1), y1: Y(j / 10), y2: Y(j / 10) }, grid);
  for (const v of [0, 0.5, 1]) make("text", { x: X(v), y: Y(0) + 17, "text-anchor": "middle" }, grid, v);
  for (const v of [0.2, 0.4]) make("text", { x: X(0) - 9, y: Y(v) + 3.5, "text-anchor": "end" }, grid, v);
  make("text", { x: X(0.75), y: Y(0) + 17, "text-anchor": "middle" }, grid, "dimension 1");
  make("text", { x: X(0) + 9, y: Y(0.45) + 9 }, grid, "dimension 2");
  const others = make("g", { class: "others" }); // the other entities
  const random = KGCP.rng(11);
  const [qx, qy] = E.Q.px;
  for (let made = 0; made < 40; ) {
    const [x, y] = [132 + random() * 600, 48 + random() * 262];
    const near = Object.values(E).some((node) => Math.hypot(x - node.px[0], y - node.px[1]) < 34);
    const onLabel = (x < 300 && y > 66 && y < 264) || (x > 512 && x < 664 && y > 98 && y < 132) ||
      (x > 566 && x < 710 && y > 166 && y < 192) || (x > 536 && x < 690 && y > 278 && y < 302);
    if (near || onLabel || Math.hypot(x - qx, y - qy) < 112) continue;
    make("circle", { cx: x, cy: y, r: 2 }, others);
    made++;
  }
  for (const node of Object.values(E)) {
    if (!node.place) continue;
    make("circle", { class: "ring", cx: qx, cy: qy, r: Math.hypot(node.px[0] - qx, node.px[1] - qy), style: `--n:${node.place - 1}` });
    make("line", { class: "spoke", x1: qx, y1: qy, x2: node.px[0], y2: node.px[1] }); // its distance, a bar to be
  }

  // ---- edges and nodes, drawn where the layout puts them
  const edges = [
    { from: "A", to: "P", text: "is a", kind: "other", label: [9, 4, "start"] },
    { from: "N", to: "D", text: "affects", kind: "other", label: [10, 12, "start"] },
    { from: "M", to: "I", text: "treats", kind: "lit2", delay: 1, label: [0, -10, "middle"] },
    { from: "P", to: "Q", text: "treats", kind: "query", delay: 1, label: [0, -10, "middle"] },
    { from: "A", to: "D", text: "treats", kind: "lit1", label: [0, -10, "middle"] },
  ];
  for (const edge of edges) {
    edge.g = make("g", { class: edge.kind, style: `--d:${edge.delay || 0}s` });
    edge.line = make("path", { class: "edge" }, edge.g);
    edge.tip = make("path", { class: "tip" }, edge.g);
    edge.word = make("text", { class: "edge-label", "text-anchor": edge.label[2] }, edge.g, edge.text);
  }
  const coords = { R: make("text", { class: "coord", "text-anchor": "middle" }, svg, vector(MOVE)) };
  for (const [name, from, to] of [["a2", "M", "I"], ["aq", "P", "Q"]]) { // copies of the first arrow
    const a = arrow(E[from].px, E[to].px, to === "Q" ? 16 : 13);
    const g = make("g", { class: `copy ${name}`, style: `--dx:${E.A.px[0] - E[from].px[0]}px;--dy:${E.A.px[1] - E[from].px[1]}px` });
    make("path", { class: "edge", d: a.line }, g);
    make("path", { class: "tip", d: a.tip }, g);
  }
  for (const [key, node] of Object.entries(E)) {
    node.g = make("g", { class: `lit${node.lit[0]}${node.place ? " ranked" : ""}`, style: `--d:${node.lit[1]}s;--n:${(node.place || 1) - 1}` });
    if (key === "Q") {
      make("circle", { class: "unknown", r: 11 }, node.g);
      make("text", { class: "mark", y: 4.5, "text-anchor": "middle" }, node.g, "?");
      continue;
    }
    make("circle", { class: "node", r: 4.5 }, node.g);
    if (node.place) make("text", { class: "place", y: 3.6, "text-anchor": "middle" }, node.g, node.place);
    make("text", { x: node.label[0], y: node.label[1], "text-anchor": node.label[2] }, node.g, node.name);
    if (key === "A" || key === "D") {
      // under the head's name; above the tail's, clear of its neighbors
      const dy = key === "A" ? 16 : -16;
      coords[key] = make("text", { class: "coord", x: node.label[0], y: node.label[1] + dy, "text-anchor": node.label[2] }, node.g, vector(node.at));
    }
  }

  let t = 0; // 0: the graph, 1: the plane
  const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);
  function draw() {
    const at = (node) => [0, 1].map((i) => node.graph[i] + (node.px[i] - node.graph[i]) * t);
    for (const node of Object.values(E)) node.g.setAttribute("transform", `translate(${at(node).join(" ")})`);
    for (const edge of edges) {
      const a = arrow(at(E[edge.from]), at(E[edge.to]), edge.to === "Q" ? 16 : 13);
      edge.line.setAttribute("d", a.line);
      edge.tip.setAttribute("d", a.tip);
      edge.word.setAttribute("x", a.mid[0] + edge.label[0]);
      edge.word.setAttribute("y", a.mid[1] + edge.label[1]);
      if (edge.kind === "other") edge.g.style.opacity = 1 - t; // the other predicates leave
      if (edge.kind === "lit1") {
        coords.R.setAttribute("x", a.mid[0]);
        coords.R.setAttribute("y", a.mid[1] + 21);
      }
    }
  }
  draw();

  let frame = 0;
  let settle = 0;
  function to(target, duration = 1400) {
    cancelAnimationFrame(frame);
    clearTimeout(settle);
    const from = t;
    if (from === target) return;
    if (!duration) return ((t = target), draw());
    const start = performance.now();
    const step = (now) => {
      const u = Math.min(1, (now - start) / duration);
      t = from + (target - from) * ease(u);
      draw();
      if (u < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    settle = setTimeout(() => ((t = target), draw()), duration + 150); // also when no frames are drawn
  }

  /* The numbers under the words fly to where the nodes are going: the two points of the
     fact and its arrow. */
  let ghosts = [];
  function fly() {
    const pairs = [[".one .h .vec", coords.A, 0], [".one .t .vec", coords.D, 150], [".one .r .vec", coords.R, 300]];
    const now = t;
    t = 1;
    draw(); // where the labels will be
    const ends = pairs.map(([, target]) => target.getBoundingClientRect());
    t = now;
    draw();
    pairs.forEach(([selector, , delay], i) => {
      const source = wrap.querySelector(selector);
      const [a, b] = [source.getBoundingClientRect(), ends[i]];
      const ghost = h("span", "ghost", source.textContent);
      ghost.style.cssText = `left:${a.left}px;top:${a.top}px;font:${getComputedStyle(source).font}`;
      document.body.append(ghost);
      ghost.animate(
        [
          { transform: "none", opacity: 0 },
          { opacity: 1, offset: 0.15 },
          { transform: `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${b.height / a.height})`, opacity: 1 },
        ],
        { duration: 1250, delay, easing: "cubic-bezier(.65, 0, .35, 1)", fill: "both" },
      );
      ghosts.push(ghost);
    });
  }
  const land = () => {
    ghosts.forEach((ghost) => ghost.remove());
    ghosts = [];
  };

  /* The distances of the nearest entities turn into the first bars of the ranking, and
     their names into its first rows. */
  function flyToRanking() {
    const rows = [...document.querySelectorAll("#rank .row")];
    const box = svg.getBoundingClientRect();
    const scale = box.width / 760;
    const screen = ([x, y]) => [box.left + x * scale, box.top + y * scale];
    const [sx, sy] = screen(E.Q.px);
    const easing = "cubic-bezier(.65, 0, .35, 1)";
    for (const node of Object.values(E)) {
      if (!node.place) continue;
      const row = rows[node.place - 1];
      const delay = (node.place - 1) * 90;
      const [x, y] = screen(node.px);
      const track = row.querySelector(".track").getBoundingClientRect();
      const width = track.width * parseFloat(row.style.getPropertyValue("--p"));
      const bar = h("i", "ghost-bar");
      document.body.append(bar);
      bar.animate(
        [
          { transform: `translate(${sx}px, ${sy - 1}px) rotate(${Math.atan2(y - sy, x - sx)}rad)`, width: `${Math.hypot(x - sx, y - sy)}px`, height: "2px", background: "#5cf2b0" },
          { transform: `translate(${track.left}px, ${track.top}px) rotate(0rad)`, width: `${width}px`, height: `${track.height}px`, background: "#e9eae6" },
        ],
        { duration: 1000, delay, easing, fill: "both" },
      );
      const from = node.g.querySelector("text:not(.place):not(.coord)").getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(row.querySelector(".name"));
      const target = range.getBoundingClientRect();
      const name = h("span", "ghost", node.name);
      name.style.cssText = `left:${from.left}px;top:${from.top}px;font:${14 * scale}px/${from.height}px var(--sans);color:var(--ink)`;
      document.body.append(name);
      name.animate(
        [{ transform: "none" }, { transform: `translate(${target.left - from.left}px, ${target.top - from.top}px) scale(${target.height / from.height})`, color: "#b9bcc2" }],
        { duration: 1000, delay, easing, fill: "both" },
      );
      ghosts.push(bar, name);
    }
  }

  /* Scene 1 is the graph. In scene 2 the words get their numbers, the graph moves into the
     plane, and the move of the first fact is applied to the second fact and to the query.
     Arriving from a later scene shows scene 2 as it ended. */
  const BEATS = ["v", "p", "landed", "eq", "f2", "q", "rk"];
  let timers = [];
  let previous = 0;
  function show(k, landed) {
    timers.forEach(clearTimeout);
    timers = [];
    land();
    if (STILL) previous = Infinity; // as from a later scene
    const state = (...names) => (wrap.className = ["on", ...names].join(" "));
    const at = (ms, action) => timers.push(setTimeout(action, ms));
    const add = (ms, name) => at(ms, () => wrap.classList.add(name));
    let flying = false; // to the ranking: `landed` is called when its first rows have arrived
    if (k < 1 || k > 8) wrap.classList.remove("on");
    else if (k === 1) (state("s1"), to(0, previous === 2 ? 1100 : 0));
    else if (k === 2 && previous > 2) (state("s2", ...BEATS), to(1, 0));
    else if (k === 2) {
      state("s2");
      add(400, "v");
      at(1250, () => (wrap.classList.add("p"), to(1), fly()));
      at(2850, () => (wrap.classList.add("landed"), land()));
      add(3100, "eq");
      add(4200, "f2");
      add(5500, "q");
      add(6800, "rk");
    } else if (k === 3 && previous === 2 && wrap.classList.contains("rk")) {
      flying = true;
      wrap.classList.add("spokes"); // the three distances, drawn
      at(600, () => (flyToRanking(), state("s3")));
      at(1850, () => (landed(), requestAnimationFrame(land)));
    } else if (k >= 4 && k <= 8) (state("s3", "norow"), to(1, 0)); // the problem and the usual fix: other queries too
    else (state("s3"), to(1, 0)); // around it, only the row of the query stays
    previous = k;
    return flying;
  }
  return { show };
})();

/* The problem. Scene 4: beside the ranking of the story's query, the ranking of a query
   whose first answer is wrong, although its score is the better one. Scene 5: the first
   answer of every test query. All of it is computed from the model's outputs. */
const problem = (() => {
  const pair = document.getElementById("pair");
  const rank2 = document.getElementById("rank2");
  const strip = document.getElementById("strip");
  const svg = strip.querySelector("svg");
  const a = STORY.ranking("pharmacologic substance", "treats", "neoplastic process");
  const b = STORY.ranking("vitamin", "affects", "neoplastic process");
  const h = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  // ---- the two rankings
  for (const [query, el] of [[a, pair.querySelector(".q.left")], [b, pair.querySelector(".q.right")]]) {
    el.append(h("b", "", query.head), h("span", "", "+"), h("b", "", query.predicate), h("span", "", "≈"), h("i", "", "?"));
  }
  const row = (candidate, i, className, name = candidate.name) => {
    const el = h("div", `row ${className}`);
    el.style.cssText = `--p:${candidate.p};--i:${i}`;
    const track = h("span", "track");
    track.append(h("i", "bar"), h("span", "val", candidate.value));
    el.append(h("span", "name", name), track);
    return el;
  };
  rank2.className = "rank distance";
  // The best-ranked true answer of the second query: right below the rows shown, or after a gap.
  const next = b.truth.rank === b.rows.length + 1;
  rank2.append(
    ...b.rows.map((candidate, i) => row(candidate, i, candidate.right ? "" : i === 0 ? "wrong" : "")),
    ...(next ? [] : [h("div", "more", "⋮")]),
    row(b.truth, 4, "truth answer", next ? b.truth.name : `${b.truth.rank} · ${b.truth.name}`),
  );
  const verdict = pair.querySelector(".verdict");
  verdict.append("The wrong answer has the better score: ", h("b", "", b.rows[0].value), " against ", h("b", "", a.rows[0].value), ".");

  // ---- every query as a dot: right first answers stack above the axis, wrong ones below
  const make = (tag, attrs = {}, parent = svg, text) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    parent.append(node);
    return node;
  };
  const [W, BINS, COLS, PITCH] = [760, 48, 3, 5];
  const bins = Array.from({ length: BINS }, () => ({ r: [], w: [] }));
  const binOf = (first) => bins[Math.min(BINS - 1, Math.floor(first.p * BINS))][first.right ? "r" : "w"];
  const told = [a.key, b.key]; // the two queries of scene 4 end their stacks
  for (const first of STORY.firsts) if (!told.includes(first.key)) binOf(first).push(first.key);
  for (const first of STORY.firsts) if (told.includes(first.key)) binOf(first).push(first.key);
  const rows = (side) => Math.ceil(Math.max(...bins.map((bin) => bin[side].length)) / COLS);
  const base = 30 + rows("r") * PITCH + 8; // the axis
  const height = base + 20 + rows("w") * PITCH + 34;
  svg.setAttribute("viewBox", `0 0 ${W} ${height}`);
  make("line", { class: "axis", x1: 0, x2: W, y1: base, y2: base });
  for (let d = 0; d <= STORY.far; d += 5) make("text", { x: (d / STORY.far) * W, y: base + 13, "text-anchor": d ? "middle" : "start" }, svg, d ? `−${d}` : "0");
  const marks = {};
  bins.forEach((bin, n) => {
    for (const side of ["r", "w"]) {
      bin[side].forEach((key, j) => {
        const cx = (n + 0.5) * (W / BINS) + ((j % COLS) - (COLS - 1) / 2) * PITCH;
        const cy = side === "r" ? base - 8 - Math.floor(j / COLS) * PITCH : base + 22 + Math.floor(j / COLS) * PITCH;
        make("circle", { class: `d${side}`, cx, cy, r: 1.9, style: `--b:${n}` });
        if (told.includes(key)) marks[key] = [cx, cy];
      });
    }
  });
  const big = (y, side, className, word) => {
    make("text", { class: `big ${className}`, x: 0, y, "data-s": side });
    make("text", { x: 0, y: y + 16 }, svg, word);
  };
  big(base - 46, "firstRight", "", "first answer right");
  big(base + 62, "firstWrong", "bad", "first answer wrong");
  for (const [query, up] of [[a, true], [b, false]]) { // where the two queries of scene 4 are
    const [cx, cy] = marks[query.key];
    const g = make("g", { class: "note" });
    const y = up ? 12 : height - 8;
    make("line", { x1: cx, x2: cx, y1: cy + (up ? -6 : 6), y2: y + (up ? 5 : -14) }, g);
    make("circle", { cx, cy, r: 4.5 }, g);
    make("text", { x: cx, y, "text-anchor": "middle" }, g, `${query.head} + ${query.predicate} · ${query.rows[0].value}`);
    query.dot = [cx, cy];
  }

  /* The first answers of the two rankings fly to their dots. */
  let ghosts = [];
  function fly() {
    const box = svg.getBoundingClientRect();
    const scale = box.width / W;
    for (const [query, el, color] of [[a, document.getElementById("rank"), "#5cf2b0"], [b, rank2, "#ff6b5e"]]) {
      const track = el.querySelector(".row .track").getBoundingClientRect();
      const from = [track.left + track.width * query.rows[0].p, track.top + track.height / 2];
      const to = [box.left + query.dot[0] * scale, box.top + query.dot[1] * scale];
      const ghost = h("i", "ghost-dot");
      ghost.style.background = color;
      document.body.append(ghost);
      ghost.animate([{ transform: `translate(${from[0]}px, ${from[1]}px)` }, { transform: `translate(${to[0]}px, ${to[1]}px)` }],
        { duration: 1000, easing: "cubic-bezier(.65, 0, .35, 1)", fill: "both" });
      ghosts.push(ghost);
    }
  }

  let timers = [];
  function show(k, before) {
    timers.forEach(clearTimeout);
    timers = [];
    ghosts.forEach((ghost) => ghost.remove());
    ghosts = [];
    const later = (ms, action) => timers.push(setTimeout(action, ms));
    const reveal = (on) => [pair, document.getElementById("rank")].forEach((el) => el.classList.toggle("told", on));
    pair.classList.toggle("on", k === 4);
    if (k !== 4) (reveal(false), rank2.classList.remove("show-bars"));
    else if (before === 5) (reveal(true), rank2.classList.add("show-bars")); // back: as it ended
    else {
      later(500, () => rank2.classList.add("show-bars"));
      later(2300, () => reveal(true));
    }
    strip.classList.toggle("on", k === 5);
    strip.classList.toggle("noted", k === 5 && before !== 4);
    if (k === 5 && before === 4) {
      fly();
      later(1050, () => (strip.classList.add("noted"), ghosts.forEach((ghost) => ghost.remove())));
    }
  }
  return { show };
})();

/* Probability calibration, scenes 6 to 8. Scene 6: how Platt scaling works. Scene 7: what
   it takes for granted. Scene 8: it needs false triples, a knowledge graph has none, and
   every probability follows the number of generated ones. All of it is fitted here, on the
   scores of the model. */
const calib = (() => {
  const wrap = document.getElementById("calib");
  const svg = wrap.querySelector("svg");
  const make = (tag, attrs = {}, parent = svg, text) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    parent.append(node);
    return node;
  };
  const html = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  // The first answers of the two queries of scene 4, as triples: one true, one false.
  const fact = STORY.ranking("pharmacologic substance", "treats", "neoplastic process");
  const lie = STORY.ranking("vitamin", "affects", "neoplastic process");
  const triple = (query) => `(${query.head}, ${query.predicate}, ${query.rows[0].name})`;
  const percent = (p) => `${Math.round(100 * p)}%`;
  const count = (n) => n.toLocaleString("en");

  const pos = STORY.positives;
  const RATIOS = [1, 10, 100]; // generated negatives per true triple
  const neg = RATIOS.map((per) => STORY.negatives(per));
  const fits = neg.map((list) => STORY.platt(pos, list));
  const sigmoid = (fit, x) => 1 / (1 + Math.exp(-(fit.slope * x + fit.offset)));
  const most = (list) => list.reduce((a, b) => Math.max(a, b), 0);
  const far = Math.ceil(Math.max(most(pos), ...neg.map(most)));

  // ---- geometry: a gutter for the labels, then the scores from 0 to `far`
  const [W, G, BINS, COLS, PITCH, R, BAND] = [760, 140, 48, 4, 3.1, 1.25, 120];
  const wide = (W - G) / BINS;
  const X = (x) => G + (x / far) * (W - G);
  const bins = (list) => {
    const out = new Array(BINS).fill(0);
    for (const x of list) out[Math.min(BINS - 1, Math.floor((x / far) * BINS))]++;
    return out;
  };
  const rows = (n) => Math.ceil(n / COLS);
  const tall = (list) => rows(Math.max(...list)) * PITCH;
  const [up, down] = [bins(pos), neg.map(bins)];
  const railT = 14 + tall(up) + 6; // probability 1
  const railB = railT + BAND; // probability 0, and the axis of the scores
  const height = railB + 22 + tall(down[0]) + 12;
  const Y = (p) => railB - p * BAND;
  svg.setAttribute("viewBox", `0 0 ${W} ${height}`);
  svg.style.setProperty("--half", `${BAND / 2}px`);

  const defs = make("defs");
  const fade = make("linearGradient", { id: "calib-fade", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  make("stop", { offset: 0.5, "stop-color": "#fff" }, fade);
  make("stop", { offset: 1, "stop-color": "#000" }, fade);
  const zone = { x: G, y: railB + 16, width: W - G, height: height - railB - 16 };
  make("rect", { ...zone, fill: "url(#calib-fade)" }, make("mask", { id: "calib-mask", maskUnits: "userSpaceOnUse", ...zone }, defs));

  // ---- between the rails: the probability, the curves and what is read off them
  const band = make("g", { class: "band" });
  for (const p of [1, 0.5, 0]) make("text", { x: G - 10, y: Y(p) + 4, "text-anchor": "end" }, band, percent(p));
  make("line", { class: "half", x1: G, x2: W, y1: Y(0.5), y2: Y(0.5) }, band);
  const path = (f) => {
    let d = "";
    for (let n = 0; n <= 96; n++) d += `${n ? "L" : "M"}${X((n / 96) * far).toFixed(1)} ${Y(f((n / 96) * far)).toFixed(1)}`;
    return d;
  };
  // The same fit on smaller and equal samples, drawn with replacement: it settles as they grow.
  const random = KGCP.rng(7);
  const sample = (list, size) => Array.from({ length: size }, () => list[Math.floor(random() * list.length)]);
  const SIZES = [25, 100, pos.length];
  const fan = make("g", { class: "fan" }, band);
  SIZES.forEach((size, i) => {
    const g = make("g", { class: `f${i}` }, fan);
    for (let n = 0; n < 12; n++) {
      const fit = STORY.platt(sample(pos, size), sample(neg[0], size));
      if (Number.isFinite(fit.slope + fit.offset)) make("path", { d: path((x) => sigmoid(fit, x)) }, g);
    }
  });
  const steps = STORY.isotonic(pos, neg[0]);
  make("path", { class: "iso", d: steps.reduce((d, [x], n) => `${d}H${X(x).toFixed(1)}${steps[n + 1] ? `V${Y(steps[n + 1][1]).toFixed(1)}` : `H${W}`}`, `M${G} ${Y(steps[0][1]).toFixed(1)}`) }, band);
  const curve = make("path", { class: "curve", pathLength: 1 }, band);
  const key = (className, y, color, dash, text) => {
    const g = make("g", { class: `key ${className}` }, band);
    make("line", { x1: W - 24, x2: W, y1: y - 4, y2: y - 4, stroke: color, "stroke-dasharray": dash }, g);
    make("text", { x: W - 32, y, "text-anchor": "end" }, g, text);
  };
  key("k1", railT + 22, "#e9eae6", "4 4", "isotonic regression");
  key("k3", railT + 40, "#5cf2b0", "", `refitted on ${SIZES.join(", ").replace(/, (\d+)$/, " and $1")} triples`);
  const probes = [[fact, "fact", 1], [lie, "lie", -1]].map(([query, className, side]) => {
    const g = make("g", { class: `probe ${className}` }, band);
    return { x: query.rows[0].score, side, line: make("line", {}, g), dot: make("circle", { r: 4 }, g), text: make("text", { "text-anchor": side > 0 ? "start" : "end" }, g) };
  });

  // ---- the labelled triples: true ones above the upper rail, false ones below the lower
  const pile = (list, parent, className, upward) =>
    list.forEach((total, n) => {
      for (let j = 0; j < total; j++) {
        const cx = G + (n + 0.5) * wide + ((j % COLS) - (COLS - 1) / 2) * PITCH;
        const cy = upward ? railT - 5 - Math.floor(j / COLS) * PITCH : railB + 22 + Math.floor(j / COLS) * PITCH;
        make("circle", { class: className, cx: cx.toFixed(1), cy: cy.toFixed(1), r: R, style: `--b:${n}` }, parent);
      }
    });
  const upper = make("g", { class: "upper" });
  make("line", { class: "axis", x1: G, x2: W, y1: railT, y2: railT }, upper);
  pile(up, upper, "dp", true);
  make("text", { class: "big", x: 0, y: railT - 20 }, upper, count(pos.length));
  make("text", { x: 0, y: railT - 4 }, upper, "true triples");
  const lower = make("g", { class: "lower" });
  make("line", { class: "axis", x1: G, x2: W, y1: railB, y2: railB }, lower);
  for (let x = 0; x <= far; x += 5) make("text", { x: X(x), y: railB + 13, "text-anchor": "middle" }, lower, x ? `−${x}` : "0");
  pile(down[0], lower, "dn", false);
  const flood = make("g", { mask: "url(#calib-mask)" }, lower); // more of them than fit: bars that leave the frame
  down[2].forEach((total, n) => {
    if (!total) return;
    make("rect", { class: "nb", x: (G + (n + 0.5) * wide - (COLS * PITCH) / 2).toFixed(1), y: railB + 22 - R, width: COLS * PITCH, height: rows(total) * PITCH,
      style: `--s0:${rows(down[0][n]) / rows(total)};--s1:${rows(down[1][n]) / rows(total)}` }, flood);
  });
  const number = make("text", { class: "big bad", x: 0, y: railB + 48 }, lower);
  const word = make("text", { x: 0, y: railB + 64 }, lower);
  const label = (n, text) => ((number.textContent = count(n)), (word.textContent = text));

  // ---- the curve and the two triples on it, for the fit that is shown
  let current = { ...fits[0] };
  function draw() {
    curve.setAttribute("d", path((x) => sigmoid(current, x)));
    for (const probe of probes) {
      const p = sigmoid(current, probe.x);
      const [x, y] = [X(probe.x), Y(p)];
      for (const [name, value] of [["x1", x], ["x2", x], ["y1", y], ["y2", railB]]) probe.line.setAttribute(name, value);
      probe.dot.setAttribute("cx", x);
      probe.dot.setAttribute("cy", y);
      probe.text.setAttribute("x", x + probe.side * 9);
      probe.text.setAttribute("y", probe.side > 0 ? y - 7 : Math.min(y + 16, railB - 6));
      probe.text.textContent = percent(p);
    }
  }
  let frame, settle;
  function morph(target, duration) {
    cancelAnimationFrame(frame);
    clearTimeout(settle);
    const from = { ...current };
    const start = performance.now();
    const end = () => (cancelAnimationFrame(frame), (current = { ...target }), draw());
    if (!duration) return end();
    const step = (now) => {
      const u = Math.min(1, (now - start) / duration);
      const e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2;
      current = { slope: from.slope + (target.slope - from.slope) * e, offset: from.offset + (target.offset - from.offset) * e };
      draw();
      if (u < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    settle = setTimeout(end, duration + 150); // also when no frames are drawn
  }

  // ---- under the figure: the three steps, the three conditions, the observation
  wrap.querySelector('[data-c="read"]').textContent =
    `The fact ${triple(fact)} scores ${fact.rows[0].value}. It now reads as ${percent(sigmoid(fits[0], fact.rows[0].score))}.`;
  const median = [...pos].sort((a, b) => a - b)[pos.length >> 1];
  wrap.querySelector('[data-c="near"]').textContent = percent(neg[2].filter((x) => x <= median).length / neg[2].length);
  const obs = wrap.querySelector(".obs");
  obs.append(html("span", "h", "generated negatives per true triple"));
  let timers = [];
  const buttons = RATIOS.map((per, r) => {
    const button = html("button", "", count(per));
    button.type = "button";
    button.addEventListener("click", () => {
      timers.forEach(clearTimeout); // the reader takes over
      wrap.classList.add("said");
      pick(r);
    });
    obs.append(button);
    return button;
  });
  const cells = [[fact, "ok", "✓"], [lie, "no", "✗"]].map(([query, className, mark]) => {
    const name = html("span", `t ${className}`);
    name.append(html("i", "", mark), triple(query));
    obs.append(name);
    return RATIOS.map((_, r) => obs.appendChild(html("b", "", percent(sigmoid(fits[r], query.rows[0].score)))));
  });
  /* The fit with RATIOS[r] generated negatives per true triple. */
  function pick(r, { instant = false, seen = true } = {}) {
    wrap.dataset.ratio = r;
    wrap.classList.toggle("flood", r > 0);
    label(neg[r].length, wrap.classList.contains("gen") ? "generated negatives" : "false triples");
    buttons.forEach((button, i) => button.classList.toggle("at", seen && i === r));
    cells.forEach((row) => row.forEach((cell, i) => (seen && i === r && cell.classList.add("shown"), cell.classList.toggle("at", seen && i === r))));
    morph(fits[r], instant ? 0 : 1000);
  }

  const [BEATS, TERMS, LAST] = [["b1", "b2", "b3"], ["t1", "t2", "t3"], ["none", "gen", "flood", "said"]];
  function show(k, before) {
    timers.forEach(clearTimeout);
    timers = [];
    const on = k >= 6 && k <= 8;
    wrap.classList.toggle("on", on);
    if (!on) {
      if (k < 6) wrap.classList.remove(...BEATS, ...TERMS); // played again on the way back in
      return;
    }
    const later = (ms, action) => timers.push(setTimeout(action, ms));
    const add = (ms, name) => later(ms, () => wrap.classList.add(name));
    const back = before > k; // from a later scene: as this one ended
    wrap.classList.remove("c1", "c2", "c3");
    wrap.classList.add(`c${k - 5}`);
    if (k === 8 && back) { // the end of scene 8
      wrap.classList.add(...BEATS, ...LAST);
      wrap.classList.remove(...TERMS);
      cells.flat().forEach((cell) => cell.classList.add("shown"));
      return pick(2, { instant: true });
    }
    wrap.classList.remove(...LAST);
    cells.flat().forEach((cell) => cell.classList.remove("shown"));
    pick(0, { instant: true, seen: false });
    if (k === 6 && !back) {
      wrap.classList.remove(...TERMS);
      [350, 1800, 3300].forEach((ms, n) => add(ms, BEATS[n]));
      return;
    }
    wrap.classList.add(...BEATS);
    wrap.classList.remove(...TERMS);
    if (k === 7 && back) wrap.classList.add(...TERMS);
    if (k === 7 && !back) [500, 1900, 3300].forEach((ms, n) => add(ms, TERMS[n]));
    if (k === 8) {
      later(500, () => (wrap.classList.add("none"), label(0, "false triples in the graph")));
      later(2200, () => (wrap.classList.add("gen"), pick(0, { instant: true })));
      later(4400, () => pick(1));
      later(6600, () => pick(2));
      add(7900, "said");
    }
  }
  draw();
  return { show };
})();

/* Conformal prediction, scenes 9 and 10. Scene 9 is the question, with its two demands.
   Scene 10: the ranking of the story's query on the left; a cut comes down it, and the
   answers above the cut move to the right as the prediction set, with what is promised of
   it. The set, its level and the numbers under it are computed from the model's outputs. */
const conformal = (() => {
  const wrap = document.getElementById("cp");
  const html = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const percent = (x) => `${Math.round(100 * x)}%`;
  const level = STORY.at(0.9);
  const set = level.set; // the names in the 90% prediction set of the query, nearest first
  const query = STORY.ranking("pharmacologic substance", "treats", "neoplastic process", set.length + 1);
  const answer = query.truth.name; // the held-out answer: the only one that is marked

  // ---- left: the ranking, as the model gives it
  wrap.querySelector(".q").append(html("b", "", query.head), html("span", "", "+"), html("b", "", query.predicate), html("span", "", "≈"), html("i", "", "?"));
  const list = wrap.querySelector(".list");
  list.classList.add("rank", "distance");
  list.style.setProperty("--in", set.length);
  const rows = query.rows.map((candidate, i) => {
    const row = html("div", ["row", set.includes(candidate.name) ? "in" : "", candidate.name === answer ? "answer" : ""].join(" "));
    row.style.cssText = `--p:${candidate.p};--i:${i}`;
    const track = html("span", "track");
    track.append(html("i", "bar"), html("span", "val", candidate.value));
    row.append(html("span", "name", candidate.name), track);
    list.append(row);
    return row;
  });
  list.append(html("p", "rest", `+ ${STORY.entities - rows.length} more`), html("i", "cutline"));

  // ---- right: the prediction set, and what is promised of it
  const chips = set.map((name) => wrap.querySelector(".chips").appendChild(html("span", name === answer ? "chip answer" : "chip", name)));
  const texts = { level: percent(level.level), size: set.length, entities: STORY.entities };
  document.querySelectorAll("[data-p]").forEach((node) => (node.textContent = texts[node.dataset.p]));

  // ---- under it: the guarantee at other sample sizes
  const sizes = wrap.querySelector(".sizes");
  const samples = [10, 100, STORY.positives.length].map((n) => STORY.finite(n, level.level));
  const line = (label, values, className = "") => sizes.append(html("span", className, label), ...values.map((value) => html("em", className, value)));
  line("held-out queries", samples.map((sample) => sample.n.toLocaleString("en")), "head");
  line("sets with the true answer", samples.map((sample) => percent(sample.coverage)));
  line("entities per set", samples.map((sample) => sample.size.toFixed(1).replace(/\.0$/, "")));

  /* The answers above the cut move from the ranking into the set. */
  const textBox = (node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect();
  };
  let ghosts = [];
  let timers = [];
  const later = (ms, action) => timers.push(setTimeout(action, ms));
  function fly() {
    rows.filter((row) => row.classList.contains("in")).forEach((row, i) => {
      const name = row.querySelector(".name");
      const [from, to] = [textBox(name), textBox(chips[i])];
      const ghost = html("span", "ghost", name.textContent);
      ghost.style.cssText = `left:${from.left}px;top:${from.top}px;font-size:${getComputedStyle(name).fontSize};line-height:${from.height}px;color:#f3f4f0`;
      document.body.append(ghost);
      ghost.animate(
        [{ transform: "none" }, { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.height / from.height})` }],
        { duration: 800, delay: i * 70, easing: "cubic-bezier(.65, 0, .35, 1)", fill: "both" },
      );
      ghosts.push(ghost);
      later(800 + i * 70, () => (chips[i].classList.add("landed"), ghost.remove()));
    });
  }

  /* In scene 9 the two demands stand alone, where the figure will be. */
  const drop = () => wrap.style.setProperty("--drop", `${wrap.querySelector(".body").offsetHeight}px`);
  addEventListener("resize", drop);

  const BEATS = ["ranked", "cutting", "moving", "vowed", "y1", "y2"];
  function show(k, before) {
    timers.forEach(clearTimeout);
    timers = [];
    ghosts.forEach((ghost) => ghost.remove());
    ghosts = [];
    const on = k === 9 || k === 10;
    wrap.classList.toggle("on", on);
    if (!on) return;
    drop();
    const add = (ms, name) => later(ms, () => wrap.classList.add(name));
    const back = before > k; // from a later scene: as this one ended
    const landed = (yes) => chips.forEach((chip) => chip.classList.toggle("landed", yes));
    wrap.classList.toggle("ask", k === 9);
    if (k === 9) {
      wrap.classList.remove(...BEATS);
      list.classList.remove("show-bars");
      landed(false);
      if (back) return wrap.classList.add("a1", "a2");
      wrap.classList.remove("a1", "a2");
      return [500, 1400].forEach((ms, n) => add(ms, `a${n + 1}`));
    }
    wrap.classList.add("a1", "a2");
    if (back) return (wrap.classList.add(...BEATS), list.classList.add("show-bars"), landed(true));
    wrap.classList.remove(...BEATS);
    landed(false);
    later(500, () => (wrap.classList.add("ranked"), list.classList.add("show-bars")));
    add(2100, "cutting");
    later(3700, () => (wrap.classList.add("moving"), fly()));
    add(5300, "vowed");
    add(6200, "y1");
    add(7100, "y2");
  }
  return { show };
})();

/* Scene 12: what the size of a prediction set says. Two test queries at the same level:
   for one a single answer is enough, the other needs ten. One true answer is marked in
   each set. Arriving from the dots of scene 11, the two queries fly out of them. */
const sizes = (() => {
  const wrap = document.getElementById("two");
  const html = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const picks = [["age group", "exhibits", "behavior"], ["pharmacologic substance", "treats", "neoplastic process"]];
  const level = `${Math.round(100 * STORY.at(0.9).level)}%`;
  const sets = picks.map((pick) => STORY.setOf(STORY.ranking(...pick, 1).index));
  const ROWS = Math.max(...sets.map((set) => set.length)) + 1;
  const SPEED = 0.12; // seconds per row, for both cuts
  const cols = [...wrap.querySelectorAll(".col")];
  const queries = picks.map((pick, side) => {
    const query = STORY.ranking(...pick, ROWS);
    const [set, col] = [sets[side], cols[side]];
    col.style.setProperty("--t", `${(set.length * SPEED).toFixed(2)}s`);
    col.querySelector(".q").append(html("b", "", query.head), html("span", "", "+"), html("b", "", query.predicate), html("span", "", "≈"), html("i", "", "?"));
    const list = col.querySelector(".list");
    list.classList.add("rank", "distance");
    list.style.setProperty("--in", set.length);
    query.rows.forEach((candidate, i) => {
      const row = html("div", ["row", set.includes(candidate.name) ? "in" : "", candidate.name === query.truth.name ? "answer" : ""].join(" "));
      row.style.cssText = `--p:${candidate.p};--i:${i}`;
      const track = html("span", "track");
      track.append(html("i", "bar"), html("span", "val", candidate.value));
      row.append(html("span", "name", candidate.name), track);
      list.append(row);
    });
    list.append(html("p", "rest", `+ ${STORY.entities - ROWS} more`), html("i", "cutline"));
    col.querySelector(".count").append(html("b", "", set.length), html("span", "", `${set.length === 1 ? "entity" : "entities"} for ${level}`));
    return query;
  });
  const lists = cols.map((col) => col.querySelector(".list"));

  let ghosts = [];
  function fly() {
    const dots = document.querySelectorAll("#dots i");
    queries.forEach((query, side) => {
      const dot = dots[STORY.dotOf(query.index)];
      if (!dot) return;
      const [from, to] = [dot.getBoundingClientRect(), cols[side].querySelector(".q").getBoundingClientRect()];
      const ghost = html("i", "ghost-dot");
      ghost.style.background = "#e9eae6";
      document.body.append(ghost);
      ghost.animate(
        [{ transform: `translate(${from.left + from.width / 2}px, ${from.top + from.height / 2}px)` }, { transform: `translate(${to.left + to.width / 2}px, ${to.top + to.height / 2}px)`, opacity: 0.2 }],
        { duration: 900, easing: "cubic-bezier(.65, 0, .35, 1)", fill: "both" },
      );
      ghosts.push(ghost);
    });
  }

  let timers = [];
  function show(k, before) {
    timers.forEach(clearTimeout);
    timers = [];
    ghosts.forEach((ghost) => ghost.remove());
    ghosts = [];
    wrap.classList.toggle("on", k === 12);
    if (k !== 12) return;
    const later = (ms, action) => timers.push(setTimeout(action, ms));
    const bars = (yes) => lists.forEach((list) => list.classList.toggle("show-bars", yes));
    if (before > k) return (wrap.classList.add("shown", "cutting", "said"), bars(true)); // back: as it ended
    wrap.classList.remove("shown", "cutting", "said");
    bars(false);
    const start = before === 11 ? 950 : 400;
    if (before === 11) fly();
    later(start, () => (wrap.classList.add("shown"), bars(true), ghosts.forEach((ghost) => ghost.remove())));
    later(start + 1500, () => wrap.classList.add("cutting"));
    later(start + 1500 + 1000 * SPEED * (ROWS - 1) + 900, () => wrap.classList.add("said"));
  }
  return { show };
})();

/* Scenes 13 to 15: how conformal prediction works. Scene 13: two blocks, calibration and
   set construction, each with its inputs and its output; the threshold goes from the
   first to the second. Scene 14: the first block grows and shows, on a few held-out
   queries, how the threshold is found. Scene 15: the second block grows and applies the
   threshold to the story's query. The numbers are Softmax shares, since the sets use the
   Softmax score: a candidate is kept if its share reaches that of the threshold. */
const steps = (() => {
  const wrap = document.getElementById("steps");
  const html = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const percent = (x) => `${(100 * x).toFixed(x >= 0.0995 ? 1 : 2)}%`;
  const level = STORY.at(0.9);
  const sample = STORY.illustration(19, level.level); // a few held-out queries, for illustration
  const tau = `τ̂ = ${percent(sample.threshold)}`;
  const texts = { n: sample.values.length, tau, size: level.set.length, entities: STORY.entities };
  document.querySelectorAll("[data-q]").forEach((node) => (node.textContent = texts[node.dataset.q]));

  // ---- scene 14: one bar per held-out query, the share of its true answer (log scale)
  const svg = wrap.querySelector(".a svg");
  const make = (tag, attrs = {}, parent = svg, text) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    parent.append(node);
    return node;
  };
  const [W, H, LEFT, TOP, FOOT, LOW] = [520, 196, 44, 24, 152, 0.005];
  const n = sample.values.length;
  const slot = (W - LEFT - 6) / n;
  const Y = (share) => FOOT - ((Math.log10(Math.max(share, LOW)) - Math.log10(LOW)) / -Math.log10(LOW)) * (FOOT - TOP);
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.style.setProperty("--slot", `${slot}px`);
  make("text", { x: LEFT, y: 10 }, svg, "Softmax share of the true answer · log scale");
  for (const share of [1, 0.1, 0.01]) {
    make("line", { class: "grid", x1: LEFT, x2: W - 6, y1: Y(share), y2: Y(share) });
    make("text", { x: LEFT - 6, y: Y(share) + 3.5, "text-anchor": "end" }, svg, `${100 * share}%`);
  }
  make("line", { class: "grid", x1: LEFT, x2: W - 6, y1: FOOT, y2: FOOT });
  const random = KGCP.rng(5);
  const mixed = sample.values.map((_, j) => j); // where each bar stands before the sort
  for (let j = n - 1; j > 0; j--) {
    const other = Math.floor(random() * (j + 1));
    [mixed[j], mixed[other]] = [mixed[other], mixed[j]];
  }
  sample.values.forEach((share, j) => {
    const picked = j === sample.k - 1 ? " pick" : j >= sample.k ? " beyond" : "";
    make("rect", { class: `bar${picked}`, x: LEFT + (slot - 14) / 2, y: Y(share), width: 14, height: FOOT - Y(share), rx: 2, style: `--u:${mixed[j]};--s:${j}` });
    make("text", { class: `place${picked}`, x: LEFT + (j + 0.5) * slot, y: FOOT + 13, "text-anchor": "middle" }, svg, j + 1);
  });
  const cutoff = make("g", { class: "cutoff" });
  make("line", { x1: LEFT, x2: W - 6, y1: Y(sample.threshold), y2: Y(sample.threshold) }, cutoff);
  make("text", { x: LEFT - 6, y: Y(sample.threshold) + 3.5, "text-anchor": "end" }, cutoff, percent(sample.threshold));
  make("text", { x: W - 8, y: Y(sample.threshold) - 6, "text-anchor": "end" }, cutoff, "τ̂");
  make("text", { x: LEFT + sample.k * slot, y: FOOT + 30, "text-anchor": "end" }, cutoff, `⌈(${n} + 1) × ${level.level}⌉ = ${sample.k}`);

  // ---- scene 15: the candidates of the story's query against the threshold
  const query = STORY.ranking("pharmacologic substance", "treats", "neoplastic process", 1);
  wrap.querySelector(".b .q").append(html("b", "", query.head), html("span", "", "+"), html("b", "", query.predicate), html("span", "", "≈"), html("i", "", "?"));
  const rows = STORY.shares(query.index, level.set.length + 1);
  const most = Math.ceil(Math.max(...rows.map((row) => row.share)) * 20) / 20; // the end of the axis
  const list = wrap.querySelector(".slist");
  list.style.setProperty("--tau", sample.threshold / most);
  rows.forEach((candidate, i) => {
    const row = html("div", ["srow", level.set.includes(candidate.name) ? "in" : "", candidate.answer ? "answer" : ""].join(" "));
    row.style.cssText = `--w:${candidate.share / most};--i:${i}`;
    const track = html("span", "track");
    track.append(html("i", "fill"));
    const value = html("span", "value");
    value.append(html("span", "raw", candidate.value), html("span", "share", percent(candidate.share)));
    row.append(html("span", "label", candidate.name), track, value);
    list.append(row);
  });
  const limit = html("i", "limit");
  limit.append(html("span", "", tau));
  list.append(limit);

  /* A text travels from one place to another: the threshold, from where it comes out to
     where it goes in. */
  const textBox = (node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect();
  };
  let ghosts = [];
  function fly(source, target, text) {
    const [from, to] = [textBox(source), textBox(target)];
    const ghost = html("span", "ghost", text);
    ghost.style.cssText = `left:${from.left}px;top:${from.top}px;font:${getComputedStyle(source).font};line-height:${from.height}px`;
    document.body.append(ghost);
    ghost.animate(
      [{ transform: "none" }, { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.height / from.height})` }],
      { duration: 800, easing: "cubic-bezier(.65, 0, .35, 1)", fill: "both" },
    );
    ghosts.push(ghost);
  }

  const [OVERVIEW, CALIBRATION, CONSTRUCTION] = [["i1", "o1", "i2", "o2", "noted"], ["k1", "k2", "k3"], ["c1", "c2", "c3", "c4"]];
  let timers = [];
  function show(k, before) {
    timers.forEach(clearTimeout);
    timers = [];
    ghosts.forEach((ghost) => ghost.remove());
    ghosts = [];
    const on = k >= 13 && k <= 15;
    wrap.classList.toggle("on", on);
    if (!on) return;
    const later = (ms, action) => timers.push(setTimeout(action, ms));
    const add = (ms, name) => later(ms, () => wrap.classList.add(name));
    const set = (names, yes) => names.forEach((name) => wrap.classList.toggle(name, yes));
    const back = before > k; // from a later scene: as this one ended
    wrap.classList.remove("p13", "p14", "p15");
    wrap.classList.add(`p${k}`);
    wrap.classList.toggle("z1", k === 14);
    wrap.classList.toggle("z2", k === 15);
    set(OVERVIEW, k > 13 || back);
    set(CALIBRATION, k > 14 || (k === 14 && back));
    set(CONSTRUCTION, k === 15 && back);
    if (back) return;
    if (k === 13) {
      add(500, "i1");
      add(1700, "o1");
      later(2500, () => fly(wrap.querySelector(".a .outs .tau"), wrap.querySelector(".b .ins .tau"), "threshold τ̂"));
      later(3300, () => (wrap.classList.add("i2"), ghosts.forEach((ghost) => ghost.remove())));
      add(4500, "o2");
      add(5300, "noted");
    } else if (k === 14) {
      [1100, 2700, 4300].forEach((ms, j) => add(ms, CALIBRATION[j]));
    } else {
      add(1100, "c1");
      add(2300, "c2");
      later(3500, () => fly(wrap.querySelector(".a .mini .tau"), limit.firstChild, tau));
      later(4300, () => (wrap.classList.add("c3"), ghosts.forEach((ghost) => ghost.remove())));
      add(5600, "c4");
    }
  }
  return { show };
})();

/* Scenes 16 and 17: what the library provides. Scene 16: its components, and the published
   methods as combinations of them (one is lit at a time, a click picks it); below, the
   six scores on the model of this story, computed on the first visit. Scene 17: the
   models it takes and the benchmark. */
const library = (() => {
  const parts = [...document.querySelectorAll(".parts [data-part]")];
  const recipes = [...document.querySelectorAll(".recipes li")];
  const pick = (chosen) => {
    recipes.forEach((recipe) => recipe.classList.toggle("lit", recipe === chosen));
    const uses = chosen.dataset.uses.split(" ");
    parts.forEach((part) => part.classList.toggle("lit", uses.includes(part.dataset.part)));
  };
  let turning;
  recipes.forEach((recipe) => recipe.addEventListener("click", () => (clearInterval(turning), pick(recipe))));

  const six = document.querySelector(".six");
  const NAMES = { neg: "Neg", minmax: "MinMax", softmax: "Softmax", aps: "APS", raps: "RAPS", rank: "Rank" };
  const cell = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    six.append(node);
  };
  function measure() { // six scores, 100 random splits each: only when the scene is first seen
    if (six.childElementCount) return;
    const results = STORY.byScore(STORY.at(0.9).level);
    cell("span", "", "");
    results.forEach((result) => cell("span", "name", NAMES[result.name]));
    cell("span", "", "entities per set");
    results.forEach((result) => cell("b", "", result.size.toFixed(1)));
    cell("span", "", "sets with the true answer");
    results.forEach((result) => cell("em", "", `${(100 * result.coverage).toFixed(1)}%`));
  }

  /* The benchmark of prediction sets (data/benchmark.js, from old/results/conformal): per
     dataset the number of models, the range of their coverage with the Softmax score, and
     the scores with the smallest sets under marginal calibration. */
  const BENCHMARK = window.KGCP_DATA.benchmark.datasets.map((row) => [
    row.dataset,
    row.models,
    [...new Set(row.coverage.map((x) => x.toFixed(3)))].join("–"),
    row.smallest.map((score) => NAMES[score]).join(", "),
    row.size >= 100 ? row.size.toLocaleString("en") : row.size.toFixed(1),
  ]);
  const table = document.querySelector(".bench table");
  const line = (tag, values) => {
    const row = table.insertRow();
    values.forEach((value, n) => {
      const item = document.createElement(tag);
      item.textContent = value;
      if (tag === "td" && n !== 0 && n !== 3) item.className = "num";
      row.append(item);
    });
  };
  line("th", ["Dataset", "Models", "Coverage (Softmax)", "Smallest sets with", "Entities per set"]);
  BENCHMARK.forEach((row) => line("td", row));

  let waiting;
  function show(k) {
    clearInterval(turning);
    clearTimeout(waiting);
    if (k !== 16) return;
    let turn = 0;
    pick(recipes[0]);
    turning = setInterval(() => pick(recipes[++turn % recipes.length]), 2200);
    waiting = setTimeout(measure, 900);
  }
  return { show };
})();

/* The install line of the last screen copies itself. Where the clipboard is not allowed
   (a page opened as a file, in some browsers), it selects itself instead. */
for (const chip of document.querySelectorAll(".pip")) {
  chip.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(chip.textContent);
      chip.classList.add("copied");
      setTimeout(() => chip.classList.remove("copied"), 1600);
    } catch {
      getSelection().selectAllChildren(chip);
    }
  });
}

render(); // after every figure is built: fills all [data-s]

const scenes = [...document.querySelectorAll(".scene")];
let before = 0; // the scene shown before this one
const pips = document.querySelector(".pips");
pips.append(...scenes.map(() => document.createElement("i")));
STORY.scroll({
  steps: scenes.length,
  snap: "mandatory",
  onStep(k) {
    document.body.dataset.step = k;
    scenes.forEach((scene, i) => {
      scene.classList.toggle("on", i === k);
      scene.classList.toggle("past", i < k);
    });
    [...pips.children].forEach((pip, i) => pip.classList.toggle("on", i === k));
    const flying = kg.show(k, () => rank.classList.add("flown", "show-bars"));
    rank.classList.toggle("on", k === 3 || k === 4);
    rank.classList.toggle("pair", k === 4 || k === 5); // beside the second ranking
    if (k < 3) rank.classList.remove("flown");
    if (!flying) rank.classList.toggle("show-bars", k >= 3);
    const from = STILL ? k + 1 : before; // without motion: as from the next scene, which shows this one as it ended
    problem.show(k, from);
    calib.show(k, from);
    conformal.show(k, from);
    sizes.show(k, from);
    steps.show(k, from);
    library.show(k);
    dots.classList.toggle("on", k === 11);
    before = k;
  },
});

document.documentElement.classList.remove("loading"); // every script ran: show the stage
