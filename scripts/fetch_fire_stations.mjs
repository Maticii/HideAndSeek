import fs from 'node:fs';
import path from 'node:path';

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const OUTPUT_PATH = path.resolve('public/data/fire_stations.geojson');
const ELEV_GRID_PATH = path.resolve('public/data/slovenia_elevation.json');

const QUERY = `
[out:json][timeout:60];
area["ISO3166-1"="SI"][admin_level=2]->.slovenia;
(
  node["amenity"="fire_station"](area.slovenia);
  way["amenity"="fire_station"](area.slovenia);
  relation["amenity"="fire_station"](area.slovenia);
);
out center tags;
`;

function createElevationEstimator(gridPath) {
  if (!fs.existsSync(gridPath)) {
    console.warn('Opozorilo: slovenia_elevation.json ni najden, višina bo 0.');
    return () => 0;
  }

  const raw = JSON.parse(fs.readFileSync(gridPath, 'utf-8'));

  // Podpri oba možna formata mreže (2D matrika ali 1D seznam vrednosti)
  const minLat = raw.minLat ?? raw.latMin ?? 45.4;
  const maxLat = raw.maxLat ?? raw.latMax ?? 46.9;
  const minLon = raw.minLon ?? raw.lonMin ?? 13.35;
  const maxLon = raw.maxLon ?? raw.lonMax ?? 16.65;
  const grid = raw.grid ?? raw.elevations ?? raw.data;

  if (!Array.isArray(grid) || grid.length === 0) {
    return () => 0;
  }

  const is2D = Array.isArray(grid[0]);
  const rows = is2D ? grid.length : (raw.rows ?? raw.latSteps ?? 0);
  const cols = is2D ? grid[0].length : (raw.cols ?? raw.lonSteps ?? 0);

  if (rows < 2 || cols < 2) return () => 0;

  const getVal = (r, c) => {
    const rr = Math.max(0, Math.min(rows - 1, r));
    const cc = Math.max(0, Math.min(cols - 1, c));
    return is2D ? (grid[rr][cc] ?? 0) : (grid[rr * cols + cc] ?? 0);
  };

  return (lon, lat) => {
    const rFloat = ((lat - minLat) / (maxLat - minLat)) * (rows - 1);
    const cFloat = ((lon - minLon) / (maxLon - minLon)) * (cols - 1);

    const r0 = Math.floor(rFloat);
    const c0 = Math.floor(cFloat);
    const dr = rFloat - r0;
    const dc = cFloat - c0;

    const v00 = getVal(r0, c0);
    const v01 = getVal(r0, c0 + 1);
    const v10 = getVal(r0 + 1, c0);
    const v11 = getVal(r0 + 1, c0 + 1);

    const interp =
      v00 * (1 - dr) * (1 - dc) +
      v01 * (1 - dr) * dc +
      v10 * dr * (1 - dc) +
      v11 * dr * dc;

    return Math.round(interp);
  };
}

async function main() {
  console.log('Prenašam gasilske domove (PGD) iz Overpass API...');
  const res = await fetch(OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(QUERY)}`,
  });

  if (!res.ok) {
    throw new Error(`Overpass napaka: ${res.status} ${res.statusText}`);
  }

  const data = await res.json();
  const estimateElev = createElevationEstimator(ELEV_GRID_PATH);

  const features = [];
  for (const el of data.elements ?? []) {
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (typeof lat !== 'number' || typeof lon !== 'number') continue;

    const tags = el.tags ?? {};
    const name =
      tags.name ||
      tags['name:sl'] ||
      tags.operator ||
      'Gasilski dom (PGD)';

    const elev =
      typeof tags.ele === 'string' && !Number.isNaN(Number(tags.ele))
        ? Math.round(Number(tags.ele))
        : estimateElev(lon, lat);

    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [Number(lon.toFixed(6)), Number(lat.toFixed(6))],
      },
      properties: {
        id: `pgd_${el.type}_${el.id}`,
        name,
        elev,
        kind: 'pgd',
      },
    });
  }

  const geojson = {
    type: 'FeatureCollection',
    features,
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(geojson, null, 2), 'utf-8');
  console.log(`Uspešno shranjenih ${features.length} gasilskih domov v ${OUTPUT_PATH}`);
  console.log('Primeri:', features.slice(0, 5).map((f) => `${f.properties.name} (${f.properties.elev} m)`));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
