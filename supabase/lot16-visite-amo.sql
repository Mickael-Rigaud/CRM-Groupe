-- =====================================================================
--  Lot 16 — La visite AMO et son compte rendu (BTP Expertise)
--  Appliqué le 09/12/2026 sur le projet qnidmkufauzguultdmky.
--  À exécuter une seule fois : Supabase > SQL Editor > New query.
--
--  Le deuxième des trois livrables AMO (le premier est le rapport de suivi,
--  lot 15). Une mission AMO se ponctue de VISITES — points de chantier,
--  réunions sur place — et chacune se rend au client par un compte rendu :
--  qui était là, ce qu'on a observé, ce qu'on préconise, ce qui reste à
--  surveiller, et les photos.
--
--  ⚠ CE N'EST PAS UNE CHECK-LIST, et c'est ce qui commande la forme. La visite
--  d'expertise coche 54 points d'un référentiel ; une visite de chantier
--  observe ce qu'il y a à observer ce jour-là. Les observations sont donc des
--  LIGNES LIBRES, numérotées dans l'ordre où on les écrit, et non des réponses
--  à des questions posées d'avance.
--
--  ⚠ PLUSIEURS VISITES PAR MISSION, à la différence du rapport de suivi (lot
--  15) qui est unique et se réédite. Une visite est un moment : elle a sa date
--  et elle ne se réécrit pas le mois suivant. Pas de contrainte d'unicité donc.
--
--  Le droit est celui de l'affaire, comme le suivi et le rapport :
--  `btp_releve_visible(deal_id)`.
-- =====================================================================

