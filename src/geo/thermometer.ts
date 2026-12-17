import * as turf from '@turf/turf';
import type { Feature, LineString, Polygon } from 'geojson';
import type { PlayableArea } from './radar';

/**
 * Izračuna razdaljo v km med dvema točkama [lng, lat]
 */
export function getThermometerDistanceKm(
  a: [number, number],
  b: [number, number]
): number {
  return turf.distance(turf.point(a), turf.point(b), { units: 'kilometers' });
}

/**
 * Ustvari črto (simetralo daljice AB) za izris na zemljevidu
 */
export function buildBisectorLine(
  a: [number, number],
  b: [number, number],
  halfLengthDeg = 5
): Feature<LineString> | null {
  const midLng = (a[0] + b[0]) / 2;
  const midLat = (a[1] + b[1]) / 2;

  const cosLat = Math.cos((midLat * Math.PI) / 180);
  const dx = (b[0] - a[0]) * cosLat;
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return null;

  const px = -dy / len;
  const py = dx / len;

  const p1: [number, number] = [midLng + (px * halfLengthDeg) / cosLat, midLat + py * halfLengthDeg];
  const p2: [number, number] = [midLng - (px * halfLengthDeg) / cosLat, midLat - py * halfLengthDeg];

  return turf.lineString([p1, p2]);
}

/**
 * Zgradi polravnino (velik poligon), ki je bližje točki `target` kot `other`
 */
function buildCloserHalfPlane(
  target: [number, number],
  other: [number, number],
  extentDeg = 6
): Feature<Polygon> | null {
  const midLng = (target[0] + other[0]) / 2;
  const midLat = (target[1] + other[1]) / 2;

  const cosLat = Math.cos((midLat * Math.PI) / 180);
  const dx = (target[0] - other[0]) * cosLat;
  const dy = target[1] - other[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return null;

  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;

  const toLngLat = (x: number, y: number): [number, number] => [
    midLng + x / cosLat,
    midLat + y,
  ];

  const c1 = toLngLat(px * extentDeg, py * extentDeg);
  const c2 = toLngLat(-px * extentDeg, -py * extentDeg);
  const c3 = toLngLat(-px * extentDeg + ux * extentDeg, -py * extentDeg + uy * extentDeg);
  const c4 = toLngLat(px * extentDeg + ux * extentDeg, py * extentDeg + uy * extentDeg);

  return turf.polygon([[c1, c2, c3, c4, c1]]);
}

/**
 * Posodobi igralno območje glede na odgovor termometra:
 * - isWarmer = true  -> Hider je bližje točki B (topleje)
 * - isWarmer = false -> Hider je bližje točki A (hladneje)
 */
export function applyThermometerFilter(
  currentArea: PlayableArea,
  pointA: [number, number],
  pointB: [number, number],
  isWarmer: boolean
): PlayableArea {
  if (!currentArea) return null;
  const halfPlane = isWarmer
    ? buildCloserHalfPlane(pointB, pointA)
    : buildCloserHalfPlane(pointA, pointB);
  if (!halfPlane) return currentArea;

  const result = turf.intersect(turf.featureCollection([currentArea, halfPlane]));
  return result ? turf.cleanCoords(result) : null;
}
