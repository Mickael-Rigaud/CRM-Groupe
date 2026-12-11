-- lot20 — chaque application de structure reçoit sa structure (11/12/2026)
--
-- Élodie : « fais en sorte que chaque appli reçoive sa structure ». Sur iPhone,
-- le logo d'une notification est TOUJOURS celui de l'application qui la reçoit
-- (Apple ignore l'icône envoyée). Chaque application posée sur l'écran
-- d'accueil (CRM Groupe, RGD Renova, BTP Expertise…) y a son propre
-- abonnement : on le marque de sa structure, et `notifications-crm` /
-- `rappels-echeances` n'envoient qu'à l'application de la structure du message.
--
-- ⚠ `structure` N'EST POSÉE QUE SUR IPHONE (js/rappels.js). Sur Android et sur
-- ordinateur, toutes les applications partagent UN SEUL abonnement : le marquer
-- d'une structure lui ferait manquer les autres. Sans structure = reçoit tout.
-- 'groupe' = l'application générale (index.html) sur iPhone.

alter table public.push_abonnements
  add column if not exists structure text
  check (structure in ('groupe', 'rgd', 'btp', 'courtage', 'propulsion'));

drop function if exists public.push_abonner(text, text, text, text);

create or replace function public.push_abonner(p_endpoint text, p_p256dh text, p_auth text,
                                               p_appareil text default null,
                                               p_structure text default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if auth.uid() is null then
    raise exception 'Connexion requise pour activer les notifications';
  end if;
  if coalesce(p_endpoint, '') !~ '^https://' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'Abonnement incomplet';
  end if;
  -- Une structure inconnue est ramenée à « sans structure » plutôt que refusée :
  -- l'appareil reçoit alors tout, ce qui vaut mieux que rien.
  if p_structure is not null and p_structure not in ('groupe', 'rgd', 'btp', 'courtage', 'propulsion') then
    p_structure := null;
  end if;
  insert into public.push_abonnements (profile_id, endpoint, p256dh, auth, appareil, structure)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_appareil, 200), p_structure)
  on conflict (endpoint) do update
    set profile_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth,
        appareil = excluded.appareil, structure = excluded.structure, vu_le = now();
end
$function$;

revoke all on function public.push_abonner(text, text, text, text, text) from public, anon;
grant execute on function public.push_abonner(text, text, text, text, text) to authenticated, service_role;
