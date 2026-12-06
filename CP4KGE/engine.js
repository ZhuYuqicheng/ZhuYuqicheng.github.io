/* The conformal prediction of cp4kge, in JavaScript, for the demo page.

   The page runs no model. It loads what one model predicted (data/sets-umls-transe.js,
   written by demo/export.py) and repeats here what cp4kge does with such predictions:
   scores.py (the six nonconformity scores), conformal.py (Conformal, with one group; set
   sizes) and evaluation.py. `verify` checks the result against metrics that cp4kge itself
   computed from the same numbers. */
"use strict";

const KGCP = (() => {
  // ---------------------------------------------------------------- decoding

  function typed(base64, Type) {
    const text = atob(base64);
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    return new Type(bytes.buffer, 0, bytes.length / Type.BYTES_PER_ELEMENT);
  }

  /* 16-bit floats, which not every browser reads natively */
  function halfFloats(base64) {
    const half = typed(base64, Uint16Array);
    const out = new Float32Array(half.length);
    for (let i = 0; i < half.length; i++) {
      const x = half[i];
      const exponent = (x >> 10) & 0x1f;
      const fraction = x & 0x3ff;
      let value;
      if (exponent === 0) value = fraction * 2 ** -24;
      else if (exponent === 31) value = fraction ? NaN : Infinity;
      else value = (1 + fraction / 1024) * 2 ** (exponent - 15);
      out[i] = x & 0x8000 ? -value : value;
    }
    return out;
  }

  /* A small seeded generator (mulberry32): the same splits on every visit. */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Random split of n rows: `fraction` of them calibrate, the others are tested. */
  function split(n, seed, fraction = 0.5) {
    const random = rng(seed);
    const order = Int32Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const cut = Math.round(fraction * n);
    return { cal: order.slice(0, cut).sort(), test: order.slice(cut).sort() };
  }

  /* The split of the reference results: even rows calibrate, odd rows are tested. */
  function evenOdd(n) {
    const cal = [];
    const test = [];
    for (let i = 0; i < n; i++) (i % 2 === 0 ? cal : test).push(i);
    return { cal: Int32Array.from(cal), test: Int32Array.from(test) };
  }

  // ------------------------------------------------------------------ scores

  function loadSets(raw) {
    const anchor = typed(raw.anchor, Int16Array);
    return {
      raw,
      N: anchor.length, // queries: the tail queries of the test triples, then the head queries
      E: raw.entities.length,
      R: raw.relations.length,
      anchor,
      relation: typed(raw.relation, Int16Array),
      target: typed(raw.target, Int16Array),
      direction: typed(raw.direction, Uint8Array), // 0: (anchor, relation, ?), 1: (?, relation, anchor)
      logits: halfFloats(raw.logits), // [N, E]; -Infinity for filtered known answers
    };
  }

  /* Nonconformity of every candidate (scores.py): lower = more plausible, +Infinity for
     filtered candidates. `u` is APS's random number of a query (1 if not randomized). */
  const SCORE_FUNCTIONS = {
    neg(x, out) {
      for (let e = 0; e < x.length; e++) out[e] = -x[e];
    },
    minmax(x, out) {
      let low = Infinity;
      let high = -Infinity;
      for (const v of x) {
        if (v > high) high = v;
        if (v < low && v !== -Infinity) low = v;
      }
      const range = Math.max(high - low, 1e-12);
      for (let e = 0; e < x.length; e++) out[e] = (high - x[e]) / range;
    },
    softmax(x, out) {
      softmax(x, out);
      for (let e = 0; e < x.length; e++) out[e] = 1 - out[e];
    },
    aps(x, out, u) {
      adaptive(x, out, u, 0, 0);
    },
    raps(x, out, u) {
      adaptive(x, out, u, 0.01, 5);
    },
    rank(x, out) {
      const order = descending(x);
      for (let position = 0; position < order.length; position++) out[order[position]] = position + 1;
    },
  };

  function softmax(x, out) {
    let high = -Infinity;
    for (const v of x) if (v > high) high = v;
    let sum = 0;
    for (let e = 0; e < x.length; e++) sum += out[e] = Math.exp(x[e] - high);
    for (let e = 0; e < x.length; e++) out[e] /= sum;
  }

  /* Indices by decreasing value; equal values keep their order. */
  function descending(x) {
    return Array.from(x.keys()).sort((a, b) => x[b] - x[a] || a - b);
  }

  /* APS: the softmax mass of the candidates ranked above, plus u times the own mass;
     RAPS adds `lam` per rank beyond `kReg`. */
  function adaptive(x, out, u, lam, kReg) {
    const probs = new Float64Array(x.length);
    softmax(x, probs);
    const order = descending(probs);
    let cumulative = 0;
    for (let position = 0; position < order.length; position++) {
      const p = probs[order[position]];
      cumulative += p;
      out[order[position]] = cumulative - (1 - u) * p + lam * Math.max(position + 1 - kReg, 0);
    }
  }

  function scores(data, name, { randomized = true, seed = 0 } = {}) {
    const { N, E, logits, target } = data;
    const values = new Float32Array(N * E);
    const sorted = new Float32Array(N * E); // each query's scores in increasing order
    const truth = new Float32Array(N); // the score of each query's target
    const finite = new Int32Array(N); // candidates left after filtering
    const random = rng(seed);
    const row = new Float64Array(E);
    for (let i = 0; i < N; i++) {
      const x = logits.subarray(i * E, (i + 1) * E);
      const u = randomized && (name === "aps" || name === "raps") ? random() : 1;
      SCORE_FUNCTIONS[name](x, row, u);
      const out = values.subarray(i * E, (i + 1) * E);
      for (let e = 0; e < E; e++) {
        const filtered = x[e] === -Infinity;
        out[e] = filtered ? Infinity : row[e];
        if (!filtered) finite[i]++;
      }
      sorted.set(out, i * E);
      sorted.subarray(i * E, (i + 1) * E).sort();
      truth[i] = out[target[i]];
    }
    return { data, name, N, E, values, sorted, truth, finite };
  }

  /* Candidates of query i that score at most the threshold (or below it, if strict):
     a binary search in the sorted row, among the finite scores. */
  function count(S, i, threshold, strict = false) {
    const offset = i * S.E;
    let low = 0;
    let high = S.finite[i];
    while (low < high) {
      const middle = (low + high) >> 1;
      const value = S.sorted[offset + middle];
      if (strict ? value < threshold : value <= threshold) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  // ------------------------------------------------------------ calibration

  /* conformal.py: the ceil((n + 1)(1 - alpha))-th smallest of n scores, +Infinity if
     that exceeds n. A new exchangeable score is at most it with probability >= 1 - alpha. */
  function conformalQuantile(values, alpha) {
    const n = values.length;
    const k = Math.ceil((n + 1) * (1 - alpha) - 1e-9);
    if (k > n) return Infinity;
    return Float64Array.from(values).sort()[k - 1];
  }

  /* conformal.py, Conformal: one threshold for all queries, the conformal quantile of
     the scores that the true answers of the calibration queries `rows` have. */
  function calibrate(S, rows, alpha) {
    return { S, alpha, threshold: conformalQuantile(Array.from(rows, (i) => S.truth[i]), alpha) };
  }

  /* The prediction set of query i: its size, and whether it contains the true answer. */
  function predict(model, i) {
    const truth = model.S.truth[i];
    return { size: count(model.S, i, model.threshold), covered: truth <= model.threshold && truth < Infinity };
  }

  /* The entities of the prediction set of query i, most plausible first. */
  function members(model, i) {
    const { S, threshold } = model;
    const out = [];
    for (let e = 0; e < S.E; e++) {
      const value = S.values[i * S.E + e];
      if (value <= threshold && value < Infinity) out.push(e); // never a filtered candidate
    }
    return out.sort((a, b) => S.values[i * S.E + a] - S.values[i * S.E + b] || a - b);
  }

  // ---------------------------------------------------------------- metrics

  /* evaluation.py: sums over evaluated queries, which may be pooled over several splits. */
  function accumulator(units, R) {
    return {
      n: 0,
      covered: 0,
      size: 0,
      empty: 0,
      singleton: 0,
      side: [0, 0, 0, 0, 0, 0], // per direction: queries, covered, size
      relation: { n: new Float64Array(R), covered: new Float64Array(R), size: new Float64Array(R) },
      seen: new Uint8Array(units),
    };
  }

  function add(sums, unit, relation, covered, size, direction) {
    sums.n++;
    sums.covered += covered;
    sums.size += size;
    sums.empty += size === 0;
    sums.singleton += size === 1;
    sums.side[3 * direction]++;
    sums.side[3 * direction + 1] += covered;
    sums.side[3 * direction + 2] += size;
    sums.relation.n[relation]++;
    sums.relation.covered[relation] += covered;
    sums.relation.size[relation] += size;
    sums.seen[unit] = 1;
  }

  /* Coverage per relation, over the relations with at least `minimum` distinct queries. */
  function perRelation(sums, relationOf, alpha, minimum = 10) {
    const R = sums.relation.n.length;
    const distinct = new Int32Array(R);
    sums.seen.forEach((seen, unit) => (distinct[relationOf[unit]] += seen));
    const relations = [];
    for (let r = 0; r < R; r++) {
      if (distinct[r] < minimum) continue;
      const coverage = sums.relation.covered[r] / sums.relation.n[r];
      relations.push({ relation: r, queries: distinct[r], coverage, size: sums.relation.size[r] / sums.relation.n[r] });
    }
    const gaps = relations.map((x) => 1 - alpha - x.coverage);
    const under = gaps.filter((gap) => gap > 1e-12);
    const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
    return {
      relations,
      covgap: mean(gaps.map(Math.abs)),
      ucg: under.length ? mean(under) : 0,
      ucr: under.length / gaps.length,
      condSize: mean(relations.map((x) => x.size)),
    };
  }

  function evaluate(model, rows, sums = null) {
    const { data } = model.S;
    sums = sums || accumulator(data.N, data.R);
    for (const i of rows) {
      const { covered, size } = predict(model, i);
      add(sums, i, data.relation[i], covered, size, data.direction[i]);
    }
    return sums;
  }

  function summary(sums, relationOf, alpha) {
    const side = sums.side;
    return {
      n: sums.n,
      coverage: sums.covered / sums.n,
      size: sums.size / sums.n,
      empty: sums.empty / sums.n,
      singleton: sums.singleton / sums.n,
      coverageTail: side[1] / side[0],
      sizeTail: side[2] / side[0],
      coverageHead: side[4] / side[3],
      sizeHead: side[5] / side[3],
      ...perRelation(sums, relationOf, alpha),
    };
  }

  /* Calibrate on random halves and evaluate on the other halves, pooled as in
     cp4kge.evaluate_splits. Returns the summary and the coverage of each split. */
  function repeat(S, alpha, splits, seed = 0) {
    const sums = accumulator(S.N, S.data.R);
    const coverages = [];
    for (let s = 0; s < splits; s++) {
      const { cal, test } = split(S.N, seed + s);
      const before = sums.covered;
      evaluate(calibrate(S, cal, alpha), test, sums);
      coverages.push((sums.covered - before) / test.length);
    }
    return { ...summary(sums, S.data.relation, alpha), coverages };
  }

  // ----------------------------------------------------------- verification

  // the names of cp4kge's metrics, and ours
  const METRICS = {
    coverage: "coverage", size: "size", empty: "empty", singleton: "singleton",
    coverage_tail: "coverageTail", size_tail: "sizeTail", coverage_head: "coverageHead",
    size_head: "sizeHead", covgap: "covgap", ucg: "ucg", ucr: "ucr", cond_size: "condSize",
  };

  /* Recompute the reference results of a data file: the largest difference from cp4kge's
     value of each metric, relative to the value's size. */
  function verify(raw) {
    const cases = [];
    const data = loadSets(raw);
    const { cal, test } = evenOdd(data.N);
    const cache = new Map();
    for (const expected of raw.reference) {
      if (!cache.has(expected.score)) cache.set(expected.score, scores(data, expected.score, { randomized: false }));
      const model = calibrate(cache.get(expected.score), cal, expected.alpha);
      const ours = summary(evaluate(model, test), data.relation, expected.alpha);
      let worst = 0;
      let metric = "";
      for (const [theirs, name] of Object.entries(METRICS)) {
        const [a, b] = [ours[name], expected[theirs]];
        const same = Number.isNaN(a) && Number.isNaN(b); // no relation with enough queries
        const difference = same ? 0 : Math.abs(a - b) / Math.max(1, Math.abs(b));
        if (!(difference <= worst)) [worst, metric] = [difference, theirs];
      }
      const relations = ours.relations.length === expected.relations;
      cases.push({ score: expected.score, alpha: expected.alpha, worst, metric, relations });
    }
    return cases;
  }

  return { rng, split, loadSets, scores, count, calibrate, predict, members, repeat, verify };
})();
