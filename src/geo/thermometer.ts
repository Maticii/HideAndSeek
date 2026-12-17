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
 * Ustvari črto (simetralo daljice AB) za izris na zemljevidu z geodetsko sredino in smerjo
 */
export function buildBisectorLine(
  a: [number, number],
  b: [number, number],
  halfLengthKm = 350
): Feature<LineString> | null {
  const ptA = turf.point(a);
  const ptB = turf.point(b);
  if (turf.distance(ptA, ptB, { units: 'kilometers' }) < 1e-4) return null;

  const mid = turf.midpoint(ptA, ptB);
  const bearingAB = turf.bearing(ptA, ptB);
  const p1 = turf.destination(mid, halfLengthKm, bearingAB + 90, { units: 'kilometers' });
  const p2 = turf.destination(mid, halfLengthKm, bearingAB - 90, { units: 'kilometers' });

  return turf.lineString([p1.geometry.coordinates, p2.geometry.coordinates]);
}

/**
 * Zgradi polravnino (velik poligon), ki je bližje točki `target` kot `other`
 */
function buildCloserHalfPlane(
  target: [number, number],
  other: [number, number],
  extentKm = 500
): Feature<Polygon> | null {
  const ptTarget = turf.point(target);
  const ptOther = turf.point(other);
  if (turf.distance(ptTarget, ptOther, { units: 'kilometers' }) < 1e-4) return null;

  const mid = turf.midpoint(ptOther, ptTarget);
  const bearingToTarget = turf.bearing(ptOther, ptTarget);

  const side1 = turf.destination(mid, extentKm, bearingToTarget + 90, { units: 'kilometers' });
  const side2 = turf.destination(mid, extentKm, bearingToTarget - 90, { units: 'kilometers' });
  const far1 = turf.destination(side1, extentKm, bearingToTarget, { units: 'kilometers' });
  const far2 = turf.destination(side2, extentKm, bearingToTarget, { units: 'kilometers' });

  const coords = [
    side1.geometry.coordinates,
    side2.geometry.coordinates,
    far2.geometry.coordinates,
    far1.geometry.coordinates,
    side1.geometry.coordinates,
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
