import fs from 'node:fs';
import path from 'node:path';
import * as turf from '@turf/turf';

const CHURCHES_PATH = path.resolve('public/data/churches.geojson');
const PGD_PATH = path.resolve('public/data/fire_stations.geojson');

const GENERIC_NAMES = new Set([
  'cerkev',
  'kapela',
  'kapelica',
  'podružnična cerkev',
  'župnijska cerkev',
  'gasilski dom',
  'gasilski dom (pgd)',
  'pgd',
]);

function nameScore(name, kind) {
  const clean = (name || '').trim();
  const lower = clean.toLowerCase();
  if (!clean || GENERIC_NAMES.has(lower)) return 0;

  let bonus = 10;
  if (kind === 'pgd') {
    if (/\b(pgd|prostovoljno gasilsko|gasilski dom|gasilska enota|zavod za gasil)\b/i.test(clean)) {
      bonus += 50;
    }
    if (/\b(servis|poligon|zveza|uprava)\b/i.test(clean)) {
      bonus -= 30;
    }
  } else {
    if (/\b(cerkev|župnijska|bazilika|stolnica|sv\.|svetega|svete|marij)\b/i.test(clean)) {
      bonus += 50;
    }
    if (/\b(fontana|dvorana|samostan)\b/i.test(clean)) {
      bonus -= 20;
    }
  }

  return bonus + Math.min(clean.length, 40);
}

function analyzeAndDeduplicate(filePath, kind, thresholdMeters, applyWrite) {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  const features = raw.features ?? [];
  const removedIndices = new Set();
  const duplicatesLog = [];

  for (let i = 0; i < features.length; i++) {
    if (removedIndices.has(i)) continue;
    const f1 = features[i];
    const p1 = turf.point(f1.geometry.coordinates);

    for (let j = i + 1; j < features.length; j++) {
      if (removedIndices.has(j)) continue;
      const f2 = features[j];
      const p2 = turf.point(f2.geometry.coordinates);

      const distM = Math.round(turf.distance(p1, p2, { units: 'kilometers' }) * 1000);
      if (distM <= thresholdMeters) {
        const s1 = nameScore(f1.properties?.name, kind);
        const s2 = nameScore(f2.properties?.name, kind);

        const dropIdx = s2 > s1 ? i : j;
        const keepFeature = dropIdx === i ? f2 : f1;
        const dropFeature = dropIdx === i ? f1 : f2;

        removedIndices.add(dropIdx);
        duplicatesLog.push({
          distM,
          keep: `${keepFeature.properties?.name} (${keepFeature.properties?.elev} m)`,
          drop: `${dropFeature.properties?.name} (${dropFeature.properties?.elev} m)`,
        });

        if (dropIdx === i) break;
      }
    }
  }

  console.log(`\n=== ${path.basename(filePath)} (prag: ${thresholdMeters} m) ===`);
  console.log(`Skupaj prej: ${features.length} | Odstranjenih dvojnikov: ${duplicatesLog.length} | Ostane: ${features.length - removedIndices.size}`);

  if (applyWrite && removedIndices.size > 0) {
    const cleaned = {
      ...raw,
      features: features.filter((_, idx) => !removedIndices.has(idx)),
    };
    fs.writeFileSync(filePath, JSON.stringify(cleaned, null, 2), 'utf-8');
    console.log(`✔ Zapisano v ${filePath}`);
  }
}

analyzeAndDeduplicate(CHURCHES_PATH, 'church', 75, true);
analyzeAndDeduplicate(PGD_PATH, 'pgd', 75, true);
