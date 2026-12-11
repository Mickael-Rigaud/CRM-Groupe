// Couche données : un cache mémoire alimenté soit par le navigateur (mode démo),
// soit par Supabase (production). Les pages lisent le cache ; les écritures
// passent par l'adaptateur puis mettent le cache à jour.
import { CONFIG } from '../config.js';
// ⚠ LE JEU DE DÉMONSTRATION N'EST PLUS IMPORTÉ EN TÊTE (05/11/2026). Il pese
// 108 Ko et ne sert QU'EN MODE DÉMONSTRATION, c'est-à-dire jamais chez
// Élodie, Mickael ni les chefs de chantier : il partait pourtant dans chaque
// chargement. Il arrive maintenant au moment où l'adaptateur local s'en sert,
// et lui seul s'en sert.
import { estUnRendezVousRgd } from './schema.js';
import { SEED_SITE, deplierSite } from './seed-site.js';

export const TABLES = ['profiles', 'organisations', 'contacts', 'deals', 'activities', 'events', 'settings',
  // module Patrimoine
  'properties', 'units', 'loans', 'leases', 'rent_payments', 'expenses',
  // gestion locative : la base des professionnels (24/11/2026), droits = has_rental()
  'locatif_pros',
  // module Vivier courtiers
  'broker_profiles',
  // ⚠ L'ÉCRAN MENTORING, ET SES DEUX POPULATIONS QUI NE SE MÉLANGENT PAS
  // (30/11/2026). `courtage_candidatures` porte les courtiers qui DEMANDENT à
  // rejoindre — entrant, quelques lignes. `courtage_membres` porte ceux qui y
  // sont déjà, et son `parrain_id` dessine l'organisation dont le barème de
  // Pretto Galaxie calcule les niveaux. Ni l'une ni l'autre n'est
  // `broker_profiles` : celui-là est la prospection SORTANTE, 742 profils
  // froids où trois demandes auraient disparu. Direction seule, les deux : le
  // classement dit ce que chaque membre rapporte.
  'courtage_candidatures', 'courtage_membres',
  // documents (pièces jointes)
  'documents',
  // espace BTP Expertise : référentiels internes
  'dtu_sheets', 'mail_templates',
  // chiffres poussés par les outils externes (tableau de bord RGD Renova)
  'structure_stats',
  // réseau de chargés d'affaires de BTP Expertise
  'btp_charges_affaires',
  // vivier Experts & AMO de BTP Expertise (recrutement de l'équipe terrain)
  'btp_vivier', 'btp_vivier_evenements',
  // Atlas visuel des pathologies : l'index des 50 fiches et les 12 signaux
  // d'alerte. ⚠ Le CONTENU n'est pas dans le dépôt — produit sous licence,
  // importé à la main ; les planches vivent dans le seau PRIVÉ `btp-atlas`.
  'btp_atlas_fiches', 'btp_signaux_alerte', 'btp_visites_guidees',
  // La check-list de visite : le REFERENTIEL (zones et points, le meme pour
  // tous) et le RELEVE (ce qui a ete constate chez un client, ce jour-la).
  // ⚠ Les deux ne se melangent pas : corriger un libelle de point ne doit
  // jamais reecrire un constat d'expert.
  'btp_checklist_zones', 'btp_checklist_points',
  'btp_releves', 'btp_releve_reponses',
  // Le RAPPORT de visite. ⚠ Il ne recopie AUCUN désordre : ses lignes pointent
  // les réponses du relève et n'ajoutent que ce que la check-list ne pouvait pas
  // savoir — la priorité, la préconisation, la fiche retenue. Deux copies
  // auraient divergé dès la première correction, et c'est le document SIGNÉ qui
  // aurait fini par mentir.
  'btp_rapports', 'btp_rapport_lignes',
  // Le suivi d'une mission AMO. ⚠ Il se rattache a l'AFFAIRE et non a une
  // visite : une mission est une duree de plusieurs mois, pas un moment. Son
  // referentiel (38 points, 6 phases) vit dans le depot du front et non en
  // base — il est ecrit pour le cabinet, rien a proteger.
  'btp_amo_suivi',
  // Le rapport de suivi d'une mission AMO. ⚠ Il ne porte QUE ce qui s'ecrit :
  // l'avancement des phases, les vigilances et les points de frontiere restent
  // dans `btp_amo_suivi`, dates et signes. Un seul rapport par mission — il se
  // reedite a chaque jalon, il ne se duplique pas.
  'btp_amo_rapports',
  // ⚠ `btp_amo_visites` ET `btp_amo_observations` NE SONT PLUS CHARGEES depuis
  // le 11/12/2026 : l'ecran des comptes rendus de visite a ete retire et plus
  // personne ne les lit. Les tables restent en base, intactes, avec le seau de
  // photos `btp-amo-visites` : les remettre ici suffirait a les relire.
  // La reception et ses reserves. ⚠ UNE RESERVE VIT APRES LE DOCUMENT :
  // elle se leve des semaines plus tard, et c'est ce suivi qui la separe
  // d'une observation de visite, qui ne bouge plus une fois ecrite.
  'btp_amo_receptions', 'btp_amo_reserves',
  // espace RGD Renova : le relevé déposé toutes les 30 min par son worker.
  // Cloudflare D1 reste la source ; ces tables en sont le reflet, personne
  // n'y écrit depuis le CRM tant que la migration n'est pas terminée.
  'rgd_chantiers', 'rgd_devis', 'rgd_paiements', 'rgd_demandes',
  'rgd_sous_traitants', 'rgd_missions', 'rgd_st_paiements', 'rgd_st_commissions',
  // ⚠ `rgd_st_pieces` n'est PAS un reflet : c'est du Supabase pur, écrit par le
  // CRM et par personne d'autre. Le relevé ne l'envoie pas et ne l'écrasera pas.
  'rgd_st_pieces',
  // La trace des relances de devis parties toutes seules (14/10/2026). Du
  // Supabase pur lui aussi : c'est la tâche `rgd-envois-auto` qui l'écrit, et
  // elle seule. ⚠ C'EST LA SEULE TRACE QUI FASSE FOI : Costructor enregistre
  // bien nos envois, mais les étiquette « Devis envoyé » comme le premier, et
  // son API ne permet pas de les en distinguer — mesuré.
  'rgd_envois_auto',
  // Les trouvailles de la veille du lundi (`veille-sous-traitants`). La
  // direction seule les lit : pour les autres, la table revient vide.
  'rgd_st_veille',
  // Le calendrier des contenus des réseaux sociaux (RGD et BTP), direction seule.
  'communication_contenus',
  // Les statistiques relevées chaque matin (direction seule, lecture seule).
  'communication_stats_jour', 'communication_stats_posts', 'communication_stats_periode',
  // Les campagnes Meta Ads (22/10/2026), relevées par l'Edge Function `meta-ads`.
  'meta_ads_campagnes', 'meta_ads_jour', 'meta_ads_periode',
  // ⚠ `tiktok_raccordement` EST UNE VUE, PAS LA TABLE : celle-ci porte les
  // jetons et n'a aucune policy — rien n'en sort côté navigateur. La vue ne dit
  // que quel compte est raccordé, depuis quand et jusqu'à quand, et elle ne
  // rend rien à qui n'est pas direction.
  'tiktok_raccordement',
  // Le compteur d'audience des sites, sans cookie (direction seule).
  'site_stats_jour',
  // Google Analytics et Search Console, en totaux de période (direction seule).
  'site_google_periode',
  // ⚠ `rgd_apports` non plus n'est pas un reflet : les apports d'affaires d'un
  // partenaire se saisissent dans le CRM, et depuis le 25/09/2026 `rgd_apporteurs`
  // a rejoint ce cas — le relevé ignore désormais sa charge.
  // ⚠ `dtu_revisions` est le JOURNAL de la veille DTU : une ligne par réécriture
  // automatique, avec le contenu précédent. C'est lui qui rend la publication
  // sans relecture réversible — sans lui, une mauvaise passe effacerait un
  // travail de rédaction qui n'existe nulle part ailleurs.
  'dtu_revisions',
  'rgd_apports',
  // ⚠ `rgd_apports_sortants` est le SENS INVERSE : les affaires que RGD
  // apporte à un partenaire. Saisie dans le CRM elle aussi, et jamais relevée.
  'rgd_apports_sortants',
  // Les dossiers SAV (13/10/2026), saisis dans le CRM.
  'rgd_sav',
  // La grille des tarifs (lecture RGD, écriture direction) et les devis faits
  // dans le CRM (29/10/2026). Nés ici, jamais relevés : rien ne les réécrit.
  'rgd_tarifs', 'rgd_devis_crm',
  // Le planning des chantiers et ses listes matériaux / outils (10/11/2026).
  // Direction seule, nés dans le CRM, jamais relevés.
  'rgd_planning', 'rgd_planning_lignes',
  // Les cahiers des charges des chantiers (11/11/2026) : direction, et lecture
  // par la personne avec qui le chantier est partagé.
  'rgd_cahiers',
  // Les photos du NAS (12/11/2026) : les demandes que le CRM dépose et que le
  // programme `crm-photos-nas` du NAS traite, et la liste de ses dossiers.
  'rgd_nas_photos', 'rgd_nas_dossiers',
  // Les bons d'attachement (02/11/2026). ⚠ TABLE À PART, ET PAS QUATRE
  // COLONNES DE LA FACTURE : un bon peut exister SANS facture, et il ne
  // porte aucun montant — dans la table des factures, il aurait fini un
  // jour dans un total d'argent.
  'rgd_bons',
  // Les inspirations ajoutées dans le CRM (14/10/2026), à côté des réalisations
  // du site : elles n'y partent jamais. Direction seule.
  'rgd_inspirations',
  // Les cartes « dossier en attente » qu'une personne a retirées de SA to do
  // (14/10/2026). Chacun ne lit que les siennes.
  'todo_dossiers_masques',
  'rgd_apporteurs', 'rgd_fournitures', 'rgd_realisations', 'rgd_carrousel',
  // ⚠ `rgd_corbeille` est la seule table du CRM qui porte des lignes MORTES :
  // le contenu des fiches supprimées, pour pouvoir les remettre. Sa policy ne
  // la rend qu'à la direction, donc un chargé d'affaires la charge vide.
  'rgd_corbeille',
  // ⚠ ET LA CORBEILLE DES FACTURES (11/11/2026), une table à part et pas une
  // colonne de plus dans `rgd_corbeille` : celle-là est taillée pour une fiche
  // client — `fiche_id` y est `not null`, elle porte les affaires et les
  // chantiers. Une facture n'a rien de tout ça, et elle emporte autre chose :
  // son bon d'attachement et son numéro.
  'rgd_factures_corbeille',
  'rgd_reglages', 'rgd_clients', 'rgd_costructor_etat',
  'rgd_costructor_journal', 'rgd_costructor_ignores',
  // messagerie interne (canaux par structure + conversations privées)
  'conversations', 'conversation_members', 'conversation_sujets', 'messages', 'message_reads',
  // agenda du groupe : le reflet des rendez-vous Google, recopié par la direction
  'agenda_events',
  // ⚠ QUEL AGENDA GOOGLE APPARTIENT À QUI. Lecture seule pour tout le monde
  // (`select` accordé à `authenticated`, aucune policy d'écriture) : seule la
  // fonction qui crée réellement le calendrier y écrit, en `service_role`.
  // Sans elle, `scope.voitAgenda` ne saurait rien et l'agenda resterait
  // commun à la structure. Une table absente ne casse rien : `load` se
  // contente d'un avertissement et `db.t` rend un tableau vide.
  'agendas_personnels',
  // ⚠ LES AFFAIRES BTP JETÉES, avec tout ce que leur suppression aurait
  // détruit en cascade. Lecture seule (`select` à `authenticated`, aucune
  // policy d'écriture) : seules les trois fonctions `security definer` y
  // écrivent. Une table absente ne casse rien, `db.t` rend un tableau vide.
  'btp_corbeille'];
