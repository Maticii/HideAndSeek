import * as turf from '@turf/turf';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import type { PlayableArea } from './radar';

export type CityZoneFeature = Feature<Polygon | MultiPolygon, { name?: string; fullName?: string; [key: string]: unknown }>;
export type CityZonesCollection = FeatureCollection<Polygon | MultiPolygon, { name?: string; fullName?: string; [key: string]: unknown }>;

let cachedCityZones: CityZonesCollection | null = null;

/**
 * Naloži Voronoi cone vseh 12 mestnih občin iz public/data/city_zones.geojson
 */
export async function loadCityZones(): Promise<CityZonesCollection> {
  if (cachedCityZones) return cachedCityZones;

  const response = await fetch('./data/city_zones.geojson?v=1');
  if (!response.ok) {
    throw new Error('Napaka pri nalaganju city_zones.geojson?v=1');
  }
  const data = (await response.json()) as CityZonesCollection;
  cachedCityZones = data;
  return data;
}

/**
 * Vrne berljivo ime mestne občine
 */
export function getCityZoneName(feature: CityZoneFeature | null): string {
  if (!feature || !feature.properties) return 'Neznana mestna občina';
  return String(feature.properties.name || feature.properties.fullName || 'Neznana mestna občina');
}

/**
 * Poišče Voronoi cono mestne občine, v kateri leži koordinata [lng, lat]
 */
export function findCityZoneAtPoint(
  cityZones: CityZonesCollection,
  coords: [number, number]
): CityZoneFeature | null {
  const pt = turf.point(coords);
  for (const feature of cityZones.features) {
    if (turf.booleanPointInPolygon(pt, feature)) {
      return feature;
    }
  }
  return null;
}

/**
 * Posodobi igralno območje glede na izbrano najbližjo mestno občino:
 * - isSameCity = true  -> Hiderju je najbližja ista mestna občina (obdrži presek)
 * - isSameCity = false -> Hiderju NI najbližja ta mestna občina (odštej cono)
 */
export function applyCityZoneFilter(
  currentArea: PlayableArea,
  cityZone: CityZoneFeature,
  isSameCity: boolean
): PlayableArea {
  if (!currentArea) return null;

  const result = isSameCity
    ? turf.intersect(turf.featureCollection([currentArea, cityZone]))
    : turf.difference(turf.featureCollection([currentArea, cityZone]));

  return result ? turf.cleanCoords(result) : null;
}
