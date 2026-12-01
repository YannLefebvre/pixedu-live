import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase.js'
import { DOMAINES, PUBLICS } from '../lib/referentiel.js'

const GROUP_NAMES = ['Mauve', 'Bleu', 'Vert', 'Jaune', 'Corail', 'Turquoise', 'Rose', 'Gris']
const RYTHMES = {
  court: { label: 'Court', durations: { vote1: 60, exchange: 90, vote_final: 45, reveal: 30 } },
  standard: { label: 'Standard', durations: { vote1: 90, exchange: 120, vote_final: 60, reveal: 30 } },
  long: { label: 'Long', durations: { vote1: 120, exchange: 180, vote_final: 90, reveal: 45 } },
}
const NB_OPTIONS = [5, 10, 15, 20, 30, 200]

function btnStyle(bg, color, border = 'none') {
  return {
    flex: 1, padding: '12px 16px', minHeight: 46, borderRadius: 12, border, background: bg, color,
    fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'Inter, sans-serif',
  }
}
const inputStyle = {
  width: '100%', padding: '12px 14px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.15)',
  background: 'rgba(255,255,255,0.06)', color: '#f5efe0', fontSize: 14, boxSizing: 'border-box',
  fontFamily: 'Inter, sans-serif',
}
const labelStyle = {
  display: 'block', fontSize: 11, color: '#a09888', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 1,
}
const fieldset = { border: 'none', padding: 0, margin: '0 0 14px' }

function Toggle({ active, onClick, children }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} style={{
      ...btnStyle(active ? 'rgba(255,215,100,0.2)' : 'rgba(255,255,255,0.04)', '#f5efe0'),
      border: active ? '1px solid rgba(255,215,100,0.5)' : '1px solid rgba(255,255,255,0.1)',
      fontSize: 13, fontWeight: 600, flex: '1 1 auto',
    }}>{children}</button>
  )
}

function Check({ checked, onChange, children }) {
  return (
    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13, color: '#e8e0d0', padding: '6px 0', cursor: 'pointer' }}>
      <input type="checkbox" checked={checked} onChange={onChange} style={{ width: 18, height: 18, margin: '1px 0 0', accentColor: '#ffd764', flexShrink: 0 }} />
      <span>{children}</span>
    </label>
  )
}

