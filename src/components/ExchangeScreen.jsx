import Screen from './Screen.jsx'
import TimerRing from './TimerRing.jsx'
import HostControls from './HostControls.jsx'
import QuestionCard from './QuestionCard.jsx'
import OptionList from './OptionList.jsx'
import { GroupChip, SubBar, questionSubtitle } from './GameHeader.jsx'

// Phase d'échange oral : répartition du 1er vote, sans la correction
export default function ExchangeScreen({ live, myGroup }) {
  const { room, currentQuestion: q, myAnswer, stats, secondsLeft, isHost, isAnimateurOnly } = live
  if (!q) return null
  const voters = stats?.nb_vote1_salle ?? 0

  return (
    <Screen
      title="Échange"
      subtitle={questionSubtitle(room, q)}
      color="#ce93d8"
      headerRight={<TimerRing seconds={secondsLeft} total={room.durations?.exchange ?? 120} />}
      hostControl={isHost && (
        <HostControls
          onForceAdvance={live.forceAdvance}
          onPauseTimer={live.pauseTimer}
          onResumeTimer={live.resumeTimer}
          isPaused={secondsLeft === null}
          onEndSession={live.endSession}
          advanceLabel="Ouvrir le vote final"
        />
      )}
    >
      {!isAnimateurOnly && (
        <SubBar left={<GroupChip group={myGroup} membersCount={stats?.membres_groupe} />} right="entre les deux votes" />
      )}

      <div style={{
        background: 'rgba(206,147,216,0.08)', border: '1px solid rgba(206,147,216,0.3)',
        borderRadius: 14, padding: '12px 14px', marginBottom: 14,
      }}>
        <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#ce93d8' }}>
          {isAnimateurOnly ? 'Les groupes échangent à l’oral' : myGroup ? 'Échangez à l’oral avec votre groupe' : 'Échangez à l’oral avec vos voisins'}
        </p>
        <p style={{ margin: '4px 0 0', fontSize: 12, lineHeight: 1.5, color: '#e8e0d0' }}>
          Justifiez vos choix sans connaître la correction. Vous pourrez ensuite garder ou modifier votre réponse.
        </p>
      </div>

      <QuestionCard question={q} />

      <p style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 700, color: '#a09888' }}>
        Répartition du 1er vote · {voters} réponse{voters > 1 ? 's' : ''}
      </p>
      <OptionList
        question={q}
        mode="readonly"
        bars={{ key: 'vote1', stats }}
        mine={myAnswer?.vote1}
        mineLabel="votre vote"
      />
      {!isAnimateurOnly && !myAnswer?.vote1 && (
        <p style={{ margin: '12px 0 0', fontSize: 12, color: '#ffd764', textAlign: 'center' }}>
          Vous n&apos;avez pas répondu au 1er vote : vous pourrez répondre au vote final.
        </p>
      )}
    </Screen>
  )
}
