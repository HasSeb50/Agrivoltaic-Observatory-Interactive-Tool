import { Search, highlight, norm } from "./search.js?v=__V__";

const BASE = new URL("../", import.meta.url);
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const [corpus, mapData, changelog] = await Promise.all([
  fetch(new URL("data/corpus.json?v=__V__", BASE)).then((r) => r.json()),
  fetch(new URL("data/map.json?v=__V__", BASE)).then((r) => r.json()),
  fetch(new URL("data/changelog.json?v=__V__", BASE)).then((r) => r.json()).catch(() => []),
]);
const C = Object.fromEntries(corpus.countries.map((c) => [c.code, c]));
const CODES = corpus.countries.map((c) => c.code);
const AREAS = corpus.areas;
const AREA_KEYS = Object.keys(AREAS);
const search = new Search(corpus, BASE.href);

const VER = { yes: ["Yes", "b-yes"], no: ["No", "b-no"], conditional: ["Conditional", "b-cond"] };
const SCOPE = {
  binding: ["Binding rule", "b-grey"],
  subsidy_condition: ["Condition for subsidy / grant", "b-grey"],
  standard: ["Technical standard", "b-grey"],
  optional_scored: ["Optional, scored in grant", "b-grey"],
};
const STATUS = { in_force: ["In force", "b-ok"], adopted_not_in_force: ["Adopted, not yet in force", "b-pend"], planned: ["Planned / not yet adopted", "b-plan"] };
const TYPE = { requirement: "Requirement", timeline: "Timeline", detail: "Deep-dive", assessment: "Assessment" };
const TAB_FOR = { requirement: "requirements", timeline: "timeline", detail: "deep-dive", assessment: "overview" };
const TABS = [["overview", "Overview"], ["requirements", "Requirements"], ["timeline", "Timeline"], ["deep-dive", "Deep-dive"], ["sources", "Sources"]];

// ---------- state ----------
const st = {
  route: { view: "home" }, q: "", scopeAll: true, results: null, shown: 10, lastQ: "",
  sf: { types: new Set(), areas: new Set() },           // search filters
  rf: { ver: "all", scope: "all", view: "cards" },                    // requirement filters
  topic: null,                                          // selected assessment area (left tabs)
  tf: "all", metric: "", focus: null, compare: new Set(CODES), openCrit: new Set(), laneSel: null,
};

// ---------- helpers ----------
const verBadge = (v) => `<span class="badge ${VER[v]?.[1] || "b-grey"}" title="Quantitatively and unmistakably verifiable?">${VER[v]?.[0] || "?"}</span>`;
const valLabel = (v) => (v === "regional" ? "Regionally dependent" : v === "not_researched" ? "Not researched" : v === "yes" ? "Yes" : v === "no" ? "No" : v);
const cell = (v) => (v === "regional" ? '<span class="badge b-reg">Regionally dependent</span>' : v === "yes" ? '<span class="badge b-yes">Yes</span>' : v === "no" ? '<span class="badge b-no">No</span>' : v === "not_researched" ? '<span class="badge b-grey">Not researched</span>' : `<span class="badge b-cond">${esc(v)}</span>`);
// A matrix value that opens its background text (criterion x country) when context exists.
const ctxCell = (r, c) => (corpus.context?.[r.id]?.[c] ? `<button class="cellbtn" data-act="ctx" data-v="${r.id}|${c}" title="Show or hide the background and sources">${cell(r.values[c])}</button>` : cell(r.values[c]));
const YES_NOTE = '<p class="yesnote">Each area has criteria answered Yes / No (or a short descriptor). A “Yes” means a national-level rule or target exists, not that it is favourable for APV development.</p>';
const YES_INFO = '<span class="info" tabindex="0" title="Each area has criteria answered Yes / No (or a short descriptor). A “Yes” means a national-level rule or target exists, not that it is favourable for APV development." aria-label="How to read Yes / No">ⓘ</span>';
const matrixVal = (rowId, code) => corpus.matrix.find((r) => r.id === rowId)?.values[code];
const countryName = (c) => (c === "ALL" ? "All countries" : C[c]?.name || c);
const pctYes = (code) => { const rs = corpus.matrix.filter(isBool); return `${rs.filter((r) => r.values[code] === "yes").length}/${rs.length}`; };

