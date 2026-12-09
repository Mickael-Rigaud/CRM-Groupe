-- =====================================================================
--  Lot 15 — Le rapport de suivi d'une mission AMO (BTP Expertise)
--  Appliqué le 09/12/2026 sur le projet qnidmkufauzguultdmky.
--  À exécuter une seule fois : Supabase > SQL Editor > New query.
--
--  Une AMO ne produit pas un rapport d'expertise : elle accompagne, elle
--  conseille, et ce qu'on remet au client est le COMPTE RENDU DE CE QUI A ÉTÉ
--  FAIT — l'avancement des six phases, les vigilances signalées et leur date,
--  ce qui reste avant la prochaine échéance.
--
--  ⚠ LA TABLE NE PORTE QUE CE QUI S'ÉCRIT. L'avancement, les vigilances et les
--  points de frontière sont DANS `btp_amo_suivi`, datés et signés : les
--  recopier ici donnerait deux vérités sur le même geste, et c'est le document
--  remis au client qui finirait par mentir. Le rapport ne stocke donc que
--  l'objet, le périmètre, les conclusions, la signature — et les trois
--  corrections d'en-tête, sur le modèle de `btp_rapports`.
--
--  ⚠ UN SEUL RAPPORT PAR MISSION, et c'est le sens de la contrainte d'unicité.
--  Une mission AMO dure des mois : le document se réédite à chaque jalon, il ne
--  se duplique pas. Deux lignes donneraient deux documents divergents pour la
--  même affaire, et on ne saurait plus lequel a été remis.
--
--  Le droit est celui de l'affaire, exactement comme `btp_amo_suivi` :
--  `btp_releve_visible(deal_id)` répond « cette affaire m'est-elle visible ».
-- =====================================================================

create table if not exists public.btp_amo_rapports (
  id              uuid primary key default gen_random_uuid(),
  deal_id         uuid not null references public.deals(id) on delete cascade,
  -- Les trois corrections d'en-tête : vides, le document reprend la fiche projet.
  bien            text,
  maitre_ouvrage  text,
  intervenant     text,
  -- Ce qui demande un jugement, et que le CRM ne peut pas déduire.
  objet           text,
  perimetre       text,
  conclusions     text,
  lieu_signature  text,
  date_signature  date,
  statut          text not null default 'brouillon',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint btp_amo_rapports_deal_unique unique (deal_id)
);

comment on table public.btp_amo_rapports is
  'Le rapport de suivi d''une mission AMO. Ne porte que ce qui s''écrit : l''avancement, les vigilances et les points de frontière restent dans btp_amo_suivi.';

create index if not exists btp_amo_rapports_deal_idx
  on public.btp_amo_rapports (deal_id);

alter table public.btp_amo_rapports enable row level security;

drop policy if exists btp_amo_rapports_acces on public.btp_amo_rapports;
create policy btp_amo_rapports_acces on public.btp_amo_rapports
  for all
  using (btp_releve_visible(deal_id))
  with check (btp_releve_visible(deal_id));

-- Le temps réel du CRM : sans ces trois déclencheurs, un rapport écrit sur un
-- poste n'apparaît sur l'autre qu'au rechargement complet de la page.
drop trigger if exists crm_temps_reel_ins on public.btp_amo_rapports;
create trigger crm_temps_reel_ins after insert on public.btp_amo_rapports
  referencing new table as lignes
  for each statement execute function crm_signaler_changement();

drop trigger if exists crm_temps_reel_upd on public.btp_amo_rapports;
create trigger crm_temps_reel_upd after update on public.btp_amo_rapports
  referencing new table as lignes
  for each statement execute function crm_signaler_changement();

drop trigger if exists crm_temps_reel_del on public.btp_amo_rapports;
create trigger crm_temps_reel_del after delete on public.btp_amo_rapports
  referencing old table as lignes
  for each statement execute function crm_signaler_changement();
