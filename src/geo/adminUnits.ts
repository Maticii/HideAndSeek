import * as turf from '@turf/turf';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import type { PlayableArea } from './radar';

export type AdminUnitFeature = Feature<Polygon | MultiPolygon, { name?: string; municipalities?: string[]; [key: string]: unknown }>;
export type AdminUnitsCollection = FeatureCollection<Polygon | MultiPolygon, { name?: string; municipalities?: string[]; [key: string]: unknown }>;

let cachedAdminUnits: AdminUnitsCollection | null = null;

/**
 * Naloži vseh 58 slovenskih upravnih enot iz public/data/admin_units.geojson
 */
export async function loadAdminUnits(): Promise<AdminUnitsCollection> {
  if (cachedAdminUnits) return cachedAdminUnits;

  const response = await fetch('./data/admin_units.geojson?v=1');
  if (!response.ok) {
    throw new Error('Napaka pri nalaganju admin_units.geojson?v=1');
  }
  const data = (await response.json()) as AdminUnitsCollection;
  cachedAdminUnits = data;
  return data;
}

/**
 * Vrne berljivo ime upravne enote iz lastnosti GeoJSON objekta
 */
export function getAdminUnitName(feature: AdminUnitFeature | null): string {
  if (!feature || !feature.properties) return 'Neznana upravna enota';
  return String(feature.properties.name || 'Neznana upravna enota');
}

/**
 * Poišče upravno enoto, v kateri leži podana koordinata [lng, lat]
 */
export function findAdminUnitAtPoint(
  adminUnits: AdminUnitsCollection,
  coords: [number, number]
): AdminUnitFeature | null {
  const pt = turf.point(coords);
  for (const feature of adminUnits.features) {
    if (turf.booleanPointInPolygon(pt, feature)) {
      return feature;
    }
  }
  return null;
}

/**
 * Posodobi igralno območje glede na izbrano upravno enoto:
 * - isSameAdminUnit = true  -> Hider JE v tej upravni enoti (obdrži samo presek)
 * - isSameAdminUnit = false -> Hider NI v tej upravni enoti (odštej upravno enoto od območja)
 */
export function applyAdminUnitFilter(
  currentArea: PlayableArea,
  adminUnit: AdminUnitFeature,
  isSameAdminUnit: boolean
): PlayableArea {
  if (!currentArea) return null;

  const result = isSameAdminUnit
    ? turf.intersect(turf.featureCollection([currentArea, adminUnit]))
    : turf.difference(turf.featureCollection([currentArea, adminUnit]));

  return result ? turf.cleanCoords(result) : null;
}
