-- ============================================================================
-- Pix+ Édu Live — schéma Supabase (instance dédiée, distincte d'Éthiq·IA)
--
-- À exécuter une fois dans Supabase > SQL Editor, AVANT 02_questions.sql.
-- Le script peut être rejoué : il recrée les fonctions et ne supprime aucune
-- donnée.
--
-- Prérequis côté Auth : activer les connexions anonymes
--   Dashboard > Authentication > Sign In / Providers > « Allow anonymous sign-ins »
--
-- Principes de sécurité
--   * Les bonnes réponses sont dans `question_keys`, table qu'aucun client ne
--     peut lire : seules les fonctions ci-dessous (security definer) y accèdent.
--   * Chaque joueur ne lit que SES réponses dans `room_answers`.
--   * Les répartitions et moyennes passent par get_stats(), qui ne montre les
--     résultats du vote final qu'à ceux qui ont déjà voté (ou après la phase
--     de correction collective).
-- ============================================================================

-- gen_random_uuid() est natif depuis PostgreSQL 13 (aucune extension requise)

-- ----------------------------------------------------------------------------
-- 1. TABLES
-- ----------------------------------------------------------------------------

-- Banque de questions (sans les bonnes réponses)
create table if not exists questions (
  id                  text primary key,                 -- ex : PXE-001
  statut              text not null check (statut in ('active', 'a_valider', 'ecartee')),
  publics             text[] not null default '{}',     -- {1D}, {2D} ou {1D,2D}
  domaine             int check (domaine between 1 and 5),
  competence          text,                             -- ex : 3.2
  type                text not null check (type in ('unique', 'multiple')),
  contexte_html       text not null default '',
  enonce_html         text not null default '',
  image               text,                             -- nom de fichier dans public/images
  propositions        jsonb not null,                   -- [{id, texte_html}] — jamais l'indicateur « correcte »
  explication_html    text not null default '',
  ressources          jsonb not null default '[]',      -- [{titre, url}]
  ordre               int not null default 0
);

-- Bonnes réponses : AUCUN accès client (RLS activée sans aucune policy)
create table if not exists question_keys (
  question_id  text primary key references questions(id) on delete cascade,
  bonnes       text[] not null check (array_length(bonnes, 1) >= 1)
);

create table if not exists rooms (
  id                uuid primary key default gen_random_uuid(),
  code              text unique not null,
  mode              text not null check (mode in ('solo', 'groupes')),
  titre             text not null default '',
  card_sequence     text[] not null default '{}',     -- identifiants des questions, dans l'ordre
  current_index     int not null default 0,
  phase             text not null default 'lobby'
                      check (phase in ('lobby', 'vote1', 'exchange', 'vote_final', 'reveal', 'done')),
  phase_started_at  timestamptz,
  phase_deadline    timestamptz,                      -- source de vérité des comptes à rebours
  paused_remaining  int,                              -- secondes restantes quand le chrono est en pause
  durations         jsonb not null default '{"vote1":90,"exchange":120,"vote_final":60,"reveal":30}',
  n_vote1           int not null default 0,           -- compteurs de la question en cours
  n_final           int not null default 0,           -- (servent aussi de signal Realtime)
  host_user_id      uuid references auth.users(id) default auth.uid(),
  created_at        timestamptz not null default now()
);

create table if not exists room_groups (
  id       uuid primary key default gen_random_uuid(),
  room_id  uuid not null references rooms(id) on delete cascade,
  nom      text not null,
  couleur  text not null,
  ordre    int not null default 0
);

create table if not exists room_players (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references rooms(id) on delete cascade,
  user_id    uuid not null references auth.users(id) default auth.uid(),
  pseudo     text not null,
  role       text not null default 'joueur' check (role in ('joueur', 'animateur')),
  group_id   uuid references room_groups(id) on delete set null,
  connected  boolean not null default true,
  joined_at  timestamptz not null default now(),
  unique (room_id, user_id)
);

create table if not exists room_answers (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references rooms(id) on delete cascade,
  question_id  text not null references questions(id),
  player_id    uuid not null references room_players(id) on delete cascade,
  group_id     uuid references room_groups(id) on delete set null,  -- groupe au moment de la réponse
  vote1        text[],
  vote1_at     timestamptz,
  vote1_score  numeric(4,3),
  final        text[],
  final_at     timestamptz,
  final_score  numeric(4,3),
  unique (room_id, question_id, player_id)
);

