// Hybrid search: BM25 keyword ranking + optional semantic (embedding) ranking.
// Everything runs in the visitor's browser; no server is involved.

const STOP = new Set("a an and are as at be by can do does for from has have how if in into is it its of on or per than that the their there these this to under what when where which who why will with without would should must may might any all each other not no".split(" "));

// small domain vocabulary so keyword search bridges common wording differences
const SYN = {
  grant: ["subsidy", "aid", "investment", "funding"], subsidy: ["grant", "aid", "support", "funding"], funding: ["grant", "subsidy"],
  permit: ["permitting", "authorisation", "authorization", "approval", "licence", "license", "consent"],
  permitting: ["permit", "authorisation", "approval", "consent"], approval: ["permit", "authorisation", "consent"],
  height: ["clearance", "elevated", "above", "high"], high: ["height", "elevated", "above"], tall: ["height"], clearance: ["height"], elevated: ["height", "above"],
  dismantle: ["dismantling", "decommissioning", "restoration"], remove: ["removal", "dismantling"], cost: ["guarantee", "fee", "price"], cheap: ["cost"],
  duration: ["years", "months", "period"], long: ["years", "months", "period"],
  dismantling: ["decommissioning", "restoration", "reclamation", "removal"], decommissioning: ["dismantling", "restoration", "reclamation", "removal"],
  restoration: ["dismantling", "decommissioning", "reclamation"], fine: ["penalty", "penalties"], penalty: ["fine", "fines", "penalties"],
  yield: ["production", "harvest"], coverage: ["cover", "covered"], definition: ["defined", "defines"],
  tender: ["auction", "bid"], tariff: ["premium", "remuneration"], cap: ["common agricultural policy", "direct payments"],
  monitoring: ["inspection", "control", "compliance", "reports"], inspection: ["monitoring", "control"],
};

export const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
export function stem(w) {
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 4 && w.endsWith("es")) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}
export function tokens(s, { keepStop = false } = {}) {
  return (norm(s).match(/[a-z0-9]+/g) || []).filter((w) => keepStop || !STOP.has(w)).map(stem);
}

export class Search {
  constructor(corpus, baseUrl) {
    this.docs = corpus.docs;
    this.model = corpus.model;
    this.base = baseUrl;
    this.vectors = null;
    this.extractor = null;
    this.state = corpus.model ? "idle" : "unavailable"; // idle | loading | ready | unavailable | error
    this.listeners = new Set();
    this.#buildBM25();
  }
  onState(fn) { this.listeners.add(fn); }
  #set(state, detail) { this.state = state; this.detail = detail; this.listeners.forEach((f) => f(state, detail)); }

