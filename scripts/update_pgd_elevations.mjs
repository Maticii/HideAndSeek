import fs from 'node:fs';
import path from 'node:path';

const PGD_PATH = path.resolve('public/data/fire_stations.geojson');
const pgdData = JSON.parse(fs.readFileSync(PGD_PATH, 'utf-8'));
const features = pgdData.features ?? [];

const BATCH_SIZE = 100;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchBatchElevations(batch) {
  const lats = batch.map((f) => f.geometry.coordinates[1].toFixed(5)).join(',');
  const lngs = batch.map((f) => f.geometry.coordinates[0].toFixed(5)).join(',');
  const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lngs}`;

  while (true) {
    const res = await fetch(url);
    if (res.status === 429) {
      console.log('Rate limit (429) – čakam 65 sekund pred nadaljevanjem...');
      await sleep(65000);
      continue;
    }
    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}: ${await res.text()}`);
    }
    const data = await res.json();
    if (!Array.isArray(data.elevation) || data.elevation.length !== batch.length) {
      throw new Error('Nepričakovan odgovor Open-Meteo API.');
    }
    return data.elevation;
  }
}

async function main() {
  console.log(`Pridobivam natančne DEM višine za ${features.length} PGD-jev...`);

  for (let i = 0; i < features.length; i += BATCH_SIZE) {
    const batch = features.slice(i, i + BATCH_SIZE);
    const elevations = await fetchBatchElevations(batch);
    batch.forEach((f, idx) => {
      f.properties.elev = Math.round(elevations[idx]);
    });
    fs.writeFileSync(PGD_PATH, JSON.stringify(pgdData, null, 2), 'utf-8');
    console.log(`Obdelanih in shranjenih ${Math.min(i + BATCH_SIZE, features.length)}/${features.length}...`);
    if (i + BATCH_SIZE < features.length) {
      await sleep(1500);
    }
  }

  console.log('Končano! Primeri:');
  console.log(features.slice(0, 6).map((f) => `${f.properties.name}: ${f.properties.elev} m`));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