const LS_FILES = 'crm_local_files';
const LS_KEY = 'crm_local_v1';
const LS_USER = 'crm_local_user';
const LS_SITE = 'crm_local_site_v1';

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now());

// ⚠ DOUBLE DE `rgd_chantier_traduction` EN BASE, pour le mode démo. Les dix
// statuts de chantier vers l'étape et le statut de l'affaire. La traduction
// est LOSSY — `relance_1` et `relance_2` donnent la même étape —, c'est
// précisément pourquoi `rgd_chantiers.statut_d1` porte le brut à côté.
const TRADUCTION_CHANTIER = {
  en_preparation:   { etape: 'lead',          statut: 'open' },
  visite_technique: { etape: 'visite',        statut: 'open' },
  devis_en_cours:   { etape: 'devis_encours', statut: 'open' },
  devis_presente:   { etape: 'devis_envoye',  statut: 'open' },
  relance_1:        { etape: 'nego',          statut: 'open' },
  relance_2:        { etape: 'nego',          statut: 'open' },
  devis_signe:      { etape: 'nego',          statut: 'won'  },
  demarrage:        { etape: 'nego',          statut: 'won'  },
  en_cours:         { etape: 'nego',          statut: 'won'  },
  termine:          { etape: 'nego',          statut: 'won'  },
};

// Les tables qui ne sont pas clées sur `id`.
//
// C'était un ternaire (`table === 'settings' ? 'key' : 'id'`), ce qui allait
// tant qu'il n'y avait qu'une exception. `rgd_reglages` est la deuxième — clée
// sur `cle` — et une troisième viendra avec la suite de la bascule. Une carte
// se lit ; un ternaire imbriqué se relit trois fois.
//
// ⚠ Les DEUX adaptateurs la lisent. Les faire diverger donnerait un mode démo
// qui marche là où la production échoue, ou l'inverse — et ce genre d'écart ne
// se voit qu'en production.
//
// Déclarée AVANT les deux adaptateurs, et pas entre eux : un `const` utilisé
// plus haut que sa déclaration marche tant que l'usage est dans une fonction,
// et casse le jour où quelqu'un le sort de la fonction. Autant ne pas laisser
// le piège en place.
// La clé sous laquelle un chargement range les tables qu'il n'a PAS pu lire.
// Un symbole, pour qu'elle ne puisse pas se confondre avec un nom de table ni
// voyager dans une copie JSON.
export const ECHECS = Symbol('tables en échec');

const CLE_PRIMAIRE = {
  settings: 'key',
  rgd_reglages: 'cle',
};

// ---------- Adaptateur local (démo) ----------
// Les tables dont une ligne suffit a retenir une affaire. Memes noms, meme ordre
// que dans la fonction SQL.
const PORTEURS_AFFAIRE = [
  'rgd_devis', 'rgd_paiements', 'rgd_fournitures', 'rgd_missions',
  'rgd_st_paiements', 'rgd_st_commissions', 'henrri_documents',
];

// Celles qui comptent dans « autres » quand on dit ce qui restera sans fiche :
// les mêmes, moins les devis et les paiements, qui sont nommés à part parce
// qu'ils portent de l'argent qu'on lit dans les totaux.
const PORTEURS_AUTRES = [
  'rgd_fournitures', 'rgd_missions', 'rgd_st_paiements',
  'rgd_st_commissions', 'henrri_documents',
];

