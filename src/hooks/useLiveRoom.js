// Synchronisation d'une salle Pix+ Édu Live (inspiré du moteur d'Éthiq·IA).
//
// Sources de vérité :
//   * rooms (phase, question en cours, échéance du chrono, compteurs) : Realtime
//   * room_players / room_groups : Realtime
//   * ses propres réponses : lecture directe (RLS : chacun ne lit que les siennes)
//   * répartitions et moyennes : get_stats() ; correction : get_correction()
import { supabase } from '../supabase.js'
import { useCallback, useEffect, useRef, useState } from 'react'

const TICK_INTERVAL_MS = 2000
const STATS_POLL_MS = 4000

// Realtime renvoie parfois des horodatages sans fuseau : on force l'UTC.
function parseUtcTimestamp(value) {
  if (!value) return null
  const hasTimezone = /Z$|[+-]\d{2}:?\d{2}$/.test(value)
  return new Date(hasTimezone ? value : `${value.replace(' ', 'T')}Z`).getTime()
}

function upsertRow(list, payload) {
  if (payload.eventType === 'DELETE') return list.filter((row) => row.id !== payload.old.id)
  const exists = list.some((row) => row.id === payload.new.id)
  return exists ? list.map((row) => (row.id === payload.new.id ? payload.new : row)) : [...list, payload.new]
}

