import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
(maplibregl as unknown as { setWorkerUrl: (url: string) => void }).setWorkerUrl('./maplibre-gl-worker.mjs');
import * as turf from '@turf/turf';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  applyRadar,
  createInitialBounds,
  getAreaSqKm,
  loadSloveniaBounds,
  type PlayableArea,
} from '../geo/radar';
import {
  applyMunicipalityFilter,
  findMunicipalityAtPoint,
  getMunicipalityName,
  loadMunicipalities,
  type MunicipalitiesCollection,
  type MunicipalityFeature,
} from '../geo/municipalities';
import {
  applyRegionFilter,
  findRegionAtPoint,
  getRegionName,
  loadRegions,
  type RegionFeature,
  type RegionsCollection,
} from '../geo/regions';
import {
  applyAdminUnitFilter,
  findAdminUnitAtPoint,
  getAdminUnitName,
  loadAdminUnits,
  type AdminUnitFeature,
  type AdminUnitsCollection,
} from '../geo/adminUnits';
import {
  applyCityZoneFilter,
  findCityZoneAtPoint,
  getCityZoneName,
  loadCityZones,
  type CityZoneFeature,
  type CityZonesCollection,
} from '../geo/cityZones';
import {
  applyRiverFilter,
  findNearestRiverName,
  loadRiverZones,
  type RiverZones,
} from '../geo/rivers';
import {
  applyThermometerFilter,
  buildBisectorLine,
  getThermometerDistanceKm,
} from '../geo/thermometer';
import {
  estimateElevationFromGrid,
  fetchElevationAtPoint,
  loadElevationGrid,
  type ElevationGridData,
} from '../geo/elevation';
import {
  applyHighwayFilter,
  findNearestHighwayRef,
  loadHighwayZones,
  type HighwayZones,
} from '../geo/highways';
import {
  loadMcDonaldsData,
  findMcDonaldsZone,
  type McDonaldsData,
} from '../geo/mcdonalds';
import { QuestionList } from './QuestionList';
import { SEEKER_QUESTIONS, type SeekerQuestion } from './questions';
import { SeekTimer } from './SeekTimer';

export type CenterKind = 'church' | 'pgd';
export type CenterFilter = 'ALL' | 'CHURCH' | 'PGD';
export type CenterMarkStatus = 'candidate' | 'rejected' | 'found';

interface SelectedCenterInfo {
  key: string;
  name: string;
  kind: CenterKind;
  elev?: number;
  coords: [number, number];
}

interface HideoutCenterFeature extends GeoJSON.Feature<GeoJSON.Point> {
  properties: {
    id?: string;
    name: string;
    elev: number;
    kind: CenterKind;
    valid?: boolean;
  };
}

interface HideoutCentersCollection extends GeoJSON.FeatureCollection<GeoJSON.Point> {
  features: HideoutCenterFeature[];
}

interface FilterStep {
  area: PlayableArea;
  minElev: number | null;
  maxElev: number | null;
  centerFilter: CenterFilter;
}

const QUICK_RADII = [0.5, 1, 3, 5, 10, 25, 50];
const SLOVENIA_AREA_KM2 = 20273;

