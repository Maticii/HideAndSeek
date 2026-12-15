import fs from 'node:fs';
import path from 'node:path';
import * as turf from '@turf/turf';

const INPUT_CANDIDATES = [
  path.resolve('public/data/raw_pgd.geojson'),
  path.resolve(process.env.HOME || '', 'Downloads/export.geojson'),
  path.resolve(process.env.HOME || '', 'Prenosi/export.geojson'),
];

const OUTPUT_PATH = path.resolve('public/data/fire_stations.geojson');
const ELEV_GRID_PATH = path.resolve('public/data/slovenia_elevation.json');
const SLOVENIA_PATH = path.resolve('public/data/slovenia.geojson');

function findInputFile() {
  for (const p of INPUT_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(
    `Nisem našel vhodne datoteke. Preveri, da obstaja na eni od poti:\n- ${INPUT_CANDIDATES.join('\n- ')}`
  );
}

function loadSloveniaPolygon() {
  if (!fs.existsSync(SLOVENIA_PATH)) return null;
  const raw = JSON.parse(fs.readFileSync(SLOVENIA_PATH, 'utf-8'));
  if (raw.type === 'FeatureCollection') return raw.features[0] ?? null;
  if (raw.type === 'Feature') return raw;
  return turf.feature(raw);
}

function createElevationEstimator(gridPath) {
  if (!fs.existsSync(gridPath)) return () => 0;

  const raw = JSON.parse(fs.readFileSync(gridPath, 'utf-8'));
  const minLat = raw.minLat ?? raw.latMin ?? 45.4;
  const maxLat = raw.maxLat ?? raw.latMax ?? 46.9;
  const minLon = raw.minLon ?? raw.lonMin ?? 13.35;
  const maxLon = raw.maxLon ?? raw.lonMax ?? 16.65;
  const grid = raw.grid ?? raw.elevations ?? raw.data;

  if (!Array.isArray(grid) || grid.length === 0) return () => 0;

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

    return Math.round(
      getVal(r0, c0) * (1 - dr) * (1 - dc) +
      getVal(r0, c0 + 1) * (1 - dr) * dc +
      getVal(r0 + 1, c0) * dr * (1 - dc) +
      getVal(r0 + 1, c0 + 1) * dr * dc
    );
  };
}

function main() {
  const inputPath = findInputFile();
  console.log(`Berem datoteko: ${inputPath}`);
  const raw = JSON.parse(fs.readFileSync(inputPath, 'utf-8'));
  const sloPoly = loadSloveniaPolygon();
  const estimateElev = createElevationEstimator(ELEV_GRID_PATH);

  const features = [];
  for (let i = 0; i < (raw.features ?? []).length; i++) {
    const f = raw.features[i];
    if (!f?.geometry) continue;

    const pt =
      f.geometry.type === 'Point'
        ? turf.point(f.geometry.coordinates.slice(0, 2))
        : turf.centroid(f);

    const [lon, lat] = pt.geometry.coordinates;
    if (typeof lon !== 'number' || typeof lat !== 'number') continue;

    const cleanPt = turf.point([Number(lon.toFixed(6)), Number(lat.toFixed(6))]);
    if (sloPoly && !turf.booleanPointInPolygon(cleanPt, sloPoly)) continue;

    const props = f.properties ?? {};
    const name =
      props.name ||
      props['name:sl'] ||
      props.operator ||
      'Gasilski dom (PGD)';

    const elev =
      typeof props.ele === 'string' && !Number.isNaN(Number(props.ele))
        ? Math.round(Number(props.ele))
        : estimateElev(lon, lat);

    features.push({
      type: 'Feature',
      geometry: cleanPt.geometry,
      properties: {
        id: `pgd_${props['@id'] ?? i}`,
        name,
        elev,
        kind: 'pgd',
      },
    });
  }

  fs.writeFileSync(
    OUTPUT_PATH,
    JSON.stringify({ type: 'FeatureCollection', features }, null, 2),
    'utf-8'
  );
  console.log(`Uspešno shranjenih ${features.length} PGD-jev v ${OUTPUT_PATH}`);
  console.log('Primeri:', features.slice(0, 5).map((f) => `${f.properties.name} (${f.properties.elev} m)`));
}

main();
