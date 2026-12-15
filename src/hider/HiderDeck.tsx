import { useState, useEffect } from 'react';
import * as turf from '@turf/turf';

interface Card {
  id: string;
  title: string;
  type: 'TIME' | 'CURSE' | 'POWERUP';
  badge: string;
  description: string;
  weight: number;
}

interface HandCard extends Card {
  instanceId: string;
}

interface HideoutCenter {
  id: string;
  name: string;
  elev: number;
  kind: 'church' | 'pgd';
  coords: [number, number];
}

const CARD_POOL: Card[] = [
  { id: 't5', title: '+5 minut', type: 'TIME', badge: 'ČASOVNI BONUS', description: 'Dodaj 5 minut k svojemu končnemu času skrivanja.', weight: 10 },
  { id: 't10', title: '+10 minut', type: 'TIME', badge: 'ČASOVNI BONUS', description: 'Dodaj 10 minut k svojemu končnemu času skrivanja.', weight: 6 },
  { id: 't20', title: '+20 minut', type: 'TIME', badge: 'REDKI BONUS', description: 'Dodaj 20 minut k svojemu končnemu času skrivanja.', weight: 2 },
  { id: 'veto', title: 'Veto vprašanja', type: 'POWERUP', badge: 'MOČ', description: 'Zavrni zadnje vprašanje seekerjev brez odgovora. Vprašanje je porabljeno.', weight: 4 },
  { id: 'dup', title: 'Podvoji karto', type: 'POWERUP', badge: 'MOČ', description: 'Ustvari kopijo poljubne druge karte, ki jo imaš trenutno v roki.', weight: 3 },
  { id: 'c_walk', title: 'Brez teka', type: 'CURSE', badge: 'PREKLETSTVO', description: 'Seekerji naslednjih 15 minut ne smejo teči.', weight: 3 },
  { id: 'c_photo', title: 'Skupinski selfie', type: 'CURSE', badge: 'PREKLETSTVO', description: 'Seekerji morajo pred naslednjim vprašanjem poslati skupinski selfie.', weight: 4 },
];

const MAX_HAND = 6;
const ZONE_RADII_M = [250, 500, 1000];

const CARD_STYLES: Record<Card['type'], { gradient: string; accent: string; glow: string }> = {
  TIME: {
    gradient: 'linear-gradient(145deg, #172554 0%, #0f172a 100%)',
    accent: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.25)',
  },
  CURSE: {
    gradient: 'linear-gradient(145deg, #3b0764 0%, #130b24 100%)',
    accent: '#c084fc',
    glow: 'rgba(192, 132, 252, 0.25)',
  },
  POWERUP: {
    gradient: 'linear-gradient(145deg, #451a03 0%, #18120b 100%)',
    accent: '#fbbf24',
    glow: 'rgba(251, 191, 36, 0.25)',
  },
};