const localAdapter = {
  name: 'local',
  data: null,
  async load() {
    const { SEED, SEED_USERS } = await import('./seed.js');
    try { this.data = JSON.parse(localStorage.getItem(LS_KEY)); } catch { this.data = null; }
    if (!this.data) {
      this.data = { profiles: structuredClone(SEED_USERS), ...structuredClone(SEED) };
      this.save();
    } else {
      // Nouvelles tables ajoutées après une première utilisation : on complète avec l'exemple
      let changed = false;
      for (const t of TABLES) if (!this.data[t]) { this.data[t] = structuredClone(SEED[t] || []); changed = true; }
      for (const u of this.data.profiles) { const su = SEED_USERS.find(x => x.id === u.id); if (su && u.patrimony_access === undefined) { u.patrimony_access = su.patrimony_access; changed = true; } }
      if (changed) this.save();
    }
    return structuredClone(this.data);
  },
  save() { try { localStorage.setItem(LS_KEY, JSON.stringify(this.data)); } catch { /* quota */ } },
  async insert(table, row) {
    const r = { ...row, id: row.id || uid(), created_at: row.created_at || new Date().toISOString() };
    this.data[table].push(r); this.save(); return structuredClone(r);
  },
  async update(table, id, patch) {
    const col = CLE_PRIMAIRE[table] || 'id';
    const i = this.data[table].findIndex(r => r[col] === id);
    if (i < 0) throw new Error('Introuvable');
    this.data[table][i] = { ...this.data[table][i], ...patch, updated_at: new Date().toISOString() };
    this.save(); return structuredClone(this.data[table][i]);
  },
  async remove(table, id) {
    const col = CLE_PRIMAIRE[table] || 'id';
    this.data[table] = this.data[table].filter(r => r[col] !== id); this.save();
  },
  reset() {
    localStorage.removeItem(LS_KEY); localStorage.removeItem(LS_USER);
    localStorage.removeItem(LS_FILES); localStorage.removeItem(LS_SITE);
  },

  // Les deux documents du site RGD Renova (réalisations, carrousel), rangés à
  // part de `crm_local_v1` : ce ne sont pas des tables, et les mêler au cache
  // des tables les ferait recharger comme telles.
  docsSite() {
    try { const d = JSON.parse(localStorage.getItem(LS_SITE)); if (d) return d; } catch { /* illisible */ }
    return structuredClone(SEED_SITE);
  },
  ecrireDocsSite(d) { try { localStorage.setItem(LS_SITE, JSON.stringify(d)); } catch { /* quota */ } },

  // ⚠ MODE DÉMO : LES FONCTIONS DE LA BASE SONT REJOUÉES ICI, PAS IGNORÉES.
  // Celles qui reçoivent des données de l'extérieur (`push_agenda`,
  // `push_structure_stats`) n'ont rien à faire dans le navigateur et restent
  // inconnues. Mais les trois du SITE sont appelées PAR UN ÉCRAN : sans elles,
  // l'atelier des réalisations — le seul endroit du CRM dont l'écriture sort
  // vers le public — ne pouvait s'essayer qu'en production, sur le site d'une
  // entreprise en activité. On rejoue donc leur effet : même document remplacé
  // en entier, même unique niveau de retour arrière, même dépliage du reflet.
  async rpc(nom, args = {}) {
    const cle = args.p_cle;
    if (nom === 'rgd_lire_site' || nom === 'rgd_publier_site' || nom === 'rgd_restaurer_site') {
      if (cle !== 'realisations' && cle !== 'carrousel' && cle !== 'prestations') {
        throw new Error('document inconnu : ' + cle);
      }
      const docs = this.docsSite();
      if (nom === 'rgd_lire_site') return structuredClone(docs[cle]);

      if (nom === 'rgd_publier_site') {
        docs[cle + '_precedent'] = docs[cle];
        docs[cle] = structuredClone(args.p_doc);
      } else {
        const prec = docs[cle + '_precedent'];
        if (!prec) return { ok: false, error: 'aucune version précédente' };
        docs[cle + '_precedent'] = docs[cle];
        docs[cle] = prec;
      }
      this.ecrireDocsSite(docs);
      // Le dépliage dans le MÊME geste que l'écriture, comme la RPC : l'écran
      // recharge la table juste après et doit y trouver la nouvelle version.
      // Garde-fou identique : un document vide ne vide pas le reflet.
      // ⚠ LE DÉPLIAGE REND DEUX TABLES DEPUIS LE 01/10/2026, comme la RPC :
      // `rgd_categories` n'avait aucun écrivain et gardait l'instantané de sa
      // création — une catégorie renommée dans le CRM restait à son ancien nom
      // sur le site. Côté carrousel, rien n'a changé : une seule liste.
      // ⚠ LES PRESTATIONS N'ONT PAS DE REFLET À REMPLIR : rien à déplier, et
      // c'est aussi vrai côté base. Le document est servi tel quel au site.
      if (cle === 'prestations') return { ok: true, cle };
      if (cle === 'carrousel') {
        const images = deplierSite(cle, docs[cle]);
        if (images.length) { this.data.rgd_carrousel = images; this.save(); }
        return { ok: true, cle };
      }
      const { realisations, categories } = deplierSite(cle, docs[cle]);
      // Garde-fou identique au SQL : un document vide ne vide pas le reflet,
      // et c'est le NOMBRE DE CATÉGORIES qui le décide, là-bas comme ici.
      if (categories.length) {
        this.data.rgd_realisations = realisations;
        this.data.rgd_categories = categories;
        this.save();
      }
      return { ok: true, cle };
    }

    // ── Les chantiers, depuis le 25/09/2026 ───────────────────────────────
    // ⚠ CE SONT DES DOUBLES DU SQL, comme `deplierSite` : si
    // `rgd_chantier_statut` ou `rgd_chantier_creer` changent en base, il faut
    // les changer ici aussi, sinon la démo montre autre chose que la
    // production. Les deux sont écrits pour se ressembler ligne à ligne.
    if (nom === 'rgd_chantier_statut') {
      const trad = TRADUCTION_CHANTIER[args.p_statut];
      if (!trad) throw new Error('statut de chantier inconnu : ' + args.p_statut);
      const c = (this.data.rgd_chantiers || []).find(x => x.id === args.p_id);
      if (!c) return { ok: false, error: 'chantier introuvable' };

      c.statut_d1 = args.p_statut;
      // Symétrique : posée au premier passage à « terminé », retirée à la
      // descente — sans quoi un chantier rouvert resterait hors des
      // « chantiers en cours » pour toujours.
      c.date_passage_termine = args.p_statut === 'termine'
        ? (c.date_passage_termine || new Date().toISOString()) : null;
      c.updated_at = new Date().toISOString();

      const d = (this.data.deals || []).find(x => x.id === c.deal_id);
      if (d) {
        d.stage = trad.etape;
        d.status = trad.statut;
        d.won_at = trad.statut === 'won' ? (d.won_at || new Date().toISOString()) : null;
        d.updated_at = c.updated_at;
      }
      // La propagation vers `statut_suivi` n'est pas rejouée : elle est gardée
      // par `apporteur_id`, nul partout, donc inerte des deux côtés.
      this.save();
      return { ok: true, statut: args.p_statut, etape: trad.etape,
        statut_affaire: trad.statut, notifier: false };
    }

    if (nom === 'rgd_chantier_creer') {
      const trad = TRADUCTION_CHANTIER[args.p_statut || 'en_preparation'];
      if (!trad) throw new Error('statut de chantier inconnu : ' + args.p_statut);
      if (!args.p_contact || !String(args.p_nom || '').trim()) {
        throw new Error('le client et le nom du chantier sont obligatoires');
      }
      const nom_ = String(args.p_nom).trim();
      const fiche = (this.data.rgd_clients || []).find(x => x.contact_id === args.p_contact);
      // ⚠ L'AFFAIRE PUIS LE CHANTIER, jamais l'inverse : `deal_id` est
      // obligatoire, et une affaire sans son chantier n'apparaît nulle part.
      const deal = {
        id: uid(), title: nom_, activity: 'rgd', stage: trad.etape,
        status: trad.statut, contact_id: args.p_contact,
        organisation_id: fiche?.organisation_id || null, channel: 'En direct',
        amount: args.p_montant_ht ?? null,
        fields: { ne_ici: true }, created_at: new Date().toISOString(),
      };
      const chantier = {
        id: uid(), deal_id: deal.id, contact_id: args.p_contact, reference: nom_,
        adresse: args.p_adresse || null, code_postal: args.p_code_postal || null,
        ville: args.p_ville || null, description: args.p_description || null,
        statut_d1: args.p_statut || 'en_preparation',
        montant_ht: args.p_montant_ht ?? null,
        date_debut_prevue: args.p_date_debut_prevue || null,
        created_at: deal.created_at, updated_at: deal.created_at,
      };
      (this.data.deals ||= []).push(deal);
      (this.data.rgd_chantiers ||= []).push(chantier);
      this.save();
      return { ok: true, id: chantier.id, deal_id: deal.id };
    }

    // ── La visite posée depuis la fiche projet, depuis le 01/10/2026 ──────
    // ⚠ DOUBLE DU SQL `rgd_visite_planifiee`, même règle que ci-dessus. Sans
    // lui, prendre un rendez-vous depuis la fiche n'était essayable que sur
    // la production, c'est-à-dire sur l'agenda d'une entreprise en activité.
    // ⚠ IDEMPOTENTE comme elle : `source_event_id` porte un index UNIQUE en
    // base, et un second appel y échouerait après que Google a déjà créé le
    // rendez-vous. Ici on rend le chantier existant, exactement pareil.
    if (nom === 'rgd_visite_planifiee') {
      if (!String(args.p_event_id || '').trim()) throw new Error('identifiant de rendez-vous requis');
      if (!args.p_jour) throw new Error('jour du rendez-vous requis');
      if (!args.p_contact && !args.p_organisation) {
        throw new Error('un contact ou une organisation est requis');
      }
      const deja = (this.data.rgd_chantiers || [])
        .find(c => c.source_event_id === args.p_event_id);
      if (deja) return { ok: true, chantier: deja.id, deja: true };

      const quand = new Date().toISOString();
      const titre = String(args.p_titre || '').trim() || 'Visite technique';
      const deal = {
        id: uid(), title: titre, activity: 'rgd', stage: 'visite', status: 'open',
        contact_id: args.p_contact || null, organisation_id: args.p_organisation || null,
        channel: 'En direct',
        fields: { google_event_id: args.p_event_id, ne_ici: true },
        created_at: quand,
      };
      const chantier = {
        id: uid(), deal_id: deal.id,
        contact_id: args.p_contact || null, organisation_id: args.p_organisation || null,
        source_event_id: args.p_event_id, statut_d1: 'visite_technique',
        reference: `VT-${String(args.p_jour).slice(0, 4)}-${String(args.p_event_id).slice(0, 8)}`,
        adresse: args.p_adresse || null, code_postal: args.p_code_postal || null,
        ville: args.p_ville || null, description: args.p_description || null,
        date_debut_prevue: args.p_jour,
        created_at: quand, updated_at: quand,
      };
      (this.data.deals ||= []).push(deal);
      (this.data.rgd_chantiers ||= []).push(chantier);
      this.save();
      return { ok: true, chantier: chantier.id, affaire: deal.id, deja: false };
    }

    // ── Les devis, depuis le 25/09/2026 ───────────────────────────────────
    // ⚠ DOUBLE DU SQL, comme ci-dessus et comme `deplierSite` : si
    // `rgd_devis_signer` change en base, il change ici aussi. Le recalcul de
    // l'état du chantier n'est PAS rejoué — il se déduit des devis et des
    // factures, et la démo n'en sème pas assez pour que le résultat veuille
    // dire quelque chose ; ce qui se vérifie ici, c'est le statut et la date.
    if (nom === 'rgd_devis_signer') {
      const d = (this.data.rgd_devis || []).find(x => x.id === args.p_id);
      if (!d) return { ok: false, error: 'devis introuvable' };
      const ancien = d.statut;
      d.statut = 'signe';
      // `coalesce` : on date la PREMIÈRE signature, pas le dernier clic.
      d.date_signature = d.date_signature || new Date().toISOString().slice(0, 10);
      d.updated_at = new Date().toISOString();
      this.save();
      return { ok: true, id: d.id, ancien_statut: ancien, date_signature: d.date_signature };
    }

    // ── Jeter une facture, et la garder dans la corbeille ───────────────
    // ⚠ DOUBLE DU SQL de `rgd_supprimer_facture`, même règle que les autres :
    // si les bornes bougent en base, elles bougent ici aussi. Et le rôle est
    // vérifié ICI AUSSI, sans quoi la démonstration montrerait l'absence d'un
    // cloisonnement qui existe.
    if (nom === 'rgd_supprimer_facture') {
      if (this.monRole() !== 'direction') {
        throw new Error("la suppression d'une facture est réservée à la direction");
      }
      const liste = this.data.rgd_devis_crm || [];
      const i = liste.findIndex(x => x.id === args.p_id);
      if (i < 0) return { ok: false, error: 'facture introuvable' };
      const f = liste[i];
      const bons = (this.data.rgd_bons || []).filter(b => b.devis_id === f.id);
      // ⚠ LES DEUX CONDITIONS DU NUMÉRO RENDU, comme en base : il doit être le
      // DERNIER de sa suite, et la facture ne doit PAS être partie au client.
      const rang = (n) => Number(String(n || '').replace(/^.*-/, '')) || 0;
      const sien = rang(f.numero);
      const plusHaut = Math.max(0, ...liste
        .filter(d => d.id !== f.id && (d.genre === 'devis') === (f.genre === 'devis'))
        .map(d => rang(d.numero)));
      const rendu = !!f.numero && !f.envoye_le && sien > plusHaut;
      const c = f.contact_id && (this.data.contacts || []).find(x => x.id === f.contact_id);
      const o = f.organisation_id && (this.data.organisations || []).find(x => x.id === f.organisation_id);
      const ligne = {
        id: uid(), facture_id: f.id, numero: f.numero || null, genre: f.genre || null,
        nom: (c && (c.last_name || c.first_name)) || (o && o.name) || '—',
        objet: f.objet || null, montant_ttc: f.montant_ttc ?? null, owner_id: f.owner_id || null,
        facture: { ...f }, bons: bons.map(b => ({ ...b })), numero_rendu: rendu,
        supprime_le: new Date().toISOString(), par: this.moi()?.id || null,
        restauree_le: null, restauree_par: null,
      };
      this.data.rgd_factures_corbeille = this.data.rgd_factures_corbeille || [];
      this.data.rgd_factures_corbeille.push(ligne);
      this.data.rgd_bons = (this.data.rgd_bons || []).filter(b => b.devis_id !== f.id);
      liste.splice(i, 1);
      this.save();
      return { ok: true, corbeille: ligne.id, numero: f.numero || null,
        numero_rendu: rendu, bons: bons.length };
    }

    // ── Remettre une facture prise dans la corbeille ───────────────────
    if (nom === 'rgd_restaurer_facture') {
      if (this.monRole() !== 'direction') {
        throw new Error("la reprise d'une facture est réservée à la direction");
      }
      const r = (this.data.rgd_factures_corbeille || []).find(x => x.id === args.p_corbeille);
      if (!r) return { ok: false, error: 'ligne de corbeille introuvable' };
      if (r.restauree_le) return { ok: false, error: 'cette facture a déjà été remise' };
      this.data.rgd_devis_crm = this.data.rgd_devis_crm || [];
      if (this.data.rgd_devis_crm.some(x => x.id === r.facture_id)) {
        return { ok: false, error: 'une facture porte déjà cet identifiant' };
      }
      if (r.numero && this.data.rgd_devis_crm.some(x => x.numero === r.numero)) {
        return { ok: false, error: `le numéro ${r.numero} a été repris par une autre facture` };
      }
      this.data.rgd_devis_crm.push({ ...r.facture });
      this.data.rgd_bons = this.data.rgd_bons || [];
      (r.bons || []).forEach((b) => {
        if (!this.data.rgd_bons.some(x => x.id === b.id)) this.data.rgd_bons.push({ ...b });
      });
      r.restauree_le = new Date().toISOString();
      r.restauree_par = this.moi()?.id || null;
      this.save();
      return { ok: true, facture_id: r.facture_id, numero: r.numero,
        bons: (r.bons || []).length };
    }

    // ── Détruire pour de bon une facture jetée ───────────────────────
    if (nom === 'rgd_purger_facture') {
      if (this.monRole() !== 'direction') {
        throw new Error('la suppression définitive est réservée à la direction');
      }
      const l = this.data.rgd_factures_corbeille || [];
      const i = l.findIndex(x => x.id === args.p_corbeille);
      if (i < 0) return { ok: false, error: 'ligne de corbeille introuvable' };
      const [r] = l.splice(i, 1);
      this.save();
      return { ok: true, numero: r.numero };
    }

    // ── Supprimer une fiche, et la garder dans la corbeille ───────────────
    // ⚠ DOUBLE DU SQL de `rgd_supprimer_fiche`, même règle que les trois
    // ci-dessus : si les bornes bougent en base, elles bougent ici aussi.
    //
    // ⚠ LA PIERRE TOMBALE EST REJOUÉE ALORS QUE LA DÉMO N'A AUCUN RELEVÉ,
    // et ce n'est pas du zèle : c'est la seule partie du geste qu'on puisse
    // éprouver avant la production. En l'omettant, la démo montrerait une
    // suppression qui marche là où la vraie ferait revenir la fiche une
    // demi-heure plus tard.
    //
    // ⚠ ET LE RÔLE EST VÉRIFIÉ ICI AUSSI : sans ça la démo laisserait un
    // chargé d'affaires supprimer, c'est-à-dire qu'elle montrerait l'absence
    // d'un cloisonnement qui existe. Le pire des deux mondes pour une
    // démonstration.
    if (nom === 'rgd_supprimer_fiche') {
      if (this.monRole() !== 'direction') {
        throw new Error("la suppression d'une fiche est réservée à la direction");
      }
      if (!['clients', 'demandes'].includes(args.p_source)) {
        throw new Error('source inconnue : ' + args.p_source);
      }
      const table = 'rgd_' + args.p_source;
      const lignes = this.data[table] || [];
      const i = lignes.findIndex(x => x.id === args.p_id);
      if (i < 0) return { ok: false, error: 'fiche introuvable' };

      // On lit TOUT avant de toucher à quoi que ce soit : après, ni le contenu
      // ni le lien vers le contact n'existent plus. Même ordre que le SQL.
      const fiche = { ...lignes[i] };
      const contact = fiche.contact_id ?? null;
      const d1 = fiche.d1_id ?? null;
      const c = contact ? (this.data.contacts || []).find(x => x.id === contact) : null;
      const nomFiche = [c?.first_name, c?.last_name].filter(Boolean).join(' ')
        || c?.email || 'fiche sans nom';

      const siennes = (this.data.deals || []).filter(d => d.contact_id === contact);
      const ids = new Set(siennes.map(d => d.id));
      const parAffaire = (n) => (this.data[n] || []).filter(x => ids.has(x.deal_id)).length;
      const devis = (this.data.rgd_devis || [])
        .filter(x => x.contact_id === contact || ids.has(x.deal_id)).length;
      const paiements = parAffaire('rgd_paiements');
      const chantiers = (this.data.rgd_chantiers || [])
        .filter(x => ids.has(x.deal_id) && !estUnRendezVousRgd(x)).length;
      const autres = PORTEURS_AUTRES.reduce((n, nom2) => n + parAffaire(nom2), 0);
      const pend = devis + paiements + chantiers + autres;
      const orphelins = { devis, paiements, chantiers, autres };

      // ⚠ LE REFUS REND UN OBJET, IL NE LÈVE PAS D'ERREUR : l'écran doit
      // pouvoir NOMMER ce qui bloque et proposer de forcer.
      if (!args.p_forcer && pend > 0) {
        return { ok: false, motif: 'rattachements', ...orphelins };
      }

      // Les affaires qui ne portent QUE le rendez-vous. Trois bornes, les
      // mêmes qu'en base : chez RGD, sans montant à elles, et qui portent
      // vraiment un rendez-vous.
      const reste = (this.data.rgd_clients || []).filter(x => x.contact_id === contact && x.id !== args.p_id).length
        + (this.data.rgd_demandes || []).filter(x => x.contact_id === contact && x.id !== args.p_id).length;
      let vides = [];
      if (contact != null && reste === 0) {
        const porte = (id) => PORTEURS_AFFAIRE.some(
          (n) => (this.data[n] || []).some(x => x.deal_id === id))
          || (this.data.rgd_chantiers || []).some(
            x => x.deal_id === id && !estUnRendezVousRgd(x));
        const porteUnRdv = (id) => (this.data.rgd_chantiers || []).some(x => x.deal_id === id);
        vides = siennes
          .filter(d => d.activity === 'rgd' && !(d.amount || 0)
            && porteUnRdv(d.id) && !porte(d.id))
          .map(d => d.id);
      }

      const affairesGardees = (this.data.deals || []).filter(d => vides.includes(d.id));
      const chantiersGardes = (this.data.rgd_chantiers || []).filter(x => vides.includes(x.deal_id));

      // Le contact : archivé seulement s'il ne lui reste aucune fiche, et
      // seulement s'il ne l'était pas déjà. La corbeille garde la réponse,
      // sinon restaurer sortirait des archives une fiche rangée exprès.
      let archive = false;
      if (c && reste === 0 && !c.archived_at) {
        c.archived_at = new Date().toISOString();
        archive = true;
      }

      const ligneCorbeille = {
        id: uid(), source: args.p_source, fiche_id: args.p_id, contact_id: contact,
        nom: nomFiche, fiche, affaires: affairesGardees.map(d => ({ ...d })),
        chantiers: chantiersGardes.map(x => ({ ...x })), orphelins,
        forcee: !!args.p_forcer && pend > 0, contact_archive: archive,
        supprime_le: new Date().toISOString(), par: this.moi()?.id || null,
        restauree_le: null, restauree_par: null,
      };
      this.data.rgd_corbeille = this.data.rgd_corbeille || [];
      this.data.rgd_corbeille.push(ligneCorbeille);

      lignes.splice(i, 1);

      if (d1 != null) {
        this.data.rgd_suppressions = this.data.rgd_suppressions || [];
        const dejaLa = this.data.rgd_suppressions
          .some(x => x.source === args.p_source && x.d1_id === d1);
        if (!dejaLa) {
          this.data.rgd_suppressions.push({
            source: args.p_source, d1_id: d1, supprime_le: new Date().toISOString(), par: null,
          });
        }
      }

      if (vides.length) {
        // ⚠ LA DÉMO N'A AUCUNE CASCADE : le chantier du rendez-vous resterait
        // derrière son affaire, et l'onglet « RDV » le lirait encore.
        this.data.rgd_chantiers = (this.data.rgd_chantiers || [])
          .filter(x => !vides.includes(x.deal_id));
        this.data.deals = (this.data.deals || []).filter(d => !vides.includes(d.id));
      }

      this.save();
      return { ok: true, d1_id: d1, marquee: d1 != null,
        affaires_retirees: vides.length, corbeille: ligneCorbeille.id,
        contact_archive: archive, orphelins };
    }

    // ── Remettre une fiche prise dans la corbeille ────────────────────────
    // ⚠ DOUBLE DE `rgd_restaurer_fiche`. Elle remet la fiche, ses affaires et
    // leurs chantiers, retire la pierre tombale et désarchive le contact — mais
    // SEULEMENT si c'est la suppression qui l'avait archivé.
    if (nom === 'rgd_restaurer_fiche') {
      if (this.monRole() !== 'direction') {
        throw new Error("la restauration d'une fiche est réservée à la direction");
      }
      const r = (this.data.rgd_corbeille || []).find(x => x.id === args.p_corbeille);
      if (!r) return { ok: false, error: 'ligne de corbeille introuvable' };
      if (r.restauree_le) return { ok: false, error: 'cette fiche a déjà été restaurée' };

      const table = 'rgd_' + r.source;
      this.data[table] = this.data[table] || [];
      if (this.data[table].some(x => x.id === r.fiche_id)) {
        return { ok: false, error: 'une fiche porte déjà cet identifiant' };
      }
      this.data[table].push({ ...r.fiche });

      // L'affaire d'abord, le chantier ensuite : `deal_id` pointe sur elle.
      this.data.deals = this.data.deals || [];
      (r.affaires || []).forEach(d => {
        if (!this.data.deals.some(x => x.id === d.id)) this.data.deals.push({ ...d });
      });
      this.data.rgd_chantiers = this.data.rgd_chantiers || [];
      (r.chantiers || []).forEach(x => {
        if (!this.data.rgd_chantiers.some(y => y.id === x.id)) this.data.rgd_chantiers.push({ ...x });
      });

      if (r.contact_archive && r.contact_id) {
        const ct = (this.data.contacts || []).find(x => x.id === r.contact_id);
        if (ct) ct.archived_at = null;
      }

      const d1 = r.fiche?.d1_id ?? null;
      if (d1 != null) {
        this.data.rgd_suppressions = (this.data.rgd_suppressions || [])
          .filter(x => !(x.source === r.source && x.d1_id === d1));
      }

      r.restauree_le = new Date().toISOString();
      r.restauree_par = this.moi()?.id || null;
      this.save();
      return { ok: true, fiche_id: r.fiche_id, source: r.source,
        affaires: (r.affaires || []).length, chantiers: (r.chantiers || []).length,
        contact_desarchive: !!r.contact_archive };
    }

    throw new Error('Fonction inconnue en mode démo : ' + nom);
  },
  // fichiers (démo) : conservés dans le navigateur en base64, petits fichiers uniquement
  files() { try { return JSON.parse(localStorage.getItem(LS_FILES)) || {}; } catch { return {}; } },
  // En démo il n'y a pas de bucket : la photo devient son propre contenu. Une
  // adresse `data:` s'affiche dans une vignette exactement comme une autre, ce
  // qui permet d'éprouver l'atelier sans rien déposer nulle part.
  async deposerPhotoPublique(chemin, fichier, seau = 'realisations') {
    if (fichier.size > 3 * 1048576) throw new Error('En mode démo, 3 Mo max par photo (sans limite en production)');
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result)); r.onerror = rej;
      r.readAsDataURL(fichier);
    });
  },
  // Le seau fait partie de la clé : deux seaux peuvent porter le même chemin,
  // et les confondre ici ferait passer la démo là où la production échoue.
  async uploadFile(path, file, { bucket = 'documents', upsert = false } = {}) {
    if (file.size > 3 * 1048576) throw new Error('En mode démo, 3 Mo max par fichier (sans limite en production)');
    const cle = `${bucket}/${path}`;
    const all = this.files();
    if (all[cle] && !upsert) throw new Error('Un fichier porte déjà ce nom');
    const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
    all[cle] = dataUrl;
    try { localStorage.setItem(LS_FILES, JSON.stringify(all)); } catch { throw new Error('Espace du navigateur saturé (mode démo)'); }
  },
  async fileUrl(path, { bucket = 'documents' } = {}) { const u = this.files()[`${bucket}/${path}`]; if (!u) throw new Error('Fichier introuvable'); return u; },
  async deleteFile(path, { bucket = 'documents' } = {}) { const all = this.files(); delete all[`${bucket}/${path}`]; localStorage.setItem(LS_FILES, JSON.stringify(all)); },
  // auth
  async currentUser() { const id = localStorage.getItem(LS_USER); return this.data.profiles.find(u => u.id === id) || null; },
  // Qui regarde, en démo — lu de la même façon que `currentUser`, mais sans
  // attendre : les doubles des fonctions de base sont synchrones, et deux
  // d'entre eux ont besoin du rôle pour refuser ce que la base refuse.
  moi() { const id = localStorage.getItem(LS_USER); return (this.data.profiles || []).find(u => u.id === id) || null; },
  monRole() { return this.moi()?.role || null; },
  async signIn(userId) { localStorage.setItem(LS_USER, userId); return this.data.profiles.find(u => u.id === userId); },
  async signOut() { localStorage.removeItem(LS_USER); },
  async resetPassword() { throw new Error('Pas de mot de passe en mode démo'); },
  async updatePassword() { throw new Error('Pas de mot de passe en mode démo'); },
  isRecovery() { return false; },
  // Pas de session en mode démo : un appel qui l'exige doit le voir tout de suite.
  async accessToken() { return null; },
};

