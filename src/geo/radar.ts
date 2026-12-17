import * as turf from '@turf/turf';
import type { Feature, Polygon, MultiPolygon, FeatureCollection } from 'geojson';

export type PlayableArea = Feature<Polygon | MultiPolygon> | null;

/**
 * Rezervni pravokotnik, dokler se GeoJSON Slovenije ne naloži.
 */
export function createInitialBounds(): Feature<Polygon> {
  return turf.bboxPolygon([13.37, 45.42, 16.61, 46.88]);
}

/**
 * Naloži natančen GeoJSON poligon Slovenije iz public/data/slovenia.geojson
 */
export async function loadSloveniaBounds(): Promise<PlayableArea> {
  const response = await fetch('./data/slovenia.geojson?v=2');
  if (!response.ok) {
    throw new Error('Napaka pri nalaganju slovenia.geojson?v=2');
  }
  const data = (await response.json()) as FeatureCollection<Polygon | MultiPolygon> | Feature<Polygon | MultiPolygon>;

  if (data.type === 'FeatureCollection') {
    return data.features[0] ?? null;
  }
  return data;
}

/**
 * Posodobi možno območje glede na radar (ali je hider znotraj ali zunaj radija).
 */
export function applyRadar(
  currentArea: PlayableArea,
  center: [number, number],
  radiusKm: number,
  isInside: boolean
): PlayableArea {
  if (!currentArea) return null;

  const radarCircle = turf.circle(center, radiusKm, {
    steps: 128,
    units: 'kilometers',
  });

  const result = isInside
    ? turf.intersect(turf.featureCollection([currentArea, radarCircle]))
    : turf.difference(turf.featureCollection([currentArea, radarCircle]));

  return result ? turf.cleanCoords(result) : null;
}

/**
 * Izračuna preostalo površino v km²
 */
export function getAreaSqKm(area: PlayableArea): number {
  if (!area) return 0;
  return Number((turf.area(area) / 1_000_000).toFixed(2));
}