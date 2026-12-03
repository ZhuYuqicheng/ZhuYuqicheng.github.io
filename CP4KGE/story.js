/* The numbers of the story, all computed in the browser with the demo's engine from what
   one model predicted for its test queries (data/sets-umls-transe.js: TransE on UMLS),
   and a small scroll driver. scenes.js draws and animates them.

   Two nonconformity scores are in use. The figures show the model's own score: with
   TransE, the distance of a candidate to head + predicate, so a lower score is a more
   plausible answer. The prediction sets are built with the Softmax score. */
"use strict";

const STORY = (() => {
  const data = KGCP.loadSets(window.KGCP_DATA["sets-umls-transe"]);
  const S = KGCP.scores(data, "neg"); // the distances, for the figures
  const CP = KGCP.scores(data, "softmax", { randomized: false }); // for the prediction sets
  const names = data.raw.entities.map((name) => name.replace(/_/g, " "));

  const percent = (x, digits = 0) => `${(100 * x).toFixed(digits)}%`;

  // The query of the paper's Figure 1, in the half that is tested.
  const wanted = (i) =>
    data.direction[i] === 0 &&
    data.raw.entities[data.anchor[i]] === "pharmacologic_substance" &&
    data.raw.relations[data.relation[i]] === "treats" &&
    data.raw.entities[data.target[i]] === "neoplastic_process";
  let { cal, test } = KGCP.split(data.N, 0);
  if (Array.from(cal).some(wanted)) [cal, test] = [test, cal];
  const q = Array.from(test).find(wanted);

  const row = (e) => S.values[q * data.E + e];
  const ranked = Array.from({ length: data.E }, (_, e) => e)
    .filter((e) => row(e) !== Infinity)
    .sort((a, b) => row(a) - row(b) || a - b);
  // The axis of the figures, from 0 to 1: the distance of a candidate as a fraction of the
  // largest one shown.
  const truths = Array.from(cal, (i) => S.truth[i]);
  const far = Math.ceil(Math.max(...truths, ...ranked.map(row)));
  const onAxis = (score) => score / far;
  const candidates = ranked.slice(0, 8).map((e) => ({
    name: names[e],
    p: onAxis(row(e)),
    value: `−${row(e).toFixed(2)}`, // the model's score: the negative distance
    answer: e === data.target[q],
  }));

  // The true answers that a query can still be given: those of the test triples (the known
  // ones of train and valid are filtered out of the candidates).
  const keyOf = (i) => `${data.anchor[i]}/${data.relation[i]}/${data.direction[i]}`;
  const answers = new Map();
  for (let i = 0; i < data.N; i++) {
    if (!answers.has(keyOf(i))) answers.set(keyOf(i), new Set());
    answers.get(keyOf(i)).add(data.target[i]);
  }
  const shown = (i, e) => ({
    name: names[e],
    p: onAxis(S.values[i * data.E + e]),
    value: `−${S.values[i * data.E + e].toFixed(2)}`,
    score: S.values[i * data.E + e], // the distance
    right: answers.get(keyOf(i)).has(e),
  });
  const best = (i, count) =>
    Array.from({ length: data.E }, (_, e) => e)
      .filter((e) => S.values[i * data.E + e] !== Infinity)
      .sort((a, b) => S.values[i * data.E + a] - S.values[i * data.E + b] || a - b)
      .slice(0, count);

  /* The first candidates of the query (head, predicate, ?) whose held-out answer is
     `answer`, and that answer with its rank. */
  function ranking(headName, predicateName, answerName, count = 4) {
    const id = (list, name) => list.indexOf(name.replace(/ /g, "_"));
    const [a, r, t] = [id(data.raw.entities, headName), id(data.raw.relations, predicateName), id(data.raw.entities, answerName)];
    let i = 0;
    while (!(data.direction[i] === 0 && data.anchor[i] === a && data.relation[i] === r && data.target[i] === t)) i++;
    return { index: i, key: keyOf(i), head: headName, predicate: predicateName, rows: best(i, count).map((e) => shown(i, e)),
      truth: { ...shown(i, t), rank: KGCP.count(S, i, S.truth[i]) } };
  }

  /* The first candidate of every distinct query: where it lies on the axis, and whether it
     is a true answer. (A query with several held-out answers is one row per answer in the
     data, with the same ranking each time: it counts once here.) */
  const firsts = [];
  for (let i = 0, seen = new Set(); i < data.N; i++) {
    if (seen.has(keyOf(i))) continue;
    seen.add(keyOf(i));
    firsts.push({ ...shown(i, best(i, 1)[0]), key: keyOf(i) });
  }
  const firstRight = firsts.filter((first) => first.right).length / firsts.length;

  // The conformal predictor calibrated at a level in percent, on the calibration half.
  const fitted = new Map();
  const fit = (key) => {
    if (!fitted.has(key)) fitted.set(key, KGCP.calibrate(CP, cal, 1 - key / 100));
    return fitted.get(key);
  };
  /* The prediction set of any query row: its names, the most plausible first. */
  const setOf = (i, level = 0.9) => KGCP.members(fit(Math.round(level * 100)), i).map((e) => names[e]);
  /* Which of the dots of the tested queries a query row is (-1: it calibrates). */
  const dotOf = (i) => Array.from(test).indexOf(i);

  /* In the words of a probability, when the sets use the Softmax score: a candidate's
     nonconformity is 1 minus its share of the Softmax of the model's scores, so "at most
     the threshold" reads "a share of at least 1 - threshold". */
  const share = (i, e) => 1 - CP.values[i * data.E + e];
  /* The candidates of a query row with their shares, the largest first. */
  const shares = (i, count) =>
    KGCP.members({ S: CP, threshold: Infinity }, i)
      .slice(0, count)
      .map((e) => ({ ...shown(i, e), share: share(i, e), answer: e === data.target[i] }));
  /* Calibration, as an illustration on a few held-out queries: `count` of them, picked
     evenly from the shares of the true answers of all calibration queries, such that the
     rule on these few gives the threshold of all. Returns the shares, the largest first,
     the position k = ceil((count + 1) * level) of the threshold among them, and its share. */
  function illustration(count = 19, level = 0.9) {
    const all = Array.from(cal, (i) => 1 - CP.truth[i]).sort((a, b) => b - a);
    const limit = 1 - fit(Math.round(level * 100)).threshold;
    const found = all.findIndex((value) => Math.abs(value - limit) < 1e-9);
    const at = found >= 0 ? found : Math.ceil((all.length + 1) * level - 1e-9) - 1;
    const k = Math.ceil((count + 1) * level - 1e-9);
    const before = Array.from({ length: k - 1 }, (_, j) => all[Math.round(((j + 0.5) / (k - 1)) * at - 0.5)]);
    const after = Array.from({ length: count - k }, (_, j) => all[Math.round(at + ((j + 1) / (count - k + 1)) * (all.length - 1 - at))]);
    return { values: [...before, all[at], ...after], k, threshold: all[at], level };
  }

  /* Every nonconformity score of the library on this model, at one level: coverage and
     set size over 100 random splits. */
  function byScore(level = 0.9) {
    const alpha = Math.round((1 - level) * 100) / 100;
    return ["neg", "minmax", "softmax", "aps", "raps", "rank"].map((name) => {
      const summary = KGCP.repeat(KGCP.scores(data, name), alpha, 100);
      return { name, coverage: summary.coverage, size: summary.size };
    });
  }

  const cache = new Map();
  /* Everything that depends on the coverage level (0.60 ... 0.99). */
  function at(level) {
    const key = Math.round(level * 100);
    if (cache.has(key)) return cache.get(key);
    const alpha = 1 - key / 100;
    const model = fit(key);
    const covered = Array.from(test, (i) => KGCP.predict(model, i).covered);
    const repeated = KGCP.repeat(CP, alpha, 100);
    const out = {
      level: key / 100,
      set: KGCP.members(model, q).map((e) => names[e]),
      covered, // this split: one flag per tested query
      hits: covered.filter(Boolean).length,
      coverage: repeated.coverage, // over 100 random splits
      size: repeated.size,
    };
    cache.set(key, out);
    return out;
  }

  /* Scroll driver: `steps` screens of scroll height behind a fixed stage. onStep(k) fires
     when the nearest step changes, onProgress(p) on every scroll with p in [0, steps - 1]. */
  function scroll({ steps, snap = false, onStep, onProgress }) {
    const track = document.createElement("div");
    track.setAttribute("aria-hidden", "true");
    for (let k = 0; k < steps; k++) {
      const block = document.createElement("div");
      block.style.height = "100vh";
      if (snap) block.style.scrollSnapAlign = "start";
      track.append(block);
    }
    document.body.append(track);
    if (snap) document.documentElement.style.scrollSnapType = `y ${snap}`;
    let current = -1;
    const update = () => {
      const range = document.documentElement.scrollHeight - innerHeight;
      const p = range > 0 ? Math.max(0, Math.min(1, scrollY / range)) * (steps - 1) : 0;
      const k = Math.round(p);
      if (onProgress) onProgress(p);
      if (k !== current) {
        current = k;
        onStep(k);
      }
    };
    const go = (k) => {
      const range = document.documentElement.scrollHeight - innerHeight;
      const still = document.documentElement.classList.contains("still"); // less motion: scenes.js
      scrollTo({ top: (Math.max(0, Math.min(steps - 1, k)) / (steps - 1)) * range, behavior: still ? "auto" : "smooth" });
    };
    addEventListener("scroll", update, { passive: true });
    addEventListener("resize", update);
    addEventListener("keydown", (event) => {
      if (event.target.matches("input")) return;
      if (["ArrowDown", "PageDown", " "].includes(event.key)) (event.preventDefault(), go(current + 1));
      if (["ArrowUp", "PageUp"].includes(event.key)) (event.preventDefault(), go(current - 1));
    });
    update();
    return { go };
  }

  function h(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key === "text") el.textContent = value;
      else if (key === "style") el.style.cssText = value;
      else el.setAttribute(key, value);
    }
    el.append(...children);
    return el;
  }

  /* The ranking of the story's query: its first candidates, each with a bar as long as
     its distance. story.css shows the bars by the class show-bars. */
  function rank(el) {
    el.classList.add("rank", "distance");
    el.replaceChildren(
      h(
        "div",
        { class: "plot" },
        h(
          "div",
          { class: "rows" },
          ...candidates.map((c, i) =>
            h(
              "div",
              { class: c.answer ? "row answer" : "row", style: `--p:${c.p};--i:${i}` },
              h("span", { class: "name", text: c.name }),
              h("span", { class: "track" }, h("i", { class: "bar" }), h("span", { class: "val", text: c.value })),
            ),
          ),
        ),
      ),
    );
  }

  /* One dot per tested query of this split. */
  function dots(el) {
    el.classList.add("dots");
    el.replaceChildren(...Array.from(test, (_, i) => h("i", { style: `--i:${i}` })));
  }

  /* Writes everything that depends on the coverage level into `root`: the texts of
     [data-s] and the misses of every .dots. */
  function apply(root, level) {
    const a = at(level);
    const text = {
      level: percent(a.level), entities: data.E, tested: test.length, hits: a.hits,
      coverage: percent(a.coverage, 1), size: a.size.toFixed(1),
      firstRight: percent(firstRight), firstWrong: percent(1 - firstRight), queries: firsts.length.toLocaleString("en"),
    };
    for (const el of root.querySelectorAll("[data-s]")) el.textContent = text[el.dataset.s];
    for (const el of root.querySelectorAll(".dots")) {
      el.querySelectorAll("i").forEach((dot, i) => dot.classList.toggle("miss", !a.covered[i]));
    }
    return a;
  }

  /* Finite samples: conformal prediction calibrated on only n queries, drawn at random,
     and tested on all the others. Coverage and set size over `draws` such draws. */
  function finite(n, level = 0.9, draws = 200) {
    const alpha = Math.round((1 - level) * 100) / 100;
    let [covered, size, total] = [0, 0, 0];
    for (let draw = 0; draw < draws; draw++) {
      const part = KGCP.split(data.N, 1000 + draw, n / data.N);
      const model = KGCP.calibrate(CP, part.cal, alpha);
      for (const i of part.test) {
        const set = KGCP.predict(model, i);
        covered += set.covered ? 1 : 0;
        size += set.size;
        total++;
      }
    }
    return { n, coverage: covered / total, size: size / total };
  }

  /* Probability calibration, for the screens that show what it needs. Its true triples are
     those of the calibration queries, each with the score in `truths`. A knowledge graph
     holds no false triples, so they are generated: the answer of a calibration query is
     replaced by a random entity that makes no known triple, `per` times for every true one. */
  function negatives(per, seed = 1) {
    const random = KGCP.rng(seed);
    const out = [];
    for (const i of cal) {
      const known = answers.get(keyOf(i));
      for (let n = 0; n < per; ) {
        const e = Math.floor(random() * data.E);
        const score = S.values[i * data.E + e];
        if (score === Infinity || known.has(e)) continue; // a known triple of train, valid or test
        out.push(score);
        n++;
      }
    }
    return out;
  }

  /* Platt scaling: the sigmoid P(true | score) = 1 / (1 + exp(-(slope * score + offset)))
     with the largest likelihood on the labelled scores, found by Newton's method. */
  function platt(positives, generated) {
    const n = positives.length + generated.length;
    let mean = 0;
    for (const list of [positives, generated]) for (const x of list) mean += x / n;
    let spread = 0;
    for (const list of [positives, generated]) for (const x of list) spread += (x - mean) ** 2 / n;
    spread = Math.sqrt(spread);
    let [a, b] = [0, 0]; // on the standardised score
    for (let step = 0; step < 50; step++) {
      let [ga, gb, haa, hab, hbb] = [0, 0, 0, 0, 0];
      const add = (x, y) => {
        const z = (x - mean) / spread;
        const p = 1 / (1 + Math.exp(-(a * z + b)));
        ga += (y - p) * z;
        gb += y - p;
        haa += p * (1 - p) * z * z;
        hab += p * (1 - p) * z;
        hbb += p * (1 - p);
      };
      for (const x of positives) add(x, 1);
      for (const x of generated) add(x, 0);
      const det = haa * hbb - hab * hab;
      if (!(det > 1e-12)) break;
      const [da, db] = [(hbb * ga - hab * gb) / det, (haa * gb - hab * ga) / det];
      a += da;
      b += db;
      if (Math.abs(da) + Math.abs(db) < 1e-10) break;
    }
    return { slope: a / spread, offset: b - (a * mean) / spread };
  }

  /* Isotonic regression on the same labelled scores: the best mapping that only falls as
     the score grows (pool adjacent violators). Returns its steps as [score, probability]. */
  function isotonic(positives, generated) {
    const points = [...positives.map((x) => [x, 1]), ...generated.map((x) => [x, 0])].sort((u, v) => u[0] - v[0]);
    const blocks = []; // [sum of labels, count, last score]
    for (const [x, y] of points) {
      blocks.push([y, 1, x]);
      while (blocks.length > 1) {
        const [u, v] = [blocks[blocks.length - 2], blocks[blocks.length - 1]];
        if (u[0] / u[1] >= v[0] / v[1]) break;
        blocks.pop();
        blocks[blocks.length - 1] = [u[0] + v[0], u[1] + v[1], v[2]];
      }
    }
    return blocks.map(([sum, count, x]) => [x, sum / count]);
  }

  return { rank, dots, apply, at, scroll, ranking, firsts, far, entities: data.E, finite, setOf, dotOf, shares, illustration, byScore, positives: truths, negatives, platt, isotonic };
})();
