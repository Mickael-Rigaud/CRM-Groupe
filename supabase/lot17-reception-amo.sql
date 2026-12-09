-- =====================================================================
--  Lot 17 — L'assistance à la réception (BTP Expertise)
--  Appliqué le 09/12/2026 sur le projet qnidmkufauzguultdmky.
--  À exécuter une seule fois : Supabase > SQL Editor > New query.
--
--  Le troisième et dernier des livrables AMO, après le rapport de suivi
--  (lot 15) et le compte rendu de visite (lot 16).
--
--  ⚠ CE N'EST PAS UN PROCÈS-VERBAL DE RÉCEPTION, et rien dans cet écran ne
--  doit laisser croire le contraire. Le PV est signé entre le maître
--  d'ouvrage et l'entreprise ; la réception est PRONONCÉE par le maître
--  d'ouvrage, pas par le cabinet. Ce que le cabinet produit, c'est l'avis
--  qui l'éclaire : ce qui a été relevé, ce qu'il conseille, et ce qu'il
--  faudra surveiller ensuite. C'est exactement la frontière que protège
--  `FRONTIERE_AMO` — la franchir ferait basculer la mission dans la
--  responsabilité décennale du constructeur.
--
--  ⚠ POURQUOI DEUX TABLES NEUVES PLUTÔT QUE `btp_amo_visites` (lot 16), dont
--  la forme est presque la même : UNE RÉSERVE VIT APRÈS LE DOCUMENT. Elle se
--  lève des semaines plus tard, et c'est ce suivi-là qui fait tout l'intérêt
--  du livrable (phase 6 du référentiel : « Levée des réserves suivie jusqu'au
--  bout »). Une observation de visite, elle, ne bouge plus une fois la visite
--  écrite. Poser `levee` et `date_levee` sur toutes les observations aurait
--  mis deux colonnes mortes sur chaque ligne de chaque visite, et mélangé
--  dans une même liste deux documents qui ne répondent pas à la même question.
--
--  ⚠ PLUSIEURS RÉCEPTIONS PAR MISSION : la réception peut être prononcée lot
--  par lot. `lot` vide = réception générale. Pas de contrainte d'unicité,
--  donc — elle aurait bloqué un cas réel au premier chantier à tranches.
--
--  Le vocabulaire vient du référentiel du cabinet (phases 5 et 6 de
--  `PHASES_AMO`), pas d'une idée que je me ferais du métier.
-- =====================================================================

