import { DOMAINES } from '../lib/referentiel.js'

// Bandeau sous le titre : groupe du joueur + étape du parcours
export function GroupChip({ group, membersCount }) {
  if (!group) {
    return <span style={{ fontSize: 11, color: '#a09888' }}>Participation individuelle</span>
  }
  return (
    <span style={{
      fontSize: 11, fontWeight: 700, color: '#0f0c29', background: group.couleur,
      padding: '4px 10px', borderRadius: 20,
    }}>
      Groupe {group.nom}{membersCount ? ` · ${membersCount} membre${membersCount > 1 ? 's' : ''}` : ''}
    </span>
  )
}

export function SubBar({ left, right }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, margin: '0 0 14px' }}>
      {left}
      <span style={{ fontSize: 11, color: '#a09888', textAlign: 'right' }}>{right}</span>
    </div>
  )
}

export function questionSubtitle(room, question) {
  const pos = `Question ${room.current_index + 1} / ${room.card_sequence.length}`
  if (!question?.domaine) return pos
  return `${pos} · Domaine ${question.domaine} · ${DOMAINES[question.domaine]}`
}
