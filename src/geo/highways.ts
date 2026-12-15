import * as turf from '@turf/turf';
import { loadSloveniaBounds, type PlayableArea } from './radar';

export interface HighwayFeature extends GeoJSON.Feature<GeoJSON.MultiLineString> {
  properties: {
    ref: string;
    name: string;
  };
}

export interface HighwaysCollection extends GeoJSON.FeatureCollection<GeoJSON.MultiLineString> {
  features: HighwayFeature[];
}

export interface HighwayZones {
  byRef: Record<string, PlayableArea>;
  names: Record<string, string>;
  lines: HighwaysCollection;
}

const SLOVENIA_BBOX: [number, number, number, number] = [13.2, 45.3, 16.7, 47.0];

export async function loadHighwayZones(): Promise<HighwayZones> {
  const [res, sloBounds] = await Promise.all([
    fetch('./data/highways.geojson?v=2'),
    loadSloveniaBounds().catch(() => null),
  ]);
  const lines: HighwaysCollection = await res.json();

  const samplePoints: GeoJSON.Feature<GeoJSON.Point, { ref: string }>[] = [];
  const seenGrid = new Set<string>();
  const names: Record<string, string> = {};

  for (const feat of lines.features) {
    const { ref, name } = feat.properties;
    names[ref] = name;

    for (const lineCoords of feat.geometry.coordinates) {
      if (lineCoords.length < 2) continue;
      const line = turf.lineString(lineCoords);
      const lenKm = turf.length(line, { units: 'kilometers' });

      const steps = Math.max(1, Math.ceil(lenKm / 1.5));
      for (let i = 0; i <= steps; i++) {
        const dist = Math.min(lenKm, (i / steps) * lenKm);
        const pt = turf.along(line, dist, { units: 'kilometers' });
        const [lng, lat] = pt.geometry.coordinates;

        // Združi podvojene točke iz obeh vozišč iste avtoceste (~1 km mreža),
        // da turf.voronoi ne dobi podvojenih koordinat in ne zamakne indeksov
        const gridKey = `${ref}:${Math.round(lng * 100)}:${Math.round(lat * 100)}`;
        if (seenGrid.has(gridKey)) continue;
        seenGrid.add(gridKey);

        samplePoints.push(turf.point([lng, lat], { ref }));
      }
    }
  }

  const voronoi = turf.voronoi(turf.featureCollection(samplePoints), {
    bbox: SLOVENIA_BBOX,
  });

  const grouped: Record<string, GeoJSON.Feature<GeoJSON.Polygon>[]> = {};

  for (const cell of voronoi.features) {
    if (!cell || !cell.geometry) continue;

    // Poišči generatorno točko znotraj Voronojeve celice (ne zanašaj se na vrstni red indeksov!)
    let matchedRef: string | null = null;
    for (const pt of samplePoints) {
      if (turf.booleanPointInPolygon(pt, cell)) {
        matchedRef = pt.properties.ref;
        break;
      }
    }
    if (!matchedRef) {
      const center = turf.centroid(cell);
      matchedRef = findNearestHighwayRefFromLines(lines, center.geometry.coordinates as [number, number]);
    }
    if (!matchedRef) continue;

    if (!grouped[matchedRef]) grouped[matchedRef] = [];
    grouped[matchedRef].push(cell);
  }

  const byRef: Record<string, PlayableArea> = {};
  for (const [ref, cells] of Object.entries(grouped)) {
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

    if (zone) byRef[ref] = zone;
  }

  return { byRef, names, lines };
}

function findNearestHighwayRefFromLines(
  lines: HighwaysCollection,
  coords: [number, number]
): string | null {
  const pt = turf.point(coords);
  let bestRef: string | null = null;
  let bestDist = Infinity;

  for (const feat of lines.features) {
    const ref = feat.properties.ref;
    for (const lineCoords of feat.geometry.coordinates) {
      if (lineCoords.length < 2) continue;
      const d = turf.pointToLineDistance(pt, turf.lineString(lineCoords), { units: 'kilometers' });
      if (d < bestDist) {
        bestDist = d;
        bestRef = ref;
      }
    }
  }
  return bestRef;
}

export function findNearestHighwayRef(
  zones: HighwayZones,
  coords: [number, number]
): string | null {
  return findNearestHighwayRefFromLines(zones.lines, coords);
}

export function applyHighwayFilter(
  currentArea: PlayableArea,
  highwayZone: PlayableArea,
  isSame: boolean
): PlayableArea {
  if (!currentArea || !highwayZone) return currentArea;
  if (isSame) {
    const intersection = turf.intersect(
      turf.featureCollection([currentArea, highwayZone])
    );
    return intersection ?? currentArea;
  } else {
    const diff = turf.difference(
      turf.featureCollection([currentArea, highwayZone])
    );
    return diff ?? currentArea;
  }
}
