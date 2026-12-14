import { useState, useEffect } from 'react';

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

  useEffect(() => {
    localStorage.setItem('hider_hand_cards', JSON.stringify(hand));
  }, [hand]);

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
    <div style={{ flex: 1, overflowY: 'auto', padding: '16px', maxWidth: '680px', width: '100%', margin: '0 auto' }}>
      {/* Zgornja kartica z indikatorjem polnosti roke in gumbom za vlečenje */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '18px',
          padding: '16px',
          marginBottom: '18px',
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
            padding: '48px 20px',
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