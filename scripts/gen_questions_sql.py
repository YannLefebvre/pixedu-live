"""Génère supabase/02_questions.sql à partir de la banque JSON.

Usage : python3 scripts/gen_questions_sql.py banque_questions.json supabase/02_questions.sql

Le script SQL produit est rejouable : il met à jour les questions existantes
(upsert) et réécrit leurs bonnes réponses. Les bonnes réponses partent dans
question_keys, que les navigateurs ne peuvent pas lire.
"""
import json
import sys

src, out = sys.argv[1], sys.argv[2]
bank = json.load(open(src, encoding="utf-8"))


def lit(s):
    """Littéral SQL sûr (dollar-quoting avec une balise absente du texte)."""
    s = "" if s is None else str(s)
    tag = "q"
    while f"${tag}$" in s:
        tag += "q"
    return f"${tag}${s}${tag}$"


def arr(values):
    return "array[" + ",".join(lit(v) for v in values) + "]::text[]" if values else "'{}'::text[]"


lines = [
    "-- Pix+ Édu Live — banque de questions (généré automatiquement, ne pas éditer à la main)",
    "-- À exécuter APRÈS 01_schema.sql. Rejouable : met à jour les questions existantes.",
    "begin;",
]
for i, q in enumerate(bank["questions"]):
    props = [{"id": p["id"], "texte_html": p["texte_html"]} for p in q["propositions"]]
    bonnes = [p["id"] for p in q["propositions"] if p["correcte"]]
    # questions du cours CRCN-Édu : communes aux deux publics
    publics = q["publics"] or ["1D", "2D"]
    # le type découle des bonnes réponses : pas de risque d'incohérence
    qtype = "multiple" if len(bonnes) > 1 else "unique"
    lines.append(
        "insert into questions (id, statut, publics, domaine, competence, type, contexte_html, enonce_html, image, "
        "propositions, explication_html, ressources, ordre) values ("
        f"{lit(q['id'])}, {lit(q['statut'])}, {arr(publics)}, "
        f"{q['domaine'] if q['domaine'] else 'null'}, {lit(q['competence']) if q['competence'] else 'null'}, "
        f"{lit(qtype)}, {lit(q['contexte_html'])}, {lit(q['enonce_html'])}, "
        f"{lit(q['image']) if q['image'] else 'null'}, {lit(json.dumps(props, ensure_ascii=False))}::jsonb, "
        f"{lit(q.get('explication_html', ''))}, {lit(json.dumps(q.get('ressources', []), ensure_ascii=False))}::jsonb, {i}) "
        "on conflict (id) do update set statut = excluded.statut, publics = excluded.publics, domaine = excluded.domaine, "
        "competence = excluded.competence, type = excluded.type, contexte_html = excluded.contexte_html, "
        "enonce_html = excluded.enonce_html, image = excluded.image, propositions = excluded.propositions, "
        "explication_html = excluded.explication_html, ressources = excluded.ressources, ordre = excluded.ordre;"
    )
    if bonnes:
        lines.append(
            f"insert into question_keys (question_id, bonnes) values ({lit(q['id'])}, {arr(bonnes)}) "
            "on conflict (question_id) do update set bonnes = excluded.bonnes;"
        )
lines.append("commit;")
open(out, "w", encoding="utf-8").write("\n".join(lines) + "\n")
print(f"{len(bank['questions'])} questions écrites dans {out}")