export function useLiveRoom(roomId) {
  const [userId, setUserId] = useState(null)
  const [authError, setAuthError] = useState(null)
  const [room, setRoom] = useState(null)
  const [roomLoaded, setRoomLoaded] = useState(false)
  const [players, setPlayers] = useState([])
  const [groups, setGroups] = useState([])
  const [questions, setQuestions] = useState({})
  const [myAnswer, setMyAnswer] = useState(null)
  const [stats, setStats] = useState(null)
  const [correction, setCorrection] = useState(null)
  const [secondsLeft, setSecondsLeft] = useState(null)
  const clockOffsetRef = useRef(0)

  // 1. Connexion anonyme (auth.uid() est nécessaire côté serveur)
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.user) { if (!cancelled) setUserId(session.user.id); return }
      const { data, error } = await supabase.auth.signInAnonymously()
      if (error) { setAuthError(error.message); return }
      if (!cancelled) setUserId(data.user.id)
    })()
    return () => { cancelled = true }
  }, [])

  // 2. Calage de l'horloge sur celle du serveur
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    ;(async () => {
      const t0 = Date.now()
      const { data, error } = await supabase.rpc('now_utc')
      const t1 = Date.now()
      if (cancelled || error || !data) return
      clockOffsetRef.current = new Date(data).getTime() - (t0 + (t1 - t0) / 2)
    })()
    return () => { cancelled = true }
  }, [userId])

  // 3. Chargement de la salle + abonnements Realtime
  useEffect(() => {
    if (!roomId || !userId) return
    let active = true
    setRoomLoaded(false)
    ;(async () => {
      const [{ data: r }, { data: p }, { data: g }] = await Promise.all([
        supabase.from('rooms').select('*').eq('id', roomId).maybeSingle(),
        supabase.from('room_players').select('*').eq('room_id', roomId),
        supabase.from('room_groups').select('*').eq('room_id', roomId).order('ordre'),
      ])
      if (!active) return
      setRoom(r ?? null)
      setPlayers(p ?? [])
      setGroups(g ?? [])
      setRoomLoaded(true)
      if (r) supabase.rpc('set_connected', { p_room_id: roomId, p_connected: true })
    })()

    const channel = supabase
      .channel(`room-${roomId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
        (payload) => setRoom(payload.new))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_players', filter: `room_id=eq.${roomId}` },
        (payload) => setPlayers((prev) => upsertRow(prev, payload)))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_groups', filter: `room_id=eq.${roomId}` },
        (payload) => setGroups((prev) => upsertRow(prev, payload)))
      .subscribe()

    const onLeave = () => { supabase.rpc('set_connected', { p_room_id: roomId, p_connected: false }) }
    window.addEventListener('pagehide', onLeave)

    return () => {
      active = false
      window.removeEventListener('pagehide', onLeave)
      supabase.removeChannel(channel)
    }
  }, [roomId, userId])

  // 4. Questions de la session (sans les bonnes réponses)
  const sequenceKey = room?.card_sequence?.join(',') ?? ''
  useEffect(() => {
    if (!sequenceKey) return
    let active = true
    supabase.from('questions').select('*').in('id', sequenceKey.split(',')).then(({ data }) => {
      if (!active || !data) return
      setQuestions(Object.fromEntries(data.map((q) => [q.id, q])))
    })
    return () => { active = false }
  }, [sequenceKey])

  // 5. Filet de sécurité : fait avancer la phase quand le délai est écoulé
  useEffect(() => {
    if (!roomId || !room || room.phase === 'lobby' || room.phase === 'done') return
    const id = setInterval(() => {
      supabase.rpc('tick_room', { p_room_id: roomId }).then(({ error }) => {
        if (error) console.warn('tick_room:', error.message)
      })
    }, TICK_INTERVAL_MS)
    return () => clearInterval(id)
  }, [roomId, room?.phase])

  // 6. Compte à rebours dérivé de l'échéance serveur
  useEffect(() => {
    if (!room?.phase_deadline) { setSecondsLeft(null); return }
    const deadline = parseUtcTimestamp(room.phase_deadline)
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((deadline - (Date.now() + clockOffsetRef.current)) / 1000)))
    tick()
    const id = setInterval(tick, 250)
    return () => clearInterval(id)
  }, [room?.phase_deadline])

  // 7. Ma réponse, la correction et les statistiques de la question en cours
  const currentQuestionId = room?.card_sequence?.[room.current_index] ?? null
  const myPlayer = players.find((p) => p.user_id === userId) ?? null

  const refreshMine = useCallback(async () => {
    if (!roomId || !currentQuestionId || !myPlayer) return
    const { data } = await supabase.from('room_answers').select('*')
      .eq('room_id', roomId).eq('question_id', currentQuestionId).eq('player_id', myPlayer.id).maybeSingle()
    setMyAnswer(data ?? null)
  }, [roomId, currentQuestionId, myPlayer?.id])

  const refreshStats = useCallback(async () => {
    if (!roomId || !currentQuestionId) return
    const { data, error } = await supabase.rpc('get_stats', { p_room_id: roomId, p_question_id: currentQuestionId })
    if (!error) setStats(data)
  }, [roomId, currentQuestionId])

  const refreshCorrection = useCallback(async () => {
    if (!roomId || !currentQuestionId) return
    const { data, error } = await supabase.rpc('get_correction', { p_room_id: roomId, p_question_id: currentQuestionId })
    if (!error) setCorrection(data)
  }, [roomId, currentQuestionId])

  // Nouvelle question : on repart de zéro
  useEffect(() => {
    setMyAnswer(null); setStats(null); setCorrection(null)
  }, [currentQuestionId])

  const phase = room?.phase
  useEffect(() => {
    if (!phase || phase === 'lobby' || phase === 'done') return
    refreshMine(); refreshStats()
    if (phase === 'reveal') refreshCorrection()
  }, [phase, currentQuestionId, refreshMine, refreshStats, refreshCorrection])

  // Les compteurs de la salle changent à chaque vote : on actualise les chiffres
  useEffect(() => {
    if (!phase || phase === 'lobby' || phase === 'done') return
    refreshStats()
  }, [room?.n_vote1, room?.n_final]) // eslint-disable-line react-hooks/exhaustive-deps

  // Relève régulière (au cas où un événement Realtime se perd)
  useEffect(() => {
    if (!phase || phase === 'lobby' || phase === 'done') return
    const id = setInterval(refreshStats, STATS_POLL_MS)
    return () => clearInterval(id)
  }, [phase, refreshStats])

  // Après son vote final, la correction s'affiche tout de suite
  useEffect(() => {
    if (myAnswer?.final && !correction) refreshCorrection()
  }, [myAnswer?.final, correction, refreshCorrection])

  // 8. Actions
  const rpc = async (name, params) => {
    const { data, error } = await supabase.rpc(name, params)
    if (error) throw error
    return data
  }

  const createRoom = useCallback(async (params) => (await rpc('create_room', params))[0], [])
  const joinRoom = useCallback(async (code, pseudo) => (await rpc('join_room', { p_code: code, p_pseudo: pseudo }))[0], [])
  const chooseGroup = useCallback((groupId) => rpc('choose_group', { p_room_id: roomId, p_group_id: groupId }), [roomId])
  const autoAssignGroups = useCallback(() => rpc('auto_assign_groups', { p_room_id: roomId }), [roomId])
  const startGame = useCallback(() => rpc('start_game', { p_room_id: roomId }), [roomId])
  const forceAdvance = useCallback(() => rpc('force_advance', { p_room_id: roomId }), [roomId])
  const pauseTimer = useCallback(() => rpc('pause_timer', { p_room_id: roomId }), [roomId])
  const resumeTimer = useCallback(() => rpc('resume_timer', { p_room_id: roomId, p_seconds: null }), [roomId])
  const endSession = useCallback(() => rpc('end_session', { p_room_id: roomId }), [roomId])
  const getBilan = useCallback(() => rpc('get_bilan', { p_room_id: roomId }), [roomId])
  const getCorrectionFor = useCallback((questionId) => rpc('get_correction', { p_room_id: roomId, p_question_id: questionId }), [roomId])

  const submitVote = useCallback(async (choices) => {
    const result = await rpc('submit_vote', { p_room_id: roomId, p_question_id: currentQuestionId, p_choices: choices })
    if (result && result.bonnes) setCorrection(result)
    await refreshMine()
    refreshStats()
    return result
  }, [roomId, currentQuestionId, refreshMine, refreshStats])

  const isHost = !!(room && userId && room.host_user_id === userId)
  const playersOnly = players.filter((p) => p.role === 'joueur')
  const connectedPlayers = playersOnly.filter((p) => p.connected)

  return {
    userId, authError, room, roomLoaded, players, playersOnly, connectedPlayers, groups, questions,
    myPlayer, isHost, isAnimateurOnly: myPlayer?.role === 'animateur',
    currentQuestionId, currentQuestion: questions[currentQuestionId] ?? null,
    myAnswer, stats, correction, secondsLeft,
    createRoom, joinRoom, chooseGroup, autoAssignGroups, startGame, submitVote, forceAdvance,
    pauseTimer, resumeTimer, endSession, getBilan, getCorrectionFor,
  }
}
