// Pre-renders a static SVG map of Europe from Natural Earth (world-atlas) data.
// Output: site/data/map.json  { viewBox, countries: [{ id, name, code|null, d }] }
import fs from "node:fs";
import { feature } from "topojson-client";
import { geoConicConformal, geoPath, geoCentroid } from "d3-geo";

const topo = JSON.parse(fs.readFileSync("node_modules/world-atlas/countries-50m.json", "utf8"));
const fc = feature(topo, topo.objects.countries);

const HIGHLIGHT = { Austria: "AT", Czechia: "CZ", France: "FR", Germany: "DE", Spain: "ES" };
const EXCLUDE = new Set(["Syria"]); // non-European countries that fall inside the frame
const inEurope = ([lon, lat]) => lon > -12 && lon < 40 && lat > 34 && lat < 71;

const W = 760, H = 640;
const projection = geoConicConformal().rotate([-8, 0]).center([0, 52.5]).parallels([40, 52]).scale(1150).translate([W / 2, H / 2]);
const path = geoPath(projection).digits(1);

const countries = [];
for (const f of fc.features) {
  let geom = f.geometry;
  if (!geom) continue;
  // drop overseas parts (e.g. French Guiana) by keeping polygons whose centroid is in the European window
  if (geom.type === "MultiPolygon") {
    const keep = geom.coordinates.filter((poly) => inEurope(geoCentroid({ type: "Polygon", coordinates: poly })));
    if (!keep.length) continue;
    geom = { type: "MultiPolygon", coordinates: keep };
  } else if (!inEurope(geoCentroid(geom))) continue;
  const name = f.properties.name;
  if (EXCLUDE.has(name)) continue;
  const d = path({ type: "Feature", geometry: geom, properties: {} });
  if (!d) continue;
  const code = HIGHLIGHT[name] || null;
  const entry = { id: String(f.id), name, code, d };
  if (code) {
    // label anchor: centroid of the largest polygon
    const polys = geom.type === "MultiPolygon" ? geom.coordinates.map((c) => ({ type: "Polygon", coordinates: c })) : [geom];
    const big = polys.sort((a, b) => path.area(b) - path.area(a))[0];
    entry.c = path.centroid(big).map((v) => Math.round(v));
  }
  countries.push(entry);
}
fs.mkdirSync("site/data", { recursive: true });
fs.writeFileSync("site/data/map.json", JSON.stringify({ viewBox: `0 0 ${W} ${H}`, countries }));
console.log("countries drawn:", countries.length, "highlighted:", countries.filter((c) => c.code).map((c) => c.code).join(","));
