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
import { QuestionList } from './QuestionList';
import { SEEKER_QUESTIONS, type SeekerQuestion } from './questions';
import { SeekTimer } from './SeekTimer';

interface ChurchFeature extends GeoJSON.Feature<GeoJSON.Point> {
  properties: {
    name: string;
    elev: number;
    valid?: boolean;
  };
}

interface ChurchesCollection extends GeoJSON.FeatureCollection<GeoJSON.Point> {
  features: ChurchFeature[];
}

interface FilterStep {
  area: PlayableArea;
  minElev: number | null;
  maxElev: number | null;
}

const QUICK_RADII = [0.5, 1, 3, 5, 10, 25, 50];
const SLOVENIA_AREA_KM2 = 20273;

export function SeekerMap() {
  const mapContainer = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);

  const [tab, setTab] = useState<'MAP' | 'QUESTIONS'>('MAP');
  const [tool, setTool] = useState<'RADAR' | 'REGION' | 'MUNICIPALITY' | 'HIGHWAY' | 'ELEVATION'>('RADAR');
  const [timerResetKey, setTimerResetKey] = useState(0);
  const [showChurches, setShowChurches] = useState<boolean>(true);

  const [history, setHistory] = useState<FilterStep[]>(() => {
    const saved = localStorage.getItem('seeker_filter_history_v2');
    return saved ? JSON.parse(saved) : [];
  });

  const [askedIds, setAskedIds] = useState<string[]>(() => {
    const saved = localStorage.getItem('seeker_asked_questions');
    return saved ? JSON.parse(saved) : [];
  });

  const [churches, setChurches] = useState<ChurchesCollection | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<[number, number] | null>(null);
  const [radiusKm, setRadiusKm] = useState<number>(10);

  const [municipalities, setMunicipalities] = useState<MunicipalitiesCollection | null>(null);
  const [selectedMuni, setSelectedMuni] = useState<MunicipalityFeature | null>(null);

  const [regions, setRegions] = useState<RegionsCollection | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<RegionFeature | null>(null);

  const [highwayZones, setHighwayZones] = useState<HighwayZones | null>(null);
  const [selectedHighwayRef, setSelectedHighwayRef] = useState<string | null>(null);

  const [elevGrid, setElevGrid] = useState<ElevationGridData | null>(null);
  const [elevationMeters, setElevationMeters] = useState<number>(300);
  const [loadingElev, setLoadingElev] = useState<boolean>(false);

  const currentStep = history[history.length - 1] ?? null;
  const currentArea = currentStep?.area ?? null;
  const minElev = currentStep?.minElev ?? null;
  const maxElev = currentStep?.maxElev ?? null;

  const areaSqKm = getAreaSqKm(currentArea);
  const areaPercent = Math.min(100, Math.round((areaSqKm / SLOVENIA_AREA_KM2) * 100));

  useEffect(() => {
    if (history.length === 0) {
      loadSloveniaBounds()
        .then((sloArea) =>
          setHistory([{ area: sloArea ?? createInitialBounds(), minElev: null, maxElev: null }])
        )
        .catch(() =>
          setHistory([{ area: createInitialBounds(), minElev: null, maxElev: null }])
        );
    }
  }, []);

  useEffect(() => {
    fetch('./data/churches.geojson')
      .then((r) => r.json())
      .then((data: ChurchesCollection) => setChurches(data))
      .catch((err) => console.error('Cerkve niso naložene:', err));

    loadMunicipalities()
      .then((data) => setMunicipalities(data))
      .catch((err) => console.error('Občine niso naložene:', err));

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
      localStorage.setItem('seeker_filter_history_v2', JSON.stringify(history));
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
    } else {
      setSelectedRegion(null);
    }

    if (selectedPoint && highwayZones) {
      setSelectedHighwayRef(findNearestHighwayRef(highwayZones, selectedPoint));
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
  }, [selectedPoint, municipalities, regions, highwayZones, elevGrid]);

  // Izračunaj, katere cerkve so še veljavne (znotraj zelenega območja + ustrezajo višinskemu filtru)
  const { enrichedChurches, validChurchCount } = (() => {
    if (!churches) return { enrichedChurches: null, validChurchCount: 0 };

    let validCount = 0;
    const updatedFeatures = churches.features.map((f) => {
      const elev = f.properties?.elev ?? 0;
      const passesMin = minElev === null || elev >= minElev;
      const passesMax = maxElev === null || elev <= maxElev;
      const passesArea = !currentArea || turf.booleanPointInPolygon(f, currentArea);

      const isValid = passesMin && passesMax && passesArea;
      if (isValid) validCount++;

      return {
        ...f,
        properties: {
          ...f.properties,
          valid: isValid,
        },
      };
    });

    return {
      enrichedChurches: {
        type: 'FeatureCollection' as const,
        features: updatedFeatures,
      },
      validChurchCount: validCount,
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

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    map.addControl(
      new maplibregl.GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: true,
      }),
      'bottom-right'
    );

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

      // Avtoceste in hitre ceste (AC/HC Voronoi območje + linije)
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

      // Sloj za cerkve v Sloveniji (filtrirane po višini in območju)
      map.addSource('churches', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'churches-circle',
        type: 'circle',
        source: 'churches',
        filter: ['==', ['coalesce', ['get', 'valid'], true], true],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, 2.4, 11, 5, 14, 7.5],
          'circle-color': '#f43f5e',
          'circle-stroke-width': 1.2,
          'circle-stroke-color': '#ffffff',
          'circle-opacity': 0.9,
        },
      });

      map.addLayer({
        id: 'churches-label',
        type: 'symbol',
        source: 'churches',
        minzoom: 12,
        filter: ['==', ['coalesce', ['get', 'valid'], true], true],
        layout: {
          'text-field': ['concat', ['get', 'name'], ' (', ['to-string', ['get', 'elev']], ' m)'],
          'text-size': 11,
          'text-offset': [0, 1.1],
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: {
          'text-color': '#881337',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.5,
        },
      });
    });

    map.on('click', (e) => {
      const coords: [number, number] = [e.lngLat.lng, e.lngLat.lat];
      setSelectedPoint(coords);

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
    if (!map || !enrichedChurches) return;

    const updateChurches = () => {
      const source = map.getSource('churches') as maplibregl.GeoJSONSource | undefined;
      source?.setData(enrichedChurches);
    };

    if (map.getSource('churches')) updateChurches();
    else map.once('load', updateChurches);
  }, [enrichedChurches]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const vis = showChurches ? 'visible' : 'none';
    if (map.getLayer('churches-circle')) {
      map.setLayoutProperty('churches-circle', 'visibility', vis);
      map.setLayoutProperty('churches-label', 'visibility', vis);
    }
  }, [showChurches]);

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
      if (highwayZones) {
        const hwSrc = map.getSource('highways-lines') as maplibregl.GeoJSONSource | undefined;
        hwSrc?.setData(highwayZones.lines);
      }
    };

    if (map.getSource('municipalities-grid')) updateGrids();
    else map.once('load', updateGrids);
  }, [municipalities, regions, highwayZones]);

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
          // fallback na celo slovensko cono
        }
      }

      source.setData(zone);
    };

    if (map.getSource('selected-highway-zone')) updateHwZone();
    else map.once('load', updateHwZone);
  }, [selectedHighwayRef, highwayZones, currentArea]);

  // Predogled radarja (krog okoli selectedPoint + presek z currentArea)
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
    const hwVis = tool === 'HIGHWAY' ? 'visible' : 'none';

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

    if (map.getLayer('highways-lines-layer')) {
      map.setLayoutProperty('highways-lines-layer', 'visibility', hwVis);
      map.setLayoutProperty('selected-highway-zone-fill', 'visibility', hwVis);
      map.setLayoutProperty('selected-highway-zone-outline', 'visibility', hwVis);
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
        area: currentStep.area,
        minElev: nextMin === -Infinity ? null : nextMin,
        maxElev: nextMax === Infinity ? null : nextMax,
      },
    ]);
  };

  const handleUndo = () => {
    if (history.length > 1) {
      setHistory((prev) => prev.slice(0, -1));
    }
  };

  const handleReset = async () => {
    if (confirm('Ponastavim celotno igro (območje Slovenije, cerkve, vprašanja IN čas)?')) {
      localStorage.removeItem('seeker_filter_history_v2');
      localStorage.removeItem('seeker_asked_questions');
      localStorage.removeItem('seeker_timer_state');
      setTimerResetKey((k) => k + 1);
      setAskedIds([]);
      const sloArea = await loadSloveniaBounds().catch(() => createInitialBounds());
      setHistory([{ area: sloArea, minElev: null, maxElev: null }]);
    }
  };

  const handleAskQuestion = (q: SeekerQuestion) => {
    if (askedIds.includes(q.id)) return;
    setAskedIds((prev) => [...prev, q.id]);

    if (q.radarRadiusKm !== undefined) {
      setRadiusKm(q.radarRadiusKm);
      setTool('RADAR');
      setTab('MAP');
    } else if (q.id === 'match_region') {
      setTool('REGION');
      setTab('MAP');
    } else if (q.id === 'match_muni') {
      setTool('MUNICIPALITY');
      setTab('MAP');
    } else if (q.id === 'meas_elev') {
      setTool('ELEVATION');
      setTab('MAP');
    }
  };

  const handleUnaskQuestion = (id: string) => {
    setAskedIds((prev) => prev.filter((item) => item !== id));
  };

  return (
    <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* Zgornji lebdeči HUD (2 pregledni vrstici) */}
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
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', lineHeight: 1.2 }}>
              <span style={{ fontSize: '0.98rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: '#34d399' }}>
                {areaSqKm.toLocaleString('sl-SI')} <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>km²</span>
              </span>
              {churches && (
                <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#fda4af', fontVariantNumeric: 'tabular-nums' }}>
                  ⛪ {validChurchCount.toLocaleString('sl-SI')}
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

        {/* 2. vrstica: Akcijski gumbi (Vprašanja, Cerkve, Razveljavi, Reset) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            onClick={() => setTab(tab === 'MAP' ? 'QUESTIONS' : 'MAP')}
            className="btn"
            style={{
              flex: 1,
              padding: '8px 12px',
              borderRadius: '11px',
              background: tab === 'QUESTIONS' ? 'var(--warning)' : 'var(--accent-seeker)',
              color: tab === 'QUESTIONS' ? '#090d16' : '#fff',
              fontSize: '0.82rem',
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
                    padding: '2px 7px',
                    borderRadius: '8px',
                    fontSize: '0.74rem',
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
              <button
                onClick={() => setShowChurches((v) => !v)}
                className="btn btn-ghost"
                title="Prikaži ali skrij cerkve"
                style={{
                  padding: '8px 10px',
                  borderRadius: '11px',
                  background: showChurches ? 'rgba(244, 63, 94, 0.18)' : undefined,
                  borderColor: showChurches ? 'rgba(244, 63, 94, 0.45)' : undefined,
                  color: showChurches ? '#fda4af' : 'var(--text-secondary)',
                }}
              >
                ⛪
              </button>
              <button
                onClick={handleUndo}
                disabled={history.length <= 1}
                className="btn btn-ghost"
                title="Razveljavi zadnji filter"
                style={{ padding: '8px 11px', borderRadius: '11px' }}
              >
                ↩
              </button>
              <button
                onClick={handleReset}
                className="btn btn-ghost"
                title="Ponastavi celotno igro"
                style={{ padding: '8px 11px', borderRadius: '11px', color: '#fca5a5', borderColor: 'rgba(239, 68, 68, 0.25)' }}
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
          {/* Preklopnik orodij */}
          <div style={{ display: 'flex', gap: '3px', background: 'rgba(0,0,0,0.35)', padding: '4px', borderRadius: '13px' }}>
            {[
              { id: 'RADAR', label: 'Radar', activeBg: 'var(--accent-seeker)', activeColor: '#fff' },
              { id: 'REGION', label: 'Regije', activeBg: '#a855f7', activeColor: '#fff' },
              { id: 'MUNICIPALITY', label: 'Občine', activeBg: '#f59e0b', activeColor: '#090d16' },
              { id: 'HIGHWAY', label: 'AC/HC', activeBg: '#0ea5e9', activeColor: '#fff' },
              { id: 'ELEVATION', label: 'Višina', activeBg: '#06b6d4', activeColor: '#090d16' },
            ].map((item) => {
              const isActive = tool === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTool(item.id as typeof tool)}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '7px 3px',
                    borderRadius: '9px',
                    fontSize: '0.73rem',
                    fontWeight: 700,
                    background: isActive ? item.activeBg : 'transparent',
                    color: isActive ? item.activeColor : 'var(--text-secondary)',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {item.label}
                </button>
              );
            })}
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
                    {loadingElev ? 'MERIM VIŠINO...' : 'REFERENČNA VIŠINA CERKVE'}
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
                  disabled={!churches}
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
                  disabled={!churches}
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