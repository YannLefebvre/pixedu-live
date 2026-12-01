# Pix+ Édu Live

Questions Pix+ Édu jouées en session synchrone, en formation : chacun répond sur son
téléphone, la correction s'affiche juste après le dernier vote de chacun, et un bilan
par domaine et par compétence du CRCN-Édu clôt la session.

Construit à partir du moteur multijoueur d'Éthiq·IA (React + Vite + Supabase), sur une
**instance Supabase dédiée**.

## Déroulé d'une session

| Mode | Étapes pour chaque question |
|---|---|
| **En groupes** | 1er vote individuel → échange oral (répartition des votes visible, sans la correction) → vote final → correction collective |
| **Chacun pour soi** | Vote → correction collective |

- **Correction immédiate** : dès qu'un participant valide son vote final, il voit la
  correction, son score et ceux (provisoires) de son groupe et de la salle.
- **Trois niveaux de retour** : moi, mon groupe, la salle — à chaque question et dans le bilan.
- **Participant sans groupe** : possible en mode groupes (il voit alors moi + salle).
- **Animateur** : crée la session, peut répondre ou seulement piloter ; il peut mettre le
  chrono en pause, passer à l'étape suivante, terminer la session à tout moment.
- **Barème partiel** (1 point par question) : (bonnes cases cochées − mauvaises cases
  cochées) ÷ nombre de bonnes réponses, jamais en dessous de 0.
- Un participant qui ne revote pas au vote final garde son 1er vote.
- **Bilan** : taux de réussite par domaine et par compétence (moi / groupe / salle),
  revue de ses réponses avec correction, vue animateur (questions à reprendre, piège le
  plus choisi, groupes, participants), export PDF.

## Sécurité

- Les bonnes réponses sont dans la table `question_keys`, **illisible par les navigateurs** :
  seules les fonctions du serveur y accèdent.
- Chaque participant ne lit que ses propres réponses. Les répartitions et moyennes passent
  par `get_stats()`, qui ne montre les résultats du vote final qu'à ceux qui ont déjà voté.
- Aucun compte : connexion anonyme Supabase, seul un pseudo est demandé.

## 1. Créer l'instance Supabase

1. Créez un nouveau projet sur supabase.com.
2. **Authentication > Sign In / Providers** : activez « Allow anonymous sign-ins ».
3. **Authentication > Rate Limits** : en formation, tous les participants arrivent souvent
   par la même adresse IP (réseau de l'établissement). Vérifiez la limite de connexions
   anonymes par heure et relevez-la si besoin.
4. **SQL Editor** : exécutez, dans cet ordre,
   - `supabase/01_schema.sql` (tables, sécurité, fonctions) ;
   - `supabase/02_questions.sql` (banque de 117 questions et leurs corrections).
   Les deux scripts peuvent être rejoués sans perte de données.
5. **Database > Publications > supabase_realtime** : vérifiez que `rooms`, `room_players`
   et `room_groups` y figurent (le script les ajoute).
6. **Project Settings > API** : notez l'URL du projet et la clé `anon` publique.

## 2. Lancer en local

```bash
cp .env.example .env.local   # puis renseignez VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

Pour simuler plusieurs participants sur un même ordinateur, utilisez des navigateurs
différents ou des fenêtres de navigation privée (la session anonyme est partagée entre
les onglets d'un même navigateur).

## 3. Déployer sur la forge (GitLab Pages)

Le fichier `.gitlab-ci.yml` construit et publie l'application. Comme `.env.local` n'est
pas versionné, déclarez les deux variables dans **Settings > CI/CD > Variables** :
`VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (la clé anon est publique par nature).

## 4. Faire évoluer la banque de questions

La banque source est `supabase/banque_questions.json` (une entrée par question) :

| Champ | Rôle |
|---|---|
| `statut` | `active` (jouable), `a_valider` (jouable si l'animateur coche l'option), `ecartee` (jamais jouée) |
| `publics` | `["1D"]`, `["2D"]` ou les deux |
| `domaine`, `competence` | rattachement CRCN-Édu (ex. `3`, `"3.2"`) |
| `contexte_html`, `enonce_html`, `image` | texte affiché ; l'image est un fichier de `public/images/` |
| `propositions` | `[{ "id": "a", "texte_html": "…", "correcte": true }, …]` |
| `explication_html` | encadré « À retenir » de la correction — **à rédiger** (vide pour l'instant) |
| `ressources` | liens affichés avec la correction |

Après modification :

```bash
npm run questions   # régénère supabase/02_questions.sql
```

puis exécutez de nouveau `supabase/02_questions.sql` dans le SQL Editor.
Le type de question (boutons radio ou cases à cocher) est déduit automatiquement du
nombre de propositions marquées `"correcte": true`.

## 5. Tests

```bash
npm run test:sql
```

Joue une partie complète (groupes, solo, pause, arrêt anticipé, bilan) contre le vrai
schéma dans un PostgreSQL embarqué et vérifie notamment que les bonnes réponses restent
inaccessibles aux participants et que le score partiel est exact.

## Entretien

Les sessions s'accumulent dans la base. Pour supprimer celles de plus de 30 jours :

```sql
delete from rooms where created_at < now() - interval '30 days';
```

## Structure

```
supabase/01_schema.sql        schéma, sécurité, fonctions (RPC)
supabase/02_questions.sql     banque de questions (généré)
supabase/banque_questions.json banque source
scripts/gen_questions_sql.py  génère 02_questions.sql
src/hooks/useLiveRoom.js      synchronisation d'une salle
src/components/               écrans (accueil, salle d'attente, vote, échange, correction, bilan)
src/lib/                      référentiel CRCN-Édu, formats, export PDF
tests/schema.test.mjs         tests du schéma
```
