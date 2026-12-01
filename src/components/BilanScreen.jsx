import { useEffect, useState } from 'react'
import Screen from './Screen.jsx'
import QuestionCard from './QuestionCard.jsx'
import OptionList from './OptionList.jsx'
import { COMPETENCES, DOMAINES } from '../lib/referentiel.js'
import { fmtPct, fmtScore, stripHtml, questionLabel } from '../lib/format.js'
import { generateBilanPdf } from '../lib/generatePdf.js'

const C = { moi: '#4fc3f7', groupe: '#ce93d8', salle: '#e8e0d0' }

function Bar({ label, value, color }) {
  if (value === null || value === undefined) return null
  return (
    <>
      <span style={{ fontSize: 11, color: '#a09888' }}>{label}</span>
      <span style={{ height: 8, borderRadius: 4, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
        <span style={{ display: 'block', height: '100%', width: `${Math.round(Number(value) * 100)}%`, background: color }} />
      </span>
      <span style={{ fontSize: 12, color, textAlign: 'right' }}>{fmtPct(value)}</span>
    </>
  )
}

function Row({ title, sub, item, showMe, showGroup }) {
  return (
    <div style={{ padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
      <p style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 700, color: '#f5efe0' }}>{title}</p>
      {sub && <p style={{ margin: '-3px 0 6px', fontSize: 11, color: '#a09888' }}>{sub}</p>}
      <div style={{ display: 'grid', gridTemplateColumns: '58px minmax(0,1fr) 44px', gap: '5px 8px', alignItems: 'center' }}>
        {showMe && <Bar label="Vous" value={item.moi} color={C.moi} />}
        {showGroup && <Bar label="Groupe" value={item.groupe} color={C.groupe} />}
        <Bar label="Salle" value={item.salle} color={C.salle} />
      </div>
    </div>
  )
}

function Tab({ active, onClick, children }) {
  return (
    <button type="button" role="tab" aria-selected={active} onClick={onClick} style={{
      flex: 1, minHeight: 40, borderRadius: 10, cursor: 'pointer', fontFamily: 'Inter, sans-serif', fontSize: 13, fontWeight: 700,
      border: active ? '1px solid rgba(255,215,100,0.5)' : '1px solid rgba(255,255,255,0.1)',
      background: active ? 'rgba(255,215,100,0.15)' : 'transparent', color: active ? '#ffd764' : '#e8e0d0',
    }}>{children}</button>
  )
}

function QuestionReview({ live, item, question }) {
  const [open, setOpen] = useState(false)
  const [corr, setCorr] = useState(null)
  const toggle = async () => {
    if (!open && !corr) setCorr(await live.getCorrectionFor(item.question_id))
    setOpen(!open)
  }
  return (
    <div style={{ padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
      <button type="button" onClick={toggle} aria-expanded={open} style={{
        width: '100%', textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer', padding: 0,
        display: 'flex', gap: 10, alignItems: 'flex-start', fontFamily: 'Inter, sans-serif',
      }}>
        <span style={{ fontSize: 12, color: '#a09888', minWidth: 22 }}>{item.ordre}.</span>
        <span style={{ flex: 1, fontSize: 13, color: '#f5efe0', lineHeight: 1.4 }}>
          {question ? questionLabel(question, 110) : item.question_id}
          <span style={{ display: 'block', fontSize: 11, color: '#a09888', marginTop: 2 }}>
            {item.competence} · salle {fmtScore(item.salle)}
          </span>
        </span>
        <span style={{ fontSize: 15, fontWeight: 700, color: item.final_score == null ? '#a09888' : Number(item.final_score) >= 1 ? '#69f0ae' : Number(item.final_score) > 0 ? '#ffd764' : '#ff8a80' }}>
          {item.final_score == null ? '–' : fmtScore(item.final_score)}
        </span>
      </button>
      {open && corr && question && (
        <div style={{ marginTop: 10 }}>
          <QuestionCard question={question} />
          <OptionList question={question} mode="correction" bonnes={corr.bonnes ?? []} myFinal={corr.mon_final ?? []} />
        </div>
      )}
    </div>
  )
}

export default function BilanScreen({ live, onLeave }) {
  const { room, questions, isHost, isAnimateurOnly, myPlayer } = live
  const [bilan, setBilan] = useState(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState(isAnimateurOnly ? 'animateur' : 'moi')

  useEffect(() => {
    live.getBilan().then(setBilan).catch((e) => setError(e.message))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <Screen title="Bilan" color="#ffd764"><p role="alert" style={{ color: '#ff8a80' }}>{error}</p></Screen>
  if (!bilan) return <Screen title="Bilan" color="#ffd764"><p style={{ color: '#a09888' }}>Calcul du bilan…</p></Screen>

  const g = bilan.global
  const hasGroup = !!bilan.mon_groupe
  const showMe = !isAnimateurOnly
  const groupMode = room.mode === 'groupes'

  return (
    <Screen title="Bilan de session" subtitle={room.titre || `${bilan.nb_questions} questions · CRCN-Édu`} color="#ffd764">
      <div role="tablist" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {showMe && <Tab active={tab === 'moi'} onClick={() => setTab('moi')}>Compétences</Tab>}
        {showMe && <Tab active={tab === 'questions'} onClick={() => setTab('questions')}>Mes réponses</Tab>}
        {isHost && <Tab active={tab === 'animateur'} onClick={() => setTab('animateur')}>Animateur</Tab>}
      </div>

      {tab === 'moi' && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${hasGroup ? 3 : 2}, minmax(0,1fr))`, gap: 8, marginBottom: 8 }}>
            {[['Vous', C.moi, g.moi, g.moi_vote1], ...(hasGroup ? [[`Groupe ${bilan.mon_groupe.nom}`, C.groupe, g.groupe]] : []), ['Salle', C.salle, g.salle]].map(([label, color, v, before]) => (
              <div key={label} style={{ background: `${color}1a`, border: `1px solid ${color}59`, borderRadius: 14, padding: '10px 8px', textAlign: 'center' }}>
                <p style={{ margin: 0, fontSize: 10, fontWeight: 700, color, textTransform: 'uppercase', letterSpacing: 1 }}>{label}</p>
                <p style={{ margin: '4px 0 0', fontSize: 24, fontWeight: 700, color: '#f5efe0', fontFamily: 'Georgia, serif' }}>{fmtPct(v)}</p>
                {before !== undefined && groupMode && <p style={{ margin: '2px 0 0', fontSize: 10, color: '#a09888' }}>1er vote : {fmtPct(before)}</p>}
              </div>
            ))}
          </div>
          <p style={{ margin: '0 0 14px', fontSize: 11, color: '#a09888', lineHeight: 1.5 }}>
            Taux de réussite moyen (score partiel) · {g.mes_reponses} réponse{g.mes_reponses > 1 ? 's' : ''} sur {bilan.nb_questions} questions.
            Positionnement indicatif : il ne remplace pas un parcours ou une certification Pix+ Édu.
          </p>

          <h2 style={{ margin: '6px 0 4px', fontSize: 14, color: '#ffd764', fontFamily: 'Georgia, serif' }}>Par domaine</h2>
          {bilan.domaines.map((d) => (
            <Row key={d.domaine} title={`${d.domaine}. ${DOMAINES[d.domaine]}`} sub={`${d.nb_questions} question${d.nb_questions > 1 ? 's' : ''}`}
              item={d} showMe={showMe} showGroup={hasGroup} />
          ))}

          <h2 style={{ margin: '18px 0 4px', fontSize: 14, color: '#ffd764', fontFamily: 'Georgia, serif' }}>Par compétence</h2>
          {bilan.competences.map((c) => (
            <Row key={c.competence} title={`${c.competence} · ${COMPETENCES[c.competence] ?? ''}`}
              sub={`${c.nb_questions} question${c.nb_questions > 1 ? 's' : ''}${c.nb_questions < 3 ? ' · trop peu pour conclure' : ''}`}
              item={c} showMe={showMe} showGroup={hasGroup} />
          ))}
        </>
      )}

      {tab === 'questions' && (
        <>
          <p style={{ margin: '0 0 6px', fontSize: 12, color: '#a09888' }}>Touchez une question pour revoir sa correction.</p>
          {bilan.mes_questions.map((q) => (
            <QuestionReview key={q.question_id} live={live} item={q} question={questions[q.question_id]} />
          ))}
        </>
      )}

      {tab === 'animateur' && bilan.animateur && (
        <>
          <h2 style={{ margin: '0 0 4px', fontSize: 14, color: '#ffd764', fontFamily: 'Georgia, serif' }}>Questions à reprendre</h2>
          <p style={{ margin: '0 0 6px', fontSize: 11, color: '#a09888' }}>Triées de la moins réussie à la mieux réussie.</p>
          {[...bilan.animateur.questions].sort((a, b) => Number(a.moyenne_final ?? 2) - Number(b.moyenne_final ?? 2)).map((q) => {
            const qq = questions[q.question_id]
            const piege = q.piege && qq ? qq.propositions.find((p) => p.id === q.piege.id) : null
            return (
              <div key={q.question_id} style={{ padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                <p style={{ margin: 0, fontSize: 13, color: '#f5efe0', lineHeight: 1.4 }}>
                  <span style={{ color: '#a09888' }}>{q.ordre}. </span>{qq ? questionLabel(qq, 140) : q.question_id}
                </p>
                <p style={{ margin: '4px 0 0', fontSize: 12, color: '#a09888' }}>
                  {q.competence} · {q.nb} réponses · réussite {fmtPct(q.moyenne_final)}
                  {groupMode && q.moyenne_vote1 != null && ` (1er vote ${fmtPct(q.moyenne_vote1)})`}
                </p>
                {piege && (
                  <p style={{ margin: '4px 0 0', fontSize: 12, color: '#ff8a80' }}>
                    Piège le plus choisi ({q.piege.nb}) : {stripHtml(piege.texte_html)}
                  </p>
                )}
              </div>
            )
          })}

          {bilan.animateur.groupes.length > 0 && (
            <>
              <h2 style={{ margin: '18px 0 4px', fontSize: 14, color: '#ffd764', fontFamily: 'Georgia, serif' }}>Groupes</h2>
              {bilan.animateur.groupes.map((gr) => (
                <div key={gr.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: gr.couleur }} />
                  <span style={{ flex: 1, fontSize: 13, color: '#f5efe0' }}>{gr.nom}</span>
                  <span style={{ fontSize: 12, color: '#a09888' }}>1er vote {fmtPct(gr.moyenne_vote1)}</span>
                  <span style={{ fontSize: 14, fontWeight: 700, color: '#f5efe0', minWidth: 48, textAlign: 'right' }}>{fmtPct(gr.moyenne_final)}</span>
                </div>
              ))}
            </>
          )}

          <h2 style={{ margin: '18px 0 4px', fontSize: 14, color: '#ffd764', fontFamily: 'Georgia, serif' }}>Participants</h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, color: '#e8e0d0' }}>
              <thead>
                <tr style={{ color: '#a09888', textAlign: 'left' }}>
                  <th style={{ padding: '6px 4px', fontWeight: 600 }}>Nom</th>
                  {Object.keys(DOMAINES).map((d) => <th key={d} style={{ padding: '6px 4px', fontWeight: 600, textAlign: 'right' }}>D{d}</th>)}
                  <th style={{ padding: '6px 4px', fontWeight: 600, textAlign: 'right' }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {bilan.animateur.joueurs.map((j) => (
                  <tr key={j.id} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                    <td style={{ padding: '6px 4px' }}>{j.pseudo}{j.groupe ? <span style={{ color: '#a09888' }}> · {j.groupe}</span> : ''}</td>
                    {Object.keys(DOMAINES).map((d) => <td key={d} style={{ padding: '6px 4px', textAlign: 'right' }}>{j.domaines?.[d] != null ? fmtPct(j.domaines[d]) : ''}</td>)}
                    <td style={{ padding: '6px 4px', textAlign: 'right', fontWeight: 700 }}>{fmtPct(j.moyenne_final)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div style={{ display: 'flex', gap: 10, marginTop: 22 }}>
        <button type="button" onClick={() => generateBilanPdf({ room, bilan, questions, pseudo: myPlayer?.pseudo, showMe, isHost })} style={{
          flex: 1, minHeight: 48, borderRadius: 12, border: 'none', background: '#ffd764', color: '#0f0c29',
          fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'Inter, sans-serif',
        }}>Télécharger le bilan (PDF)</button>
        <button type="button" onClick={onLeave} style={{
          flex: 1, minHeight: 48, borderRadius: 12, border: '1px solid rgba(255,255,255,0.2)', background: 'transparent',
          color: '#e8e0d0', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'Inter, sans-serif',
        }}>Quitter</button>
      </div>
    </Screen>
  )
}
