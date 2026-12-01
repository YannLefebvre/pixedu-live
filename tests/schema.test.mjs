// Partie simulée sur un Postgres embarqué (PGlite) qui imite Supabase.
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'

const ROOT = new URL('../supabase/', import.meta.url).pathname
const db = new PGlite()
process.on('unhandledRejection', (e) => { console.error('ERREUR SQL :', e.message, e.where ?? ''); process.exit(2) })
let failures = 0
const ok = (cond, msg) => { if (!cond) failures++; console.log(`${cond ? '✔' : '✘'} ${msg}`) }

await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  create publication supabase_realtime;
`)
await db.exec(fs.readFileSync(ROOT + '01_schema.sql', 'utf8'))
await db.exec(fs.readFileSync(ROOT + '01_schema.sql', 'utf8')) // rejouable ?
ok(true, 'schéma exécuté deux fois sans erreur')
await db.exec(fs.readFileSync(ROOT + '02_questions.sql', 'utf8'))
const nq = (await db.query('select count(*)::int n from questions')).rows[0].n
const nk = (await db.query('select count(*)::int n from question_keys')).rows[0].n
ok(nq === 117 && nk >= 100, `banque importée : ${nq} questions, ${nk} clés`)

const U = {}
for (const n of ['H', 'A', 'B', 'C', 'D', 'E']) {
  U[n] = crypto.randomUUID()
  await db.query('insert into auth.users values ($1)', [U[n]])
}

// exécute une requête en tant qu'utilisateur authentifié (rôle + RLS)
async function as(user, sql, params = []) {
  await db.exec(`reset role; select set_config('test.uid', '${U[user]}', false); set role authenticated;`)
  try {
    return (await db.query(sql, params)).rows
  } finally {
    await db.exec('reset role')
  }
}
async function expectError(user, sql, params, pattern, label) {
  try { await as(user, sql, params); ok(false, label + ' (aucune erreur)') }
  catch (e) { ok(pattern.test(e.message), `${label} → « ${e.message} »`) }
}
const room = async (id) => (await db.query('select * from rooms where id = $1', [id])).rows[0]

// ---------------------------------------------------------------- création
const [cr] = await as('H', `select * from create_room($1, 'groupes', 'Test', '{1D,2D}', '{1,3}', 4, false, 'domaine',
  '{Mauve,Bleu}', false, null, null)`, ['Animatrice'])
ok(cr.nb_questions === 4, `salle créée (code ${cr.code}, ${cr.nb_questions} questions)`)
const R = cr.room_id
let r = await room(R)
const qs = (await db.query('select id, domaine, type, propositions from questions where id = any($1)', [r.card_sequence])).rows
ok(qs.every((q) => [1, 3].includes(q.domaine)), 'filtre domaines respecté : ' + r.card_sequence.join(', '))
const groups = (await db.query('select * from room_groups where room_id = $1 order by ordre', [R])).rows
ok(groups.length === 2 && groups[0].nom === 'Mauve', 'deux groupes créés')

for (const [u, p] of [['A', 'Ana'], ['B', 'Bruno'], ['C', 'Chloé'], ['D', 'Dina']]) await as(u, 'select * from join_room($1, $2)', [cr.code.toLowerCase(), p])
await as('A', 'select choose_group($1, $2)', [R, groups[0].id])
await as('B', 'select choose_group($1, $2)', [R, groups[0].id])
await as('C', 'select choose_group($1, $2)', [R, groups[1].id])
// D reste sans groupe (participant individuel)
await expectError('A', 'select start_game($1)', [R], /animateur/, 'un joueur ne peut pas lancer la partie')
await as('H', 'select start_game($1)', [R])
r = await room(R)
ok(r.phase === 'vote1', 'partie lancée en 1er vote')
await as('E', 'select * from join_room($1, $2)', [cr.code, 'Éric'])
ok(true, 'arrivée en cours de partie acceptée')

// ----------------------------------------------------------- question 1
const q1 = qs.find((q) => q.id === r.card_sequence[0])
const keys1 = (await db.query('select bonnes from question_keys where question_id = $1', [q1.id])).rows[0].bonnes
const ids1 = q1.propositions.map((p) => p.id)
const wrong1 = ids1.filter((i) => !keys1.includes(i))
console.log(`  Q1 ${q1.id} (${q1.type}) bonnes=${keys1} mauvaises=${wrong1}`)

await expectError('H', 'select submit_vote($1,$2,$3)', [R, q1.id, [keys1[0]]], /animateur ne vote pas/, 'l\'animateur non joueur ne vote pas')
await expectError('A', 'select submit_vote($1,$2,$3)', [R, q1.id, ['zz']], /Proposition inconnue/, 'proposition inconnue refusée')
await expectError('A', 'select submit_vote($1,$2,$3)', [R, q1.id, []], /au moins une/, 'vote vide refusé')
if (q1.type === 'unique') await expectError('A', 'select submit_vote($1,$2,$3)', [R, q1.id, ids1.slice(0, 2)], /seule réponse/, 'deux réponses refusées pour une question à réponse unique')

// E a rejoint après le lancement : 5 joueurs attendus
ok((await db.query('select _expected_players($1) n', [R])).rows[0].n === 5, '5 joueurs attendus (animatrice exclue, E arrivée en cours)')
await as('A', 'select submit_vote($1,$2,$3)', [R, q1.id, keys1])
await as('A', 'select submit_vote($1,$2,$3)', [R, q1.id, keys1]) // re-vote au 1er tour : autorisé, compté une fois
await as('B', 'select submit_vote($1,$2,$3)', [R, q1.id, [wrong1[0]]])
await as('C', 'select submit_vote($1,$2,$3)', [R, q1.id, [keys1[0]]])
await as('D', 'select submit_vote($1,$2,$3)', [R, q1.id, [wrong1[0]]])
r = await room(R)
ok(r.phase === 'vote1' && r.n_vote1 === 4, `toujours en 1er vote tant que E n'a pas voté (n_vote1=${r.n_vote1})`)
const statsEarly = (await as('B', 'select get_stats($1,$2) s', [R, q1.id]))[0].s
ok(statsEarly.options.every((o) => o.vote1_salle === null), 'répartition du 1er vote cachée pendant le 1er vote')
await as('E', 'select set_connected($1, false)', [R])
r = await room(R)
ok(r.phase === 'exchange', 'le départ de E débloque le passage à l\'échange')

