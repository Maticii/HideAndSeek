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
import { QuestionList } from './QuestionList';
import { SEEKER_QUESTIONS, type SeekerQuestion } from './questions';

const QUICK_RADII = [0.5, 1, 3, 5, 10, 25, 50];

export function SeekerMap() {
  const mapContainer = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);

  const [tab, setTab] = useState<'MAP' | 'QUESTIONS'>('MAP');
  const [tool, setTool] = useState<'RADAR' | 'MUNICIPALITY'>('RADAR');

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

  // Stanje za občine
  const [municipalities, setMunicipalities] = useState<MunicipalitiesCollection | null>(null);
  const [selectedMuni, setSelectedMuni] = useState<MunicipalityFeature | null>(null);

  const currentArea = history[history.length - 1] ?? null;

  // Naloži mejo Slovenije ob prvem zagonu
  useEffect(() => {
    if (history.length === 0) {
      loadSloveniaBounds()
        .then((sloArea) => setHistory([sloArea ?? createInitialBounds()]))
        .catch(() => setHistory([createInitialBounds()]));
    }
  }, []);

  // Naloži sloj občin v ozadju
  useEffect(() => {
    loadMunicipalities()
      .then((data) => setMunicipalities(data))
      .catch((err) => console.error('Občine niso naložene:', err));
  }, []);

  useEffect(() => {
    if (history.length > 0) {
      localStorage.setItem('seeker_area_history', JSON.stringify(history));
    }
  }, [history]);

  useEffect(() => {
    localStorage.setItem('seeker_asked_questions', JSON.stringify(askedIds));
  }, [askedIds]);

  // Ko uporabnik klikne novo točko na zemljevidu, poišči tudi ustrezno občino
  useEffect(() => {
    if (selectedPoint && municipalities) {
      const found = findMunicipalityAtPoint(municipalities, selectedPoint);
      setSelectedMuni(found);
    } else {
      setSelectedMuni(null);
    }
  }, [selectedPoint, municipalities]);

  // Inicializacija MapLibre zemljevida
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
      // 1. Sloj za igralno območje (zeleno)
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

      // 2. Sloj za meje vseh občin (viden v načinu MUNICIPALITY)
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

      // 3. Sloj za trenutno izbrano občino (rumeno/oranžna osvetlitev)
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

  // Posodobi sloj možnega območja
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const updateSource = () => {
      const source = map.getSource('playable-area') as maplibregl.GeoJSONSource | undefined;
      if (source) {
        source.setData(currentArea ?? { type: 'FeatureCollection', features: [] });
      }
    };

    if (map.isStyleLoaded()) {
      updateSource();
    } else {
      map.once('load', updateSource);
    }
  }, [currentArea]);

  // Posodobi podatke za mreže občin, ko se naložijo
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !municipalities) return;

    const updateMuniGrid = () => {
      const source = map.getSource('municipalities-grid') as maplibregl.GeoJSONSource | undefined;
      if (source) {
        source.setData(municipalities);
      }
    };

    if (map.isStyleLoaded()) {
      updateMuniGrid();
    } else {
      map.once('load', updateMuniGrid);
    }
  }, [municipalities]);

  // Posodobi osvetlitev izbrane občine
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const source = map.getSource('selected-municipality') as maplibregl.GeoJSONSource | undefined;
    if (source) {
      source.setData(selectedMuni ?? { type: 'FeatureCollection', features: [] });
    }
  }, [selectedMuni]);

  // Prikaži ali skrij sloje občin glede na izbrano orodje (RADAR vs MUNICIPALITY)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const vis = tool === 'MUNICIPALITY' ? 'visible' : 'none';
    if (map.getLayer('municipalities-outline')) {
      map.setLayoutProperty('municipalities-outline', 'visibility', vis);
      map.setLayoutProperty('selected-municipality-fill', 'visibility', vis);
      map.setLayoutProperty('selected-municipality-outline', 'visibility', vis);
    }
  }, [tool]);

  useEffect(() => {
    if (tab === 'MAP' && mapRef.current) {
      mapRef.current.resize();
    }
  }, [tab]);

  const handleApplyRadar = (isInside: boolean) => {
    if (!selectedPoint) {
      alert('Najprej tapni na zemljevid, da označiš središče radarja.');
      return;
    }
    const nextArea = applyRadar(currentArea, selectedPoint, radiusKm, isInside);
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
    } else if (q.id === 'match_muni') {
      setTool('MUNICIPALITY');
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
          {/* Preklopnik orodja: Radar vs. Občine */}
          <div style={{ display: 'flex', gap: '6px', background: 'rgba(0,0,0,0.3)', padding: '4px', borderRadius: '12px' }}>
            <button
              onClick={() => setTool('RADAR')}
              className="btn"
              style={{
                flex: 1,
                padding: '6px',
                borderRadius: '9px',
                fontSize: '0.8rem',
                background: tool === 'RADAR' ? 'var(--accent-seeker)' : 'transparent',
                color: tool === 'RADAR' ? '#fff' : 'var(--text-secondary)',
              }}
            >
              Radar
            </button>
            <button
              onClick={() => setTool('MUNICIPALITY')}
              className="btn"
              style={{
                flex: 1,
                padding: '6px',
                borderRadius: '9px',
                fontSize: '0.8rem',
                background: tool === 'MUNICIPALITY' ? '#f59e0b' : 'transparent',
                color: tool === 'MUNICIPALITY' ? '#090d16' : 'var(--text-secondary)',
              }}
            >
              Občine (212)
            </button>
          </div>

          {tool === 'RADAR' ? (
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
          ) : (
            /* Kontrolniki za OBČINE */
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
                {!municipalities && (
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Nalagam meje...</span>
                )}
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