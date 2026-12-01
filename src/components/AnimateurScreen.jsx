import Screen from './Screen.jsx'
import TimerRing from './TimerRing.jsx'
import HostControls from './HostControls.jsx'
import QuestionCard from './QuestionCard.jsx'
import OptionList from './OptionList.jsx'
import { questionSubtitle } from './GameHeader.jsx'
import { pct } from '../lib/format.js'

// Vue de l'animateur qui ne joue pas, pendant un vote : la question et l'avancement
export default function AnimateurScreen({ live }) {
  const { room, currentQuestion: q, stats, secondsLeft, isHost } = live
  if (!q) return null
  const isFinal = room.phase === 'vote_final'
  const done = Number(isFinal ? stats?.nb_final_salle : stats?.nb_vote1_salle) || 0
  const expected = Number(stats?.attendus) || 0

  return (
    <Screen
      title={isFinal ? (room.mode === 'groupes' ? 'Vote final' : 'Vote en cours') : '1er vote'}
      subtitle={questionSubtitle(room, q)}
      color={isFinal ? '#ffd764' : '#4fc3f7'}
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
      <div style={{ marginBottom: 14 }}>
        <p style={{ margin: '0 0 6px', fontSize: 12, color: '#a09888' }}>Réponses reçues : {done} / {expected}</p>
        <div style={{ height: 10, borderRadius: 6, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${pct(done, expected)}%`, background: '#69f0ae', transition: 'width 0.5s' }} />
        </div>
      </div>
      <QuestionCard question={q} />
      <OptionList question={q} mode="readonly" />
      <p style={{ margin: '12px 0 0', fontSize: 12, color: '#a09888', textAlign: 'center' }}>
        La correction s&apos;affiche ici dès la fin du vote.
      </p>
    </Screen>
  )
}
