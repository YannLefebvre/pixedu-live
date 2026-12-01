import { COMPETENCES, DOMAINES } from './referentiel.js'
import { fmtPct, stripHtml, questionLabel } from './format.js'

const M = 18
const W = 210
const H = 297
const CW = W - M * 2
const BOTTOM = H - M - 6
const TITLE = [20, 20, 20]
const BODY = [50, 50, 50]
const MUTED = [115, 115, 115]
const COL = { moi: [33, 150, 210], groupe: [150, 90, 170], salle: [120, 120, 120] }

export async function generateBilanPdf({ room, bilan, questions, pseudo, showMe, isHost }) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  let y = M

  const space = (need) => { if (y + need > BOTTOM) { doc.addPage(); y = M } }
  const text = (t, { size = 10, style = 'normal', color = BODY, gap = 4.5, x = M, width = CW } = {}) => {
    doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(...color)
    const lines = doc.splitTextToSize(String(t), width - (x - M))
    space(lines.length * size * 0.42 + gap)
    doc.text(lines, x, y)
    y += lines.length * size * 0.42 + gap
  }
  const h2 = (t) => { space(14); y += 3; text(t, { size: 13, style: 'bold', color: TITLE, gap: 3 }) }

  // barre de taux de réussite
  const bar = (label, value, color) => {
    if (value === null || value === undefined) return
    space(6)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...MUTED)
    doc.text(label, M + 2, y)
    doc.setFillColor(235, 235, 235); doc.rect(M + 26, y - 3, 110, 3.2, 'F')
    doc.setFillColor(...color); doc.rect(M + 26, y - 3, 110 * Math.max(0, Math.min(1, Number(value))), 3.2, 'F')
    doc.setTextColor(...BODY); doc.text(fmtPct(value), M + 140, y)
    y += 5
  }
  const block = (title, sub, item, hasGroup) => {
    space(28)
    text(title, { size: 10.5, style: 'bold', color: TITLE, gap: sub ? 1.5 : 3 })
    if (sub) text(sub, { size: 8.5, color: MUTED, gap: 3 })
    if (showMe) bar('Vous', item.moi, COL.moi)
    if (hasGroup) bar('Groupe', item.groupe, COL.groupe)
    bar('Salle', item.salle, COL.salle)
    y += 2
  }

  // En-tête
  text('Pix+ Édu Live', { size: 22, style: 'bold', color: TITLE, gap: 3 })
  text('Bilan de session · positionnement CRCN-Édu', { size: 13, color: MUTED, gap: 4 })
  text([
    room.titre || null,
    `Session ${room.code}`,
    new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }),
    `${bilan.nb_questions} questions`,
    room.mode === 'groupes' ? 'en groupes' : 'chacun pour soi',
  ].filter(Boolean).join(' · '), { size: 9.5, color: MUTED, gap: 3 })
  if (showMe && pseudo) text(`Participant : ${pseudo}${bilan.mon_groupe ? ` · groupe ${bilan.mon_groupe.nom}` : ''}`, { size: 10, gap: 3 })
  doc.setDrawColor(200, 200, 200); doc.line(M, y, W - M, y); y += 6

  const g = bilan.global
  const hasGroup = !!bilan.mon_groupe
  if (showMe) {
    h2('Résultats globaux')
    bar('Vous', g.moi, COL.moi)
    if (room.mode === 'groupes' && g.moi_vote1 != null) text(`Au 1er vote, avant l'échange : ${fmtPct(g.moi_vote1)}`, { size: 8.5, color: MUTED, x: M + 2, gap: 2 })
    if (hasGroup) bar('Groupe', g.groupe, COL.groupe)
    bar('Salle', g.salle, COL.salle)
    text(`Taux de réussite moyen (barème partiel : bonnes cases cochées moins mauvaises cases, divisé par le nombre de bonnes réponses, jamais négatif). ${g.mes_reponses} réponse(s) sur ${bilan.nb_questions} questions. Positionnement indicatif : il ne remplace pas un parcours ou une certification Pix+ Édu.`, { size: 8.5, color: MUTED, gap: 2 })

    h2('Par domaine du CRCN-Édu')
    bilan.domaines.forEach((d) => block(`${d.domaine}. ${DOMAINES[d.domaine]}`, `${d.nb_questions} question(s)`, d, hasGroup))

    h2('Par compétence')
    bilan.competences.forEach((c) => block(`${c.competence} · ${COMPETENCES[c.competence] ?? ''}`,
      `${c.nb_questions} question(s)${c.nb_questions < 3 ? ' · trop peu pour conclure' : ''}`, c, hasGroup))

    h2('Mes réponses')
    bilan.mes_questions.forEach((q) => {
      const qq = questions[q.question_id]
      const label = qq ? questionLabel(qq, 220) : q.question_id
      const score = q.final_score == null ? 'sans réponse' : `${fmtPct(q.final_score)}`
      text(`${q.ordre}. ${label}`, { size: 9, gap: 1 })
      text(`${q.competence ?? ''} · votre score : ${score} · salle : ${fmtPct(q.salle)}`, { size: 8.5, color: MUTED, x: M + 4, gap: 3 })
    })
  }

  if (isHost && bilan.animateur) {
    if (showMe) { doc.addPage(); y = M }
    h2('Vue animateur · questions à reprendre')
    ;[...bilan.animateur.questions]
      .sort((a, b) => Number(a.moyenne_final ?? 2) - Number(b.moyenne_final ?? 2))
      .forEach((q) => {
        const qq = questions[q.question_id]
        const piege = q.piege && qq ? qq.propositions.find((p) => p.id === q.piege.id) : null
        text(`${q.ordre}. ${qq ? questionLabel(qq, 220) : q.question_id}`, { size: 9, gap: 1 })
        text(`${q.competence ?? ''} · ${q.nb} réponses · réussite ${fmtPct(q.moyenne_final)}${room.mode === 'groupes' && q.moyenne_vote1 != null ? ` (1er vote ${fmtPct(q.moyenne_vote1)})` : ''}`, { size: 8.5, color: MUTED, x: M + 4, gap: piege ? 1 : 3 })
        if (piege) text(`Piège le plus choisi (${q.piege.nb}) : ${stripHtml(piege.texte_html)}`, { size: 8.5, color: [190, 70, 60], x: M + 4, gap: 3 })
      })

    if (bilan.animateur.groupes.length) {
      h2('Groupes')
      bilan.animateur.groupes.forEach((gr) => text(`${gr.nom} : ${fmtPct(gr.moyenne_final)} (1er vote ${fmtPct(gr.moyenne_vote1)})`, { size: 9.5, gap: 2.5 }))
    }

    h2('Participants (taux de réussite par domaine)')
    bilan.animateur.joueurs.forEach((j) => {
      const doms = Object.keys(DOMAINES).map((d) => (j.domaines?.[d] != null ? `D${d} ${fmtPct(j.domaines[d])}` : null)).filter(Boolean).join(' · ')
      text(`${j.pseudo}${j.groupe ? ` (${j.groupe})` : ''} : ${fmtPct(j.moyenne_final)}${doms ? ` · ${doms}` : ''}`, { size: 9, gap: 2.5 })
    })
  }

  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED)
    doc.text(`Pix+ Édu Live · session ${room.code} · page ${i}/${pages}`, M, H - 10)
  }
  doc.save(`bilan-pixedu-${room.code}${showMe && pseudo ? `-${pseudo.replace(/[^\p{L}\p{N}]+/gu, '_')}` : ''}.pdf`)
}
