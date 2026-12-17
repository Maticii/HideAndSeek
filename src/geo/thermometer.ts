import * as turf from '@turf/turf';
import type { Feature, LineString, Polygon, Position } from 'geojson';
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
 * Vzorči točke vzdolž simetrale daljice AB (vedno skozi natančno sredino `mid`).
 */
function sampleBisectorPoints(
  a: [number, number],
  b: [number, number],
  halfLengthKm: number,
  stepKm = 10
): { points: Position[]; bearingAB: number } | null {
  const ptA = turf.point(a);
  const ptB = turf.point(b);
  if (turf.distance(ptA, ptB, { units: 'kilometers' }) < 1e-4) return null;

  const mid = turf.midpoint(ptA, ptB);
  const bearingAB = turf.bearing(ptA, ptB);
  const bearingLeft = bearingAB - 90;
  const bearingRight = bearingAB + 90;

  const points: Position[] = [];
  for (let d = halfLengthKm; d >= stepKm; d -= stepKm) {
    points.push(turf.destination(mid, d, bearingLeft, { units: 'kilometers' }).geometry.coordinates);
  }
  points.push(mid.geometry.coordinates);
  for (let d = stepKm; d <= halfLengthKm; d += stepKm) {
    points.push(turf.destination(mid, d, bearingRight, { units: 'kilometers' }).geometry.coordinates);
  }

  return { points, bearingAB };
}

/**
 * Ustvari črto (simetralo daljice AB) za izris na zemljevidu
 */
export function buildBisectorLine(
  a: [number, number],
  b: [number, number],
  halfLengthKm = 300
): Feature<LineString> | null {
  const sampled = sampleBisectorPoints(a, b, halfLengthKm, 10);
  if (!sampled) return null;
  return turf.lineString(sampled.points);
}

/**
 * Zgradi polravnino (velik poligon), ki je bližje točki `target` kot `other`
 */
function buildCloserHalfPlane(
  target: [number, number],
  other: [number, number],
  extentKm = 400
): Feature<Polygon> | null {
  const sampled = sampleBisectorPoints(other, target, extentKm, 20);
  if (!sampled) return null;

  const first = turf.point(sampled.points[0]);
  const last = turf.point(sampled.points[sampled.points.length - 1]);
  const farFirst = turf.destination(first, extentKm, sampled.bearingAB, { units: 'kilometers' });
  const farLast = turf.destination(last, extentKm, sampled.bearingAB, { units: 'kilometers' });

  const coords: Position[] = [
    ...sampled.points,
    farLast.geometry.coordinates,
    farFirst.geometry.coordinates,
    sampled.points[0],
  ];

  return turf.polygon([coords]);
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
