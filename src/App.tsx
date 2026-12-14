import { useState } from 'react';
import { SeekerMap } from './seeker/SeekerMap';
import { HiderDeck } from './hider/HiderDeck';

export function App() {
  const [role, setRole] = useState<'SEEKER' | 'HIDER'>('SEEKER');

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
          gap: '12px',
          zIndex: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div
            style={{
              width: '10px',
              height: '10px',
              borderRadius: '50%',
              background: role === 'SEEKER' ? 'var(--accent-seeker)' : 'var(--accent-hider)',
              boxShadow: `0 0 12px ${role === 'SEEKER' ? 'var(--accent-seeker)' : 'var(--accent-hider)'}`,
            }}
          />
          <span style={{ fontWeight: 800, fontSize: '0.95rem', letterSpacing: '0.04em' }}>
            HIDE<span style={{ color: '#64748b' }}>+</span>SEEK <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>SLO</span>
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
            onClick={() => setRole('SEEKER')}
            className="btn"
            style={{
              padding: '6px 14px',
              borderRadius: '10px',
              fontSize: '0.82rem',
              background: role === 'SEEKER' ? 'var(--accent-seeker)' : 'transparent',
              color: role === 'SEEKER' ? '#fff' : 'var(--text-secondary)',
              boxShadow: role === 'SEEKER' ? '0 4px 12px var(--accent-seeker-glow)' : 'none',
            }}
          >
            Seeker
          </button>
          <button
            onClick={() => setRole('HIDER')}
            className="btn"
            style={{
              padding: '6px 14px',
              borderRadius: '10px',
              fontSize: '0.82rem',
              background: role === 'HIDER' ? 'var(--accent-hider)' : 'transparent',
              color: role === 'HIDER' ? '#fff' : 'var(--text-secondary)',
              boxShadow: role === 'HIDER' ? '0 4px 12px var(--accent-hider-glow)' : 'none',
            }}
          >
            Hider
          </button>
        </div>
      </header>

      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'relative' }}>
        {role === 'SEEKER' ? <SeekerMap /> : <HiderDeck />}
      </main>
    </div>
  );
}

export default App;