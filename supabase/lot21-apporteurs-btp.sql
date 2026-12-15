-- Lot 21 — La commission des apporteurs d'affaires BTP Expertise (15/12/2026)
--
-- Demande d'Élodie : « fais la base des apporteurs d'affaires ». Les
-- apporteurs sont des organisations de type « Partenaire » rangées dans
-- l'activité 'btp' (diagnostiqueurs, agents immobiliers, notaires, courtiers,
-- banques, artisans, architectes) ; une mission porte déjà le sien dans
-- `deals.referrer_org_id`. Rien de neuf de ce côté.
--
-- Ce qui manquait : la COMMISSION, qui « dépend de l'apporteur ». Deux
-- colonnes sur l'organisation, vides par défaut, que seul l'écran BTP écrit :
--   - commission_mode   : 'aucune', 'pourcentage' (du montant HT de la
--                         mission) ou 'forfait' (par mission) ;
--   - commission_valeur : le pourcentage ou le montant en euros.
-- Le versement se coche mission par mission dans `deals.fields`
-- (`commission_versee_le`) : aucune colonne pour ça. `fn_fields_whitelist`
-- ne filtre que les écritures du site, pas celles du CRM.
--
-- Additive et sans défaut : les lignes existantes (courtage, Propulsion,
-- RGD) ne changent pas, et une ancienne version de l'écran les ignore.

alter table public.organisations
  add column if not exists commission_mode text
    check (commission_mode is null or commission_mode in ('aucune', 'pourcentage', 'forfait')),
  add column if not exists commission_valeur numeric
    check (commission_valeur is null or commission_valeur >= 0);

comment on column public.organisations.commission_mode is
  'Apporteur BTP : aucune, pourcentage (du HT de la mission) ou forfait (par mission). Lot 21, 15/12/2026.';
comment on column public.organisations.commission_valeur is
  'Apporteur BTP : pourcentage ou montant en euros, selon commission_mode. Lot 21, 15/12/2026.';
