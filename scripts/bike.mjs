// Shared bikes: station positions of the docked bike-share systems in Catalonia, from the CityBikes API
// (https://api.citybik.es, open, CORS enabled). The page asks CityBikes for live availability when the layer is on.
const API = 'https://api.citybik.es/v2/networks';
const SKIP = /^dott-/; // free-floating vehicles, not stations

export async function buildBikeShare({ insideCatalonia, round, log }) {
  const res = await fetch(`${API}?fields=id,name,location,company`);
  if (!res.ok) throw new Error(`CityBikes ${res.status}`);
  const all = (await res.json()).networks || [];
  const wanted = all.filter((n) => n.location && !SKIP.test(n.id) && insideCatalonia(n.location.longitude, n.location.latitude));
  const networks = [], stations = [];
  for (const n of wanted) {
    const r = await fetch(`${API}/${n.id}?fields=stations`);
    if (!r.ok) { log(`  bike share ${n.id}: HTTP ${r.status}, skipped`); continue; }
    const st = (await r.json()).network?.stations || [];
    if (!st.length) continue;
    let b = [180, 90, -180, -90];
    const k = networks.length;
    for (const s of st) {
      b = [Math.min(b[0], s.longitude), Math.min(b[1], s.latitude), Math.max(b[2], s.longitude), Math.max(b[3], s.latitude)];
      const slots = s.extra?.slots ?? ((s.free_bikes ?? 0) + (s.empty_slots ?? 0));
      stations.push([k, s.id, (s.name || '').trim().replace(/\s+/g, ' '), round(s.longitude), round(s.latitude), slots || 0]);
    }
    networks.push({ id: n.id, name: n.name, city: n.location.city, n: st.length, b: b.map(round) });
  }
  log(`bike share: ${networks.length} systems, ${stations.length} stations`);
  return { generated: new Date().toISOString(), source: 'CityBikes', networks, stations };
}
