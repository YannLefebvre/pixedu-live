import { safeHtml } from '../lib/format.js'

// Une liste de propositions, dans l'un des quatre états du parcours :
//   mode 'vote'       : sélection (cases à cocher ou boutons radio)
//   mode 'readonly'   : pas de sélection (phase d'échange, vue animateur)
//   mode 'correction' : verdict par proposition
// `bars` ajoute sous chaque proposition les répartitions salle / groupe.

const VERDICTS = {
  ok:     { icon: '✓', tag: 'Bonne réponse cochée', color: '#69f0ae', bg: 'rgba(105,240,174,0.08)', border: 'rgba(105,240,174,0.45)' },
  missed: { icon: '!', tag: 'Bonne réponse oubliée', color: '#ffd764', bg: 'rgba(255,215,100,0.07)', border: 'rgba(255,215,100,0.45)' },
  wrong:  { icon: '✕', tag: 'Cochée à tort', color: '#ff8a80', bg: 'rgba(255,138,128,0.08)', border: 'rgba(255,138,128,0.45)' },
  fine:   { icon: '–', tag: 'Mauvaise réponse, non cochée', color: '#a09888', bg: 'rgba(255,255,255,0.02)', border: 'rgba(255,255,255,0.1)' },
  good:   { icon: '✓', tag: 'Bonne réponse', color: '#69f0ae', bg: 'rgba(105,240,174,0.08)', border: 'rgba(105,240,174,0.45)' },
  bad:    { icon: '–', tag: 'Mauvaise réponse', color: '#a09888', bg: 'rgba(255,255,255,0.02)', border: 'rgba(255,255,255,0.1)' },
}

function verdictFor(id, bonnes, mine) {
  const isGood = bonnes.includes(id)
  if (!mine) return isGood ? 'good' : 'bad'
  const checked = mine.includes(id)
  if (isGood) return checked ? 'ok' : 'missed'
  return checked ? 'wrong' : 'fine'
}

function Bars({ salle, salleTotal, groupe, groupeTotal }) {
  const p = (n, t) => (t > 0 ? Math.round((Number(n) / t) * 100) : 0)
  const row = (label, value, total, color, suffix) => (
    <>
      <span style={{ fontSize: 10, color: '#a09888' }}>{label}</span>
      <span style={{ height: 6, borderRadius: 4, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
        <span style={{ display: 'block', height: '100%', width: `${p(value, total)}%`, background: color, transition: 'width 0.5s ease' }} />
      </span>
      <span style={{ fontSize: 11, color, textAlign: 'right' }}>{suffix}</span>
    </>
  )
  return (
    <span style={{
      display: 'grid', gridTemplateColumns: '52px minmax(0,1fr) 40px', gap: '5px 8px',
      alignItems: 'center', marginTop: 9, paddingLeft: 32,
    }}>
      {salle !== null && salle !== undefined && row('Salle', salle, salleTotal, '#4fc3f7', `${p(salle, salleTotal)}%`)}
      {groupe !== null && groupe !== undefined && row('Groupe', groupe, groupeTotal, '#ce93d8', `${groupe}/${groupeTotal}`)}
    </span>
  )
}

export default function OptionList({
  question, mode, selected = [], onToggle, disabled = false,
  bars = null, // { key: 'vote1' | 'final', stats }
  mineLabel = null, mine = null, // badge « votre 1er vote » (mode vote / readonly)
  bonnes = null, myFinal = null, // mode correction
}) {
  if (!question) return null
  const multiple = question.type === 'multiple'
  const statsById = Object.fromEntries((bars?.stats?.options ?? []).map((o) => [o.id, o]))
  const salleTotal = bars ? Number(bars.key === 'vote1' ? bars.stats?.nb_vote1_salle : bars.stats?.nb_final_salle) || 0 : 0
  const groupeTotal = bars ? Number(bars.stats?.membres_groupe) || 0 : 0

  return (
    <div role={mode === 'vote' && !multiple ? 'radiogroup' : undefined}
      aria-label="Propositions" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
      {question.propositions.map((p) => {
        const o = statsById[p.id] ?? {}
        const barsEl = bars ? (
          <Bars
            salle={bars.key === 'vote1' ? o.vote1_salle : o.final_salle}
            salleTotal={salleTotal}
            groupe={bars.key === 'vote1' ? o.vote1_groupe : o.final_groupe}
            groupeTotal={groupeTotal}
          />
        ) : null
        const text = (
          <span className="pxe-html" style={{ fontSize: 14, lineHeight: 1.45, color: '#f5efe0', flex: 1, minWidth: 0 }}
            dangerouslySetInnerHTML={{ __html: safeHtml(p.texte_html) }} />
        )
        const badge = mine && mine.includes(p.id) && mineLabel ? (
          <span style={{
            fontSize: 10, fontWeight: 700, color: '#ffd764', background: 'rgba(255,215,100,0.12)',
            padding: '2px 8px', borderRadius: 20, whiteSpace: 'nowrap', alignSelf: 'flex-start',
          }}>{mineLabel}</span>
        ) : null

        if (mode === 'correction') {
          const v = VERDICTS[verdictFor(p.id, bonnes ?? [], myFinal)]
          return (
            <div key={p.id} style={{ padding: '11px 12px', borderRadius: 14, background: v.bg, border: `1px solid ${v.border}` }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                <span aria-hidden="true" style={{
                  width: 22, height: 22, flexShrink: 0, borderRadius: 6, display: 'flex', alignItems: 'center',
                  justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#0f0c29', background: v.color,
                }}>{v.icon}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  {text}
                  <p style={{ margin: '3px 0 0', fontSize: 11, fontWeight: 700, color: v.color }}>{v.tag}</p>
                </div>
              </div>
              {barsEl}
            </div>
          )
        }

        const checked = selected.includes(p.id)
        const boxStyle = {
          display: 'block', padding: '12px 14px', borderRadius: 14,
          cursor: mode === 'vote' && !disabled ? 'pointer' : 'default',
          border: checked ? '2px solid #4fc3f7' : '1px solid rgba(255,255,255,0.12)',
          background: checked ? 'rgba(79,195,247,0.12)' : 'rgba(255,255,255,0.03)',
          opacity: disabled && !checked ? 0.75 : 1,
        }

        if (mode === 'readonly') {
          return (
            <div key={p.id} style={boxStyle}>
              <span style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>{text}{badge}</span>
              {barsEl}
            </div>
          )
        }

        return (
          <label key={p.id} style={boxStyle}>
            <span style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <input
                type={multiple ? 'checkbox' : 'radio'}
                name={`q-${question.id}`}
                checked={checked}
                disabled={disabled}
                onChange={() => onToggle?.(p.id)}
                style={{ width: 20, height: 20, margin: '1px 0 0', flexShrink: 0, accentColor: '#4fc3f7' }}
              />
              {text}
              {badge}
            </span>
            {barsEl}
          </label>
        )
      })}
    </div>
  )
}
