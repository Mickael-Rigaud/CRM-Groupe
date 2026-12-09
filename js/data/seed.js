// Jeu de données de démonstration (mode local uniquement).
import { SEED_BROKERS } from './seed-vivier.js';
import { SEED_VIVIER_BTP, SEED_VIVIER_BTP_EVENEMENTS } from './seed-vivier-btp.js';
import { SEED_ATLAS_BTP } from './seed-atlas-btp.js';
import { SEED_CHECKLIST_BTP } from './seed-checklist-btp.js';
import { SEED_SITE, deplierSite } from './seed-site.js';
const d = (offsetDays, h = 9) => {
  const x = new Date(); x.setHours(h, 0, 0, 0); x.setDate(x.getDate() + offsetDays); return x.toISOString();
};
const day = (offsetDays) => d(offsetDays).slice(0, 10);

// Une photo de visite de demonstration, DESSINEE et non telechargee : le mode
// demo n'a ni seau de stockage ni reseau. ⚠ L'ecran distingue les deux sortes
// de valeurs que porte la colonne `photos` — une adresse `data:` en demo, un
// CHEMIN a faire signer en production — et le test porte sur « c'est deja une
// adresse », jamais sur « ce n'est pas un chemin ».
const PHOTO_VISITE = (texte, fond) =>
  `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='320' height='240'>`
  + `<rect width='320' height='240' fill='%23${fond}'/>`
  + `<text x='160' y='128' font-family='sans-serif' font-size='20' fill='%23405060' `
  + `text-anchor='middle'>${texte}</text></svg>`;

export const SEED_USERS = [
  { id: 'u-mickael', full_name: 'Mickael Rigaud', email: 'mickael@example.com', role: 'direction', activities: ['rgd', 'btp', 'courtage', 'propulsion'], active: true, patrimony_access: true },
  { id: 'u-stephanie', full_name: 'Stéphanie', email: 'stephanie@example.com', role: 'propulsion', activities: ['propulsion'], active: true, rental_access: true },
  { id: 'u-elodie', full_name: 'Élodie', email: 'elodie@example.com', role: 'propulsion', activities: ['propulsion'], active: true },
  { id: 'u-charge', full_name: "Chargé d'affaires (démo)", email: 'charge@example.com', role: 'charge_affaires', activities: ['rgd', 'btp'], active: true },
  // ⚠ L'OUVRIER DE LA DEMO PORTE L'IDENTIFIANT QUE NOMME `rgd-metiers.js`
  // (`u-franck`). Sans lui, la demonstration ne montrerait NI le formulaire
  // resserre sur l'electricite, NI l'aiguillage des demandes du 06 et du 83 :
  // les deux se decident sur ce compte, et le defaut ne se verrait qu'en vrai.
  { id: 'u-franck', full_name: 'Franck', email: 'franck@example.com', role: 'ouvrier', activities: ['rgd'], active: true },
];

// Les statistiques des réseaux en démo (12/10/2026) : 60 jours fabriqués à
// partir d'aujourd'hui, pour que l'écran Analyse montre des courbes ET une
// comparaison avec la période précédente. Chiffres INVENTÉS, tirés d'une
// formule fixe (pas de hasard : l'écran ne doit pas changer à chaque ouverture).
// Les jours Meta Ads de démonstration : une formule fixe, pour que la démo
// rende les mêmes chiffres d'une ouverture à l'autre.
function metaAdsDemo() {
  const out = [];
  const jourDe = (n) => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date(Date.now() - n * 86400000));
  for (let n = 0; n < 90; n++) {
    const jour = jourDe(n);
    if (n <= 40) out.push({ campagne_id: 'demo-camp-1', activity: 'rgd', jour, depense: 11 + (n % 5) * 1.7,
      impressions: 900 + (n % 7) * 60, portee: 620 + (n % 6) * 40, clics: 9 + (n % 4) * 3,
      leads: n === 6 || n === 2 || n % 9 === 4 ? 1 : 0 });
    if (n >= 20 && n <= 75) out.push({ campagne_id: 'demo-camp-2', activity: 'rgd', jour, depense: 8 + (n % 3) * 2,
      impressions: 700 + (n % 5) * 50, portee: 500 + (n % 4) * 30, clics: 6 + (n % 3) * 2, leads: n % 8 === 3 ? 1 : 0 });
  }
  return out;
}

function statsDemo() {
  const lignes = [];
  const base = { rgd: { facebook: [600, 850, 9, 8], instagram: [180, 450, 4, 812] }, btp: { facebook: [3, 5, 0, 2], instagram: [8, 20, 1, 180] } };
  for (const [act, res] of Object.entries(base)) {
    for (const [reseau, [po, vu, int, ab]] of Object.entries(res)) {
      for (let i = 1; i <= 60; i++) {
        const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
        const vague = 1 + 0.35 * Math.sin(i / 3) + (i % 7 === 2 ? 0.4 : 0);
        lignes.push({ activity: act, reseau, jour: d, abonnes: i === 1 ? ab : null,
          nouveaux_abonnes: i % 5 === 0 ? 1 : 0, portee: Math.round(po * vague), vues: Math.round(vu * vague),
          interactions: Math.round(int * vague), visites_profil: i % 3, releve_le: new Date().toISOString() });
      }
    }
  }
  // ⚠ TIKTOK N'A QU'UNE COLONNE REMPLIE, ET C'EST LA RÉALITÉ DE SON API : elle
  // ne donne ni portée, ni vues par jour, ni visites de profil — seulement le
  // nombre d'abonnés à l'instant où on le lit. Les semer comme Facebook
  // montrerait en démo des chiffres que la production n'aura jamais.
  for (let i = 1; i <= 60; i++) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    lignes.push({ activity: 'rgd', reseau: 'tiktok', jour: d,
      abonnes: 1240 - Math.round(i * 2.4), releve_le: new Date().toISOString() });
  }
  return lignes;
}
const postsDemo = () => [
  ['instagram', 'rgd', 6, 'reel', 'Avant / après : salle de bain à Chantilly', 1840, 3120, 64, 5, 22],
  ['instagram', 'rgd', 20, 'carrousel', 'Cuisine ouverte, du gros œuvre à la pose', 920, 1610, 41, 3, 15],
  ['facebook', 'rgd', 12, 'added_video', 'Chantier terminé à Senlis', 2100, 3400, 18, 2, null],
  ['instagram', 'btp', 4, 'carrousel', 'Trois devis. Trois prix. Lequel choisir ?', 64, 140, 9, 1, 3],
  ['facebook', 'btp', 9, 'added_photos', 'Les signaux qui rassurent à tort', 6, 9, 0, 0, null],
].map(([reseau, activity, ilya, type, apercu, portee, vues, likes, commentaires, enregistrements], i) => ({
  reseau, activity, post_id: `demo-post-${i}`, type, apercu, portee, vues, likes, commentaires, enregistrements,
  publie_le: new Date(Date.now() - ilya * 86400000).toISOString(), lien: 'https://www.instagram.com/',
  interactions: likes + commentaires + (enregistrements || 0), releve_le: new Date().toISOString(),
})).concat(TIKTOK_DEMO.map(([ilya, apercu, vues, likes, commentaires, partages], i) => ({
  // ⚠ `portee` ET `enregistrements` RESTENT NULS : TikTok ne les donne pas, et
  // l'écran doit afficher « — » plutôt qu'un zéro qui se lirait « personne ne
  // l'a vue ». Sans ces trois vidéos, le classement « Meilleurs posts » ne
  // s'essayait jamais avec une ligne dont la portée manque.
  reseau: 'tiktok', activity: 'rgd', post_id: `demo-tt-${i}`, type: 'Vidéo', apercu,
  portee: null, vues, likes, commentaires, partages, enregistrements: null,
  publie_le: new Date(Date.now() - ilya * 86400000).toISOString(), lien: 'https://www.tiktok.com/',
  interactions: likes + commentaires + partages, releve_le: new Date().toISOString(),
})));

// Trois vidéos de démonstration, textes INVENTÉS — le dépôt est public.
const TIKTOK_DEMO = [
  [3, 'La salle de bain refaite en 30 secondes', 14200, 612, 28, 41],
  [11, 'Pourquoi on casse toujours le carrelage avant', 5100, 198, 14, 9],
  [26, 'Une journée avec l’équipe sur un chantier', 2300, 87, 6, 3],
];

