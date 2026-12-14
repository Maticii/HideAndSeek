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
    fetch('./data/highways.geojson'),
    loadSloveniaBounds().catch(() => null),
  ]);
  const lines: HighwaysCollection = await res.json();

  const samplePoints: GeoJSON.Feature<GeoJSON.Point, { ref: string }>[] = [];
  const names: Record<string, string> = {};

  for (const feat of lines.features) {
    const { ref, name } = feat.properties;
    names[ref] = name;

    for (const lineCoords of feat.geometry.coordinates) {
      if (lineCoords.length < 2) continue;
      const line = turf.lineString(lineCoords);
      const lenKm = turf.length(line, { units: 'kilometers' });

      const steps = Math.max(1, Math.ceil(lenKm / 2));
      for (let i = 0; i <= steps; i++) {
        const dist = Math.min(lenKm, (i / steps) * lenKm);
        const pt = turf.along(line, dist, { units: 'kilometers' });
        samplePoints.push(turf.point(pt.geometry.coordinates, { ref }));
      }
    }
  }

  const voronoi = turf.voronoi(turf.featureCollection(samplePoints), {
    bbox: SLOVENIA_BBOX,
  });

  const grouped: Record<string, GeoJSON.Feature<GeoJSON.Polygon>[]> = {};

  voronoi.features.forEach((cell, idx) => {
    if (!cell || !cell.geometry) return;
    const ref = samplePoints[idx]?.properties?.ref;
    if (!ref) return;
    if (!grouped[ref]) grouped[ref] = [];
    grouped[ref].push(cell);
  });

  const byRef: Record<string, PlayableArea> = {};
  for (const [ref, cells] of Object.entries(grouped)) {
    let zone: PlayableArea = null;
    if (cells.length === 1) {
      zone = cells[0];
    } else if (cells.length > 1) {
      zone = turf.union(turf.featureCollection(cells)) ?? null;
    }

    // Obreži cono z mejo Slovenije, da ne sega v sosednje države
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

export function findNearestHighwayRef(
  zones: HighwayZones,
  coords: [number, number]
): string | null {
  const pt = turf.point(coords);
  for (const [ref, poly] of Object.entries(zones.byRef)) {
    if (!poly) continue;
    const geom = poly.geometry;
    if (geom.type === 'Polygon' || geom.type === 'MultiPolygon') {
      if (turf.booleanPointInPolygon(pt, geom)) {
        return ref;
      }
    }
  }
  return null;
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