// ---------- Adaptateur Supabase ----------
const supabaseAdapter = {
  name: 'supabase',
  client: null,
  async connect() {
    // ⚠ SUPABASE NE VIENT PLUS D'UN TIERS (07/10/2026). Cette ligne allait le
    // chercher chez esm.sh à chaque démarrage. Le jour où ce CDN a publié une
    // version cassée — un module d'entrée en 200 qui importe quatre paquets dans
    // des versions qui n'existent pas — le CRM entier a cessé de s'ouvrir, et
    // nous n'avions aucun moyen d'agir : ni le code, ni les données, ni
    // l'hébergement n'étaient en cause.
    //
    // ⚠ ÉPINGLER LA VERSION NE SUFFISAIT PAS, et c'est ce qui a décidé du dépôt :
    // cela protège d'une mauvaise publication, pas d'une panne de leur serveur.
    // Le fichier est désormais dans `assets/`, comme Chart.js, et `index.html`
    // le charge avant ce module.
    //
    // ⚠ ON NE TESTE PAS `window.supabase` POUR LE CHARGER À LA DEMANDE : le
    // script est posé dans la page SANS `defer`, donc il s'exécute avant
    // `js/app.js`, qui est un module et donc différé d'office. S'il manque, ce
    // n'est pas une course à rattraper mais un fichier absent — et le dire
    // clairement vaut mieux qu'un `undefined is not a function` trois appels
    // plus loin.
    if (!window.supabase?.createClient) {
      throw new Error('assets/supabase.umd.js n’a pas été chargé.');
    }
    this.client = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
  },
  // `tables` sert à ne recharger qu'une partie du cache : la messagerie se
  // rafraîchit toutes les quelques secondes, il serait absurde de retélécharger
  // les loyers et le patrimoine à chaque fois.
  // Les tables partent EN PARALLÈLE, par paquets de `EN_VOL` : chargées une à
  // une, les 75 tables coûtaient 75 allers-retours mis bout à bout — invisible
  // sur la fibre, une quinzaine de secondes en 4G (mesuré le 27/10/2026). Le
  // volume n'y était pour rien (1,8 Mo en tout) : c'était l'attente.
  // `exigeant` : une coupure réseau LÈVE au lieu de rendre une table vide. Le
  // rafraîchissement qui suit la copie locale en a besoin — sans quoi, hors
  // ligne, il remplacerait des données justes par des tables vides, et les
  // enregistrerait. (Une table absente, elle, a un `code` : on continue.)
  async load(tables = TABLES, { exigeant = false } = {}) {
    const out = {};
    // Les tables que le serveur n'a pas rendues. Rangées hors énumération pour
    // qu'aucune boucle `for (const t of TABLES)` ne les prenne pour des données.
    const echecs = [];
    const PAGE = 1000; // Supabase limite chaque requête à 1 000 lignes : on pagine
    const EN_VOL = 12;
    // ⚠ ON RÉESSAIE AVANT D'ABANDONNER (19/11/2026). Douze requêtes en vol sur
    // un téléphone en 4G, c'est une coupure de temps en temps — et une seule
    // suffisait à vider une table pour toute la session. Deux essais de plus,
    // espacés, règlent l'immense majorité de ces échecs : ils sont passagers.
    // Une table réellement absente (module non installé) porte un `code` et
    // échoue pareil aux trois essais, pour un coût de deux allers-retours.
    const ESSAIS = 3;
    const souffler = (ms) => new Promise(ok => setTimeout(ok, ms));
    const chargerTable = async (t) => {
      let rows = []; let failed = false;
      for (let essai = 1; essai <= ESSAIS; essai++) {
        rows = []; failed = false;
        let from = 0;
        while (true) {
          const { data, error } = await this.client.from(t).select('*').range(from, from + PAGE - 1);
          if (error && exigeant && !error.code) throw new Error(`Table ${t} : ${error.message}`);
          if (error) { // table absente (module non installé) ou réseau : on verra au prochain essai
            if (essai === ESSAIS) console.warn(`Table ${t} : ${error.message}`);
            failed = true; break;
          }
          rows.push(...(data || []));
          if (!data || data.length < PAGE) break;
          from += PAGE;
        }
        if (!failed) break;
        if (essai < ESSAIS) await souffler(essai * 400);
      }
      // ⚠ UNE TABLE QUI N'A PAS PU ÊTRE LUE N'EST PAS UNE TABLE VIDE, et la
      // confondre coûte cher (19/11/2026, Élodie : « les éléments du tableau de
      // bord du téléphone ne coordonnent pas avec ceux de l'ordinateur, qui
      // sont les vraies données »). En 4G, un échec sur `rgd_paiements` suffit :
      // le tableau de bord affichait alors 3 160 € de CA au lieu de 12 253 €
      // — les seules factures du CRM, sans celles de Costructor —, « 0 affaire
      // signée » et un graphique plat sur douze mois. Des chiffres FAUX, pas un
      // écran vide, et le seul signe était un `console.warn` que personne ne lit
      // sur un téléphone. Pire : la copie locale enregistrait ensuite cet état,
      // qui survivait donc à la fermeture de l'application.
      //
      // La table absente n'est plus POSÉE : l'appelant voit qu'elle manque et
      // décide (garder ce qu'il avait, ne rien mémoriser, le dire).
      if (failed) echecs.push(t); else out[t] = rows;
    };
    const file = [...tables];
    const ouvrier = async () => { while (file.length) await chargerTable(file.shift()); };
    await Promise.all(Array.from({ length: Math.min(EN_VOL, file.length) }, ouvrier));
    // Gestion locative sans accès patrimoine : les biens viennent d'une vue allégée (sans prix ni financement)
    if (out.properties && !out.properties.length) { const { data } = await this.client.from('v_properties_rental').select('*'); if (data?.length) out.properties = data; }
    Object.defineProperty(out, ECHECS, { value: echecs, enumerable: false });
    return out;
  },
  async insert(table, row) {
    const { data, error } = await this.client.from(table).insert(row).select().single();
    if (error) throw new Error(error.message); return data;
  },
  async update(table, id, patch) {
    const col = CLE_PRIMAIRE[table] || 'id';
    const { data, error } = await this.client.from(table).update(patch).eq(col, id).select().single();
    if (error) throw new Error(error.message); return data;
  },
  async remove(table, id) {
    const { error } = await this.client.from(table).delete().eq(CLE_PRIMAIRE[table] || 'id', id);
    if (error) throw new Error(error.message);
  },
  async rpc(nom, args) {
    const { data, error } = await this.client.rpc(nom, args);
    if (error) throw new Error(error.message); return data;
  },
  async currentUser() {
    const { data: { session } } = await this.client.auth.getSession();
    if (!session) return null;
    const { data, error } = await this.client.from('profiles').select('*').eq('id', session.user.id).single();
    // ⚠ Hors ligne, on LÈVE : « pas de réponse » n'est pas « pas de profil ».
    // Le confondre déconnecterait quelqu'un qui passe dans un tunnel.
    // (`PGRST116` = aucune ligne : le profil n'existe vraiment pas.)
    if (error && !data && error.code !== 'PGRST116') throw new Error(error.message);
    return data ? { ...data, email: session.user.email } : null;
  },
  // Qui a une session sur cet appareil, sans aller au réseau (sauf jeton à
  // renouveler) : de quoi savoir à qui appartient la copie locale.
  async sessionUid() {
    const { data: { session } } = await this.client.auth.getSession();
    return session?.user.id || null;
  },
  async signIn(email, password) {
    const { error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    return this.currentUser();
  },
  async signOut() { await this.client.auth.signOut(); },
  // Le jeton de la session, pour les appels qui sortent du client Supabase —
  // aujourd'hui l'Edge Function `henrri-amo`, qui s'en sert pour vérifier les
  // droits côté serveur. Il passe par la façade : le client lui-même n'est PAS
  // exposé hors de ce fichier, sinon chaque page finirait par requêter à côté
  // du cache et de la pagination.
  async accessToken() {
    const { data } = await this.client.auth.getSession();
    return data?.session?.access_token || null;
  },
  // Temps réel : la base envoie « la table X a changé » sur le canal privé
  // `crm` (migration `20261027150000_crm_temps_reel` du dépôt Backend). Le
  // signal ne porte aucune donnée : on recharge la table, à travers la RLS.
  // `surReprise` : la connexion revient après une coupure (téléphone en veille,
  // tunnel) — des signaux ont pu se perdre entre-temps.
  async ecouter(surChangement, surReprise) {
    await this.client.realtime.setAuth(); // canal privé : il lui faut le jeton de la session
    let dejaAbonne = false;
    this.canal = this.client.channel('crm', { config: { private: true } })
      .on('broadcast', { event: 'changement' }, ({ payload }) => { if (payload?.table) surChangement(payload.table); })
      .subscribe((etat) => {
        if (etat !== 'SUBSCRIBED') return;
        if (dejaAbonne) surReprise();
        dejaAbonne = true;
      });
  },
  async arreterEcoute() {
    if (this.canal) await this.client.removeChannel(this.canal);
    this.canal = null;
  },
  async resetPassword(email) {
    const { error } = await this.client.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] });
    if (error) throw new Error(error.message);
  },
  async updatePassword(password) {
    const { error } = await this.client.auth.updateUser({ password });
    if (error) throw new Error(error.message);
  },
  isRecovery() { return /type=recovery/.test(location.hash) || /type=recovery/.test(location.search); },
  // fichiers : seaux privés, accès par lien signé (1 h). « documents » est le
  // seau par défaut — celui des pièces jointes de fiches ; « sous-traitants »
  // porte les attestations, avec ses propres policies.
  async uploadFile(path, file, { bucket = 'documents', upsert = false } = {}) {
    const { error } = await this.client.storage.from(bucket).upload(path, file, { upsert, contentType: file.type || undefined });
    if (error) throw new Error(error.message);
  },
  // ⚠ UNE HEURE PAR DÉFAUT, ET C'EST VOULU : un lien de pièce jointe se clique
  // dans la minute. `secondes` ne s'allonge que pour un lien qui PART CHEZ UN
  // TIERS — la facture envoyée au client — et qui ne peut donc pas être
  // régénéré à la demande.
  async fileUrl(path, { bucket = 'documents', secondes = 3600 } = {}) {
    const { data, error } = await this.client.storage.from(bucket).createSignedUrl(path, secondes);
    if (error) throw new Error(error.message); return data.signedUrl;
  },
  async deleteFile(path, { bucket = 'documents' } = {}) {
    const { error } = await this.client.storage.from(bucket).remove([path]);
    if (error) throw new Error(error.message);
  },
  // ⚠ UN SECOND BUCKET, ET IL N'A RIEN À VOIR AVEC LE PREMIER.
  // « documents » est PRIVÉ : on en sort par un lien signé d'une heure.
  // « realisations » est PUBLIC, parce que ses photos s'affichent sur
  // rgdrenova.fr sans que personne ne soit connecté. Les confondre donnerait
  // soit des documents lisibles par tous, soit des photos que le site ne peut
  // pas afficher. D'où deux méthodes plutôt qu'un paramètre : un nom de bucket
  // qui se passe en argument finit par se tromper d'appelant.
  // ⚠ LE SEAU EST UN PARAMÈTRE DEPUIS LE 08/10/2026 : le calendrier de
  // communication dépose ses visuels dans `communication`, public lui aussi.
  async deposerPhotoPublique(chemin, fichier, seau = 'realisations') {
    const { error } = await this.client.storage.from(seau)
      .upload(chemin, fichier, { upsert: false, contentType: fichier.type || undefined });
    if (error) throw new Error(error.message);
    const { data } = this.client.storage.from(seau).getPublicUrl(chemin);
    return data.publicUrl;
  },
};

