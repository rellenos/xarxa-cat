// Bike lanes of Catalonia from OpenStreetMap (Overpass): separate cycle tracks, lanes painted on the road
// (cycleway / cycleway:left|right|both = lane|track), paths and streets shared with bikes, and cycleways under
// construction or proposed. The OpenFreeMap tiles only carry the separate tracks, hence this layer.
import fs from 'node:fs';
import { overpass } from './planned.mjs';

export const BIKE_QUERY = `[out:json][timeout:600];
area["ISO3166-2"="ES-CT"]->.cat;
(
  way["highway"="cycleway"](area.cat);
  way["cycleway"~"^(lane|track|opposite_lane|opposite_track|shared_lane|share_busway)$"](area.cat);
  way["cycleway:left"~"^(lane|track|shared_lane|share_busway)$"](area.cat);
  way["cycleway:right"~"^(lane|track|shared_lane|share_busway)$"](area.cat);
  way["cycleway:both"~"^(lane|track|shared_lane|share_busway)$"](area.cat);
  way["highway"~"^(path|footway|pedestrian|track|living_street)$"]["bicycle"="designated"](area.cat);
  way["highway"="construction"]["construction"="cycleway"](area.cat);
  way["highway"="proposed"]["proposed"="cycleway"](area.cat);
);
out tags geom;`;

const SIDES = ['cycleway', 'cycleway:left', 'cycleway:right', 'cycleway:both'];

// k: s = segregated track, l = painted lane, c = shared with pedestrians or traffic, o = under construction, p = proposed
function kindOf(t) {
  if (t.highway === 'construction') return 'o';
  if (t.highway === 'proposed') return 'p';
  if (t.highway === 'cycleway') return 's';
  const v = SIDES.map((k) => t[k]).filter(Boolean);
  if (v.some((x) => /track/.test(x))) return 's';
  if (v.some((x) => /lane/.test(x) && !/shared/.test(x))) return 'l';
  return 'c';
}

export async function writeBikeLanes({ cacheFile, outFile, refresh, simplify, log }) {
  const osm = await overpass(BIKE_QUERY, cacheFile, refresh, log, 'OSM bike lanes');
  const features = [];
  const km = { s: 0, l: 0, c: 0, o: 0, p: 0 };
  for (const w of osm.elements || []) {
    if (!w.geometry || w.geometry.length < 2) continue;
    const k = kindOf(w.tags || {});
    const line = simplify(w.geometry.map((p) => [p.lon, p.lat]), 0.00002).map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5]);
    let d = 0;
    for (let i = 1; i < line.length; i++) {
      const c = Math.cos(line[i][1] * Math.PI / 180);
      d += Math.hypot((line[i][0] - line[i - 1][0]) * c, line[i][1] - line[i - 1][1]) * 111.32;
    }
    km[k] += d;
    features.push({ type: 'Feature', properties: { k, ...(w.tags?.name ? { n: w.tags.name } : {}) }, geometry: { type: 'LineString', coordinates: line } });
  }
  fs.writeFileSync(outFile, JSON.stringify({ type: 'FeatureCollection', features }));
  const totals = Object.fromEntries(Object.entries(km).map(([k, v]) => [k, Math.round(v)]));
  log(`bike lanes: ${features.length} ways, km ${JSON.stringify(totals)},`, (fs.statSync(outFile).size / 1e6).toFixed(2), 'MB');
  return totals;
}
