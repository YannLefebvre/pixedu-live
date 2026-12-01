import { useState } from 'react'
import { useLiveRoom } from './hooks/useLiveRoom.js'
import HomeScreen from './components/HomeScreen.jsx'
import WaitingRoom from './components/WaitingRoom.jsx'
import VoteScreen from './components/VoteScreen.jsx'
import ExchangeScreen from './components/ExchangeScreen.jsx'
import CorrectionScreen from './components/CorrectionScreen.jsx'
import AnimateurScreen from './components/AnimateurScreen.jsx'
import BilanScreen from './components/BilanScreen.jsx'

const BG = 'linear-gradient(160deg,#0f0c29,#1a1735,#0d0b22)'
const ROOM_STORAGE_KEY = 'pixedu_live_room_id'

function Centered({ children }) {
  return (
    <div style={{
      minHeight: '100vh', background: BG, display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', gap: 14, color: '#a09888', fontFamily: 'Inter, sans-serif', fontSize: 14,
      padding: 20, textAlign: 'center',
    }}>{children}</div>
  )
}

export default function App() {
  const [roomId, setRoomIdState] = useState(() => {
    try { return sessionStorage.getItem(ROOM_STORAGE_KEY) } catch { return null }
  })
  const setRoomId = (id) => {
    setRoomIdState(id)
    try {
      if (id) sessionStorage.setItem(ROOM_STORAGE_KEY, id)
      else sessionStorage.removeItem(ROOM_STORAGE_KEY)
    } catch { /* stockage indisponible : la session continue en mémoire */ }
  }

  const live = useLiveRoom(roomId)
  const { room, roomLoaded, myPlayer, isAnimateurOnly, myAnswer, groups } = live

  if (!roomId) return <HomeScreen live={live} onEnter={setRoomId} />

  if (roomLoaded && (!room || !myPlayer)) {
    return (
      <Centered>
        <p>Cette session n&apos;existe plus ou vous n&apos;en faites pas partie.</p>
        <button type="button" onClick={() => setRoomId(null)} style={{
          padding: '12px 20px', borderRadius: 12, border: 'none', background: '#ffd764', color: '#0f0c29',
          fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'Inter, sans-serif',
        }}>Retour à l&apos;accueil</button>
      </Centered>
    )
  }
  if (!room || !myPlayer) return <Centered>Connexion à la session…</Centered>

  const myGroup = groups.find((g) => g.id === myPlayer.group_id) ?? null

  switch (room.phase) {
    case 'lobby':
      return <WaitingRoom live={live} />
    case 'vote1':
      return isAnimateurOnly ? <AnimateurScreen live={live} /> : <VoteScreen live={live} myGroup={myGroup} />
    case 'exchange':
      return <ExchangeScreen live={live} myGroup={myGroup} />
    case 'vote_final':
      if (isAnimateurOnly) return <AnimateurScreen live={live} />
      return myAnswer?.final
        ? <CorrectionScreen live={live} myGroup={myGroup} />
        : <VoteScreen live={live} myGroup={myGroup} />
    case 'reveal':
      return <CorrectionScreen live={live} myGroup={myGroup} />
    case 'done':
      return <BilanScreen live={live} onLeave={() => setRoomId(null)} />
    default:
      return null
  }
}
