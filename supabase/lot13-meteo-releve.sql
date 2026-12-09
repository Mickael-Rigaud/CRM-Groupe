-- =====================================================================
--  Lot 13 — Les conditions météo se notent pendant la visite (BTP Expertise)
--  Appliqué le 09/12/2026 sur le projet qnidmkufauzguultdmky.
--  À exécuter une seule fois : Supabase > SQL Editor > New query.
--
--  Le rapport d'expertise demande les conditions météo. C'était la seule
--  information du document qu'on ne pouvait pas noter AU MOMENT OÙ ON LA
--  CONSTATE : l'expert est sur place, sous la pluie ou au soleil, et le champ
--  l'attendait au bureau trois jours plus tard — « temps sec ou pas ? » se
--  retrouve alors de mémoire, ou pas du tout.
--
--  Elle se note donc dans la check-list, à côté de la date de visite, et le
--  rapport la reprend comme il reprend l'adresse ou l'intervenant : la valeur
--  du relevé est la déduction, le rapport ne stocke que la correction.
--  `btp_rapports.meteo` reste donc en place et garde la main.
-- =====================================================================

alter table public.btp_releves
  add column if not exists meteo text;

comment on column public.btp_releves.meteo is
  'Conditions météo constatées pendant la visite. Déduction reprise par btp_rapports.meteo, qui ne porte que la correction.';