-- ------------------------------------------------------------ la réception
create table if not exists public.btp_amo_receptions (
  id              uuid primary key default gen_random_uuid(),
  deal_id         uuid not null references public.deals(id) on delete cascade,
  date_reception  date not null default current_date,
  -- Vide = réception générale. Rempli = réception d'un lot ou d'une tranche.
  lot             text,
  participants    text,
  -- ⚠ UN AVIS, PAS UNE DÉCISION : 'sans_reserve', 'avec_reserves',
  -- 'ajournement'. Le libellé affiché dit « le cabinet conseille », jamais
  -- « le cabinet prononce ».
  avis            text not null default 'avec_reserves',
  objet           text,
  conclusions     text,
  -- La date à laquelle les réserves doivent être levées, et celle qui ouvre
  -- l'année de parfait achèvement (phase 5, point 33 du référentiel).
  delai_levee     date,
  depart_gpa      date,
  lieu_signature  text,
  date_signature  date,
  statut          text not null default 'brouillon',
  auteur_id       uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on table public.btp_amo_receptions is
  'L''assistance du cabinet à une réception de travaux. Ce n''est pas le procès-verbal : la réception est prononcée par le maître d''ouvrage.';

create index if not exists btp_amo_receptions_deal_idx
  on public.btp_amo_receptions (deal_id, date_reception desc);

alter table public.btp_amo_receptions enable row level security;

drop policy if exists btp_amo_receptions_acces on public.btp_amo_receptions;
create policy btp_amo_receptions_acces on public.btp_amo_receptions
  for all
  using (btp_releve_visible(deal_id))
  with check (btp_releve_visible(deal_id));

-- --------------------------------------------------------- les réserves
create table if not exists public.btp_amo_reserves (
  id              uuid primary key default gen_random_uuid(),
  reception_id    uuid not null references public.btp_amo_receptions(id) on delete cascade,
  rang            integer not null default 1,
  -- ⚠ 'reserve' OU 'surveiller', DANS UNE SEULE TABLE. Une réserve qualifie
  -- la réception et doit être levée ; un point à surveiller ne la bloque pas
  -- et accompagne l'année de parfait achèvement. Les séparer en deux tables
  -- aurait obligé à trancher au moment de l'écrire, alors qu'on bascule l'un
  -- vers l'autre en relisant la liste avec le client.
  nature          text not null default 'reserve',
  lot             text,
  localisation    text,
  libelle         text,
  description     text,
  -- Le délai propre à CETTE réserve, quand il diffère du délai général.
  delai           date,
  levee           boolean not null default false,
  date_levee      date,
  photos          text[] not null default '{}',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint btp_amo_reserves_nature_chk check (nature in ('reserve', 'surveiller'))
);

comment on table public.btp_amo_reserves is
  'Une réserve constatée à la réception, ou un point à surveiller. La réserve se lève après coup : c''est ce suivi qui distingue ce livrable du compte rendu de visite.';

create index if not exists btp_amo_reserves_reception_idx
  on public.btp_amo_reserves (reception_id, rang);

alter table public.btp_amo_reserves enable row level security;

-- Le droit remonte à la réception, puis à l'affaire. Même motif que
-- `btp_amo_visite_visible` : une réserve n'a pas de `deal_id` à elle.
create or replace function public.btp_amo_reception_visible(p_reception uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (select 1 from public.btp_amo_receptions r
                  where r.id = p_reception and public.btp_releve_visible(r.deal_id))
$$;

drop policy if exists btp_amo_reserves_acces on public.btp_amo_reserves;
create policy btp_amo_reserves_acces on public.btp_amo_reserves
  for all
  using (btp_amo_reception_visible(reception_id))
  with check (btp_amo_reception_visible(reception_id));

-- ------------------------------------------------------------- les photos
-- ⚠ UN SEAU À PART, comme pour les visites (lot 16) : la policy de
-- `btp-amo-visites` remonte à la VISITE par le premier segment du chemin, et
-- un fichier rangé sous un identifiant de réception y serait refusé. Élargir
-- sa fonction aurait touché le contrôle d'accès de photos déjà en ligne.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('btp-amo-receptions', 'btp-amo-receptions', false, 10485760,
        array['image/jpeg','image/png','image/webp','image/heic'])
on conflict (id) do nothing;

-- Le chemin porte le droit : `<reception_id>/<horodatage>-<nom>`.
create or replace function public.btp_amo_reception_objet_visible(p_nom text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (select 1 from public.btp_amo_receptions r
                  where r.id::text = split_part(p_nom, '/', 1)
                    and public.btp_releve_visible(r.deal_id))
$$;

drop policy if exists btp_amo_receptions_objets_lecture on storage.objects;
create policy btp_amo_receptions_objets_lecture on storage.objects
  for select using (bucket_id = 'btp-amo-receptions'
                    and public.btp_amo_reception_objet_visible(name));

drop policy if exists btp_amo_receptions_objets_ajout on storage.objects;
create policy btp_amo_receptions_objets_ajout on storage.objects
  for insert with check (bucket_id = 'btp-amo-receptions'
                         and public.btp_amo_reception_objet_visible(name));

drop policy if exists btp_amo_receptions_objets_maj on storage.objects;
create policy btp_amo_receptions_objets_maj on storage.objects
  for update using (bucket_id = 'btp-amo-receptions'
                    and public.btp_amo_reception_objet_visible(name))
            with check (bucket_id = 'btp-amo-receptions'
                        and public.btp_amo_reception_objet_visible(name));

drop policy if exists btp_amo_receptions_objets_suppr on storage.objects;
create policy btp_amo_receptions_objets_suppr on storage.objects
  for delete using (bucket_id = 'btp-amo-receptions'
                    and public.btp_amo_reception_objet_visible(name));

-- ------------------------------------------------------------ le temps réel
drop trigger if exists crm_temps_reel_ins on public.btp_amo_receptions;
create trigger crm_temps_reel_ins after insert on public.btp_amo_receptions
  referencing new table as lignes
  for each statement execute function crm_signaler_changement();
drop trigger if exists crm_temps_reel_upd on public.btp_amo_receptions;
create trigger crm_temps_reel_upd after update on public.btp_amo_receptions
  referencing new table as lignes
  for each statement execute function crm_signaler_changement();
drop trigger if exists crm_temps_reel_del on public.btp_amo_receptions;
create trigger crm_temps_reel_del after delete on public.btp_amo_receptions
  referencing old table as lignes
  for each statement execute function crm_signaler_changement();

drop trigger if exists crm_temps_reel_ins on public.btp_amo_reserves;
create trigger crm_temps_reel_ins after insert on public.btp_amo_reserves
  referencing new table as lignes
  for each statement execute function crm_signaler_changement();
drop trigger if exists crm_temps_reel_upd on public.btp_amo_reserves;
create trigger crm_temps_reel_upd after update on public.btp_amo_reserves
  referencing new table as lignes
  for each statement execute function crm_signaler_changement();
drop trigger if exists crm_temps_reel_del on public.btp_amo_reserves;
create trigger crm_temps_reel_del after delete on public.btp_amo_reserves
  referencing old table as lignes
  for each statement execute function crm_signaler_changement();
