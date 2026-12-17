import { useState, useEffect, useMemo } from 'react';
import * as turf from '@turf/turf';
import {
  CARD_POOL,
  CHALLENGE_POOL,
  HIDER_GAME_CONFIG,
  type ChallengeDifficulty,
  type HiderCardDefinition,
  type HiderChallengeDefinition,
} from './cardsAndChallenges';
import { CATEGORY_LABELS, SEEKER_QUESTIONS, type QuestionCategory } from '../seeker/questions';

interface HandCard extends HiderCardDefinition {
  instanceId: string;
}

interface ActiveChallenge extends HiderChallengeDefinition {
  instanceId: string;
}

interface HideoutCenter {
  id: string;
  name: string;
  elev: number;
  kind: 'church' | 'pgd';
  coords: [number, number];
}

const ZONE_RADII_M = [250, 500, 1000];

const CARD_STYLES: Record<HiderCardDefinition['type'], { gradient: string; accent: string; glow: string }> = {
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

const DIFFICULTY_BADGE: Record<ChallengeDifficulty, { label: string; color: string; bg: string }> = {
  EASY: { label: 'LAHEK', color: '#34d399', bg: 'rgba(16, 185, 129, 0.18)' },
  MEDIUM: { label: 'SREDNJI', color: '#fbbf24', bg: 'rgba(245, 158, 11, 0.18)' },
  HARD: { label: 'TEŽEK', color: '#f87171', bg: 'rgba(239, 68, 68, 0.18)' },
};

function weightedPick<T extends { weight: number }>(items: T[]): T {
  const totalWeight = items.reduce((acc, item) => acc + item.weight, 0);
  let r = Math.random() * totalWeight;
  for (const item of items) {
    if (r < item.weight) return item;
    r -= item.weight;
  }
  return items[0];
}

function drawUniqueChallenge(excludeIds: Set<string>): ActiveChallenge {
  const candidates = CHALLENGE_POOL.filter((c) => !excludeIds.has(c.id));
  const pool = candidates.length > 0 ? candidates : CHALLENGE_POOL;
  const picked = weightedPick(pool);
  return { ...picked, instanceId: crypto.randomUUID() };
}

function drawCandidateCards(count: number, currentHand: HandCard[]): HiderCardDefinition[] {
  const countsInHand = new Map<string, number>();
  for (const c of currentHand) {
    countsInHand.set(c.id, (countsInHand.get(c.id) ?? 0) + 1);
  }

  const drawn: HiderCardDefinition[] = [];
  for (let i = 0; i < count; i++) {
    const available = CARD_POOL.filter((def) => {
      if (!def.maxCopiesInDeck) return true;
      const inHand = countsInHand.get(def.id) ?? 0;
      const inDrawn = drawn.filter((d) => d.id === def.id).length;
      return inHand + inDrawn < def.maxCopiesInDeck;
    });
    const pool = available.length > 0 ? available : CARD_POOL;
    drawn.push(weightedPick(pool));
  }
  return drawn;
}

export function HiderDeck() {
  const [points, setPoints] = useState<number>(() => {
    const saved = localStorage.getItem('hider_points_v1');
    return saved ? Number(saved) : 0;
  });

  const [maxHand, setMaxHand] = useState<number>(() => {
    const saved = localStorage.getItem('hider_max_hand_v1');
    return saved ? Number(saved) : HIDER_GAME_CONFIG.initialMaxHand;
  });

  const [hand, setHand] = useState<HandCard[]>(() => {
    const saved = localStorage.getItem('hider_hand_cards_v2');
    return saved ? JSON.parse(saved) : [];
  });

  const [challenges, setChallenges] = useState<ActiveChallenge[]>(() => {
    const saved = localStorage.getItem('hider_active_challenges_v1');
    if (saved) return JSON.parse(saved);
    const initial: ActiveChallenge[] = [];
    const used = new Set<string>();
    for (let i = 0; i < HIDER_GAME_CONFIG.activeChallengesCount; i++) {
      const ch = drawUniqueChallenge(used);
      used.add(ch.id);
      initial.push(ch);
    }
    return initial;
  });

  // Izbirnik za "Draw X, Keep 1"
  const [draftChoices, setDraftChoices] = useState<HiderCardDefinition[] | null>(null);

  // Modal / stanje za posebne učinke kart
  const [duplicatingCardInstanceId, setDuplicatingCardInstanceId] = useState<string | null>(null);
  const [randomQCategory, setRandomQCategory] = useState<QuestionCategory>('RADAR');
  const [randomQResult, setRandomQResult] = useState<string | null>(null);
  const [showRandomQPicker, setShowRandomQPicker] = useState<boolean>(false);
  const [lastActivatedBanner, setLastActivatedBanner] = useState<string | null>(null);

  // Hiding cona (Cerkev / PGD)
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
    localStorage.setItem('hider_points_v1', String(points));
  }, [points]);

  useEffect(() => {
    localStorage.setItem('hider_max_hand_v1', String(maxHand));
  }, [maxHand]);

  useEffect(() => {
    localStorage.setItem('hider_hand_cards_v2', JSON.stringify(hand));
  }, [hand]);

  useEffect(() => {
    localStorage.setItem('hider_active_challenges_v1', JSON.stringify(challenges));
  }, [challenges]);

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
      fetch('./data/churches.geojson?v=6').then((r) => r.json()).catch(() => ({ features: [] })),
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

  const totalTimeBonus = useMemo(
    () => hand.reduce((sum, c) => sum + (c.timeBonusMinutes ?? 0), 0),
    [hand]
  );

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

  // Izzivi: opravi ali zamenjaj
  const handleCompleteChallenge = (challenge: ActiveChallenge) => {
    setPoints((p) => p + challenge.points);
    setChallenges((prev) => {
      const used = new Set(prev.map((c) => c.id));
      const replacement = drawUniqueChallenge(used);
      return prev.map((c) => (c.instanceId === challenge.instanceId ? replacement : c));
    });
  };

  const handleRerollChallenge = (challenge: ActiveChallenge) => {
    const cost = HIDER_GAME_CONFIG.rerollChallengeCost;
    if (points < cost) return;
    setPoints((p) => p - cost);
    setChallenges((prev) => {
      const used = new Set(prev.map((c) => c.id));
      const replacement = drawUniqueChallenge(used);
      return prev.map((c) => (c.instanceId === challenge.instanceId ? replacement : c));
    });
  };

  // Vlečenje kart
  const handleQuickDrawOne = () => {
    if (hand.length >= maxHand) return;
    const [picked] = drawCandidateCards(1, hand);
    if (!picked) return;
    setHand((prev) => [...prev, { ...picked, instanceId: crypto.randomUUID() }]);
  };

  const handleStartDraft = (count: 2 | 3) => {
    if (hand.length >= maxHand) return;
    setDraftChoices(drawCandidateCards(count, hand));
  };

  const handleKeepDraftCard = (card: HiderCardDefinition) => {
    if (hand.length < maxHand) {
      setHand((prev) => [...prev, { ...card, instanceId: crypto.randomUUID() }]);
    }
    setDraftChoices(null);
  };

  // Aktivacija karte za točke
  const handleActivateCard = (card: HandCard) => {
    if (points < card.cost) return;

    if (card.effect === 'DUPLICATE_CARD') {
      const otherCards = hand.filter((c) => c.instanceId !== card.instanceId);
      if (otherCards.length === 0) {
        alert('V roki nimaš nobene druge karte, ki bi jo lahko podvojil.');
        return;
      }
      setDuplicatingCardInstanceId(card.instanceId);
      return;
    }

    if (card.effect === 'EXPAND_HAND') {
      if (maxHand >= HIDER_GAME_CONFIG.absoluteMaxHand) {
        alert(`Dosegel si največjo dovoljeno velikost roke (${HIDER_GAME_CONFIG.absoluteMaxHand}).`);
        return;
      }
      setMaxHand((m) => Math.min(HIDER_GAME_CONFIG.absoluteMaxHand, m + 1));
    }

    if (card.effect === 'EXPAND_ZONE') {
      setZoneRadiusM((r) => r + HIDER_GAME_CONFIG.zoneExpandStepMeters);
    }

    if (card.effect === 'RANDOMIZE_QUESTION') {
      setShowRandomQPicker(true);
      setRandomQResult(null);
    }

    setPoints((p) => p - card.cost);
    setHand((prev) => prev.filter((c) => c.instanceId !== card.instanceId));
    setLastActivatedBanner(`Aktivirano: ${card.title} (-${card.cost} 🪙)`);
  };

  const handleConfirmDuplicate = (targetCard: HandCard) => {
    const dupCard = hand.find((c) => c.instanceId === duplicatingCardInstanceId);
    if (!dupCard || points < dupCard.cost) {
      setDuplicatingCardInstanceId(null);
      return;
    }

    setPoints((p) => p - dupCard.cost);
    setHand((prev) => {
      const withoutDup = prev.filter((c) => c.instanceId !== dupCard.instanceId);
      return [...withoutDup, { ...targetCard, instanceId: crypto.randomUUID() }];
    });
    setLastActivatedBanner(`Podvojena karta: ${targetCard.title} (-${dupCard.cost} 🪙)`);
    setDuplicatingCardInstanceId(null);
  };

  const handlePickRandomQuestion = (cat: QuestionCategory) => {
    const pool = SEEKER_QUESTIONS.filter((q) => q.category === cat);
    if (pool.length === 0) return;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    setRandomQResult(`${picked.title}: ${picked.detail}`);
  };

  const removeCard = (instanceId: string) => {
    setHand((prev) => prev.filter((c) => c.instanceId !== instanceId));
  };

  const handleResetHider = () => {
    if (!confirm('Ponastavim Hider stanje (točke, karte v roki, izzive in zaklenjeno cono)?')) return;
    setPoints(0);
    setMaxHand(HIDER_GAME_CONFIG.initialMaxHand);
    setHand([]);
    setLockedCenter(null);
    setZoneRadiusM(500);
    setCurrentDistM(null);
    setLastActivatedBanner(null);
    const initial: ActiveChallenge[] = [];
    const used = new Set<string>();
    for (let i = 0; i < HIDER_GAME_CONFIG.activeChallengesCount; i++) {
      const ch = drawUniqueChallenge(used);
      used.add(ch.id);
      initial.push(ch);
    }
    setChallenges(initial);
  };

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '14px', maxWidth: '680px', width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* Zgornji HUD: Točke + Časovni bonus + Reset */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '18px',
          padding: '12px 14px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '10px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              padding: '6px 12px',
              borderRadius: '12px',
              background: 'rgba(251, 191, 36, 0.14)',
              border: '1px solid rgba(251, 191, 36, 0.35)',
            }}
          >
            <div style={{ fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.07em', color: '#fde68a' }}>
              TOČKE ZA KARTE
            </div>
            <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#fbbf24', fontVariantNumeric: 'tabular-nums' }}>
              🪙 {points}
            </div>
          </div>

          <div
            style={{
              padding: '6px 12px',
              borderRadius: '12px',
              background: 'rgba(56, 189, 248, 0.12)',
              border: '1px solid rgba(56, 189, 248, 0.3)',
            }}
          >
            <div style={{ fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.07em', color: '#bae6fd' }}>
              BONUS ČAS V ROKI
            </div>
            <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#38bdf8', fontVariantNumeric: 'tabular-nums' }}>
              +{totalTimeBonus} min
            </div>
          </div>
        </div>

        <button
          onClick={handleResetHider}
          className="btn btn-ghost"
          style={{ padding: '8px 11px', borderRadius: '11px', fontSize: '0.78rem', color: '#fca5a5', borderColor: 'rgba(239, 68, 68, 0.25)' }}
        >
          Reset
        </button>
      </div>

      {/* Obvestilo ob zadnji aktivirani karti */}
      {lastActivatedBanner && (
        <div
          style={{
            background: 'rgba(168, 85, 247, 0.18)',
            border: '1px solid rgba(168, 85, 247, 0.45)',
            borderRadius: '13px',
            padding: '10px 12px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.84rem',
            color: '#f3e8ff',
            fontWeight: 700,
          }}
        >
          <span>✨ {lastActivatedBanner}</span>
          <button
            onClick={() => setLastActivatedBanner(null)}
            className="btn btn-ghost"
            style={{ padding: '3px 8px', fontSize: '0.75rem' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Orodje za "Naključno vprašanje" */}
      {showRandomQPicker && (
        <div
          style={{
            background: 'linear-gradient(145deg, #2e1065 0%, #0f172a 100%)',
            border: '1px solid rgba(192, 132, 252, 0.5)',
            borderRadius: '16px',
            padding: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ color: '#e9d5ff', fontSize: '0.9rem' }}>🎲 Žreb nadomestnega vprašanja</strong>
            <button onClick={() => setShowRandomQPicker(false)} className="btn btn-ghost" style={{ padding: '4px 8px', fontSize: '0.75rem' }}>
              Zapri
            </button>
          </div>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {(Object.keys(CATEGORY_LABELS) as QuestionCategory[]).map((cat) => (
              <button
                key={cat}
                onClick={() => {
                  setRandomQCategory(cat);
                  handlePickRandomQuestion(cat);
                }}
                className="btn"
                style={{
                  padding: '6px 10px',
                  borderRadius: '9px',
                  fontSize: '0.76rem',
                  background: randomQCategory === cat && randomQResult ? '#9333ea' : 'rgba(255,255,255,0.08)',
                  color: '#fff',
                }}
              >
                {cat}
              </button>
            ))}
          </div>
          {randomQResult && (
            <div style={{ background: 'rgba(0,0,0,0.35)', padding: '10px', borderRadius: '10px', fontSize: '0.84rem', color: '#f8fafc' }}>
              {randomQResult}
            </div>
          )}
        </div>
      )}

      {/* Izbirnik za "Podvoji karto" */}
      {duplicatingCardInstanceId && (
        <div
          style={{
            background: 'linear-gradient(145deg, #451a03 0%, #0f172a 100%)',
            border: '1px solid rgba(251, 191, 36, 0.55)',
            borderRadius: '16px',
            padding: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ color: '#fde68a', fontSize: '0.9rem' }}>Izberi karto v roki, ki jo želiš podvojiti:</strong>
            <button onClick={() => setDuplicatingCardInstanceId(null)} className="btn btn-ghost" style={{ padding: '4px 8px', fontSize: '0.75rem' }}>
              Prekliči
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {hand
              .filter((c) => c.instanceId !== duplicatingCardInstanceId)
              .map((c) => (
                <button
                  key={c.instanceId}
                  onClick={() => handleConfirmDuplicate(c)}
                  className="btn"
                  style={{
                    justifyContent: 'space-between',
                    padding: '9px 12px',
                    borderRadius: '10px',
                    background: 'rgba(255,255,255,0.08)',
                    color: '#fff',
                    fontSize: '0.84rem',
                  }}
                >
                  <span>{c.title}</span>
                  <span style={{ color: '#fbbf24', fontSize: '0.76rem' }}>Podvoji →</span>
                </button>
              ))}
          </div>
        </div>
      )}

      {/* Sekcija 1: HIDER CHALLENGES DECK (Zbiraj točke) */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '18px',
          padding: '14px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: '0.72rem', color: '#fde68a', fontWeight: 800, letterSpacing: '0.06em' }}>
              HIDER IZZIVI (ZBERI TOČKE)
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Opravi izziv v coni in pridobi 🪙 za aktivacijo kart.
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {challenges.map((ch) => {
            const diff = DIFFICULTY_BADGE[ch.difficulty];
            const canReroll = points >= HIDER_GAME_CONFIG.rerollChallengeCost;
            return (
              <div
                key={ch.instanceId}
                style={{
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '14px',
                  padding: '11px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontSize: '0.64rem',
                        fontWeight: 800,
                        padding: '2px 7px',
                        borderRadius: '6px',
                        color: diff.color,
                        background: diff.bg,
                      }}
                    >
                      {diff.label}
                    </span>
                    <strong style={{ fontSize: '0.94rem', color: '#fff' }}>{ch.title}</strong>
                  </div>

                  <span
                    style={{
                      fontSize: '0.84rem',
                      fontWeight: 900,
                      color: '#fbbf24',
                      background: 'rgba(251, 191, 36, 0.14)',
                      padding: '3px 8px',
                      borderRadius: '8px',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    +{ch.points} 🪙
                  </span>
                </div>

                <div style={{ fontSize: '0.81rem', color: '#cbd5e1', lineHeight: 1.4 }}>{ch.description}</div>

                <div style={{ display: 'flex', gap: '7px' }}>
                  <button
                    onClick={() => handleCompleteChallenge(ch)}
                    className="btn"
                    style={{
                      flex: 1,
                      padding: '8px 10px',
                      borderRadius: '10px',
                      background: 'linear-gradient(135deg, #10b981, #059669)',
                      color: '#fff',
                      fontSize: '0.8rem',
                    }}
                  >
                    ✓ Opravljen (+{ch.points} 🪙)
                  </button>
                  <button
                    onClick={() => handleRerollChallenge(ch)}
                    disabled={!canReroll}
                    className="btn btn-ghost"
                    title={`Zamenjaj izziv za ${HIDER_GAME_CONFIG.rerollChallengeCost} točk`}
                    style={{
                      padding: '8px 10px',
                      borderRadius: '10px',
                      fontSize: '0.76rem',
                      opacity: canReroll ? 1 : 0.45,
                    }}
                  >
                    ↻ -{HIDER_GAME_CONFIG.rerollChallengeCost} 🪙
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Sekcija 2: KARTE V ROKI + VLEČENJE NAGRAD */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '18px',
          padding: '14px',
          display: 'flex',
          flexDirection: 'column',
          gap: '11px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 700, letterSpacing: '0.05em' }}>
              KARTE V ROKI ({hand.length}/{maxHand})
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginTop: '5px' }}>
              {Array.from({ length: maxHand }).map((_, idx) => (
                <span
                  key={idx}
                  style={{
                    width: '12px',
                    height: '12px',
                    borderRadius: '4px',
                    background: idx < hand.length ? 'var(--accent-hider)' : 'rgba(255,255,255,0.1)',
                    boxShadow: idx < hand.length ? '0 0 8px var(--accent-hider-glow)' : 'none',
                  }}
                />
              ))}
            </div>
          </div>

          {/* Gumbi za vlečenje kart ob vprašanjih */}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              onClick={handleQuickDrawOne}
              disabled={hand.length >= maxHand}
              className="btn btn-ghost"
              style={{ padding: '8px 10px', borderRadius: '10px', fontSize: '0.76rem' }}
            >
              +1 karta
            </button>
            <button
              onClick={() => handleStartDraft(2)}
              disabled={hand.length >= maxHand}
              className="btn"
              style={{
                padding: '8px 11px',
                borderRadius: '10px',
                fontSize: '0.76rem',
                background: hand.length >= maxHand ? '#1e293b' : 'linear-gradient(135deg, #a855f7, #7e22ce)',
                color: '#fff',
              }}
            >
              Draw 2, Keep 1
            </button>
            <button
              onClick={() => handleStartDraft(3)}
              disabled={hand.length >= maxHand}
              className="btn"
              style={{
                padding: '8px 11px',
                borderRadius: '10px',
                fontSize: '0.76rem',
                background: hand.length >= maxHand ? '#1e293b' : 'linear-gradient(135deg, #9333ea, #6b21a8)',
                color: '#fff',
              }}
            >
              Draw 3, Keep 1
            </button>
          </div>
        </div>

        {/* Izbirnik Draw X Keep 1 */}
        {draftChoices && (
          <div
            style={{
              background: 'rgba(168, 85, 247, 0.12)',
              border: '1px solid rgba(168, 85, 247, 0.45)',
              borderRadius: '14px',
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '9px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#e9d5ff' }}>
                Izberi 1 karto, ki jo obdržiš (ostale gredo nazaj v kupček):
              </span>
              <button onClick={() => setDraftChoices(null)} className="btn btn-ghost" style={{ padding: '3px 8px', fontSize: '0.72rem' }}>
                ✕
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px' }}>
              {draftChoices.map((choice, idx) => {
                const theme = CARD_STYLES[choice.type];
                return (
                  <button
                    key={`${choice.id}_${idx}`}
                    onClick={() => handleKeepDraftCard(choice)}
                    style={{
                      background: theme.gradient,
                      border: `1px solid ${theme.accent}66`,
                      borderRadius: '12px',
                      padding: '10px',
                      textAlign: 'left',
                      color: '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '6px',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                        <span style={{ fontSize: '0.62rem', fontWeight: 800, color: theme.accent }}>{choice.badge}</span>
                        <span style={{ fontSize: '0.72rem', fontWeight: 800, color: choice.cost > 0 ? '#fbbf24' : '#38bdf8' }}>
                          {choice.cost > 0 ? `🪙 ${choice.cost}` : 'Pasivno'}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.92rem', fontWeight: 800 }}>{choice.title}</div>
                      <div style={{ fontSize: '0.75rem', color: '#cbd5e1', marginTop: '3px', lineHeight: 1.35 }}>
                        {choice.description}
                      </div>
                    </div>
                    <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#34d399', marginTop: '4px' }}>
                      ✓ Obdrži to karto
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Mreža kart v roki */}
        {hand.length === 0 ? (
          <div
            style={{
              border: '2px dashed var(--border-subtle)',
              borderRadius: '16px',
              padding: '28px 16px',
              textAlign: 'center',
              color: 'var(--text-secondary)',
            }}
          >
            <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '3px' }}>
              Tvoja roka je prazna
            </div>
            <div style={{ fontSize: '0.8rem' }}>
              Ko Seekerji zastavijo vprašanje, izberi Draw 2 Keep 1 ali Draw 3 Keep 1.
            </div>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
              gap: '12px',
            }}
          >
            {hand.map((card) => {
              const theme = CARD_STYLES[card.type];
              const isTimeCard = card.type === 'TIME';
              const canAfford = points >= card.cost;

              return (
                <div
                  key={card.instanceId}
                  style={{
                    background: theme.gradient,
                    border: `1px solid ${theme.accent}44`,
                    boxShadow: `0 10px 25px -8px ${theme.glow}`,
                    borderRadius: '16px',
                    padding: '14px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    minHeight: '165px',
                    gap: '12px',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '7px' }}>
                      <span
                        style={{
                          fontSize: '0.64rem',
                          fontWeight: 800,
                          letterSpacing: '0.07em',
                          color: theme.accent,
                          background: `${theme.accent}18`,
                          padding: '3px 7px',
                          borderRadius: '6px',
                        }}
                      >
                        {card.badge}
                      </span>

                      <span
                        style={{
                          fontSize: '0.76rem',
                          fontWeight: 800,
                          color: isTimeCard ? '#38bdf8' : canAfford ? '#fbbf24' : '#94a3b8',
                          background: 'rgba(0,0,0,0.35)',
                          padding: '3px 8px',
                          borderRadius: '7px',
                        }}
                      >
                        {isTimeCard ? 'Pasivno' : `Cena: 🪙 ${card.cost}`}
                      </span>
                    </div>

                    <div style={{ fontSize: '1.12rem', fontWeight: 800, color: '#fff', marginBottom: '5px' }}>
                      {card.title}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: '#cbd5e1', lineHeight: 1.42 }}>
                      {card.description}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '6px' }}>
                    {!isTimeCard && (
                      <button
                        onClick={() => handleActivateCard(card)}
                        disabled={!canAfford}
                        className="btn"
                        style={{
                          flex: 1,
                          padding: '8px 10px',
                          borderRadius: '10px',
                          background: canAfford
                            ? 'linear-gradient(135deg, #f59e0b, #d97706)'
                            : 'rgba(255, 255, 255, 0.06)',
                          color: canAfford ? '#090d16' : '#64748b',
                          fontSize: '0.8rem',
                          fontWeight: 800,
                        }}
                      >
                        {canAfford ? `Aktiviraj (-${card.cost} 🪙)` : `Manjka ${card.cost - points} 🪙`}
                      </button>
                    )}

                    <button
                      onClick={() => removeCard(card.instanceId)}
                      className="btn btn-ghost"
                      title="Zavrzi karto"
                      style={{
                        flex: isTimeCard ? 1 : undefined,
                        padding: '8px 10px',
                        borderRadius: '10px',
                        fontSize: '0.78rem',
                      }}
                    >
                      {isTimeCard ? 'Zavrzi časovni bonus' : '✕'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sekcija 3: SREDIŠČE HIDING CONE (Cerkev / PGD) */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '18px',
          padding: '14px',
          display: 'flex',
          flexDirection: 'column',
          gap: '11px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 700, letterSpacing: '0.06em' }}>
              SREDIŠČE HIDING CONE (⛪ / 🚒)
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Zakleni cerkev ali PGD, okoli katerega se skrivaš.
            </div>
          </div>

          <button
            onClick={handleFindNearbyOrCheckGps}
            disabled={gpsLoading || allCenters.length === 0}
            className="btn btn-ghost"
            style={{ fontSize: '0.76rem', padding: '7px 10px', borderRadius: '10px', borderColor: 'rgba(168, 85, 247, 0.45)', color: '#d8b4fe' }}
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
              gap: '9px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
              <div>
                <span
                  style={{
                    fontSize: '0.66rem',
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
                <div style={{ fontSize: '1.02rem', fontWeight: 800, color: '#fff', marginTop: '4px' }}>
                  {lockedCenter.name}
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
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
                style={{ fontSize: '0.72rem', padding: '5px 9px', borderRadius: '9px' }}
              >
                Odkleni
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', paddingTop: '6px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Radij cone:</span>
                {[...new Set([...ZONE_RADII_M, zoneRadiusM])].sort((a, b) => a - b).map((r) => (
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
                    fontSize: '0.78rem',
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
                fontSize: '0.84rem',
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
                      <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>({item.elev} m)</span>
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
    </div>
  );
}
