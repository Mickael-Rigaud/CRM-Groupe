-- =====================================================================
--  Lot 14 — La cause probable se note désordre par désordre (BTP Expertise)
--  Appliqué le 09/12/2026 sur le projet qnidmkufauzguultdmky.
--  À exécuter une seule fois : Supabase > SQL Editor > New query.
--
--  Le rapport a une section « Hypothèses sur les causes », et elle vaut pour
--  TOUT le rapport. Or une fissure de façade et un plafond qui se bombe n'ont
--  pas la même cause : l'hypothèse se dit désordre par désordre, et elle se
--  lit à côté du constat qu'elle explique, pas trois pages plus loin.
--
--  La section 4 reste en place : elle porte ce qui vaut pour l'ensemble du
--  bâtiment — un mouvement de structure, un défaut d'évacuation général. La
--  nouvelle colonne porte ce qui ne vaut que pour UN désordre.
--
--  ⚠ RIEN N'EST OBLIGATOIRE : une cause laissée vide ne sort pas sur le
--  document. Une ligne « Cause probable — » sur un rapport remis au client se
--  lirait comme un oubli, alors que tous les désordres n'en appellent pas une.
-- =====================================================================

alter table public.btp_rapport_lignes
  add column if not exists cause text;

comment on column public.btp_rapport_lignes.cause is
  'Cause probable de CE désordre. Complète la section 4 du rapport, qui porte les hypothèses valant pour tout le bâtiment. Facultative : vide, elle ne sort pas sur le document.';
