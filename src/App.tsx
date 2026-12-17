import { useState } from 'react';
import { SeekerMap } from './seeker/SeekerMap';
import { HiderDeck } from './hider/HiderDeck';
import { RulesView } from './rules/RulesView';

type AppTab = 'SEEKER' | 'HIDER' | 'RULES';

export function App() {
  const [tab, setTab] = useState<AppTab>('SEEKER');

  const dotColor =
    tab === 'SEEKER'
      ? 'var(--accent-seeker)'
      : tab === 'HIDER'
        ? 'var(--accent-hider)'
        : '#38bdf8';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100dvh', background: 'var(--bg-base)' }}>
      {/* Zgornja vrstica z logotipom igre in preklopnikom */}
      <header
        style={{
          padding: '10px 14px',
          background: '#0c1220',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          zIndex: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div
            style={{
              width: '10px',
              height: '10px',
              borderRadius: '50%',
              background: dotColor,
              boxShadow: `0 0 12px ${dotColor}`,
            }}
          />
          <span style={{ fontWeight: 800, fontSize: '0.95rem', letterSpacing: '0.04em' }}>
            HIDE<span style={{ color: '#64748b' }}>+</span>SEEK{' '}
            <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>SLO</span>
          </span>
        </div>

        {/* Pill preklopnik */}
        <div
          style={{
            display: 'flex',
            background: '#151e32',
            padding: '4px',
            borderRadius: '14px',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <button
            onClick={() => setTab('SEEKER')}
            className="btn"
            style={{
              padding: '6px 12px',
              borderRadius: '10px',
              fontSize: '0.82rem',
              background: tab === 'SEEKER' ? 'var(--accent-seeker)' : 'transparent',
              color: tab === 'SEEKER' ? '#fff' : 'var(--text-secondary)',
              boxShadow: tab === 'SEEKER' ? '0 4px 12px var(--accent-seeker-glow)' : 'none',
            }}
          >
            Seeker
          </button>
          <button
            onClick={() => setTab('HIDER')}
            className="btn"
            style={{
              padding: '6px 12px',
              borderRadius: '10px',
              fontSize: '0.82rem',
              background: tab === 'HIDER' ? 'var(--accent-hider)' : 'transparent',
              color: tab === 'HIDER' ? '#fff' : 'var(--text-secondary)',
              boxShadow: tab === 'HIDER' ? '0 4px 12px var(--accent-hider-glow)' : 'none',
            }}
          >
            Hider
          </button>
          <button
            onClick={() => setTab('RULES')}
            className="btn"
            style={{
              padding: '6px 12px',
              borderRadius: '10px',
              fontSize: '0.82rem',
              background: tab === 'RULES' ? '#0284c7' : 'transparent',
              color: tab === 'RULES' ? '#fff' : 'var(--text-secondary)',
              boxShadow: tab === 'RULES' ? '0 4px 12px rgba(2, 132, 199, 0.4)' : 'none',
            }}
          >
            Pravila
          </button>
        </div>
      </header>

      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'relative' }}>
        <div style={{ display: tab === 'SEEKER' ? 'flex' : 'none', flex: 1, flexDirection: 'column', minHeight: 0, width: '100%', height: '100%' }}>
          <SeekerMap />
        </div>
        {tab === 'HIDER' && <HiderDeck />}
        {tab === 'RULES' && <RulesView />}
      </main>
    </div>
  );
}

export default App;
