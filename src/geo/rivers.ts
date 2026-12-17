import * as turf from '@turf/turf';
import { loadSloveniaBounds, type PlayableArea } from './radar';

export interface RiverFeature extends GeoJSON.Feature<GeoJSON.MultiLineString> {
  properties: {
    name: string;
  };
}

export interface RiversCollection extends GeoJSON.FeatureCollection<GeoJSON.MultiLineString> {
  features: RiverFeature[];
}

export interface RiverZones {
  byName: Record<string, PlayableArea>;
  lines: RiversCollection;
}

const SLOVENIA_BBOX: [number, number, number, number] = [13.2, 45.3, 16.7, 47.0];

export async function loadRiverZones(): Promise<RiverZones> {
  const [res, sloBounds] = await Promise.all([
    fetch('./data/rivers.geojson?v=1'),
    loadSloveniaBounds().catch(() => null),
  ]);
  const lines: RiversCollection = await res.json();

  const samplePoints: GeoJSON.Feature<GeoJSON.Point, { name: string }>[] = [];
  const seenGrid = new Set<string>();

  for (const feat of lines.features) {
    const { name } = feat.properties;

    for (const lineCoords of feat.geometry.coordinates) {
      if (lineCoords.length < 2) continue;
      const line = turf.lineString(lineCoords);
      const lenKm = turf.length(line, { units: 'kilometers' });

      const steps = Math.max(1, Math.ceil(lenKm / 2.0));
      for (let i = 0; i <= steps; i++) {
        const dist = Math.min(lenKm, (i / steps) * lenKm);
        const pt = turf.along(line, dist, { units: 'kilometers' });
        const [lng, lat] = pt.geometry.coordinates;

        const gridKey = `${name}:${Math.round(lng * 100)}:${Math.round(lat * 100)}`;
        if (seenGrid.has(gridKey)) continue;
        seenGrid.add(gridKey);

        samplePoints.push(turf.point([lng, lat], { name }));
      }
    }
  }

  const voronoi = turf.voronoi(turf.featureCollection(samplePoints), {
    bbox: SLOVENIA_BBOX,
  });

  const grouped: Record<string, GeoJSON.Feature<GeoJSON.Polygon>[]> = {};

  for (const cell of voronoi.features) {
    if (!cell || !cell.geometry) continue;

    let matchedName: string | null = null;
    for (const pt of samplePoints) {
      if (turf.booleanPointInPolygon(pt, cell)) {
        matchedName = pt.properties.name;
        break;
      }
    }
    if (!matchedName) {
      const center = turf.centroid(cell);
      matchedName = findNearestRiverNameFromLines(lines, center.geometry.coordinates as [number, number]);
    }
    if (!matchedName) continue;

    if (!grouped[matchedName]) grouped[matchedName] = [];
    grouped[matchedName].push(cell);
  }

  const byName: Record<string, PlayableArea> = {};
  for (const [name, cells] of Object.entries(grouped)) {
    let zone: PlayableArea = null;
    if (cells.length === 1) {
      zone = cells[0];
    } else if (cells.length > 1) {
      zone = turf.union(turf.featureCollection(cells)) ?? null;
    }

    if (zone && sloBounds) {
      try {
        zone = turf.intersect(turf.featureCollection([zone, sloBounds])) ?? zone;
      } catch {
        // obdrži neobrezano cono, če pride do robne napake geometrije
      }
    }

    if (zone) byName[name] = zone;
  }

  return { byName, lines };
}

function findNearestRiverNameFromLines(
  lines: RiversCollection,
  coords: [number, number]
): string | null {
  const pt = turf.point(coords);
  let bestName: string | null = null;
  let bestDist = Infinity;

  for (const feat of lines.features) {
    const name = feat.properties.name;
    for (const lineCoords of feat.geometry.coordinates) {
      if (lineCoords.length < 2) continue;
      const d = turf.pointToLineDistance(pt, turf.lineString(lineCoords), { units: 'kilometers' });
      if (d < bestDist) {
        bestDist = d;
        bestName = name;
      }
    }
  }
  return bestName;
}

export function findNearestRiverName(
  zones: RiverZones,
  coords: [number, number]
): string | null {
  return findNearestRiverNameFromLines(zones.lines, coords);
}

export function applyRiverFilter(
  currentArea: PlayableArea,
  riverZone: PlayableArea,
  isSame: boolean
): PlayableArea {
  if (!currentArea || !riverZone) return currentArea;
  if (isSame) {
    const intersection = turf.intersect(
      turf.featureCollection([currentArea, riverZone])
    );
    return intersection ?? currentArea;
  } else {
    const diff = turf.difference(
      turf.featureCollection([currentArea, riverZone])
    );
    return diff ?? currentArea;
  }
}