let s = (await as('B', 'select get_stats($1,$2) s', [R, q1.id]))[0].s
const sumVote1 = s.options.reduce((t, o) => t + Number(o.vote1_salle), 0)
ok(s.nb_vote1_salle === 4 && sumVote1 >= 4, `échange : répartition salle visible (${s.options.map((o) => o.id + ':' + o.vote1_salle).join(' ')})`)
ok(s.nb_vote1_groupe === 2, 'échange : répartition du groupe Mauve visible pour B (2 votants)')
ok(s.scores === null && s.options.every((o) => o.final_salle === null), 'échange : aucun score ni vote final visible')
const corrB = (await as('B', 'select get_correction($1,$2) c', [R, q1.id]))[0].c
ok(corrB === null, 'échange : correction invisible')
const sD = (await as('D', 'select get_stats($1,$2) s', [R, q1.id]))[0].s
ok(sD.nb_vote1_groupe === null && sD.membres_groupe === null, 'D sans groupe : pas de statistiques de groupe')

await as('H', 'select force_advance($1)', [R])
r = await room(R)
ok(r.phase === 'vote_final', 'animatrice passe au vote final')

const corrA = (await as('A', 'select submit_vote($1,$2,$3) c', [R, q1.id, keys1]))[0].c
ok(Number(corrA.score_final) === 1 && JSON.stringify(corrA.bonnes) === JSON.stringify(keys1), `A reçoit sa correction immédiate (score ${corrA.score_final})`)
await expectError('A', 'select submit_vote($1,$2,$3)', [R, q1.id, keys1], /déjà enregistrée/, 'vote final non modifiable')
ok((await as('B', 'select get_correction($1,$2) c', [R, q1.id]))[0].c === null, 'B n\'a pas voté : toujours pas de correction pour lui')
s = (await as('B', 'select get_stats($1,$2) s', [R, q1.id]))[0].s
ok(s.scores === null && s.options.every((o) => o.final_salle === null), 'B ne voit pas les résultats du vote final des autres')
s = (await as('A', 'select get_stats($1,$2) s', [R, q1.id]))[0].s
ok(s.scores && Number(s.scores.moi.final) === 1, 'A voit ses scores et la répartition finale')