// ---------- Copie locale des données (production) ----------
// L'ouverture affiche ce que l'appareil a gardé de la dernière fois, puis
// rafraîchit derrière (voir `reprendreCopie` / `rafraichirTout`). Sur téléphone,
// c'est la différence entre un écran tout de suite et une attente de 1 à 2 s.
// Une seule entrée, celle de la personne connectée ; effacée à la déconnexion.
// IndexedDB et non localStorage : 1,8 Mo de données au 27/10/2026, et
// localStorage plafonne à ~5 Mo sur certains téléphones.
// ⚠ En cas d'échec (navigation privée, stockage plein), on fait comme s'il n'y
// avait pas de copie : l'application marche comme avant, juste moins vite.
function ouvrirMemoire() {
  return new Promise((ok, ko) => {
    const q = indexedDB.open('crm-groupe', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('copie');
    q.onsuccess = () => ok(q.result);
    q.onerror = () => ko(q.error);
  });
}
async function memoire(mode, fn) {
  const base = await ouvrirMemoire();
  try {
    return await new Promise((ok, ko) => {
      const tx = base.transaction('copie', mode);
      const q = fn(tx.objectStore('copie'));
      tx.oncomplete = () => ok(q.result);
      tx.onerror = tx.onabort = () => ko(tx.error);
    });
  } finally { base.close(); }
}
const lireCopie = () => memoire('readonly', s => s.get('donnees')).catch(() => null);
const ecrireCopie = (v) => memoire('readwrite', s => s.put(v, 'donnees')).catch(() => {});
const effacerCopie = () => memoire('readwrite', s => s.delete('donnees')).catch(() => {});

// ---------- Façade ----------
export const db = {
  adapter: null,
  cache: {},
  listeners: new Set(),
  // Compteur d'écritures : un rafraîchissement parti AVANT une écriture
  // rapporterait l'état d'avant et l'effacerait de l'écran. On le relance.
  ecritures: 0,
  get demo() { return CONFIG.DEMO; },

  async init() {
    this.adapter = CONFIG.DEMO ? localAdapter : supabaseAdapter;
    if (!CONFIG.DEMO) await this.adapter.connect();
    else await this.adapter.load();
  },
  // Les tables que le dernier chargement n'a pas rendues. Lue par le bandeau
  // qui prévient que l'écran est incomplet — voir `js/actualiser.js`.
  echecs: [],

  async loadAll(user = null) {
    const frais = await this.adapter.load();
    this.echecs = frais[ECHECS] || [];
    this.cache = frais;
    for (const t of TABLES) this.cache[t] ||= [];
    this.emit();
    // ⚠ ON NE FIGE PAS UN CHARGEMENT INCOMPLET. La copie locale sert à rouvrir
    // vite ; y enregistrer des tables manquantes ferait survivre l'erreur à la
    // fermeture de l'application, et l'écran resterait faux le lendemain.
    if (user && !this.echecs.length) this.memoriser(user);
  },
  // Par défaut après le dessin de l'écran : la copie d'1,8 Mo prend quelques
  // dizaines de millisecondes sur téléphone, autant ne pas les prendre à
  // l'ouverture. `delai = 0` pour attendre qu'elle soit écrite (avant un
  // rechargement, sinon on rouvrirait sur l'ancienne).
  memoriser(user, delai = 1000) {
    if (this.demo || !user) return Promise.resolve();
    return new Promise(ok => setTimeout(() => ecrireCopie({ uid: user.id, profil: user, le: Date.now(), cache: this.cache }).then(ok), delai));
  },
  // Le profil gardé si la copie appartient à la session de cet appareil ;
  // `null` sinon (aucune copie, autre personne, démo).
  async reprendreCopie() {
    if (this.demo || !this.adapter.sessionUid) return null;
    const uid = await this.adapter.sessionUid();
    if (!uid) return null;
    const c = await lireCopie();
    if (!c?.cache || c.uid !== uid) return null;
    this.cache = c.cache;
    for (const t of TABLES) this.cache[t] ||= [];
    // ⚠ LE CACHE VIENT DE CHANGER : IL FAUT LE DIRE (11/12/2026, « le barème de
    // l'expertise sur le téléphone n'est pas le même que sur l'ordinateur »).
    // Des modules se calent sur les données à chaque signal, et pas seulement
    // les écrans : `tarifs-btp.js` réécrit la grille tarifaire du cabinet dès
    // que `settings` bouge. Il est chargé AVANT toute donnée (import direct
    // d'`app.js`), donc il applique d'abord les tarifs d'origine de
    // `schema.js` ; sans ce signal, la grille enregistrée n'était jamais
    // appliquée, et l'écran affichait 750 € là où la direction avait mis 500.
    //
    // ⚠ ET `rafraichirTout` NE RATTRAPAIT RIEN : il n'émet que si le serveur
    // dit autre chose que la copie. Une copie DÉJÀ À JOUR ne changeait rien,
    // donc ne signalait rien, et l'erreur se voyait surtout sur les appareils
    // qui rouvrent sur leur copie — le téléphone, qu'on ne recharge jamais.
    //
    // Rien n'est encore dessiné ici (on est avant `start`) : ce signal ne coûte
    // aucun redessin, il réveille les modules qui dérivent des données.
    this.emit();
    return c.profil;
  },
  // Après une ouverture sur la copie : tout recharger, ne redessiner que si
  // quelque chose a bougé, garder la nouvelle copie. Lève si le réseau manque
  // (la copie reste affichée).
  async rafraichirTout(user) {
    let frais, avant, essais = 0;
    do { avant = this.ecritures; frais = await this.adapter.load(TABLES, { exigeant: true }); }
    while (avant !== this.ecritures && ++essais < 3);
    this.echecs = frais[ECHECS] || [];
    let change = false;
    // ⚠ ON NE REMPLACE QUE CE QUI EST ARRIVÉ. Une table absente de `frais` n'a
    // pas été lue : écrire `[]` à sa place effacerait des données justes —
    // celles de la copie locale ou du chargement précédent — au profit d'un
    // vide qui se lirait comme une vérité.
    for (const t of TABLES) {
      if (!(t in frais)) continue;
      const rows = frais[t] || [];
      if (JSON.stringify(rows) !== JSON.stringify(this.cache[t] || [])) { this.cache[t] = rows; change = true; }
    }
    if (change) this.emit();
    if (!this.echecs.length) this.memoriser(user);
  },
  // Recharge quelques tables seulement, sans toucher au reste du cache.
  // N'émet que si quelque chose a bougé : autrement un rafraîchissement
  // périodique redessinerait la page sous les doigts de l'utilisateur.
  async refresh(tables, options) {
    const out = await this.adapter.load(tables, options);
    let change = false;
    // Même règle qu'au chargement complet : ce qui n'est pas arrivé n'est pas
    // vide. Un rafraîchissement partiel qui échoue laisse l'écran tel quel.
    for (const t of tables) {
      if (!(t in out)) continue;
      const rows = out[t] || [];
      if (JSON.stringify(rows) !== JSON.stringify(this.cache[t] || [])) { this.cache[t] = rows; change = true; }
    }
    if (change) this.emit();
    return change;
  },
  t(table) { return this.cache[table] || []; },
  byId(table, id) { return this.t(table).find(r => r.id === id); },
  setting(key) { return this.t('settings').find(s => s.key === key)?.value; },

  async insert(table, row) {
    this.ecritures++;
    const r = await this.adapter.insert(table, row);
    this.cache[table].push(r); this.emit(); return r;
  },
  async update(table, id, patch) {
    this.ecritures++;
    const r = await this.adapter.update(table, id, patch);
    const i = this.cache[table].findIndex(x => (x.id ?? x.key) === id);
    if (i >= 0) this.cache[table][i] = r; else this.cache[table].push(r);
    this.emit(); return r;
  },
  async remove(table, id) {
    this.ecritures++;
    await this.adapter.remove(table, id);
    this.cache[table] = this.cache[table].filter(x => x.id !== id); this.emit();
  },
  // Appel d'une fonction côté base (ou son équivalent en mode démo). Le cache
  // n'est pas mis à jour tout seul : la table touchée est rechargée après coup.
  async rpc(nom, args) { this.ecritures++; return this.adapter.rpc(nom, args); },
  // Recharge une table après un appel de fonction. Passe par `refresh`, qui
  // pagine : un `select('*')` direct serait tronqué à 1 000 lignes sans le dire.
  async recharger(table) { return this.refresh([table]); },
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  emit() { for (const fn of this.listeners) { try { fn(); } catch (e) { console.error(e); } } },

  // fichiers. `options` porte le seau (`bucket`) et le remplacement (`upsert`) :
  // les pièces jointes des fiches vivent dans « documents », les attestations
  // des sous-traitants dans « sous-traitants », qui n'a pas les mêmes droits.
  uploadFile(path, file, options) { return this.adapter.uploadFile(path, file, options); },
  deposerPhotoPublique(chemin, fichier, seau) { return this.adapter.deposerPhotoPublique(chemin, fichier, seau); },
  fileUrl(path, options) { return this.adapter.fileUrl(path, options); },
  deleteFile(path, options) { return this.adapter.deleteFile(path, options); },
  // auth
  currentUser() { return this.adapter.currentUser(); },
  signIn(a, b) { return this.adapter.signIn(a, b); },
  // Les signaux arrivent souvent en rafale (une synchronisation touche plusieurs
  // tables) : on les regroupe, et l'on recharge une fois. `exigeant` partout :
  // une coupure ne doit pas remplacer des tables justes par des tables vides.
  ecouterLesChangements() {
    if (this.demo || this.ecoute) return;
    const enAttente = new Set();
    let minuteur = null;
    const recharger = async () => {
      minuteur = null;
      const tables = [...enAttente].filter(t => TABLES.includes(t));
      enAttente.clear();
      if (tables.length) await this.refresh(tables, { exigeant: true }).catch(() => {});
    };
    this.ecoute = this.adapter.ecouter(
      (table) => { enAttente.add(table); minuteur ||= setTimeout(recharger, 800); },
      () => this.refresh(TABLES, { exigeant: true }).catch(() => {}),
    ).catch(() => { this.ecoute = null; /* sans temps réel, le CRM marche comme avant */ });
  },
  async signOut() {
    if (this.ecoute) { this.ecoute = null; await this.adapter.arreterEcoute?.(); }
    await effacerCopie();
    return this.adapter.signOut();
  },
  resetPassword(email) { return this.adapter.resetPassword(email); },
  updatePassword(pw) { return this.adapter.updatePassword(pw); },
  isRecovery() { return this.adapter.isRecovery(); },
  accessToken() { return this.adapter.accessToken(); },
  resetDemo() { if (this.demo) localAdapter.reset(); },
};
