-- Lot 19 — Une notification sur les téléphones à chaque rendez-vous BTP Expertise (11/12/2026)
--
-- Demande d'Élodie : « je voudrais rajouter les notifications sur les
-- téléphones à chaque nouveau rendez-vous de btp expertise ».
--
-- MÊME TUYAU QUE LES LEADS RGD (migration 20261102084811) : une ligne dans
-- `notifications_file` par destinataire, puis `notifications_appeler()` pour
-- l'envoyer tout de suite par l'Edge Function `notifications-crm`.
--
-- ⚠ CE QUI SONNE : un rendez-vous (`activities`, activité 'btp', type 'rdv')
-- ÉCRIT PAR LE SITE — `creer_prospect_btp`, appelé sans utilisateur connecté.
-- Un rendez-vous qu'on pose soi-même dans le CRM ne sonne pas : celui qui le
-- crée le sait déjà (même règle que les leads RGD, `auth.uid()` vide).
-- Une demande du site SANS rendez-vous (étape « lead ») sonne aussi, sous un
-- autre titre : c'est le même client à rappeler.
--
-- ⚠ QUI LA REÇOIT : la direction qui a BTP dans ses espaces (Mickael, Élodie),
-- plus le responsable de l'affaire s'il en a un et un compte. Pas Stéphanie
-- (direction sans BTP), pas les ouvriers.

create or replace function public.destinataires_btp(p_responsable uuid)
returns setof uuid
language sql stable security definer
set search_path to 'public'
as $$
  select id from public.profiles
   where active and role = 'direction' and 'btp' = any(activities)
  union
  select id from public.profiles
   where id = p_responsable and active and role <> 'ouvrier'
$$;

-- « ven. 12 déc. à 10:00 », sans dépendre de la langue du serveur.
create or replace function public.date_courte_fr(p_jour date, p_heure text)
returns text
language sql immutable
as $$
  select (array['dim.','lun.','mar.','mer.','jeu.','ven.','sam.'])[extract(dow from p_jour)::int + 1]
      || ' ' || extract(day from p_jour)::int || ' '
      || (array['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'])[extract(month from p_jour)::int]
      || case when nullif(p_heure, '') is null then '' else ' à ' || p_heure end
$$;

create or replace function public.notifier_rdv_btp()
returns trigger
language plpgsql security definer
set search_path to 'public'
as $$
declare
  v_owner uuid;
  v_format text;
begin
  if auth.uid() is not null then return null; end if;
  select owner_id, fields->>'format_rdv' into v_owner, v_format
    from public.deals where id = new.deal_id;

  insert into public.notifications_file (profile_id, titre, corps, url, tag)
  select d,
         'Nouveau rendez-vous BTP Expertise',
         concat_ws(' · ', new.title, public.date_courte_fr(new.due_date, new.due_time), v_format),
         './#/pipeline/btp' || case when new.deal_id is null then '' else '?fiche=' || new.deal_id end,
         'rdv-btp-' || new.id
    from public.destinataires_btp(v_owner) d;

  perform public.notifications_appeler();
  return null;
end
$$;

create or replace function public.notifier_demande_btp()
returns trigger
language plpgsql security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is not null then return null; end if;
  insert into public.notifications_file (profile_id, titre, corps, url, tag)
  select d,
         'Nouvelle demande BTP Expertise',
         concat_ws(' · ', new.title, 'sans rendez-vous'),
         './#/pipeline/btp?fiche=' || new.id,
         'lead-btp-' || new.id
    from public.destinataires_btp(new.owner_id) d;

  perform public.notifications_appeler();
  return null;
end
$$;

drop trigger if exists notifier_rdv_btp on public.activities;
create trigger notifier_rdv_btp
  after insert on public.activities
  for each row when (new.activity = 'btp' and new.type = 'rdv')
  execute function public.notifier_rdv_btp();

drop trigger if exists notifier_demande_btp on public.deals;
create trigger notifier_demande_btp
  after insert on public.deals
  for each row when (new.activity = 'btp' and new.stage = 'lead')
  execute function public.notifier_demande_btp();

revoke all on function public.destinataires_btp(uuid) from public, anon, authenticated;
revoke all on function public.notifier_rdv_btp() from public, anon, authenticated;
revoke all on function public.notifier_demande_btp() from public, anon, authenticated;