// B change pour une réponse partielle ; C ne revote pas (garde son 1er vote) ; D vote
const partial = keys1.length > 1 ? [keys1[0], wrong1[0]] : [keys1[0]]
const corrBf = (await as('B', 'select submit_vote($1,$2,$3) c', [R, q1.id, partial]))[0].c
const expectedB = keys1.length > 1 ? Math.max(0, (1 - 1) / keys1.length) : 1
ok(Math.abs(Number(corrBf.score_final) - expectedB) < 0.001, `score partiel de B = ${corrBf.score_final} (attendu ${expectedB.toFixed(3)})`)
await as('D', 'select submit_vote($1,$2,$3)', [R, q1.id, keys1])
r = await room(R)
ok(r.phase === 'vote_final', 'C n\'a pas revoté : on attend encore')
await db.exec(`update rooms set phase_deadline = now() - interval '1 second' where id = '${R}'`)
await as('C', 'select tick_room($1)', [R])
r = await room(R)
ok(r.phase === 'reveal', 'délai écoulé : passage à la correction collective')
const cC = (await as('C', 'select get_correction($1,$2) c', [R, q1.id]))[0].c
ok(cC && JSON.stringify(cC.mon_final) === JSON.stringify([keys1[0]].sort()), 'C garde son 1er vote comme réponse finale et voit la correction')
s = (await as('C', 'select get_stats($1,$2) s', [R, q1.id]))[0].s
ok(s.groupes.length === 2 && s.scores.groupe && s.scores.salle, `scores groupe Bleu ${s.scores.groupe.final} / salle ${s.scores.salle.final}`)

// -------------------------------------------------------------- sécurité
await expectError('B', 'select * from question_keys', [], /permission denied/, 'question_keys illisible par un joueur')
const rowsB = await as('B', 'select * from room_answers')
ok(rowsB.length === 1, `B ne lit que ses propres réponses (${rowsB.length} ligne)`)
await expectError('B', `update rooms set phase = 'done'`, [], /permission denied/, 'un joueur ne peut pas modifier la salle')
await expectError('B', 'select _score($1, $2)', [q1.id, keys1], /permission denied/, 'fonction interne de score inaccessible')
const qcols = Object.keys((await as('B', 'select * from questions limit 1'))[0])
ok(!JSON.stringify((await as('B', 'select propositions from questions'))).includes('"correcte"'), 'les propositions lues par les joueurs ne contiennent pas les bonnes réponses')

// score partiel sur une question à plusieurs réponses
const multi = (await db.query(`select q.id, k.bonnes, q.propositions from questions q join question_keys k on k.question_id = q.id where q.type = 'multiple' and cardinality(k.bonnes) = 3 limit 1`)).rows[0]
const mWrong = multi.propositions.map((p) => p.id).filter((x) => !multi.bonnes.includes(x))
const sc = async (c) => Number((await db.query('select _score($1, $2) s', [multi.id, c])).rows[0].s)
ok(await sc(multi.bonnes) === 1, `${multi.id} : 3 bonnes sur 3 → 1`)
ok(Math.abs(await sc(multi.bonnes.slice(0, 2)) - 0.667) < 0.001, '2 bonnes, 0 mauvaise → 0,667')
ok(Math.abs(await sc([...multi.bonnes.slice(0, 2), mWrong[0]]) - 0.333) < 0.001, '2 bonnes, 1 mauvaise → 0,333')
ok(await sc([multi.bonnes[0], ...mWrong.slice(0, 2)]) === 0, '1 bonne, 2 mauvaises → 0 (plancher)')
ok(await sc([...multi.bonnes, ...mWrong]) === 0 || mWrong.length < 3, 'tout cocher ne rapporte rien quand il y a autant de pièges que de bonnes réponses')

// --------------------------------------------- pause, questions suivantes
await as('H', 'select pause_timer($1)', [R])
r = await room(R)
ok(r.phase_deadline === null && r.paused_remaining > 0, `chrono en pause (${r.paused_remaining}s restantes)`)
await as('H', 'select resume_timer($1)', [R])
r = await room(R)
ok(r.phase_deadline !== null, 'chrono relancé')
await as('H', 'select force_advance($1)', [R])
r = await room(R)
ok(r.phase === 'vote1' && r.current_index === 1 && r.n_vote1 === 0, 'question 2 lancée, compteurs remis à zéro')
for (let i = 1; i < 4; i++) {
  r = await room(R)
  const q = qs.find((x) => x.id === r.card_sequence[i])
  const k = (await db.query('select bonnes from question_keys where question_id = $1', [q.id])).rows[0].bonnes
  for (const u of ['A', 'B', 'C', 'D']) await as(u, 'select submit_vote($1,$2,$3)', [R, q.id, u === 'B' ? [q.propositions.map((p) => p.id).find((x) => !k.includes(x))] : k])
  r = await room(R)
  if (r.phase !== 'exchange') { ok(false, `Q${i + 1} : pas d'échange (${r.phase})`); break }
  await as('H', 'select force_advance($1)', [R])
  for (const u of ['A', 'B', 'C', 'D']) await as(u, 'select submit_vote($1,$2,$3)', [R, q.id, u === 'D' && i === 3 ? [q.propositions.map((p) => p.id).find((x) => !k.includes(x))] : k])
  r = await room(R)
  ok(r.phase === 'reveal', `Q${i + 1} jouée jusqu'à la correction`)
  await expectError('A', 'select get_bilan($1)', [R], /fin de la session/, 'bilan indisponible en cours de partie')
  await as('H', 'select force_advance($1)', [R])
}
r = await room(R)
ok(r.phase === 'done', 'session terminée après la dernière question')