  #buildBM25() {
    this.tf = []; this.len = []; this.df = new Map();
    for (const d of this.docs) {
      const toks = tokens(d.title + " " + d.kw);
      const m = new Map();
      toks.forEach((t) => m.set(t, (m.get(t) || 0) + 1));
      this.tf.push(m); this.len.push(toks.length);
      m.forEach((_, t) => this.df.set(t, (this.df.get(t) || 0) + 1));
    }
    this.avg = this.len.reduce((a, b) => a + b, 0) / this.docs.length;
  }

  #queryTerms(q) {
    const base = tokens(q);
    const terms = new Map(base.map((t) => [t, 1]));
    for (const w of norm(q).match(/[a-z]+/g) || []) for (const s of SYN[w] || []) for (const t of tokens(s)) if (!terms.has(t)) terms.set(t, 0.4);
    return terms;
  }

  #bm25(q, idxs) {
    const terms = this.#queryTerms(q);
    const N = this.docs.length, k1 = 1.4, b = 0.75;
    const out = [];
    for (const i of idxs) {
      let s = 0;
      for (const [t, w] of terms) {
        const f = this.tf[i].get(t);
        if (!f) continue;
        const df = this.df.get(t);
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        s += w * idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * this.len[i]) / this.avg)));
      }
      if (s > 0) out.push([i, s]);
    }
    return out.sort((a, b) => b[1] - a[1]);
  }

  /** Download the embedding model and vectors (only when the build produced them). */
  async loadModel() {
    if (this.state === "ready" || this.state === "loading" || this.state === "unavailable") return;
    this.#set("loading", { pct: 0 });
    try {
      const [{ pipeline, env }, buf] = await Promise.all([
        import(new URL("vendor/transformers.min.js", this.base).href),
        fetch(new URL("data/embeddings.bin", this.base)).then((r) => { if (!r.ok) throw new Error("embeddings.bin " + r.status); return r.arrayBuffer(); }),
      ]);
      this.vectors = new Float32Array(buf);
      env.allowRemoteModels = false;
      env.allowLocalModels = true;
      env.localModelPath = new URL("vendor/models/", this.base).href;
      env.backends.onnx.wasm.wasmPaths = new URL("vendor/ort/", this.base).href;
      env.backends.onnx.wasm.numThreads = 1; // no cross-origin isolation needed on GitHub Pages
      const files = new Map();
      this.extractor = await pipeline("feature-extraction", this.model.name, {
        dtype: this.model.dtype,
        progress_callback: (p) => {
          if (p.status === "progress" && p.file) {
            files.set(p.file, [p.loaded, p.total]);
            let l = 0, t = 0; files.forEach(([a, b]) => { l += a; t += b; });
            this.#set("loading", { pct: t ? Math.round((100 * l) / t) : 0 });
          }
        },
      });
      this.#set("ready");
    } catch (e) {
      console.error("Semantic model failed to load; using keyword search only.", e);
      this.#set("error", { message: String(e.message || e) });
    }
  }

  async #embed(q) {
    const out = await this.extractor(this.model.queryPrefix + q, { pooling: "cls", normalize: true });
    return out.data;
  }

  /**
   * @param {string} q
   * @param {{country?:string, areas?:Set<string>, types?:Set<string>}} scope
   */
  async search(q, scope = {}) {
    q = q.trim();
    if (!q) return { results: [], mode: "none" };
    const idxs = [];
    this.docs.forEach((d, i) => {
      if (scope.country && d.country !== scope.country && d.country !== "ALL") return;
      if (scope.types?.size && !scope.types.has(d.type)) return;
      if (scope.areas?.size && d.area && !scope.areas.has(d.area)) return;
      if (scope.areas?.size && !d.area) return;
      idxs.push(i);
    });

    let kw = this.#bm25(q, idxs);
    if (kw.length) kw = kw.filter(([, s]) => s >= kw[0][1] * 0.25).slice(0, 40);
    let sem = [];
    const semantic = this.state === "ready";
    if (semantic) {
      const qv = await this.#embed(q);
      const dim = this.model.dim;
      for (const i of idxs) {
        let dot = 0; const o = i * dim;
        for (let k = 0; k < dim; k++) dot += qv[k] * this.vectors[o + k];
        sem.push([i, dot]);
      }
      sem.sort((a, b) => b[1] - a[1]);
      const top = sem[0]?.[1] ?? 0;
      sem = sem.filter(([, s]) => s >= Math.max(0.5, top - 0.07)).slice(0, 25);
    }

    // weighted reciprocal-rank fusion
    const fused = new Map();
    const add = (list, w, key) => list.forEach(([i, s], r) => {
      const e = fused.get(i) || { i, score: 0, sem: null, kw: null };
      e.score += w / (20 + r); e[key] = s; fused.set(i, e);
    });
    add(sem, 1, "sem"); add(kw, semantic ? 0.35 : 1, "kw");
    const ranked = [...fused.values()].sort((a, b) => b.score - a.score).slice(0, 25);
    const best = ranked[0]?.score || 1;
    return {
      mode: semantic ? "hybrid" : "keyword",
      terms: [...this.#queryTerms(q).keys()],
      results: ranked.map((e) => ({ doc: this.docs[e.i], rel: e.score / best, sem: e.sem, kw: e.kw })),
    };
  }
}

/** Wrap matches of the query's word stems in <mark>. Input must already be HTML-escaped. */
export function highlight(escapedHtml, q) {
  const stems = [...new Set(tokens(q))].filter((t) => t.length > 2 || /\d/.test(t));
  if (!stems.length) return escapedHtml;
  const re = new RegExp("(?<![\\p{L}\\d])(" + stems.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")[\\p{L}\\d]*", "giu");
  return escapedHtml.replace(re, "<mark>$&</mark>");
}