-- ---------------------------------------------------------------- la visite
create table if not exists public.btp_amo_visites (
  id              uuid primary key default gen_random_uuid(),
  deal_id         uuid not null references public.deals(id) on delete cascade,
  date_visite     date not null default current_date,
  -- Pourquoi cette visite-là, et qui était présent. ⚠ LES PARTICIPANTS SONT
  -- LA MOITIÉ D'UN COMPTE RENDU : un document qui rapporte une décision sans
  -- dire devant qui elle a été prise ne vaut rien le jour où elle est contestée.
  objet           text,
  participants    text,
  -- Ce que le client doit retenir, et ce qui vient ensuite.
  conclusions     text,
  suite           text,
  prochaine_visite date,
  lieu_signature  text,
  date_signature  date,
  statut          text not null default 'brouillon',
  auteur_id       uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on table public.btp_amo_visites is
  'Une visite de chantier d''une mission AMO. Plusieurs par mission : une visite est un moment daté, elle ne se réédite pas.';

create index if not exists btp_amo_visites_deal_idx
  on public.btp_amo_visites (deal_id, date_visite desc);

alter table public.btp_amo_visites enable row level security;

drop policy if exists btp_amo_visites_acces on public.btp_amo_visites;
create policy btp_amo_visites_acces on public.btp_amo_visites
  for all
  using (btp_releve_visible(deal_id))
  with check (btp_releve_visible(deal_id));

-- ----------------------------------------------------------- les observations
create table if not exists public.btp_amo_observations (
  id              uuid primary key default gen_random_uuid(),
  visite_id       uuid not null references public.btp_amo_visites(id) on delete cascade,
  rang            integer not null default 1,
  -- Le lot ou l'ouvrage concerné : « Gros œuvre », « Plomberie », « Façade
  -- sud ». Texte libre — le découpage en lots d'un chantier n'est pas le même
  -- d'une mission à l'autre, et une liste fermée se périmerait au deuxième.
  lot             text,
  libelle         text,
  constat         text,
  preconisation   text,
  -- ⚠ UNE VIGILANCE EST UNE OBSERVATION, PAS UNE LISTE À PART. Les séparer en
  -- deux tables aurait obligé à choisir au moment de l'écrire, alors qu'une
  -- observation devient un point de vigilance en relisant. Le document, lui,
  -- les remonte en tête.
  vigilance       boolean not null default false,
  photos          text[] not null default '{}',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on table public.btp_amo_observations is
  'Une observation d''une visite AMO : lot, constat, préconisation, photos. Ligne libre, numérotée dans l''ordre de la visite.';

create index if not exists btp_amo_observations_visite_idx
  on public.btp_amo_observations (visite_id, rang);

alter table public.btp_amo_observations enable row level security;

-- ⚠ LE DROIT REMONTE À LA VISITE, PUIS À L'AFFAIRE. Une observation n'a pas de
-- `deal_id` à elle : le copier aurait créé une deuxième vérité sur le dossier
-- auquel elle appartient, et une ligne orpheline le jour d'un déplacement.
create or replace function public.btp_amo_visite_visible(p_visite uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (select 1 from public.btp_amo_visites v
                  where v.id = p_visite and public.btp_releve_visible(v.deal_id))
$$;

drop policy if exists btp_amo_observations_acces on public.btp_amo_observations;
create policy btp_amo_observations_acces on public.btp_amo_observations
  for all
  using (btp_amo_visite_visible(visite_id))
  with check (btp_amo_visite_visible(visite_id));

-- ------------------------------------------------------------- les photos
-- ⚠ UN SEAU À PART, PAS CELUI DES RELEVÉS. La policy de `btp-releves` remonte
-- au relevé par le premier segment du chemin (`btp_releve_objet_visible`) : un
-- fichier rangé sous un identifiant de visite AMO y serait refusé. Élargir sa
-- fonction aurait touché le contrôle d'accès des photos d'expertise déjà en
-- ligne, pour rien.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('btp-amo-visites', 'btp-amo-visites', false, 10485760,
        array['image/jpeg','image/png','image/webp','image/heic'])
on conflict (id) do nothing;

-- ⚠ LE CHEMIN PORTE LE DROIT : `<visite_id>/<horodatage>-<nom>`. Ce n'est pas
-- une convention de nommage, c'est le contrôle d'accès lui-même.
create or replace function public.btp_amo_visite_objet_visible(p_nom text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (select 1 from public.btp_amo_visites v
                  where v.id::text = split_part(p_nom, '/', 1)
                    and public.btp_releve_visible(v.deal_id))
$$;

drop policy if exists btp_amo_visites_objets_lecture on storage.objects;
create policy btp_amo_visites_objets_lecture on storage.objects
  for select using (bucket_id = 'btp-amo-visites'
                    and public.btp_amo_visite_objet_visible(name));

drop policy if exists btp_amo_visites_objets_ajout on storage.objects;
create policy btp_amo_visites_objets_ajout on storage.objects
  for insert with check (bucket_id = 'btp-amo-visites'
                         and public.btp_amo_visite_objet_visible(name));

drop policy if exists btp_amo_visites_objets_maj on storage.objects;
create policy btp_amo_visites_objets_maj on storage.objects
  for update using (bucket_id = 'btp-amo-visites'
                    and public.btp_amo_visite_objet_visible(name))
            with check (bucket_id = 'btp-amo-visites'
                        and public.btp_amo_visite_objet_visible(name));

drop policy if exists btp_amo_visites_objets_suppr on storage.objects;
create policy btp_amo_visites_objets_suppr on storage.objects
  for delete using (bucket_id = 'btp-amo-visites'
                    and public.btp_amo_visite_objet_visible(name));

-- ------------------------------------------------------------ le temps réel
-- Sans ces déclencheurs, une visite écrite sur un téléphone n'apparaît sur le
-- poste du bureau qu'au rechargement complet de la page.
drop trigger if exists crm_temps_reel_ins on public.btp_amo_visites;
create trigger crm_temps_reel_ins after insert on public.btp_amo_visites
  referencing new table as lignes
  for each statement execute function crm_signaler_changement();
drop trigger if exists crm_temps_reel_upd on public.btp_amo_visites;
create trigger crm_temps_reel_upd after update on public.btp_amo_visites
  referencing new table as lignes
  for each statement execute function crm_signaler_changement();
drop trigger if exists crm_temps_reel_del on public.btp_amo_visites;
create trigger crm_temps_reel_del after delete on public.btp_amo_visites
  referencing old table as lignes
  for each statement execute function crm_signaler_changement();

drop trigger if exists crm_temps_reel_ins on public.btp_amo_observations;
create trigger crm_temps_reel_ins after insert on public.btp_amo_observations
  referencing new table as lignes
  for each statement execute function crm_signaler_changement();
drop trigger if exists crm_temps_reel_upd on public.btp_amo_observations;
create trigger crm_temps_reel_upd after update on public.btp_amo_observations
  referencing new table as lignes
  for each statement execute function crm_signaler_changement();
drop trigger if exists crm_temps_reel_del on public.btp_amo_observations;
create trigger crm_temps_reel_del after delete on public.btp_amo_observations
  referencing old table as lignes
  for each statement execute function crm_signaler_changement();
