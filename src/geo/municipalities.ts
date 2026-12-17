import * as turf from '@turf/turf';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import type { PlayableArea } from './radar';

export type MunicipalityFeature = Feature<Polygon | MultiPolygon, { shapeName?: string; name?: string; [key: string]: unknown }>;
export type MunicipalitiesCollection = FeatureCollection<Polygon | MultiPolygon, { shapeName?: string; name?: string; [key: string]: unknown }>;

let cachedMunicipalities: MunicipalitiesCollection | null = null;

/**
 * Naloži vseh 212 slovenskih občin iz public/data/municipalities.geojson
 */
export async function loadMunicipalities(): Promise<MunicipalitiesCollection> {
  if (cachedMunicipalities) return cachedMunicipalities;

  const response = await fetch('./data/municipalities.geojson?v=3');
  if (!response.ok) {
    throw new Error('Napaka pri nalaganju municipalities.geojson?v=3');
  }
  const data = (await response.json()) as MunicipalitiesCollection;
  cachedMunicipalities = data;
  return data;
}

/**
 * Vrne berljivo ime občine iz lastnosti GeoJSON objekta
 */
export function getMunicipalityName(feature: MunicipalityFeature | null): string {
  if (!feature || !feature.properties) return 'Neznana občina';
  return String(feature.properties.shapeName || feature.properties.name || 'Neznana občina');
}

/**
 * Poišče občino, v kateri leži podana koordinata [lng, lat]
 */
export function findMunicipalityAtPoint(
  municipalities: MunicipalitiesCollection,
  coords: [number, number]
): MunicipalityFeature | null {
  const pt = turf.point(coords);
  for (const feature of municipalities.features) {
    if (turf.booleanPointInPolygon(pt, feature)) {
      return feature;
    }
  }
  return null;
}

/**
 * Posodobi igralno območje glede na izbrano občino:
 * - isSameMunicipality = true  -> Hider JE v tej občini (obdrži samo presek z občino)
 * - isSameMunicipality = false -> Hider NI v tej občini (odštej občino od območja)
 */
export function applyMunicipalityFilter(
  currentArea: PlayableArea,
  municipality: MunicipalityFeature,
  isSameMunicipality: boolean
): PlayableArea {
  if (!currentArea) return null;

  const result = isSameMunicipality
    ? turf.intersect(turf.featureCollection([currentArea, municipality]))
    : turf.difference(turf.featureCollection([currentArea, municipality]));

  return result ? turf.cleanCoords(result) : null;
}