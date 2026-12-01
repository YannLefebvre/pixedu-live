import { useState } from 'react'
import Screen from './Screen.jsx'
import { stringToColor } from '../lib/avatarColor.js'

function Avatar({ pseudo }) {
  return (
    <span aria-hidden="true" style={{
      width: 28, height: 28, borderRadius: '50%', background: stringToColor(pseudo), flexShrink: 0,
      display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: '#0f0c29',
    }}>{pseudo[0]?.toUpperCase()}</span>
  )
}

function PlayerRow({ p, room, myPlayer }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0' }}>
      <Avatar pseudo={p.pseudo} />
      <span style={{ fontSize: 14, color: '#f5efe0' }}>{p.pseudo}</span>
      {p.user_id === room.host_user_id && (
        <span style={{ fontSize: 10, color: '#ffd764', background: 'rgba(255,215,100,0.12)', padding: '2px 8px', borderRadius: 20 }}>
          {p.role === 'animateur' ? 'Animateur' : 'Animateur · joue'}
        </span>
      )}
      {p.id === myPlayer?.id && <span style={{ marginLeft: 'auto', fontSize: 11, color: '#a09888' }}>vous</span>}
    </div>
  )
}

export default function WaitingRoom({ live }) {
  const { room, players, groups, myPlayer, isHost, isAnimateurOnly } = live
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const joueurs = players.filter((p) => p.role === 'joueur')
  const groupMode = room.mode === 'groupes'

  const act = async (fn) => {
    setBusy(true); setError('')
    try { await fn() } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const sansGroupe = joueurs.filter((p) => !p.group_id)

  return (
    <Screen title="Salle d'attente" subtitle={room.titre || `${room.card_sequence.length} questions`} color="#ffd764">
      <div style={{
        background: 'rgba(255,215,100,0.08)', border: '1px solid rgba(255,215,100,0.25)',
        borderRadius: 14, padding: '14px 18px', marginBottom: 16, textAlign: 'center',
      }}>
        <p style={{ margin: '0 0 4px', fontSize: 11, color: '#a09888', textTransform: 'uppercase', letterSpacing: 1 }}>Code à partager</p>
        <p style={{ margin: 0, fontSize: 38, fontWeight: 900, color: '#ffd764', letterSpacing: 8 }}>{room.code}</p>
        <p style={{ margin: '6px 0 0', fontSize: 12, color: '#a09888' }}>
          {room.card_sequence.length} questions · {groupMode ? 'en groupes' : 'chacun pour soi'} · {joueurs.length} participant{joueurs.length > 1 ? 's' : ''}
        </p>
        {players.filter((p) => p.role === 'animateur').map((p) => (
          <p key={p.id} style={{ margin: '4px 0 0', fontSize: 12, color: '#a09888' }}>Animation : {p.pseudo}</p>
        ))}
      </div>

      {groupMode ? (
        <>
          {!isAnimateurOnly && (
            <>
              <p style={{ fontSize: 13, color: '#e8e0d0', margin: '0 0 10px' }}>Rejoignez votre groupe :</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginBottom: 8 }}>
                {groups.map((g) => {
                  const mine = myPlayer?.group_id === g.id
                  return (
                    <button key={g.id} type="button" disabled={busy} aria-pressed={mine}
                      onClick={() => act(() => live.chooseGroup(mine ? null : g.id))}
                      style={{
                        minHeight: 46, borderRadius: 12, cursor: 'pointer', fontFamily: 'Inter, sans-serif',
                        fontSize: 14, fontWeight: 700,
                        border: mine ? `2px solid ${g.couleur}` : '1px solid rgba(255,255,255,0.12)',
                        background: mine ? `${g.couleur}33` : 'rgba(255,255,255,0.03)', color: '#f5efe0',
                      }}>
                      <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: g.couleur, marginRight: 8 }} />
                      {g.nom}{mine ? ' ✓' : ''}
                    </button>
                  )
                })}
              </div>
              <p style={{ fontSize: 11, color: '#a09888', margin: '0 0 18px' }}>
                {myPlayer?.group_id ? 'Touchez à nouveau votre groupe pour le quitter et participer seul.' : 'Sans groupe, vous participez individuellement.'}
              </p>
            </>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
            {groups.map((g) => {
              const members = joueurs.filter((p) => p.group_id === g.id)
              return (
                <div key={g.id} style={{ background: 'rgba(255,255,255,0.03)', border: `1px solid ${g.couleur}55`, borderRadius: 12, padding: '10px 14px' }}>
                  <p style={{ margin: '0 0 4px', fontSize: 12, fontWeight: 700, color: g.couleur }}>Groupe {g.nom} · {members.length}</p>
                  {members.length === 0 && <p style={{ margin: 0, fontSize: 12, color: '#a09888' }}>Personne pour l&apos;instant</p>}
                  {members.map((p) => <PlayerRow key={p.id} p={p} room={room} myPlayer={myPlayer} />)}
                </div>
              )
            })}
            {sansGroupe.length > 0 && (
              <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, padding: '10px 14px' }}>
                <p style={{ margin: '0 0 4px', fontSize: 12, fontWeight: 700, color: '#a09888' }}>Sans groupe · {sansGroupe.length}</p>
                {sansGroupe.map((p) => <PlayerRow key={p.id} p={p} room={room} myPlayer={myPlayer} />)}
              </div>
            )}
          </div>
        </>
      ) : (
        <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 12, padding: '10px 14px', marginBottom: 20 }}>
          {players.map((p) => <PlayerRow key={p.id} p={p} room={room} myPlayer={myPlayer} />)}
        </div>
      )}

      {isHost ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {groupMode && sansGroupe.length > 0 && (
            <button type="button" disabled={busy} onClick={() => act(live.autoAssignGroups)} style={{
              minHeight: 46, borderRadius: 12, border: '1px solid rgba(255,255,255,0.2)', background: 'transparent',
              color: '#e8e0d0', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'Inter, sans-serif',
            }}>{sansGroupe.length > 1 ? `Répartir les ${sansGroupe.length} participants sans groupe` : 'Répartir le participant sans groupe'}</button>
          )}
          <button type="button" disabled={busy || joueurs.length === 0} onClick={() => act(live.startGame)} style={{
            minHeight: 52, borderRadius: 12, border: 'none', background: joueurs.length ? '#ffd764' : 'rgba(255,255,255,0.08)',
            color: joueurs.length ? '#0f0c29' : '#a09888', fontWeight: 700, fontSize: 15, cursor: 'pointer', fontFamily: 'Inter, sans-serif',
          }}>{joueurs.length ? 'Démarrer la session' : 'En attente de participants…'}</button>
        </div>
      ) : (
        <p style={{ textAlign: 'center', color: '#a09888', fontSize: 13 }}>En attente du démarrage par l&apos;animateur…</p>
      )}
      {error && <p role="alert" style={{ color: '#ff8a80', fontSize: 13, textAlign: 'center', marginTop: 12 }}>{error}</p>}
    </Screen>
  )
}
