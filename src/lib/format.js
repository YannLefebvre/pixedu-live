// Score sur 1 point, affiché à la française : 0,33
export function fmtScore(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '–'
  return Number(value).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// Score en pourcentage de réussite : 67 %
export function fmtPct(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '–'
  return `${Math.round(Number(value) * 100)} %`
}

export function pct(count, total) {
  return total > 0 ? Math.round((Number(count) / total) * 100) : 0
}

// Le contenu des questions vient de la banque (fichier maintenu par l'équipe).
// Par précaution, on retire tout ce qui pourrait exécuter du code.
export function safeHtml(html) {
  return String(html ?? '')
    .replace(/<\s*(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|iframe|object|embed)[^>]*\/?>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"')
}

export function stripHtml(html) {
  const div = document.createElement('div')
  div.innerHTML = safeHtml(html)
  return (div.textContent || '').replace(/\s+/g, ' ').trim()
}

export function imageUrl(name) {
  return name ? `${import.meta.env.BASE_URL}images/${name}` : null
}

export function truncate(text, max = 120) {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

// Libellé lisible hors contexte : une question très courte (« Niveau 3 : »)
// est précédée du début de sa consigne.
export function questionLabel(q, max = 130) {
  if (!q) return ''
  const enonce = stripHtml(q.enonce_html)
  if (enonce.length >= 45 || !q.contexte_html) return truncate(enonce, max)
  return truncate(`${truncate(stripHtml(q.contexte_html), 80)} — ${enonce}`, max)
}
