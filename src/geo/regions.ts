import * as turf from '@turf/turf';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import type { PlayableArea } from './radar';

export type RegionFeature = Feature<
  Polygon | MultiPolygon,
  { shapeName?: string; name?: string; [key: string]: unknown }
>;

export type RegionsCollection = FeatureCollection<
  Polygon | MultiPolygon,
  { shapeName?: string; name?: string; [key: string]: unknown }
>;

let cachedRegions: RegionsCollection | null = null;

/**
 * Naloži vseh 12 slovenskih statističnih regij iz public/data/regions.geojson
 */
export async function loadRegions(): Promise<RegionsCollection> {
  if (cachedRegions) return cachedRegions;

  const response = await fetch('./data/regions.geojson');
  if (!response.ok) {
    throw new Error('Napaka pri nalaganju regions.geojson');
  }
  const data = (await response.json()) as RegionsCollection;
  cachedRegions = data;
  return data;
}

/**
 * Vrne ime izbrane statistične regije (npr. Savinjska, Gorenjska, Primorsko-notranjska ...)
 */
export function getRegionName(feature: RegionFeature | null): string {
  if (!feature || !feature.properties) return 'Neznana regija';
  return String(feature.properties.shapeName || feature.properties.name || 'Neznana regija');
}

/**
 * Poišče statistično regijo, v kateri leži podana koordinata [lng, lat]
 */
export function findRegionAtPoint(
  regions: RegionsCollection,
  coords: [number, number]
): RegionFeature | null {
  const pt = turf.point(coords);
  for (const feature of regions.features) {
    if (turf.booleanPointInPolygon(pt, feature)) {
      return feature;
    }
  }
  return null;
}

/**
 * Posodobi igralno območje glede na izbrano statistično regijo:
 * - isSameRegion = true  -> Hider JE v tej regiji (obdrži samo presek z regijo)
 * - isSameRegion = false -> Hider NI v tej regiji (odštej regijo od igralnega območja)
 */
export function applyRegionFilter(
  currentArea: PlayableArea,
  region: RegionFeature,
  isSameRegion: boolean
): PlayableArea {
  if (!currentArea) return null;

  const result = isSameRegion
    ? turf.intersect(turf.featureCollection([currentArea, region]))
    : turf.difference(turf.featureCollection([currentArea, region]));

  return result ? turf.cleanCoords(result) : null;
}