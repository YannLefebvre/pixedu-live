import Screen from './Screen.jsx'
import TimerRing from './TimerRing.jsx'
import HostControls from './HostControls.jsx'
import QuestionCard from './QuestionCard.jsx'
import OptionList from './OptionList.jsx'
import { safeHtml, fmtScore } from '../lib/format.js'
import { COMPETENCES } from '../lib/referentiel.js'

export function ScoreTile({ label, color, value, before, showBefore }) {
  return (
    <div style={{
      background: `${color}1a`, border: `1px solid ${color}59`, borderRadius: 14,
      padding: '10px 8px', textAlign: 'center',
    }}>
      <p style={{ margin: 0, fontSize: 10, fontWeight: 700, color, textTransform: 'uppercase', letterSpacing: 1 }}>{label}</p>
      <p style={{ margin: '4px 0 0', fontSize: 24, fontWeight: 700, color: '#f5efe0', fontFamily: 'Georgia, serif' }}>{fmtScore(value)}</p>
      {showBefore && <p style={{ margin: '2px 0 0', fontSize: 10, color: '#a09888' }}>1er vote : {fmtScore(before)}</p>}
    </div>
  )
}

export default function CorrectionScreen({ live, myGroup }) {
  const { room, currentQuestion: q, correction, stats, secondsLeft, isHost, isAnimateurOnly } = live
  if (!q) return null
  const groupMode = room.mode === 'groupes'
  const isReveal = room.phase === 'reveal'
  const scores = stats?.scores
  const answered = correction?.mon_final
  const comp = q.competence ? `Compétence ${q.competence} · ${COMPETENCES[q.competence] ?? ''}` : ''
  const sub = `Question ${room.current_index + 1} / ${room.card_sequence.length}${comp ? ` · ${comp}` : ''}`

  const tiles = []
  if (!isAnimateurOnly) tiles.push(<ScoreTile key="moi" label="Vous" color="#4fc3f7" value={scores?.moi?.final} before={scores?.moi?.vote1} showBefore={groupMode} />)
  if (groupMode && myGroup) tiles.push(<ScoreTile key="g" label="Groupe" color="#ce93d8" value={scores?.groupe?.final} before={scores?.groupe?.vote1} showBefore />)
  tiles.push(<ScoreTile key="s" label="Salle" color="#e8e0d0" value={scores?.salle?.final} before={scores?.salle?.vote1} showBefore={groupMode} />)

  return (
    <Screen
      title="Correction"
      subtitle={sub}
      color="#69f0ae"
      headerRight={isReveal
        ? <TimerRing seconds={secondsLeft} total={room.durations?.reveal ?? 30} />
        : <span style={{ fontSize: 11, color: '#a09888', textAlign: 'right' }}>{stats?.nb_final_salle ?? '…'} / {stats?.attendus ?? '…'}<br />ont terminé</span>}
      hostControl={isHost && (
        <HostControls
          onForceAdvance={live.forceAdvance}
          onPauseTimer={live.pauseTimer}
          onResumeTimer={live.resumeTimer}
          isPaused={secondsLeft === null}
          onEndSession={live.endSession}
          advanceLabel={isReveal
            ? (room.current_index + 1 < room.card_sequence.length ? 'Question suivante' : 'Afficher le bilan')
            : 'Clore le vote et corriger'}
        />
      )}
    >
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))`, gap: 8, marginBottom: 8 }}>
        {tiles}
      </div>
      <p style={{ margin: '0 0 14px', fontSize: 11, lineHeight: 1.5, color: '#a09888' }}>
        {!isReveal && <strong style={{ color: '#ffd764' }}>Chiffres du groupe et de la salle provisoires, en attente des autres votes. </strong>}
        Score sur 1 point. Barème partiel : bonnes cases cochées moins mauvaises cases cochées,
        divisé par le nombre de bonnes réponses{correction?.nb_bonnes ? ` (ici ${correction.nb_bonnes})` : ''}, jamais en dessous de 0.
      </p>

      {!isAnimateurOnly && !answered && correction && (
        <p style={{ margin: '0 0 12px', fontSize: 13, color: '#ffd764' }}>Vous n&apos;avez pas répondu à cette question.</p>
      )}

      <QuestionCard question={q} compact />

      {correction ? (
        <OptionList
          question={q}
          mode="correction"
          bonnes={correction.bonnes ?? []}
          myFinal={isAnimateurOnly ? null : (answered ?? [])}
          bars={{ key: 'final', stats }}
        />
      ) : (
        <p style={{ color: '#a09888', fontSize: 13 }}>Chargement de la correction…</p>
      )}

      {(correction?.explication_html || correction?.ressources?.length > 0) && (
        <div style={{
          marginTop: 14, padding: 14, borderRadius: 14,
          background: 'rgba(255,215,100,0.07)', border: '1px solid rgba(255,215,100,0.25)',
        }}>
          <p style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 700, color: '#ffd764', textTransform: 'uppercase', letterSpacing: 1 }}>À retenir</p>
          {correction.explication_html && (
            <div className="pxe-html" style={{ fontSize: 13, lineHeight: 1.55, color: '#e8e0d0' }}
              dangerouslySetInnerHTML={{ __html: safeHtml(correction.explication_html) }} />
          )}
          {(correction.ressources ?? []).map((r) => (
            <p key={r.url} style={{ margin: '8px 0 0', fontSize: 12 }}>
              <a href={r.url} target="_blank" rel="noreferrer" style={{ color: '#4fc3f7' }}>Ressource : {r.titre}</a>
            </p>
          ))}
        </div>
      )}

      {groupMode && isReveal && stats?.groupes?.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <p style={{ margin: '0 0 8px', fontSize: 11, fontWeight: 700, color: '#a09888', textTransform: 'uppercase', letterSpacing: 1 }}>Par groupe</p>
          {stats.groupes.map((g) => (
            <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
              <span style={{ width: 10, height: 10, borderRadius: '50%', background: g.couleur }} />
              <span style={{ flex: 1, fontSize: 13, color: '#f5efe0' }}>{g.nom}</span>
              <span style={{ fontSize: 12, color: '#a09888' }}>1er vote {fmtScore(g.moyenne_vote1)}</span>
              <span style={{ fontSize: 14, fontWeight: 700, color: '#f5efe0', minWidth: 40, textAlign: 'right' }}>{fmtScore(g.moyenne_final)}</span>
            </div>
          ))}
        </div>
      )}

      <p style={{ margin: '16px 0 0', textAlign: 'center', fontSize: 12, color: '#a09888' }}>
        {isReveal
          ? (isHost ? 'Commentez la correction, puis passez à la suite.' : 'L’animateur lance la suite.')
          : 'En attente des autres participants…'}
      </p>
    </Screen>
  )
}
