import { useEffect, useState } from 'react';

interface TimerState {
  isRunning: boolean;
  startTime: number | null;
  accumulatedMs: number;
}

const STORAGE_KEY = 'seeker_timer_state';

function loadInitialState(): TimerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as TimerState;
  } catch {
    // ignoriraj
  }
  return { isRunning: false, startTime: null, accumulatedMs: 0 };
}

function formatDuration(totalMs: number): string {
  const totalSeconds = Math.floor(totalMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function SeekTimer() {
  const [timer, setTimer] = useState<TimerState>(loadInitialState);
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(timer));
  }, [timer]);

  useEffect(() => {
    if (!timer.isRunning) return;

    const interval = setInterval(() => setNow(Date.now()), 250);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [timer.isRunning]);

  const elapsedMs =
    timer.accumulatedMs + (timer.isRunning && timer.startTime ? Math.max(0, now - timer.startTime) : 0);

  const handleToggle = () => {
    const currentNow = Date.now();
    setNow(currentNow);

    if (timer.isRunning) {
      const added = timer.startTime ? Math.max(0, currentNow - timer.startTime) : 0;
      setTimer({
        isRunning: false,
        startTime: null,
        accumulatedMs: timer.accumulatedMs + added,
      });
    } else {
      setTimer({
        isRunning: true,
        startTime: currentNow,
        accumulatedMs: timer.accumulatedMs,
      });
    }
  };

  const handleReset = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (elapsedMs === 0) return;
    if (confirm('Ponastavim čas iskanja na 00:00:00?')) {
      setTimer({ isRunning: false, startTime: null, accumulatedMs: 0 });
      setNow(Date.now());
    }
  };

  return (
    <div
      onClick={handleToggle}
      title={timer.isRunning ? 'Klikni za pavzo' : 'Klikni za začetek merjenja časa'}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '6px 10px',
        borderRadius: '12px',
        background: timer.isRunning
          ? 'linear-gradient(135deg, rgba(59, 130, 246, 0.22), rgba(37, 99, 235, 0.12))'
          : 'rgba(255, 255, 255, 0.05)',
        border: timer.isRunning
          ? '1px solid rgba(96, 165, 250, 0.55)'
          : '1px solid rgba(255, 255, 255, 0.1)',
        cursor: 'pointer',
        userSelect: 'none',
        transition: 'all 0.15s ease',
      }}
    >
      <span
        style={{
          width: '8px',
          height: '8px',
          borderRadius: '50%',
          background: timer.isRunning ? '#60a5fa' : elapsedMs > 0 ? '#f59e0b' : '#64748b',
          boxShadow: timer.isRunning ? '0 0 10px #3b82f6' : 'none',
          flexShrink: 0,
        }}
      />

      <div>
        <div
          style={{
            fontSize: '0.6rem',
            textTransform: 'uppercase',
            letterSpacing: '0.07em',
            color: timer.isRunning ? '#93c5fd' : 'var(--text-secondary)',
            fontWeight: 700,
            lineHeight: 1.1,
          }}
        >
          {timer.isRunning ? 'Iskanje teče' : elapsedMs > 0 ? 'Pavza' : 'Začni čas'}
        </div>
        <div
          style={{
            fontSize: '0.98rem',
            fontWeight: 800,
            fontVariantNumeric: 'tabular-nums',
            color: timer.isRunning ? '#ffffff' : 'var(--text-primary)',
            lineHeight: 1.2,
          }}
        >
          {formatDuration(elapsedMs)}
        </div>
      </div>

      {elapsedMs > 0 && (
        <button
          onClick={handleReset}
          title="Ponastavi čas"
          style={{
            marginLeft: '2px',
            background: 'rgba(0, 0, 0, 0.35)',
            border: '1px solid rgba(255,255,255,0.08)',
            color: 'var(--text-secondary)',
            borderRadius: '7px',
            padding: '3px 6px',
            fontSize: '0.72rem',
            cursor: 'pointer',
          }}
        >
          ↺
        </button>
      )}
    </div>
  );
}