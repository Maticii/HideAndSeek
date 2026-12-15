import fs from 'node:fs';
import path from 'node:path';

const PGD_PATH = path.resolve('public/data/fire_stations.geojson');
const ELEV_GRID_PATH = path.resolve('public/data/slovenia_elevation.json');

const pgdData = JSON.parse(fs.readFileSync(PGD_PATH, 'utf-8'));
const grid = JSON.parse(fs.readFileSync(ELEV_GRID_PATH, 'utf-8'));
const cells = grid.cells ?? [];

function estimateElevation(lng, lat) {
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const nearest = cells
    .map((c) => {
      const dLng = (c.lng - lng) * cosLat;
      const dLat = c.lat - lat;
      return { elev: c.elev, distSq: dLng * dLng + dLat * dLat };
    })
    .sort((a, b) => a.distSq - b.distSq)
    .slice(0, 4);

  if (nearest.length === 0) return 0;
  if (nearest[0].distSq < 1e-10) return Math.round(nearest[0].elev);

  let weightSum = 0;
  let elevSum = 0;
  for (const n of nearest) {
    const w = 1 / n.distSq;
    weightSum += w;
    elevSum += n.elev * w;
  }

  return Math.round(elevSum / weightSum);
}

for (const f of pgdData.features ?? []) {
  const [lng, lat] = f.geometry.coordinates;
  f.properties.elev = estimateElevation(lng, lat);
}

fs.writeFileSync(PGD_PATH, JSON.stringify(pgdData, null, 2), 'utf-8');
console.log(`Posodobljenih ${pgdData.features.length} PGD-jev.`);
console.log(
  'Primeri:',
  pgdData.features.slice(0, 6).map((f) => `${f.properties.name}: ${f.properties.elev} m`)
);