export function SeekerMap() {
  const mapContainer = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const thermMarkerARef = useRef<maplibregl.Marker | null>(null);
  const thermMarkerBRef = useRef<maplibregl.Marker | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);

  const [tab, setTab] = useState<'MAP' | 'QUESTIONS'>('MAP');
  const [tool, setTool] = useState<'RADAR' | 'THERMOMETER' | 'REGION' | 'ADMIN_UNIT' | 'MUNICIPALITY' | 'CITY_ZONE' | 'HIGHWAY' | 'RIVER' | 'MCDONALDS' | 'ELEVATION' | null>(null);
  const [mcdData, setMcdData] = useState<McDonaldsData | null>(null);
  const mcdDataRef = useRef<McDonaldsData | null>(null);
  useEffect(() => {
    mcdDataRef.current = mcdData;
  }, [mcdData]);

  const selectedPointRef = useRef<[number, number] | null>(null);
  const regionsRef = useRef<RegionsCollection | null>(null);
  const adminUnitsRef = useRef<AdminUnitsCollection | null>(null);
  const municipalitiesRef = useRef<MunicipalitiesCollection | null>(null);
  const cityZonesRef = useRef<CityZonesCollection | null>(null);
  const highwayZonesRef = useRef<HighwayZones | null>(null);
  const riverZonesRef = useRef<RiverZones | null>(null);
  const [selectedMcdZone, setSelectedMcdZone] = useState<{ zoneId: string; name: string } | null>(null);
  const toolRef = useRef(tool);
  useEffect(() => {
    toolRef.current = tool;
  }, [tool]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const hoverSrc = map.getSource('hover-zone-highlight') as maplibregl.GeoJSONSource | undefined;
    if (!hoverSrc) return;

    if (tool === 'MCDONALDS' && selectedMcdZone && mcdData) {
      const z = mcdData.zones.features.find(
        (f) => String(f.properties?.zone_id ?? '') === selectedMcdZone.zoneId
      );
      if (z) {
        hoverSrc.setData({
          type: 'FeatureCollection',
          features: [{ ...z, properties: { ...z.properties, _hoverColor: '#f59e0b' } }],
        });
        return;
      }
    }

    if (tool === 'MCDONALDS' && !selectedMcdZone) {
      hoverSrc.setData({ type: 'FeatureCollection', features: [] });
    }
  }, [tool, selectedMcdZone, mcdData]);
  const [timerResetKey, setTimerResetKey] = useState(0);
  const [showCenters, setShowCenters] = useState<boolean>(true);

  const [history, setHistory] = useState<FilterStep[]>(() => {
    const saved = localStorage.getItem('seeker_filter_history_v3');
    return saved ? JSON.parse(saved) : [];
  });

  const [askedIds, setAskedIds] = useState<string[]>(() => {
    const saved = localStorage.getItem('seeker_asked_questions');
    return saved ? JSON.parse(saved) : [];
  });

  const [churches, setChurches] = useState<HideoutCentersCollection | null>(null);
  const [fireStations, setFireStations] = useState<HideoutCentersCollection | null>(null);
  const [centerMarks, setCenterMarks] = useState<Record<string, CenterMarkStatus>>(() => {
    try {
      const saved = localStorage.getItem('seeker_center_marks');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [selectedCenter, setSelectedCenter] = useState<SelectedCenterInfo | null>(null);
  const prevViewRef = useRef<{ center: [number, number]; zoom: number } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('seeker_center_marks', JSON.stringify(centerMarks));
    } catch {}
  }, [centerMarks]);
  const [selectedPoint, setSelectedPoint] = useState<[number, number] | null>(null);
  const [radiusKm, setRadiusKm] = useState<number>(10);

  const [municipalities, setMunicipalities] = useState<MunicipalitiesCollection | null>(null);
  const [selectedMuni, setSelectedMuni] = useState<MunicipalityFeature | null>(null);

  const [regions, setRegions] = useState<RegionsCollection | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<RegionFeature | null>(null);
  const [adminUnits, setAdminUnits] = useState<AdminUnitsCollection | null>(null);
  const [selectedAdminUnit, setSelectedAdminUnit] = useState<AdminUnitFeature | null>(null);

  const [highwayZones, setHighwayZones] = useState<HighwayZones | null>(null);
  const [cityZones, setCityZones] = useState<CityZonesCollection | null>(null);
  const [selectedCityZone, setSelectedCityZone] = useState<CityZoneFeature | null>(null);
  const [riverZones, setRiverZones] = useState<RiverZones | null>(null);
  const [selectedRiverName, setSelectedRiverName] = useState<string | null>(null);
  const [thermMinKm, setThermMinKm] = useState<number>(5);
  const [thermPointA, setThermPointA] = useState<[number, number] | null>(null);
  const [thermPointB, setThermPointB] = useState<[number, number] | null>(null);
  const [thermToast, setThermToast] = useState<string | null>(null);
  const [selectedHighwayRef, setSelectedHighwayRef] = useState<string | null>(null);

  const [elevGrid, setElevGrid] = useState<ElevationGridData | null>(null);
  const [elevationMeters, setElevationMeters] = useState<number>(300);
  const [loadingElev, setLoadingElev] = useState<boolean>(false);

  const currentStep = history[history.length - 1] ?? null;
  const currentArea = currentStep?.area ?? null;
  const minElev = currentStep?.minElev ?? null;
  const maxElev = currentStep?.maxElev ?? null;
  const centerFilter: CenterFilter = currentStep?.centerFilter ?? 'ALL';

  const areaSqKm = getAreaSqKm(currentArea);
  const areaPercent = Math.min(100, Math.round((areaSqKm / SLOVENIA_AREA_KM2) * 100));

  useEffect(() => {
    if (history.length === 0) {
      loadSloveniaBounds()
        .then((sloArea) =>
          setHistory([{ area: sloArea ?? createInitialBounds(), minElev: null, maxElev: null, centerFilter: 'ALL' }])
        )
        .catch(() =>
          setHistory([{ area: createInitialBounds(), minElev: null, maxElev: null, centerFilter: 'ALL' }])
        );
    }
  }, []);

  useEffect(() => {
    fetch('./data/churches.geojson?v=6')
      .then((r) => r.json())
      .then((data: HideoutCentersCollection) => {
        const normalized: HideoutCentersCollection = {
          type: 'FeatureCollection',
          features: (data.features ?? []).map((f) => ({
            ...f,
            properties: {
              ...f.properties,
              kind: 'church',
            },
          })),
        };
        setChurches(normalized);
      })
      .catch((err) => console.error('Cerkve niso naložene:', err));

    fetch('./data/fire_stations.geojson?v=4')
      .then((r) => r.json())
      .then((data: HideoutCentersCollection) => {
        const normalized: HideoutCentersCollection = {
          type: 'FeatureCollection',
          features: (data.features ?? []).map((f) => ({
            ...f,
            properties: {
              ...f.properties,
              kind: 'pgd',
            },
          })),
        };
        setFireStations(normalized);
      })
      .catch((err) => console.error('PGD-ji niso naloženi:', err));

    loadMunicipalities()
      .then((data) => setMunicipalities(data))
      .catch((err) => console.error('Občine niso naložene:', err));

    loadAdminUnits().then(setAdminUnits).catch((err) => console.error('Napaka pri nalaganju UE:', err));
    loadCityZones().then(setCityZones).catch((err) => console.error('Napaka pri nalaganju mestnih občin:', err));
    loadRiverZones().then(setRiverZones).catch((err) => console.error('Napaka pri nalaganju rek:', err));
    loadRegions()
      .then((data) => setRegions(data))
      .catch((err) => console.error('Regije niso naložene:', err));

    loadHighwayZones()
      .then((data) => setHighwayZones(data))
      .catch((err) => console.error('Avtoceste niso naložene:', err));

    loadElevationGrid()
      .then((data) => setElevGrid(data))
      .catch((err) => console.error('Višinska mreža ni naložena:', err));
  }, []);

  useEffect(() => {
    if (history.length > 0) {
      localStorage.setItem('seeker_filter_history_v3', JSON.stringify(history));
    }
  }, [history]);

  useEffect(() => {
    localStorage.setItem('seeker_asked_questions', JSON.stringify(askedIds));
  }, [askedIds]);

  useEffect(() => {
    if (selectedPoint && municipalities) {
      setSelectedMuni(findMunicipalityAtPoint(municipalities, selectedPoint));
    } else {
      setSelectedMuni(null);
    }

    if (selectedPoint && regions) {
      setSelectedRegion(findRegionAtPoint(regions, selectedPoint));
    }
    if (selectedPoint && adminUnits) {
      setSelectedAdminUnit(findAdminUnitAtPoint(adminUnits, selectedPoint));
    } else {
      setSelectedRegion(null);
    }

    if (selectedPoint && highwayZones) {
      setSelectedHighwayRef(findNearestHighwayRef(highwayZones, selectedPoint));
    }
    if (selectedPoint && cityZones) {
      setSelectedCityZone(findCityZoneAtPoint(cityZones, selectedPoint));
    }
    if (selectedPoint && riverZones) {
      setSelectedRiverName(findNearestRiverName(riverZones, selectedPoint));
    } else {
      setSelectedHighwayRef(null);
    }

    if (selectedPoint) {
      if (elevGrid) {
        setElevationMeters(estimateElevationFromGrid(elevGrid, selectedPoint));
      }
      setLoadingElev(true);
      fetchElevationAtPoint(selectedPoint, elevGrid)
        .then((m) => setElevationMeters(m))
        .catch(() => {})
        .finally(() => setLoadingElev(false));
    }
  }, [selectedPoint, municipalities, regions, adminUnits, cityZones, highwayZones, riverZones, elevGrid]);

  useEffect(() => {
    selectedPointRef.current = selectedPoint;
    regionsRef.current = regions;
    adminUnitsRef.current = adminUnits;
    municipalitiesRef.current = municipalities;
    cityZonesRef.current = cityZones;
    highwayZonesRef.current = highwayZones;
    riverZonesRef.current = riverZones;
    const map = mapRef.current;
    if (selectedPoint && map && toolRef.current !== 'MCDONALDS') {
      const hoverSrc = map.getSource('hover-zone-highlight') as maplibregl.GeoJSONSource | undefined;
      if (hoverSrc) hoverSrc.setData({ type: 'FeatureCollection', features: [] });
    }
  }, [selectedPoint, regions, adminUnits, municipalities, cityZones, highwayZones, riverZones]);

  useEffect(() => {
    if (tool === null) {
      setSelectedPoint(null);
      setSelectedMcdZone(null);
      setSelectedMuni(null);
      setSelectedRegion(null);
      setSelectedAdminUnit(null);
      setSelectedCityZone(null);
      setSelectedHighwayRef(null);
      setSelectedRiverName(null);
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      const map = mapRef.current;
      const hoverSrc = map?.getSource('hover-zone-highlight') as maplibregl.GeoJSONSource | undefined;
      if (hoverSrc) hoverSrc.setData({ type: 'FeatureCollection', features: [] });
    }
  }, [tool]);

  // Združi cerkve in PGD-je ter označi, katera središča ustrezajo vsem filtrom
  const { enrichedCenters, validChurchCount, validPgdCount } = (() => {
    const allFeatures = [
      ...(churches?.features ?? []),
      ...(fireStations?.features ?? []),
    ];

    if (allFeatures.length === 0) {
      return { enrichedCenters: null, validChurchCount: 0, validPgdCount: 0 };
    }

    let churchCount = 0;
    let pgdCount = 0;

    const updatedFeatures = allFeatures.map((f) => {
      const kind = f.properties?.kind ?? 'church';
      const elev = f.properties?.elev ?? 0;

      const passesKind =
        centerFilter === 'ALL' ||
        (centerFilter === 'CHURCH' && kind === 'church') ||
        (centerFilter === 'PGD' && kind === 'pgd');
      const passesMin = minElev === null || elev >= minElev;
      const passesMax = maxElev === null || elev <= maxElev;
      const passesArea = !currentArea || turf.booleanPointInPolygon(f, currentArea);

      const isValid = passesKind && passesMin && passesMax && passesArea;
      if (isValid) {
        if (kind === 'pgd') pgdCount++;
        else churchCount++;
      }

      const [lng, lat] = f.geometry.coordinates;
      const markKey = f.properties?.id
        ? `${kind}:${f.properties.id}`
        : `${kind}:${lng.toFixed(5)}:${lat.toFixed(5)}`;
      const mark = centerMarks[markKey] ?? '';

      return {
        ...f,
        properties: {
          ...f.properties,
          kind,
          valid: isValid,
          markKey,
          mark,
        },
      };
    });

    return {
      enrichedCenters: {
        type: 'FeatureCollection' as const,
        features: updatedFeatures,
      },
      validChurchCount: churchCount,
      validPgdCount: pgdCount,
    };
  })();

  useEffect(() => {
    if (!mapContainer.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: [14.9955, 46.1512],
      zoom: 7.4,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(
      new maplibregl.GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: true,
      }),
      'top-right'
    );

    const topRightCtrl = map.getContainer().querySelector('.maplibregl-ctrl-top-right') as HTMLElement | null;
    if (topRightCtrl) {
      topRightCtrl.style.top = '125px';
      topRightCtrl.style.right = '6px';
    }

    map.on('load', () => {
      map.addSource('playable-area', {
        type: 'geojson',
        data: currentArea ?? { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'playable-area-fill',
        type: 'fill',
        source: 'playable-area',
        paint: {
          'fill-color': '#10b981',
          'fill-opacity': 0.24,
        },
      });

      map.addLayer({
        id: 'playable-area-outline',
        type: 'line',
        source: 'playable-area',
        paint: {
          'line-color': '#059669',
          'line-width': 2.5,
        },
      });

      // Predogled radarja
      map.addSource('radar-preview-circle', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'radar-preview-circle-line',
        type: 'line',
        source: 'radar-preview-circle',
        paint: {
          'line-color': '#3b82f6',
          'line-width': 2,
          'line-dasharray': [4, 3],
          'line-opacity': 0.85,
        },
      });

      map.addSource('radar-preview-intersect', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'radar-preview-intersect-fill',
        type: 'fill',
        source: 'radar-preview-intersect',
        paint: {
          'fill-color': '#3b82f6',
          'fill-opacity': 0.35,
        },
      });

      map.addLayer({
        id: 'radar-preview-intersect-outline',
        type: 'line',
        source: 'radar-preview-intersect',
        paint: {
          'line-color': '#2563eb',
          'line-width': 2.5,
        },
      });

      // Regije
      map.addSource('regions-grid', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'regions-outline',
        type: 'line',
        source: 'regions-grid',
        layout: { visibility: 'none' },
        paint: {
          'line-color': '#a855f7',
          'line-width': 2,
          'line-dasharray': [3, 2],
        },
      });

      map.addSource('admin-units-grid', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'admin-units-outline',
        type: 'line',
        source: 'admin-units-grid',
        layout: { visibility: 'none' },
        paint: {
          'line-color': '#fb923c',
          'line-width': 1.4,
          'line-opacity': 0.75,
        },
      });
      map.addSource('selected-admin-unit', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'selected-admin-unit-fill',
        type: 'fill',
        source: 'selected-admin-unit',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': '#f97316',
          'fill-opacity': 0.25,
        },
      });
      map.addLayer({
        id: 'selected-admin-unit-outline',
        type: 'line',
        source: 'selected-admin-unit',
        layout: { visibility: 'none' },
        paint: {
          'line-color': '#f97316',
          'line-width': 2.8,
        },
      });
      map.addSource('selected-region', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'selected-region-fill',
        type: 'fill',
        source: 'selected-region',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': '#a855f7',
          'fill-opacity': 0.3,
        },
      });

      map.addLayer({
        id: 'selected-region-outline',
        type: 'line',
        source: 'selected-region',
        layout: { visibility: 'none' },
        paint: {
          'line-color': '#9333ea',
          'line-width': 3,
        },
      });

      // Občine
      map.addSource('municipalities-grid', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'municipalities-outline',
        type: 'line',
        source: 'municipalities-grid',
        layout: { visibility: 'none' },
        paint: {
          'line-color': '#64748b',
          'line-width': 1,
          'line-opacity': 0.65,
        },
      });

      map.addSource('selected-municipality', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'selected-municipality-fill',
        type: 'fill',
        source: 'selected-municipality',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': '#f59e0b',
          'fill-opacity': 0.35,
        },
      });

      map.addLayer({
        id: 'selected-municipality-outline',
        type: 'line',
        source: 'selected-municipality',
        layout: { visibility: 'none' },
        paint: {
          'line-color': '#d97706',
          'line-width': 2.5,
        },
      });

      // Avtoceste in hitre ceste
      map.addSource('city-zones-grid', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'city-zones-outline',
        type: 'line',
        source: 'city-zones-grid',
        layout: { visibility: 'none' },
        paint: {
          'line-color': '#f472b6',
          'line-width': 1.4,
          'line-opacity': 0.75,
        },
      });
      map.addSource('selected-city-zone', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'selected-city-zone-fill',
        type: 'fill',
        source: 'selected-city-zone',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': '#ec4899',
          'fill-opacity': 0.25,
        },
      });
      map.addLayer({
        id: 'selected-city-zone-outline',
        type: 'line',
        source: 'selected-city-zone',
        layout: { visibility: 'none' },
        paint: {
          'line-color': '#ec4899',
          'line-width': 2.8,
        },
      });
      map.addSource('selected-river-zone', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'selected-river-zone-fill',
        type: 'fill',
        source: 'selected-river-zone',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': '#06b6d4',
          'fill-opacity': 0.25,
        },
      });
      map.addLayer({
        id: 'selected-river-zone-outline',
        type: 'line',
        source: 'selected-river-zone',
        layout: { visibility: 'none' },
        paint: {
          'line-color': '#06b6d4',
          'line-width': 2.5,
        },
      });
      map.addSource('rivers-lines', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'rivers-lines-layer',
        type: 'line',
        source: 'rivers-lines',
        layout: { visibility: 'none' },
        paint: {
          'line-color': '#22d3ee',
          'line-width': 2.2,
          'line-opacity': 0.85,
        },
      });
      map.addSource('therm-radius', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'therm-radius-fill',
        type: 'fill',
        source: 'therm-radius',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': '#581c87',
          'fill-opacity': 0.18,
        },
      });
      map.addLayer({
        id: 'therm-radius-outline',
        type: 'line',
        source: 'therm-radius',
        layout: { visibility: 'none' },
        paint: {
          'line-color': '#581c87',
          'line-width': 3.0,
          'line-dasharray': [4, 3],
          'line-opacity': 0.95,
        },
      });
      map.addSource('therm-lines', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'therm-ab-line',
        type: 'line',
        source: 'therm-lines',
        filter: ['==', ['get', 'kind'], 'ab'],
        layout: { visibility: 'none', 'line-cap': 'round' },
        paint: {
          'line-color': '#581c87',
          'line-width': 3.2,
          'line-dasharray': [2, 2],
          'line-opacity': 0.95,
        },
      });
      map.addLayer({
        id: 'therm-bisector-line',
        type: 'line',
        source: 'therm-lines',
        filter: ['==', ['get', 'kind'], 'bisector'],
        layout: { visibility: 'none', 'line-cap': 'round' },
        paint: {
          'line-color': '#991b1b',
          'line-width': 3.2,
          'line-opacity': 0.95,
        },
      });
      map.addSource('therm-points', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'therm-points-circle',
        type: 'circle',
        source: 'therm-points',
        layout: { visibility: 'none' },
        paint: {
          'circle-radius': 9,
          'circle-color': ['match', ['get', 'label'], 'A', '#581c87', '#991b1b'],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2.5,
        },
      });
      map.addLayer({
        id: 'therm-points-label',
        type: 'symbol',
        source: 'therm-points',
        layout: {
          visibility: 'none',
          'text-field': ['get', 'label'],
          'text-size': 11,
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#ffffff',
        },
      });
      map.addSource('selected-highway-zone', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'selected-highway-zone-fill',
        type: 'fill',
        source: 'selected-highway-zone',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': '#0ea5e9',
          'fill-opacity': 0.3,
        },
      });

      map.addLayer({
        id: 'selected-highway-zone-outline',
        type: 'line',
        source: 'selected-highway-zone',
        layout: { visibility: 'none' },
        paint: {
          'line-color': '#0284c7',
          'line-width': 2,
          'line-dasharray': [4, 2],
        },
      });

      map.addSource('highways-lines', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addSource('mcdonalds-zones', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'mcdonalds-zones-fill',
        type: 'fill',
        source: 'mcdonalds-zones',
        layout: { visibility: 'none' },
        paint: { 'fill-color': '#f59e0b', 'fill-opacity': 0.12 },
      });
      map.addLayer({
        id: 'mcdonalds-zones-line',
        type: 'line',
        source: 'mcdonalds-zones',
        layout: { visibility: 'none' },
        paint: { 'line-color': '#f59e0b', 'line-width': 1.5, 'line-dasharray': [2, 2] },
      });

      map.addSource('mcdonalds-points', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'mcdonalds-points-circle',
        type: 'circle',
        source: 'mcdonalds-points',
        layout: { visibility: 'none' },
        paint: {
          'circle-radius': 5.5,
          'circle-color': '#f59e0b',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });

      map.addSource('hover-zone-highlight', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'hover-zone-fill',
        type: 'fill',
        source: 'hover-zone-highlight',
        paint: {
          'fill-color': ['coalesce', ['get', '_hoverColor'], '#f59e0b'],
          'fill-opacity': 0.24,
        },
      });
      map.addLayer({
        id: 'hover-zone-outline',
        type: 'line',
        source: 'hover-zone-highlight',
        paint: {
          'line-color': ['coalesce', ['get', '_hoverColor'], '#f59e0b'],
          'line-width': 2.5,
          'line-opacity': 0.9,
        },
      });

      loadMcDonaldsData().then((data) => {
        setMcdData(data);
        (map.getSource('mcdonalds-zones') as maplibregl.GeoJSONSource | undefined)?.setData(data.zones);
        (map.getSource('mcdonalds-points') as maplibregl.GeoJSONSource | undefined)?.setData(data.points);
      }).catch((err) => console.error('Napaka pri nalaganju McDonalds podatkov:', err));

      map.addLayer({
        id: 'highways-lines-layer',
        type: 'line',
        source: 'highways-lines',
        layout: { visibility: 'none' },
        paint: {
          'line-color': '#38bdf8',
          'line-width': 3,
          'line-opacity': 0.9,
        },
      });

      // Sloj za središča hiding con: cerkve (rožnato-rdeče) in PGD-ji (modro-oranžni)
      map.addSource('hideout-centers', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'hideout-centers-circle',
        type: 'circle',
        source: 'hideout-centers',
        filter: ['==', ['coalesce', ['get', 'valid'], true], true],
        paint: {
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            7, ['case', ['==', ['get', 'mark'], 'found'], 5, ['==', ['get', 'mark'], 'candidate'], 4, ['==', ['get', 'mark'], 'rejected'], 2, 2.5],
            11, ['case', ['==', ['get', 'mark'], 'found'], 8, ['==', ['get', 'mark'], 'candidate'], 6.8, ['==', ['get', 'mark'], 'rejected'], 4, 5.2],
            14, ['case', ['==', ['get', 'mark'], 'found'], 10.5, ['==', ['get', 'mark'], 'candidate'], 9.2, ['==', ['get', 'mark'], 'rejected'], 5.5, 7.8],
          ],
          'circle-color': [
            'case',
            ['==', ['get', 'mark'], 'found'], '#16a34a',
            ['==', ['get', 'mark'], 'candidate'], '#eab308',
            ['==', ['get', 'mark'], 'rejected'], '#94a3b8',
            ['match', ['get', 'kind'], 'pgd', '#0284c7', '#f43f5e'],
          ],
          'circle-stroke-width': [
            'case',
            ['==', ['get', 'mark'], 'found'], 2.2,
            ['==', ['get', 'mark'], 'candidate'], 2,
            1.3,
          ],
          'circle-stroke-color': [
            'case',
            ['==', ['get', 'mark'], 'found'], '#dcfce7',
            ['==', ['get', 'mark'], 'candidate'], '#fef9c3',
            ['match', ['get', 'kind'], 'pgd', '#fef08a', '#ffffff'],
          ],
          'circle-opacity': [
            'case',
            ['==', ['get', 'mark'], 'rejected'], 0.4,
            0.94,
          ],
        },
      });

      map.addLayer({
        id: 'hideout-centers-label',
        type: 'symbol',
        source: 'hideout-centers',
        minzoom: 12,
        filter: ['==', ['coalesce', ['get', 'valid'], true], true],
        layout: {
          'text-field': [
            'concat',
            ['match', ['get', 'kind'], 'pgd', '🚒 ', '⛪ '],
            ['get', 'name'],
            ' (',
            ['to-string', ['get', 'elev']],
            ' m)',
          ],
          'text-size': 11,
          'text-offset': [0, 1.15],
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: {
          'text-color': [
            'match',
            ['get', 'kind'],
            'pgd',
            '#0c4a6e',
            '#881337',
          ],
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.5,
        },
      });

      const handleCenterClick = (e: maplibregl.MapLayerMouseEvent) => {
        const feat = e.features?.[0];
        if (!feat || feat.geometry.type !== 'Point') return;
        const props = feat.properties ?? {};
        const kind = (props.kind === 'pgd' ? 'pgd' : 'church') as CenterKind;
        const coords = feat.geometry.coordinates as [number, number];
        const markKey = props.markKey
          ? String(props.markKey)
          : `${kind}:${coords[0].toFixed(5)}:${coords[1].toFixed(5)}`;
        if (!prevViewRef.current) {
          const c = map.getCenter();
          prevViewRef.current = { center: [c.lng, c.lat], zoom: map.getZoom() };
        }
        map.flyTo({ center: coords, zoom: 12.2, duration: 600 });

        setSelectedCenter({
          key: markKey,
          name: props.name ? String(props.name) : kind === 'pgd' ? 'PGD' : 'Cerkev',
          kind,
          elev: typeof props.elev === 'number' ? props.elev : Number(props.elev) || undefined,
          coords,
        });
      };

      map.on('click', 'hideout-centers-circle', (e) => {
        if (toolRef.current !== null) return;
        handleCenterClick(e);
      });
      const hoverPopup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 12,
      });

      map.on('mouseenter', 'hideout-centers-circle', (e) => {
        if (toolRef.current !== null) return;
        map.getCanvas().style.cursor = 'pointer';
        const feat = e.features?.[0];
        if (!feat || feat.geometry.type !== 'Point') return;
        const props = feat.properties ?? {};
        const kind = props.kind === 'pgd' ? 'pgd' : 'church';
        const icon = kind === 'pgd' ? '🚒' : '⛪';
        const name = props.name ? String(props.name) : kind === 'pgd' ? 'PGD' : 'Cerkev';
        const elev = props.elev ? ` (${props.elev} m)` : '';
        hoverPopup
          .setLngLat(feat.geometry.coordinates as [number, number])
          .setHTML(`<div style="font-size:12px;font-weight:700;color:#0f172a;padding:1px 3px;">${icon} ${name}${elev}</div>`)
          .addTo(map);
      });
      map.on('mouseleave', 'hideout-centers-circle', () => {
        map.getCanvas().style.cursor = '';
        hoverPopup.remove();
      });

      map.on('mouseenter', 'mcdonalds-points-circle', (e) => {
        map.getCanvas().style.cursor = 'pointer';
        const feat = e.features?.[0];
        if (!feat || feat.geometry.type !== 'Point') return;
        const props = feat.properties ?? {};
        const name = props.name ? String(props.name) : "McDonald's";
        const city = props.city ? ` (${props.city})` : '';
        hoverPopup
          .setLngLat(feat.geometry.coordinates as [number, number])
          .setHTML(`<div style="font-size:12px;font-weight:700;color:#0f172a;padding:1px 3px;">🍔 ${name}${city}</div>`)
          .addTo(map);
      });
      map.on('mouseleave', 'mcdonalds-points-circle', () => {
        map.getCanvas().style.cursor = '';
        hoverPopup.remove();
      });

      const hoverColors: Record<string, string> = {
        REGION: '#a855f7',
        ADMIN_UNIT: '#f97316',
        MUNICIPALITY: '#f59e0b',
        CITY_ZONE: '#ec4899',
        HIGHWAY: '#0ea5e9',
        MCDONALDS: '#f59e0b',
        RIVER: '#06b6d4',
      };

      const clearHoverHighlight = () => {
        const src = map.getSource('hover-zone-highlight') as maplibregl.GeoJSONSource | undefined;
        if (src) src.setData({ type: 'FeatureCollection', features: [] });
      };

      let lastHoverKey = '';
      map.on('mousemove', (e) => {
        const activeTool = toolRef.current;
        if (!activeTool || !hoverColors[activeTool]) {
          if (lastHoverKey !== '') {
            lastHoverKey = '';
            clearHoverHighlight();
            map.getCanvas().style.cursor = '';
          }
          return;
        }

        map.getCanvas().style.cursor = 'pointer';

        // Ko je pin že postavljen, izklopi lebdeči predogled
        if (selectedPointRef.current !== null) {
          if (lastHoverKey !== '') {
            lastHoverKey = '';
            clearHoverHighlight();
          }
          return;
        }

        const color = hoverColors[activeTool];
        const src = map.getSource('hover-zone-highlight') as maplibregl.GeoJSONSource | undefined;
        if (!src) return;

        const coords: [number, number] = [e.lngLat.lng, e.lngLat.lat];
        let feat: any = null;
        let key = '';

        if (activeTool === 'MCDONALDS' && mcdDataRef.current) {
          const hit = findMcDonaldsZone(coords, mcdDataRef.current);
          if (hit) { feat = hit.feature; key = `MCD:${hit.zoneId}`; }
        } else if (activeTool === 'REGION' && regionsRef.current) {
          const hit = findRegionAtPoint(regionsRef.current, coords);
          if (hit) { feat = hit; key = `REG:${String(hit.properties?.name ?? hit.properties?.SR_IME ?? '')}`; }
        } else if (activeTool === 'ADMIN_UNIT' && adminUnitsRef.current) {
          const hit = findAdminUnitAtPoint(adminUnitsRef.current, coords);
          if (hit) { feat = hit; key = `AU:${String(hit.properties?.name ?? hit.properties?.UE_IME ?? '')}`; }
        } else if (activeTool === 'MUNICIPALITY' && municipalitiesRef.current) {
          const hit = findMunicipalityAtPoint(municipalitiesRef.current, coords);
          if (hit) { feat = hit; key = `MUNI:${String(hit.properties?.name ?? hit.properties?.OB_IME ?? '')}`; }
        } else if (activeTool === 'CITY_ZONE' && cityZonesRef.current) {
          const hit = findCityZoneAtPoint(cityZonesRef.current, coords);
          if (hit) { feat = hit; key = `CZ:${String(hit.properties?.name ?? hit.properties?.id ?? '')}`; }
        } else if (activeTool === 'HIGHWAY' && highwayZonesRef.current) {
          const ref = findNearestHighwayRef(highwayZonesRef.current, coords);
          if (ref && highwayZonesRef.current.byRef[ref]) {
            feat = highwayZonesRef.current.byRef[ref];
            key = `HW:${ref}`;
          }
        } else if (activeTool === 'RIVER' && riverZonesRef.current) {
          const name = findNearestRiverName(riverZonesRef.current, coords);
          if (name && (riverZonesRef.current as any).byName?.[name]) {
            feat = (riverZonesRef.current as any).byName[name];
            key = `RIV:${name}`;
          }
        }

        if (key === lastHoverKey) return;
        lastHoverKey = key;

        if (!feat) {
          clearHoverHighlight();
          return;
        }

        src.setData({
          type: 'FeatureCollection',
          features: [{
            type: 'Feature',
            geometry: feat.geometry,
            properties: { ...(feat.properties || {}), _hoverColor: color },
          }],
        });
      });

      map.on('mouseout', () => {
        lastHoverKey = '';
        clearHoverHighlight();
        map.getCanvas().style.cursor = '';
      });
    });

    map.on('click', (e) => {
      if (toolRef.current === null) return;
      const coords: [number, number] = [e.lngLat.lng, e.lngLat.lat];
      setSelectedPoint(coords);
      if (toolRef.current === 'MCDONALDS' && mcdDataRef.current) {
        const hit = findMcDonaldsZone(coords, mcdDataRef.current);
        setSelectedMcdZone(hit ? { zoneId: hit.zoneId, name: hit.name } : null);
      }

      if (!markerRef.current) {
        markerRef.current = new maplibregl.Marker({ color: '#ef4444' })
          .setLngLat(coords)
          .addTo(map);
      } else {
        markerRef.current.setLngLat(coords);
      }
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const updateSource = () => {
      const source = map.getSource('playable-area') as maplibregl.GeoJSONSource | undefined;
      source?.setData(currentArea ?? { type: 'FeatureCollection', features: [] });
    };

    if (map.getSource('playable-area')) updateSource();
    else map.once('load', updateSource);
  }, [currentArea]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !enrichedCenters) return;

    const updateCenters = () => {
      const source = map.getSource('hideout-centers') as maplibregl.GeoJSONSource | undefined;
      source?.setData(enrichedCenters);
    };

    if (map.getSource('hideout-centers')) updateCenters();
    else map.once('load', updateCenters);
  }, [enrichedCenters]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const vis = showCenters ? 'visible' : 'none';
    if (map.getLayer('hideout-centers-circle')) {
      map.setLayoutProperty('hideout-centers-circle', 'visibility', vis);
      map.setLayoutProperty('hideout-centers-label', 'visibility', vis);
    }
  }, [showCenters]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const updateGrids = () => {
      if (municipalities) {
        const muniSrc = map.getSource('municipalities-grid') as maplibregl.GeoJSONSource | undefined;
        muniSrc?.setData(municipalities);
      }
      if (regions) {
        const regSrc = map.getSource('regions-grid') as maplibregl.GeoJSONSource | undefined;
        regSrc?.setData(regions);
      }
      if (adminUnits) {
        const auSrc = map.getSource('admin-units-grid') as maplibregl.GeoJSONSource | undefined;
        auSrc?.setData(adminUnits);
      }
      if (highwayZones) {
        const hwSrc = map.getSource('highways-lines') as maplibregl.GeoJSONSource | undefined;
        hwSrc?.setData(highwayZones.lines);
      }
      if (cityZones) {
        const czSrc = map.getSource('city-zones-grid') as maplibregl.GeoJSONSource | undefined;
        czSrc?.setData(cityZones);
      }
      if (riverZones) {
        const rvSrc = map.getSource('rivers-lines') as maplibregl.GeoJSONSource | undefined;
        rvSrc?.setData(riverZones.lines);
      }
    };

    if (map.getSource('municipalities-grid')) updateGrids();
    else map.once('load', updateGrids);
  }, [municipalities, regions, adminUnits, cityZones, highwayZones, riverZones]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource('selected-municipality') as maplibregl.GeoJSONSource | undefined;
    source?.setData(selectedMuni ?? { type: 'FeatureCollection', features: [] });
  }, [selectedMuni]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource('selected-region') as maplibregl.GeoJSONSource | undefined;
    source?.setData(selectedRegion ?? { type: 'FeatureCollection', features: [] });
  }, [selectedRegion]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource('selected-admin-unit') as maplibregl.GeoJSONSource | undefined;
    source?.setData(selectedAdminUnit ?? { type: 'FeatureCollection', features: [] });
  }, [selectedAdminUnit]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource('selected-city-zone') as maplibregl.GeoJSONSource | undefined;
    source?.setData(selectedCityZone ?? { type: 'FeatureCollection', features: [] });
  }, [selectedCityZone]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource('selected-river-zone') as maplibregl.GeoJSONSource | undefined;
    const zone = selectedRiverName && riverZones ? riverZones.byName[selectedRiverName] : null;
    source?.setData(zone ?? { type: 'FeatureCollection', features: [] });
  }, [selectedRiverName, riverZones]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const updateThermLayers = () => {
      const radSrc = map.getSource('therm-radius') as maplibregl.GeoJSONSource | undefined;
      if (radSrc) {
        if (thermPointA) {
          radSrc.setData(turf.circle(thermPointA, thermMinKm, { units: 'kilometers', steps: 64 }));
        } else {
          radSrc.setData({ type: 'FeatureCollection', features: [] });
        }
      }

      const ptSrc = map.getSource('therm-points') as maplibregl.GeoJSONSource | undefined;
      if (ptSrc) {
        const ptFeatures: GeoJSON.Feature[] = [];
        if (thermPointA) {
          ptFeatures.push({
            type: 'Feature',
            properties: { label: 'A' },
            geometry: { type: 'Point', coordinates: thermPointA },
          });
        }
        if (thermPointB) {
          ptFeatures.push({
            type: 'Feature',
            properties: { label: 'B' },
            geometry: { type: 'Point', coordinates: thermPointB },
          });
        }
        ptSrc.setData({ type: 'FeatureCollection', features: ptFeatures });
      }

      const lineSrc = map.getSource('therm-lines') as maplibregl.GeoJSONSource | undefined;
      if (lineSrc) {
        const features: GeoJSON.Feature[] = [];
        if (
          thermPointA &&
          thermPointB &&
          getThermometerDistanceKm(thermPointA, thermPointB) >= thermMinKm
        ) {
          features.push({
            type: 'Feature',
            properties: { kind: 'ab' },
            geometry: { type: 'LineString', coordinates: [thermPointA, thermPointB] },
          });
          const bisector = buildBisectorLine(thermPointA, thermPointB);
          if (bisector) {
            features.push({ ...bisector, properties: { kind: 'bisector' } });
          }
        }
        lineSrc.setData({ type: 'FeatureCollection', features });
      }
    };

    const bringToFront = () => {
      ['therm-radius-fill', 'therm-radius-outline', 'therm-ab-line', 'therm-bisector-line'].forEach((id) => {
        if (map.getLayer(id)) {
          try { map.moveLayer(id); } catch {}
        }
      });
    };

    const runUpdate = () => {
      updateThermLayers();
      bringToFront();
    };
    if (map.getSource('therm-radius') && map.getSource('therm-lines')) {
      runUpdate();
    } else {
      map.once('idle', runUpdate);
    }

    const makeBadge = (letter: string, bg: string) => {
      const el = document.createElement('div');
      el.textContent = letter;
      el.style.width = '26px';
      el.style.height = '26px';
      el.style.borderRadius = '9999px';
      el.style.background = bg;
      el.style.color = '#ffffff';
      el.style.border = '2.5px solid #ffffff';
      el.style.display = 'flex';
      el.style.alignItems = 'center';
      el.style.justifyContent = 'center';
      el.style.fontWeight = '800';
      el.style.fontSize = '12px';
      el.style.boxShadow = '0 2px 8px rgba(0,0,0,0.45)';
      return el;
    };

    if (tool === 'THERMOMETER' && thermPointA) {
      if (!thermMarkerARef.current) {
        thermMarkerARef.current = new maplibregl.Marker({ element: makeBadge('A', '#581c87') })
          .setLngLat(thermPointA)
          .addTo(map);
      } else {
        thermMarkerARef.current.setLngLat(thermPointA).addTo(map);
      }
    } else {
      thermMarkerARef.current?.remove();
    }

    if (tool === 'THERMOMETER' && thermPointB) {
      if (!thermMarkerBRef.current) {
        thermMarkerBRef.current = new maplibregl.Marker({ element: makeBadge('B', '#991b1b') })
          .setLngLat(thermPointB)
          .addTo(map);
      } else {
        thermMarkerBRef.current.setLngLat(thermPointB).addTo(map);
      }
    } else {
      thermMarkerBRef.current?.remove();
    }
  }, [thermPointA, thermPointB, thermMinKm, tool]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const updateHwZone = () => {
      const source = map.getSource('selected-highway-zone') as maplibregl.GeoJSONSource | undefined;
      if (!source) return;
      const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
      const zone = selectedHighwayRef && highwayZones ? highwayZones.byRef[selectedHighwayRef] : null;

      if (!zone) {
        source.setData(empty);
        return;
      }

      if (currentArea) {
        try {
          const clipped = turf.intersect(turf.featureCollection([currentArea, zone]));
          source.setData(clipped ?? empty);
          return;
        } catch {
          // fallback
        }
      }

      source.setData(zone);
    };

    if (map.getSource('selected-highway-zone')) updateHwZone();
    else map.once('load', updateHwZone);
  }, [selectedHighwayRef, highwayZones, currentArea]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const updatePreview = () => {
      const circleSrc = map.getSource('radar-preview-circle') as maplibregl.GeoJSONSource | undefined;
      const intersectSrc = map.getSource('radar-preview-intersect') as maplibregl.GeoJSONSource | undefined;
      if (!circleSrc || !intersectSrc) return;

      const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

      if (tool !== 'RADAR' || !selectedPoint || radiusKm <= 0) {
        circleSrc.setData(empty);
        intersectSrc.setData(empty);
        return;
      }

      const circle = turf.circle(selectedPoint, radiusKm, { steps: 72, units: 'kilometers' });
      circleSrc.setData(circle);

      if (currentArea) {
        try {
          const intersection = turf.intersect(turf.featureCollection([currentArea, circle]));
          intersectSrc.setData(intersection ?? empty);
        } catch {
          intersectSrc.setData(empty);
        }
      } else {
        intersectSrc.setData(empty);
      }
    };

    if (map.getSource('radar-preview-circle')) {
      updatePreview();
    } else {
      map.once('load', updatePreview);
    }
  }, [tool, selectedPoint, radiusKm, currentArea]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const muniVis = tool === 'MUNICIPALITY' ? 'visible' : 'none';
    const regVis = tool === 'REGION' ? 'visible' : 'none';
    const auVis = tool === 'ADMIN_UNIT' ? 'visible' : 'none';
    const hwVis = tool === 'HIGHWAY' ? 'visible' : 'none';
    const czVis = tool === 'CITY_ZONE' ? 'visible' : 'none';
    const mcdVis = tool === 'MCDONALDS' ? 'visible' : 'none';
    ['mcdonalds-zones-fill', 'mcdonalds-zones-line', 'mcdonalds-points-circle'].forEach((id) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', mcdVis);
    });
    const hoverSrc = map.getSource('hover-zone-highlight') as maplibregl.GeoJSONSource | undefined;
    if (hoverSrc) {
      if (tool === 'MCDONALDS' && selectedMcdZone && mcdData) {
        const z = mcdData.zones.features.find((f) => String(f.properties?.zone_id ?? '') === selectedMcdZone.zoneId);
        hoverSrc.setData({
          type: 'FeatureCollection',
          features: z ? [{ ...z, properties: { ...z.properties, _hoverColor: '#f59e0b' } }] : [],
        });
      } else {
        hoverSrc.setData({ type: 'FeatureCollection', features: [] });
      }
    }
    map.getCanvas().style.cursor = '';
    const rvVis = tool === 'RIVER' ? 'visible' : 'none';
    const thVis = tool === 'THERMOMETER' ? 'visible' : 'none';

    if (map.getLayer('municipalities-outline')) {
      map.setLayoutProperty('municipalities-outline', 'visibility', muniVis);
      map.setLayoutProperty('selected-municipality-fill', 'visibility', muniVis);
      map.setLayoutProperty('selected-municipality-outline', 'visibility', muniVis);
    }

    if (map.getLayer('regions-outline')) {
      map.setLayoutProperty('regions-outline', 'visibility', regVis);
      map.setLayoutProperty('selected-region-fill', 'visibility', regVis);
      map.setLayoutProperty('selected-region-outline', 'visibility', regVis);
    }
    if (map.getLayer('admin-units-outline')) {
      map.setLayoutProperty('admin-units-outline', 'visibility', auVis);
      map.setLayoutProperty('selected-admin-unit-fill', 'visibility', auVis);
      map.setLayoutProperty('selected-admin-unit-outline', 'visibility', auVis);
    }

    if (map.getLayer('highways-lines-layer')) {
      map.setLayoutProperty('highways-lines-layer', 'visibility', hwVis);
      map.setLayoutProperty('selected-highway-zone-fill', 'visibility', hwVis);
      map.setLayoutProperty('selected-highway-zone-outline', 'visibility', hwVis);
    }
    if (map.getLayer('city-zones-outline')) {
      map.setLayoutProperty('city-zones-outline', 'visibility', czVis);
      map.setLayoutProperty('selected-city-zone-fill', 'visibility', czVis);
      map.setLayoutProperty('selected-city-zone-outline', 'visibility', czVis);
    }
    if (map.getLayer('rivers-lines-layer')) {
      map.setLayoutProperty('rivers-lines-layer', 'visibility', rvVis);
      map.setLayoutProperty('selected-river-zone-fill', 'visibility', rvVis);
      map.setLayoutProperty('selected-river-zone-outline', 'visibility', rvVis);
    }
    if (map.getLayer('therm-radius-fill')) {
      map.setLayoutProperty('therm-radius-fill', 'visibility', thVis);
      map.setLayoutProperty('therm-radius-outline', 'visibility', thVis);
      map.setLayoutProperty('therm-ab-line', 'visibility', thVis);
      map.setLayoutProperty('therm-bisector-line', 'visibility', thVis);
    }
    if (map.getLayer('therm-points-circle')) {
      map.setLayoutProperty('therm-points-circle', 'visibility', thVis);
      map.setLayoutProperty('therm-points-label', 'visibility', thVis);
    }
  }, [tool]);

  useEffect(() => {
    if (tab === 'MAP' && mapRef.current) {
      mapRef.current.resize();
    }
  }, [tab]);

  const handleUseMyGpsElevation = () => {
    if (!navigator.geolocation) {
      alert('Brskalnik ne podpira geolokacije.');
      return;
    }
    setLoadingElev(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        setSelectedPoint(coords);
        if (mapRef.current) {
          mapRef.current.flyTo({ center: coords, zoom: 12 });
          if (!markerRef.current) {
            markerRef.current = new maplibregl.Marker({ color: '#ef4444' })
              .setLngLat(coords)
              .addTo(mapRef.current);
          } else {
            markerRef.current.setLngLat(coords);
          }
        }
        try {
          const elev = await fetchElevationAtPoint(coords, elevGrid);
          setElevationMeters(elev);
        } catch {
          if (pos.coords.altitude !== null) {
            setElevationMeters(Math.round(pos.coords.altitude));
          }
        } finally {
          setLoadingElev(false);
        }
      },
      () => {
        setLoadingElev(false);
        alert('Dostop do GPS lokacije ni bil odobren.');
      },
      { enableHighAccuracy: true }
    );
  };

  const thermDistKm =
    thermPointA && thermPointB ? getThermometerDistanceKm(thermPointA, thermPointB) : null;
  const thermValid = thermDistKm !== null && thermDistKm >= thermMinKm;

  const handleApplyThermometer = (isWarmer: boolean) => {
    if (!thermPointA || !thermPointB || !currentStep) {
      alert('Najprej nastavi točko A in točko B.');
      return;
    }
    if (!thermValid) {
      alert(`Razdalja mora biti vsaj ${thermMinKm} km (trenutno ${thermDistKm?.toFixed(2)} km).`);
      return;
    }
    const nextArea = applyThermometerFilter(currentStep.area, thermPointA, thermPointB, isWarmer);
    setHistory((prev) => [...prev, { ...currentStep, area: nextArea }]);
    setThermPointA(null);
    setThermPointB(null);
  };

  const handleApplyRadar = (isInside: boolean) => {
    if (!selectedPoint || !currentStep) {
      alert('Najprej tapni na zemljevid, da označiš središče radarja.');
      return;
    }
    const nextArea = applyRadar(currentStep.area, selectedPoint, radiusKm, isInside);
    setHistory((prev) => [...prev, { ...currentStep, area: nextArea }]);
  };

  const handleApplyRegion = (isSame: boolean) => {
    if (!selectedRegion || !currentStep) {
      alert('Najprej tapni na želeno regijo na zemljevidu.');
      return;
    }
    const nextArea = applyRegionFilter(currentStep.area, selectedRegion, isSame);
    setHistory((prev) => [...prev, { ...currentStep, area: nextArea }]);
  };

  const handleApplyAdminUnit = (isSame: boolean) => {
    if (!selectedAdminUnit || !currentStep) {
      alert('Najprej tapni na želeno upravno enoto na zemljevidu.');
      return;
    }
    const nextArea = applyAdminUnitFilter(currentStep.area, selectedAdminUnit, isSame);
    setHistory((prev) => [...prev, { ...currentStep, area: nextArea }]);
  };

  const handleApplyCityZone = (isSame: boolean) => {
    if (!selectedCityZone || !currentStep) {
      alert('Najprej tapni na zemljevid, da določiš najbližjo mestno občino.');
      return;
    }
    const nextArea = applyCityZoneFilter(currentStep.area, selectedCityZone, isSame);
    setHistory((prev) => [...prev, { ...currentStep, area: nextArea }]);
  };

  const handleApplyRiver = (isSame: boolean) => {
    if (!selectedRiverName || !riverZones || !currentStep) {
      alert('Najprej tapni na zemljevid, da določiš najbližjo reko.');
      return;
    }
    const zone = riverZones.byName[selectedRiverName];
    if (!zone) return;
    const nextArea = applyRiverFilter(currentStep.area, zone, isSame);
    setHistory((prev) => [...prev, { ...currentStep, area: nextArea }]);
  };

  const handleApplyMunicipality = (isSame: boolean) => {
    if (!selectedMuni || !currentStep) {
      alert('Najprej tapni na želeno občino na zemljevidu.');
      return;
    }
    const nextArea = applyMunicipalityFilter(currentStep.area, selectedMuni, isSame);
    setHistory((prev) => [...prev, { ...currentStep, area: nextArea }]);
  };

  const handleApplyHighway = (isSame: boolean) => {
    if (!selectedHighwayRef || !highwayZones || !currentStep) {
      alert('Najprej tapni na zemljevid, da določiš najbližjo avtocesto/hitro cesto.');
      return;
    }
    const zone = highwayZones.byRef[selectedHighwayRef];
    if (!zone) return;
    const nextArea = applyHighwayFilter(currentStep.area, zone, isSame);
    setHistory((prev) => [...prev, { ...currentStep, area: nextArea }]);
  };

  const handleApplyMcDonalds = (isSame: boolean) => {
    if (!selectedMcdZone || !mcdData || !currentStep) {
      alert("Najprej tapni na zemljevid, da določiš najbližji McDonald's.");
      return;
    }
    const zone = mcdData.zones.features.find(
      (f) => String(f.properties?.zone_id ?? '') === selectedMcdZone.zoneId
    );
    if (!zone) return;
    const nextArea = applyHighwayFilter(currentStep.area, zone, isSame);
    setHistory((prev) => [...prev, { ...currentStep, area: nextArea }]);
  };

  const handleApplyElevation = (isHigher: boolean) => {
    if (!currentStep) return;
    const nextMin = isHigher
      ? Math.max(currentStep.minElev ?? -Infinity, elevationMeters)
      : currentStep.minElev;
    const nextMax = !isHigher
      ? Math.min(currentStep.maxElev ?? Infinity, elevationMeters)
      : currentStep.maxElev;

    setHistory((prev) => [
      ...prev,
      {
        ...currentStep,
        minElev: nextMin === -Infinity ? null : nextMin,
        maxElev: nextMax === Infinity ? null : nextMax,
      },
    ]);
  };

  const handleSetCenterFilter = (nextFilter: CenterFilter) => {
    if (!currentStep || currentStep.centerFilter === nextFilter) return;
    setShowCenters(true);
    setHistory((prev) => [
      ...prev,
      {
        ...currentStep,
        centerFilter: nextFilter,
      },
    ]);
  };

  const handleUndo = () => {
    if (history.length > 1) {
      setHistory((prev) => prev.slice(0, -1));
    }
  };

  const handleReset = async () => {
    if (confirm('Ponastavim celotno igro (območje Slovenije, cerkve, PGD-je, vprašanja IN čas)?')) {
      localStorage.removeItem('seeker_filter_history_v2');
      localStorage.removeItem('seeker_filter_history_v3');
      localStorage.removeItem('seeker_asked_questions');
      localStorage.removeItem('seeker_timer_state');
      setTimerResetKey((k) => k + 1);
      setAskedIds([]);
      const sloArea = await loadSloveniaBounds().catch(() => createInitialBounds());
      setHistory([{ area: sloArea, minElev: null, maxElev: null, centerFilter: 'ALL' }]);
    }
  };

  const handleAskQuestion = (q: SeekerQuestion) => {
    if (askedIds.includes(q.id)) return;
    setAskedIds((prev) => [...prev, q.id]);

    if (q.radarRadiusKm !== undefined) {
      setRadiusKm(q.radarRadiusKm);
      setTool('RADAR');
      setTab('MAP');
    } else if (q.id.startsWith('therm_')) {
      const km = Number(q.id.split('_')[1]);
      if (!Number.isNaN(km) && km > 0) setThermMinKm(km);
      setTool('THERMOMETER');
      setTab('MAP');
    } else if (q.id === 'match_region') {
      setTool('REGION');
      setTab('MAP');
    } else if (q.id === 'match_admin_unit') {
      setTool('ADMIN_UNIT');
      setTab('MAP');
    } else if (q.id === 'match_city_muni') {
      setTool('CITY_ZONE');
      setTab('MAP');
    } else if (q.id === 'match_river') {
      setTool('RIVER');
      setTab('MAP');
    } else if (q.id === 'match_muni') {
      setTool('MUNICIPALITY');
      setTab('MAP');
    } else if (q.id === 'meas_elev') {
      setTool('ELEVATION');
      setTab('MAP');
    } else if (q.id === 'match_center_type') {
      setTab('MAP');
    }
  };

  const handleUnaskQuestion = (id: string) => {
    setAskedIds((prev) => prev.filter((item) => item !== id));
  };

  const hasCenters = Boolean(churches || fireStations);

  const setCenterMark = (key: string, status: CenterMarkStatus | null) => {
    setCenterMarks((prev) => {
      const next = { ...prev };
      if (status === null) {
        delete next[key];
      } else {
        next[key] = status;
      }
      return next;
    });
  };

  return (
    <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>

      {tab === 'MAP' && (
        <div
          style={{
            position: 'absolute',
            top: '132px',
            left: '12px',
            right: '12px',
            zIndex: 15,
            pointerEvents: selectedCenter ? 'auto' : 'none',
            maxWidth: '520px',
            margin: '0 auto',
          }}
        >
          {selectedCenter && (
            <div
              style={{
                background: 'rgba(15, 23, 42, 0.96)',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                borderRadius: '12px',
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                boxShadow: '0 6px 18px rgba(0,0,0,0.4)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                    {selectedCenter.kind === 'pgd' ? '🚒 PGD' : '⛪ CERKEV'}
                    {selectedCenter.elev ? ` · ${selectedCenter.elev} m` : ''}
                  </div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#f8fafc' }}>
                    {selectedCenter.name}
                  </div>
                </div>
                <button
                  onClick={() => {
                    setSelectedCenter(null);
                    if (prevViewRef.current && mapRef.current) {
                      mapRef.current.flyTo({
                        center: prevViewRef.current.center,
                        zoom: prevViewRef.current.zoom,
                        duration: 600,
                      });
                      prevViewRef.current = null;
                    }
                  }}
                  className="btn"
                  style={{
                    padding: '4px 8px',
                    borderRadius: '8px',
                    fontSize: '0.75rem',
                    background: 'rgba(255,255,255,0.08)',
                    color: '#cbd5e1',
                  }}
                >
                  ✕
                </button>
              </div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {[
                  { id: 'found' as const, label: 'Najdena!', bg: '#16a34a' },
                  { id: 'candidate' as const, label: 'Potencialen kandidat', bg: '#ca8a04' },
                  { id: 'rejected' as const, label: 'Verjetno ni prava', bg: '#475569' },
                ].map((opt) => {
                  const active = centerMarks[selectedCenter.key] === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => setCenterMark(selectedCenter.key, opt.id)}
                      className="btn"
                      style={{
                        flex: 1,
                        padding: '7px 8px',
                        borderRadius: '9px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        background: active ? opt.bg : 'rgba(255,255,255,0.08)',
                        color: '#fff',
                        border: active ? '1px solid #fff' : '1px solid transparent',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                {centerMarks[selectedCenter.key] && (
                  <button
                    onClick={() => setCenterMark(selectedCenter.key, null)}
                    className="btn"
                    style={{
                      padding: '7px 10px',
                      borderRadius: '9px',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      background: 'rgba(239, 68, 68, 0.2)',
                      color: '#fca5a5',
                    }}
                  >
                    Počisti
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Zgornji lebdeči HUD */}
      <div
        className="glass-panel"
        style={{
          position: tab === 'MAP' ? 'absolute' : 'relative',
          top: tab === 'MAP' ? '12px' : '0',
          left: tab === 'MAP' ? '12px' : '0',
          right: tab === 'MAP' ? '12px' : '0',
          zIndex: 15,
          borderRadius: tab === 'MAP' ? '18px' : '0',
          padding: '10px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}
      >
        {/* 1. vrstica: Preostalo območje + Štoparica */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <div
            style={{
              padding: '5px 10px',
              borderRadius: '12px',
              background: 'rgba(16, 185, 129, 0.12)',
              border: '1px solid rgba(16, 185, 129, 0.3)',
            }}
          >
            <div style={{ fontSize: '0.6rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: '#6ee7b7', fontWeight: 700, lineHeight: 1.1 }}>
              Možno območje ({areaPercent} %)
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '7px', lineHeight: 1.2, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.95rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: '#34d399' }}>
                {areaSqKm.toLocaleString('sl-SI')} <span style={{ fontSize: '0.73rem', fontWeight: 600 }}>km²</span>
              </span>
              {hasCenters && (
                <span style={{ fontSize: '0.74rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums', display: 'inline-flex', gap: '6px' }}>
                  <span style={{ color: '#fda4af' }}>⛪ {validChurchCount.toLocaleString('sl-SI')}</span>
                  <span style={{ color: '#7dd3fc' }}>🚒 {validPgdCount.toLocaleString('sl-SI')}</span>
                </span>
              )}
            </div>
            {(minElev !== null || maxElev !== null) && (
              <div style={{ fontSize: '0.65rem', color: '#22d3ee', fontWeight: 600, marginTop: '1px' }}>
                Višina: {minElev !== null ? `≥ ${minElev} m` : ''} {minElev !== null && maxElev !== null ? '·' : ''}{' '}
                {maxElev !== null ? `≤ ${maxElev} m` : ''}
              </div>
            )}
          </div>

          <SeekTimer key={timerResetKey} />
        </div>

        {/* 2. vrstica: Akcijski gumbi (Vprašanja, Filter središč, Razveljavi, Reset) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
          <button
            onClick={() => setTab(tab === 'MAP' ? 'QUESTIONS' : 'MAP')}
            className="btn"
            style={{
              flex: 1,
              padding: '8px 10px',
              borderRadius: '11px',
              background: tab === 'QUESTIONS' ? 'var(--warning)' : 'var(--accent-seeker)',
              color: tab === 'QUESTIONS' ? '#090d16' : '#fff',
              fontSize: '0.8rem',
              justifyContent: 'center',
              boxShadow: tab === 'QUESTIONS' ? 'none' : '0 4px 12px var(--accent-seeker-glow)',
            }}
          >
            {tab === 'MAP' ? (
              <>
                Vprašanja
                <span
                  style={{
                    background: 'rgba(0,0,0,0.28)',
                    padding: '2px 6px',
                    borderRadius: '8px',
                    fontSize: '0.72rem',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {askedIds.length}/{SEEKER_QUESTIONS.length}
                </span>
              </>
            ) : (
              '← Nazaj na zemljevid'
            )}
          </button>

          {tab === 'MAP' && (
            <>
              {/* Hitri preklopnik: Vse / Samo cerkve / Samo PGD */}
              <div
                style={{
                  display: 'flex',
                  background: 'rgba(0,0,0,0.35)',
                  padding: '2px',
                  borderRadius: '11px',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <button
                  onClick={() => handleSetCenterFilter('ALL')}
                  className="btn"
                  title="Prikaži cerkve in PGD-je"
                  style={{
                    padding: '6px 7px',
                    borderRadius: '9px',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    background: showCenters && centerFilter === 'ALL' ? 'rgba(255,255,255,0.16)' : 'transparent',
                    color: showCenters && centerFilter === 'ALL' ? '#fff' : 'var(--text-secondary)',
                  }}
                >
                  Vse
                </button>
                <button
                  onClick={() => handleSetCenterFilter('CHURCH')}
                  className="btn"
                  title="Filtriraj samo cerkve"
                  style={{
                    padding: '6px 7px',
                    borderRadius: '9px',
                    fontSize: '0.74rem',
                    background: showCenters && centerFilter === 'CHURCH' ? 'rgba(244, 63, 94, 0.28)' : 'transparent',
                    color: showCenters && centerFilter === 'CHURCH' ? '#fda4af' : 'var(--text-secondary)',
                  }}
                >
                  ⛪
                </button>
                <button
                  onClick={() => handleSetCenterFilter('PGD')}
                  className="btn"
                  title="Filtriraj samo gasilske domove (PGD)"
                  style={{
                    padding: '6px 7px',
                    borderRadius: '9px',
                    fontSize: '0.74rem',
                    background: showCenters && centerFilter === 'PGD' ? 'rgba(2, 132, 199, 0.32)' : 'transparent',
                    color: showCenters && centerFilter === 'PGD' ? '#7dd3fc' : 'var(--text-secondary)',
                  }}
                >
                  🚒
                </button>
              </div>

              <button
                onClick={() => setShowCenters((v) => !v)}
                className="btn btn-ghost"
                title={showCenters ? 'Skrij pike na zemljevidu' : 'Prikaži pike na zemljevidu'}
                style={{
                  padding: '8px 8px',
                  borderRadius: '11px',
                  fontSize: '0.75rem',
                  opacity: showCenters ? 1 : 0.55,
                }}
              >
                {showCenters ? '👁' : '🚫'}
              </button>

              <button
                onClick={handleUndo}
                disabled={history.length <= 1}
                className="btn btn-ghost"
                title="Razveljavi zadnji filter"
                style={{ padding: '8px 9px', borderRadius: '11px' }}
              >
                ↩
              </button>
              <button
                onClick={handleReset}
                className="btn btn-ghost"
                title="Ponastavi celotno igro"
                style={{ padding: '8px 9px', borderRadius: '11px', color: '#fca5a5', borderColor: 'rgba(239, 68, 68, 0.25)' }}
              >
                Reset
              </button>
            </>
          )}
        </div>
      </div>

      {/* Pogled: ZEMLJEVID */}
      <div style={{ display: tab === 'MAP' ? 'flex' : 'none', flexDirection: 'column', flex: 1, position: 'relative' }}>
        <div ref={mapContainer} style={{ flex: 1, width: '100%' }} />

        {/* Spodnji lebdeči nadzorni center */}
        <div
          className="glass-panel"
          style={{
            position: 'absolute',
            bottom: '14px',
            left: '12px',
            right: '12px',
            zIndex: 10,
            borderRadius: '20px',
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '11px',
          }}
        >
          {/* Preklopnik kategorij (1. vrstica) in podorodij (2. vrstica) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ display: 'flex', gap: '4px', background: 'rgba(0,0,0,0.35)', padding: '4px', borderRadius: '13px' }}>
              {[
                {
                  id: 'RADAR_CAT',
                  label: 'Radar',
                  active: tool === 'RADAR',
                  onSelect: () => setTool((prev) => (prev === 'RADAR' ? null : 'RADAR')),
                  activeBg: 'var(--accent-seeker)',
                  activeColor: '#fff',
                },
                {
                  id: 'THERM_CAT',
                  label: 'Termometer',
                  active: tool === 'THERMOMETER',
                  onSelect: () => setTool((prev) => (prev === 'THERMOMETER' ? null : 'THERMOMETER')),
                  activeBg: '#f97316',
                  activeColor: '#fff',
                },
                {
                  id: 'MATCH_CAT',
                  label: 'Ujemanje',
                  active: tool !== null && ['REGION', 'ADMIN_UNIT', 'MUNICIPALITY', 'CITY_ZONE', 'HIGHWAY', 'RIVER', 'MCDONALDS'].includes(tool),
                  onSelect: () => {
                    setTool((prev) =>
                      prev !== null && ['REGION', 'ADMIN_UNIT', 'MUNICIPALITY', 'CITY_ZONE', 'HIGHWAY', 'RIVER', 'MCDONALDS'].includes(prev)
                        ? null
                        : 'REGION'
                    );
                  },
                  activeBg: '#a855f7',
                  activeColor: '#fff',
                },
                {
                  id: 'MEAS_CAT',
                  label: 'Primerjava',
                  active: tool === 'ELEVATION',
                  onSelect: () => setTool((prev) => (prev === 'ELEVATION' ? null : 'ELEVATION')),
                  activeBg: '#06b6d4',
                  activeColor: '#090d16',
                },
              ].map((cat) => (
                <button
                  key={cat.id}
                  onClick={cat.onSelect}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '8px 6px',
                    borderRadius: '9px',
                    fontSize: '0.78rem',
                    fontWeight: 800,
                    background: cat.active ? cat.activeBg : 'transparent',
                    color: cat.active ? cat.activeColor : 'var(--text-secondary)',
                  }}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {tool === 'THERMOMETER' && (
              <div className="no-scrollbar" style={{ display: 'flex', gap: '4px', overflowX: 'auto', background: 'rgba(0,0,0,0.22)', padding: '4px', borderRadius: '11px' }}>
                {[1, 5, 10, 15].map((km) => {
                  const isActive = thermMinKm === km;
                  return (
                    <button
                      key={km}
                      onClick={() => setThermMinKm(km)}
                      className="btn"
                      style={{
                        flex: 1,
                        padding: '6px 10px',
                        borderRadius: '8px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        background: isActive ? '#f97316' : 'transparent',
                        color: isActive ? '#fff' : 'var(--text-secondary)',
                      }}
                    >
                      {km} km
                    </button>
                  );
                })}
              </div>
            )}

            {tool !== null && ['REGION', 'ADMIN_UNIT', 'MUNICIPALITY', 'CITY_ZONE', 'HIGHWAY', 'RIVER', 'MCDONALDS'].includes(tool) && (
              <div className="no-scrollbar" style={{ display: 'flex', gap: '4px', overflowX: 'auto', background: 'rgba(0,0,0,0.22)', padding: '4px', borderRadius: '11px' }}>
                {[
                  { id: 'REGION', label: 'Regije', activeBg: '#a855f7', activeColor: '#fff' },
                  { id: 'ADMIN_UNIT', label: 'UE', activeBg: '#f97316', activeColor: '#fff' },
                  { id: 'MUNICIPALITY', label: 'Občine', activeBg: '#f59e0b', activeColor: '#090d16' },
                  { id: 'CITY_ZONE', label: 'MO', activeBg: '#ec4899', activeColor: '#fff' },
                  { id: 'HIGHWAY', label: 'AC/HC', activeBg: '#0ea5e9', activeColor: '#fff' },
                  { id: 'MCDONALDS', label: 'Mek', activeBg: '#f59e0b', activeColor: '#0f172a' },
                  { id: 'RIVER', label: 'Reke', activeBg: '#06b6d4', activeColor: '#fff' },
                ].map((item) => {
                  const isActive = tool === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setTool(item.id as typeof tool)}
                      className="btn"
                      style={{
                        flex: 1,
                        minWidth: 'fit-content',
                        padding: '6px 10px',
                        borderRadius: '8px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        background: isActive ? item.activeBg : 'transparent',
                        color: isActive ? item.activeColor : 'var(--text-secondary)',
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {tool === 'RADAR' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <span
                    style={{
                      width: '8px',
                      height: '8px',
                      borderRadius: '50%',
                      background: selectedPoint ? '#ef4444' : '#64748b',
                      boxShadow: selectedPoint ? '0 0 8px #ef4444' : 'none',
                    }}
                  />
                  <span style={{ fontSize: '0.8rem', fontVariantNumeric: 'tabular-nums', color: selectedPoint ? 'var(--text-primary)' : 'var(--text-secondary)', fontWeight: 500 }}>
                    {selectedPoint
                      ? `${selectedPoint[1].toFixed(4)}° N, ${selectedPoint[0].toFixed(4)}° E`
                      : 'Tapni na zemljevid za središče'}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'rgba(0,0,0,0.4)', padding: '5px 9px', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                  <input
                    type="number"
                    step="0.5"
                    min="0.1"
                    value={radiusKm}
                    onChange={(e) => setRadiusKm(Number(e.target.value))}
                    style={{
                      width: '48px',
                      background: 'transparent',
                      border: 'none',
                      color: 'white',
                      fontWeight: 800,
                      fontSize: '0.92rem',
                      textAlign: 'right',
                      outline: 'none',
                    }}
                  />
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 700 }}>km</span>
                </div>
              </div>

              <div className="no-scrollbar" style={{ display: 'flex', gap: '6px', overflowX: 'auto' }}>
                {QUICK_RADII.map((r) => {
                  const active = radiusKm === r;
                  return (
                    <button
                      key={r}
                      onClick={() => setRadiusKm(r)}
                      className="btn"
                      style={{
                        padding: '5px 10px',
                        borderRadius: '8px',
                        fontSize: '0.78rem',
                        background: active ? 'rgba(59, 130, 246, 0.28)' : 'rgba(255,255,255,0.05)',
                        border: active ? '1px solid var(--accent-seeker)' : '1px solid transparent',
                        color: active ? '#93c5fd' : 'var(--text-secondary)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {r < 1 ? `${r * 1000} m` : `${r} km`}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => handleApplyRadar(true)}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: 'white',
                    boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)',
                  }}
                >
                  ✓ Znotraj (Hit)
                </button>
                <button
                  onClick={() => handleApplyRadar(false)}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                    color: 'white',
                    boxShadow: '0 4px 14px rgba(239, 68, 68, 0.35)',
                  }}
                >
                  ✕ Zunaj (Miss)
                </button>
              </div>
            </>
          )}

          {thermToast && (
            <div
              style={{
                background: 'rgba(153, 27, 27, 0.94)',
                color: '#ffffff',
                padding: '8px 12px',
                borderRadius: '10px',
                fontSize: '0.78rem',
                fontWeight: 700,
                textAlign: 'center',
                boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
              }}
            >
              {thermToast}
            </div>
          )}

          {tool === 'THERMOMETER' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '2px 4px' }}>
                <div>
                  <div style={{ fontSize: '0.66rem', letterSpacing: '0.06em', color: 'var(--text-secondary)', fontWeight: 700 }}>
                    TERMOMETER ({thermMinKm} KM)
                  </div>
                  <div style={{ fontSize: '0.95rem', fontWeight: 800, color: thermValid ? '#10b981' : thermDistKm !== null ? '#fbbf24' : 'var(--text-secondary)' }}>
                    {thermDistKm !== null
                      ? `${thermDistKm.toFixed(2)} / ${thermMinKm} km ${thermValid ? '✓' : '(premalo)'}`
                      : thermPointA
                        ? 'Izberi točko B zunaj črtkanega kroga'
                        : 'Tapni zemljevid in nastavi točko A'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    onClick={() => selectedPoint && setThermPointA(selectedPoint)}
                    disabled={!selectedPoint}
                    className="btn"
                    style={{
                      padding: '6px 10px',
                      borderRadius: '9px',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      background: thermPointA ? 'rgba(245, 158, 11, 0.25)' : 'rgba(255,255,255,0.08)',
                      border: thermPointA ? '1px solid #f59e0b' : '1px solid transparent',
                      color: thermPointA ? '#fcd34d' : 'var(--text-secondary)',
                    }}
                  >
                    Nastavi A
                  </button>
                  <button
                    onClick={() => {
                      if (!selectedPoint) return;
                      setThermPointB(selectedPoint);
                      if (thermPointA) {
                        const d = getThermometerDistanceKm(thermPointA, selectedPoint);
                        if (d < thermMinKm) {
                          setThermToast(`Pin B je preblizu (${d.toFixed(1)} / ${thermMinKm} km) — izberi točko zunaj črtkanega kroga.`);
                          window.setTimeout(() => setThermToast(null), 3200);
                        } else {
                          setThermToast(null);
                        }
                      }
                    }}
                    disabled={!selectedPoint}
                    className="btn"
                    style={{
                      padding: '6px 10px',
                      borderRadius: '9px',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      background: thermPointB ? 'rgba(249, 115, 22, 0.25)' : 'rgba(255,255,255,0.08)',
                      border: thermPointB ? '1px solid #f97316' : '1px solid transparent',
                      color: thermPointB ? '#fdba74' : 'var(--text-secondary)',
                    }}
                  >
                    Nastavi B
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => handleApplyThermometer(true)}
                  disabled={!thermValid}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #f97316, #ea580c)',
                    color: 'white',
                    boxShadow: thermValid ? '0 4px 14px rgba(249, 115, 22, 0.35)' : 'none',
                  }}
                >
                  🔥 Topleje (bližje B)
                </button>
                <button
                  onClick={() => handleApplyThermometer(false)}
                  disabled={!thermValid}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #0ea5e9, #0284c7)',
                    color: 'white',
                    boxShadow: thermValid ? '0 4px 14px rgba(14, 165, 233, 0.35)' : 'none',
                  }}
                >
                  ❄️ Hladneje (bližje A)
                </button>
              </div>
            </>
          )}

          {tool === 'REGION' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2px 4px' }}>
                <div>
                  <div style={{ fontSize: '0.66rem', letterSpacing: '0.06em', color: 'var(--text-secondary)', fontWeight: 700 }}>
                    IZBRANA STATISTIČNA REGIJA
                  </div>
                  <div style={{ fontSize: '1.02rem', fontWeight: 800, color: selectedRegion ? '#c084fc' : 'var(--text-secondary)' }}>
                    {selectedRegion ? getRegionName(selectedRegion) : 'Tapni regijo na zemljevidu'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => handleApplyRegion(true)}
                  disabled={!selectedRegion}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: 'white',
                    boxShadow: selectedRegion ? '0 4px 14px rgba(16, 185, 129, 0.35)' : 'none',
                  }}
                >
                  ✓ Ista regija
                </button>
                <button
                  onClick={() => handleApplyRegion(false)}
                  disabled={!selectedRegion}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                    color: 'white',
                    boxShadow: selectedRegion ? '0 4px 14px rgba(239, 68, 68, 0.35)' : 'none',
                  }}
                >
                  ✕ Druga regija
                </button>
              </div>
            </>
          )}

          {tool === 'ADMIN_UNIT' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2px 4px' }}>
                <div>
                  <div style={{ fontSize: '0.66rem', letterSpacing: '0.06em', color: 'var(--text-secondary)', fontWeight: 700 }}>
                    IZBRANA UPRAVNA ENOTA
                  </div>
                  <div style={{ fontSize: '1.02rem', fontWeight: 800, color: selectedAdminUnit ? '#fb923c' : 'var(--text-secondary)' }}>
                    {selectedAdminUnit ? getAdminUnitName(selectedAdminUnit) : 'Tapni upravno enoto na zemljevidu'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => handleApplyAdminUnit(true)}
                  disabled={!selectedAdminUnit}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: 'white',
                    boxShadow: selectedAdminUnit ? '0 4px 14px rgba(16, 185, 129, 0.35)' : 'none',
                  }}
                >
                  ✓ Ista upravna enota
                </button>
                <button
                  onClick={() => handleApplyAdminUnit(false)}
                  disabled={!selectedAdminUnit}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                    color: 'white',
                    boxShadow: selectedAdminUnit ? '0 4px 14px rgba(239, 68, 68, 0.35)' : 'none',
                  }}
                >
                  ✕ Druga upravna enota
                </button>
              </div>
            </>
          )}

          {tool === 'MUNICIPALITY' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2px 4px' }}>
                <div>
                  <div style={{ fontSize: '0.66rem', letterSpacing: '0.06em', color: 'var(--text-secondary)', fontWeight: 700 }}>
                    IZBRANA OBČINA
                  </div>
                  <div style={{ fontSize: '1.02rem', fontWeight: 800, color: selectedMuni ? '#fbbf24' : 'var(--text-secondary)' }}>
                    {selectedMuni ? getMunicipalityName(selectedMuni) : 'Tapni občino na zemljevidu'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => handleApplyMunicipality(true)}
                  disabled={!selectedMuni}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: 'white',
                    boxShadow: selectedMuni ? '0 4px 14px rgba(16, 185, 129, 0.35)' : 'none',
                  }}
                >
                  ✓ Ista občina
                </button>
                <button
                  onClick={() => handleApplyMunicipality(false)}
                  disabled={!selectedMuni}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                    color: 'white',
                    boxShadow: selectedMuni ? '0 4px 14px rgba(239, 68, 68, 0.35)' : 'none',
                  }}
                >
                  ✕ Druga občina
                </button>
              </div>
            </>
          )}

          {tool === 'CITY_ZONE' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2px 4px' }}>
                <div>
                  <div style={{ fontSize: '0.66rem', letterSpacing: '0.06em', color: 'var(--text-secondary)', fontWeight: 700 }}>
                    NAJBLIŽJA MESTNA OBČINA
                  </div>
                  <div style={{ fontSize: '1.02rem', fontWeight: 800, color: selectedCityZone ? '#f472b6' : 'var(--text-secondary)' }}>
                    {selectedCityZone ? getCityZoneName(selectedCityZone) : 'Tapni točko na zemljevidu'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => handleApplyCityZone(true)}
                  disabled={!selectedCityZone}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: 'white',
                    boxShadow: selectedCityZone ? '0 4px 14px rgba(16, 185, 129, 0.35)' : 'none',
                  }}
                >
                  ✓ Ista mestna občina
                </button>
                <button
                  onClick={() => handleApplyCityZone(false)}
                  disabled={!selectedCityZone}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                    color: 'white',
                    boxShadow: selectedCityZone ? '0 4px 14px rgba(239, 68, 68, 0.35)' : 'none',
                  }}
                >
                  ✕ Druga mestna občina
                </button>
              </div>
            </>
          )}

          {tool === 'RIVER' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2px 4px' }}>
                <div>
                  <div style={{ fontSize: '0.66rem', letterSpacing: '0.06em', color: 'var(--text-secondary)', fontWeight: 700 }}>
                    NAJBLIŽJA REKA
                  </div>
                  <div style={{ fontSize: '1.02rem', fontWeight: 800, color: selectedRiverName ? '#22d3ee' : 'var(--text-secondary)' }}>
                    {selectedRiverName ?? 'Tapni točko na zemljevidu'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => handleApplyRiver(true)}
                  disabled={!selectedRiverName}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: 'white',
                    boxShadow: selectedRiverName ? '0 4px 14px rgba(16, 185, 129, 0.35)' : 'none',
                  }}
                >
                  ✓ Ista reka
                </button>
                <button
                  onClick={() => handleApplyRiver(false)}
                  disabled={!selectedRiverName}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                    color: 'white',
                    boxShadow: selectedRiverName ? '0 4px 14px rgba(239, 68, 68, 0.35)' : 'none',
                  }}
                >
                  ✕ Druga reka
                </button>
              </div>
            </>
          )}

          {tool === 'MCDONALDS' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2px 4px' }}>
                <div>
                  <div style={{ fontSize: '0.66rem', letterSpacing: '0.06em', color: 'var(--text-secondary)', fontWeight: 700 }}>
                    NAJBLIŽJI MCDONALD'S
                  </div>
                  <div style={{ fontSize: '1.0rem', fontWeight: 800, color: selectedMcdZone ? '#f59e0b' : 'var(--text-secondary)' }}>
                    {selectedMcdZone ? selectedMcdZone.name : 'Tapni točko na zemljevidu'}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => handleApplyMcDonalds(true)}
                  disabled={!selectedMcdZone}
                  className="btn"
                  style={{ flex: 1, padding: '11px', borderRadius: '12px', background: 'linear-gradient(135deg, #10b981, #059669)', color: 'white' }}
                >
                  DA (isti Mek)
                </button>
                <button
                  onClick={() => handleApplyMcDonalds(false)}
                  disabled={!selectedMcdZone}
                  className="btn"
                  style={{ flex: 1, padding: '11px', borderRadius: '12px', background: 'linear-gradient(135deg, #ef4444, #dc2626)', color: 'white' }}
                >
                  NE (drug Mek)
                </button>
              </div>
            </>
          )}

          {tool === 'HIGHWAY' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2px 4px' }}>
                <div>
                  <div style={{ fontSize: '0.66rem', letterSpacing: '0.06em', color: 'var(--text-secondary)', fontWeight: 700 }}>
                    NAJBLIŽJA AVTOCESTA / HITRA CESTA
                  </div>
                  <div style={{ fontSize: '1.0rem', fontWeight: 800, color: selectedHighwayRef ? '#38bdf8' : 'var(--text-secondary)' }}>
                    {selectedHighwayRef && highwayZones
                      ? highwayZones.names[selectedHighwayRef] || selectedHighwayRef
                      : 'Tapni točko na zemljevidu'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => handleApplyHighway(true)}
                  disabled={!selectedHighwayRef}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: 'white',
                    boxShadow: selectedHighwayRef ? '0 4px 14px rgba(16, 185, 129, 0.35)' : 'none',
                  }}
                >
                  ✓ Ista AC/HC
                </button>
                <button
                  onClick={() => handleApplyHighway(false)}
                  disabled={!selectedHighwayRef}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                    color: 'white',
                    boxShadow: selectedHighwayRef ? '0 4px 14px rgba(239, 68, 68, 0.35)' : 'none',
                  }}
                >
                  ✕ Druga AC/HC
                </button>
              </div>
            </>
          )}

          {tool === 'ELEVATION' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div>
                  <div style={{ fontSize: '0.66rem', letterSpacing: '0.06em', color: 'var(--text-secondary)', fontWeight: 700 }}>
                    {loadingElev ? 'MERIM VIŠINO...' : 'REFERENČNA VIŠINA SREDIŠČA'}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px' }}>
                    <input
                      type="number"
                      step="10"
                      value={elevationMeters}
                      onChange={(e) => setElevationMeters(Number(e.target.value))}
                      style={{
                        width: '74px',
                        background: 'rgba(0,0,0,0.4)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '9px',
                        padding: '5px 8px',
                        color: '#22d3ee',
                        fontWeight: 800,
                        fontSize: '1rem',
                        outline: 'none',
                      }}
                    />
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 700 }}>m n. v.</span>
                  </div>
                </div>

                <button
                  onClick={handleUseMyGpsElevation}
                  className="btn btn-ghost"
                  style={{ fontSize: '0.78rem', padding: '8px 11px', borderRadius: '11px', borderColor: 'rgba(6, 182, 212, 0.4)', color: '#22d3ee' }}
                >
                  📍 Moja višina
                </button>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => handleApplyElevation(true)}
                  disabled={!hasCenters}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: 'white',
                    boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)',
                  }}
                >
                  ↑ Višje (≥ {elevationMeters} m)
                </button>
                <button
                  onClick={() => handleApplyElevation(false)}
                  disabled={!hasCenters}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                    color: 'white',
                    boxShadow: '0 4px 14px rgba(239, 68, 68, 0.35)',
                  }}
                >
                  ↓ Nižje (≤ {elevationMeters} m)
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Pogled: SEZNAM VPRAŠANJ */}
      {tab === 'QUESTIONS' && (
        <div style={{ flex: 1, minHeight: 0 }}>
          <QuestionList
            askedIds={askedIds}
            onAskQuestion={handleAskQuestion}
            onUnaskQuestion={handleUnaskQuestion}
          />
        </div>
      )}
    </div>
  );
}