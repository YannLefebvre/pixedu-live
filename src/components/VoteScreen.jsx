import { useEffect, useState } from 'react'
import Screen from './Screen.jsx'
import TimerRing from './TimerRing.jsx'
import HostControls from './HostControls.jsx'
import QuestionCard from './QuestionCard.jsx'
import OptionList from './OptionList.jsx'
import { GroupChip, SubBar, questionSubtitle } from './GameHeader.jsx'

// 1er vote (mode groupes) ou vote final (tous modes)
export default function VoteScreen({ live, myGroup }) {
  const { room, currentQuestion: q, myAnswer, stats, secondsLeft, isHost } = live
  const isFinal = room.phase === 'vote_final'
  const groupMode = room.mode === 'groupes'
  const [selected, setSelected] = useState([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [sentVote1, setSentVote1] = useState(false)

  // Au vote final, on repart de son 1er vote
  useEffect(() => {
    setError('')
    if (isFinal && myAnswer?.vote1) setSelected(myAnswer.vote1)
    else if (!isFinal && myAnswer?.vote1) { setSelected(myAnswer.vote1); setSentVote1(true) }
    else { setSelected([]); setSentVote1(false) }
  }, [q?.id, isFinal, myAnswer?.vote1?.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!q) return <Screen title="Chargement…" color="#a09888"><p style={{ color: '#a09888' }}>Chargement de la question…</p></Screen>

  const multiple = q.type === 'multiple'
  const toggle = (id) => {
    setSentVote1(false)
    setSelected((prev) => (multiple ? (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]) : [id]))
  }
  const n = selected.length
  const changed = isFinal && myAnswer?.vote1 && [...selected].sort().join(',') !== [...myAnswer.vote1].sort().join(',')

  const send = async () => {
    if (n === 0 || sending) return
    if (isFinal && !window.confirm('Valider votre réponse finale ? Elle ne pourra plus être modifiée.')) return
    setSending(true); setError('')
    try {
      await live.submitVote(selected)
      if (!isFinal) setSentVote1(true)
    } catch (e) {
      setError(e.message || 'Le vote n’a pas pu être enregistré.')
    } finally {
      setSending(false)
    }
  }

  let label
  if (n === 0) label = multiple ? 'Cochez au moins une proposition' : 'Choisissez une proposition'
  else if (!isFinal) label = sentVote1 ? 'Réponse enregistrée' : `Valider ma réponse${multiple ? ` (${n} cochée${n > 1 ? 's' : ''})` : ''}`
  else if (myAnswer?.vote1) label = changed ? 'Valider – je change ma réponse' : 'Valider – je garde ma réponse'
  else label = `Valider ma réponse finale${multiple ? ` (${n} cochée${n > 1 ? 's' : ''})` : ''}`

  const ready = n > 0 && !sending && !(sentVote1 && !isFinal)
  const showBars = isFinal && groupMode && stats?.nb_vote1_salle > 0
  const title = !groupMode ? 'Votre réponse' : isFinal ? 'Vote final' : 'Vote individuel'
  const color = isFinal && groupMode ? '#ffd764' : '#4fc3f7'
  const answered = isFinal ? stats?.nb_final_salle : stats?.nb_vote1_salle

  return (
    <Screen
      title={title}
      subtitle={questionSubtitle(room, q)}
      color={color}
      headerRight={<TimerRing seconds={secondsLeft} total={room.durations?.[room.phase] ?? 60} />}
      hostControl={isHost && (
        <HostControls
          onForceAdvance={live.forceAdvance}
          onPauseTimer={live.pauseTimer}
          onResumeTimer={live.resumeTimer}
          isPaused={secondsLeft === null}
          onEndSession={live.endSession}
          advanceLabel={isFinal ? 'Clore le vote et corriger' : 'Clore le 1er vote'}
        />
      )}
    >
      {groupMode && (
        <SubBar
          left={<GroupChip group={myGroup} membersCount={stats?.membres_groupe} />}
          right={isFinal ? 'après l’échange' : '1er vote · avant l’échange'}
        />
      )}

      <QuestionCard question={q} />

      <p style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 700, color: multiple ? '#ffd764' : '#a09888' }}>
        {multiple ? 'Plusieurs réponses possibles · cochez toutes les bonnes' : 'Une seule réponse'}
        {showBars && ' · les barres montrent le 1er vote (sans la correction)'}
      </p>

      <OptionList
        question={q}
        mode="vote"
        selected={selected}
        onToggle={toggle}
        disabled={sending}
        bars={showBars ? { key: 'vote1', stats } : null}
        mine={isFinal ? myAnswer?.vote1 : null}
        mineLabel="votre 1er vote"
      />

      <button
        type="button"
        onClick={send}
        disabled={!ready}
        style={{
          marginTop: 18, width: '100%', minHeight: 50, border: 'none', borderRadius: 14,
          fontFamily: 'Inter, sans-serif', fontSize: 15, fontWeight: 700,
          cursor: ready ? 'pointer' : 'default',
          background: sentVote1 && !isFinal ? 'rgba(105,240,174,0.15)' : ready ? '#ffd764' : 'rgba(255,255,255,0.08)',
          color: sentVote1 && !isFinal ? '#69f0ae' : ready ? '#0f0c29' : '#a09888',
        }}
      >
        {sending ? 'Envoi…' : label}
      </button>
      {error && <p role="alert" style={{ color: '#ff8a80', fontSize: 13, textAlign: 'center', margin: '10px 0 0' }}>{error}</p>}
      <p style={{ margin: '8px 0 0', textAlign: 'center', fontSize: 11, color: '#a09888' }}>
        {!isFinal
          ? 'Vous pourrez modifier votre choix au vote final, après l’échange.'
          : 'Dernier vote : la correction s’affiche dès votre validation.'}
        {answered != null && stats?.attendus ? ` · ${answered}/${stats.attendus} ont répondu` : ''}
      </p>
    </Screen>
  )
}