export function HiderDeck() {
  const [hand, setHand] = useState<HandCard[]>(() => {
    const saved = localStorage.getItem('hider_hand_cards');
    return saved ? JSON.parse(saved) : [];
  });

  const [allCenters, setAllCenters] = useState<HideoutCenter[]>([]);
  const [lockedCenter, setLockedCenter] = useState<HideoutCenter | null>(() => {
    const saved = localStorage.getItem('hider_locked_center');
    return saved ? JSON.parse(saved) : null;
  });
  const [zoneRadiusM, setZoneRadiusM] = useState<number>(() => {
    const saved = localStorage.getItem('hider_zone_radius_m');
    return saved ? Number(saved) : 500;
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [nearbyCenters, setNearbyCenters] = useState<Array<HideoutCenter & { distM: number }>>([]);
  const [currentDistM, setCurrentDistM] = useState<number | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  useEffect(() => {
    localStorage.setItem('hider_hand_cards', JSON.stringify(hand));
  }, [hand]);

  useEffect(() => {
    if (lockedCenter) {
      localStorage.setItem('hider_locked_center', JSON.stringify(lockedCenter));
    } else {
      localStorage.removeItem('hider_locked_center');
    }
  }, [lockedCenter]);

  useEffect(() => {
    localStorage.setItem('hider_zone_radius_m', String(zoneRadiusM));
  }, [zoneRadiusM]);

  useEffect(() => {
    Promise.all([
      fetch('./data/churches.geojson?v=4').then((r) => r.json()).catch(() => ({ features: [] })),
      fetch('./data/fire_stations.geojson?v=4').then((r) => r.json()).catch(() => ({ features: [] })),
    ]).then(([churchesData, pgdData]) => {
      const parsed: HideoutCenter[] = [];

      (churchesData.features ?? []).forEach((f: GeoJSON.Feature<GeoJSON.Point>, idx: number) => {
        if (!f.geometry?.coordinates) return;
        parsed.push({
          id: `ch_${idx}`,
          name: String(f.properties?.name || 'Cerkev'),
          elev: Number(f.properties?.elev ?? 0),
          kind: 'church',
          coords: [f.geometry.coordinates[0], f.geometry.coordinates[1]],
        });
      });

      (pgdData.features ?? []).forEach((f: GeoJSON.Feature<GeoJSON.Point>, idx: number) => {
        if (!f.geometry?.coordinates) return;
        parsed.push({
          id: String(f.properties?.id || `pgd_${idx}`),
          name: String(f.properties?.name || 'Gasilski dom (PGD)'),
          elev: Number(f.properties?.elev ?? 0),
          kind: 'pgd',
          coords: [f.geometry.coordinates[0], f.geometry.coordinates[1]],
        });
      });

      setAllCenters(parsed);
    });
  }, []);

  const handleFindNearbyOrCheckGps = () => {
    if (!navigator.geolocation) {
      alert('Brskalnik ne podpira GPS lokacije.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const userCoords: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        const userPt = turf.point(userCoords);

        if (lockedCenter) {
          const distKm = turf.distance(userPt, turf.point(lockedCenter.coords), { units: 'kilometers' });
          setCurrentDistM(Math.round(distKm * 1000));
        }

        const nearest = allCenters
          .map((c) => {
            const dKm = turf.distance(userPt, turf.point(c.coords), { units: 'kilometers' });
            return { ...c, distM: Math.round(dKm * 1000) };
          })
          .sort((a, b) => a.distM - b.distM)
          .slice(0, 6);

        setNearbyCenters(nearest);
        setGpsLoading(false);
      },
      () => {
        setGpsLoading(false);
        alert('Dostop do GPS lokacije ni bil odobren.');
      },
      { enableHighAccuracy: true }
    );
  };

  const searchResults =
    searchQuery.trim().length >= 2
      ? allCenters
          .filter((c) => c.name.toLowerCase().includes(searchQuery.trim().toLowerCase()))
          .slice(0, 6)
      : [];

  const drawCard = () => {
    if (hand.length >= MAX_HAND) return;

    const totalWeight = CARD_POOL.reduce((acc, c) => acc + c.weight, 0);
    let r = Math.random() * totalWeight;
    let chosen = CARD_POOL[0];

    for (const card of CARD_POOL) {
      if (r < card.weight) {
        chosen = card;
        break;
      }
      r -= card.weight;
    }

    setHand((prev) => [...prev, { ...chosen, instanceId: crypto.randomUUID() }]);
  };

  const removeCard = (instanceId: string) => {
    setHand((prev) => prev.filter((c) => c.instanceId !== instanceId));
  };

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '16px', maxWidth: '680px', width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Sekcija 1: Hiding cona (Cerkev ali PGD) */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '18px',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 700, letterSpacing: '0.06em' }}>
              SREDIŠČE HIDING CONE (⛪ / 🚒)
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Zakleni cerkev ali PGD, okoli katerega se skrivaš.
            </div>
          </div>

          <button
            onClick={handleFindNearbyOrCheckGps}
            disabled={gpsLoading || allCenters.length === 0}
            className="btn btn-ghost"
            style={{ fontSize: '0.78rem', padding: '8px 11px', borderRadius: '11px', borderColor: 'rgba(168, 85, 247, 0.45)', color: '#d8b4fe' }}
          >
            {gpsLoading ? 'Iščem...' : lockedCenter ? '📍 Preveri GPS' : '📍 Najbližji objekti'}
          </button>
        </div>

        {lockedCenter ? (
          <div
            style={{
              background: lockedCenter.kind === 'pgd' ? 'rgba(2, 132, 199, 0.14)' : 'rgba(244, 63, 94, 0.14)',
              border: `1px solid ${lockedCenter.kind === 'pgd' ? 'rgba(56, 189, 248, 0.4)' : 'rgba(251, 113, 133, 0.4)'}`,
              borderRadius: '14px',
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
              <div>
                <span
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    letterSpacing: '0.06em',
                    padding: '2px 7px',
                    borderRadius: '6px',
                    background: lockedCenter.kind === 'pgd' ? 'rgba(2, 132, 199, 0.3)' : 'rgba(244, 63, 94, 0.3)',
                    color: lockedCenter.kind === 'pgd' ? '#7dd3fc' : '#fda4af',
                  }}
                >
                  {lockedCenter.kind === 'pgd' ? '🚒 GASILSKI DOM (PGD)' : '⛪ CERKEV'}
                </span>
                <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#fff', marginTop: '5px' }}>
                  {lockedCenter.name}
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  Nadmorska višina: <strong style={{ color: '#e2e8f0' }}>{lockedCenter.elev} m</strong> ·{' '}
                  {lockedCenter.coords[1].toFixed(4)}° N, {lockedCenter.coords[0].toFixed(4)}° E
                </div>
              </div>

              <button
                onClick={() => {
                  setLockedCenter(null);
                  setCurrentDistM(null);
                }}
                className="btn btn-ghost"
                style={{ fontSize: '0.74rem', padding: '6px 9px', borderRadius: '9px' }}
              >
                Odkleni
              </button>
            </div>

            {/* Izbira dovoljenega radija cone + prikaz oddaljenosti */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', paddingTop: '6px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Radij cone:</span>
                {ZONE_RADII_M.map((r) => (
                  <button
                    key={r}
                    onClick={() => setZoneRadiusM(r)}
                    className="btn"
                    style={{
                      padding: '4px 8px',
                      borderRadius: '7px',
                      fontSize: '0.74rem',
                      background: zoneRadiusM === r ? 'rgba(168, 85, 247, 0.35)' : 'rgba(255,255,255,0.06)',
                      color: zoneRadiusM === r ? '#e9d5ff' : 'var(--text-secondary)',
                    }}
                  >
                    {r} m
                  </button>
                ))}
              </div>

              {currentDistM !== null && (
                <div
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 800,
                    color: currentDistM <= zoneRadiusM ? '#34d399' : '#f87171',
                  }}
                >
                  {currentDistM <= zoneRadiusM
                    ? `✓ Znotraj cone (${currentDistM} m / ${zoneRadiusM} m)`
                    : `⚠ Izven cone! (${currentDistM} m / ${zoneRadiusM} m)`}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <input
              type="text"
              placeholder="Išči cerkev ali PGD po imenu (npr. PGD Celje, Sv. Jakob)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                background: 'rgba(0,0,0,0.35)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '11px',
                padding: '9px 12px',
                color: 'white',
                fontSize: '0.85rem',
                outline: 'none',
              }}
            />

            {(searchResults.length > 0 || nearbyCenters.length > 0) && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                {(searchResults.length > 0 ? searchResults : nearbyCenters).map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      setLockedCenter(item);
                      setCurrentDistM('distM' in item ? (item as { distM: number }).distM : null);
                      setSearchQuery('');
                    }}
                    className="btn"
                    style={{
                      justifyContent: 'space-between',
                      padding: '8px 11px',
                      borderRadius: '10px',
                      background: 'rgba(255,255,255,0.05)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                      fontSize: '0.82rem',
                      textAlign: 'left',
                    }}
                  >
                    <span>
                      {item.kind === 'pgd' ? '🚒' : '⛪'} <strong>{item.name}</strong>{' '}
                      <span style={{ color: 'var(--text-secondary)', fontSize: '0.76rem' }}>({item.elev} m)</span>
                    </span>
                    <span style={{ fontSize: '0.74rem', color: '#c084fc', fontWeight: 700 }}>
                      {'distM' in item ? `${(item as { distM: number }).distM} m · ` : ''}Zakleni →
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Sekcija 2: Karte v roki */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '18px',
          padding: '16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
        }}
      >
        <div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 700, letterSpacing: '0.05em' }}>
            KARTE V ROKI
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px' }}>
            {Array.from({ length: MAX_HAND }).map((_, idx) => (
              <span
                key={idx}
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '4px',
                  background: idx < hand.length ? 'var(--accent-hider)' : 'rgba(255,255,255,0.1)',
                  boxShadow: idx < hand.length ? '0 0 8px var(--accent-hider-glow)' : 'none',
                  transition: 'all 0.2s ease',
                }}
              />
            ))}
            <span style={{ marginLeft: '6px', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              {hand.length}/{MAX_HAND}
            </span>
          </div>
        </div>

        <button
          onClick={drawCard}
          disabled={hand.length >= MAX_HAND}
          className="btn"
          style={{
            padding: '12px 18px',
            background: hand.length >= MAX_HAND ? '#1e293b' : 'linear-gradient(135deg, #a855f7, #7e22ce)',
            color: 'white',
            boxShadow: hand.length >= MAX_HAND ? 'none' : '0 6px 20px var(--accent-hider-glow)',
          }}
        >
          + Povleci karto
        </button>
      </div>

      {/* Mreža kart v roki */}
      {hand.length === 0 ? (
        <div
          style={{
            border: '2px dashed var(--border-subtle)',
            borderRadius: '20px',
            padding: '40px 20px',
            textAlign: 'center',
            color: 'var(--text-secondary)',
          }}
        >
          <div style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px' }}>
            Tvoja roka je prazna
          </div>
          <div style={{ fontSize: '0.85rem' }}>
            Ko Seekerji zastavijo vprašanje, pritisni &quot;Povleci karto&quot;.
          </div>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
            gap: '14px',
          }}
        >
          {hand.map((card) => {
            const theme = CARD_STYLES[card.type];
            return (
              <div
                key={card.instanceId}
                style={{
                  background: theme.gradient,
                  border: `1px solid ${theme.accent}44`,
                  boxShadow: `0 10px 25px -8px ${theme.glow}`,
                  borderRadius: '18px',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  minHeight: '165px',
                  gap: '14px',
                }}
              >
                <div>
                  <span
                    style={{
                      display: 'inline-block',
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      letterSpacing: '0.07em',
                      color: theme.accent,
                      background: `${theme.accent}18`,
                      padding: '3px 8px',
                      borderRadius: '6px',
                      marginBottom: '8px',
                    }}
                  >
                    {card.badge}
                  </span>
                  <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#fff', marginBottom: '6px' }}>
                    {card.title}
                  </div>
                  <div style={{ fontSize: '0.85rem', color: '#cbd5e1', lineHeight: 1.45 }}>
                    {card.description}
                  </div>
                </div>

                <button
                  onClick={() => removeCard(card.instanceId)}
                  className="btn"
                  style={{
                    width: '100%',
                    padding: '9px',
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    color: '#f8fafc',
                    fontSize: '0.82rem',
                  }}
                >
                  Uporabi / Zavrzi
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
