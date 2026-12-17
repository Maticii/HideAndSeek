import type { Feature, FeatureCollection, Point, Polygon, MultiPolygon } from 'geojson';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { point } from '@turf/helpers';

export interface McDonaldsData {
  zones: FeatureCollection<Polygon | MultiPolygon>;
  points: FeatureCollection<Point>;
  names: Record<string, string>;
}

let cache: McDonaldsData | null = null;

export async function loadMcDonaldsData(): Promise<McDonaldsData> {
  if (cache) return cache;
  const base = import.meta.env.BASE_URL || '/';
  const [zonesRes, pointsRes] = await Promise.all([
    fetch(`${base}data/mcdonalds_zones.geojson`),
    fetch(`${base}data/mcdonalds_points.geojson`),
  ]);
  const zones = (await zonesRes.json()) as FeatureCollection<Polygon | MultiPolygon>;
  const points = (await pointsRes.json()) as FeatureCollection<Point>;

  const names: Record<string, string> = {};
  for (const f of zones.features) {
    const id = String(f.properties?.zone_id ?? '');
    const name = String(f.properties?.name ?? "McDonald's");
    if (id) names[id] = name;
  }

  cache = { zones, points, names };
  return cache;
}

export function findMcDonaldsZone(
  coords: [number, number],
  data: McDonaldsData
): { zoneId: string; name: string; feature: Feature<Polygon | MultiPolygon> } | null {
  const pt = point(coords);
  for (const f of data.zones.features) {
    if (booleanPointInPolygon(pt, f)) {
      const zoneId = String(f.properties?.zone_id ?? '');
      const name = String(f.properties?.name ?? "McDonald's");
      return { zoneId, name, feature: f };
    }
  }
  return null;
}