export const SEED = {
  organisations: [
    { id: 'o1', name: 'Agence Immo Centre', type: 'Partenaire', partner_job: 'Agence immobilière', zone: 'Tours', activities: ['btp', 'courtage'], phone: '02 61 91 00 01', email: 'contact@example.com', city: 'Tours', owner_id: 'u-mickael', last_contact_at: d(-12), created_at: d(-200) },
    { id: 'o2', name: 'Étude Notariale Martin', type: 'Partenaire', partner_job: 'Notaire', zone: 'Indre-et-Loire', activities: ['btp'], phone: '02 61 91 00 02', email: 'etude@example.com', city: 'Amboise', owner_id: 'u-mickael', last_contact_at: d(-40), created_at: d(-300) },
    { id: 'o3', name: 'Boulangerie Dupuis', type: 'Client', client_status: 'Client actif', activities: ['propulsion'], phone: '02 61 91 00 03', city: 'Tours', owner_id: 'u-stephanie', offer: 'Réseaux sociaux + Meta Ads', monthly_amount: 450, commitment_months: 12, start_date: day(-250), renewal_date: day(30), account_manager_id: 'u-stephanie', created_at: d(-260) },
    { id: 'o4', name: 'SCI Les Tilleuls', type: 'Client', activities: ['rgd'], city: 'Saint-Avertin', owner_id: 'u-mickael', created_at: d(-90) },
    { id: 'o5', name: 'Cabinet Avocats Leroy', type: 'Partenaire', partner_job: 'Avocat', zone: 'Tours', activities: ['btp'], email: 'contact@example.com', city: 'Tours', owner_id: 'u-mickael', last_contact_at: d(-70), created_at: d(-150) },
    { id: 'o6', name: 'Garage Moreau', type: 'Prospect', client_status: 'Prospect', activities: ['propulsion'], city: 'Joué-lès-Tours', owner_id: 'u-stephanie', created_at: d(-10) },
  ],
  contacts: [
    { id: 'c1', first_name: 'Julie', last_name: 'Bernard', phone: '06 39 98 00 01', email: 'julie.bernard@example.com', city: 'Tours', postal_code: '37000', activities: ['rgd'], type: 'Prospect', owner_id: 'u-mickael', channel: 'Meta Ads', campaign: 'RGD-Renov-Sept26', consent: true, created_at: d(-6) },
    { id: 'c2', first_name: 'Karim', last_name: 'Haddad', phone: '06 39 98 00 02', email: 'k.haddad@example.com', city: 'Saint-Cyr-sur-Loire', postal_code: '37540', activities: ['rgd', 'courtage'], type: 'Client', owner_id: 'u-mickael', channel: 'Recommandation client', consent: true, created_at: d(-120) },
    { id: 'c3', first_name: 'Sophie', last_name: 'Garnier', phone: '06 39 98 00 03', email: 'sophie.garnier@example.com', city: 'Amboise', postal_code: '37400', activities: ['btp'], type: 'Prospect', owner_id: 'u-mickael', channel: 'Partenaire / apporteur', referrer_org_id: 'o1', consent: true, created_at: d(-15) },
    { id: 'c4', first_name: 'Thomas', last_name: 'Petit', phone: '06 39 98 00 04', email: 'thomas.petit@example.com', city: 'Tours', postal_code: '37100', activities: ['btp'], type: 'Prospect', owner_id: 'u-mickael', channel: 'Google organique / SEO', consent: true, created_at: d(-3) },
    { id: 'c5', first_name: 'Marc', last_name: 'Dupuis', phone: '06 39 98 00 05', email: 'marc@example.com', organisation_id: 'o3', city: 'Tours', activities: ['propulsion'], type: 'Client', owner_id: 'u-stephanie', channel: 'Réseau professionnel', consent: true, created_at: d(-260) },
    { id: 'c6', first_name: 'Nadia', last_name: 'Moreau', phone: '06 39 98 00 06', email: 'nadia@example.com', organisation_id: 'o6', city: 'Joué-lès-Tours', activities: ['propulsion'], type: 'Prospect', owner_id: 'u-stephanie', channel: 'Instagram organique', consent: true, created_at: d(-10) },
    { id: 'c7', first_name: 'Paul', last_name: 'Lemaire', phone: '06 39 98 00 07', email: 'paul.lemaire@example.com', city: 'Montlouis-sur-Loire', postal_code: '37270', activities: ['courtage'], type: 'Prospect', owner_id: 'u-mickael', channel: 'Site internet direct', consent: true, created_at: d(-20) },
    { id: 'c8', first_name: 'Claire', last_name: 'Fontaine', phone: '06 39 98 00 08', email: 'claire.fontaine@example.com', city: 'Tours', postal_code: '37200', activities: ['rgd'], type: 'Client', owner_id: 'u-mickael', channel: 'Google Ads', campaign: 'RGD-SdB-2026', consent: true, created_at: d(-75) },
    { id: 'c9', first_name: 'Antoine', last_name: 'Roux', phone: '06 39 98 00 09', email: 'antoine.roux@example.com', city: 'Chambray-lès-Tours', postal_code: '37170', activities: ['rgd'], type: 'Prospect', owner_id: 'u-charge', channel: 'Meta Ads', campaign: 'RGD-Renov-Sept26', consent: true, created_at: d(-2) },
    { id: 'c10', first_name: 'Isabelle', last_name: 'Marchand', phone: '06 39 98 00 10', email: 'i.marchand@example.com', city: 'Tours', postal_code: '37000', activities: ['btp'], type: 'Client', owner_id: 'u-mickael', channel: 'Partenaire / apporteur', referrer_org_id: 'o2', consent: true, created_at: d(-60) },
    { id: 'c11', first_name: 'Hugo', last_name: 'Blanc', phone: '06 39 98 00 11', email: 'hugo.blanc@example.com', city: 'La Riche', postal_code: '37520', activities: ['courtage'], type: 'Prospect', owner_id: 'u-mickael', channel: 'Meta Ads', campaign: 'RAC-Regroupement-Sept26', consent: true, created_at: d(-1) },
    // Les quatre suivants ne servent qu'aux fiches RGD ci-dessous : une fiche
    // sans contact s'affiche « (fiche sans contact) » et ne prouve rien.
    { id: 'c12', first_name: 'Léa', last_name: 'Chevalier', phone: '06 39 98 00 12', email: 'lea.chevalier@example.com', city: 'Ballan-Miré', postal_code: '37510', activities: ['rgd'], type: 'Prospect', owner_id: 'u-mickael', channel: 'Site internet direct', consent: true, created_at: d(-4) },
    { id: 'c13', first_name: 'Olivier', last_name: 'Barre', phone: '06 39 98 00 13', email: 'o.barre@example.com', city: 'Tours', postal_code: '37100', activities: ['rgd'], type: 'Prospect', owner_id: 'u-charge', channel: 'Recommandation client', consent: true, created_at: d(-30) },
    { id: 'c14', first_name: 'Sonia', last_name: 'Aubert', phone: '06 39 98 00 14', email: 'sonia.aubert@example.com', city: 'Joué-lès-Tours', postal_code: '37300', activities: ['rgd'], type: 'Prospect', owner_id: 'u-mickael', channel: 'Site internet direct', consent: true, created_at: d(-1) },
    // ⚠ UN CONTACT SANS NOM DE FAMILLE — le cas que l'annuaire doit survivre.
    // La colonne y affiche « nom, prenom » ; quand le nom manque, `famille`
    // retombe sur le prenom et l'inversion ecrirait deux fois le meme mot.
    // ⚠ CE CONTACT EST ARCHIVÉ, et c'est le seul du jeu : sa fiche est dans
    // la corbeille. Sans lui, l'onglet « Corbeille » s'ouvrait vide et la
    // restauration ne s'essayait nulle part — or c'est tout l'intérêt d'une
    // corbeille. Il n'apparaît dans aucune liste tant que la fiche n'est pas
    // remise, exactement comme en production.
    { id: 'c17', first_name: 'Nadia', last_name: 'Lemoine', phone: '06 39 98 00 17', email: 'nadia.lemoine@example.com', city: 'Tours', postal_code: '37100', activities: ['rgd'], type: 'Prospect', owner_id: 'u-mickael', channel: 'Formulaire site', consent: true, created_at: d(-30), archived_at: d(-2) },
    { id: 'c16', first_name: 'Farid', phone: '06 39 98 00 16', email: 'farid@example.com', city: 'Tours', postal_code: '37000', activities: ['rgd'], type: 'Client', owner_id: 'u-mickael', channel: 'Recommandation client', consent: true, created_at: d(-200) },
    { id: 'c15', first_name: 'Damien', last_name: 'Rey', phone: '06 39 98 00 15', email: 'damien.rey@example.com', city: 'Tours', postal_code: '37200', activities: ['rgd'], type: 'Prospect', owner_id: 'u-mickael', channel: 'Site internet direct', consent: true, created_at: d(-2) },
  ],
  deals: [
    { id: 'd1', title: 'Rénovation appartement — Bernard', activity: 'rgd', stage: 'visite', status: 'open', contact_id: 'c1', owner_id: 'u-mickael', amount: 28000, channel: 'Meta Ads', campaign: 'RGD-Renov-Sept26', fields: { type_travaux: 'Rénovation complète', adresse_chantier: '12 rue Nationale, Tours', budget_annonce: 30000, date_visite: day(1) }, stage_history: [{ stage: 'lead', at: d(-6) }, { stage: 'qualifie', at: d(-5) }, { stage: 'visite', at: d(-3) }], created_at: d(-6), stage_changed_at: d(-3) },
    // ⚠ L'AFFAIRE QUI NE PORTE QU'UN RENDEZ-VOUS, semee le 06/10/2026 :
    // c'est tout ce que `rgd_visite_planifiee` fabrique quand on prend une
    // visite depuis la fiche projet — une affaire et un chantier, sans un euro.
    // Sans elle, la demo ne montrait que des visites a `deal_id` nul, donc
    // invisibles du Pipeline, et la suppression d'une fiche qui ne porte QUE
    // son rendez-vous ne s'essayait nulle part : c'est pourtant le cas qui
    // rendait le prospect indeboulonnable en production.
    { id: 'd-rdv', title: 'Visite technique : Camille Petit / RGD Renova', activity: 'rgd', stage: 'visite', status: 'open', contact_id: 'c4', owner_id: 'u-mickael', amount: null, fields: {}, stage_history: [{ stage: 'visite', at: d(-1) }], created_at: d(-1), stage_changed_at: d(-1) },
    { id: 'd2', title: 'Salle de bain — Fontaine', activity: 'rgd', stage: 'devis_envoye', status: 'open', contact_id: 'c8', owner_id: 'u-mickael', amount: 11500, channel: 'Google Ads', campaign: 'RGD-SdB-2026', fields: { type_travaux: 'Salle de bain', num_devis: 'DEV-2026-118' }, stage_history: [{ stage: 'lead', at: d(-20) }, { stage: 'visite', at: d(-14) }, { stage: 'devis_envoye', at: d(-8) }], created_at: d(-20), stage_changed_at: d(-8) },
    { id: 'd3', title: 'Réaménagement maison — Haddad', activity: 'rgd', stage: 'nego', status: 'won', contact_id: 'c2', owner_id: 'u-mickael', amount: 42000, channel: 'Recommandation client', fields: { type_travaux: 'Réaménagement', num_devis: 'DEV-2026-097' }, stage_history: [{ stage: 'lead', at: d(-120) }, { stage: 'visite', at: d(-110) }, { stage: 'devis_envoye', at: d(-95) }, { stage: 'nego', at: d(-80) }], created_at: d(-120), won_at: d(-70), closed_at: d(-70), stage_changed_at: d(-80) },
    { id: 'd4', title: 'Cuisine — Roux', activity: 'rgd', stage: 'lead', status: 'open', contact_id: 'c9', owner_id: 'u-charge', amount: 0, channel: 'Meta Ads', campaign: 'RGD-Renov-Sept26', fields: { type_travaux: 'Cuisine', budget_annonce: 15000 }, stage_history: [{ stage: 'lead', at: d(-2) }], created_at: d(-2), stage_changed_at: d(-2) },
    { id: 'd5', title: 'Isolation combles — SCI Les Tilleuls', activity: 'rgd', stage: 'devis_envoye', status: 'lost', lost_reason: 'Prix', organisation_id: 'o4', owner_id: 'u-mickael', amount: 9800, channel: 'Site internet direct', fields: { type_travaux: 'Plâtrerie / isolation' }, stage_history: [{ stage: 'lead', at: d(-90) }, { stage: 'devis_envoye', at: d(-75) }], created_at: d(-90), lost_at: d(-50), closed_at: d(-50), stage_changed_at: d(-75) },
    { id: 'd6', title: 'Fissures façade — Garnier', activity: 'btp', stage: 'proposition', status: 'open', contact_id: 'c3', owner_id: 'u-mickael', amount: 900, channel: 'Partenaire / apporteur', referrer_org_id: 'o1', fields: { problematique: 'Fissures', type_bien: 'Maison', contexte: 'Achat immobilier', adresse: 'Amboise' }, stage_history: [{ stage: 'lead', at: d(-15) }, { stage: 'rdv', at: d(-10) }, { stage: 'proposition', at: d(-7) }], created_at: d(-15), stage_changed_at: d(-7) },
    { id: 'd7', title: 'Humidité sous-sol — Petit', activity: 'btp', stage: 'qualifie', status: 'open', contact_id: 'c4', owner_id: 'u-mickael', amount: 750, channel: 'Google organique / SEO', fields: { problematique: 'Humidité', type_bien: 'Maison', contexte: 'Particulier', urgence: true }, stage_history: [{ stage: 'lead', at: d(-3) }, { stage: 'qualifie', at: d(-1) }], created_at: d(-3), stage_changed_at: d(-1) },
    // ⚠ LA SEULE MISSION AMO DU JEU D'ESSAI, et elle y est pour une raison :
    // sans elle l'écran AMO est vide, la pipeline du tableau de bord affiche huit
    // colonnes à zéro et la répartition du CA donne 100 % à l'expertise. Rien de
    // ce qui distingue les deux métiers n'était vérifiable hors production.
    // `type_mission` est ce qui range une affaire dans l'un ou l'autre déroulé.
    // ⚠ ELLE A ÉTÉ AVANCÉE À « Démarrage chantier » LE 06/10/2026, avec le nouvel
    // ordre du pipeline AMO. Elle était à `amo_programme` — devenu la PREMIÈRE
    // étape du métier — tout en portant `amo_contrat` dans son historique : la
    // carte se serait affichée avant la signature sur une mission signée, et le
    // bloc de facturation serait apparu sur une colonne qui ne le mérite plus.
    { id: 'd8b', title: 'Rénovation lourde — SCI Les Tilleuls', activity: 'btp', stage: 'amo_consultation', status: 'open', organisation_id: 'o4', owner_id: 'u-mickael', amount: 14000, channel: 'Réseau professionnel', fields: { type_mission: 'amo', niveau: 'amo_etendue', problematique: 'Assistance à maîtrise d’ouvrage', type_bien: 'Immeuble', contexte: 'Rénovation lourde', adresse: '14 rue Barla', code_postal: '06300', ville: 'Nice', travaux_montant: 180000, taux_amo: 7.5 }, stage_history: [{ stage: 'lead', at: d(-70) }, { stage: 'rdv1', at: d(-62) }, { stage: 'amo_programme', at: d(-50) }, { stage: 'amo_cadrage', at: d(-44) }, { stage: 'amo_contrat', at: d(-38) }, { stage: 'amo_consultation', at: d(-20) }], created_at: d(-70), stage_changed_at: d(-20) },
    // ⚠ LES DEUX DOSSIERS QUI ALIMENTENT LA TO DO LIST (06/10/2026). Le tableau
    // en colonnes montre les affaires arrêtées à une étape d'écriture : sans ces
    // deux-là, ni la carte violette (« Rédaction en cours », expertise) ni la
    // jaune (« Rédaction mission AMO ») ne s'essayaient hors production — où il
    // n'y en a aucune non plus. La première est VIEILLE DE PLUS DE DEUX SEMAINES,
    // c'est elle qui éprouve l'ambre de l'ancienneté ; la seconde est fraîche.
    { id: 'd8c', title: 'Infiltrations toiture — Faure', activity: 'btp', stage: 'mission_realisee', status: 'open', contact_id: 'c12', owner_id: 'u-mickael', amount: 990, channel: 'Recommandation client', fields: { type_mission: 'expertise', niveau: 'exp_desordres', problematique: 'Infiltrations', type_bien: 'Maison', contexte: 'Particulier', date_visite: day(-24) }, stage_history: [{ stage: 'lead', at: d(-40) }, { stage: 'rdv1', at: d(-36) }, { stage: 'qualifie', at: d(-33) }, { stage: 'proposition', at: d(-30) }, { stage: 'rdv', at: d(-24) }, { stage: 'mission_realisee', at: d(-22) }], created_at: d(-40), stage_changed_at: d(-22) },
    { id: 'd8d', title: 'Extension — Copropriété Bellevue', activity: 'btp', stage: 'amo_cadrage', status: 'open', organisation_id: 'o1', owner_id: 'u-mickael', amount: 6400, channel: 'Prospection directe', fields: { type_mission: 'amo', problematique: 'Assistance à maîtrise d’ouvrage', type_bien: 'Immeuble', contexte: 'Entreprise' }, stage_history: [{ stage: 'lead', at: d(-18) }, { stage: 'rdv1', at: d(-14) }, { stage: 'amo_programme', at: d(-8) }, { stage: 'amo_cadrage', at: d(-4) }], created_at: d(-18), stage_changed_at: d(-4) },
    { id: 'd8', title: 'Malfaçons carrelage — Marchand', activity: 'btp', stage: 'rapport_remis', status: 'won', contact_id: 'c10', owner_id: 'u-mickael', amount: 1200, channel: 'Partenaire / apporteur', referrer_org_id: 'o2', fields: { problematique: 'Malfaçons', type_bien: 'Appartement', contexte: 'Litige', date_visite: day(-30), date_rapport: day(-20) }, stage_history: [{ stage: 'lead', at: d(-60) }, { stage: 'rdv', at: d(-50) }, { stage: 'proposition', at: d(-45) }, { stage: 'mission_planifiee', at: d(-40) }, { stage: 'rapport_remis', at: d(-20) }], created_at: d(-60), won_at: d(-40), closed_at: d(-40), stage_changed_at: d(-20) },
    { id: 'd9', title: 'Crédit immo — Lemaire', activity: 'courtage', stage: 'pieces', status: 'open', contact_id: 'c7', owner_id: 'u-mickael', amount: 2100, channel: 'Site internet direct', fields: { type_financement: 'Crédit immobilier', montant_projet: 240000, montant_financement: 210000, apport: 30000, objectif: 'Résidence principale', pieces_manquantes: 'Avis d\'imposition 2025, 3 derniers bulletins' }, stage_history: [{ stage: 'lead', at: d(-20) }, { stage: 'rdv', at: d(-12) }, { stage: 'pieces', at: d(-10) }], created_at: d(-20), stage_changed_at: d(-10) },
    { id: 'd10', title: 'Regroupement crédits — Blanc', activity: 'courtage', stage: 'lead', status: 'open', contact_id: 'c11', owner_id: 'u-mickael', amount: 1500, channel: 'Meta Ads', campaign: 'RAC-Regroupement-Sept26', fields: { type_financement: 'Regroupement de crédits' }, stage_history: [{ stage: 'lead', at: d(-1) }], created_at: d(-1), stage_changed_at: d(-1) },
    { id: 'd11', title: 'Rachat crédit — Haddad', activity: 'courtage', stage: 'banque', status: 'open', contact_id: 'c2', owner_id: 'u-mickael', amount: 1800, channel: 'Ancien client', fields: { type_financement: 'Crédit immobilier', montant_financement: 180000, objectif: 'Rachat / renégociation', partenaire_banque: 'Crédit Agricole' }, stage_history: [{ stage: 'lead', at: d(-35) }, { stage: 'rdv', at: d(-28) }, { stage: 'etude', at: d(-15) }, { stage: 'banque', at: d(-6) }], created_at: d(-35), stage_changed_at: d(-6) },
    { id: 'd12', title: 'Réseaux sociaux — Garage Moreau', activity: 'propulsion', stage: 'proposition', status: 'open', contact_id: 'c6', organisation_id: 'o6', owner_id: 'u-stephanie', amount: 4200, channel: 'Instagram organique', fields: { activite_client: 'Garage automobile', prestations: 'Réseaux sociaux', montant_mensuel: 350, duree_mois: 12, reseaux: 'Instagram, Facebook' }, stage_history: [{ stage: 'lead', at: d(-10) }, { stage: 'audit', at: d(-6) }, { stage: 'proposition', at: d(-4) }], created_at: d(-10), stage_changed_at: d(-4) },
    { id: 'd13', title: 'Pack complet — Boulangerie Dupuis', activity: 'propulsion', stage: 'onboarding', status: 'won', contact_id: 'c5', organisation_id: 'o3', owner_id: 'u-stephanie', amount: 5400, channel: 'Réseau professionnel', fields: { activite_client: 'Boulangerie', prestations: 'Pack complet', montant_mensuel: 450, duree_mois: 12, date_demarrage: day(-250) }, stage_history: [{ stage: 'lead', at: d(-270) }, { stage: 'proposition', at: d(-262) }, { stage: 'onboarding', at: d(-255) }], created_at: d(-270), won_at: d(-255), closed_at: d(-255), stage_changed_at: d(-255) },
  ],
  activities: [
    // ⚠ CELLES-CI PORTENT UN MODULE, PAS UNE STRUCTURE (`activity: 'locatif'`,
    // 05/10/2026). Sans elles, la colonne « Gestion locative » du tableau et sa
    // pastille dans la liste restaient vides : on ne voyait ni la couleur, ni le
    // compte, ni le « + » qui cree dedans. Elles n'ont ni affaire ni contact —
    // une tache de gestion locative se rattache a un bail, pas a un prospect.
    // ⚠ PARTAGÉE, ET AVEC SES SOUS-TÂCHES ET UNE REMARQUE RESTÉE EN NOTE (06/10/2026) :
    // c'est la forme exacte que la conversion de la gestion locative a laissée en
    // production. Sans elle, ni la marque « avec Stéphanie » ni la note en lecture
    // ne s'essayaient.
    { id: 'a0a', activity: 'locatif', type: 'relance', title: 'Relancer le loyer de septembre — M. Said', due_date: day(-1), done: false, assignee_id: 'u-mickael', shared_with: 'u-stephanie', checklist: [{ t: 'Appeler le locataire', f: true }, { t: 'Envoyer la lettre de relance', f: false }, { t: 'Prévenir la CAF', f: false }], notes: 'En attente de paiement', created_at: d(-4) },
    { id: 'a0b', activity: 'locatif', type: 'pieces', title: 'Demander l attestation d assurance habitation', due_date: day(4), done: false, assignee_id: 'u-mickael', created_at: d(-1) },
    { id: 'a1', deal_id: 'd1', contact_id: 'c1', type: 'visite', title: 'Visite chantier rue Nationale', due_date: day(1), due_time: '10:00', done: false, assignee_id: 'u-mickael', created_at: d(-3) },
    { id: 'a2', deal_id: 'd2', contact_id: 'c8', type: 'relance', title: 'Relancer devis salle de bain', due_date: day(-2), done: false, assignee_id: 'u-mickael', created_at: d(-6) },
    { id: 'a3', deal_id: 'd4', contact_id: 'c9', type: 'appel', title: 'Appeler le prospect (lead Meta)', due_date: day(0), due_time: '09:30', done: false, assignee_id: 'u-charge', created_at: d(-2) },
    { id: 'a4', deal_id: 'd6', contact_id: 'c3', type: 'relance', title: 'Relancer proposition expertise fissures', due_date: day(0), done: false, assignee_id: 'u-mickael', created_at: d(-3) },
    { id: 'a5', deal_id: 'd9', contact_id: 'c7', type: 'pieces', title: "Récupérer avis d'imposition et bulletins", due_date: day(-1), done: false, assignee_id: 'u-mickael', created_at: d(-5) },
    { id: 'a6', deal_id: 'd10', contact_id: 'c11', type: 'appel', title: 'Appeler le prospect (lead Meta RAC)', due_date: day(0), due_time: '11:00', done: false, assignee_id: 'u-mickael', created_at: d(-1) },
    { id: 'a7', deal_id: 'd12', contact_id: 'c6', type: 'relance', title: 'Relancer proposition Garage Moreau', due_date: day(0), done: false, assignee_id: 'u-stephanie', created_at: d(-2) },
    { id: 'a8', organisation_id: 'o3', contact_id: 'c5', type: 'partenaire', title: 'Préparer renouvellement Boulangerie Dupuis', due_date: day(3), done: false, assignee_id: 'u-stephanie', created_at: d(-1) },
    // Une note d'AVANT les sous-tâches, hors gestion locative : la migration ne
    // l'a pas touchée, l'écran la montre et propose « Convertir ».
    { id: 'a9', organisation_id: 'o5', type: 'partenaire', title: 'Relancer Cabinet Leroy (pas de contact depuis 70 j)', due_date: day(2), done: false, assignee_id: 'u-mickael', notes: '- Rappeler l associé\n- Proposer un déjeuner\n\nDernier dossier transmis en juillet', created_at: d(-1) },
    // Confiée au chargé d'affaires et PARTAGÉE avec la direction : elle doit
    // apparaître dans la to-do de Mickael, marquée « de Chargé d'affaires ».
    { id: 'a12', deal_id: 'd4', contact_id: 'c9', type: 'pieces', title: 'Réunir les photos avant visite', due_date: day(2), done: false, assignee_id: 'u-charge', created_by: 'u-charge', shared_with: 'u-mickael', checklist: [{ t: 'Photos salle de bain', f: false }, { t: 'Plan du logement', f: false }], created_at: d(-1) },
    { id: 'a10', deal_id: 'd8', contact_id: 'c10', type: 'avis', title: 'Demander un avis Google', due_date: day(-15), done: true, done_at: d(-15), assignee_id: 'u-mickael', created_at: d(-20) },
    { id: 'a11', deal_id: 'd11', contact_id: 'c2', type: 'appel', title: 'Point avec le Crédit Agricole', due_date: day(1), due_time: '14:00', done: false, assignee_id: 'u-mickael', created_at: d(-2) },
  ],
  events: [
    { id: 'e1', deal_id: 'd1', contact_id: 'c1', kind: 'note', body: 'Appartement T3 ancien, souhaite tout refaire avant emménagement en janvier. Budget 30 k€ annoncé.', author_id: 'u-mickael', created_at: d(-5) },
    { id: 'e2', deal_id: 'd2', contact_id: 'c8', kind: 'note', body: 'Devis DEV-2026-118 envoyé par email. Compare avec un autre artisan.', author_id: 'u-mickael', created_at: d(-8) },
    { id: 'e3', deal_id: 'd9', contact_id: 'c7', kind: 'note', body: 'RDV réalisé, projet cohérent. Manque avis d\'imposition et bulletins.', author_id: 'u-mickael', created_at: d(-12) },
    { id: 'e4', deal_id: 'd12', contact_id: 'c6', kind: 'note', body: 'Audit réalisé : page Instagram inactive depuis 8 mois. Proposition 350 €/mois sur 12 mois.', author_id: 'u-stephanie', created_at: d(-4) },
  ],
  settings: [
    { key: 'intake_token', value: 'demo-token-a-changer' },
    // Le lien de demande d'avis Google (13/10/2026). ADRESSE INVENTEE : le depot
    // est public, et celle-ci ne mene nulle part. Sans elle, le bouton
    // « Demander un avis » de la fiche client n'apparait jamais en demo —
    // il ne s'affiche que si un lien est regle — et ni la fenetre, ni la trace
    // dans l'historique, ni le garde « deja demande » ne s'essayaient ailleurs
    // qu'en production.
    { key: 'rgd_avis_google_lien', value: 'https://g.page/r/DEMO-aucune-fiche/review' },
    // ⚠ SANS OBJECTIFS, LE BLOC « OBJECTIFS » DES ECRANS BTP N'EST QU'UN MESSAGE
    // VIDE — ni barres, ni pourcentages, ni taux de passage. Il n'etait donc
    // essayable que sur la production, et une retouche s'y verifiait a l'aveugle.
    // Les volumes se saisissent AU MOIS, le CA reste ANNUEL : deux conventions,
    // une seule source par chiffre (voir `chiffres.js`).
    { key: 'objectifs_volume', value: { btp: { leads: 10, qualifie: 6, rdv: 4 } } },
    { key: 'objectifs_ca', value: { periode: 'annuel', btp: 180000 } },
    // ⚠ SANS CES TROIS CLÉS, L'AGENDA DU TABLEAU DE BORD BTP AFFICHE SON ÉCRAN
    // DE RACCORDEMENT, et le bouton « + Rendez-vous » n'existe pas : le
    // formulaire de création n'était donc essayable que sur la production
    // (30/09/2026). Les identifiants sont INVENTÉS — le dépôt est public, et
    // un vrai identifiant de calendrier est une adresse à part entière.
    // ⚠ CONSÉQUENCE À CONNAÎTRE : le cadre Google affichera « calendrier
    // introuvable », puisque ces agendas n'existent pas. C'est le prix à payer
    // pour pouvoir ouvrir le formulaire ; l'alternative était de ne jamais le
    // voir hors production.
    { key: 'btp_calendar_expertise', value: 'demo-expertise@group.calendar.google.com' },
    { key: 'btp_calendar_amo', value: 'demo-amo@group.calendar.google.com' },
    { key: 'btp_calendar_id', value: 'demo-expertise@group.calendar.google.com,demo-amo@group.calendar.google.com' },
    // ⚠ LES DEUX CALENDRIERS RGD, ET L'ORDRE N'EST PAS ANODIN : ce reglage
    // accumule TOUS les agendas de la structure, et `agendasDeStructure` en
    // deduit l'agenda d'ENTREE par soustraction — celui que personne ne porte.
    // Sans ce reglage, la demonstration n'avait aucun agenda commun, donc
    // `estMonRdv` ne rendait rien a personne et la journee de la vue d'ensemble
    // s'affichait vide pour tout le monde. Le cloisonnement ne se verrait pas,
    // ou pire : il se verrait comme une panne.
    { key: 'rgd_calendar_id', value: 'demo-rgd@group.calendar.google.com,demo-franck@group.calendar.google.com' },
  ],

  // ⚠ L'AGENDA QUI APPARTIENT A QUELQU'UN (28/10/2026). `agenda_events` ne
  // porte aucun proprietaire : c'est CETTE table qui dit de qui est un
  // calendrier, et donc de qui est un rendez-vous. Sans elle, la demonstration
  // ne pourrait pas montrer que la journee de Franck n'est pas celle de
  // Mickael — ce qui est precisement ce qui vient d'etre demande.
  agendas_personnels: [
    { id: 'ag-franck', profile_id: 'u-franck', structure: 'rgd',
      calendar_id: 'demo-franck@group.calendar.google.com', created_at: d(-1) },
  ],
  // Messagerie : les canaux existent d'office, un par structure plus le canal Groupe.
  // En production ils sont créés par supabase/lot12-messagerie.sql.
  conversations: [
    { id: 'cv-groupe', kind: 'canal', slug: 'groupe', activity: null, title: 'Groupe', created_at: d(-400) },
    { id: 'cv-rgd', kind: 'canal', slug: 'rgd', activity: 'rgd', title: 'RGD Renova', created_at: d(-400) },
    { id: 'cv-btp', kind: 'canal', slug: 'btp', activity: 'btp', title: 'BTP Expertise', created_at: d(-400) },
    { id: 'cv-courtage', kind: 'canal', slug: 'courtage', activity: 'courtage', title: 'La Référence Courtage', created_at: d(-400) },
    { id: 'cv-propulsion', kind: 'canal', slug: 'propulsion', activity: 'propulsion', title: 'Propulsion', created_at: d(-400) },
    { id: 'cv-p1', kind: 'prive', slug: null, activity: null, title: null, created_by: 'u-mickael', created_at: d(-9) },
  ],
  conversation_members: [
    { id: 'cm1', conversation_id: 'cv-p1', user_id: 'u-mickael', created_at: d(-9) },
    { id: 'cm2', conversation_id: 'cv-p1', user_id: 'u-elodie', created_at: d(-9) },
  ],
  messages: [
    { id: 'm1', conversation_id: 'cv-groupe', author_id: 'u-mickael', body: 'Point d’équipe lundi 9 h, en visio. Ordre du jour : chiffres du mois et répartition des rendez-vous.', created_at: d(-5, 8) },
    { id: 'm2', conversation_id: 'cv-groupe', author_id: 'u-stephanie', body: 'Noté. Je prépare les chiffres Propulsion.', created_at: d(-5, 9) },
    { id: 'm3', conversation_id: 'cv-rgd', author_id: 'u-charge', body: 'Visite faite chez Mme Bernard. Appartement en bon état général, la salle de bain est à reprendre entièrement. Je monte le devis cette semaine.', created_at: d(-3, 17) },
    { id: 'm4', conversation_id: 'cv-rgd', author_id: 'u-mickael', body: 'Parfait. Pense à chiffrer le remplacement de la VMC, elle datait de l’origine.', created_at: d(-3, 18) },
    // Dans le canal « Chantier Bernard » du canal RGD : un échange rangé à part.
    { id: 'm4b', conversation_id: 'cv-rgd', sujet_id: 'sj-bernard', author_id: 'u-charge', body: 'Devis Bernard envoyé, VMC comprise.', created_at: d(-1, 10) },
    { id: 'm5', conversation_id: 'cv-btp', author_id: 'u-mickael', body: 'Rapport Marchand envoyé ce matin. Dossier clos, on peut facturer.', created_at: d(-2, 11) },
    { id: 'm6', conversation_id: 'cv-p1', author_id: 'u-mickael', body: 'Tu peux relancer le notaire pour le dossier Haddad ?', created_at: d(-1, 15) },
    { id: 'm7', conversation_id: 'cv-p1', author_id: 'u-elodie', body: 'C’est fait, il rappelle demain matin.', created_at: d(-1, 16) },
  ],
  message_reads: [],
  // Les canaux d'une discussion (04/11/2026) : ici, un chantier dans le canal RGD.
  conversation_sujets: [
    { id: 'sj-bernard', conversation_id: 'cv-rgd', titre: 'Chantier Bernard', created_by: 'u-charge', created_at: d(-2, 9) },
  ],
  broker_profiles: SEED_BROKERS,
  // Mentoring (30/11/2026) : des candidatures et une organisation INVENTÉES, de
  // quoi voir l'écran tourner. Elles couvrent exprès les cas qui se taisent
  // autrement — une production non saisie (Inès), un niveau 1 venu du réseau et
  // donc sans le « + 1 % » (Nathalie), et un membre né d'une candidature.
  courtage_candidatures: [
    { id: 'cnd-1', prenom: 'Camille', nom: 'MARTIN', ville: 'Nice', dep: '06',
      telephone: '06 12 44 90 31', email: 'camille.martin@example.fr',
      profil: 'reconversion', source: 'site', source_detail: 'Page « Nous rejoindre »',
      reseau_actuel: 'Conseillère clientèle, banque de réseau', exp_years: 6,
      etape: 'recue', recue_le: d(-1, 18), etape_changee_le: d(-1, 18), archive: false,
      message: 'Bonjour, je suis conseillère clientèle depuis six ans et je veux passer au courtage.\n\nJe n’ai pas encore l’ORIAS. Ce qui m’arrête, c’est de me lancer seule : votre page parle d’un mentor dès le premier dossier, c’est exactement ce que je cherche.\n\nSeriez-vous disponible pour un premier échange ?' },
    { id: 'cnd-2', prenom: 'Yannick', nom: 'DELCOURT', ville: 'Antibes', dep: '06',
      telephone: '06 77 10 55 02', email: 'y.delcourt@example.fr',
      profil: 'confirme', source: 'direct', source_detail: 'Appel après un dossier commun',
      reseau_actuel: 'Meilleurtaux Antibes', exp_years: 9, orias: '14002318',
      production_actuelle: 90000, rdv_at: d(2, 10),
      etape: 'echange', recue_le: d(-6, 11), etape_changee_le: d(-3, 9), archive: false,
      notes: 'Veut garder ses apporteurs. À rassurer sur l’absence de clause de non-concurrence.' },
    { id: 'cnd-3', prenom: 'Laetitia', nom: 'COSTE', ville: 'Cagnes-sur-Mer', dep: '06',
      telephone: '06 31 88 24 70', profil: 'confirme', source: 'vivier',
      source_detail: 'Profil repéré dans le vivier — indépendante',
      reseau_actuel: 'Indépendante', exp_years: 4, production_actuelle: 42000,
      etape: 'situation', recue_le: d(-21, 9), etape_changee_le: d(-5, 14), archive: false },
    { id: 'cnd-4', prenom: 'Sophie', nom: 'BERTRAND', ville: 'Nice', dep: '06',
      telephone: '06 45 22 11 08', email: 's.bertrand@example.fr',
      profil: 'confirme', source: 'recommandation', source_detail: 'Présentée par un agent immobilier de Nice Est',
      reseau_actuel: 'Indépendante', exp_years: 7, production_actuelle: 65000,
      etape: 'demarrage', recue_le: d(-120, 10), etape_changee_le: d(-95, 10), archive: false },
    { id: 'cnd-5', prenom: 'Bruno', nom: 'FAVRE', ville: 'Toulon', dep: '83',
      source: 'site', source_detail: 'Prise de rendez-vous — Rejoindre l’équipe',
      etape: 'ecartee', recue_le: d(-40, 16), etape_changee_le: d(-32, 11), archive: false,
      notes: 'Cherchait un poste salarié. Hors sujet, orienté vers le partenariat.' },
  ],
  courtage_membres: [
    { id: 'mb-sophie', prenom: 'Sophie', nom: 'BERTRAND', ville: 'Nice', dep: '06',
      email: 's.bertrand@example.fr', telephone: '06 45 22 11 08',
      parrain_id: null, parrainage_direct: true, production_annuelle: 72000,
      entre_le: day(-95), actif: true, candidature_id: 'cnd-4' },
    { id: 'mb-karim', prenom: 'Karim', nom: 'ABADIE', ville: 'Grasse', dep: '06',
      email: 'k.abadie@example.fr', parrain_id: null, parrainage_direct: true,
      production_annuelle: 48000, entre_le: day(-240), actif: true },
    { id: 'mb-nathalie', prenom: 'Nathalie', nom: 'VOISIN', ville: 'Cannes', dep: '06',
      parrain_id: null, parrainage_direct: false, production_annuelle: 60000,
      entre_le: day(-160), actif: true,
      notes: 'Adressée par Pretto Galaxie : accompagnée au niveau 1, sans le 1 % de parrainage.' },
    { id: 'mb-thomas', prenom: 'Thomas', nom: 'LEGRAND', ville: 'Menton', dep: '06',
      parrain_id: 'mb-sophie', parrainage_direct: false, production_annuelle: 36000,
      entre_le: day(-60), actif: true },
    { id: 'mb-ines', prenom: 'Inès', nom: 'MOREAU', ville: 'Monaco', dep: '06',
      parrain_id: 'mb-karim', parrainage_direct: false, production_annuelle: null,
      entre_le: day(-30), actif: true, notes: 'Vient d’arriver : production de l’année pas encore connue.' },
    { id: 'mb-jl', prenom: 'Jean-Luc', nom: 'PERROT', ville: 'Draguignan', dep: '83',
      parrain_id: 'mb-thomas', parrainage_direct: false, production_annuelle: 24000,
      entre_le: day(-15), actif: true },
  ],
  btp_vivier: SEED_VIVIER_BTP,
  btp_vivier_evenements: SEED_VIVIER_BTP_EVENEMENTS,
  // Atlas BTP : six fiches et deux signaux INVENTÉS. Le vrai contenu est
  // sous licence et n'entre dans aucun dépôt — voir seed-atlas-btp.js.
  btp_atlas_fiches: SEED_ATLAS_BTP.btp_atlas_fiches,
  btp_signaux_alerte: SEED_ATLAS_BTP.btp_signaux_alerte,
  btp_visites_guidees: SEED_ATLAS_BTP.btp_visites_guidees,
  // Le REFERENTIEL de la check-list de visite (invente, voir le fichier).
  btp_checklist_zones: SEED_CHECKLIST_BTP.btp_checklist_zones,
  btp_checklist_points: SEED_CHECKLIST_BTP.btp_checklist_points,
  // ⚠ UN RELEVE DEJA COMMENCE, ET C'EST DELIBERE : un ecran d'avancement
  // essaye sur une liste vide ne montre ni jauge, ni compteur d'anomalies, ni
  // zone partiellement faite. Il porte donc trois reponses sur dix points,
  // dont une anomalie avec sa note — l'etat le plus courant en pleine visite.
  btp_releves: [
    { id: 'rel1', deal_id: 'd6', date_visite: day(-2), auteur_id: 'u-mickael',
      notes: 'Acces par le portail lateral. Proprietaire present.' },
    // ⚠ UNE SECONDE VISITE SANS AUCUNE REPONSE, ET SANS RAPPORT : c'est le
    // SEUL moyen d'eprouver l'ecran qui annonce ce qu'un rapport reprendra
    // avant de le creer. Avec un seul releve deja rapporte, ce chemin-la ne
    // s'ouvrait jamais — ni en demonstration, ni au controle.
    { id: 'rel2', deal_id: 'd7', date_visite: day(0), auteur_id: 'u-charge',
      notes: null },
  ],
  // ⚠ QUATRE ANOMALIES ET NON UNE SEULE, DEPUIS LE 30/09/2026 : l'ecran du
  // RAPPORT tire son tableau de desordres de ces lignes, et une seule anomalie
  // sans photo ne montrait ni la numerotation, ni le reportage photo, ni le
  // choix de fiche quand un point en propose plusieurs. Les quatre cas qui
  // comptent sont donc representes, et chacun pour une raison :
  //   rep1 — point aux DEUX fiches candidates (2 et 5) : il faut choisir ;
  //   rep4 — une seule fiche candidate, avec PHOTOS : numerotation et reportage ;
  //   rep5 — fiche ABSENTE du jeu (44) : ni couleur, ni priorite deduite ;
  //   rep3 — non verifiable : c'est lui qui alimente les LIMITES du rapport.
  btp_releve_reponses: [
    { id: 'rep1', releve_id: 'rel1', point_id: 1, etat: 'anomalie',
      note: 'Fissure en biais a l’angle de la porte, environ 0,5 mm, bords nets.', photos: [] },
    { id: 'rep2', releve_id: 'rel1', point_id: 2, etat: 'ok', note: null, photos: [] },
    { id: 'rep3', releve_id: 'rel1', point_id: 4, etat: 'nv',
      note: 'Toiture non accessible le jour de la visite.', photos: [] },
    { id: 'rep4', releve_id: 'rel1', point_id: 6, etat: 'anomalie',
      note: 'Fissure verticale au-dessus de la fenetre du sejour, traversant l’enduit.',
      photos: [PHOTO_VISITE('fissure%20sejour', 'd8d0c9'), PHOTO_VISITE('detail%20au%20metre', 'cfd6dd')] },
    { id: 'rep5', releve_id: 'rel1', point_id: 5, etat: 'anomalie',
      note: 'Descente d’eau pluviale debouchant au pied du mur, sans regard.',
      photos: [PHOTO_VISITE('descente%20EP', 'c9cfd8')] },
    { id: 'rep6', releve_id: 'rel1', point_id: 7, etat: 'anomalie',
      note: 'Bande humide sur 40 cm en pied de mur nord, salpetre par endroits.', photos: [] },
    // ⚠ CELUI-CI CITE LA FICHE 14, LA SEULE ROUGE DU JEU : sans lui, ni la
    // priorite « haute » ni le groupe rouge des preconisations ne se voyaient
    // — et c'est justement l'ordre de lecture du document (les rouges d'abord)
    // qu'on veut pouvoir regarder.
    { id: 'rep7', releve_id: 'rel1', point_id: 8, etat: 'anomalie',
      note: 'Bombement du plafond sur environ 1 m², un fragment tombe au sol.',
      photos: [PHOTO_VISITE('plafond%20sejour', 'e0dcd4')] },
  ],

  // ⚠ UN RAPPORT A MOITIE REDIGE, ET C'EST TOUT L'INTERET : la frise des six
  // sections, les avertissements « preconisation a ecrire » et le bouton
  // « marquer comme finalise » ne se voient que sur un document incomplet.
  // L'objet et les limites sont ecrits, les hypotheses et les conclusions non.
  btp_rapports: [
    { id: 'rap1', releve_id: 'rel1', statut: 'brouillon',
      bien: null, maitre_ouvrage: null, intervenant: null,
      meteo: 'Temps sec, 16 °C, apres deux jours sans pluie.',
      objet: 'Visite sur site a la demande du maitre d’ouvrage, en vue de constater '
           + 'les desordres apparents et d’en proposer une interpretation. Les constats '
           + 'sont faits a vue, sans sondage ni essai.',
      limites: 'N’ont pas pu etre verifies le jour de la visite :\n'
             + '— EXTÉRIEURS (démonstration) : Couverture : elements deplaces '
             + '(Toiture non accessible le jour de la visite).',
      hypotheses: null, conclusions: null,
      lieu_signature: 'Nice', date_signature: day(0) },
  ],

  // ⚠ DEUX LIGNES SEULEMENT POUR SIX DESORDRES, ET C'EST LE MODELE LUI-MEME :
  // une ligne n'existe que quand l'expert a ecrit dedans. Les quatre autres
  // desordres s'affichent quand meme — ils viennent du releve.
  btp_rapport_lignes: [
    // Une fiche choisie parmi deux, une cause probable et une preconisation.
    { id: 'rli1', rapport_id: 'rap1', reponse_id: 'rep1', retenu: true,
      fiche_numero: 5, desordre: null, priorite: null,
      cause: 'Tassement differentiel probable sous l’angle du mur, '
           + 'a confirmer par les temoins.',
      preconisation: 'Poser deux temoins platre et revoir dans six semaines. '
                   + 'Si l’ouverture progresse, sondage de fondation a prevoir.', rang: 1 },
    // Un desordre ECARTE du rapport : il reste dans la check-list.
    { id: 'rli2', rapport_id: 'rap1', reponse_id: 'rep6', retenu: false,
      fiche_numero: null, desordre: null, priorite: null, preconisation: null, rang: 2 },
  ],
  // ⚠ UNE MISSION AMO A MI-PARCOURS, ET C'EST DELIBERE : un ecran d'avancement
  // essaye sur une liste vide ne montre ni jauge, ni phase complete, ni point de
  // vigilance. Le jeu porte donc la phase 1 entierement traitee, la phase 2
  // entamee, un point ECARTE (« sans objet ») et une ALERTE sur un point de
  // frontiere — les quatre etats qu'on veut pouvoir regarder.
  //
  // ⚠ LES POINTS SONT DESIGNES PAR LEUR NUMERO, qui vit dans
  // `btp-amo-checklist.js` : 7 = la lettre de mission, 13 = « aucune
  // preconisation ne vaut prescription », tous deux des points de frontiere.
  btp_amo_suivi: [
    { id: 'am1', deal_id: 'd8b', point_id: 1, etat: 'fait', fait_le: day(-48), auteur_id: 'u-mickael',
      note: 'Besoin relu avec le gerant de la SCI, valide par mail le lendemain.' },
    { id: 'am2', deal_id: 'd8b', point_id: 2, etat: 'fait', fait_le: day(-48), auteur_id: 'u-mickael', note: null },
    { id: 'am3', deal_id: 'd8b', point_id: 3, etat: 'fait', fait_le: day(-46), auteur_id: 'u-mickael',
      note: 'Enveloppe de 180 000 €, hors honoraires, provision aleas 8 %.' },
    { id: 'am4', deal_id: 'd8b', point_id: 4, etat: 'fait', fait_le: day(-46), auteur_id: 'u-mickael', note: null },
    { id: 'am5', deal_id: 'd8b', point_id: 5, etat: 'fait', fait_le: day(-44), auteur_id: 'u-mickael',
      note: 'Pas de maitre d’œuvre. Perimetre rappele par ecrit au client.' },
    { id: 'am6', deal_id: 'd8b', point_id: 6, etat: 'fait', fait_le: day(-42), auteur_id: 'u-mickael', note: null },
    { id: 'am7', deal_id: 'd8b', point_id: 7, etat: 'fait', fait_le: day(-38), auteur_id: 'u-mickael',
      note: 'Lettre de mission signee, exclusions en annexe 2.' },

    { id: 'am8', deal_id: 'd8b', point_id: 8, etat: 'fait', fait_le: day(-30), auteur_id: 'u-mickael', note: null },
    { id: 'am9', deal_id: 'd8b', point_id: 9, etat: 'fait', fait_le: day(-28), auteur_id: 'u-mickael',
      note: 'Sept lots. Les menuiseries exterieures restent hors perimetre.' },
    { id: 'am10', deal_id: 'd8b', point_id: 10, etat: 'fait', fait_le: day(-26), auteur_id: 'u-mickael', note: null },
    // Ne s'applique pas : l'immeuble est posterieur a 1997.
    { id: 'am11', deal_id: 'd8b', point_id: 12, etat: 'sans_objet', fait_le: day(-24), auteur_id: 'u-mickael',
      note: 'Immeuble de 2004 : ni amiante ni plomb. DPE deja fourni.' },
    // Un point de frontiere signale par ecrit, pas simplement coche.
    { id: 'am12', deal_id: 'd8b', point_id: 13, etat: 'alerte', fait_le: day(-22), auteur_id: 'u-mickael',
      note: 'Le client demandait un descriptif d’execution lot par lot. Refuse par mail du 08 : cela releve de la maitrise d’œuvre.' },
  ],

  // Le rapport de suivi de la mission AMO de la SCI (`d8b`). ⚠ IL NE RECOPIE
  // RIEN DU SUIVI : l'avancement, la vigilance du point 13 et ce qui reste se
  // lisent de `btp_amo_suivi` ci-dessus. Trois textes, c'est tout ce que le
  // rapport ajoute.
  btp_amo_rapports: [
    { id: 'ar1', deal_id: 'd8b', bien: null, maitre_ouvrage: null, intervenant: null,
      objet: "Le cabinet est intervenu au titre d'une mission d'assistance a maitrise d'ouvrage, a la demande du maitre d'ouvrage designe ci-dessus.\n\nLe present rapport rend compte de l'avancement de cette mission a la date de son etablissement : ce qui a ete fait phase par phase, les points signales par ecrit, et ce qui reste a conduire.",
      perimetre: "L'AMO assiste et conseille le maitre d'ouvrage ; elle n'est jamais presentee comme une mission de maitrise d'oeuvre. Le cabinet n'intervient pas dans la conception, ne prescrit pas l'execution et ne dirige pas les entreprises.\n\nLes menuiseries exterieures restent hors perimetre (lot 7, decision du maitre d'ouvrage du 12).",
      conclusions: "La preparation est terminee et le budget par lot est arrete. La consultation des entreprises peut partir des que le maitre d'ouvrage aura tranche sur le lot menuiseries.\n\nUn point reste a surveiller : la demande de descriptif d'execution lot par lot, qui ne releve pas de notre mission.",
      lieu_signature: 'Nice', date_signature: day(-20), statut: 'brouillon' },
  ],

  // Deux visites de chantier sur la meme mission AMO, pour que l'ecran se voie
  // avec sa liste et pas seulement avec une ligne. ⚠ CONTENU INVENTE, comme
  // tout ce fichier : aucune observation reelle de client n'entre dans un
  // depot public.
  btp_amo_visites: [
    { id: 'av1', deal_id: 'd8b', date_visite: day(-34),
      objet: 'Point de chantier n\u00b0 3 \u2014 reprise des appuis de fenetre signalee au point precedent, et avancement du lot facade.',
      participants: 'M. Alvarez (maitre d\u2019ouvrage), Sud Facades (M. Riva, conducteur de travaux), BTP Expertise',
      conclusions: 'L\u2019avancement du lot facade est conforme au calendrier. Deux reprises sont demandees avant la prochaine situation.',
      suite: 'L\u2019entreprise transmet son plan de calepinage sous huitaine. Le maitre d\u2019ouvrage tranche sur la teinte de l\u2019enduit.',
      prochaine_visite: day(-6), lieu_signature: 'Nice', date_signature: day(-33),
      statut: 'finalise' },
    { id: 'av2', deal_id: 'd8b', date_visite: day(-6),
      objet: 'Point de chantier n\u00b0 4 \u2014 verification des reprises demandees le mois dernier.',
      participants: 'Sud Facades (M. Riva), BTP Expertise',
      conclusions: null, suite: null, prochaine_visite: null,
      lieu_signature: null, date_signature: null, statut: 'brouillon' },
  ],

  btp_amo_observations: [
    { id: 'ao1', visite_id: 'av1', rang: 1, lot: 'Facade sud',
      libelle: 'Appuis de fenetre sans rejingot au premier etage',
      constat: 'Trois appuis sur quatre sont coules sans rejingot ni larmier. L\u2019eau de pluie revient sur la menuiserie au lieu d\u2019etre rejetee.',
      preconisation: 'Reprise des appuis avant la pose des menuiseries. Un rejingot et un larmier sont attendus par le DTU 20.1.',
      vigilance: true,
      photos: [PHOTO_VISITE('appui%20sans%20rejingot', 'd3d8dd'), PHOTO_VISITE('detail%20larmier', 'cdd4da')] },
    { id: 'ao2', visite_id: 'av1', rang: 2, lot: 'Facade sud',
      libelle: 'Enduit : nuancier non arrete',
      constat: 'L\u2019entreprise attend la teinte depuis la reunion du 12. Le planning la demande avant la fin du mois.',
      preconisation: 'Le maitre d\u2019ouvrage arrete la teinte sur le nuancier remis, et l\u2019entreprise la confirme par ecrit.',
      vigilance: false, photos: [] },
    { id: 'ao3', visite_id: 'av1', rang: 3, lot: 'Echafaudage',
      libelle: 'Garde-corps demonte au niveau 2',
      constat: 'Une travee du garde-corps est retiree cote rue, sans balisage au pied.',
      preconisation: 'Remise en place immediate. Le point est a signaler par ecrit a l\u2019entreprise et porte au registre.',
      vigilance: true, photos: [PHOTO_VISITE('garde-corps%20niveau%202', 'd8d4cd')] },
    { id: 'ao4', visite_id: 'av2', rang: 1, lot: 'Facade sud',
      libelle: 'Appuis de fenetre : reprise executee',
      constat: 'Les quatre appuis sont repris avec rejingot et larmier. La pente est conforme.',
      preconisation: null, vigilance: false, photos: [] },
    { id: 'ao5', visite_id: 'av2', rang: 2, lot: 'Enduit',
      libelle: 'Teinte posee sans confirmation ecrite',
      constat: null, preconisation: null, vigilance: false, photos: [] },
  ],

  // La reception de la meme mission AMO, avec des reserves a trois etats :
  // une levee, une en retard, une encore dans les delais, plus un point a
  // surveiller. ⚠ CONTENU INVENTE, comme tout ce fichier.
  btp_amo_receptions: [
    { id: 'ar-rec1', deal_id: 'd8b', date_reception: day(-12), lot: null,
      participants: 'M. Alvarez (maitre d\u2019ouvrage), Sud Facades (M. Riva), BTP Expertise',
      avis: 'avec_reserves',
      objet: 'Visite de reception ouvrage par ouvrage, en presence de l\u2019entreprise. Les reprises demandees le 05/11 ont ete verifiees sur place.',
      conclusions: 'L\u2019ouvrage est en etat d\u2019etre recu. Le cabinet conseille de prononcer la reception en inscrivant les trois reserves ci-dessus au proces-verbal.\nLe solde ne devrait etre regle qu\u2019apres leur levee.',
      delai_levee: day(-2), depart_gpa: day(-12),
      lieu_signature: 'Nice', date_signature: day(-11), statut: 'brouillon' },
  ],

  btp_amo_reserves: [
    { id: 'ar-r1', reception_id: 'ar-rec1', rang: 1, nature: 'reserve',
      lot: 'Facade', localisation: 'Pignon ouest, au droit de la descente',
      libelle: 'Enduit epaufre sur 40 cm',
      description: 'L\u2019enduit est epaufre au droit de la descente d\u2019eau pluviale, sur une quarantaine de centimetres. La reprise doit se faire avant la mise en peinture.',
      delai: null, levee: true, date_levee: day(-5),
      photos: [PHOTO_VISITE('enduit%20epaufre', 'd6d2cb')] },
    { id: 'ar-r2', reception_id: 'ar-rec1', rang: 2, nature: 'reserve',
      lot: 'Menuiseries', localisation: 'Fenetre de la chambre 2',
      libelle: 'Joint d\u2019etancheite interrompu',
      description: 'Le joint est interrompu sur 15 cm en traverse basse. Reprise complete du joint attendue.',
      delai: day(-6), levee: false, date_levee: null,
      photos: [PHOTO_VISITE('joint%20interrompu', 'cfd3d8')] },
    { id: 'ar-r3', reception_id: 'ar-rec1', rang: 3, nature: 'reserve',
      lot: 'Peinture', localisation: 'Cage d\u2019escalier',
      libelle: 'Raccords visibles en lumiere rasante',
      description: 'Deux raccords de peinture restent visibles en lumiere rasante sur le mur est.',
      delai: day(14), levee: false, date_levee: null, photos: [] },
    { id: 'ar-r4', reception_id: 'ar-rec1', rang: 4, nature: 'surveiller',
      lot: 'Facade', localisation: 'Appuis de fenetre, facade sud',
      libelle: 'Comportement des appuis repris au premier hiver',
      description: 'Les appuis ont ete repris en cours de chantier. Leur comportement est a verifier apres le premier hiver, pendant l\u2019annee de parfait achevement.',
      delai: null, levee: false, date_levee: null, photos: [] },
  ],

  dtu_sheets: [
    // Une fiche reecrite par la veille et une simplement verifiee : sans les
    // deux, le bandeau n'etait essayable que sur la production.
    { id: 'dtu-20-1', version: 'P1-1 juillet 2020 + A1 mars 2026',
      verifie_le: d(-2), maj_auto_le: d(-2),
      revision_source: 'https://www.boutique.afnor.org/', code: 'NF DTU 20.1', title: 'Maçonnerie de petits éléments', domain: 'Maçonnerie', essential: true, position: 10,
      summary: 'Cadre la maçonnerie de petits éléments pour murs porteurs, refends et chaînages.',
      key_points: [
        { titre: 'Chaînages horizontaux obligatoires', detail: 'Ceinturage en tête de chaque plancher, section mini 15×15 cm en béton armé. Sans chaînage, les murs travaillent isolément et fissurent au moindre tassement.' },
        { titre: 'Joints verticaux décalés', detail: 'Décalage d’un tiers de bloc minimum, jamais de joints alignés sur deux rangées consécutives.' },
      ],
      common_errors: [
        { titre: 'Linteaux sans appui suffisant', detail: 'Appui inférieur à 20 cm de chaque côté : la maçonnerie fissure aux angles de la baie, puis le linteau bascule.' },
      ],
      link: 'https://www.boutique.afnor.org/fr-fr/recherche/dtu-20-1', checkpoints: '', notes: '' },
    { id: 'dtu-25-41', version: 'P1-1 decembre 2012', verifie_le: d(-2),
      code: 'NF DTU 25.41', title: 'Ouvrages en plaques de plâtre', domain: 'Plâtrerie', essential: false, position: 40,
      summary: 'Cloisons, doublages et plafonds en plaques de plâtre sur ossature métallique.',
      key_points: [
        { titre: 'Entraxe des montants', detail: '60 cm en courant, 40 cm sous carrelage mural ou en local humide.' },
      ],
      common_errors: [], link: '', checkpoints: '', notes: '' },
    { id: 'dtu-43-1', code: 'NF DTU 43.1', title: 'Étanchéité des toitures-terrasses', domain: 'Étanchéité', essential: true, position: 60,
      summary: 'Toitures-terrasses avec éléments porteurs en maçonnerie.',
      key_points: [], common_errors: [], link: '', checkpoints: '', notes: '' },
  ],

  mail_templates: [
    { id: 'mt-1', activity: 'btp', ref: 'C1', theme: 'Avant le rendez-vous téléphonique', title: 'Confirmation du rendez-vous',
      subject: 'Votre rendez-vous est confirmé', mode: 'Automatique', position: 10,
      trigger_text: 'Dès la réservation du créneau sur le site',
      body: 'Bonjour [Prénom],\n\nVotre rendez-vous est confirmé.\n\nDate : [DATE]\nHeure : [HEURE]\n\nÀ très bientôt,' },
    { id: 'mt-2', activity: 'btp', ref: 'E2', theme: 'Séquence expertise', title: 'Relance devis',
      subject: 'Votre devis d\'expertise', mode: 'Manuel', position: 20,
      trigger_text: 'Trois jours après l\'envoi du devis, sans réponse',
      body: 'Bonjour [Prénom],\n\nJe reviens vers vous au sujet du devis adressé le [DATE].\n\nBien à vous,' },
    { id: 'mt-3', activity: 'btp', ref: 'E10', theme: 'Séquence expertise', title: 'Transmission du rapport',
      subject: 'Votre rapport d\'expertise', mode: 'Manuel', position: 30,
      trigger_text: 'À la remise du rapport',
      body: 'Bonjour [Prénom],\n\nVous trouverez ci-joint le rapport.\n\nBien à vous,' },
  ],
  // ---------- Patrimoine (démo) ----------
  properties: [
    { id: 'p1', name: 'T2 rue des Halles', address: '8 rue des Halles', city: 'Tours', postal_code: '37000', invest_type: 'Meublé / LMNP', structure: 'Nom propre', status: 'Loué', purchase_date: '2021-03-15', price: 118000, notary_fees: 9200, works: 14000, other_costs: 0, current_value: 150000, surface: 42, notes: 'Meublé étudiant, proche fac', created_at: d(-900) },
    { id: 'p2', name: 'Immeuble Saint-Pierre', address: '21 rue Saint-Pierre', city: 'Joué-lès-Tours', postal_code: '37300', invest_type: 'Immeuble de rapport', structure: 'SCI à l\'IS', status: 'Loué', purchase_date: '2023-06-01', price: 265000, notary_fees: 20500, works: 48000, other_costs: 2500, current_value: 360000, surface: 190, notes: '3 lots : 2 T2 + 1 T3', created_at: d(-700) },
    { id: 'p3', name: 'Parking Gare', address: 'Résidence Le Quai, place 14', city: 'Tours', postal_code: '37000', invest_type: 'Parking / garage', structure: 'Nom propre', status: 'Loué', purchase_date: '2022-09-10', price: 14000, notary_fees: 1900, works: 0, other_costs: 0, current_value: 15000, surface: 12, created_at: d(-800) },
  ],
  loans: [
    { id: 'l1', property_id: 'p1', bank: 'Crédit Agricole', label: 'Prêt T2 Halles', principal: 130000, rate: 1.35, duration_months: 240, start_date: '2021-04-05', insurance_monthly: 28.5, deferral_months: 0, created_at: d(-900) },
    { id: 'l2', property_id: 'p2', bank: 'BNP Paribas', label: 'Prêt SCI Saint-Pierre', principal: 300000, rate: 3.85, duration_months: 228, start_date: '2023-07-05', insurance_monthly: 62, deferral_months: 12, deferral_type: 'partial', created_at: d(-700) },
  ],
  units: [
    { id: 'un1', property_id: 'p1', name: 'T2', unit_type: 'T2', surface: 42, dpe: 'D', ges: 'D', sort_order: 1, active: true, created_at: d(-400) },
    { id: 'un2', property_id: 'p2', name: 'RDC', unit_type: 'T2', surface: 45, dpe: 'E', ges: 'D', sort_order: 1, active: true, created_at: d(-650) },
    { id: 'un3', property_id: 'p2', name: '1er', unit_type: 'T2', surface: 47, dpe: 'D', ges: 'D', sort_order: 2, active: true, created_at: d(-650) },
    { id: 'un4', property_id: 'p2', name: '2e', unit_type: 'T3', surface: 64, dpe: 'C', ges: 'C', sort_order: 3, active: true, created_at: d(-650) },
    { id: 'un5', property_id: 'p2', name: '3e', unit_type: 'Studio', surface: 22, dpe: 'F', ges: 'E', sort_order: 4, active: true, created_at: d(-650) },
    { id: 'un6', property_id: 'p3', name: 'Place 14', unit_type: 'Parking', sort_order: 1, active: true, created_at: d(-790) },
  ],
  leases: [
    { id: 'b1', unit_id: 'un1', tenant_phone: '06 39 98 00 11', tenant_email: 'lea.martin@example.com', apl: 0, payment_mode: 'Virement', lease_type: 'meuble', property_id: 'p1', lot: 'T2', tenant: 'Léa Martin', rent: 620, charges: 40, deposit: 620, start_date: '2024-09-01', end_date: null, active: true, created_at: d(-400) },
    { id: 'b2', unit_id: 'un2', tenant_phone: '06 39 98 00 12', apl: 180, payment_mode: 'Virement', lease_type: 'vide', property_id: 'p2', lot: 'RDC — T2', tenant: 'M. et Mme Petit', rent: 560, charges: 50, deposit: 560, start_date: '2023-11-01', end_date: null, active: true, created_at: d(-650) },
    { id: 'b3', unit_id: 'un3', tenant_phone: '06 39 98 00 13', apl: 0, payment_mode: 'Prélèvement', lease_type: 'vide', revision_date: '2026-10-01', property_id: 'p2', lot: '1er — T2', tenant: 'Nadia Benali', rent: 580, charges: 50, deposit: 580, start_date: '2024-02-01', end_date: null, active: true, created_at: d(-580) },
    { id: 'b4', unit_id: 'un4', guardian_name: 'Curatelle UDAF 37', guardian_phone: '02 61 91 00 04', apl: 250, payment_mode: 'Virement', lease_type: 'vide', property_id: 'p2', lot: '2e — T3', tenant: 'Famille Roux', rent: 720, charges: 60, deposit: 720, start_date: '2023-12-15', end_date: null, active: true, created_at: d(-620) },
    { id: 'b5', unit_id: 'un6', apl: 0, payment_mode: 'Virement', lease_type: 'autre', property_id: 'p3', lot: 'Place 14', tenant: 'Thomas Girard', rent: 75, charges: 0, deposit: 75, start_date: '2022-10-01', end_date: null, active: true, created_at: d(-790) },
  ],
  rent_payments: (() => {
    const out = []; const now = new Date(); const rents = { b1: 660, b2: 610, b3: 630, b4: 780, b5: 75 }; const apls = { b1: 0, b2: 180, b3: 0, b4: 250, b5: 0 };
    for (let i = 8; i >= 0; i--) {
      const m = new Date(now.getFullYear(), now.getMonth() - i, 1); const key = m.toISOString().slice(0, 7);
      for (const [lease, rent] of Object.entries(rents)) {
        if (i === 0 && (lease === 'b3' || lease === 'b4')) continue; // loyers du mois en cours pas encore reçus
        if (i === 2 && lease === 'b2') { out.push({ id: `rp-${lease}-${key}`, lease_id: lease, month: key, due: rent, apl: apls[lease], tenant_paid: 300 - apls[lease], amount: 300, mode: 'Virement', received_at: key + '-12', note: 'Paiement partiel' }); continue; }
        out.push({ id: `rp-${lease}-${key}`, lease_id: lease, month: key, due: rent, apl: apls[lease], tenant_paid: rent - apls[lease], amount: rent, mode: 'Virement', received_at: key + '-05' });
      }
    }
    return out;
  })(),
  expenses: [
    { id: 'x1', property_id: 'p1', category: 'Taxe foncière', label: 'Taxe foncière 2026', amount: 890, recurrence: 'yearly', date: '2026-10-15', created_at: d(-30) },
    { id: 'x2', property_id: 'p1', category: 'Charges de copropriété', label: 'Copropriété', amount: 95, recurrence: 'monthly', date: null, created_at: d(-300) },
    { id: 'x3', property_id: 'p1', category: 'Assurance PNO', label: 'PNO', amount: 145, recurrence: 'yearly', date: '2026-03-01', created_at: d(-300) },
    { id: 'x4', property_id: 'p2', category: 'Taxe foncière', label: 'Taxe foncière 2026', amount: 2650, recurrence: 'yearly', date: '2026-10-15', created_at: d(-30) },
    { id: 'x5', property_id: 'p2', category: 'Assurance PNO', label: 'PNO immeuble', amount: 420, recurrence: 'yearly', date: '2026-06-01', created_at: d(-300) },
    { id: 'x6', property_id: 'p2', category: 'Comptable', label: 'Bilan SCI', amount: 780, recurrence: 'yearly', date: '2026-04-30', created_at: d(-300) },
    { id: 'x7', property_id: 'p2', category: 'Entretien / réparations', label: 'Chauffe-eau lot 1er', amount: 640, recurrence: 'once', date: d(-45).slice(0, 10), created_at: d(-45) },
    { id: 'x8', property_id: 'p2', category: 'Eau / électricité / gaz', label: 'Électricité parties communes', amount: 38, recurrence: 'monthly', date: null, created_at: d(-300) },
    { id: 'x9', property_id: 'p3', category: 'Taxe foncière', label: 'Taxe foncière parking', amount: 110, recurrence: 'yearly', date: '2026-10-15', created_at: d(-30) },
  ],
  // Le reflet des deux documents du site, déplié exactement comme le fait la
  // RPC en production : une seule source (`SEED_SITE`), deux vues. Les écrire
  // à la main à côté du document, c'est signer une divergence.
  // ⚠ `deplierSite` REND DEUX TABLES POUR LES RÉALISATIONS depuis le
  // 01/10/2026, comme la RPC : les projets ET les catégories. Le carrousel,
  // lui, n'en a qu'une — c'est pour ça que l'appel n'a pas la même forme.
  rgd_realisations: deplierSite('realisations', SEED_SITE.realisations).realisations,
  rgd_categories: deplierSite('realisations', SEED_SITE.realisations).categories,
  rgd_carrousel: deplierSite('carrousel', SEED_SITE.carrousel),

  // Quelques sous-traitants, pour que l'écran de conformité soit essayable
  // sans toucher à la production. ⚠ NOMS ET COORDONNÉES INVENTÉS : le dépôt
  // est public, et un jeu de démo qui recopie la réalité finit par la publier.
  // Les trois cas qui comptent sont représentés : un dossier tenu, un dossier
  // en défaut, un artisan repéré en prospection.
  // Partenaires et apports d'affaires. Sans eux l'ecran Partenaires n'etait
  // essayable que sur la production — meme raison que pour les sous-traitants.
  // Noms inventes : le depot est public.
  dtu_revisions: [
    { id: 'rev1', sheet_id: 'dtu-20-1', code: 'NF DTU 20.1',
      constat: 'Amendement A1 de mars 2026 : epaisseur minimale des chainages horizontaux revue. Point cle 3 corrige.',
      version_avant: 'P1-1 juillet 2020', version_apres: 'P1-1 juillet 2020 + A1 mars 2026',
      source: 'https://www.boutique.afnor.org/',
      avant: { title: 'Maconnerie de petits elements',
               summary: 'Ancien resume, avant la passe de la veille.',
               key_points: [{ titre: 'Ancien point cle', detail: 'Tel qu il etait avant.' }],
               common_errors: [], checkpoints: '' },
      cree_le: d(-2) },
  ],

  rgd_apporteurs: [
    { id: 'ap1', secteur: 'oise', owner_id: 'u-mickael', d1_id: 8001, nom: 'Vasseur', prenom: 'Claire', societe: 'Cabinet Vasseur',
      profession: 'Courtier en prets', telephone: '03 44 00 11 22', email: 'claire@example.com',
      adresse: '18 rue des Tilleuls', code_postal: '60300', ville: 'Senlis',
      type_partenaire: 'apporteur', actif: true, partenariat_signe: true,
      date_signature: '2026-03-14', source: 'demo',
      // Son equipe : on choisit l'un d'eux dans « Apporte par ».
      equipe: [{ nom: 'Lucie Berton', role: 'Courtiere', telephone: '06 00 00 11 01' },
               { nom: 'Hugo Marchand', role: 'Courtier', email: 'hugo@example.com' }] },
    { id: 'ap2', secteur: 'oise', owner_id: 'u-charge', d1_id: 8002, nom: 'Bouchard', prenom: 'Yanis', societe: 'Archi Bouchard',
      profession: 'Architecte', telephone: '03 44 00 11 23',
      adresse: '5 place du Marche', code_postal: '60500', ville: 'Chantilly',
      type_partenaire: 'apporteur', actif: true, partenariat_signe: false, source: 'demo' },
    { id: 'ap3', secteur: 'cote_azur', owner_id: 'u-mickael', d1_id: 8003, nom: 'Leroy', prenom: 'Sabine', societe: 'Leroy Immobilier',
      profession: 'Agent immobilier', telephone: '03 44 00 11 24',
      code_postal: '60200', ville: 'Compiegne',
      // Inactif : c'est lui qui fait apparaitre la troisieme section.
      type_partenaire: 'apporteur', actif: false, partenariat_signe: false, source: 'demo' },
    // ⚠ CE FOURNISSEUR PORTE LES CINQ CHAMPS NES LE 22/10/2026 : le site, le
    // compte pro et les trois coordonnees de l'interlocuteur. Sans eux, la
    // demonstration montrerait un formulaire fournisseur a moitie vide, et
    // personne ne verrait que les coordonnees de la SOCIETE et celles de la
    // PERSONNE sont deux choses differentes. `nom`/`prenom` sont ceux de
    // l'interlocuteur, `societe` celui de l'entreprise.
    { id: 'ap4', owner_id: 'u-mickael', d1_id: 8004, nom: 'Thibault', prenom: 'Marc',
      societe: 'Materiaux du Valois',
      profession: 'Negoce de materiaux', telephone: '03 44 00 11 25',
      email: 'contact@example.com', site_internet: 'materiaux-du-valois.example',
      adresse: '2 zone de la Gare', code_postal: '60800', ville: 'Crepy-en-Valois',
      compte_pro_ouvert: true, role_interlocuteur: 'Responsable d\'agence',
      email_interlocuteur: 'm.thibault@example.com', telephone_interlocuteur: '06 12 00 11 25',
      type_partenaire: 'fournisseur', actif: true, partenariat_signe: false, source: 'demo' },
    // Celui-la n'a pas d'interlocuteur et son compte pro reste inconnu : c'est
    // l'etat de la plupart des fiches, et il doit se voir tel quel — « Non
    // renseigne » n'est pas « Non ».
    { id: 'ap5', secteur: 'oise', owner_id: 'u-mickael', d1_id: 8005, societe: 'Carrelages Oise',
      profession: 'Carrelage et faience', telephone: '03 44 00 11 26',
      code_postal: '60100', ville: 'Creil',
      type_partenaire: 'fournisseur', actif: true, partenariat_signe: false, source: 'demo' },
    // Un marchand sur internet : il remplit l'onglet « En ligne ».
    { id: 'ap6', secteur: 'en_ligne', owner_id: 'u-mickael', societe: 'Outillage Direct',
      profession: 'Outillage et quincaillerie', site_internet: 'outillage-direct.example',
      compte_pro_ouvert: true,
      type_partenaire: 'fournisseur', actif: true, partenariat_signe: false, source: 'demo' },
  ],

  rgd_apports: [
    // Deux collaborateurs du meme cabinet : l'apport reste sur la fiche du
    // partenaire, et on sait quand meme qui a travaille.
    { id: 'apt1', apporteur_id: 'ap1', date_apport: '2026-06-12', client: 'Famille Renard',
      apporte_par: 'Lucie Berton', issue: 'gagne', montant_devis: 48000, montant_commission: 2400 },
    { id: 'apt2', apporteur_id: 'ap1', date_apport: '2026-08-03', client: 'M. Delaunay',
      apporte_par: 'Hugo Marchand', issue: 'perdu', montant_devis: 21000, montant_commission: 1050 },
    { id: 'apt3', apporteur_id: 'ap1', date_apport: '2026-09-18', client: 'Mme Chevalier',
      // Pas encore tranche : la commission ne doit PAS entrer dans le total.
      issue: null, montant_devis: 63500, montant_commission: 3175 },
    { id: 'apt4', apporteur_id: 'ap2', date_apport: '2026-07-22', client: 'SCI des Ormes',
      issue: 'gagne', montant_devis: 112000, montant_commission: 5600 },
    { id: 'apt5', apporteur_id: 'ap3', date_apport: '2026-02-09', client: 'M. et Mme Pires',
      issue: 'gagne', montant_devis: 29000, montant_commission: 1450 },
  ],

  // Le sens inverse : ce que RGD A APPORTE a ses partenaires. Sans ces lignes,
  // le tableau de l'ecran Partenaires et le bloc de la fiche ne s'essayaient
  // que sur la production.
  //
  // Memes colonnes que `rgd_apports` en face, `issue` comprise — et deux cas
  // distinguent ici le juste du faux :
  //  · `srt2` et `srt3` portent une commission SANS etre gagnees : elle ne doit
  //    PAS entrer dans le total, on n'attend rien d'une affaire que le
  //    partenaire n'a pas signee ;
  //  · `srt4` est perdue, sa ligne reste au registre.
  // Seule `srt1` compte, soit 700 € sur la fiche de Claire Vasseur.
  //
  // `srt5` est sur un FOURNISSEUR : on lui envoie un client comme a un
  // courtier, et c'est ce qui prouve que le tableau ne se limite pas aux
  // apporteurs. Les clients sont ceux des apports, dans l'autre sens : la meme
  // famille peut arriver par un partenaire et repartir vers un autre.
  //
  // Les textes de `objet` sont des PHRASES, pas des etiquettes : c'est ce qui
  // met a l'epreuve la zone de texte qui grandit avec son contenu.
  rgd_apports_sortants: [
    { id: 'srt1', secteur: 'oise', apporteur_id: 'ap1', date_apport: '2026-08-18', client: 'Famille Ferrand',
      objet: 'Le financement du projet : compromis signe, pas encore de pret.',
      issue: 'gagne', montant_estime: 142000, commission: 700,
      // Le commentaire se relit SOUS ce qu'on a apporte, dans la meme
      // cellule : sans cette ligne de demo, le champ du formulaire
      // s'enregistrait sans que rien ne le reaffiche.
      notes: 'Commission versee a la signature, pas au depot du dossier.' },
    { id: 'srt2', secteur: 'oise', apporteur_id: 'ap1', date_apport: '2026-09-19', client: 'Mme Chevalier',
      objet: 'Le financement des 63 500 € de travaux, elle cherchait une banque.',
      issue: null, montant_estime: 63500, commission: 500 },
    { id: 'srt3', secteur: 'cote_azur', apporteur_id: 'ap2', date_apport: '2026-09-24', client: 'SCI du Pre Long',
      objet: 'Les plans de la surelevation et le depot du permis.',
      issue: null, montant_estime: 9000, commission: 450 },
    { id: 'srt4', apporteur_id: 'ap2', date_apport: '2026-07-05', client: 'M. Delaunay',
      objet: 'Des plans pour l\'extension. Le client a renonce au chantier.',
      issue: 'perdu', montant_estime: 7000 },
    { id: 'srt5', apporteur_id: 'ap4', date_apport: '2026-09-30', client: 'Famille Renard',
      objet: 'La fourniture de la cuisine.', issue: null, montant_estime: 11000 },
    // ⚠ CELLE-CI N'A PAS DE FICHE D'ANNUAIRE : son partenaire est un NOM, en
    // texte libre (`apporteur_id` nul). Sans elle, rien n'eprouvait le cas
    // demande le 05/10 — ni l'affichage du nom, ni le filtre de l'ecran qui
    // jetait ces lignes, ni le formulaire qui est leur SEULE porte de
    // correction : elle n'apparait dans la fiche d'aucun partenaire.
    { id: 'srt6', apporteur_id: null, partenaire: 'Maitre Berthier, notaire a Senlis',
      date_apport: '2026-09-12', client: 'SCI des Ormes',
      objet: 'La vente du lot une fois les travaux termines.',
      issue: null, montant_estime: 3200 },
  ],

  // La veille du lundi (`veille-sous-traitants`) : trois trouvailles à
  // valider, noms INVENTÉS — le dépôt est public. Sans elles, le bloc « Trouvés
  // par la veille » et ses deux gestes ne s'essayaient qu'en production.
  // Le calendrier de communication (08/10/2026) : des contenus aux cinq
  // statuts, sur plusieurs réseaux, une idée sans date et un contenu BTP —
  // sans eux l'écran s'ouvrait vide et ni la légende ni la réserve d'idées
  // ne s'essayaient. Textes INVENTÉS.
  communication_stats_jour: statsDemo(),
  communication_stats_posts: postsDemo(),
  // Analytics et Search Console de rgdrenova.fr en démo (chiffres INVENTÉS).
  site_google_periode: [7, 14, 30].flatMap(n => {
    const j = (d) => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
    const k = n / 7;
    return [
      { site: 'rgdrenova.fr', outil: 'analytics', periode: n, du: j(n), au: j(1), releve_le: new Date().toISOString(),
        donnees: { visites: Math.round(30 * k), visiteurs: Math.round(27 * k), pages_vues: Math.round(80 * k), nouveaux_visiteurs: Math.round(22 * k),
          provenance: [['Recherche Google et moteurs', Math.round(14 * k)], ['Accès direct', Math.round(9 * k)], ['Réseaux sociaux', Math.round(7 * k)]],
          pages: [['/', Math.round(40 * k)], ['/nos-realisations/', Math.round(22 * k)], ['/demandez-un-devis/', Math.round(18 * k)]],
          appareils: [['Mobile', Math.round(19 * k)], ['Ordinateur', Math.round(11 * k)]],
          jours: Array.from({ length: n }, (_, i) => [j(n - i), 2 + ((i * 7 + 3) % 5) + (i % 7 === 2 ? 4 : 0)]) },
        precedent: { visites: Math.round(26 * k), visiteurs: Math.round(24 * k), pages_vues: Math.round(70 * k), nouveaux_visiteurs: Math.round(20 * k) } },
      { site: 'rgdrenova.fr', outil: 'search_console', periode: n, du: j(n + 2), au: j(3), releve_le: new Date().toISOString(),
        donnees: { clics: Math.round(5 * k), impressions: Math.round(110 * k), ctr: 0.045, position: 9.4,
          recherches: [{ cle: 'rénovation salle de bain chantilly', clics: Math.round(2 * k), impressions: Math.round(30 * k), position: 6.2 },
            { cle: 'entreprise rénovation oise', clics: Math.round(k), impressions: Math.round(25 * k), position: 11.5 }] },
        precedent: { clics: Math.round(4 * k), impressions: Math.round(95 * k), ctr: 0.042, position: 10.8 } },
    ];
  }),
  // Le compteur du site en démo : 40 jours, trois pages, quatre provenances.
  // Chiffres INVENTÉS, tirés d'une formule fixe.
  site_stats_jour: (() => {
    const out = [];
    const pages = ['/', '/expertises/', '/reglement/'];
    const sources = ['Google', 'Accès direct', 'Instagram', 'Facebook'];
    for (let i = 0; i < 40; i++) {
      const jour = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      pages.forEach((page, a) => sources.forEach((source, b) => {
        const v = (i + a * 3 + b * 5) % 4;
        if (v) out.push({ site: 'btpexpertise.fr', jour, page, source, appareil: (a + b) % 3 ? 'mobile' : 'ordinateur', vues: v + a, visites: a === 0 ? v : 0 });
        // lareferencecourtage.fr : douze jours seulement, pour voir le compteur qui démarre.
        if (v && i < 12) out.push({ site: 'lareferencecourtage.fr', jour, page: ['/', '/simulateur/', '/pret-immobilier/'][a], source, appareil: (a + b) % 2 ? 'mobile' : 'ordinateur', vues: v + a + 1, visites: a === 0 ? v : 0 });
      }));
    }
    return out;
  })(),
  // Les totaux de période « à la Meta » : en démo, la somme des jours (sans
  // dédoublonnage) suffit à remplir l'écran.
  // Les campagnes Meta Ads de démonstration (22/10/2026) : noms et chiffres
  // INVENTÉS, le dépôt est public. Deux campagnes — une qui tourne, une en
  // pause — et des leads Meta les jours où arrivent les deux fiches `meta_ads`
  // du jeu (rc1 il y a 6 jours, rc2 il y a 2 jours), sans quoi le rattachement
  // d'un lead du CRM à sa campagne ne s'essaierait jamais.
  meta_ads_campagnes: [
    { campagne_id: 'demo-camp-1', activity: 'rgd', nom: 'Démo — Rénovation salle de bain', statut: 'ACTIVE',
      statut_effectif: 'ACTIVE', objectif: 'OUTCOME_LEADS', debut: new Date(Date.now() - 40 * 86400000).toISOString(), fin: null,
      diffusion_du: day(-40), diffusion_au: day(0),
    repartition: {
        plateformes: [{ cle: 'facebook', impressions: 9800, depense: 290, leads: 5 }, { cle: 'instagram', impressions: 6100, depense: 230, leads: 2 }, { cle: 'audience_network', impressions: 900, depense: 56, leads: 0 }],
        ages: [{ cle: '45-54', impressions: 5200, depense: 170, leads: 3 }, { cle: '35-44', impressions: 4600, depense: 150, leads: 2 }, { cle: '55-64', impressions: 3900, depense: 130, leads: 2 }, { cle: '25-34', impressions: 2100, depense: 80, leads: 0 }, { cle: '65+', impressions: 1000, depense: 46, leads: 0 }],
        sexes: [{ cle: 'female', impressions: 9900, depense: 330, leads: 5 }, { cle: 'male', impressions: 6700, depense: 236, leads: 2 }, { cle: 'unknown', impressions: 200, depense: 10, leads: 0 }],
        appareils: [{ cle: 'mobile_app', impressions: 15100, depense: 520, leads: 7 }, { cle: 'desktop', impressions: 1700, depense: 56, leads: 0 }],
        regions: [{ cle: 'Hauts-de-France', impressions: 10200, depense: 350, leads: 5 }, { cle: 'Ile-de-France', impressions: 6600, depense: 226, leads: 2 }],
      },
      releve_le: new Date().toISOString() },
    { campagne_id: 'demo-camp-2', activity: 'rgd', nom: 'Démo — Isolation des combles', statut: 'PAUSED',
      statut_effectif: 'PAUSED', objectif: 'OUTCOME_LEADS', debut: new Date(Date.now() - 75 * 86400000).toISOString(),
      fin: new Date(Date.now() - 20 * 86400000).toISOString(), diffusion_du: day(-75), diffusion_au: day(-20),
      repartition: {
        plateformes: [{ cle: 'facebook', impressions: 12400, depense: 380, leads: 6 }, { cle: 'instagram', impressions: 3100, depense: 180, leads: 1 }],
        ages: [{ cle: '55-64', impressions: 6200, depense: 210, leads: 4 }, { cle: '65+', impressions: 4800, depense: 170, leads: 2 }, { cle: '45-54', impressions: 4500, depense: 180, leads: 1 }],
        sexes: [{ cle: 'male', impressions: 8600, depense: 300, leads: 4 }, { cle: 'female', impressions: 6900, depense: 260, leads: 3 }],
        appareils: [{ cle: 'mobile_app', impressions: 13000, depense: 470, leads: 7 }, { cle: 'desktop', impressions: 2500, depense: 90, leads: 0 }],
        regions: [{ cle: 'Hauts-de-France', impressions: 15500, depense: 560, leads: 7 }],
      },
      releve_le: new Date().toISOString() },
    { campagne_id: 'demo-camp-3', activity: 'rgd', nom: 'Démo — Cuisine sur mesure', statut: 'ARCHIVED',
      statut_effectif: 'ARCHIVED', objectif: 'OUTCOME_LEADS', debut: new Date(Date.now() - 160 * 86400000).toISOString(),
      fin: new Date(Date.now() - 130 * 86400000).toISOString(), diffusion_du: day(-160), diffusion_au: day(-131),
      repartition: {
        plateformes: [{ cle: 'instagram', impressions: 8200, depense: 240, leads: 2 }, { cle: 'facebook', impressions: 5100, depense: 150, leads: 1 }],
        ages: [{ cle: '35-44', impressions: 6100, depense: 180, leads: 2 }, { cle: '25-34', impressions: 4300, depense: 120, leads: 1 }, { cle: '45-54', impressions: 2900, depense: 90, leads: 0 }],
        sexes: [{ cle: 'female', impressions: 8800, depense: 260, leads: 3 }, { cle: 'male', impressions: 4500, depense: 130, leads: 0 }],
        appareils: [{ cle: 'mobile_app', impressions: 12600, depense: 370, leads: 3 }, { cle: 'desktop', impressions: 700, depense: 20, leads: 0 }],
        regions: [{ cle: 'Ile-de-France', impressions: 9100, depense: 270, leads: 2 }, { cle: 'Hauts-de-France', impressions: 4200, depense: 120, leads: 1 }],
      },
      releve_le: new Date().toISOString() },
  ],
  meta_ads_jour: metaAdsDemo(),
  meta_ads_periode: (() => {
    const j = metaAdsDemo();
    const out = [];
    const jourDe = (n) => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date(Date.now() - n * 86400000));
    const bloc = (l) => ({ depense: Math.round(l.reduce((a, x) => a + x.depense, 0) * 100) / 100,
      impressions: l.reduce((a, x) => a + x.impressions, 0), portee: Math.round(l.reduce((a, x) => a + x.portee, 0) * 0.7),
      clics: l.reduce((a, x) => a + x.clics, 0), leads: l.reduce((a, x) => a + x.leads, 0) });
    for (const n of [7, 14, 30, 0]) {
      const du = n ? jourDe(n) : jourDe(89), au = jourDe(1);
      const dans = (l, a, b) => l.filter(x => x.jour >= a && x.jour <= b);
      const avDu = n ? jourDe(2 * n) : null, avAu = n ? jourDe(n + 1) : null;
      for (const id of ['*', 'demo-camp-1', 'demo-camp-2']) {
        const siens = id === '*' ? j : j.filter(x => x.campagne_id === id);
        out.push({ activity: 'rgd', campagne_id: id, periode: n, du, au, ...bloc(dans(siens, du, au)),
          precedent: n ? bloc(dans(siens, avDu, avAu)) : null, releve_le: new Date().toISOString() });
      }
    }
    out.push({ activity: 'rgd', campagne_id: 'demo-camp-3', periode: 0, du: day(-160), au: day(-131), depense: 390,
      impressions: 13300, portee: 7900, clics: 214, leads: 3, precedent: null, releve_le: new Date().toISOString() });
    const tout = out.find(x => x.campagne_id === '*' && x.periode === 0);
    Object.assign(tout, { du: day(-160), depense: tout.depense + 390, impressions: tout.impressions + 13300,
      portee: tout.portee + 7900, clics: tout.clics + 214, leads: tout.leads + 3 });
    return out;
  })(),
  communication_stats_periode: (() => {
    const j = statsDemo();
    const out = [];
    const somme = (l, k) => l.reduce((a, x) => a + (x[k] || 0), 0);
    for (const act of ['rgd', 'btp']) for (const reseau of ['facebook', 'instagram']) for (const n of [7, 14, 30]) {
      const siens = j.filter(x => x.activity === act && x.reseau === reseau);
      const cur = siens.slice(0, n), avant = siens.slice(n, 2 * n);
      const bloc = (l) => ({ portee: Math.round(somme(l, 'portee') * 0.6), vues: somme(l, 'vues'), interactions: somme(l, 'interactions'),
        visites_profil: somme(l, 'visites_profil'), nouveaux_abonnes: somme(l, 'nouveaux_abonnes') });
      out.push({ activity: act, reseau, periode: n, du: cur[cur.length - 1].jour, au: cur[0].jour,
        abonnes: siens[0].abonnes, ...bloc(cur), precedent: bloc(avant), releve_le: new Date().toISOString() });
    }
    // ⚠ TIKTOK SE CALCULE SUR LES VIDÉOS PUBLIÉES DANS LA FENÊTRE, pas sur une
    // somme de journées : c'est tout ce que son API permet, et la carte de
    // l'écran le dit. `portee` reste nulle — il n'en donne aucune.
    const videos = postsDemo().filter(p => p.reseau === 'tiktok');
    const jtt = j.filter(x => x.activity === 'rgd' && x.reseau === 'tiktok');
    for (const n of [7, 14, 30]) {
      const fin = Date.now() - 86400000;
      const dans = (a, b) => videos.filter(v => Date.parse(v.publie_le) >= a && Date.parse(v.publie_le) < b);
      const bloc = (l) => ({ vues: somme(l, 'vues'), likes: somme(l, 'likes'),
        commentaires: somme(l, 'commentaires'), partages: somme(l, 'partages'),
        interactions: somme(l, 'interactions'), publiees: l.length });
      const debut = fin - n * 86400000;
      out.push({ activity: 'rgd', reseau: 'tiktok', periode: n,
        du: new Date(debut).toISOString().slice(0, 10), au: jtt[0].jour,
        abonnes: jtt[0].abonnes, nouveaux_abonnes: jtt[0].abonnes - (jtt[n - 1]?.abonnes ?? jtt[0].abonnes),
        portee: null, visites_profil: null, ...bloc(dans(debut, fin)),
        precedent: bloc(dans(debut - n * 86400000, debut)), releve_le: new Date().toISOString() });
    }
    return out;
  })(),

  // Le compte TikTok raccordé, en démo. ⚠ C'est la VUE `tiktok_raccordement`
  // qu'on sème, jamais la table : aucun jeton ne descend dans le navigateur, et
  // la démo ne doit pas laisser croire le contraire. Sans cette ligne, la carte
  // TikTok s'affichait toujours « À raccorder » et son état raccordé — abonnés,
  // vidéos, autorisations manquantes — ne s'essayait qu'en production.
  tiktok_raccordement: [
    { activity: 'rgd', open_id: 'demo-open-id', display_name: 'RGD Renova (démo)', avatar_url: null,
      abonnes: 1240, autorisations: 'user.info.basic,user.info.profile,user.info.stats,video.list',
      raccorde_le: d(-9), refresh_expire_le: d(356), maj_le: d(0), dernier_motif: null },
  ],
  communication_contenus: [
    { id: 'com1', activity: 'rgd', date_prevue: '2026-10-02', heure: '18:00', reseaux: ['facebook', 'instagram'],
      format: 'carrousel', titre: 'Avant / après salle de bain', statut: 'publie',
      texte: 'Une salle de bain refaite du sol au plafond en trois semaines. Glissez pour voir l’avant ! #renovation #salledebain',
      visuels: [{ url: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 10 10%22%3E%3Crect width=%2210%22 height=%2210%22 fill=%22%23FD7A2D%22/%3E%3C/svg%3E', type: 'image', nom: 'demo.svg' }],
      lien_publication: 'https://www.facebook.com/', updated_at: '2026-10-02T16:00:00Z' },
    { id: 'com2', activity: 'rgd', date_prevue: '2026-10-09', heure: '12:30', reseaux: ['instagram', 'tiktok'],
      format: 'reel', titre: 'Reel chantier cuisine', statut: 'programme',
      texte: 'De la dépose à la pose du plan de travail, en 30 secondes.', visuels: [], updated_at: '2026-10-06T09:00:00Z' },
    { id: 'com3', activity: 'rgd', date_prevue: '2026-10-14', heure: '09:00', reseaux: ['facebook'],
      format: 'post', titre: 'Recrutement chargé d’affaires', statut: 'a_valider',
      texte: 'RGD Renova recrute un chargé d’affaires sur le secteur de Chantilly.', visuels: [], updated_at: '2026-10-07T09:00:00Z' },
    { id: 'com4', activity: 'rgd', date_prevue: '2026-10-21', reseaux: ['facebook', 'instagram'],
      format: 'post', titre: 'Conseil : isoler avant l’hiver', statut: 'brouillon', texte: '', visuels: [], updated_at: '2026-10-07T10:00:00Z' },
    { id: 'com5', activity: 'rgd', date_prevue: null, reseaux: ['tiktok'], format: 'video',
      titre: 'Une journée avec l’équipe', statut: 'idee', texte: '', visuels: [], updated_at: '2026-10-05T10:00:00Z' },
    { id: 'com6', activity: 'btp', date_prevue: '2026-10-15', heure: '10:00', reseaux: ['facebook', 'instagram'],
      format: 'post', titre: 'Les 3 fissures à surveiller', statut: 'programme',
      texte: 'Toutes les fissures ne se valent pas. Voici celles qui doivent vous alerter.', visuels: [], updated_at: '2026-10-07T10:00:00Z' },
  ],
  rgd_st_veille: [
    { id: 'v4', siret: '00000000000044', siren: '000000003', raison_sociale: 'PARQUETS DU VALOIS (démo)',
      corps_metier: 'Revêtements de sols', naf: '43.33Z', adresse: '2 rue Basse 60300 SENLIS',
      code_postal: '60300', ville: 'SENLIS', distance_km: 8.9, dirigeant: null,
      effectif: '1 ou 2 salariés', date_creation: '2015-05-01', est_rge: false, score: 20,
      lot: '2026-W41', etat: 'en_recherche' },
    { id: 'v1', siret: '00000000000011', siren: '000000000', raison_sociale: 'ÉLEC DU VALOIS (démo)',
      corps_metier: 'Électricité', naf: '43.21A', adresse: '3 rue des Tilleuls 60300 SENLIS',
      code_postal: '60300', ville: 'SENLIS', distance_km: 8.4, dirigeant: 'Paul MARTIN (Gérant)',
      effectif: '3 à 5 salariés', date_creation: '2012-03-01', est_rge: true, score: 58,
      lot: '2026-W41', etat: 'contacte', telephone: '03 44 00 00 00', prochaine_relance: '2026-10-01' },
    { id: 'v2', siret: '00000000000022', siren: '000000001', raison_sociale: 'CARRELAGES DE LA NONETTE (démo)', email: 'contact@exemple.fr',
      corps_metier: 'Revêtements de sols', naf: '43.33Z', adresse: '12 avenue du Bois 60260 LAMORLAYE',
      code_postal: '60260', ville: 'LAMORLAYE', distance_km: 4.1, dirigeant: 'Sofia DIAS (Présidente de SAS)',
      effectif: '1 ou 2 salariés', date_creation: '2019-09-15', est_rge: false, score: 23,
      lot: '2026-W41', etat: 'a_valider' },
    { id: 'v3', siret: '00000000000033', siren: '000000002', raison_sociale: 'TOITURES DE L’OISE (démo)', telephone: '03 44 00 00 01', email: 'toitures@exemple.fr', site_internet: 'exemple.fr',
      corps_metier: 'Couverture', naf: '43.91B', adresse: '5 rue Neuve 60500 CHANTILLY',
      code_postal: '60500', ville: 'CHANTILLY', distance_km: 1.2, dirigeant: null,
      effectif: '6 à 9 salariés', date_creation: '2004-01-10', est_rge: true, score: 64,
      lot: '2026-W41', etat: 'a_valider' },
  ],
  rgd_sous_traitants: [
    { id: 'st1', owner_id: 'u-mickael', d1_id: 9001, raison_sociale: 'Élec Démo SARL', contact_nom: 'Paul Martin',
      email: 'paul@example.com', telephone: '02 61 91 00 21', siret: '00000000000001',
      specialites: 'Électricité', adresse: '4 rue de la Démo, 37000 Tours',
      actif: true, statut_relation: 'actif', updated_at: d(-1) },
    { id: 'st2', owner_id: 'u-charge', d1_id: 9002, raison_sociale: 'Plomberie Exemple', contact_nom: 'Sonia Blanc',
      email: 'sonia@example.com', telephone: '02 61 91 00 22', siret: '00000000000002',
      specialites: 'Plomberie', adresse: '12 avenue du Test, 37100 Tours',
      // Une date venue de la synchronisation SANS document derrière : c'est le
      // cas que l'écran doit dénoncer, et il faut pouvoir le voir en démo.
      attestation_vigilance_expire: day(120),
      actif: true, statut_relation: 'actif', updated_at: d(-1) },
    { id: 'st3', owner_id: 'u-mickael', d1_id: 9003, raison_sociale: 'Couverture du Val', contact_nom: 'Karim Lefèvre',
      telephone: '02 61 91 00 23', specialites: 'Couverture',
      actif: true, statut_relation: 'potentiel', updated_at: d(-1) },
    { id: 'st4', owner_id: 'u-mickael', d1_id: 9004, raison_sociale: 'Peinture Ancienne', contact_nom: 'Yves Roux',
      email: 'yves@example.com', specialites: 'Peinture',
      actif: false, statut_relation: 'actif', updated_at: d(-30) },
  ],
  // Les chantiers de l'espace RGD.
  //
  // ⚠ SANS EUX L'ÉCRAN EST VIDE EN DÉMO, donc inessayable : le statut et la
  // création s'y écrivent depuis le 25/09/2026 dans Supabase, et c'était le
  // dernier écran d'écriture de l'espace qu'on ne pouvait éprouver qu'en
  // production. ⚠ NOMS INVENTÉS, comme pour les sous-traitants : le dépôt est
  // public.
  //
  // ⚠ CHAQUE CHANTIER PORTE SON AFFAIRE, et c'est obligatoire : le filtre
  // `.filter(c => c.affaire)` écarte tout chantier dont le `deal_id` ne
  // retrouve pas son affaire, donc un chantier semé seul laisserait la liste
  // vide sans rien dire. Le `contact_id` compte lui aussi : c'est par lui que
  // l'écriture retrouve la fiche du prospect à faire avancer.
  //
  // Les quatre cas qui ne se lisent pas pareil à l'écran : une visite
  // technique (la première colonne de la pipeline), un devis présenté, un
  // chantier en cours, et un terminé — celui-là porte `date_passage_termine`,
  // qui doit DISPARAÎTRE si on le fait reculer.
  // ⚠ LA CORBEILLE (06/10/2026). Une seule ligne, et elle porte le cas le
  // moins évident : une suppression FORCÉE, qui a laissé un devis sans fiche.
  // Une corbeille semée vide montrerait un écran mort ; une ligne ordinaire ne
  // montrerait pas la pastille ambre de ce qui reste orphelin, qui est
  // précisément ce qu'on vient y lire.
  //
  // ⚠ `fiche` EST LA LIGNE ENTIÈRE, telle qu'elle était : c'est elle que la
  // restauration remet, avec son identifiant d'origine. Un résumé ne
  // suffirait pas — ce serait une trace, pas une corbeille.
  // Les dossiers SAV (13/10/2026) : un EN COURS, urgent, sur une fiche rangée
  // en « SAV », et un RÉSOLU sur une fiche revenue en « Chantier terminé » —
  // sans eux ni l'onglet ni son filtre « Résolus » ne s'essayaient.
  // Une grille de tarifs pour essayer les devis du CRM (29/10/2026).
  // ⚠ PRIX INVENTÉS : le dépôt est public, la vraie grille vit en base.
  rgd_tarifs: [
    { id: 'tf1', metier: 'electricite', categorie: 'Déplacement et main-d’œuvre', code: 'deplacement', ordre: 10, libelle: 'Déplacement', unite: 'forfait', prix_ht: 50, a_partir_de: false, variantes: [], ajoute_aussi: [], precision: null, actif: true },
    { id: 'tf2', metier: 'electricite', categorie: 'Déplacement et main-d’œuvre', code: 'main_oeuvre', ordre: 20, libelle: 'Main-d’œuvre', unite: 'heure', prix_ht: 40, a_partir_de: false, variantes: [], ajoute_aussi: [], precision: null, actif: true },
    { id: 'tf3', metier: 'electricite', categorie: 'Dépannage', code: 'diagnostic', ordre: 30, libelle: 'Recherche de panne', unite: 'forfait', prix_ht: 100, a_partir_de: true, variantes: [], ajoute_aussi: ['main_oeuvre'], precision: 'Forfait de base, plus la main-d’œuvre à l’heure', actif: true },
    { id: 'tf4', metier: 'electricite', categorie: 'Tableau et protections', code: 'tableau', ordre: 40, libelle: 'Tableau électrique', unite: 'forfait', prix_ht: 800, a_partir_de: true,
      variantes: [{ libelle: '1 rangée', prix_ht: 800 }, { libelle: '2 rangées', prix_ht: 950 }], ajoute_aussi: [], precision: null, actif: true },
    { id: 'tf5', metier: 'electricite', categorie: 'Mise en sécurité et rénovation', code: 'renovation', ordre: 50, libelle: 'Rénovation complète', unite: 'm2', prix_ht: 90, a_partir_de: false, variantes: [], ajoute_aussi: [], precision: null, actif: true },
  ],
  rgd_devis_crm: [],

  // ⚠ `rgd_reglages` MANQUAIT AU JEU D'ESSAI, et la démo mentait déjà sans
  // qu'on s'en aperçoive : l'écran Réglages y écrit, `db.insert` y fait un
  // `push` sur une table absente, et la démonstration tombait sur une table
  // introuvable là où la production enregistre sans rien dire. Constaté le
  // 02/11/2026 en posant la signature des factures.
  //
  // Les clés sont celles de la production, valeurs d'exemple.
  rgd_reglages: [
    { cle: 'costructor_clients_uniques', valeur: '34' },
  ],
  rgd_sav: [
    { id: 'sav1', fiche_id: 'rc10', contact_id: 'c16', owner_id: null, ouvert_le: day(-6),
      objet: 'Fuite sous l’évier de la cuisine refaite', urgence: 'urgente', statut: 'intervention',
      intervenant: 'rgd', intervention_le: day(2), intervention_heure: '09:00',
      prise_en_charge: 'rgd', cout: null, resolu_le: null,
      suivi: [{ le: d(-6), par: 'u-mickael', texte: 'Dossier ouvert' },
              { le: d(-5), par: 'u-mickael', texte: 'Le client a envoyé des photos, joint plomberie à reprendre' }],
      created_at: d(-6), updated_at: d(-5) },
    { id: 'sav2', fiche_id: 'rc8', contact_id: 'c2', chantier_id: 'rch9', owner_id: 'u-mickael', ouvert_le: day(-15),
      objet: 'Joint de douche qui noircit', urgence: 'normale', statut: 'resolu',
      intervenant: 'rgd', intervention_le: day(-10), prise_en_charge: 'rgd', cout: 45, resolu_le: day(-10),
      suivi: [{ le: d(-15), par: 'u-mickael', texte: 'Dossier ouvert' },
              { le: d(-10), par: 'u-mickael', texte: 'Statut : Intervention planifiée → Résolu' }],
      created_at: d(-15), updated_at: d(-10) },
  ],
  rgd_corbeille: [
    { id: 'corb1', source: 'clients', fiche_id: 'rc-supprimee', contact_id: 'c17',
      nom: 'Nadia Lemoine',
      fiche: { id: 'rc-supprimee', contact_id: 'c17', owner_id: 'u-mickael',
        statut: 'prospect', statut_suivi: 'devis_en_cours', source: 'site',
        notes: 'Devis envoyé, sans réponse depuis trois semaines.', maj: d(-2) },
      affaires: [], chantiers: [],
      orphelins: { devis: 1, paiements: 0, chantiers: 0, autres: 0 },
      forcee: true, contact_archive: true,
      supprime_le: d(-2), par: 'u-mickael', restauree_le: null, restauree_par: null },
  ],
  rgd_chantiers: [
    { id: 'rch1', deal_id: 'd1', contact_id: 'c1', reference: 'Rénovation appartement — Bernard',
      adresse: '12 rue Nationale', code_postal: '37000', ville: 'Tours',
      statut_d1: 'visite_technique', date_debut_prevue: day(1),
      // ⚠ LE LIEN VERS L'AGENDA EST CE QUI DONNE L'HEURE. Sans lui la colonne
      // « Rendez-vous » de l'onglet RDV n'affiche que la date — le cas de la
      // sixième visite en production. Les deux cas sont donc semés : celui-ci
      // avec son événement, `rch5` sans.
      source_event_id: 'demo-visite-bernard',
      created_at: d(-6), updated_at: d(-3) },
    // ⚠ CES DEUX VISITES SONT LÀ POUR LES DEUX CAS DE LA COLONNE « Rendez-vous »
    // de `#/rgd/clients`, et elles portent sur des fiches DÉJÀ dans l'onglet RDV
    // (`rc5` et `rc6`, nées d'un rendez-vous) — une visite sur une fiche qui a
    // déjà un devis ne s'y affiche pas, le devis l'emportant sur le rendez-vous.
    // `rch6` est liée à son événement : date ET heure. `rch5` ne l'est pas :
    // date seule, « heure inconnue » — l'état d'une visite sur six en production.
    // ⚠ UNE VISITE PASSÉE NE RESTE DANS L'ONGLET QUE SI L'AGENDA LA CONFIRME
    // (`visiteEnCours`) : d'où l'événement `demo-visite-garnier` posé le même
    // jour. Sans lui cette ligne disparaîtrait, et le cas « passé en tête du
    // tri chronologique » ne serait pas éprouvable.
    { id: 'rch7', deal_id: null, contact_id: 'c3', reference: 'Visite technique — Garnier',
      ville: 'Amboise', statut_d1: 'visite_technique', date_debut_prevue: day(-2),
      source_event_id: 'demo-visite-garnier', created_at: d(-40), updated_at: d(-3) },
    { id: 'rch8', deal_id: 'd-rdv', contact_id: 'c4', reference: 'Visite technique — Petit',
      ville: 'Tours', statut_d1: 'visite_technique', date_debut_prevue: day(21),
      source_event_id: 'demo-visite-petit',
      created_at: d(-1), updated_at: d(-1) },
    { id: 'rch5', deal_id: null, contact_id: 'c15', reference: 'Visite technique — Leclerc',
      ville: 'Tours', statut_d1: 'visite_technique', date_debut_prevue: day(3),
      created_at: d(-2), updated_at: d(-2) },
    { id: 'rch6', deal_id: null, contact_id: 'c14', reference: 'Visite technique — Dumas',
      ville: 'Tours', statut_d1: 'visite_technique', date_debut_prevue: day(2),
      source_event_id: 'demo-visite-dumas',
      created_at: d(-1), updated_at: d(-1) },
    { id: 'rch2', deal_id: 'd2', contact_id: 'c8', reference: 'Salle de bain — Fontaine',
      ville: 'Tours', statut_d1: 'devis_presente', montant_ht: 11500,
      created_at: d(-20), updated_at: d(-8) },
    { id: 'rch3', deal_id: 'd3', contact_id: 'c2', reference: 'Réaménagement maison — Haddad',
      ville: 'Joué-lès-Tours', statut_d1: 'en_cours', etat: 'en_cours',
      montant_ht: 42000, work_start_at: day(-40),
      created_at: d(-120), updated_at: d(-40) },
    { id: 'rch4', deal_id: 'd4', contact_id: 'c9', reference: 'Cuisine — Roux',
      ville: 'Tours', statut_d1: 'termine', etat: 'termine',
      date_passage_termine: d(-10), created_at: d(-2), updated_at: d(-10) },
    // Un chantier terminé AVEC sa fin de travaux : sans lui le filtre de période
    // de l'onglet « Chantier terminé » ne trouvait jamais rien à garder.
    { id: 'rch9', deal_id: 'd3', contact_id: 'c2', reference: 'Salle d’eau — Haddad',
      ville: 'Joué-lès-Tours', statut_d1: 'termine', etat: 'termine', montant_ht: 9800,
      work_end_at: day(-25), date_passage_termine: d(-20), created_at: d(-200), updated_at: d(-20) },
  ],
  // ⚠ L'AGENDA RELEVÉ, ABSENT DU JEU D'EXEMPLE JUSQU'AU 30/09/2026. Sans lui la
  // colonne « Rendez-vous » de `#/rgd/clients` n'affiche jamais d'heure, et le
  // bloc « Aujourd'hui » de la vue d'ensemble reste vide : les deux n'étaient
  // essayables qu'en production. Ce sont des rendez-vous INVENTÉS — le dépôt
  // est public.
  // ⚠ `google_id` est ce que le chantier désigne par `source_event_id` : c'est
  // le lien exact, celui que le relevé pose, et pas un rapprochement par nom.
  agenda_events: [
    // ⚠ DEUX RENDEZ-VOUS AUJOURD'HUI, SUR DEUX CALENDRIERS DIFFERENTS, et c'est
    // tout leur interet : l'un sur l'agenda d'entree — celui que la direction
    // regarde —, l'autre sur celui de Franck. La vue d'ensemble doit montrer
    // l'un a Mickael et l'autre a Franck, jamais les deux a l'un des deux.
    { id: 'rgd|demo-jour-commun|' + day(0), activity: 'rgd',
      calendar_id: 'demo-rgd@group.calendar.google.com', google_id: 'demo-jour-commun',
      title: 'Visite technique: M. Ferrand', location: 'Tours',
      starts_at: d(0, 9), ends_at: d(0, 10), all_day: false, day: day(0) },
    { id: 'rgd|demo-jour-franck|' + day(0), activity: 'rgd',
      calendar_id: 'demo-franck@group.calendar.google.com', google_id: 'demo-jour-franck',
      title: 'Depannage electrique: Mme Roux', location: 'Antibes',
      starts_at: d(0, 16), ends_at: d(0, 17), all_day: false, day: day(0) },
    // ⚠ UNE VISITE PASSÉE, ET ELLE N'EXISTE QUE PARCE QUE CET ÉVÉNEMENT EXISTE :
    // `visiteEnCours` ne garde un jour révolu que si l'agenda le confirme
    // (`joursDeVisite`). Sans cette ligne, le chantier `rch7` sortirait de
    // l'onglet et le tri chronologique n'aurait aucun passé à placer en tête.
    // ⚠ CELUI-CI DIT UNE RÈGLE QU'ON OUBLIE : dans la fenêtre relevée
    // (J-7 → J+30), c'est l'AGENDA qui tranche, pas le chantier. `rch8` est daté
    // de J+21 ; sans cet événement, `visiteEnCours` répond NON et la fiche
    // tombe en « sans date » — elle reste dans l'onglet par son `statut_suivi`,
    // mais le tri n'a rien à placer. Constaté en lisant l'ordre produit.
    // ⚠ CELUI-CI PORTE UNE DESCRIPTION, et c'est le seul du jeu : c'est la
    // forme REELLE d'un rendez-vous pris au telephone — Mickael pose le
    // numero et deux lignes sur le projet dans la description de l'evenement,
    // et c'est de la que la fiche tire son commentaire et son telephone.
    // Sans elle, le bloc « Commentaire » de la fiche n'etait essayable que
    // sur la production, dans son cas le plus courant.
    { id: 'rgd|demo-visite-petit|' + day(21), activity: 'rgd',
      calendar_id: 'demo-rgd@group.calendar.google.com', google_id: 'demo-visite-petit',
      title: 'Visite technique: M. Petit', location: 'Tours',
      description: 'coordonnée du client: 06 39 98 00 04\nProjet: rénovation d’une salle de bain',
      starts_at: d(21, 10), ends_at: d(21, 11), all_day: false, day: day(21) },
    { id: 'rgd|demo-visite-garnier|' + day(-2), activity: 'rgd',
      calendar_id: 'demo-rgd@group.calendar.google.com', google_id: 'demo-visite-garnier',
      title: 'Visite technique: Mme Garnier', location: 'Amboise',
      starts_at: d(-2, 11), ends_at: d(-2, 12), all_day: false, day: day(-2) },
    { id: 'rgd|demo-visite-bernard|' + day(1), activity: 'rgd',
      calendar_id: 'demo-rgd@group.calendar.google.com', google_id: 'demo-visite-bernard',
      title: 'Visite technique: Mme Bernard', location: '12 rue Nationale, Tours',
      starts_at: d(1, 14), ends_at: d(1, 15), all_day: false, day: day(1) },
    // ⚠ CELUI-CI EST POSÉ SANS LIEN SUR LE CHANTIER, et c'est le second cas à
    // éprouver : la visite tient (l'agenda porte bien un rendez-vous ce
    // jour-là, donc `joursDeVisite` la confirme) mais aucun `source_event_id`
    // ne la relie, donc l'heure reste inconnue. C'est l'état d'une visite sur
    // six en production.
    { id: 'rgd|demo-visite-leclerc|' + day(3), activity: 'rgd',
      calendar_id: 'demo-rgd@group.calendar.google.com', google_id: 'demo-visite-leclerc',
      title: 'Visite technique: M. Leclerc', location: 'Tours',
      starts_at: d(3, 9), ends_at: d(3, 10), all_day: false, day: day(3) },
    { id: 'rgd|demo-visite-dumas|' + day(2), activity: 'rgd',
      calendar_id: 'demo-rgd@group.calendar.google.com', google_id: 'demo-visite-dumas',
      title: 'Visite technique: M. Dumas', location: 'Saint-Cyr-sur-Loire',
      starts_at: d(2, 16), ends_at: d(2, 17), all_day: false, day: day(2) },
    { id: 'rgd|demo-point-chantier|' + day(0), activity: 'rgd',
      calendar_id: 'demo-rgd@group.calendar.google.com', google_id: 'demo-point-chantier',
      title: 'Point chantier Haddad', location: 'Joué-lès-Tours',
      starts_at: d(0, 10), ends_at: d(0, 11), all_day: false, day: day(0) },
  ],
  // Les devis de l'espace RGD.
  //
  // ⚠ SANS EUX L'ÉCRAN `#/rgd/devis` EST VIDE EN DÉMO, donc « Marquer signé »
  // n'était essayable qu'en production — et c'est précisément le geste porté
  // dans le CRM le 25/09/2026. Quatre lignes pour les quatre cas que l'écran
  // distingue : un brouillon, un envoyé (le seul sur lequel le bouton a un
  // sens à deux reprises), un déjà signé (le bouton doit y DISPARAÎTRE) et un
  // refusé. ⚠ Numéros et objets inventés : le dépôt est public.
  // ⚠ UN DEVIS SE RATTACHE À UNE PERSONNE **OU** À UNE ENTREPRISE, jamais
  // seulement par son affaire : l'écran de synchronisation alerte sur les
  // devis qui n'ont ni l'un ni l'autre, et sans ces deux colonnes la démo
  // criait cette alerte sur ses quatre devis. Le troisième porte une
  // `organisation_id` parce que c'est le cas réel le plus fréquent en
  // production — SCI et sociétés — et celui qui avait fait lire l'alerte de
  // travers le 28/09/2026.
  rgd_devis: [
    { id: 'rdv1', deal_id: 'd1', contact_id: 'c1', numero: 'DEV-2026-201',
      objet: 'Rénovation appartement — lot peinture',
      montant_ht: 9800, montant_ttc: 11760, statut: 'brouillon',
      date_creation: day(-3) },
    { id: 'rdv2', deal_id: 'd2', contact_id: 'c8', numero: 'DEV-2026-118',
      objet: 'Salle de bain complète',
      montant_ht: 11500, montant_ttc: 13800, statut: 'envoye',
      date_creation: day(-20), date_envoi: day(-8) },
    { id: 'rdv3', deal_id: 'd3', organisation_id: 'o4', numero: 'DEV-2026-097',
      objet: 'Réaménagement maison',
      montant_ht: 42000, montant_ttc: 50400, statut: 'signe',
      date_creation: day(-120), date_envoi: day(-95), date_signature: day(-80) },
    { id: 'rdv4', deal_id: 'd4', contact_id: 'c9', numero: 'DEV-2026-205',
      objet: 'Cuisine équipée',
      montant_ht: 15200, montant_ttc: 18240, statut: 'refuse',
      date_creation: day(-15), date_envoi: day(-12) },
  ],

  // Les relances parties toutes seules sur le devis en attente (`rdv2`, envoyé
  // il y a huit jours). ⚠ DEUX RANGS, PAS TROIS : à J+8 le troisième n'est pas
  // dû, et l'inventer montrerait un calendrier que la tâche ne produit jamais.
  // Une démo qui ment sur le rythme est pire qu'une démo vide.
  rgd_envois_auto: [
    { id: 'rea1', nature: 'relance_devis', rang: 1, devis_id: 'rdv2',
      canal: 'email', statut: 'envoye', envoye_le: d(-5) },
    { id: 'rea2', nature: 'relance_devis', rang: 2, devis_id: 'rdv2',
      canal: 'email', statut: 'envoye', envoye_le: d(0) },

    // La confirmation partie pour la visite Dumas (`rch6`, dans deux jours).
    //
    // ⚠ ELLE PORTE SUR UNE VISITE QUI S'AFFICHE DANS L'ONGLET « RDV », et ce
    // n'est pas un détail : la première version la posait sur `rch1`, dont la
    // fiche a un devis et vit donc dans l'onglet « Devis en cours ». La trace
    // existait, la cellule fonctionnait, et l'écran ne montrait rien — un essai
    // qui vérifie la mauvaise ligne ne vérifie rien.
    //
    // ⚠ UNE SEULE TRACE, ET C'EST VOULU : les autres visites restent sans, ce
    // qui montre les deux autres états — « SMS à venir » pour une visite future,
    // « pas de SMS » pour une visite déjà passée. Les trois se voient d'un coup.
    { id: 'rea3', nature: 'confirmation_rdv', chantier_id: 'rch6',
      canal: 'sms', statut: 'envoye', envoye_le: d(0) },
  ],

  // Une seule pièce déposée, chez le premier : assez pour voir la pastille
  // verte, le téléchargement et la relance qui ne réclame que ce qui manque.
  rgd_st_pieces: [
    { id: 'stp1', sous_traitant_id: 'st1', type: 'vigilance',
      chemin: 'st1/vigilance.pdf', nom_fichier: 'vigilance-demo.pdf',
      taille_octets: 12345, expire_le: day(90), deposee_le: d(-5) },
  ],

  // ⚠ LA DÉMO N'AVAIT AUCUNE FICHE RGD, ET ÇA A COÛTÉ UN ÉCRAN BLANC.
  // Le 24/09/2026, `ficheDe` a été sortie de `render` en laissant trois
  // fonctions derrière elle. Le défaut ne pouvait se voir qu'en ouvrant une
  // fiche — donc jamais en démo, puisqu'il n'y en avait pas une seule. Il est
  // parti en production et c'est Mickael qui l'a trouvé. Un jeu d'essai qui ne
  // couvre pas un écran ne le teste pas : il donne seulement l'impression de
  // l'avoir testé.
  //
  // Les cinq premières couvrent les cinq statuts de « Nouvelle demande », qui
  // est le seul onglet de la frise à en réunir plusieurs — et donc le seul qui
  // porte un filtre de statut. Les provenances sont volontairement croisées :
  // c'est ce qui permet de vérifier que les deux menus comptent l'un sur
  // l'autre au lieu de s'ignorer.
  //
  // `source` n'est pas décoratif : une fiche n'entre dans la frise que si elle
  // vient d'une prospection (`estProspectParSource`). Sans lui, ces lignes
  // seraient invisibles et la démo serait à nouveau vide sans le dire.
  // ⚠ DEUX FICHES PORTENT UN `d1_id` (rc4 et rd1), et ce n'est pas du décor.
  // En production, les 192 fiches en ont un : elles viennent de l'application
  // RGD, et les supprimer exige une PIERRE TOMBALE, sans quoi la
  // synchronisation les ramènerait au passage suivant. Sans une seule fiche de
  // ce genre, la démo ne montrait que le cas facile — la fiche née ici, qui
  // n'a rien à empêcher de revenir — et la moitié du geste ne s'essayait qu'en
  // production. Les valeurs sont hors des plages réelles pour qu'on ne les
  // prenne pas pour de vraies lignes. ⚠ Elles n'ont ni devis ni chantier : une
  // fiche qui en porte est refusée à la suppression AVANT même la question, et
  // la pierre tombale ne se serait jamais essayée.
  rgd_clients: [
    { id: 'rc1', owner_id: 'u-charge', contact_id: 'c1', statut: 'prospect', statut_suivi: 'nouveau_prospect',
      source: 'meta_ads', meta_received_at: d(-6), meta_type_projet: 'Rénovation complète',
      meta_budget: '30 000 €', notes: '', maj: d(-6) },
    // Trois dossiers portent des dates de relance : sans elles la colonne
    // « Derniere relance » est vide de haut en bas, et ni l'ambre des deux
    // semaines ni la ligne des relances precedentes ne s'essaient en demo.
    // ⚠ CETTE FICHE PORTE LES CHAMPS DU PROJET, les autres non — et c'est
    // volontaire : une tâche dont le projet est renseigné et une autre où il
    // manque doivent toutes deux s'essayer. Sans celle-ci, le bloc « ce que la
    // tâche concerne » ne montrait jamais sa ligne « projet ».
    { id: 'rc2', owner_id: 'u-charge', contact_id: 'c9', statut: 'prospect', statut_suivi: 'relance_1',
      type_bien: 'Appartement', types_travaux: ['Salle de bain', 'Plomberie'],
      budget_annonce: 'De 10 000 à 20 000 €', ville_chantier: 'Chantilly (60)',
      adresse_chantier: '12 rue des Lilas',
      relance_1_le: day(-3),
      source: 'meta_ads', meta_received_at: d(-2), meta_type_projet: 'Isolation',
      notes: 'Message laissé sur répondeur.', maj: d(-1) },
    { id: 'rc3', owner_id: 'u-mickael', contact_id: 'c12', statut: 'prospect', statut_suivi: 'relance_2',
      relance_1_le: day(-26), relance_2_le: day(-5),
      source: 'Formulaire site', notes: '', maj: d(-4) },
    { id: 'rc4', owner_id: 'u-mickael', contact_id: 'c13', d1_id: 7001, statut: 'prospect', statut_suivi: 'relance_3',
      relance_1_le: day(-45), relance_2_le: day(-31), relance_3_le: day(-22),
      source: 'manuel', notes: 'Ne répond plus depuis trois semaines.', maj: d(-9) },
    // ⚠ CES TROIS FICHES ÉPROUVENT LE TRI DE L'ONGLET « RDV » (02/10/2026), et
    // elles sont construites pour le DISTINGUER du tri par date de réception :
    // avec deux dossiers déjà dans le bon ordre, un tri juste et un tri faux
    // rendent la même liste, et le contrôle ne prouve rien.
    //   `rc13` — reçue il y a longtemps, visite DEMAIN : elle doit remonter en
    //            tête alors que l'ancien tri la mettait en bas ;
    //   `rc14` — reçue hier, visite dans trois semaines : l'inverse ;
    //   `rc15` — reçue hier, AUCUNE visite connue : elle doit finir dernière,
    //            jamais première.
    { id: 'rc13', owner_id: 'u-mickael', contact_id: 'c3', statut: 'qualifie', statut_suivi: 'rdv_planifie',
      source: 'manuel', notes: 'Visite avancée à la demande du client.', maj: d(-40) },
    // ⚠ SANS NOTE PROPRE, VOLONTAIREMENT : son commentaire vient de la
    // description du rendez-vous. C'est le cas le plus courant en production
    // et le seul qui montre le champ « repris du rendez-vous ».
    { id: 'rc14', owner_id: 'u-mickael', contact_id: 'c4', statut: 'qualifie', statut_suivi: 'rdv_planifie',
      source: 'site', notes: null, maj: d(-1) },
    { id: 'rc15', owner_id: 'u-mickael', contact_id: 'c11', statut: 'qualifie', statut_suivi: 'rdv_planifie',
      source: 'manuel', notes: 'Rendez-vous à caler, aucune date posée.', maj: d(-1) },
    { id: 'rc5', owner_id: 'u-mickael', contact_id: 'c14', statut: 'qualifie', statut_suivi: 'rdv_planifie',
      source: 'google_calendar', notes: 'Fiche créée depuis le rendez-vous.', maj: d(-1) },
    // Deux étapes plus loin, pour vérifier qu'aucun filtre de statut
    // n'apparaît là où l'onglet est déjà le statut.
    { id: 'rc6', owner_id: 'u-mickael', contact_id: 'c15', statut: 'qualifie', statut_suivi: 'rdv_planifie',
      source: 'google_calendar', notes: '', maj: d(-1) },
    { id: 'rc7', owner_id: 'u-mickael', contact_id: 'c8', statut: 'client', statut_suivi: 'devis_envoye',
      source: 'manuel', notes: '', maj: d(-8) },
    // ⚠ LES DEUX FICHES « DEVIS EN COURS » ALIMENTENT LA TO DO LIST (06/10/2026).
    // Le tableau en colonnes montre dans la colonne RGD Renova ce qui est arrêté à
    // cette étape ; sans elles l'encadré « Dossiers en attente » restait vide en
    // démo, et son seul essai possible était la production. L'une est un
    // particulier, l'autre une organisation : le nom se lit sur deux tables, et
    // l'écart ne se serait vu que sur un genre de fiche.
    { id: 'rc16', owner_id: 'u-mickael', contact_id: 'c13', statut: 'prospect', statut_suivi: 'devis_en_cours',
      source: 'manuel', notes: 'Chiffrage en cours, devis à envoyer.', maj: d(-5) },
    { id: 'rc17', owner_id: 'u-charge', organisation_id: 'o6', statut: 'prospect', statut_suivi: 'devis_en_cours',
      source: 'site', notes: '', maj: d(-2) },

    // ⚠ CELLES-CI PORTENT UN `costructor_id`, ET C'EST CE QUI LES FAIT ENTRER
    // DANS « TOUS LES CONTACTS ». L'annuaire ne montre que les fiches connues
    // de Costructor (`fiches.filter(f => f.costructor_id)`) : sans cette clef,
    // l'onglet restait a zero en demo et son tri comme sa colonne de nom ne
    // pouvaient pas s'y verifier.
    //
    // Les trois couvrent les trois formes que la colonne doit savoir ecrire :
    // un particulier avec nom et prenom, un professionnel qui n'a qu'une
    // raison sociale, et une personne sans nom de famille.
    { id: 'rc8', owner_id: 'u-mickael', contact_id: 'c2', costructor_id: 'cli_demo_01', statut: 'client',
      statut_suivi: 'chantier_termine', source: 'costructor', notes: '', maj: d(-40) },
    { id: 'rc9', organisation_id: 'o4', costructor_id: 'cli_demo_02', statut: 'client',
      statut_suivi: 'chantier_en_cours', source: 'costructor', notes: '', maj: d(-12) },
    { id: 'rc10', contact_id: 'c16', costructor_id: 'cli_demo_03', statut: 'client',
      statut_suivi: 'sav', source: 'costructor', notes: '', maj: d(-150) },
    // ⚠ LES TROIS NATURES DE L'ANNUAIRE, et pas une seule repetee. Le menu de
    // statut ne s'affiche que s'il y a un choix a faire : avec trois fiches
    // toutes « client », il disparaissait et la regle n'etait pas verifiable.
    // La production en porte trois — prospect, client, partenaire — et c'est ce
    // que la demo doit reproduire.
    { id: 'rc11', contact_id: 'c7', costructor_id: 'cli_demo_04', statut: 'prospect',
      statut_suivi: 'devis_envoye', source: 'costructor', notes: '', maj: d(-20) },
    { id: 'rc12', organisation_id: 'o1', costructor_id: 'cli_demo_05', statut: 'partenaire',
      statut_suivi: 'nouveau_prospect', source: 'costructor', notes: '', maj: d(-12) },
  ],

  // Les demandes du formulaire du site — une table à part des fiches.
  //
  // ⚠ LA DEUXIÈME PORTE `rejetee`, ET C'EST TOUT SON INTÉRÊT. Ce statut existe
  // en base mais pas dans le vocabulaire des sept étapes. Sans un exemple ici,
  // le cas ne se reproduit que sur la production : la valeur retombe dans
  // « Nouvelle demande », le menu de saisie n'a aucune option qui corresponde
  // et affiche silencieusement la première, et le filtre de statut la fait
  // apparaître comme une étape à part entière. Signalé par Mickael le
  // 24/09/2026. Elle se lit désormais « nouveau prospect » ; cette ligne est là
  // pour que la prochaine régression se voie sans ouvrir la production.
  rgd_demandes: [
    // ⚠ CETTE DEMANDE PORTE UN `contact_id`, les autres non. C'est le cas réel
    // d'une demande du site reprise dans l'annuaire — et le seul par lequel une
    // tâche peut remonter jusqu'à elle. Sans lui, le bouton « Ouvrir la fiche »
    // d'un rappel ne s'essayait que sur une fiche client, jamais sur une
    // demande : les deux n'ont ni les mêmes colonnes ni la même étape.
    { id: 'rd1', owner_id: 'u-charge', d1_id: 7101, contact_id: 'c12', prenom: 'Camille', nom: 'Vasseur', email: 'camille.vasseur@example.com',
      telephone: '06 39 98 00 21', ville: 'Tours', code_postal: '37000',
      adresse: '4 rue des Tanneurs', types_travaux: '["Isolation","Menuiseries"]',
      budget: '15 000 €', statut: 'nouveau_prospect', date_demande: d(-5),
      commentaire_admin: '' },
    { id: 'rd2', prenom: 'Bruno', nom: 'Tessier', email: 'bruno.tessier@example.com',
      telephone: '06 39 98 00 22', ville: 'Amboise', code_postal: '37400',
      types_travaux: 'Véranda', statut: 'rejetee', date_demande: d(-160),
      commentaire_admin: 'Hors zone d’intervention.' },
  ],
};