function parseHash() {
  const [path, qs = ""] = location.hash.replace(/^#/, "").split("?");
  const p = path.split("/").filter(Boolean);
  const params = new URLSearchParams(qs);
  const topic = AREAS[params.get("topic")] && corpus.matrix.some((r) => r.area === params.get("topic")) ? params.get("topic") : null;
  const metric = topic && corpus.matrix.some((r) => r.id === params.get("metric") && r.area === topic) ? params.get("metric") : "";
  const ex = { focus: params.get("focus"), topic, metric };
  if (p[0] === "country" && C[p[1]]) return { view: "country", code: p[1], tab: TABS.some((t) => t[0] === p[2]) ? p[2] : "overview", ...ex };
  if (["compare", "timeline", "about"].includes(p[0])) return { view: p[0], ...ex };
  return { view: "home", ...ex };
}
// Keep the address bar in step with the view, topic and map colouring, so any link can be shared.
function syncHash() {
  const r = st.route;
  const path = r.view === "country" ? `country/${r.code}/${r.tab}` : r.view === "home" ? "" : r.view;
  const q = new URLSearchParams();
  if (st.topic) q.set("topic", st.topic);
  if (st.topic && st.metric) q.set("metric", st.metric);
  if (r.focus) q.set("focus", r.focus);
  const h = `#/${path}${q.toString() ? "?" + q : ""}`;
  if (location.hash !== h) history.replaceState(null, "", h);
}
const BASE_TITLE = document.title;
function setTitle() {
  const r = st.route, tab = TABS.find((t) => t[0] === r.tab)?.[1];
  const name = { compare: "Compare countries", timeline: "Policy timeline", about: "About & method" }[r.view];
  const t = r.view === "country" ? `${C[r.code].name}: ${tab}` : name;
  document.title = t ? `${t} | APV Observatory` : BASE_TITLE;
}
const isBool = (r) => Object.values(r.values).some((v) => v === "yes" || v === "no");
const rowsOf = (area) => corpus.matrix.filter((r) => r.area === area);
const BOOL_N = corpus.matrix.filter(isBool).length;
function topicStat(area, code) { const rs = rowsOf(area).filter(isBool); return { y: rs.filter((r) => r.values[code] === "yes").length, n: rs.length }; }
const shade = (f) => { const a = [222, 237, 240], b = [10, 107, 124]; return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * f)).join(",")})`; };
const REFS = Object.fromEntries(corpus.references.map((r) => [r.id, r]));
const evUrl = (t) => (t.ref && REFS[t.ref]?.url) || null;
const evNote = (t) => t.link_note || "";
const go = (h) => { if (location.hash === h) onRoute(); else location.hash = h; };

// ---------- map + topics ----------
function renderMap() {
  const sel = st.route.view === "country" ? st.route.code : null;
  const metric = st.metric && corpus.matrix.find((r) => r.id === st.metric);
  const topicRows = st.topic ? rowsOf(st.topic).filter(isBool) : [];
  const byTopic = st.topic && !metric && topicRows.length;
  const paths = mapData.countries.map((c) => {
    if (!c.code) return `<path d="${c.d}"></path>`;
    let cls = "apv", style = "";
    if (metric) { const v = metric.values[c.code]; cls += v === "yes" ? " m-yes" : v === "no" ? " m-no" : v === "not_researched" ? " m-na" : v === "regional" ? " m-reg" : " m-text"; }
    else if (byTopic) { const t = topicStat(st.topic, c.code); style = ` style="fill:${shade(t.y / t.n)}"`; }
    if (c.code === sel) cls += " sel";
    return `<path class="${cls}"${style} d="${c.d}" data-code="${c.code}" tabindex="0" role="link" aria-label="${esc(C[c.code].name)}: ${c.code === sel ? "close" : "open"} country profile"></path>`;
  }).join("");
  const labels = mapData.countries.filter((c) => c.code).map((c) => {
    const sub = byTopic ? (({ y, n }) => `<tspan class="sub" x="${c.c[0]}" dy="1.15em">${y}/${n}</tspan>`)(topicStat(st.topic, c.code))
      : "";
    return `<text x="${c.c[0]}" y="${c.c[1] - (byTopic ? 5 : 0)}"><tspan x="${c.c[0]}">${c.code}</tspan>${sub}</text>`;
  }).join("");
  $("#mapTip").hidden = true;
  // The selected country's outline is drawn on top of all countries, so neighbours cannot cover half of it.
  const selC = sel && mapData.countries.find((c) => c.code === sel);
  const outline = selC ? `<path class="seloutline" d="${selC.d}"></path>` : "";
  $("#map").innerHTML = `<svg viewBox="${mapData.viewBox}" role="group" aria-label="Map of Europe">${paths}${outline}${labels}</svg>`;
  const LEG = { yes: ["#6fbf8f", "Yes"], no: ["#e2c98b", "No"], regional: ["#b9a3de", "Regionally dependent"], text: ["#8fb3de", "Other / descriptive"], not_researched: ["#c9d0d3", "Not researched"] };
  const present = metric ? [...new Set(CODES.map((c) => { const v = metric.values[c]; return LEG[v] ? v : "text"; }))] : [];
  const ORDER = Object.keys(LEG); // fixed order: Yes, No, Regionally dependent, Other, Not researched
  present.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  $("#mapLegend").innerHTML = metric
    ? present.map((k) => `<span><i style="background:${LEG[k][0]}"></i>${LEG[k][1]}</span>`).join("")
    : byTopic
      ? `<span class="grad"><b>None</b><i></i><b>All</b></span><span>Share of the topic’s criteria answered “Yes”</span>`
      : `<span><i style="background:#9fd0da"></i>Covered country (click to open)</span><span><i style="background:#e3e9eb"></i>Not covered</span>`;
  $("#mapTitle").textContent = st.route.view === "country" ? C[st.route.code].name : "Click a country";
  $("#mapSub").textContent = metric ? `Colour: ${metric.label}` : byTopic ? `Colour: ${AREAS[st.topic]} coverage` : st.topic ? `${AREAS[st.topic]}: no matrix criteria` : "";
}

function renderTopics() {
  const out = ['<h2 class="th">Topics</h2>', `<button class="topic ${st.topic ? "" : "on"}" data-act="topic" data-v="" aria-pressed="${!st.topic}">All topics<small>full overview</small></button>`];
  for (const a of AREA_KEYS) {
    const rs = rowsOf(a), on = st.topic === a;
    if (!rs.length) continue; // topics without comparison criteria (energy market) are not listed
    out.push(`<button class="topic ${on ? "on" : ""}" data-act="topic" data-v="${a}" aria-pressed="${on}">${esc(AREAS[a])}<small>${rs.length ? rs.length + (rs.length === 1 ? " criterion" : " criteria") : "see deep-dive"}</small></button>`);
    if (on && rs.length) {
      out.push(`<div class="crits"><div class="lbl">${rs.length > 1 ? "Colour map by criterion" : "Colour map by"}</div>${rs.map((r) => `<button class="crit ${st.metric === r.id ? "on" : ""}" data-act="metric" data-v="${r.id}" title="${esc(r.question)}">${esc(r.label)}</button>`).join("")}</div>`);
    }
  }
  $("#topics").innerHTML = out.join("");
}

// Clicking the open country again (on the map or its name button) closes it and returns to the overview.
const toggleCountry = (code) => go(st.route.view === "country" && st.route.code === code ? "#/" : `#/country/${code}`);
function initMapControls() {
  const map = $("#map"), tip = $("#mapTip");
  map.addEventListener("mousemove", (e) => {
    const t = e.target.closest("[data-code]");
    if (!t) { tip.hidden = true; return; }
    const code = t.dataset.code, r = st.metric && corpus.matrix.find((x) => x.id === st.metric);
    let extra = "";
    if (r) extra = `: ${valLabel(r.values[code])}${corpus.context?.[r.id]?.[code] ? " (click for background)" : ""}`;
    else if (st.topic && rowsOf(st.topic).some(isBool)) { const { y, n } = topicStat(st.topic, code); extra = `: ${y}/${n} criteria`; }
    tip.textContent = C[code].name + extra;
    const b = map.parentElement.getBoundingClientRect();
    tip.style.left = e.clientX - b.left + "px"; tip.style.top = e.clientY - b.top + "px"; tip.hidden = false;
  });
  map.addEventListener("mouseleave", () => (tip.hidden = true));
  // With a criterion selected, a click opens that criterion's background window (same as a matrix value); otherwise it opens the country.
  const open = (e) => {
    const t = e.target.closest("[data-code]"); if (!t) return;
    const code = t.dataset.code;
    if (st.metric && corpus.context?.[st.metric]?.[code]) openCtx(st.metric, code); else toggleCountry(code);
  };
  map.addEventListener("click", open);
  map.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(e); } });
}

