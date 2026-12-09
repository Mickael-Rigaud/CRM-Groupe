-- =====================================================================
--  Lot 12 — Le moment du dossier sur les modèles de mail (BTP Expertise)
--  Appliqué le 09/12/2026 sur le projet qnidmkufauzguultdmky.
--  À exécuter une seule fois : Supabase > SQL Editor > New query.
--
--  L'écran « Mails & modèles » rangeait les 32 modèles par séquence
--  (Séquence AMO, Séquence expertise, Avant le rendez-vous téléphonique).
--  Il range désormais par MOMENT DU DOSSIER, les deux métiers mélangés :
--  avant le rendez-vous, la proposition, pendant la mission, fin de mission.
--
--  Jusqu'ici ce moment était DÉDUIT de la séquence et de la position. C'était
--  juste sur les 32 modèles existants (3 / 7 / 14 / 8, aucun mal placé), mais
--  un modèle ajouté serait tombé dans « mission » par défaut. Il devient une
--  donnée, modifiable dans le formulaire du modèle.
-- =====================================================================

alter table public.mail_templates
  add column if not exists moment text;

-- La contrainte autorise le vide : un modèle créé sans moment reste déduit par
-- l'écran. Elle n'empêche donc aucune saisie, elle écarte les fautes de frappe.
alter table public.mail_templates
  drop constraint if exists mail_templates_moment_check;
alter table public.mail_templates
  add constraint mail_templates_moment_check
  check (moment is null or moment in ('avant', 'proposition', 'mission', 'fin'));

comment on column public.mail_templates.moment is
  'Moment du dossier : avant | proposition | mission | fin. Vide = deduit par l''ecran.';

-- Remplissage des 32 modèles du cabinet, avec la règle qui servait à déduire.
-- ⚠ LE SEUIL DE LA FIN DIFFÈRE ENTRE LES DEUX SÉQUENCES : en expertise, la
-- remise du rapport (E10, position 100) ouvre la fin ; en AMO, c'est la fin de
-- mission (B12, position 120). Un seuil unique rangeait E10 et E11 dans
-- « pendant la mission ».
-- Le `moment is null` rend le script rejouable sans écraser une saisie faite
-- depuis l'écran.
update public.mail_templates
set moment = case
      when theme like 'Avant%' and position <= 40 then 'avant'
      when theme like 'Avant%'                    then 'proposition'
      when position <= 30                         then 'proposition'
      when position < (case when theme = 'Séquence expertise' then 100 else 120 end)
                                                  then 'mission'
      else 'fin'
    end
where activity = 'btp' and moment is null;

-- Contrôle : doit rendre avant 3, proposition 7, mission 14, fin 8.
--   select moment, count(*) from public.mail_templates
--   where activity = 'btp' group by moment;
