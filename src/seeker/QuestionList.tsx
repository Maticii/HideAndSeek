import { useState } from 'react';
import {
  CATEGORY_LABELS,
  SEEKER_QUESTIONS,
  type QuestionCategory,
  type SeekerQuestion,
} from './questions';

interface QuestionListProps {
  askedIds: string[];
  onAskQuestion: (question: SeekerQuestion) => void;
  onUnaskQuestion: (id: string) => void;
}

const CATEGORIES: QuestionCategory[] = [
  'RADAR',
  'THERMOMETER',
  'MATCHING',
  'MEASURING',
  'PHOTO',
];

const CAT_COLORS: Record<QuestionCategory, string> = {
  RADAR: '#3b82f6',
  THERMOMETER: '#f97316',
  MATCHING: '#10b981',
  MEASURING: '#a855f7',
  PHOTO: '#ec4899',
};

export function QuestionList({
  askedIds,
  onAskQuestion,
  onUnaskQuestion,
}: QuestionListProps) {
  const [selectedCategory, setSelectedCategory] = useState<QuestionCategory | 'ALL'>('ALL');

  const filteredQuestions =
    selectedCategory === 'ALL'
      ? SEEKER_QUESTIONS
      : SEEKER_QUESTIONS.filter((q) => q.category === selectedCategory);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--bg-base)' }}>
      {/* Filter čipi */}
      <div
        className="no-scrollbar"
        style={{
          display: 'flex',
          gap: '8px',
          padding: '12px 14px',
          overflowX: 'auto',
          borderBottom: '1px solid var(--border-subtle)',
          flexShrink: 0,
        }}
      >
        <button
          onClick={() => setSelectedCategory('ALL')}
          className="btn"
          style={{
            padding: '7px 14px',
            borderRadius: '20px',
            fontSize: '0.8rem',
            whiteSpace: 'nowrap',
            background: selectedCategory === 'ALL' ? '#f8fafc' : 'var(--bg-card)',
            color: selectedCategory === 'ALL' ? '#090d16' : 'var(--text-secondary)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          Vsa ({SEEKER_QUESTIONS.length})
        </button>
        {CATEGORIES.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className="btn"
              style={{
                padding: '7px 14px',
                borderRadius: '20px',
                fontSize: '0.8rem',
                whiteSpace: 'nowrap',
                background: active ? CAT_COLORS[cat] : 'var(--bg-card)',
                color: active ? '#fff' : 'var(--text-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              {CATEGORY_LABELS[cat].split(' ')[0]}
            </button>
          );
        })}
      </div>

      {/* Seznam kartic vprašanj */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {filteredQuestions.map((q) => {
          const isAsked = askedIds.includes(q.id);
          const accent = CAT_COLORS[q.category];

          return (
            <div
              key={q.id}
              onClick={() => !isAsked && onAskQuestion(q)}
              style={{
                padding: '14px 16px',
                borderRadius: '16px',
                background: isAsked ? 'rgba(19, 27, 46, 0.45)' : 'var(--bg-card)',
                border: isAsked ? '1px solid var(--border-subtle)' : `1px solid ${accent}44`,
                opacity: isAsked ? 0.55 : 1,
                cursor: isAsked ? 'default' : 'pointer',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
                transition: 'all 0.15s ease',
              }}
            >
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      letterSpacing: '0.05em',
                      padding: '2px 8px',
                      borderRadius: '6px',
                      background: isAsked ? 'rgba(255,255,255,0.06)' : `${accent}22`,
                      color: isAsked ? 'var(--text-secondary)' : accent,
                    }}
                  >
                    {q.category}
                  </span>
                  <span style={{ fontSize: '0.75rem', color: '#fbbf24', fontWeight: 600 }}>
                    {q.hiderDrawReward}
                  </span>
                </div>

                <div
                  style={{
                    fontWeight: 700,
                    fontSize: '0.98rem',
                    textDecoration: isAsked ? 'line-through' : 'none',
                    color: isAsked ? 'var(--text-secondary)' : 'var(--text-primary)',
                  }}
                >
                  {q.title}
                </div>
                <div style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', marginTop: '3px', lineHeight: 1.4 }}>
                  {q.detail}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px' }}>
                {isAsked ? (
                  <>
                    <span
                      style={{
                        background: 'rgba(16, 185, 129, 0.18)',
                        color: '#34d399',
                        border: '1px solid rgba(16, 185, 129, 0.35)',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        padding: '4px 9px',
                        borderRadius: '8px',
                      }}
                    >
                      Vprašano ✓
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onUnaskQuestion(q.id);
                      }}
                      className="btn btn-ghost"
                      style={{ fontSize: '0.7rem', padding: '3px 8px', borderRadius: '6px' }}
                    >
                      Odkleni
                    </button>
                  </>
                ) : (
                  <span
                    style={{
                      background: accent,
                      color: '#fff',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      padding: '7px 12px',
                      borderRadius: '10px',
                    }}
                  >
                    Vprašaj
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}