const topicBanner = () => st.topic ? `<div class="note">Topic: <strong>${esc(AREAS[st.topic])}</strong> <button class="chip" data-act="topic" data-v="" style="margin-left:6px">Show all topics</button></div>` : "";

function topicSummary(a) {
  const rs = rowsOf(a);
  if (!rs.length) return `<div class="card"><h2>${esc(AREAS[a])}</h2><p class="lede">The comparison matrix has no criteria for this topic. Open a country to read its ${esc(AREAS[a].toLowerCase())} text in the Deep-dive tab.</p></div>`;
  const body = rs.map((r) => `<tr><th scope="row" title="${esc(r.question)}">${esc(r.label)}</th>${CODES.map((c) => `<td class="c">${ctxCell(r, c)}${r.flags?.[c] ? `<span class="flag" title="${esc(r.flags[c])}">⚑</span>` : ""}</td>`).join("")}</tr>`).join("");
  return `<div class="card"><h2>${esc(AREAS[a])}</h2><p class="lede">All five countries side by side. Click a value for its background and sources.</p>${YES_NOTE}
  <div class="tablewrap"><table class="matrix small"><thead><tr><th></th>${CODES.map((c) => `<th class="c"><a href="#/country/${c}/requirements">${c}</a></th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>
  <p style="margin:10px 0 0"><a href="#/compare">Open the full comparison →</a></p></div>`;
}

// ---------- panel views ----------
function home() {
  return `${st.topic ? topicSummary(st.topic) : ""}
  ${st.topic ? "" : `<div class="card">
    <h2>At a glance</h2>
    <p class="lede">Number of the ${BOOL_N} yes/no matrix criteria answered “Yes” (a national-level rule, target or scheme exists), per country. This indicates how much is regulated, not how favourable it is.</p>
    <div class="glance">${CODES.map((c) => `<a class="row" href="#/country/${c}" style="text-decoration:none;color:inherit"><span><strong>${esc(C[c].name)}</strong></span><span class="v badge b-type">${pctYes(c)}</span></a>`).join("")}</div>
  </div>`}`;
}

function glance(code) {
  let area = "", h = '<div class="glance">';
  for (const r of corpus.matrix.filter((x) => !st.topic || x.area === st.topic)) {
    if (r.area !== area) { area = r.area; h += `<div class="area">${esc(AREAS[area])}</div>`; }
    const f = r.flags?.[code];
    h += `<div class="row"><span title="${esc(r.question)}">${esc(r.label)}</span><span class="v">${ctxCell(r, code)}${f ? `<span class="matrix"><span class="flag" title="${esc(f)}">⚑</span></span>` : ""}</span></div>`;
  }
  return h + "</div>";
}

function countryView(code) {
  const { tab } = st.route, c = C[code];
  const tabs = TABS.map(([k, l]) => `<a href="#/country/${code}/${k}" class="${k === tab ? "on" : ""}">${l}</a>`).join("");
  const body = { overview, requirements, timeline, "deep-dive": deepDive, sources }[tab](code);
  return `<div class="card"><div class="country-head"><div><h1>${esc(c.name)}</h1>${c.native !== c.name ? `<small>${esc(c.native)}</small>` : ""}</div></div>
    <nav class="tabs" aria-label="Sections">${tabs}</nav>${body}</div>`;
}

function overview(code) {
  const paras = corpus.discussion.countries[code] || [];
  const flagged = corpus.matrix.some((r) => r.flags?.[code]);
  return `<h2>Assessment</h2>${paras.map((p, i) => `<p data-id="disc-${code.toLowerCase()}-${i}">${esc(p)}</p>`).join("") || "<p>No assessment available.</p>"}
    <h2 style="margin-top:22px">Criteria at a glance ${YES_INFO}</h2>
    <p class="lede">Hover a label for the full question. Full definitions are in the <a href="#/about">method notes</a>.</p>${topicBanner()}${glance(code)}
    ${flagged ? '<div class="note"><span class="matrix"><span class="flag">⚑</span></span> The matrix value differs from the report’s own country text. See the flagged item and check the deep-dive.</div>' : ""}`;
}

function requirements(code) {
  const all = corpus.requirements.filter((r) => r.country === code);
  const f = st.rf;
  const list = all.filter((r) => (!st.topic || r.area === st.topic) && (f.ver === "all" || r.verifiable === f.ver) && (f.scope === "all" || r.scope === f.scope));
  const scopes = [...new Set(all.map((r) => r.scope))];
  const rt = (corpus.tables || []).find((t) => t.country === code && t.kind === "requirements");
  const viewSwitch = rt ? `<div class="filters"><div class="grp"><span class="lbl">View</span><span class="seg"><button class="${f.view === "cards" ? "on" : ""}" data-act="rf-view" data-v="cards">Cards</button><button class="${f.view === "table" ? "on" : ""}" data-act="rf-view" data-v="table">Report table</button></span></div></div>` : "";
  if (rt && f.view === "table") return viewSwitch + reportTable(rt, true);
  let h = viewSwitch + `<p class="lede">${all.length} requirements listed in the report for this country. Each card gives the rule, its type (binding law, technical standard or subsidy condition) and whether it is <em>quantitatively verifiable</em>: measurable and checkable without interpretation, such as a height or a percentage.</p>
  ${topicBanner()}
  <div class="filters">
    <div class="grp"><span class="lbl">Quantitatively verifiable</span><span class="seg">${[["all", "All"], ["yes", "Yes"], ["no", "No"], ["conditional", "Conditional"]].map(([k, l]) => `<button class="${f.ver === k ? "on" : ""}" data-act="rf-ver" data-v="${k}">${l}</button>`).join("")}</span></div>
    ${scopes.length > 1 ? `<div class="grp"><span class="lbl">Rule type</span><select data-act="rf-scope" aria-label="Rule type"><option value="all">All</option>${scopes.map((s) => `<option value="${s}" ${f.scope === s ? "selected" : ""}>${SCOPE[s][0]}</option>`).join("")}</select></div>` : ""}
  </div>`;
  if (!list.length) return h + (st.topic && !all.some((r) => r.area === st.topic) ? `<div class="empty">The report lists no requirement entries for ${esc(AREAS[st.topic].toLowerCase())} in ${esc(C[code].name)}. <a href="#/country/${code}/deep-dive">Read the deep-dive text →</a></div>` : '<div class="empty">No requirements match these filters.</div>');
  for (const a of AREA_KEYS) {
    const rs = list.filter((r) => r.area === a); if (!rs.length) continue;
    h += `<div class="areahead">${esc(AREAS[a])}</div>` + rs.map(reqCard).join("");
  }
  return h;
}
// Instrument text -> entry in the report's reference list (only where a matching reference exists).
const INSTR_REF = [[/amendment to Decree No\. 425\/2024/, "ref-058"], [/Investitionszuschüsse/, "ref-021"], [/425\/2024/, "ref-052"], [/334\/1992/, "ref-055"], [/283\/2021/, "ref-044"], [/458\/2000/, "ref-031"], [/2023-175|APER/, "ref-033"], [/DGPE instruction/, "ref-017"], [/5 juillet 2024/, "ref-003"], [/2026-674/, "ref-015"], [/DIN SPEC 91434/, "ref-018"], [/GAPDZV/, "ref-051"], [/BauGB/, "ref-004"], [/TED\/765\/2024/, "ref-040"]];
const instrument = (s) => s.split(";").map((part) => {
  const m = INSTR_REF.find(([re]) => re.test(part)), u = m && REFS[m[1]]?.url;
  return u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="Open the source listed in the report’s references (new tab)">${esc(part.trim())} ↗</a>` : esc(part.trim());
}).join("; ");
// A table as printed in the report: requirement name, definition, verifiable? (or a numeric table).
function reportTable(t, withCaption) {
  const cap = (t.caption || `${C[t.country].name}: requirements`).replace(/^Table \d+:?\s*/, "");
  const numeric = t.kind === "aid";
  const body = t.rows.map((r) => `<tr>${r.map((v, k) => `<${k ? "td" : "th scope=\"row\""} class="${numeric && k ? "num" : ""}">${!numeric && k === r.length - 1 ? verCell(v) : esc(v)}</${k ? "td" : "th"}>`).join("")}</tr>`).join("");
  return `<figure class="rtable" ${numeric ? `data-id="${t.id}"` : ""}><figcaption>${esc(cap)}</figcaption>
  <div class="tablewrap"><table class="matrix reportt"><thead><tr>${t.header.map((h, k) => `<th class="${numeric && k ? "num" : ""}">${esc(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>
  ${t.notes.map((n) => `<p class="src">${esc(n)}</p>`).join("")}<p class="src">Reproduced from the report.${withCaption ? " Switch to “Cards” for filters, source links and the rule type." : ""}</p></figure>`;
}
const verCell = (v) => { const k = v.replace(/\*+$/, "").toLowerCase(), star = v.slice(k.length); return VER[k] ? `<span class="badge ${VER[k][1]}">${VER[k][0]}</span>${esc(star)}` : esc(v); };
const reqCard = (r) => `<article class="req" data-id="${r.id}"><h4 class="reqtitle">${esc(corpus.criteria[r.criterion] || "Requirement")}</h4>
  <p>${esc(r.text)}</p>
  <dl class="reqfacts">
    <div><dt>Rule type</dt><dd>${esc(SCOPE[r.scope][0])}</dd></div>
    <div><dt>Quantitatively verifiable</dt><dd>${verBadge(r.verifiable)}${r.verifiable_note ? ` <span class="vnote">${esc(r.verifiable_note)}</span>` : ""}</dd></div>
    ${r.instrument ? `<div><dt>Source</dt><dd>${instrument(r.instrument)}</dd></div>` : ""}
  </dl></article>`;

function tlCard(t, showCountry) {
  const [sl, sc] = STATUS[t.status];
  return `<article class="tl ${t.status}" data-id="${t.id}"><div class="when">${esc(t.date_label)}${t.date_note ? ` · ${esc(t.date_note)}` : ""}${showCountry ? ` · ${esc(C[t.country].name)}` : ""}</div>
  <h4>${esc(t.title)} <span class="badge ${sc}">${sl}</span></h4>${t.title_en ? `<div class="tr">${esc(t.title_en)}</div>` : ""}<div class="src" style="font-size:12.5px;color:var(--muted)">${esc(t.citation)} · ${esc(t.actor)} · ${esc(t.category)}</div><p>${esc(t.text)}</p>${docLink(t)}</article>`;
}
function docLink(t) {
  const u = evUrl(t);
  return u
    ? `<p class="doclink"><a href="${esc(u)}" target="_blank" rel="noopener noreferrer">Open the policy document ↗</a>${evNote(t) ? ` <span class="src">· ${esc(evNote(t))}</span>` : ""}</p>`
    : `<p class="doclink src">No online document is listed for this event in the report’s references.</p>`;
}
function timeline(code) {
  const evs = corpus.timeline.filter((t) => t.country === code && (st.tf === "all" || t.status === st.tf));
  let h = `<div class="filters"><div class="grp"><span class="lbl">Show</span><span class="seg">${[["all", "All"], ["in_force", "In force"], ["adopted_not_in_force", "Adopted"], ["planned", "Planned"]].map(([k, l]) => `<button class="${st.tf === k ? "on" : ""}" data-act="tf" data-v="${k}">${l}</button>`).join("")}</span></div></div>`;
  if (!evs.length) return h + '<div class="empty">No events with this status.</div>';
  let phase = null; h += '<div class="tl-list">';
  for (const t of evs) { if (t.phase !== phase) { phase = t.phase; h += `<div class="phase">${esc(phase)}</div>`; } h += tlCard(t); }
  return h + "</div>";
}

function deepDive(code) {
  const secs = corpus.sections.filter((s) => s.country === code);
  let h = '<p class="lede">Full text of the country analysis, organised by assessment area.</p>' + topicBanner();
  for (const a of AREA_KEYS) {
    if (st.topic && a !== st.topic) continue;
    const ss = secs.filter((s) => s.area === a); if (!ss.length) continue;
    const ids = ss.map((s) => s.id).join(" ");
    h += `<details class="dd" data-ids="${ids}" ${(st.topic === a) || (st.route.focus && ids.includes(st.route.focus.replace(/-p\d+(-\d+)?$/, ""))) ? "open" : ""}><summary>${esc(AREAS[a])}</summary><div class="body">`;
    for (const s of ss) {
      if (ss.length > 1 && s.heading.toLowerCase() !== AREAS[a].toLowerCase().replace(/s$/, "") && !/^(legal definitions|technical requirements|agronomic requirements)$/i.test(s.heading)) h += `<h5>${esc(s.heading)}</h5>`;
      s.paragraphs.forEach((p, i) => (h += `<p data-sid="${s.id}-p${i}">${esc(p)}</p>`));
    }
    for (const t of (corpus.tables || []).filter((x) => x.country === code && x.area === a)) h += reportTable(t);
    h += "</div></details>";
  }
  return h;
}

function sources(code) {
  const own = corpus.references.filter((r) => r.cited_in.includes(code));
  const gen = corpus.references.filter((r) => !r.cited_in.length);
  const li = (r) => `<li>${esc(r.text)}${r.url ? ` <a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">link ↗</a>` : ""}</li>`;
  return `<p class="lede">References cited in the ${esc(C[code].name)} analysis. Matching is automatic (by title or author), so check the full list if a source seems missing.</p>
  <ol class="refs">${own.map(li).join("")}</ol>
  <details class="dd"><summary>General and background references (${gen.length})</summary><div class="body"><ol class="refs">${gen.map(li).join("")}</ol></div></details>`;
}

// Background text for a criterion x country (used where the report lists no requirement entry).
function ctxInline(rowId, code) {
  const c = corpus.context?.[rowId]?.[code];
  if (!c) return '<span class="src" style="color:var(--muted)">No requirement entry listed in the report for this criterion.</span>';
  const srcs = c.sources.map((x) => { const u = x.ref && REFS[x.ref]?.url; return u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(x.cite)} ↗</a>` : esc(x.cite); }).join("; ");
  return `${c.text.split(/\n\n+/).map((p) => `<p style="margin:0 0 6px">${esc(p)}</p>`).join("")}${srcs ? `<p class="src">Source: ${srcs}</p>` : ""}`;
}
function compare() {
  const cols = CODES.filter((c) => st.compare.has(c));
  const sel = `<div class="filters"><div class="grp"><span class="lbl">Countries</span>${CODES.map((c) => `<button class="chip ${st.compare.has(c) ? "on" : ""}" data-act="cmp" data-v="${c}">${esc(C[c].name)}</button>`).join("")}</div></div>`;
  let area = "", rows = "";
  for (const r of corpus.matrix) {
    if (r.area !== area) { area = r.area; rows += `<tr class="area"><td colspan="${cols.length + 1}">${esc(AREAS[area])}</td></tr>`; }
    const open = st.openCrit.has(r.id);
    rows += `<tr class="crit" data-act="crit" data-v="${r.id}" tabindex="0" aria-expanded="${open}"><th scope="row" title="${esc(r.question)}">${open ? "▾" : "▸"} ${esc(r.label)}</th>${cols.map((c) => `<td class="c">${ctxCell(r, c)}${r.flags?.[c] ? `<span class="flag" title="${esc(r.flags[c])}">⚑</span>` : ""}</td>`).join("")}</tr>`;
    if (open) {
      const critKey = r.id;
      rows += `<tr class="detail"><td colspan="${cols.length + 1}"><p class="lede" style="margin-top:0">${esc(r.question)}</p><div class="cols">${cols.map((c) => {
        const rs = corpus.requirements.filter((q) => q.country === c && q.criterion === critKey);
        const flag = r.flags?.[c];
        return `<div class="col"><h6>${esc(C[c].name)}</h6>${rs.length ? rs.map((q) => `<div class="reqitem"><p>${esc(q.text)}</p><div class="verline"><span>Quantitatively verifiable:</span> ${verBadge(q.verifiable)}</div></div>`).join("") : ctxInline(r.id, c)}${flag ? `<p class="src" style="color:var(--warn)">⚑ ${esc(flag)}</p>` : ""}<a href="#/country/${c}/requirements">Open ${esc(C[c].name)} →</a></div>`;
      }).join("")}</div></td></tr>`;
    }
  }
  return `<div class="card"><h2>Compare countries</h2><p class="lede">Click a value for its background and sources, or a criterion name to read the underlying rules side by side.</p>${YES_NOTE}${sel}
    <div class="tablewrap stickyhead"><table class="matrix"><thead><tr><th>Criterion</th>${cols.map((c) => `<th class="c"><a href="#/country/${c}">${esc(C[c].name)}</a></th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

function timelineAll() {
  const dated = corpus.timeline.filter((t) => t.date);
  const years = []; for (let y = Math.min(...dated.map((t) => +t.date.slice(0, 4))); y <= Math.max(...dated.map((t) => +t.date.slice(0, 4))); y++) years.push(y);
  const undated = corpus.timeline.filter((t) => !t.date);
  const sel = corpus.timeline.find((t) => t.id === st.laneSel);
  // compress long empty stretches: show only years that have events
  const used = years.filter((y) => dated.some((t) => +t.date.slice(0, 4) === y));
  const head = `<tr><th class="cn">Country</th>${used.map((y) => `<th>${y}</th>`).join("")}<th>Undated</th></tr>`;
  const evBtn = (t, label) => {
    const u = evUrl(t);
    return u
      ? `<a class="ev ${t.status}" href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="Open the policy document in a new tab${evNote(t) ? " (" + esc(evNote(t)) + ")" : ""}"><b>${esc(label)} <span class="ext" aria-hidden="true">↗</span></b><span class="nm">${esc(t.title)}</span>${t.title_en ? `<em class="tr">${esc(t.title_en)}</em>` : ""}<span class="sr"> (opens in a new tab)</span></a>`
      : `<button class="ev nolink ${t.status} ${st.laneSel === t.id ? "on" : ""}" data-act="ev" data-v="${t.id}" title="No online document listed. Click for the summary."><b>${esc(label)}</b><span class="nm">${esc(t.title)}</span>${t.title_en ? `<em class="tr">${esc(t.title_en)}</em>` : ""}</button>`;
  };
  const body = CODES.map((c) => `<tr><td class="cn"><a href="#/country/${c}/timeline">${esc(C[c].name)}</a></td>${used.map((y) => `<td>${dated.filter((t) => t.country === c && +t.date.slice(0, 4) === y).map((t) => evBtn(t, t.date_label.replace(/ \d{4}$/, ""))).join("")}</td>`).join("")}<td>${undated.filter((t) => t.country === c).map((t) => evBtn(t, t.date_label)).join("")}</td></tr>`).join("");
  return `<div class="card"><h2>Policy timeline, all countries</h2><p class="lede">Click an event to open the policy document in a new tab (<span class="ext">↗</span>). Events without an arrow have no online document in the report’s reference list: click them for a summary. Dashed outlines are adopted-but-not-in-force or planned measures. Years without events are omitted.</p>
  <div class="lanes"><table><thead>${head}</thead><tbody>${body}</tbody></table></div>
  <div style="margin-top:14px">${sel ? tlCard(sel, true) + `<p><a href="#/country/${sel.country}/timeline?focus=${sel.id}">Open in ${esc(C[sel.country].name)} profile →</a></p>` : ''}</div></div>`;
}

const fmtDate = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
if (changelog[0]) $("#updated").textContent = fmtDate(changelog[0].date);
function about() {
  const lim = corpus.discussion.cross.find((s) => /limitations/i.test(s.heading));
  return `<div class="card"><h2>About this observatory</h2>
  <p>This tool turns the findings of a pilot study of agrivoltaic (APV) policy in five EU countries into an interactive reference for developers and investors. All content comes from the study’s final report (ACT project 3.730, December 2026): the comparison matrix, per-country requirement tables, policy timelines, country deep-dives, assessments and references.</p>
  <h3>How to read the matrix</h3>
  <p>The study divides APV regulation into eight assessment areas: ${Object.values(AREAS).map(esc).join(", ")}. Each area has criteria answered Yes / No (or a short descriptor). A “Yes” means a national-level rule or target exists, not that it is favourable for APV development.</p>
  <h3>What “verifiable” means</h3>
  <p>Each requirement is tagged by whether it is <em>quantitatively and unmistakably verifiable</em> (for example “at least 2.10 m above ground”) or qualitative (for example “water availability must be adapted to the crops”). “Conditional” means it becomes verifiable once specifications are provided in the permit application.</p>
  <h3>Rule types</h3>
  <p>Where the report makes clear what a requirement attaches to, it is labelled: <strong>binding rule</strong> (general law), <strong>condition for subsidy / grant</strong> (applies to obtain the support), <strong>technical standard</strong> (e.g. DIN SPEC 91434, not binding on its own) or <strong>optional, scored in grant</strong>.</p>
  <h3>How search works</h3>
  <p>Search runs entirely in your browser. A small language model (downloaded once, then cached) turns your question into a numeric fingerprint and compares it with pre-computed fingerprints of every requirement, timeline entry and report paragraph; exact keyword matching runs alongside so numbers and legal names are still found. Nothing you type is sent anywhere.</p>
  ${lim ? `<h3>${esc(lim.heading)}</h3>${lim.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}` : ""}
  <h3>Disclaimer</h3>
  <p>The source report was produced by MSc students of Wageningen University &amp; Research as part of an academic programme. It is not an official publication of Wageningen University &amp; Research. This site is informational and not legal advice: always verify against the primary legal text before making decisions.</p>
  <p><strong>Device:</strong> this site is designed for use in a browser on a PC or laptop. It works on phones and tablets, but the map and comparison tables are harder to read on small screens, and the semantic search model (~35 MB) is a large download on mobile data.</p>
  <p><strong>AI disclosure:</strong> this interactive tool was built with Claude, an AI model developed by Anthropic. Claude was used to structure the report’s content into this website, write the code, and draft the English translations of timeline event titles. The research findings come from the students’ report. Translations and structured data may contain errors, so check them against the original documents.</p></div>`;
}

// ---------- search results ----------
function searchView() {
  const R = st.results, q = st.q;
  const scopeLabel = st.route.view === "country" && !st.scopeAll ? C[st.route.code].name : "all countries";
  const typeChips = Object.entries(TYPE).map(([k, l]) => `<button class="chip ${st.sf.types.has(k) ? "on" : ""}" data-act="sf-type" data-v="${k}">${l}</button>`).join("");
  const areaChips = AREA_KEYS.map((a) => `<button class="chip ${st.sf.areas.has(a) ? "on" : ""}" data-act="sf-area" data-v="${a}">${esc(AREAS[a])}</button>`).join("");
  const shown = R ? R.results.slice(0, st.shown) : [];
  let h = `<div class="card"><div class="country-head"><h2>Results for “${esc(q)}”</h2><button class="chip" data-act="clear">✕ Clear search</button></div>
  <p class="lede">${R ? `${R.results.length > st.shown ? `Showing ${st.shown} of ${R.results.length} results` : `${R.results.length} result${R.results.length === 1 ? "" : "s"}`} in ${esc(scopeLabel)} · ${R.mode === "hybrid" ? "semantic + keyword" : "keyword"} ranking` : "Searching…"}</p>
  <div class="filters"><div class="grp"><span class="lbl">Rule type</span>${typeChips}</div><div class="grp"><span class="lbl">Area</span>${areaChips}</div></div>`;
  if (R?.suggestion && R.suggestion !== norm(q)) h += `<div class="note">Did you mean <button class="chip" data-act="example" data-q="${esc(R.suggestion)}">${esc(R.suggestion)}</button>?</div>`;
  if (R && search.state !== "ready" && search.state !== "unavailable" && search.state !== "error") h += '<div class="note">Semantic search is still loading; showing keyword results for now. They will refresh automatically.</div>';
  if (R && search.state === "unavailable") h += '<div class="note">Keyword search only: the semantic model is not included in this build.</div>';
  if (R && !R.results.length) h += '<div class="empty">No matches. Try different wording, remove filters, or search all countries.</div>';
  for (const { doc: d, rel } of shown) {
    const tab = TAB_FOR[d.type];
    const href = d.country === "ALL" ? `#/compare?focus=${d.id}` : `#/country/${d.country}/${tab}?focus=${d.id}`;
    const long = d.text.length > 420;
    const body = highlight(esc(long ? d.text.slice(0, 420).replace(/\s+\S*$/, "") + "…" : d.text), q);
    const req = d.type === "requirement" ? corpus.requirements.find((r) => r.id === d.id) : null;
    h += `<article class="res"><div class="meta"><span class="badge b-type">${TYPE[d.type]}</span><span class="badge b-grey">${esc(countryName(d.country))}</span>${d.area ? `<span class="badge b-grey">${esc(AREAS[d.area])}</span>` : ""}${req ? verBadge(req.verifiable) : ""}<span class="rel" title="Relative relevance"><i style="width:${Math.round(rel * 100)}%"></i></span></div>
    <h4>${esc(d.title)}</h4>${d.sub ? `<div class="tr">${esc(d.sub)}</div>` : ""}<p>${body}</p><a class="go" href="${href}">Open in context →</a></article>`;
  }
  if (R && R.results.length > st.shown) h += `<div class="more"><button class="chip" data-act="more">Show ${Math.min(10, R.results.length - st.shown)} more <span class="src">(${R.results.length - st.shown} remaining)</span></button></div>`;
  return h + "</div>";
}

// ---------- background dialog (criterion x country) ----------
// Small floating windows: several can be open at once, each can be dragged by its title bar.
let ctxZ = 50, ctxN = 0;
function ctxHtml(rowId, code) {
  const r = corpus.matrix.find((x) => x.id === rowId), c = corpus.context[rowId][code];
  const src = (s) => { const u = s.ref && REFS[s.ref]?.url; return `<li>${esc(s.cite)}${u ? ` <a href="${esc(u)}" target="_blank" rel="noopener noreferrer">open ↗</a>` : s.ref ? "" : ' <span class="src">(not in the reference list)</span>'}</li>`; };
  const others = CODES.filter((x) => corpus.context[rowId][x]).map((x) => `<button class="chip ${x === code ? "on" : ""}" data-act="ctx-swap" data-v="${rowId}|${x}">${x}</button>`).join("");
  const flag = r.flags?.[code];
  return `<div class="ctx-head" title="Drag to move"><div><div class="src">${esc(AREAS[r.area])}</div><h3>${esc(r.label)}: ${esc(C[code].name)}</h3></div><button class="x" data-act="ctx-close" aria-label="Close">✕</button></div>
    <div class="ctx-scroll"><p class="q">${esc(r.question || "")}</p>
    <p><span class="lbl">Matrix value</span> ${cell(r.values[code])}${flag ? ` <span class="flag-note">⚑ ${esc(flag)}</span>` : ""} ${YES_INFO}</p>
    <div class="ctx-body">${c.text.split(/\n\n+/).map((p) => `<p>${esc(p)}</p>`).join("")}</div>
    ${c.sources.length ? `<h4>Sources</h4><ul class="refs">${c.sources.map(src).join("")}</ul>` : c.none ? "" : '<p class="src">No source is cited for this entry in the background document.</p>'}
    <div class="ctx-foot"><span class="lbl">Other countries</span> ${others}</div>
    <p class="src"><a href="#/country/${code}/requirements">Open the ${esc(C[code].name)} profile →</a></p></div>`;
}
function openCtx(rowId, code) {
  if (!corpus.context?.[rowId]?.[code]) return;
  const key = `${rowId}|${code}`, layer = $("#ctxLayer");
  let w = layer.querySelector(`.ctxwin[data-key="${key}"]`);
  if (w) { w.remove(); return; } // clicking the same value again closes its window
  {
    w = document.createElement("section");
    w.className = "ctxwin"; w.dataset.key = key; w.setAttribute("role", "dialog"); w.setAttribute("aria-label", "Background and sources");
    w.innerHTML = ctxHtml(rowId, code);
    const n = layer.children.length, off = (ctxN++ % 6) * 28;
    w.style.left = Math.max(8, window.innerWidth - 400 - 24 - off) + "px";
    w.style.top = 90 + off + "px";
    layer.appendChild(w);
    if (n >= 6) layer.firstElementChild.remove(); // keep at most six open
  }
  w.style.zIndex = ++ctxZ;
}
function initCtxWindows() {
  const layer = $("#ctxLayer");
  layer.addEventListener("pointerdown", (e) => {
    const w = e.target.closest(".ctxwin"); if (!w) return;
    w.style.zIndex = ++ctxZ;
    const head = e.target.closest(".ctx-head"); if (!head || e.target.closest("button")) return;
    e.preventDefault();
    const sx = e.clientX - w.offsetLeft, sy = e.clientY - w.offsetTop;
    head.setPointerCapture(e.pointerId);
    const move = (m) => {
      w.style.left = Math.min(Math.max(0, m.clientX - sx), window.innerWidth - 80) + "px";
      w.style.top = Math.min(Math.max(0, m.clientY - sy), window.innerHeight - 40) + "px";
    };
    const up = () => { head.removeEventListener("pointermove", move); head.removeEventListener("pointerup", up); };
    head.addEventListener("pointermove", move); head.addEventListener("pointerup", up);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const ws = [...layer.children]; if (!ws.length) return;
    ws.sort((a, b) => b.style.zIndex - a.style.zIndex)[0].remove(); // Esc closes the front window
  });
}

// ---------- render ----------
function renderPanel() {
  const r = st.route; let h;
  if (st.q) h = searchView();
  else if (r.view === "country") h = countryView(r.code);
  else if (r.view === "compare") h = compare();
  else if (r.view === "timeline") h = timelineAll();
  else if (r.view === "about") h = about();
  else h = home();
  $("#panel").innerHTML = h;
  document.querySelectorAll(".nav a").forEach((a) => a.classList.toggle("on", a.dataset.nav === (r.view === "country" ? "home" : r.view)));
  $(".layout").classList.toggle("wide", ["compare", "timeline", "about"].includes(r.view) && !st.q);
  renderTopics();
  renderScopeChips();
  applyFocus();
}
function applyFocus() {
  const f = st.route.focus; if (!f || st.q) return;
  const base = f.replace(/-p\d+(-\d+)?$/, "");
  const el = document.querySelector(`[data-id="${f}"],[data-id="${f.replace(/-\d+$/, "")}"],[data-sid="${f.replace(/-\d+$/, "")}"],[data-sid="${f}"],[data-cross="${f.replace(/^cross-/, "").replace(/-\d+(-\d+)?$/, "")}-${(f.match(/-(\d+)(?:-\d+)?$/) || [])[1]}"]`)
    || document.querySelector(`details[data-ids~="${base}"]`);
  if (!el) return;
  const d = el.closest("details"); if (d) d.open = true;
  el.classList.add("focus");
  el.scrollIntoView({ block: "center", behavior: "smooth" });
}
function renderScopeChips() {
  const el = $("#scopeChips");
  if (st.route.view !== "country") { el.innerHTML = ""; return; }
  const n = C[st.route.code].name;
  el.innerHTML = `Search in: <button class="chip ${st.scopeAll ? "" : "on"}" data-act="scope" data-v="one">${esc(n)} only</button> <button class="chip ${st.scopeAll ? "on" : ""}" data-act="scope" data-v="all">All countries</button>`;
}
function updateStatus(state, detail) {
  const el = $("#modelStatus");
  const map = {
    idle: [""], // shown only while loading or on failure
    loading: [`<span class="dot load"></span>Loading semantic model… ${detail?.pct ?? 0}%`],
    ready: [""],
    unavailable: [""],
    error: [`<span class="dot"></span>Semantic search could not load, using keyword search <button class="linkbtn" data-act="retry-model" title="Reloads the page and downloads the model again. Details: ${esc(detail?.message || "")}">Retry</button>`],
  };
  el.innerHTML = map[state][0];
}

let seq = 0;
async function runSearch() {
  const my = ++seq;
  if (!st.q.trim()) { st.results = null; renderPanel(); return; }
  if (search.state === "idle") search.loadModel();
  if (st.q !== st.lastQ) { st.shown = 10; st.lastQ = st.q; }
  const scope = { types: st.sf.types, areas: st.sf.areas };
  if (st.route.view === "country" && !st.scopeAll) scope.country = st.route.code;
  const res = await search.search(st.q, scope);
  if (my !== seq) return;
  st.results = res; renderPanel();
}

// ---------- events ----------
function onRoute() {
  const prev = st.route?.view;
  st.route = parseHash();
  const page = (v) => (v === "country" ? "home" : v); // the map and country profiles share one page
  if (prev && page(prev) !== page(st.route.view)) $("#ctxLayer").replaceChildren(); // a new page closes all background windows
  if (st.route.topic) { st.topic = st.route.topic; st.metric = st.route.metric; }
  syncHash(); setTitle();
  st.scopeAll = st.route.view !== "country"; // inside a country, search that country by default
  st.q = ""; st.results = null; $("#q").value = "";
  renderMap(); renderPanel();
  if (!st.route.focus) window.scrollTo({ top: 0 });
}
window.addEventListener("hashchange", onRoute);

$("#searchForm").addEventListener("submit", (e) => { e.preventDefault(); st.q = $("#q").value; runSearch(); });
let deb; $("#q").addEventListener("input", (e) => { clearTimeout(deb); deb = setTimeout(() => { st.q = e.target.value; runSearch(); }, 280); });
$("#q").addEventListener("focus", () => { if (search.state === "idle") search.loadModel(); }, { once: true });
search.onState((s, d) => { updateStatus(s, d); if (s === "ready" && st.q) runSearch(); });

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-act]"); if (!t) return;
  const v = t.dataset.v, act = t.dataset.act, toggle = (set, x) => (set.has(x) ? set.delete(x) : set.add(x));
  if (act === "example") { $("#q").value = t.dataset.q; st.q = t.dataset.q; runSearch(); $("#q").focus(); return; }
  if (act === "ctx") { e.preventDefault(); e.stopPropagation(); const [rid, code] = v.split("|"); openCtx(rid, code); return; }
  if (act === "ctx-close") { t.closest(".ctxwin").remove(); return; }
  if (act === "ctx-swap") { // show another country in the same window
    const w = t.closest(".ctxwin"), [rid, code] = v.split("|"), key = `${rid}|${code}`;
    const dup = $("#ctxLayer").querySelector(`.ctxwin[data-key="${key}"]`);
    if (dup && dup !== w) { dup.style.zIndex = ++ctxZ; return; }
    w.dataset.key = key; w.innerHTML = ctxHtml(rid, code); return;
  }
  if (act === "retry-model") { try { sessionStorage.setItem("retryQ", st.q); } catch {} location.reload(); return; }
  if (act === "more") { st.shown += 10; const y = window.scrollY; renderPanel(); window.scrollTo({ top: y }); return; }
  if (act === "clear") { $("#q").value = ""; st.q = ""; st.results = null; renderPanel(); return; }
  if (act === "scope") { st.scopeAll = v === "all"; renderScopeChips(); if (st.q) runSearch(); return; }
  if (act === "sf-type") { toggle(st.sf.types, v); runSearch(); return; }
  if (act === "sf-area") { toggle(st.sf.areas, v); runSearch(); return; }
  if (act === "topic") { st.topic = v || null; const one = st.topic ? rowsOf(st.topic) : []; st.metric = one.length === 1 ? one[0].id : ""; syncHash(); renderMap(); renderTopics(); renderPanel(); return; }
  if (act === "metric") { st.metric = st.metric === v && rowsOf(st.topic).length > 1 ? "" : v; // clicking the active criterion again returns to topic coverage
    syncHash(); renderMap(); renderTopics(); return; }
  if (act === "goto") { toggleCountry(v); return; }
  if (act === "rf-ver") st.rf.ver = v;
  else if (act === "rf-view") st.rf.view = v;
  else if (act === "tf") st.tf = v;
  else if (act === "cmp") { toggle(st.compare, v); if (!st.compare.size) st.compare.add(v); }
  else if (act === "crit") toggle(st.openCrit, v);
  else if (act === "ev") st.laneSel = v;
  else return;
  const y = window.scrollY; renderPanel(); window.scrollTo({ top: y });
});
document.addEventListener("change", (e) => { if (e.target.dataset.act === "rf-scope") { st.rf.scope = e.target.value; renderPanel(); } });
document.addEventListener("keydown", (e) => { const t = e.target.closest?.('tr[data-act="crit"]'); if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); t.click(); } });

// keep the page header height in a CSS variable, so sticky table headers sit just below it
new ResizeObserver(([e]) => document.documentElement.style.setProperty("--toph", e.target.offsetHeight + "px")).observe($(".top"));
initMapControls();
initCtxWindows();
updateStatus(search.state);
onRoute();
// after "Retry" reloaded the page: run the visitor's search again
try { const rq = sessionStorage.getItem("retryQ"); if (rq) { sessionStorage.removeItem("retryQ"); $("#q").value = rq; st.q = rq; runSearch(); } } catch {}