const bA = (await as('A', 'select get_bilan($1) b', [R]))[0].b
ok(bA.nb_questions === 4 && bA.animateur === null, `bilan d'Ana : moyenne ${bA.global.moi}, groupe ${bA.global.groupe}, salle ${bA.global.salle}`)
ok(bA.domaines.length >= 1 && bA.competences.length >= 1 && bA.mes_questions.length === 4, `bilan par domaine (${bA.domaines.map((d) => 'D' + d.domaine + '=' + d.moi).join(', ')}) et compétence (${bA.competences.length})`)
const bH = (await as('H', 'select get_bilan($1) b', [R]))[0].b
ok(bH.animateur && bH.animateur.joueurs.length === 5 && bH.animateur.questions.length === 4, 'bilan animatrice : 5 joueurs, 4 questions')
ok(bH.animateur.questions.some((q) => q.piege), 'bilan animatrice : proposition-piège identifiée')
console.log('  bilan animatrice (questions) :', JSON.stringify(bH.animateur.questions.map((q) => [q.question_id, q.moyenne_vote1, q.moyenne_final, q.piege])))

// ---------------------------------------------------- mode solo + arrêt
const [cr2] = await as('A', `select * from create_room($1, 'solo', '', '{2D}', '{2,4}', 3, true, 'aleatoire', '{}', true, '{"vote_final":30,"reveal":10}'::jsonb, null)`, ['Ana'])
await as('B', 'select * from join_room($1,$2)', [cr2.code, 'Bruno'])
await as('A', 'select start_game($1)', [cr2.room_id])
r = await room(cr2.room_id)
ok(r.phase === 'vote_final' && r.mode === 'solo', 'mode solo : on va directement au vote')
const qx = (await db.query('select * from questions where id = $1', [r.card_sequence[0]])).rows[0]
const kx = (await db.query('select bonnes from question_keys where question_id = $1', [qx.id])).rows[0].bonnes
const cx = (await as('A', 'select submit_vote($1,$2,$3) c', [cr2.room_id, qx.id, kx]))[0].c
ok(Number(cx.score_final) === 1, 'solo : correction immédiate')
await as('A', 'select end_session($1)', [cr2.room_id])
r = await room(cr2.room_id)
ok(r.phase === 'done' && r.card_sequence.length === 1, 'arrêt anticipé : bilan limité à la question jouée')
const b2 = (await as('B', 'select get_bilan($1) b', [cr2.room_id]))[0].b
ok(b2.global.mes_reponses === 0 && b2.nb_questions === 1, 'Bruno n\'a pas répondu : bilan vide mais valide')

const [crB] = await as('H', `select * from create_room('X', 'solo', '', '{1D,2D}', '{1,2,3,4,5}', 5, false, 'domaine', '{}', true, null, null)`)
const seqB = (await room(crB.room_id)).card_sequence
const domsB = (await db.query('select distinct domaine from questions where id = any($1)', [seqB])).rows.map((x) => x.domaine).sort()
ok(domsB.length === 5, `tirage de 5 questions sur 5 domaines : une par domaine (${domsB.join(',')})`)
const ordB = (await db.query('select id, domaine from questions where id = any($1)', [seqB])).rows
const doms = seqB.map((id) => ordB.find((x) => x.id === id).domaine)
ok(doms.every((d, i) => i === 0 || d >= doms[i - 1]), `ordre par domaine respecté (${doms.join(' ')})`)
const [cr3] = await as('H', `select * from create_room($1, 'groupes', '', '{1D}', '{5}', 50, false, 'domaine', '{G1}', true, null, null)`, ['X']).catch((e) => [{ err: e.message }])
console.log('  domaine 5 en 1D :', cr3.err ?? `${cr3.nb_questions} questions`)

console.log(failures ? `\n${failures} ÉCHEC(S)` : '\nTous les tests passent')
process.exit(failures ? 1 : 0)
