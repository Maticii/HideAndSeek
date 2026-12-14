import * as turf from '@turf/turf';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import type { PlayableArea } from './radar';

export interface ElevationCell {
  lng: number;
  lat: number;
  elev: number; // nadmorska višina v metrih
}

export interface ElevationGridData {
  stepDegLng: number;
  stepDegLat: number;
  cells: ElevationCell[];
}

let cachedElevGrid: ElevationGridData | null = null;

/**
 * Hitro in 100% lokalno (offline) oceni nadmorsko višino na podlagi
 * najbližjih točk v naloženi mreži slovenia_elevation.json (IDW interpolacija).
 */
export function estimateElevationFromGrid(
  grid: ElevationGridData,
  coords: [number, number]
): number {
  const [lng, lat] = coords;
  // Izračunaj razdaljo do vseh celic in vzemi 4 najbližje
  const nearest = grid.cells
    .map((c) => {
      const dLng = (c.lng - lng) * Math.cos((lat * Math.PI) / 180);
      const dLat = c.lat - lat;
      const distSq = dLng * dLng + dLat * dLat;
      return { elev: c.elev, distSq };
    })
    .sort((a, b) => a.distSq - b.distSq)
    .slice(0, 4);

  if (nearest.length === 0) return 0;
  if (nearest[0].distSq < 1e-10) return nearest[0].elev;

  // Uteženo povprečje z inverzno kvadratno razdaljo (IDW)
  let weightSum = 0;
  let elevSum = 0;
  for (const n of nearest) {
    const w = 1 / n.distSq;
    weightSum += w;
    elevSum += n.elev * w;
  }

  return Math.round(elevSum / weightSum);
}

/**
 * Pridobi natančno nadmorsko višino terena (v metrih) za podano koordinato [lng, lat]
 * prek Open-Meteo Copernicus DEM API-ja.
 */
export async function fetchElevationAtPoint(coords: [number, number], grid?: ElevationGridData | null): Promise<number> {
  const [lng, lat] = coords;
  try {
    const res = await fetch(
      `https://api.opentopodata.org/v1/eudem25m?locations=${lat.toFixed(5)},${lng.toFixed(5)}`
    );
    if (res.ok) {
      const data = await res.json();
      const val = data.results?.[0]?.elevation;
      if (typeof val === 'number') return Math.round(val);
    }
  } catch {
    // fallback spodaj
  }

  if (grid) {
    return estimateElevationFromGrid(grid, coords);
  }

  const fallbackRes = await fetch(
    `https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(5)}&longitude=${lng.toFixed(5)}`
  );
  if (!fallbackRes.ok) throw new Error('Napaka pri pridobivanju višine.');
  const fallbackData = (await fallbackRes.json()) as { elevation?: number[] };
  return Math.round(fallbackData.elevation?.[0] ?? 0);
}

/**
 * Naloži predizračunano višinsko mrežo Slovenije iz public/data/slovenia_elevation.json
 */
export async function loadElevationGrid(): Promise<ElevationGridData> {
  if (cachedElevGrid) return cachedElevGrid;

  const res = await fetch('/data/slovenia_elevation.json');
  if (!res.ok) {
    throw new Error('Datoteka slovenia_elevation.json manjka v public/data/');
  }
  const data = (await res.json()) as ElevationGridData;
  cachedElevGrid = data;
  return data;
}

/**
 * Filtrira igralno območje glede na nadmorsko višino:
 * - isHigher = true  -> Hider je VIŠJE od thresholdMeters (obdrži celice z elev >= thresholdMeters)
 * - isHigher = false -> Hider je NIŽJE od thresholdMeters (obdrži celice z elev <= thresholdMeters)
 */
export function applyElevationFilter(
  currentArea: PlayableArea,
  grid: ElevationGridData,
  thresholdMeters: number,
  isHigher: boolean
): PlayableArea {
  if (!currentArea) return null;

  const halfLng = grid.stepDegLng / 2;
  const halfLat = grid.stepDegLat / 2;

  // Izberi celice, ki ustrezajo pogoju (višje ali nižje)
  const matchingPolygons: Feature<Polygon>[] = [];

  for (const cell of grid.cells) {
    const matches = isHigher ? cell.elev >= thresholdMeters : cell.elev <= thresholdMeters;
    if (!matches) continue;

    // Hiter predfilter: preskoči celice, ki so zagotovo zunaj bounding boxa trenutnega območja
    const rect = turf.bboxPolygon([
      cell.lng - halfLng,
      cell.lat - halfLat,
      cell.lng + halfLng,
      cell.lat + halfLat,
    ]);
    matchingPolygons.push(rect);
  }

  if (matchingPolygons.length === 0) return null;

  // Združi izbrane celice v en MultiPolygon / Polygon
  const elevMask: Feature<Polygon | MultiPolygon> =
    matchingPolygons.length === 1
      ? matchingPolygons[0]
      : (turf.union(turf.featureCollection(matchingPolygons)) as Feature<Polygon | MultiPolygon>);

  if (!elevMask) return null;

  const result = turf.intersect(turf.featureCollection([currentArea, elevMask]));
  return result ? turf.cleanCoords(result) : null;
}