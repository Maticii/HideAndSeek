import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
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
  applyElevationFilter,
  fetchElevationAtPoint,
  loadElevationGrid,
  estimateElevationFromGrid,
  type ElevationGridData,
} from '../geo/elevation';
import { QuestionList } from './QuestionList';
import { SEEKER_QUESTIONS, type SeekerQuestion } from './questions';

const QUICK_RADII = [0.5, 1, 3, 5, 10, 25, 50];

export function SeekerMap() {
  const mapContainer = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);

  const [tab, setTab] = useState<'MAP' | 'QUESTIONS'>('MAP');
  const [tool, setTool] = useState<'RADAR' | 'REGION' | 'MUNICIPALITY' | 'ELEVATION'>('RADAR');

  const [history, setHistory] = useState<PlayableArea[]>(() => {
    const saved = localStorage.getItem('seeker_area_history');
    return saved ? JSON.parse(saved) : [];
  });

  const [askedIds, setAskedIds] = useState<string[]>(() => {
    const saved = localStorage.getItem('seeker_asked_questions');
    return saved ? JSON.parse(saved) : [];
  });

  const [selectedPoint, setSelectedPoint] = useState<[number, number] | null>(null);
  const [radiusKm, setRadiusKm] = useState<number>(10);

  // Občine
  const [municipalities, setMunicipalities] = useState<MunicipalitiesCollection | null>(null);
  const [selectedMuni, setSelectedMuni] = useState<MunicipalityFeature | null>(null);

  // Regije
  const [regions, setRegions] = useState<RegionsCollection | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<RegionFeature | null>(null);

  // Nadmorska višina
  const [elevGrid, setElevGrid] = useState<ElevationGridData | null>(null);
  const [elevationMeters, setElevationMeters] = useState<number>(300);
  const [loadingElev, setLoadingElev] = useState<boolean>(false);

  const currentArea = history[history.length - 1] ?? null;

  useEffect(() => {
    if (history.length === 0) {
      loadSloveniaBounds()
        .then((sloArea) => setHistory([sloArea ?? createInitialBounds()]))
        .catch(() => setHistory([createInitialBounds()]));
    }
  }, []);

  useEffect(() => {
    loadMunicipalities()
      .then((data) => setMunicipalities(data))
      .catch((err) => console.error('Občine niso naložene:', err));

    loadRegions()
      .then((data) => setRegions(data))
      .catch((err) => console.error('Regije niso naložene:', err));

    loadElevationGrid()
      .then((data) => setElevGrid(data))
      .catch((err) => console.error('Višinska mreža ni naložena:', err));
  }, []);

  useEffect(() => {
    if (history.length > 0) {
      localStorage.setItem('seeker_area_history', JSON.stringify(history));
    }
  }, [history]);

  useEffect(() => {
    localStorage.setItem('seeker_asked_questions', JSON.stringify(askedIds));
  }, [askedIds]);

  // Ob kliku na zemljevid posodobi občino, regijo in nadmorsko višino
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

    if (selectedPoint) {
      // 1. Takojšnja offline ocena iz naložene mreže (0 ms)
      if (elevGrid) {
        setElevationMeters(estimateElevationFromGrid(elevGrid, selectedPoint));
      }
      // 2. Natančna dopolnitev prek API-ja
      setLoadingElev(true);
      fetchElevationAtPoint(selectedPoint, elevGrid)
        .then((m) => setElevationMeters(m))
        .catch(() => {})
        .finally(() => setLoadingElev(false));
    }
  }, [selectedPoint, municipalities, regions, elevGrid]);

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

      // Sloj za regije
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

      // Sloj za občine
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

    if (map.isStyleLoaded()) updateSource();
    else map.once('load', updateSource);
  }, [currentArea]);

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
    };

    if (map.isStyleLoaded()) updateGrids();
    else map.once('load', updateGrids);
  }, [municipalities, regions]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const source = map.getSource('selected-municipality') as maplibregl.GeoJSONSource | undefined;
    source?.setData(selectedMuni ?? { type: 'FeatureCollection', features: [] });
  }, [selectedMuni]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const source = map.getSource('selected-region') as maplibregl.GeoJSONSource | undefined;
    source?.setData(selectedRegion ?? { type: 'FeatureCollection', features: [] });
  }, [selectedRegion]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const muniVis = tool === 'MUNICIPALITY' ? 'visible' : 'none';
    const regVis = tool === 'REGION' ? 'visible' : 'none';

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
          const elev = await fetchElevationAtPoint(coords);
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
    if (!selectedPoint) {
      alert('Najprej tapni na zemljevid, da označiš središče radarja.');
      return;
    }
    const nextArea = applyRadar(currentArea, selectedPoint, radiusKm, isInside);
    setHistory((prev) => [...prev, nextArea]);
  };

  const handleApplyRegion = (isSame: boolean) => {
    if (!selectedRegion) {
      alert('Najprej tapni na želeno regijo na zemljevidu.');
      return;
    }
    const nextArea = applyRegionFilter(currentArea, selectedRegion, isSame);
    setHistory((prev) => [...prev, nextArea]);
  };

  const handleApplyMunicipality = (isSame: boolean) => {
    if (!selectedMuni) {
      alert('Najprej tapni na želeno občino na zemljevidu.');
      return;
    }
    const nextArea = applyMunicipalityFilter(currentArea, selectedMuni, isSame);
    setHistory((prev) => [...prev, nextArea]);
  };

  const handleApplyElevation = (isHigher: boolean) => {
    if (!elevGrid) {
      alert('Višinska mreža še ni naložena.');
      return;
    }
    const nextArea = applyElevationFilter(currentArea, elevGrid, elevationMeters, isHigher);
    setHistory((prev) => [...prev, nextArea]);
  };

  const handleUndo = () => {
    if (history.length > 1) {
      setHistory((prev) => prev.slice(0, -1));
    }
  };

  const handleReset = async () => {
    if (confirm('Ponastavim celotno igro (območje Slovenije IN vsa vprašanja)?')) {
      localStorage.removeItem('seeker_area_history');
      localStorage.removeItem('seeker_asked_questions');
      setAskedIds([]);
      const sloArea = await loadSloveniaBounds().catch(() => createInitialBounds());
      setHistory([sloArea]);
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
      {/* Zgornji lebdeči HUD */}
      <div
        className="glass-panel"
        style={{
          position: tab === 'MAP' ? 'absolute' : 'relative',
          top: tab === 'MAP' ? '12px' : '0',
          left: tab === 'MAP' ? '12px' : '0',
          right: tab === 'MAP' ? '12px' : '0',
          zIndex: 15,
          borderRadius: tab === 'MAP' ? '16px' : '0',
          padding: '10px 14px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '8px',
        }}
      >
        <div>
          <div style={{ fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)', fontWeight: 700 }}>
            Možno območje
          </div>
          <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#34d399' }}>
            {getAreaSqKm(currentArea).toLocaleString('sl-SI')} <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>km²</span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            onClick={() => setTab(tab === 'MAP' ? 'QUESTIONS' : 'MAP')}
            className="btn"
            style={{
              padding: '8px 12px',
              background: tab === 'QUESTIONS' ? 'var(--warning)' : 'var(--accent-seeker)',
              color: tab === 'QUESTIONS' ? '#090d16' : '#fff',
              fontSize: '0.82rem',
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
                    fontSize: '0.75rem',
                  }}
                >
                  {askedIds.length}/{SEEKER_QUESTIONS.length}
                </span>
              </>
            ) : (
              '← Zemljevid'
            )}
          </button>

          {tab === 'MAP' && (
            <>
              <button onClick={handleUndo} disabled={history.length <= 1} className="btn btn-ghost" title="Razveljavi">
                ↩
              </button>
              <button onClick={handleReset} className="btn btn-ghost" title="Ponastavi igro">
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
            borderRadius: '18px',
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          {/* Preklopnik orodij: Radar | Regije | Občine | Višina */}
          <div style={{ display: 'flex', gap: '4px', background: 'rgba(0,0,0,0.3)', padding: '4px', borderRadius: '12px' }}>
            <button
              onClick={() => setTool('RADAR')}
              className="btn"
              style={{
                flex: 1,
                padding: '6px 4px',
                borderRadius: '9px',
                fontSize: '0.75rem',
                background: tool === 'RADAR' ? 'var(--accent-seeker)' : 'transparent',
                color: tool === 'RADAR' ? '#fff' : 'var(--text-secondary)',
              }}
            >
              Radar
            </button>
            <button
              onClick={() => setTool('REGION')}
              className="btn"
              style={{
                flex: 1,
                padding: '6px 4px',
                borderRadius: '9px',
                fontSize: '0.75rem',
                background: tool === 'REGION' ? '#a855f7' : 'transparent',
                color: tool === 'REGION' ? '#fff' : 'var(--text-secondary)',
              }}
            >
              Regije
            </button>
            <button
              onClick={() => setTool('MUNICIPALITY')}
              className="btn"
              style={{
                flex: 1,
                padding: '6px 4px',
                borderRadius: '9px',
                fontSize: '0.75rem',
                background: tool === 'MUNICIPALITY' ? '#f59e0b' : 'transparent',
                color: tool === 'MUNICIPALITY' ? '#090d16' : 'var(--text-secondary)',
              }}
            >
              Občine
            </button>
            <button
              onClick={() => setTool('ELEVATION')}
              className="btn"
              style={{
                flex: 1,
                padding: '6px 4px',
                borderRadius: '9px',
                fontSize: '0.75rem',
                background: tool === 'ELEVATION' ? '#06b6d4' : 'transparent',
                color: tool === 'ELEVATION' ? '#090d16' : 'var(--text-secondary)',
              }}
            >
              Višina
            </button>
          </div>

          {tool === 'RADAR' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span
                    style={{
                      width: '8px',
                      height: '8px',
                      borderRadius: '50%',
                      background: selectedPoint ? '#ef4444' : '#64748b',
                    }}
                  />
                  <span style={{ fontSize: '0.8rem', color: selectedPoint ? 'var(--text-primary)' : 'var(--text-secondary)', fontWeight: 500 }}>
                    {selectedPoint
                      ? `${selectedPoint[1].toFixed(4)}° N, ${selectedPoint[0].toFixed(4)}° E`
                      : 'Tapni na zemljevid za središče'}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'rgba(0,0,0,0.35)', padding: '4px 8px', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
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
                      fontWeight: 700,
                      fontSize: '0.9rem',
                      textAlign: 'right',
                      outline: 'none',
                    }}
                  />
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>km</span>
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
                        background: active ? 'rgba(59, 130, 246, 0.25)' : 'rgba(255,255,255,0.05)',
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
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: 'white',
                    boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)',
                  }}
                >
                  Znotraj (Hit)
                </button>
                <button
                  onClick={() => handleApplyRadar(false)}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                    color: 'white',
                    boxShadow: '0 4px 14px rgba(239, 68, 68, 0.35)',
                  }}
                >
                  Zunaj (Miss)
                </button>
              </div>
            </>
          )}

          {tool === 'REGION' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 2px' }}>
                <div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                    IZBRANA STATISTIČNA REGIJA
                  </div>
                  <div style={{ fontSize: '1rem', fontWeight: 800, color: selectedRegion ? '#c084fc' : 'var(--text-secondary)' }}>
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
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: 'white',
                    boxShadow: selectedRegion ? '0 4px 14px rgba(16, 185, 129, 0.35)' : 'none',
                  }}
                >
                  Ista regija (Obdrži)
                </button>
                <button
                  onClick={() => handleApplyRegion(false)}
                  disabled={!selectedRegion}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                    color: 'white',
                    boxShadow: selectedRegion ? '0 4px 14px rgba(239, 68, 68, 0.35)' : 'none',
                  }}
                >
                  Druga regija (Izloči)
                </button>
              </div>
            </>
          )}

          {tool === 'MUNICIPALITY' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 2px' }}>
                <div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                    IZBRANA OBČINA
                  </div>
                  <div style={{ fontSize: '1rem', fontWeight: 800, color: selectedMuni ? '#fbbf24' : 'var(--text-secondary)' }}>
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
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: 'white',
                    boxShadow: selectedMuni ? '0 4px 14px rgba(16, 185, 129, 0.35)' : 'none',
                  }}
                >
                  Ista občina (Obdrži)
                </button>
                <button
                  onClick={() => handleApplyMunicipality(false)}
                  disabled={!selectedMuni}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                    color: 'white',
                    boxShadow: selectedMuni ? '0 4px 14px rgba(239, 68, 68, 0.35)' : 'none',
                  }}
                >
                  Druga občina (Izloči)
                </button>
              </div>
            </>
          )}

          {tool === 'ELEVATION' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                    {loadingElev ? 'MERIM VIŠINO...' : 'REFERENČNA NADMORSKA VIŠINA'}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                    <input
                      type="number"
                      step="10"
                      value={elevationMeters}
                      onChange={(e) => setElevationMeters(Number(e.target.value))}
                      style={{
                        width: '72px',
                        background: 'rgba(0,0,0,0.35)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '8px',
                        padding: '4px 8px',
                        color: '#22d3ee',
                        fontWeight: 800,
                        fontSize: '1rem',
                        outline: 'none',
                      }}
                    />
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>m n. v.</span>
                  </div>
                </div>

                <button
                  onClick={handleUseMyGpsElevation}
                  className="btn btn-ghost"
                  style={{ fontSize: '0.78rem', padding: '8px 10px', borderColor: '#06b6d455', color: '#22d3ee' }}
                >
                  📍 Moja višina
                </button>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => handleApplyElevation(true)}
                  disabled={!elevGrid}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: 'white',
                    boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)',
                  }}
                >
                  Hider je VIŠJE (≥ {elevationMeters} m)
                </button>
                <button
                  onClick={() => handleApplyElevation(false)}
                  disabled={!elevGrid}
                  className="btn"
                  style={{
                    flex: 1,
                    padding: '11px',
                    background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                    color: 'white',
                    boxShadow: '0 4px 14px rgba(239, 68, 68, 0.35)',
                  }}
                >
                  Hider je NIŽJE (≤ {elevationMeters} m)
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