create index if not exists idx_room_players_room on room_players(room_id);
create index if not exists idx_room_groups_room on room_groups(room_id);
create index if not exists idx_room_answers_room_q on room_answers(room_id, question_id);

-- ----------------------------------------------------------------------------
-- 2. REALTIME
-- ----------------------------------------------------------------------------

alter table rooms        replica identity full;
alter table room_players replica identity full;
alter table room_groups  replica identity full;

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  foreach t in array array['rooms', 'room_players', 'room_groups'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table %I', t);
    end if;
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY
-- ----------------------------------------------------------------------------

alter table questions     enable row level security;
alter table question_keys enable row level security;
alter table rooms         enable row level security;
alter table room_groups   enable row level security;
alter table room_players  enable row level security;
alter table room_answers  enable row level security;

create or replace function is_room_member(p_room_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from room_players where room_id = p_room_id and user_id = auth.uid()
  );
$$;

drop policy if exists "questions_read" on questions;
create policy "questions_read" on questions for select to authenticated using (true);

-- question_keys : volontairement aucune policy => illisible par les clients.

drop policy if exists "rooms_select_all" on rooms;
create policy "rooms_select_all" on rooms for select using (true);

drop policy if exists "room_groups_select_members" on room_groups;
create policy "room_groups_select_members" on room_groups for select using (is_room_member(room_id));

drop policy if exists "room_players_select_members" on room_players;
create policy "room_players_select_members" on room_players for select using (is_room_member(room_id));

drop policy if exists "room_answers_select_own" on room_answers;
create policy "room_answers_select_own" on room_answers for select using (
  exists (select 1 from room_players p where p.id = room_answers.player_id and p.user_id = auth.uid())
);

-- ----------------------------------------------------------------------------
-- 4. FONCTIONS INTERNES
-- ----------------------------------------------------------------------------

-- Score partiel : (bonnes cochées − mauvaises cochées) / nombre de bonnes, plancher 0
create or replace function _score(p_question_id text, p_choices text[])
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_choices is null or cardinality(p_choices) = 0 then null
    else round(greatest(0,
      ((select count(*) from unnest(p_choices) c where c = any(k.bonnes))
       - (select count(*) from unnest(p_choices) c where not (c = any(k.bonnes))))::numeric
      / cardinality(k.bonnes)), 3)
  end
  from question_keys k where k.question_id = p_question_id;
$$;

create or replace function _expected_players(p_room_id uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int from room_players
  where room_id = p_room_id and role = 'joueur' and connected;
$$;

create or replace function _set_phase(p_room_id uuid, p_phase text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_durations jsonb;
  v_seconds int;
begin
  select durations into v_durations from rooms where id = p_room_id;
  v_seconds := nullif((v_durations ->> p_phase)::int, 0);
  update rooms set
    phase = p_phase,
    phase_started_at = now(),
    phase_deadline = case when v_seconds is null then null else now() + make_interval(secs => v_seconds) end,
    paused_remaining = null
  where id = p_room_id;
end;
$$;

-- Fin du vote final : une personne qui a voté au 1er tour mais pas au vote
-- final garde son 1er vote comme réponse finale.
create or replace function _close_final_vote(p_room_id uuid, p_question_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update room_answers set
    final = vote1,
    final_at = now(),
    final_score = vote1_score
  where room_id = p_room_id and question_id = p_question_id
    and final is null and vote1 is not null;
end;
$$;

create or replace function advance_phase(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room rooms%rowtype;
  v_q text;
begin
  select * into v_room from rooms where id = p_room_id for update;
  if v_room is null then return; end if;
  v_q := v_room.card_sequence[v_room.current_index + 1];

  if v_room.phase = 'vote1' then
    perform _set_phase(p_room_id, 'exchange');
  elsif v_room.phase = 'exchange' then
    perform _set_phase(p_room_id, 'vote_final');
  elsif v_room.phase = 'vote_final' then
    perform _close_final_vote(p_room_id, v_q);
    perform _set_phase(p_room_id, 'reveal');
  elsif v_room.phase = 'reveal' then
    if v_room.current_index + 1 < coalesce(array_length(v_room.card_sequence, 1), 0) then
      update rooms set current_index = current_index + 1, n_vote1 = 0, n_final = 0 where id = p_room_id;
      perform _set_phase(p_room_id, case when v_room.mode = 'groupes' then 'vote1' else 'vote_final' end);
    else
      update rooms set phase = 'done', phase_started_at = now(), phase_deadline = null, paused_remaining = null
      where id = p_room_id;
    end if;
  end if;
end;
$$;

create or replace function _room_for_host(p_room_id uuid)
returns rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room rooms%rowtype;
begin
  select * into v_room from rooms where id = p_room_id for update;
  if v_room is null then raise exception 'Salle introuvable'; end if;
  if v_room.host_user_id is distinct from auth.uid() then
    raise exception 'Action réservée à l''animateur de la session';
  end if;
  return v_room;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. FONCTIONS RPC (appelées par l'application)
-- ----------------------------------------------------------------------------

create or replace function now_utc()
returns timestamptz
language sql
stable
as $$ select now(); $$;

create or replace function create_room(
  p_pseudo text,
  p_mode text,
  p_titre text default '',
  p_publics text[] default '{1D,2D}',
  p_domaines int[] default '{1,2,3,4,5}',
  p_nb int default 10,
  p_inclure_a_valider boolean default false,
  p_ordre text default 'domaine',                 -- 'domaine' | 'aleatoire'
  p_groupes text[] default '{}',                  -- noms des groupes (mode groupes)
  p_animateur_joue boolean default true,
  p_durations jsonb default null,
  p_question_ids text[] default null              -- liste imposée (prioritaire sur les filtres)
)
returns table(room_id uuid, code text, player_id uuid, nb_questions int)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_room_id uuid;
  v_code text;
  v_player_id uuid;
  v_seq text[];
  v_colors text[] := array['#ce93d8', '#4fc3f7', '#69f0ae', '#ffd764', '#ff8a80', '#80cbc4', '#f48fb1', '#b0bec5'];
  i int;
begin
  if auth.uid() is null then raise exception 'Authentification requise'; end if;
  if coalesce(trim(p_pseudo), '') = '' then raise exception 'Pseudo requis'; end if;
  if p_mode not in ('solo', 'groupes') then raise exception 'Mode inconnu : %', p_mode; end if;

  if p_question_ids is not null and cardinality(p_question_ids) > 0 then
    select array_agg(q.id order by t.ord) into v_seq
    from unnest(p_question_ids) with ordinality t(id, ord)
    join questions q on q.id = t.id and q.statut <> 'ecartee';
  else
    -- Tirage : équilibré entre domaines (on prend tour à tour une question de
    -- chaque domaine coché), puis ordre par domaine ou aléatoire.
    select array_agg(id order by
             case when p_ordre = 'aleatoire' then random() else 0 end,
             domaine, ordre) into v_seq
    from (
      select q.id, q.domaine, q.ordre
      from (
        select q.*, row_number() over (partition by q.domaine order by random()) as tour
        from questions q
        where (q.statut = 'active' or (p_inclure_a_valider and q.statut = 'a_valider'))
          and q.publics && p_publics
          and q.domaine = any(p_domaines)
      ) q
      order by q.tour, random()
      limit greatest(1, coalesce(p_nb, 10))
    ) s;
  end if;

  if v_seq is null or cardinality(v_seq) = 0 then
    raise exception 'Aucune question ne correspond à ces critères';
  end if;

  loop
    v_code := upper(substr(md5(random()::text), 1, 5));
    exit when not exists (select 1 from rooms r where r.code = v_code);
  end loop;

  insert into rooms (code, mode, titre, card_sequence, host_user_id, durations)
  values (v_code, p_mode, coalesce(p_titre, ''), v_seq, auth.uid(),
          coalesce(p_durations, '{"vote1":90,"exchange":120,"vote_final":60,"reveal":30}'::jsonb))
  returning id into v_room_id;

  if p_mode = 'groupes' then
    for i in 1 .. coalesce(cardinality(p_groupes), 0) loop
      insert into room_groups (room_id, nom, couleur, ordre)
      values (v_room_id, p_groupes[i], v_colors[1 + ((i - 1) % 8)], i);
    end loop;
  end if;

  insert into room_players (room_id, user_id, pseudo, role)
  values (v_room_id, auth.uid(), trim(p_pseudo), case when p_animateur_joue then 'joueur' else 'animateur' end)
  returning id into v_player_id;

  return query select v_room_id, v_code, v_player_id, cardinality(v_seq);
end;
$$;

-- Rejoindre (ou revenir après une déconnexion)
create or replace function join_room(p_code text, p_pseudo text)
returns table(room_id uuid, player_id uuid)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_room rooms%rowtype;
  v_player_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentification requise'; end if;
  if coalesce(trim(p_pseudo), '') = '' then raise exception 'Pseudo requis'; end if;

  select * into v_room from rooms where code = upper(trim(p_code));
  if v_room is null then raise exception 'Code de session invalide'; end if;

  select id into v_player_id from room_players where room_id = v_room.id and user_id = auth.uid();
  if v_player_id is not null then
    update room_players set connected = true, pseudo = trim(p_pseudo) where id = v_player_id;
    return query select v_room.id, v_player_id;
    return;
  end if;

  if v_room.phase = 'done' then raise exception 'Cette session est terminée'; end if;

  insert into room_players (room_id, user_id, pseudo)
  values (v_room.id, auth.uid(), trim(p_pseudo))
  returning id into v_player_id;

  return query select v_room.id, v_player_id;
end;
$$;

-- Choisir son groupe (null = participer seul) — avant le démarrage
create or replace function choose_group(p_room_id uuid, p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phase text;
begin
  select phase into v_phase from rooms where id = p_room_id;
  if v_phase is null then raise exception 'Salle introuvable'; end if;
  if v_phase <> 'lobby' then raise exception 'Les groupes sont figés une fois la partie lancée'; end if;
  if p_group_id is not null and not exists (
    select 1 from room_groups where id = p_group_id and room_id = p_room_id
  ) then
    raise exception 'Groupe inconnu';
  end if;
  update room_players set group_id = p_group_id
  where room_id = p_room_id and user_id = auth.uid();
  if not found then raise exception 'Vous ne faites pas partie de cette salle'; end if;
end;
$$;

-- Répartit automatiquement les joueurs sans groupe (animateur)
create or replace function auto_assign_groups(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room rooms%rowtype;
  v_player record;
  v_group uuid;
begin
  v_room := _room_for_host(p_room_id);
  if v_room.phase <> 'lobby' then raise exception 'Trop tard : la partie est lancée'; end if;
  for v_player in
    select id from room_players
    where room_id = p_room_id and role = 'joueur' and group_id is null
    order by random()
  loop
    select g.id into v_group
    from room_groups g
    left join room_players p on p.group_id = g.id
    where g.room_id = p_room_id
    group by g.id, g.ordre
    order by count(p.id), g.ordre
    limit 1;
    exit when v_group is null;
    update room_players set group_id = v_group where id = v_player.id;
  end loop;
end;
$$;

create or replace function start_game(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room rooms%rowtype;
begin
  v_room := _room_for_host(p_room_id);
  if v_room.phase <> 'lobby' then raise exception 'La partie a déjà démarré'; end if;
  if _expected_players(p_room_id) < 1 then raise exception 'Aucun joueur dans la salle'; end if;
  update rooms set current_index = 0, n_vote1 = 0, n_final = 0 where id = p_room_id;
  perform _set_phase(p_room_id, case when v_room.mode = 'groupes' then 'vote1' else 'vote_final' end);
end;
$$;

-- Vote : 1er vote (modifiable) ou vote final (définitif, renvoie la correction)
create or replace function submit_vote(p_room_id uuid, p_question_id text, p_choices text[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room rooms%rowtype;
  v_player room_players%rowtype;
  v_q questions%rowtype;
  v_choices text[];
  v_answer room_answers%rowtype;
  v_expected int;
  v_count int;
begin
  select * into v_room from rooms where id = p_room_id for update;
  if v_room is null then raise exception 'Salle introuvable'; end if;
  if v_room.phase not in ('vote1', 'vote_final') then
    raise exception 'Aucun vote attendu en ce moment';
  end if;
  if p_question_id is distinct from v_room.card_sequence[v_room.current_index + 1] then
    raise exception 'Cette question n''est plus la question en cours';
  end if;

  select * into v_player from room_players where room_id = p_room_id and user_id = auth.uid();
  if v_player.id is null then raise exception 'Vous ne faites pas partie de cette salle'; end if;
  if v_player.role <> 'joueur' then raise exception 'L''animateur ne vote pas dans cette session'; end if;

  select * into v_q from questions where id = p_question_id;
  select array_agg(distinct c order by c) into v_choices from unnest(p_choices) c;
  if v_choices is null then raise exception 'Cochez au moins une proposition'; end if;
  if exists (
    select 1 from unnest(v_choices) c
    where c not in (select e ->> 'id' from jsonb_array_elements(v_q.propositions) e)
  ) then
    raise exception 'Proposition inconnue';
  end if;
  if v_q.type = 'unique' and cardinality(v_choices) <> 1 then
    raise exception 'Une seule réponse est attendue';
  end if;

  select * into v_answer from room_answers
  where room_id = p_room_id and question_id = p_question_id and player_id = v_player.id;

  if v_room.phase = 'vote1' then
    insert into room_answers (room_id, question_id, player_id, group_id, vote1, vote1_at, vote1_score)
    values (p_room_id, p_question_id, v_player.id, v_player.group_id, v_choices, now(), _score(p_question_id, v_choices))
    on conflict (room_id, question_id, player_id)
    do update set vote1 = excluded.vote1, vote1_at = excluded.vote1_at, vote1_score = excluded.vote1_score;
    if v_answer.vote1 is null then
      update rooms set n_vote1 = n_vote1 + 1 where id = p_room_id returning n_vote1 into v_count;
    else
      v_count := v_room.n_vote1;
    end if;
    v_expected := _expected_players(p_room_id);
    if v_count >= v_expected then perform advance_phase(p_room_id); end if;
    return jsonb_build_object('phase', 'vote1', 'enregistre', true);
  end if;

  -- vote final
  if v_answer.final is not null then
    raise exception 'Votre réponse finale est déjà enregistrée';
  end if;
  insert into room_answers (room_id, question_id, player_id, group_id, final, final_at, final_score)
  values (p_room_id, p_question_id, v_player.id, v_player.group_id, v_choices, now(), _score(p_question_id, v_choices))
  on conflict (room_id, question_id, player_id)
  do update set final = excluded.final, final_at = excluded.final_at, final_score = excluded.final_score;
  update rooms set n_final = n_final + 1 where id = p_room_id returning n_final into v_count;
  v_expected := _expected_players(p_room_id);
  if v_count >= v_expected then perform advance_phase(p_room_id); end if;

  return get_correction(p_room_id, p_question_id);
end;
$$;

-- Correction d'une question : visible après son propre vote final,
-- ou pour tous à partir de la phase de correction collective.
create or replace function get_correction(p_room_id uuid, p_question_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room rooms%rowtype;
  v_player room_players%rowtype;
  v_answer room_answers%rowtype;
  v_idx int;
  v_q questions%rowtype;
begin
  select * into v_room from rooms where id = p_room_id;
  if v_room is null then raise exception 'Salle introuvable'; end if;
  select * into v_player from room_players where room_id = p_room_id and user_id = auth.uid();
  if v_player.id is null then raise exception 'Vous ne faites pas partie de cette salle'; end if;
  v_idx := array_position(v_room.card_sequence, p_question_id);
  if v_idx is null then raise exception 'Question hors de cette session'; end if;

  select * into v_answer from room_answers
  where room_id = p_room_id and question_id = p_question_id and player_id = v_player.id;

  if not (
    v_answer.final is not null
    or v_room.phase = 'done'
    or v_idx - 1 < v_room.current_index
    or (v_idx - 1 = v_room.current_index and v_room.phase = 'reveal')
  ) then
    return null;
  end if;

  select * into v_q from questions where id = p_question_id;
  return jsonb_build_object(
    'question_id', p_question_id,
    'bonnes', (select to_jsonb(bonnes) from question_keys where question_id = p_question_id),
    'nb_bonnes', (select cardinality(bonnes) from question_keys where question_id = p_question_id),
    'mon_vote1', to_jsonb(v_answer.vote1),
    'mon_final', to_jsonb(v_answer.final),
    'score_vote1', v_answer.vote1_score,
    'score_final', v_answer.final_score,
    'explication_html', v_q.explication_html,
    'ressources', v_q.ressources
  );
end;
$$;

-- Répartitions et moyennes à trois niveaux : moi, mon groupe, la salle
create or replace function get_stats(p_room_id uuid, p_question_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room rooms%rowtype;
  v_player room_players%rowtype;
  v_mine room_answers%rowtype;
  v_idx int;
  v_show_vote1 boolean;
  v_show_final boolean;
  v_options jsonb;
  v_groups jsonb;
begin
  select * into v_room from rooms where id = p_room_id;
  if v_room is null then raise exception 'Salle introuvable'; end if;
  select * into v_player from room_players where room_id = p_room_id and user_id = auth.uid();
  if v_player.id is null then raise exception 'Vous ne faites pas partie de cette salle'; end if;
  v_idx := array_position(v_room.card_sequence, p_question_id);
  if v_idx is null then raise exception 'Question hors de cette session'; end if;

  select * into v_mine from room_answers
  where room_id = p_room_id and question_id = p_question_id and player_id = v_player.id;

  v_show_final := v_mine.final is not null
    or v_room.phase = 'done'
    or v_idx - 1 < v_room.current_index
    or (v_idx - 1 = v_room.current_index and v_room.phase = 'reveal');
  v_show_vote1 := v_show_final
    or (v_idx - 1 = v_room.current_index and v_room.phase in ('exchange', 'vote_final'));

  select jsonb_agg(jsonb_build_object(
    'id', o.id,
    'vote1_salle',  case when v_show_vote1 then (select count(*) from room_answers a where a.room_id = p_room_id and a.question_id = p_question_id and o.id = any(a.vote1)) end,
    'vote1_groupe', case when v_show_vote1 and v_player.group_id is not null then (select count(*) from room_answers a where a.room_id = p_room_id and a.question_id = p_question_id and a.group_id = v_player.group_id and o.id = any(a.vote1)) end,
    'final_salle',  case when v_show_final then (select count(*) from room_answers a where a.room_id = p_room_id and a.question_id = p_question_id and o.id = any(a.final)) end,
    'final_groupe', case when v_show_final and v_player.group_id is not null then (select count(*) from room_answers a where a.room_id = p_room_id and a.question_id = p_question_id and a.group_id = v_player.group_id and o.id = any(a.final)) end
  ) order by o.ord)
  into v_options
  from (
    select e ->> 'id' as id, ord
    from questions q, jsonb_array_elements(q.propositions) with ordinality as t(e, ord)
    where q.id = p_question_id
  ) o;

  if v_show_final then
    select jsonb_agg(jsonb_build_object(
      'id', g.id, 'nom', g.nom, 'couleur', g.couleur,
      'moyenne_final', (select round(avg(a.final_score), 3) from room_answers a where a.room_id = p_room_id and a.question_id = p_question_id and a.group_id = g.id),
      'moyenne_vote1', (select round(avg(a.vote1_score), 3) from room_answers a where a.room_id = p_room_id and a.question_id = p_question_id and a.group_id = g.id),
      'nb', (select count(*) from room_answers a where a.room_id = p_room_id and a.question_id = p_question_id and a.group_id = g.id and a.final is not null)
    ) order by g.ordre)
    into v_groups
    from room_groups g where g.room_id = p_room_id;
  end if;

  return jsonb_build_object(
    'question_id', p_question_id,
    'attendus', _expected_players(p_room_id),
    'membres_groupe', case when v_player.group_id is null then null else
      (select count(*) from room_players where group_id = v_player.group_id and role = 'joueur') end,
    'nb_vote1_salle', case when v_show_vote1 then (select count(*) from room_answers where room_id = p_room_id and question_id = p_question_id and vote1 is not null) end,
    'nb_vote1_groupe', case when v_show_vote1 and v_player.group_id is not null then (select count(*) from room_answers where room_id = p_room_id and question_id = p_question_id and group_id = v_player.group_id and vote1 is not null) end,
    'nb_final_salle', (select count(*) from room_answers where room_id = p_room_id and question_id = p_question_id and final is not null),
    'nb_final_groupe', case when v_player.group_id is not null then (select count(*) from room_answers where room_id = p_room_id and question_id = p_question_id and group_id = v_player.group_id and final is not null) end,
    'options', coalesce(v_options, '[]'::jsonb),
    'scores', case when v_show_final then jsonb_build_object(
      'moi',    jsonb_build_object('vote1', v_mine.vote1_score, 'final', v_mine.final_score),
      'groupe', case when v_player.group_id is null then null else jsonb_build_object(
                  'vote1', (select round(avg(vote1_score), 3) from room_answers where room_id = p_room_id and question_id = p_question_id and group_id = v_player.group_id),
                  'final', (select round(avg(final_score), 3) from room_answers where room_id = p_room_id and question_id = p_question_id and group_id = v_player.group_id)) end,
      'salle',  jsonb_build_object(
                  'vote1', (select round(avg(vote1_score), 3) from room_answers where room_id = p_room_id and question_id = p_question_id),
                  'final', (select round(avg(final_score), 3) from room_answers where room_id = p_room_id and question_id = p_question_id))
    ) end,
    'groupes', v_groups
  );
end;
$$;

-- Bilan de session (phase « done ») : moi / mon groupe / la salle, par domaine
-- et par compétence ; vue animateur en plus pour l'hôte.
create or replace function get_bilan(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room rooms%rowtype;
  v_player room_players%rowtype;
  v_is_host boolean;
  v_result jsonb;
begin
  select * into v_room from rooms where id = p_room_id;
  if v_room is null then raise exception 'Salle introuvable'; end if;
  select * into v_player from room_players where room_id = p_room_id and user_id = auth.uid();
  if v_player.id is null then raise exception 'Vous ne faites pas partie de cette salle'; end if;
  if v_room.phase <> 'done' then raise exception 'Le bilan est disponible à la fin de la session'; end if;
  v_is_host := v_room.host_user_id = auth.uid();

  with played as (
    select q.id, q.domaine, q.competence, ord
    from unnest(v_room.card_sequence) with ordinality t(id, ord)
    join questions q on q.id = t.id
  ),
  ans as (
    select a.*, p.domaine, p.competence from room_answers a join played p on p.id = a.question_id
    where a.room_id = p_room_id
  ),
  agg_comp as (
    select competence, domaine,
      round(avg(final_score) filter (where player_id = v_player.id), 3) as moi,
      round(avg(vote1_score) filter (where player_id = v_player.id), 3) as moi_vote1,
      round(avg(final_score) filter (where v_player.group_id is not null and group_id = v_player.group_id), 3) as groupe,
      round(avg(final_score), 3) as salle,
      count(distinct question_id) as nb_questions
    from ans group by competence, domaine
  ),
  agg_dom as (
    select domaine,
      round(avg(final_score) filter (where player_id = v_player.id), 3) as moi,
      round(avg(vote1_score) filter (where player_id = v_player.id), 3) as moi_vote1,
      round(avg(final_score) filter (where v_player.group_id is not null and group_id = v_player.group_id), 3) as groupe,
      round(avg(final_score), 3) as salle,
      count(distinct question_id) as nb_questions
    from ans group by domaine
  )
  select jsonb_build_object(
    'nb_questions', (select count(*) from played),
    'mon_groupe', (select jsonb_build_object('id', g.id, 'nom', g.nom, 'couleur', g.couleur) from room_groups g where g.id = v_player.group_id),
    'global', jsonb_build_object(
      'moi', (select round(avg(final_score), 3) from ans where player_id = v_player.id),
      'moi_vote1', (select round(avg(vote1_score), 3) from ans where player_id = v_player.id),
      'groupe', (select round(avg(final_score), 3) from ans where v_player.group_id is not null and group_id = v_player.group_id),
      'salle', (select round(avg(final_score), 3) from ans),
      'mes_reponses', (select count(*) from ans where player_id = v_player.id and final is not null)),
    'domaines', (select coalesce(jsonb_agg(to_jsonb(d) order by d.domaine), '[]') from agg_dom d),
    'competences', (select coalesce(jsonb_agg(to_jsonb(c) order by c.competence), '[]') from agg_comp c),
    'mes_questions', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'question_id', p.id, 'ordre', p.ord, 'competence', p.competence,
        'vote1_score', a.vote1_score, 'final_score', a.final_score,
        'salle', (select round(avg(x.final_score), 3) from ans x where x.question_id = p.id)
      ) order by p.ord), '[]')
      from played p
      left join ans a on a.question_id = p.id and a.player_id = v_player.id),
    'animateur', case when not v_is_host then null else jsonb_build_object(
      'questions', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'question_id', p.id, 'ordre', p.ord, 'competence', p.competence,
          'nb', (select count(*) from ans x where x.question_id = p.id and x.final is not null),
          'moyenne_vote1', (select round(avg(x.vote1_score), 3) from ans x where x.question_id = p.id),
          'moyenne_final', (select round(avg(x.final_score), 3) from ans x where x.question_id = p.id),
          'piege', (
            select jsonb_build_object('id', c, 'nb', count(*))
            from ans x, unnest(x.final) c, question_keys k
            where x.question_id = p.id and k.question_id = p.id and not (c = any(k.bonnes))
            group by c order by count(*) desc limit 1)
        ) order by p.ord), '[]')
        from played p),
      'groupes', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', g.id, 'nom', g.nom, 'couleur', g.couleur,
          'moyenne_vote1', (select round(avg(vote1_score), 3) from ans where group_id = g.id),
          'moyenne_final', (select round(avg(final_score), 3) from ans where group_id = g.id)
        ) order by g.ordre), '[]')
        from room_groups g where g.room_id = p_room_id),
      'joueurs', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', pl.id, 'pseudo', pl.pseudo, 'groupe', (select nom from room_groups where id = pl.group_id),
          'moyenne_final', (select round(avg(final_score), 3) from ans where player_id = pl.id),
          'nb', (select count(*) from ans where player_id = pl.id and final is not null),
          'domaines', (select jsonb_object_agg(domaine, m) from (
              select domaine, round(avg(final_score), 3) as m from ans where player_id = pl.id group by domaine) s)
        ) order by pl.pseudo), '[]')
        from room_players pl where pl.room_id = p_room_id and pl.role = 'joueur')
    ) end
  ) into v_result;

  return v_result;