export default function HomeScreen({ live, onEnter }) {
  const { createRoom, joinRoom, authError, userId } = live
  const [mode, setMode] = useState(null) // 'create' | 'join'
  const [pseudo, setPseudo] = useState('')
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // paramètres de session
  const [titre, setTitre] = useState('')
  const [gameMode, setGameMode] = useState('groupes')
  const [nbGroupes, setNbGroupes] = useState(4)
  const [publics, setPublics] = useState(['1D', '2D'])
  const [domaines, setDomaines] = useState([1, 2, 3, 4, 5])
  const [nb, setNb] = useState(10)
  const [ordre, setOrdre] = useState('domaine')
  const [inclureAValider, setInclureAValider] = useState(false)
  const [animateurJoue, setAnimateurJoue] = useState(false)
  const [rythme, setRythme] = useState('standard')
  const [catalogue, setCatalogue] = useState(null)

  // métadonnées des questions, pour afficher le nombre de questions disponibles
  useEffect(() => {
    if (mode !== 'create' || !userId || catalogue) return
    supabase.from('questions').select('id, statut, publics, domaine').then(({ data }) => setCatalogue(data ?? []))
  }, [mode, userId, catalogue])

  const disponibles = useMemo(() => (catalogue ?? []).filter((q) =>
    (q.statut === 'active' || (inclureAValider && q.statut === 'a_valider'))
    && q.publics.some((p) => publics.includes(p))
    && domaines.includes(q.domaine)).length, [catalogue, publics, domaines, inclureAValider])

  const toggleIn = (list, setList, value) =>
    setList(list.includes(value) ? list.filter((v) => v !== value) : [...list, value])

  const handleCreate = async () => {
    if (!pseudo.trim()) { setError('Indiquez votre nom ou pseudo.'); return }
    if (publics.length === 0 || domaines.length === 0) { setError('Choisissez au moins un public et un domaine.'); return }
    setLoading(true); setError('')
    try {
      const result = await createRoom({
        p_pseudo: pseudo.trim(),
        p_mode: gameMode,
        p_titre: titre.trim(),
        p_publics: publics,
        p_domaines: domaines,
        p_nb: nb,
        p_inclure_a_valider: inclureAValider,
        p_ordre: ordre,
        p_groupes: gameMode === 'groupes' ? GROUP_NAMES.slice(0, nbGroupes) : [],
        p_animateur_joue: animateurJoue,
        p_durations: RYTHMES[rythme].durations,
        p_question_ids: null,
      })
      onEnter(result.room_id)
    } catch (e) {
      setError(e.message || 'Erreur lors de la création de la session.')
    } finally {
      setLoading(false)
    }
  }

  const handleJoin = async () => {
    if (!pseudo.trim()) { setError('Indiquez votre nom ou pseudo.'); return }
    if (!code.trim()) { setError('Entrez le code de la session.'); return }
    setLoading(true); setError('')
    try {
      const result = await joinRoom(code.trim().toUpperCase(), pseudo.trim())
      onEnter(result.room_id)
    } catch (e) {
      setError(e.message || 'Session introuvable.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{
      minHeight: '100vh', background: 'linear-gradient(160deg,#0f0c29,#1a1735,#0d0b22)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
      fontFamily: 'Inter, sans-serif', boxSizing: 'border-box',
    }}>
      <div style={{ maxWidth: 460, width: '100%' }}>
        <div style={{ textAlign: 'center', marginBottom: 30 }}>
          <h1 style={{ margin: 0, fontFamily: 'Georgia, serif', fontSize: 32, fontWeight: 900, color: '#ffd764', letterSpacing: '-1px' }}>Pix+ Édu Live</h1>
          <p style={{ margin: '6px 0 0', color: '#a09888', fontSize: 13 }}>Questions Pix+ Édu en session synchrone · CRCN-Édu</p>
        </div>

        {authError && (
          <div role="alert" style={{
            background: 'rgba(255,138,128,0.1)', border: '1px solid rgba(255,138,128,0.3)',
            borderRadius: 12, padding: '12px 14px', marginBottom: 16, fontSize: 12, color: '#ff8a80',
          }}>
            Connexion anonyme impossible : {authError}. Vérifiez que les connexions anonymes sont activées
            dans Supabase (Authentication &gt; Sign In / Providers).
          </div>
        )}

        <div style={{ marginBottom: 16 }}>
          <label htmlFor="pseudo" style={labelStyle}>Votre nom ou pseudo</label>
          <input id="pseudo" value={pseudo} onChange={(e) => setPseudo(e.target.value)} maxLength={40}
            placeholder="Ex : Sophie M." style={inputStyle} />
        </div>

        {!mode && (
          <div style={{ display: 'flex', gap: 12 }}>
            <button type="button" onClick={() => setMode('create')} style={btnStyle('#ffd764', '#0f0c29')}>Créer une session</button>
            <button type="button" onClick={() => setMode('join')} style={btnStyle('transparent', '#e8e0d0', '1px solid rgba(255,255,255,0.2)')}>Rejoindre</button>
          </div>
        )}

        {mode === 'create' && (
          <div style={{ background: 'rgba(255,215,100,0.06)', border: '1px solid rgba(255,215,100,0.2)', borderRadius: 16, padding: 18 }}>
            <p style={{ margin: '0 0 14px', fontSize: 14, color: '#ffd764', fontWeight: 700 }}>Nouvelle session (vous animez)</p>

            <div style={{ marginBottom: 14 }}>
              <label htmlFor="titre" style={labelStyle}>Titre (facultatif)</label>
              <input id="titre" value={titre} onChange={(e) => setTitre(e.target.value)} maxLength={80}
                placeholder="Ex : Formation T1 – circonscription Nord" style={inputStyle} />
            </div>

            <fieldset style={fieldset}>
              <legend style={labelStyle}>Mode de jeu</legend>
              <div style={{ display: 'flex', gap: 8 }}>
                <Toggle active={gameMode === 'groupes'} onClick={() => setGameMode('groupes')}>En groupes</Toggle>
                <Toggle active={gameMode === 'solo'} onClick={() => setGameMode('solo')}>Chacun pour soi</Toggle>
              </div>
              <p style={{ margin: '6px 0 0', fontSize: 11, lineHeight: 1.5, color: '#a09888' }}>
                {gameMode === 'groupes'
                  ? '1er vote individuel, échange oral, vote final, puis correction.'
                  : 'Un seul vote par question, puis correction.'}
              </p>
            </fieldset>

            {gameMode === 'groupes' && (
              <div style={{ marginBottom: 14 }}>
                <label htmlFor="nbg" style={labelStyle}>Nombre de groupes</label>
                <select id="nbg" value={nbGroupes} onChange={(e) => setNbGroupes(Number(e.target.value))} style={inputStyle}>
                  {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n} style={{ background: '#1a1735' }}>{n} groupes ({GROUP_NAMES.slice(0, n).join(', ')})</option>)}
                </select>
              </div>
            )}

            <fieldset style={fieldset}>
              <legend style={labelStyle}>Public</legend>
              <div style={{ display: 'flex', gap: 8 }}>
                {PUBLICS.map((p) => (
                  <Toggle key={p.id} active={publics.includes(p.id)} onClick={() => toggleIn(publics, setPublics, p.id)}>{p.label}</Toggle>
                ))}
              </div>
            </fieldset>

            <fieldset style={fieldset}>
              <legend style={labelStyle}>Domaines du CRCN-Édu</legend>
              {Object.entries(DOMAINES).map(([n, label]) => (
                <Check key={n} checked={domaines.includes(Number(n))} onChange={() => toggleIn(domaines, setDomaines, Number(n))}>
                  {n}. {label}
                </Check>
              ))}
            </fieldset>

            <div style={{ display: 'flex', gap: 10, marginBottom: 6 }}>
              <div style={{ flex: 1 }}>
                <label htmlFor="nb" style={labelStyle}>Questions</label>
                <select id="nb" value={nb} onChange={(e) => setNb(Number(e.target.value))} style={inputStyle}>
                  {NB_OPTIONS.map((n) => <option key={n} value={n} style={{ background: '#1a1735' }}>{n === 200 ? 'Toutes' : n}</option>)}
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label htmlFor="ordre" style={labelStyle}>Ordre</label>
                <select id="ordre" value={ordre} onChange={(e) => setOrdre(e.target.value)} style={inputStyle}>
                  <option value="domaine" style={{ background: '#1a1735' }}>Par domaine</option>
                  <option value="aleatoire" style={{ background: '#1a1735' }}>Aléatoire</option>
                </select>
              </div>
            </div>
            <p style={{ margin: '0 0 12px', fontSize: 12, color: disponibles > 0 || !catalogue ? '#a09888' : '#ff8a80' }}>
              {catalogue
                ? `${disponibles} question${disponibles > 1 ? 's' : ''} disponible${disponibles > 1 ? 's' : ''} avec ces filtres · ${Math.min(nb, disponibles)} tirée${Math.min(nb, disponibles) > 1 ? 's' : ''}`
                : 'Calcul des questions disponibles…'}
            </p>

            <fieldset style={fieldset}>
              <legend style={labelStyle}>Rythme</legend>
              <div style={{ display: 'flex', gap: 8 }}>
                {Object.entries(RYTHMES).map(([id, r]) => (
                  <Toggle key={id} active={rythme === id} onClick={() => setRythme(id)}>{r.label}</Toggle>
                ))}
              </div>
              <p style={{ margin: '6px 0 0', fontSize: 11, color: '#a09888' }}>
                {gameMode === 'groupes'
                  ? `1er vote ${RYTHMES[rythme].durations.vote1} s · échange ${RYTHMES[rythme].durations.exchange} s · vote final ${RYTHMES[rythme].durations.vote_final} s · correction ${RYTHMES[rythme].durations.reveal} s`
                  : `Vote ${RYTHMES[rythme].durations.vote_final} s · correction ${RYTHMES[rythme].durations.reveal} s`}
                {' '}(le chrono peut être mis en pause)
              </p>
            </fieldset>

            <Check checked={animateurJoue} onChange={() => setAnimateurJoue(!animateurJoue)}>Je réponds aussi aux questions</Check>
            <Check checked={inclureAValider} onChange={() => setInclureAValider(!inclureAValider)}>Inclure les questions « à valider »</Check>

            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              <button type="button" onClick={() => setMode(null)} style={btnStyle('rgba(255,255,255,0.06)', '#e8e0d0')}>Retour</button>
              <button type="button" onClick={handleCreate} disabled={loading || (catalogue && disponibles === 0)} style={btnStyle('#ffd764', '#0f0c29')}>
                {loading ? '…' : 'Créer la session'}
              </button>
            </div>
          </div>
        )}

        {mode === 'join' && (
          <div style={{ background: 'rgba(79,195,247,0.07)', border: '1px solid rgba(79,195,247,0.2)', borderRadius: 16, padding: 18 }}>
            <label htmlFor="code" style={{ ...labelStyle, color: '#4fc3f7' }}>Code de session</label>
            <input id="code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={5}
              placeholder="A3F9K" autoComplete="off"
              style={{ ...inputStyle, border: '1px solid rgba(79,195,247,0.35)', color: '#4fc3f7', fontSize: 20, fontWeight: 700, letterSpacing: 4, textAlign: 'center', marginBottom: 14 }} />
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" onClick={() => setMode(null)} style={btnStyle('rgba(255,255,255,0.06)', '#e8e0d0')}>Retour</button>
              <button type="button" onClick={handleJoin} disabled={loading} style={btnStyle('#4fc3f7', '#0f0c29')}>{loading ? '…' : 'Rejoindre'}</button>
            </div>
          </div>
        )}

        {error && <p role="alert" style={{ color: '#ff8a80', fontSize: 13, textAlign: 'center', marginTop: 12 }}>{error}</p>}

        <p style={{ textAlign: 'center', marginTop: 26, fontSize: 11, color: '#a09888', lineHeight: 1.6 }}>
          Aucun compte n&apos;est créé : vos réponses sont rattachées à un identifiant anonyme, le temps de la session.
        </p>
      </div>
    </div>
  )
}
