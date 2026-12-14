import fs from 'node:fs';
import * as turf from '@turf/turf';

const sloRaw = JSON.parse(fs.readFileSync('./public/data/slovenia.geojson', 'utf8'));
const sloFeature = sloRaw.type === 'FeatureCollection' ? sloRaw.features[0] : sloRaw;

// Naloži že shranjene cerkve iz prvih dveh pasov
const existing = JSON.parse(fs.readFileSync('./public/data/churches.geojson', 'utf8'));
const features = existing.features || [];
const seen = new Set(
  features.map((f) => `${f.geometry.coordinates[1].toFixed(4)}_${f.geometry.coordinates[0].toFixed(4)}`)
);

console.log(`Naloženih ${features.length} obstoječih cerkva. Nadaljujem od pasu 3 naprej...`);

// Preostali pasovi (pas 3 razdeljen na jug in sever zaradi Ljubljane)
const BBOXES = [
  '45.42,14.20,46.12,14.55',
  '46.12,14.20,46.88,14.55',
  '45.42,14.55,46.88,14.90',
  '45.42,14.90,46.88,15.30',
  '45.42,15.30,46.88,15.75',
  '45.42,15.75,46.88,16.20',
  '45.42,16.20,46.88,16.61',
];

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

for (let i = 0; i < BBOXES.length; i++) {
  const bbox = BBOXES[i];
  // Samo node in way (nw) brez počasnih relacij
  const query = `[out:json][timeout:60];(nw["amenity"="place_of_worship"]["religion"="christian"](${bbox}););out center tags;`;

  let elements = null;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const url = ENDPOINTS[(i + attempt) % ENDPOINTS.length];
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'HideAndSeekSloveniaApp/1.0',
        },
        body: 'data=' + encodeURIComponent(query),
      });
      if (res.ok) {
        const text = await res.text();
        if (text.trim().startsWith('{')) {
          const json = JSON.parse(text);
          if (Array.isArray(json.elements)) {
            elements = json.elements;
            break;
          }
        }
      }
    } catch {
      // poskusi znova
    }
    console.log(`Blok ${i + 1}/${BBOXES.length}: poskus ${attempt} ni uspel, čakam 10 s...`);
    await new Promise((r) => setTimeout(r, 10000));
  }

  if (!elements) {
    throw new Error(`Blok ${i + 1}/${BBOXES.length} ni uspel.`);
  }

  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (typeof lat !== 'number' || typeof lng !== 'number') continue;

    const dedupeKey = `${lat.toFixed(4)}_${lng.toFixed(4)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const pt = turf.point([lng, lat]);
    if (!turf.booleanPointInPolygon(pt, sloFeature)) continue;

    const tags = el.tags || {};
    if (tags.building === 'chapel' || tags.historic === 'wayside_shrine') continue;

    const name = tags.name || tags['name:sl'] || 'Cerkev';
    pt.properties = { name };
    features.push(pt);
  }

  fs.writeFileSync(
    './public/data/churches.geojson',
    JSON.stringify({ type: 'FeatureCollection', features })
  );

  console.log(`Blok ${i + 1}/${BBOXES.length} shranjen (skupaj cerkva: ${features.length})`);
  await new Promise((r) => setTimeout(r, 4000));
}

console.log(`Končano! Skupaj shranjenih ${features.length} cerkva v public/data/churches.geojson.`);