end;
$$;

create or replace function tick_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deadline timestamptz;
begin
  select phase_deadline into v_deadline from rooms where id = p_room_id for update;
  if v_deadline is not null and now() >= v_deadline then
    perform advance_phase(p_room_id);
  end if;
end;
$$;

create or replace function force_advance(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room rooms%rowtype;
begin
  v_room := _room_for_host(p_room_id);
  if v_room.phase not in ('vote1', 'exchange', 'vote_final', 'reveal') then
    raise exception 'Aucune étape à avancer en ce moment';
  end if;
  perform advance_phase(p_room_id);
end;
$$;

create or replace function pause_timer(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room rooms%rowtype;
begin
  v_room := _room_for_host(p_room_id);
  if v_room.phase_deadline is null then return; end if;
  update rooms set
    paused_remaining = greatest(1, ceil(extract(epoch from (phase_deadline - now())))::int),
    phase_deadline = null
  where id = p_room_id;
end;
$$;

create or replace function resume_timer(p_room_id uuid, p_seconds int default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room rooms%rowtype;
begin
  v_room := _room_for_host(p_room_id);
  if v_room.phase in ('lobby', 'done') then return; end if;
  update rooms set
    phase_deadline = now() + make_interval(secs => coalesce(p_seconds, paused_remaining, 30)),
    paused_remaining = null
  where id = p_room_id;
end;
$$;

create or replace function end_session(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room rooms%rowtype;
begin
  v_room := _room_for_host(p_room_id);
  if v_room.phase in ('lobby', 'done') then raise exception 'Rien à interrompre'; end if;
  if v_room.phase in ('vote1', 'exchange', 'vote_final') then
    perform _close_final_vote(p_room_id, v_room.card_sequence[v_room.current_index + 1]);
  end if;
  -- on ne garde dans le bilan que les questions effectivement jouées
  update rooms set
    card_sequence = card_sequence[1 : current_index + 1],
    phase = 'done', phase_started_at = now(), phase_deadline = null, paused_remaining = null
  where id = p_room_id;
end;
$$;

create or replace function set_connected(p_room_id uuid, p_connected boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room rooms%rowtype;
  v_expected int;
begin
  update room_players set connected = p_connected
  where room_id = p_room_id and user_id = auth.uid();
  -- un départ peut débloquer un vote où tous les présents ont répondu
  select * into v_room from rooms where id = p_room_id for update;
  if not p_connected and v_room.phase in ('vote1', 'vote_final') then
    v_expected := _expected_players(p_room_id);
    if (v_room.phase = 'vote1' and v_room.n_vote1 >= v_expected and v_expected > 0)
       or (v_room.phase = 'vote_final' and v_room.n_final >= v_expected and v_expected > 0) then
      perform advance_phase(p_room_id);
    end if;
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. DROITS
-- ----------------------------------------------------------------------------

revoke all on function _score, _expected_players, _set_phase, _close_final_vote, advance_phase, _room_for_host from public;
revoke all on function _score, _expected_players, _set_phase, _close_final_vote, advance_phase, _room_for_host from anon, authenticated;

revoke all on function now_utc, create_room, join_room, choose_group, auto_assign_groups, start_game,
  submit_vote, get_correction, get_stats, get_bilan, tick_room, force_advance, pause_timer,
  resume_timer, end_session, set_connected from public;
grant execute on function now_utc, create_room, join_room, choose_group, auto_assign_groups, start_game,
  submit_vote, get_correction, get_stats, get_bilan, tick_room, force_advance, pause_timer,
  resume_timer, end_session, set_connected to authenticated;

revoke all on question_keys from anon, authenticated;
revoke insert, update, delete on questions, rooms, room_groups, room_players, room_answers from anon, authenticated;
grant select on questions, rooms, room_groups, room_players, room_answers to authenticated;
