// Downloads OpenStreetMap data for the playable area of Gijón from the Overpass API.
// Data © OpenStreetMap contributors, ODbL. Usage: node tools/mapgen/fetch.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { BBOX } from './config.ts';

const [s, w, n, e] = BBOX;
const query = `
[out:json][timeout:300][bbox:${s},${w},${n},${e}];
(
  way["building"]; relation["building"];
  way["highway"];
  way["natural"]; relation["natural"];
  way["landuse"]; relation["landuse"];
  way["leisure"]; relation["leisure"];
  way["waterway"];
  way["man_made"~"pier|breakwater|groyne"];
  way["place"="square"];
  way["amenity"]; node["amenity"="place_of_worship"];
  node["natural"="tree"];
  node["historic"]; way["historic"];
);
out geom;`;

const res = await fetch('https://overpass-api.de/api/interpreter', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'asturpg-mapgen/0.1' },
  body: 'data=' + encodeURIComponent(query),
});
if (!res.ok) throw new Error(`Overpass ${res.status}: ${await res.text()}`);
const text = await res.text();
mkdirSync(new URL('./cache/', import.meta.url), { recursive: true });
writeFileSync(new URL('./cache/gijon.osm.json', import.meta.url), text);
const json = JSON.parse(text);
console.log(`saved ${json.elements.length} elements (${(text.length / 1e6).toFixed(1)} MB), osm3s timestamp ${json.osm3s?.timestamp_osm_base}`);
