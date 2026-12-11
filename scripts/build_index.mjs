// Builds the search corpus and (if the model files are present) the embeddings.
//   site/data/corpus.json     – every searchable item, plus all data the site needs
//   site/data/embeddings.bin  – Float32 vectors, one row per corpus item (optional)
import fs from "node:fs";
import path from "node:path";

const read = (f) => JSON.parse(fs.readFileSync(path.join("data", f), "utf8"));
const countries = read("countries.json");
const requirements = read("requirements.json");
const timeline = read("timeline.json");
const sections = read("sections.json");
const discussion = read("discussion.json");
const references = read("references.json");
const matrix = read("matrix.json");
const tables = read("tables.json");
const context = fs.existsSync("data/criteria_context.json") ? read("criteria_context.json") : {};

const CN = Object.fromEntries(countries.map((c) => [c.code, c.name]));
const AREA = matrix.areas;
const CRIT = Object.fromEntries(matrix.rows.map((r) => [r.id, r.label]));
CRIT.other = "Other requirement";
CRIT.permit_route = "Permit route";

// split long paragraphs on sentence boundaries into chunks of roughly <= maxWords
function chunk(text, maxWords = 110) {
  const words = text.split(/\s+/);
  if (words.length <= maxWords * 1.4) return [text];
  const sentences = text.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) || [text];
  const out = []; let cur = "";
  for (const s of sentences) {
    if (cur && (cur + s).split(/\s+/).length > maxWords) { out.push(cur.trim()); cur = ""; }
    cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const docs = [];
for (const r of requirements) {
  docs.push({
    id: r.id, type: "requirement", country: r.country, area: r.area,
    title: CRIT[r.criterion] || "Requirement", text: r.text,
    // text that is embedded / indexed (adds country + area context, which short rules lack)
    index: `${CN[r.country]}. ${AREA[r.area]}. ${CRIT[r.criterion] || ""}. ${r.text} ${r.instrument || ""}`,
  });
}
for (const t of timeline) {
  docs.push({
    id: t.id, type: "timeline", country: t.country, area: null, date: t.date, status: t.status,
    title: `${t.title} (${t.date_label})`, sub: t.title_en || null, text: t.text,
    index: `${CN[t.country]}. ${t.title}. ${t.title_en || ""}. ${t.citation}. ${t.date_label}. ${t.category}. ${t.text}`,
  });
}
for (const s of sections) {
  s.paragraphs.forEach((p, i) =>
    chunk(p).forEach((c, j) => docs.push({
      id: `${s.id}-p${i}${j ? "-" + j : ""}`, type: "detail", country: s.country, area: s.area, section: s.id,
      title: s.heading, text: c,
      index: `${CN[s.country]}. ${AREA[s.area]}. ${s.heading}. ${c}`,
    })));
}
// numeric aid table: one searchable item per table, written out as sentences
for (const t of tables.filter((x) => x.kind === "aid")) {
  const text = `${t.caption.replace(/^Table \d+:\s*/, "")} ` + t.rows.map((r) => `${r[0]}: ` + r.slice(1).map((v, k) => `${t.header[k + 1]} = ${v} EUR/kWp`).join("; ")).join(". ") + ".";
  docs.push({ id: t.id, type: "detail", country: t.country, area: t.area, title: "Maximum aid per kWp (RENOINN / PRTR)", text,
    index: `${CN[t.country]}. ${AREA[t.area]}. Maximum aid per kWp. ${text}` });
}
for (const [code, paras] of Object.entries(discussion.countries)) {
  paras.forEach((p, i) =>
    chunk(p).forEach((c, j) => docs.push({
      id: `disc-${code.toLowerCase()}-${i}${j ? "-" + j : ""}`, type: "assessment", country: code, area: null,
      title: "Assessment", text: c, index: `${CN[code]}. Assessment. ${c}`,
    })));
}
// Cross-country discussion is not shown on the site (only Limitations, on About), so it is not indexed for search.
for (const sec of []) {
  sec.paragraphs.forEach((p, i) =>
    chunk(p).forEach((c, j) => docs.push({
      id: `cross-${sec.heading.toLowerCase().replace(/\W+/g, "-")}-${i}${j ? "-" + j : ""}`, type: "assessment", country: "ALL", area: null,
      title: sec.heading, text: c, index: `Cross-country. ${sec.heading}. ${c}`,
    })));
}

fs.mkdirSync("site/data", { recursive: true });
const model = { name: "Xenova/bge-small-en-v1.5", dtype: "q8", queryPrefix: "Represent this sentence for searching relevant passages: " };

// ---- embeddings (optional) ----
let hasEmb = false;
const modelDir = "site/vendor/models/Xenova/bge-small-en-v1.5";
if (fs.existsSync(path.join(modelDir, "onnx/model_quantized.onnx")) && fs.statSync(path.join(modelDir, "onnx/model_quantized.onnx")).size > 1e7) {
  const { pipeline, env } = await import("@huggingface/transformers");
  env.allowRemoteModels = false;
  env.localModelPath = path.resolve("site/vendor/models") + "/";
  const extractor = await pipeline("feature-extraction", model.name, { dtype: model.dtype });
  const dim = 384;
  const buf = new Float32Array(docs.length * dim);
  const B = 16;
  for (let i = 0; i < docs.length; i += B) {
    const batch = docs.slice(i, i + B).map((d) => d.index);
    const out = await extractor(batch, { pooling: "cls", normalize: true });
    buf.set(out.data, i * dim);
    process.stdout.write(`\rembedded ${Math.min(i + B, docs.length)}/${docs.length}`);
  }
  fs.writeFileSync("site/data/embeddings.bin", Buffer.from(buf.buffer));
  model.dim = dim; hasEmb = true;
  console.log("\nembeddings written:", (buf.byteLength / 1e3).toFixed(0), "KB");
} else {
  if (fs.existsSync("site/data/embeddings.bin")) fs.unlinkSync("site/data/embeddings.bin");
  console.warn("Model files not found in", modelDir, "– writing corpus only (site falls back to keyword search).");
}

const out = {
  built: new Date().toISOString(), model: hasEmb ? model : null,
  countries, areas: AREA, criteria: CRIT, matrix: matrix.rows,
  requirements, timeline, sections, discussion, references, tables, context,
  // kw holds only the extra keyword context; the doc text itself is not stored twice
  docs: docs.map(({ index, ...d }) => ({ ...d, kw: index.includes(d.text) ? index.replace(d.text, " ").replace(/\s+/g, " ").trim() : index })),
};
fs.writeFileSync("site/data/corpus.json", JSON.stringify(out));
const byType = docs.reduce((a, d) => ((a[d.type] = (a[d.type] || 0) + 1), a), {});
console.log("docs:", docs.length, byType, "embeddings:", hasEmb);
