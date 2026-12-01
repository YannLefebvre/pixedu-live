import { imageUrl, safeHtml } from '../lib/format.js'

const htmlStyle = {
  margin: 0, fontSize: 15, lineHeight: 1.55, color: '#f5efe0', fontFamily: 'Georgia, serif',
}

export default function QuestionCard({ question, compact = false }) {
  if (!question) return null
  const img = imageUrl(question.image)
  return (
    <div style={{
      background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
      borderRadius: 16, padding: 14, marginBottom: 14,
    }}>
      {img && !compact && (
        <img
          src={img}
          alt="Illustration de la question"
          style={{
            display: 'block', width: '100%', maxHeight: 260, objectFit: 'contain',
            borderRadius: 10, marginBottom: 12, background: '#ffffff',
          }}
        />
      )}
      {question.contexte_html && !compact && (
        <div className="pxe-html" style={{ ...htmlStyle, marginBottom: 8 }}
          dangerouslySetInnerHTML={{ __html: safeHtml(question.contexte_html) }} />
      )}
      <div className="pxe-html" style={{ ...htmlStyle, fontWeight: 700 }}
        dangerouslySetInnerHTML={{ __html: safeHtml(question.enonce_html) }} />
    </div>
  )
}
