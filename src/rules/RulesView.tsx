import { useState } from 'react';
import { CATEGORY_LABELS, SEEKER_QUESTIONS } from '../seeker/questions';
import { HIDER_GAME_CONFIG } from '../hider/cardsAndChallenges';

type RulesSection = 'OVERVIEW' | 'HIDER' | 'SEEKER' | 'ENDGAME';

const SECTION_TABS: Array<{ id: RulesSection; label: string }> = [
  { id: 'OVERVIEW', label: 'Osnova' },
  { id: 'HIDER', label: 'Hider' },
  { id: 'SEEKER', label: 'Seeker' },
  { id: 'ENDGAME', label: 'Endgame' },
];

export function RulesView() {
  const [activeTab, setActiveTab] = useState<RulesSection>('OVERVIEW');

  return (
    <div
      style={{
        flex: 1,
        overflowY: 'auto',
        padding: '14px',
        maxWidth: '680px',
        width: '100%',
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
      }}
    >
      {/* Uvodna kartica */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '18px',
          padding: '15px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <div>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.07em', color: '#38bdf8' }}>
            PRAVILA IGRE · SLOVENIJA
          </div>
          <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#fff', marginTop: '3px' }}>
            Hide + Seek (Jet Lag: SLO izdaja)
          </div>
          <div style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', marginTop: '4px', lineHeight: 1.45 }}>
            Ekipa <strong>Hiderjev</strong> se skrije v izbrano cono okoli cerkve ali gasilskega doma v Sloveniji, ekipa{' '}
            <strong>Seekerjev</strong> pa jo išče s pomočjo vprašanj po SMS-u in prostorskih filtrov na zemljevidu.
            Zmaga ekipa, ki v svoji rundi nabere daljši končni čas skrivanja (osnovni čas + časovni bonusi kart).
          </div>
        </div>

        {/* Podzavihki */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', marginTop: '2px' }}>
          {SECTION_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className="btn"
                style={{
                  padding: '8px 6px',
                  borderRadius: '10px',
                  fontSize: '0.8rem',
                  background: active ? 'rgba(56, 189, 248, 0.2)' : 'rgba(255,255,255,0.05)',
                  border: active ? '1px solid rgba(56, 189, 248, 0.45)' : '1px solid var(--border-subtle)',
                  color: active ? '#e0f2fe' : 'var(--text-secondary)',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Zavihek 1: OSNOVA IN VARNOST */}
      {activeTab === 'OVERVIEW' && (
        <>
          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '18px',
              padding: '15px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div style={{ fontSize: '0.78rem', fontWeight: 800, letterSpacing: '0.05em', color: '#e2e8f0' }}>
              1. POTEK RUNDE
            </div>
            <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '7px', fontSize: '0.84rem', color: '#cbd5e1', lineHeight: 1.45 }}>
              <li>
                <strong>Faza skrivanja (npr. 45–60 min):</strong> Hiderja odpotujeta do izbranega središča – katerekoli{' '}
                <strong>cerkve (⛪)</strong> ali <strong>gasilskega doma / PGD (🚒)</strong> v Sloveniji – in v zavihku{' '}
                <em>Hider</em> zakleneta svojo hiding cono (radij običajno <strong>500 m</strong>).
              </li>
              <li>
                <strong>Faza iskanja:</strong> Ko se čas skrivanja izteče, Seekerja začneta iskanje, Hiderja pa ne smeta več zapustiti svoje hiding cone.
              </li>
              <li>
                <strong>Komunikacija po SMS / sporočilih:</strong> Seekerja zastavita eno vprašanje naenkrat. Hiderja morata odgovoriti iskreno in v razumnem času (npr. do 5 min), nato pa potegneta ustrezno število kart.
              </li>
              <li>
                <strong>Konec runde:</strong> Runda se konča, ko Seekerja najdeta Hiderja (se jim približata na vidno razdaljo / do 10 m) ali ko poteče dogovorjeni maksimalni čas runde. Končni rezultat je <strong>čisti čas skrivanja + vsi časovni bonusi</strong> v Hiderjevi roki.
              </li>
            </ul>
          </div>

          <div
            style={{
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              borderRadius: '18px',
              padding: '15px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ fontSize: '0.78rem', fontWeight: 800, letterSpacing: '0.05em', color: '#fca5a5' }}>
              2. VARNOST IN FER PLEJ NA TERENU
            </div>
            <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.83rem', color: '#fecaca', lineHeight: 1.45 }}>
              <li>
                <strong>Gasilski domovi (PGD):</strong> Strogo prepovedano je parkiranje ali zadrževanje pred garažnimi vrati, na dovozih intervencijskih vozil ali vstop v prostore društva.
              </li>
              <li>
                <strong>Javne površine:</strong> Skrivanje je dovoljeno le na javno dostopnih površinah (ne na zasebnih dvoriščih, gradbiščih ali znotraj zaprtih stavb/cerkva izven odpiralnega časa).
              </li>
              <li>
                <strong>Prometni predpisi:</strong> Vsi izzivi in cursi se izvajajo ob popolnem spoštovanju cestnoprometnih predpisov; voznik med vožnjo ne uporablja telefona.
              </li>
            </ul>
          </div>
        </>
      )}

      {/* Zavihek 2: PRAVILA ZA HIDERJA */}
      {activeTab === 'HIDER' && (
        <>
          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '18px',
              padding: '15px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div style={{ fontSize: '0.78rem', fontWeight: 800, letterSpacing: '0.05em', color: '#d8b4fe' }}>
              HIDING CONA IN GIBANJE
            </div>
            <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '7px', fontSize: '0.84rem', color: '#cbd5e1', lineHeight: 1.45 }}>
              <li>
                Središče cone mora biti uradna cerkev (⛪) ali PGD (🚒) iz baze v aplikaciji.
              </li>
              <li>
                Vsa vprašanja (<em>Radar, Termometer, Občina, Regija, Nadmorska višina ...</em>) se odgovarjajo glede na{' '}
                <strong>trenutno lokacijo Hiderjev</strong> znotraj cone, razen vprašanja{' '}
                <em>Tip središča (Cerkev / PGD)</em>, ki se nanaša na zaklenjeno središče.
              </li>
              <li>
                Dokler Seekerja ne sprožita <strong>Endgame faze</strong> (vstop v cono), se Hiderja lahko prosto premikata kjerkoli znotraj radija svoje hiding cone.
              </li>
            </ul>
          </div>

          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '18px',
              padding: '15px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div style={{ fontSize: '0.78rem', fontWeight: 800, letterSpacing: '0.05em', color: '#fde68a' }}>
              KARTE, TOČKE (🪙) IN IZZIVI
            </div>
            <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '7px', fontSize: '0.84rem', color: '#cbd5e1', lineHeight: 1.45 }}>
              <li>
                <strong>Velikost roke:</strong> Hider ima lahko v roki največ{' '}
                <strong>{HIDER_GAME_CONFIG.initialMaxHand} kart</strong> (z ustreznim powerupom do{' '}
                <strong>{HIDER_GAME_CONFIG.absoluteMaxHand}</strong>). Če je roka polna, mora pred vlečenjem nove karte eno zavreči.
              </li>
              <li>
                <strong>Časovni bonusi (TIME):</strong> Ne stanejo nič točk in veljajo pasivno – vse časovne karte, ki jih imaš v roki ob koncu runde, se prištejejo k tvojemu času.
              </li>
              <li>
                <strong>Zbiraj točke z izzivi:</strong> Za aktivacijo kart <em>Powerup</em> in <em>Curse</em> potrebuješ točke (🪙), ki jih pridobiš z opravljanjem izzivov iz kupčka <strong>Hider izzivi</strong> znotraj svoje cone.
              </li>
              <li>
                <strong>Menjava izziva:</strong> Če je izziv v tvoji coni neizvedljiv, ga lahko zamenjaš za{' '}
                <strong>{HIDER_GAME_CONFIG.rerollChallengeCost} 🪙</strong>.
              </li>
            </ul>
          </div>
        </>
      )}

      {/* Zavihek 3: PRAVILA ZA SEEKERJA IN NAGRADE */}
      {activeTab === 'SEEKER' && (
        <>
          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '18px',
              padding: '15px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div style={{ fontSize: '0.78rem', fontWeight: 800, letterSpacing: '0.05em', color: '#7dd3fc' }}>
              VPRAŠANJA IN NAGRADE ZA HIDERJA
            </div>
            <div style={{ fontSize: '0.83rem', color: '#cbd5e1', lineHeight: 1.45 }}>
              Seekerja lahko naenkrat zastavita samo <strong>eno vprašanje</strong>. Novo vprašanje smeta poslati šele, ko Hiderja odgovorita na prejšnjega (in ko poteče morebitni aktivni <em>Curse</em>).
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', marginTop: '4px' }}>
              {(Object.keys(CATEGORY_LABELS) as Array<keyof typeof CATEGORY_LABELS>).map((cat) => {
                const sample = SEEKER_QUESTIONS.find((q) => q.category === cat);
                return (
                  <div
                    key={cat}
                    style={{
                      background: 'rgba(255,255,255,0.04)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '11px',
                      padding: '9px 11px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#f1f5f9' }}>{CATEGORY_LABELS[cat]}</span>
                    <span
                      style={{
                        fontSize: '0.74rem',
                        fontWeight: 800,
                        color: '#d8b4fe',
                        background: 'rgba(168, 85, 247, 0.18)',
                        padding: '3px 8px',
                        borderRadius: '7px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {sample?.hiderDrawReward ?? 'Draw 2, Keep 1'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '18px',
              padding: '15px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ fontSize: '0.78rem', fontWeight: 800, letterSpacing: '0.05em', color: '#e2e8f0' }}>
              PRAVILA ZA CURSE KARTICE
            </div>
            <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.83rem', color: '#cbd5e1', lineHeight: 1.45 }}>
              <li>
                <strong>Blokada vprašanj:</strong> Dokler Seekerja ne opravita aktivnega terenskega cursa (npr. <em>Lov na traktor</em>, <em>Vislice</em>, <em>Žabica</em>), ne smeta zastaviti novega vprašanja, smeta pa se premikati.
              </li>
              <li>
                <strong>Varovalka (20 min):</strong> Če je terenski curse v trenutni okolici objektivno nemogoč (npr. zaprte pekarne ponoči ali ni vode za žabico), samodejno poteče po <strong>20 minutah</strong>.
              </li>
              <li>
                <strong>Fotografska vprašanja:</strong> Slike morajo biti posnete v živo iz oči Hiderja (brez zooma v daljavo ali skrivanja ključnih elementov z roko).
              </li>
            </ul>
          </div>
        </>
      )}

      {/* Zavihek 4: ENDGAME */}
      {activeTab === 'ENDGAME' && (
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '18px',
            padding: '15px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ fontSize: '0.78rem', fontWeight: 800, letterSpacing: '0.05em', color: '#34d399' }}>
            ENDGAME FAZA (KO SEEKERJA VSTOPITA V CONO)
          </div>
          <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.84rem', color: '#cbd5e1', lineHeight: 1.48 }}>
            <li>
              <strong>Kdaj se začne:</strong> Ko Seekerja fizično vstopita v Hiderjevo hiding cono (npr. znotraj 500 m od cerkve ali PGD-ja), Hiderja sporočita: <em>"Vstopila sta v Endgame!"</em>
            </li>
            <li>
              <strong>Zaklep pozicije (Zamrznitev):</strong> Od tega trenutka naprej se Hiderja <strong>ne smeta več premikati</strong> – ostati morata na svojem končnem skrivališču vse do konca runde (še vedno pa lahko odgovarjata na vprašanja in igrata karte).
            </li>
            <li>
              <strong>Konec skrivanja:</strong> Seekerja morata Hiderja dejansko opaziti in priti do njiju (samo prihod do cerkve ali PGD-ja še ne zaključi igre, če se Hiderja skrivata 300 m stran za gozdnim robom).
            </li>
            <li>
              <strong>Menjava vlog:</strong> Po koncu prve runde ekipi zamenjata vlogi. Zmaga ekipa z daljšim skupnim časom (osnovni čas skrivanja + časovni bonusi kart).
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
