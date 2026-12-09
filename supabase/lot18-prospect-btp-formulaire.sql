-- Lot 18 — Une demande du site btpexpertise.fr ouvre une fiche BTP propre (09/12/2026)
--
-- Test d'Élodie le 09/12 : un rendez-vous pris sur le site au nom de « Durand »,
-- avec son adresse e-mail, est arrivé dans le CRM sous le nom « Elodie Carré »,
-- avec une adresse à Chantilly que le formulaire ne demande même pas.
--
-- ⚠ LA CAUSE : `creer_prospect_btp` cherchait le contact PAR E-MAIL SEUL ET
-- DANS TOUT LE GROUPE. L'adresse appartenait à une fiche RGD / courtage : la
-- demande s'y est rattachée, a gardé son nom et son adresse, et lui a ajouté
-- BTP. Deux règles du CRM étaient violées d'un coup :
--   - chaque structure a SA base (un doublon ne se cherche que parmi les
--     contacts dont `activities` contient 'btp') ;
--   - deux noms sur une même adresse sont deux personnes (rapprochement sur le
--     moyen de contact ET le nom, comparés par `fn_nom_aplati`).
--
-- ⚠ CE QUE LA FONCTION RANGE AUSSI AUTREMENT :
--   - la ville du formulaire est la VILLE DU BIEN (« Ville du bien » sur le
--     site) : elle va dans `fields.ville`, que la fiche projet lit dans son
--     champ « Ville ». Elle allait dans `fields.adresse` (« Adresse du bien »),
--     et dans la ville du CONTACT, qu'elle n'est pas forcément ;
--   - `fields.detail` ne garde que le message du client. Le script du site le
--     préfixe de « Besoin : … / Demande : … / Format : … », trois lignes déjà
--     rangées ailleurs (`besoin`, `problematique`) ; le format du rendez-vous
--     part dans `fields.format_rdv`.
--
-- La signature ne change pas : le script Google du site l'appelle tel quel.

create or replace function public.creer_prospect_btp(
  p_prenom text, p_nom text, p_email text, p_telephone text, p_ville text,
  p_probleme text, p_type_bien text, p_description text, p_canal text,
  p_consentement boolean default false,
  p_rdv timestamp with time zone default null,
  p_besoin text default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_contact uuid;
  v_deal    uuid;
  v_titre   text;
  v_etape   text;
  v_mission text;
  v_email   text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_tel     text := nullif(regexp_replace(coalesce(p_telephone, ''), '[^0-9+]', '', 'g'), '');
  v_qui     text := public.fn_nom_aplati(concat_ws(' ', nullif(trim(p_prenom), ''), nullif(trim(p_nom), '')));
  v_message text;
  v_format  text;
begin
  if coalesce(nullif(trim(p_nom), ''), v_email) is null then
    raise exception 'Nom ou e-mail requis';
  end if;

  -- Le message du client, sans les trois lignes d'en-tête du script du site.
  v_message := nullif(btrim(regexp_replace(coalesce(p_description, ''),
    '^(\s*(Besoin|Demande|Format)\s*:[^\n]*(\n|$))+', ''), E' \n\r\t'), '');
  v_format := nullif(btrim(substring(coalesce(p_description, '') from 'Format\s*:\s*([^\n]*)')), '');

  -- Un contact de BTP Expertise, non archivé, joignable pareil ET du même nom.
  select c.id into v_contact
    from public.contacts c
   where 'btp' = any(c.activities)
     and c.archived_at is null
     and ((v_email is not null and lower(trim(c.email)) = v_email)
       or (v_tel is not null and regexp_replace(coalesce(c.phone, ''), '[^0-9+]', '', 'g') = v_tel))
     and (v_qui is null
       or public.fn_nom_aplati(concat_ws(' ', c.first_name, c.last_name)) = v_qui)
   order by (v_email is not null and lower(trim(c.email)) = v_email) desc, c.created_at
   limit 1;

  if v_contact is null then
    insert into public.contacts
      (first_name, last_name, email, phone,
       activities, type, channel, consent, created_at)
    values
      (nullif(trim(p_prenom), ''), nullif(trim(p_nom), ''),
       nullif(trim(p_email), ''), nullif(trim(p_telephone), ''),
       array['btp']::text[], 'Prospect', p_canal,
       coalesce(p_consentement, false), now())
    returning id into v_contact;
  else
    update public.contacts
       set phone      = coalesce(phone, nullif(trim(p_telephone), '')),
           consent    = consent or coalesce(p_consentement, false),
           updated_at = now()
     where id = v_contact;
  end if;

  v_etape := case when p_rdv is null then 'lead' else 'rdv1' end;

  v_mission := case
    when coalesce(p_besoin, '')   ~* '(^|[^[:alpha:]])amo([^[:alpha:]]|$)'
      or coalesce(p_besoin, '')   ~* 'ouvrage'
      or coalesce(p_probleme, '') ~* '(^|[^[:alpha:]])amo([^[:alpha:]]|$)'
      or coalesce(p_probleme, '') ~* 'ouvrage'
    then 'amo' else 'expertise' end;

  v_titre := coalesce(nullif(trim(p_probleme), ''), 'Demande') ||
             ' — ' || coalesce(nullif(trim(p_nom), ''), 'sans nom') ||
             case when nullif(trim(p_ville), '') is null
                  then '' else ' (' || trim(p_ville) || ')' end;

  insert into public.deals
    (title, activity, stage, status, contact_id, channel,
     fields, stage_history, created_at, stage_changed_at)
  values
    (v_titre, 'btp', v_etape, 'open', v_contact, p_canal,
     jsonb_strip_nulls(jsonb_build_object(
       'type_mission',  v_mission,
       'besoin',        nullif(trim(coalesce(p_besoin, '')), ''),
       'problematique', p_probleme,
       'type_bien',     p_type_bien,
       'contexte',      'Particulier',
       'ville',         nullif(trim(p_ville), ''),
       'format_rdv',    v_format,
       'date_visite',   case when p_rdv is null then null
                             else to_char(p_rdv at time zone 'Europe/Paris',
                                          'YYYY-MM-DD') end,
       'origine',       'Formulaire btpexpertise.fr',
       'detail',        v_message
     )),
     case when p_rdv is null
          then jsonb_build_array(jsonb_build_object('stage', 'lead', 'at', now()))
          else jsonb_build_array(
                 jsonb_build_object('stage', 'lead', 'at', now()),
                 jsonb_build_object('stage', 'rdv1', 'at', now()))
     end,
     now(), now())
  returning id into v_deal;

  if p_rdv is not null then
    insert into public.activities
      (activity, type, title, due_date, due_time, done,
       deal_id, contact_id, notes, created_at, updated_at)
    values
      ('btp', 'rdv', v_titre,
       (p_rdv at time zone 'Europe/Paris')::date,
       to_char(p_rdv at time zone 'Europe/Paris', 'HH24:MI'),
       false, v_deal, v_contact,
       v_message,
       now(), now());
  end if;

  return v_deal;
end;
$function$;
