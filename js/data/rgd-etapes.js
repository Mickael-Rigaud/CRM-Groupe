// Où en est un dossier RGD Renova — la source unique des sept étapes
//
// POURQUOI CE MODULE EXISTE
// Deux écrans montrent le même cycle : la base « Clients & prospects »
// (`js/pages/rgd-clients.js`) et le pipeline de la vue d'ensemble. Recopier le
// calcul de l'un vers l'autre fabriquerait la deuxième vérité que le CLAUDE.md
// interdit — deux écrans qui affichent deux chiffres sur la même chose valent
// moins que pas d'écran du tout. La définition vit donc ici, et eux la lisent.
//
// ⚠ LE RACCOURCI QUI NE MARCHE PAS
// Se contenter d'`ETAPE_DU_STATUT` donne le bon résultat partout SAUF sur les
// fiches restées à `nouveau_prospect`, là où les faits prennent la main — soit,
// au 23/09/2026, les 27 dont le chantier tourne. Un pipeline branché sur le
// seul statut les afficherait en « Nouvelle demande » quand la base les montre
// en « Chantier en cours ».
//
// LES TROIS RÈGLES, DANS L'ORDRE OÙ ELLES S'APPLIQUENT
//
// 1. PERDU SORT DU CYCLE. Une affaire perdue n'est pas « moins avancée »,
//    elle est dehors : elle va en « Archivés », quoi que disent les faits.
//
// 2. UNE SAISIE DÉLIBÉRÉE L'EMPORTE SUR LES FAITS. `nouveau_prospect` n'est
//    pas un statut, c'est une absence de statut — il dit « personne n'a rien
//    renseigné ». C'est là, et là seulement, que les devis et les chantiers
//    parlent à la place du suivi. Toute autre valeur est une décision de
//    quelqu'un, et une décision ne se fait pas contredire par une table.
//    Arbitré le 23/09/2026 : la règle précédente prenait la plus avancée des
//    deux sources, ce qui rendait ces 27 fiches IMMOBILES — changer leur
//    statut ne les déplaçait pas, le chantier les retenait.
//
// 3. LE CHANTIER LE PLUS VIVANT L'EMPORTE. Quelqu'un chez qui on travaille
//    aujourd'hui est « en cours », même s'il a d'anciens chantiers finis. Il
//    ne passe en « terminé » que quand plus rien ne tourne chez lui.
//
// ⚠ `demarrage` NE VEUT PAS DIRE « DÉMARRÉ » : il veut dire préparé, pas
// encore commencé. Le confondre avec « en cours » donnait six chantiers en
// cours là où il y en a un — c'est pourquoi il n'y va pas.
//
// ⚠ MAIS IL NE PROUVE PAS NON PLUS QU'UN DEVIS A ÉTÉ ACCEPTÉ, et c'est une
// correction du 24/09/2026. Cet état vient de Cloudflare, qui le pose parfois
// sans qu'aucun devis ne soit signé ni aucune facture émise. Un dossier dont
// le devis venait seulement d'être ENVOYÉ s'affichait « Devis accepté » dans
// la base et « Démarrage » dans la pipeline — signalé par Mickael, vérifié :
// devis en brouillon, jamais signé, zéro facture.
//
// Le devis signé est donc le SEUL fait qui vaut acceptation. Mesuré avant le
// changement : sur les six dossiers qui portaient un chantier « demarrage »,
// quatre avaient bien un devis signé et ne bougent pas ; les deux autres
// passent en « Devis en cours », ce qu'ils sont.
import { scope } from './scope.js';
import { db } from './db.js';
// ⚠ LA FIN D'UN CHANTIER PLANIFIÉ SE CALCULE LÀ-BAS, PAS ICI : `finDe` est la
// définition du planning (début + durée − 1, un chantier d'un jour finit le jour
// où il commence). La recopier ferait deux calculs pour une même date, et le
// jour où l'un changerait, le calendrier et le pipeline ne diraient plus la
// même chose. C'est la règle de l'en-tête de ce fichier.
import { finAuJour } from './rgd-planning.js';

// L'ordre du cycle. « archives » n'y figure pas : on n'y avance pas, on en sort.
export const ORDRE_ETAPES = ['demande', 'rdv', 'devis_encours', 'devis_envoye',
  'devis_accepte', 'chantier_encours', 'chantier_termine'];

export const ETAPES_RGD = [
  { key: 'demande', label: 'Nouvelle demande',
    titre: 'Statut « nouveau prospect », relance ou « contacté »' },
  { key: 'rdv', label: 'RDV', titre: 'Statut « rendez-vous planifié »' },
  { key: 'devis_encours', label: 'Devis en cours',
    titre: 'Devis en préparation, pas encore envoyé au client' },
  { key: 'devis_envoye', label: 'Devis envoyé',
    titre: 'Devis envoyé au client, ni signé ni refusé' },
  { key: 'devis_accepte', label: 'Devis accepté', titre: 'Devis signé' },
  { key: 'chantier_encours', label: 'Chantier en cours',
    titre: 'Chantier commencé, pas encore terminé' },
  { key: 'chantier_termine', label: 'Chantier terminé',
    titre: 'Plus aucun chantier en cours chez cette personne' },
  // ⚠ « SAV » (13/10/2026, Élodie) : HORS DU CYCLE comme les archives — on n'y
  // avance pas, on y range un client dont un dossier après-vente est ouvert.
  // Il en sort tout seul, vers « Chantier terminé », quand le dernier dossier
  // est résolu (`majSav` dans `rgd-sav.js`).
  { key: 'sav', label: 'SAV', titre: 'Un dossier après-vente est ouvert chez ce client' },
  { key: 'archives', label: 'Archivés', titre: 'Perdus et mis de côté' },
  // ⚠ « CLIENTS INDÉSIRABLES » (06/10/2026, demandé : « une case clients
  // indésirables et une ligne dans la liste déroulante du statut »). Comme les
  // archives, HORS DU CYCLE : on n'y avance pas, on y range quelqu'un avec qui
  // on ne veut plus travailler. Ce n'est PAS « perdu » : un perdu peut revenir
  // demain avec un autre projet, un indésirable doit se reconnaître le jour où
  // il rappelle — d'où un onglet à lui plutôt qu'une ligne noyée dans les
  // archives.
  { key: 'indesirable', label: 'Clients indésirables', titre: 'Clients avec qui on ne travaille plus' },
];
// Les étapes HORS du cycle : on n'y avance pas, on y range. Écrites une fois
// pour que la frise de la fiche, les flèches et le pipeline les écartent pareil.
export const ETAPES_HORS_CYCLE = ['archives', 'indesirable', 'sav'];
export const ETAPES_CLES = ETAPES_RGD.map(e => e.key);

// Le statut de suivi du tableau de bord RGD range une à une sur ces étapes :
// il décrivait déjà ce cycle, il le nommait simplement autrement.
export const ETAPE_DU_STATUT = {
  nouveau_prospect: 'demande', relance_1: 'demande', relance_2: 'demande',
  relance_3: 'demande', a_contacter: 'demande',
  rdv_planifie: 'rdv',
  // ⚠ `devis_envoye` MENAIT À « DEVIS EN COURS » jusqu'au 25/09/2026, et les
  // deux libellés se contredisaient déjà à l'écran : la pastille disait « Devis
  // envoyé », l'onglet « Devis en cours ». Mickael a demandé de séparer les
  // deux — préparer un devis et l'avoir envoyé ne sont pas le même moment, et
  // c'est entre ces deux-là qu'on relance.
  devis_en_cours: 'devis_encours',
  devis_envoye: 'devis_envoye',
  devis_accepte: 'devis_accepte',
  chantier_en_cours: 'chantier_encours',
  chantier_termine: 'chantier_termine',
  sav: 'sav',
  perdu: 'archives',
  indesirable: 'indesirable',
};

// L'inverse : le statut que porte une étape. « demande » n'y figure pas, et
// c'est voulu — cinq statuts y mènent (nouveau, trois relances, contacté), et
// les écraser par un seul perdrait où en est la relance.
export const STATUT_DE_L_ETAPE = {
  rdv: 'rdv_planifie',
  devis_encours: 'devis_en_cours',
  devis_envoye: 'devis_envoye',
  devis_accepte: 'devis_accepte',
  chantier_encours: 'chantier_en_cours',
  chantier_termine: 'chantier_termine',
  sav: 'sav',
  archives: 'perdu',
  indesirable: 'indesirable',
};

// ⚠ « REJETÉE » N'EST PAS UN STATUT DE LA FRISE, ET IL SE LIT « NOUVEAU PROSPECT ».
// `rgd_demandes.statut` peut valoir `rejetee` — deux demandes d'avril 2026 le
// portent. Cette valeur n'a jamais figuré dans le vocabulaire des sept étapes,
// donc elle retombait dans « Nouvelle demande » par le repli, sans que rien ne
// la nomme. Tant qu'aucun menu ne listait les statuts, ça ne se voyait pas ;
// depuis qu'il y en a un, elle y apparaissait comme une étape à part entière.
//
// Règle posée par Mickael le 24/09/2026 : ces demandes SONT des nouveaux
// prospects. On les lit donc comme telles partout — pastille, menu, compte —
// au lieu de les écarter du menu en les laissant dans la liste, ce qui aurait
// donné un total qui ne fait pas la somme de ses parts.
//
// ⚠ LA BASE N'EST PAS TOUCHÉE. C'est une lecture, pas une écriture : les deux
// demandes gardent `rejetee`. Traduire à l'affichage n'autorise pas à réécrire
// une saisie qu'on n'a pas faite. Elle se corrigera d'elle-même au premier
// changement de statut depuis l'écran, qui envoie l'option choisie.
//
// ⚠ ET LE MENU DE SAISIE MENTAIT DÉJÀ, avant tout filtre. `menuStatut` est un
// `<select>` dont les options sont les onze statuts connus : sur une valeur
// absente de la liste, aucune option n'est sélectionnée et le navigateur
// affiche la PREMIÈRE — donc « Nouveau prospect », sans le dire. L'alias rend
// vrai ce que l'écran montrait déjà.
export const ALIAS_STATUT_SUIVI = { rejetee: 'nouveau_prospect' };
export const statutSuiviLu = (v) => ALIAS_STATUT_SUIVI[v] || v;

// Tous les statuts qui mènent à une étape — la relation complète, là où
// `STATUT_DE_L_ETAPE` ne garde que le représentant unique.
//
// ⚠ UNE SEULE ÉTAPE EN RENVOIE PLUS D'UN : « Nouvelle demande », avec ses cinq
// (nouveau, trois relances, à contacter). C'est exactement ce qui justifie un
// filtre de statut là-bas et nulle part ailleurs — sur les six autres onglets
// le menu n'aurait qu'une entrée, c'est-à-dire aucun choix.
//
// ⚠ ELLE NE SUFFIT PAS À CONSTRUIRE UN MENU. `etapeDeFiche` range dans
// « demande » TOUT statut qu'elle ne reconnaît pas (`ETAPE_DU_STATUT[brut] ||
// 'demande'`). Une valeur inattendue en base apparaîtrait donc dans la liste
// sans figurer au menu, et les comptes ne feraient plus la somme de l'onglet.
// L'appelant complète avec les statuts réellement présents.
export const statutsDeLEtape = (etape) =>
  Object.keys(ETAPE_DU_STATUT).filter(k => ETAPE_DU_STATUT[k] === etape);

const JAMAIS_RENSEIGNE = ['nouveau_prospect', '', null, undefined];

// ⚠ « NOUVEAU PROSPECT » CHOISI N'EST PAS « NOUVEAU PROSPECT » PAR DÉFAUT
// (12/11/2026, Élodie : « si un client est dans chantier terminé et que je
// modifie le statut en mettant nouveau prospect il ne retourne pas dans
// nouvelle demande »).
//
// Elle a raison, et ce n'était pas un oubli : `nouveau_prospect` est traité
// comme une ABSENCE de statut — « personne n'a rien renseigné » — et c'est
// cette absence qui laisse les devis et les chantiers décider. Le menu
// paraissait donc sans effet sur ces dossiers-là.
//
// ⚠ ON NE POUVAIT PAS SIMPLEMENT RETIRER LA RÈGLE. Mesuré en base le
// 12/11/2026 : sur 170 fiches à « nouveau prospect », 23 n'ont jamais été
// renseignées mais portent des devis ou des chantiers, dont 21 un chantier
// TERMINÉ. Les faire toutes retomber en « Nouvelle demande » aurait été un
// défaut bien pire que celui qu'on corrige.
//
// Ce qui manquait, c'est la trace du GESTE : `statut_suivi_le` dit quand
// quelqu'un a posé la valeur. Posée, elle cesse d'être une absence.
//
// ⚠ ET UN FAIT POSTÉRIEUR REPREND LA MAIN, c'est la seconde moitié de la
// règle : un devis créé APRÈS la remise à zéro doit refaire avancer la fiche,
// sinon on casse la règle du 13/10 (« quand un brouillon se crée sur
// Costructor, je voudrais que la fiche passe à devis en cours »). On compare
// donc la date de saisie à celle du fait le plus récent.
//
// ⚠ LA DATE DU FAIT EST SA CRÉATION, PAS SA MISE À JOUR. `updated_at` bouge à
// chaque synchronisation Costructor : la saisie aurait perdu presque toujours,
// et la correction n'aurait rien corrigé.
const dateDeFait = (x) => String(x?.created_at || x?.date_creation || '');
const dernierFaitLe = (f, chantiers, devis) => {
  let d = '';
  for (const x of [...(chantiers || []), ...(devis || [])]) {
    if (!memeQue(x, f)) continue;
    const q = dateDeFait(x);
    if (q > d) d = q;
  }
  return d;
};

// Le statut a-t-il été POSÉ, et après le dernier fait connu ? Alors c'est une
// décision, et elle l'emporte — y compris pour faire reculer le dossier.
const remiseAZeroChoisie = (f, chantiers, devis) => {
  const le = String(f?.statut_suivi_le || f?.statut_le || '');
  if (!le) return false;                       // jamais saisi : règle d'avant
  return le >= dernierFaitLe(f, chantiers, devis);
};

// ⚠ UN DEVIS ACCEPTÉ QUI NE DÉMARRE PAS FINIT PAR NE PLUS EN ÊTRE UN.
// Règle posée par Mickael le 24/09/2026 : passé six mois sans que les travaux
// commencent, le dossier part en « Archivés ». Il ne disparaît pas — il quitte
// la liste de travail, où il occupait une place qu'il ne méritait plus.
//
// « Pas démarré » se lit sur l'étape elle-même : `devis_accepte` veut dire
// qu'aucun chantier de cette personne n'est `en_cours` ni `termine`. Une
// facture d'acompte ne compte donc pas comme un démarrage, et c'est voulu —
// les deux dossiers que la règle archive aujourd'hui en ont une chacun, émise
// puis jamais suivie.
const MOIS_AVANT_ARCHIVAGE = 6;

const devisDormant = (f, devis) => {
  const signatures = devis
    .filter(v => memeQue(v, f) && v.statut === 'signe' && v.date_signature)
    .map(v => String(v.date_signature).slice(0, 10));
  if (!signatures.length) return false;
  const derniere = signatures.sort()[signatures.length - 1];
  const limite = new Date();
  limite.setMonth(limite.getMonth() - MOIS_AVANT_ARCHIVAGE);
  return derniere < limite.toISOString().slice(0, 10);
};

// Un devis ou un chantier se rattache à la personne par son contact OU par son
// organisation — un professionnel n'a que la seconde (migration 20260923120000).
const memeQue = (x, f) => (!!x.contact_id && x.contact_id === f.contact_id)
  || (!!x.organisation_id && x.organisation_id === f.organisation_id);

// ⚠ UNE VISITE TECHNIQUE N'EST PAS UN CHANTIER, et on la reconnaît enfin.
// Le commentaire précédent disait qu'elles arrivaient « sans état ET sans
// aucune date », faute de mieux — il annonçait que le test tomberait le jour
// où le relevé passerait la valeur. Ce jour est venu : `statut_d1` est
// transmis depuis le 22/09/2026, et les trois visites techniques portent bien
// une `date_debut_prevue`. L'ancien test les comptait donc comme des
// chantiers ; il ne se voyait pas, aucune n'ayant d'`etat`.
export const estVisiteTechnique = (c) => c.statut_d1 === 'visite_technique';
const estUnChantier = (c) => !estVisiteTechnique(c)
  && (!!c.etat || !!c.date_debut_prevue || !!c.work_start_at);
const devisOuvert = (v) => !['signe', 'refuse', 'expire'].includes(v.statut);
// ⚠ « ENVOYÉ » SE LIT SUR LE DEVIS, PAS SUR LE SUIVI. `rgd_devis.statut`
// distingue déjà `brouillon` de `envoye` — au 25/09/2026, un brouillon et trois
// envoyés. La distinction existait donc dans les données avant d'exister à
// l'écran ; il n'y avait rien à inventer, juste à cesser de les confondre.
// `vu` est du vocabulaire Costructor : un devis consulté par le client a bien
// été envoyé.
const devisEnvoye = (v) => ['envoye', 'vu'].includes(v.statut);

// ⚠ C'EST L'AGENDA QUI DIT SI LE RENDEZ-VOUS EXISTE ENCORE, pas le CRM.
// Une visite technique naît d'un événement Google intitulé « Visite technique :
// … » ; le rendez-vous vit là-bas, et il peut y être déplacé ou annulé sans que
// personne ne vienne le dire ici. On relit donc l'agenda plutôt que de faire
// confiance à une date recopiée.
//
// Le rapprochement se fait par le JOUR, pas par le titre : le chantier reprend
// la date de l'événement au moment où il est créé, alors que les deux libellés
// divergent dès la première correction — l'agenda dit « murs humides » là où le
// chantier a gardé « mur humides ».
//
// ⚠ LA FENÊTRE RELEVÉE EST J-7 → J+30. Au-delà, l'absence d'événement ne prouve
// rien : une visite prévue dans deux mois n'est pas encore relevée. D'où le
// second terme de la règle — une visite à venir compte, même sans événement.
// ⚠ CE MOTIF EXISTE EN DEUX EXEMPLAIRES ET NE PEUT PAS ÊTRE PARTAGÉ.
// L'autre vit dans `supabase/functions/relever-agenda/index.ts` du dépôt
// backend, sous le nom `MOTIF_VISITE` : ce fichier-ci est un module de
// navigateur, celui-là du Deno côté serveur, aucun ne peut importer l'autre.
//
// Là-bas il décide si l'événement laisse son e-mail et sa description dans la
// base ; ici, si le dossier compte comme un rendez-vous. Élargir l'un sans
// l'autre fait remonter des visites que l'écran ne reconnaît pas, ou l'inverse
// — et dans les deux cas le défaut est SILENCIEUX. Les changer ensemble.
const VISITE = /^\s*visite\s+technique/i;
// ⚠ LE SET PORTE AUSSI L'HEURE DU DERNIER RELEVÉ (`releveLe`), et c'est ce qui
// empêche de lire « absent de l'agenda » là où il faut lire « pas encore
// relevé ». Voir `visiteEnCours`. On le pose SUR le Set plutôt que de rendre
// une paire : six écrans passent déjà ce Set, et changer leur appel pour un
// renseignement dont un seul se sert coûterait plus que ça ne rapporte.
//
// ⚠ ON PREND LE MAXIMUM SUR TOUT L'AGENDA RGD, pas sur les seules visites : un
// relevé qui n'a rien rapporté n'écrit aucune visite, mais il a bien eu lieu.
export function joursDeVisite(agenda) {
  const jours = new Set();
  let releveLe = '';
  for (const e of agenda || []) {
    if (e.activity !== 'rgd') continue;
    const q = String(e.synced_at || '');
    if (q > releveLe) releveLe = q;
    if (!e.day) continue;
    if (VISITE.test(String(e.title || ''))) jours.add(String(e.day).slice(0, 10));
  }
  jours.releveLe = releveLe;
  return jours;
}

// Quels devis comptent à quelle étape.
//
// ⚠ CE N'EST PAS TOUJOURS « LE SIGNÉ », et c'est tout l'objet de cette table.
// À « Devis en cours » rien n'est encore signé : compter les signés afficherait
// une colonne vide sur l'onglet où l'on vient précisément voir ce qu'on est en
// train de chiffrer. Chaque étape compte donc les devis QUI L'Y ONT MISE — les
// mêmes que lit `etapeParLesFaits`, sans quoi un dossier serait rangé dans un
// onglet par un devis et chiffré par un autre.
//
// ⚠ À « DEVIS ACCEPTÉ » ET À « CHANTIER EN COURS », UN DEVIS DÉJÀ FACTURÉ NE
// COMPTE PLUS (10/11/2026, Élodie : « les montants de [devis] accepté, mets le
// montant du dernier devis signé en avant, parce que là ça fait un doublon sur
// un projet déjà facturé » ; étendu le 11/11 à sa demande : « fais la même
// chose pour les chantiers en cours »). Un client dont le chantier est fini
// revient dans le cycle quand il rachète des travaux, et il traîne alors TOUS
// ses devis signés — ceux du chantier terminé comme celui qui arrive.
//
// ⚠ ET LE DOUBLON RÉPARÉ LE 10/11 EST REVENU LE LENDEMAIN EN CHANGEANT
// D'ÉTAPE : c'est ce qui vaut la seconde demande, et c'est la leçon à retenir.
// Thibaud Prié affichait 48 985 € à « Devis accepté », ramenés à 22 732 ; son
// chantier au planning commence le 11/11, il est donc passé à « Chantier en
// cours » — où la règle ne s'appliquait pas, et où les 48 985 € sont
// réapparus, 26 253 € de chantier déjà facturé compris. Une règle posée sur
// une seule étape ne tient que jusqu'à ce que le dossier en change.
//
// ⚠ LE CRITÈRE EST LA FACTURE, PAS LA DATE, et c'est sa phrase qui le dit :
// « un projet déjà facturé ». `facture` est posé par Costructor au départ de la
// facture. Prendre « le dernier signé » au sens strict aurait donné le même
// nombre chez elle, mais perdu les TRANCHES : trois devis signés pour un même
// chantier à venir ne vaudraient plus que le dernier.
//
// ⚠ CE QUE LE CRITÈRE NE SAIT PAS FAIRE, ET IL FAUT LE SAVOIR : il ne distingue
// pas l'ancien chantier d'un ACOMPTE du chantier qui tourne. Deux tranches d'un
// même chantier en cours, l'une déjà facturée en acompte et l'autre non, ne
// compteraient que pour la seconde. Mesuré en base le 11/11/2026 : sur toute la
// base, UN SEUL dossier mêle du signé facturé et du signé non facturé — Prié,
// celui d'Élodie — et chez lui le facturé est bien l'ancien chantier. Le jour
// où ce cas apparaîtra, c'est le rattachement devis → chantier qu'il faudra,
// pas un critère plus fin sur la facture.
//
// ⚠ MAIS « CHANTIER TERMINÉ » GARDE SON TOTAL, et ce n'est pas un oubli : là,
// tout est facturé par construction. Y écarter le facturé afficherait zéro
// partout — ou, par le repli, le seul dernier devis d'un chantier qui en
// comptait trois. Ce montant-là répond à « combien ce chantier a-t-il valu »,
// pas à « qu'est-ce qui reste à faire ».
const DEVIS_DE_L_ETAPE = {
  devis_encours: (v) => devisOuvert(v) && !devisEnvoye(v),
  devis_envoye: devisEnvoye,
  devis_accepte: (v) => v.statut === 'signe' && !v.facture,
  chantier_encours: (v) => v.statut === 'signe' && !v.facture,
  chantier_termine: (v) => v.statut === 'signe',
};

// Les étapes où le montant répond à « qu'est-ce qui reste à faire » — donc
// celles qui écartent le déjà-facturé, et les seules où le repli ci-dessous a
// un sens. Écrites une fois : la liste du filtre et celle du repli qui se
// répondent sont la première chose qui diverge.
const ETAPES_SANS_DEJA_FACTURE = ['devis_accepte', 'chantier_encours'];

/** Les étapes où un montant de devis a un sens. */
export const etapeAvecMontant = (etape) => !!DEVIS_DE_L_ETAPE[etape];

/**
 * Le montant HT des devis de cette personne à cette étape.
 *
 * ⚠ UNE SEULE DÉFINITION, LUE PAR LA FICHE ET PAR LE TABLEAU (25/09/2026) :
 * deux calculs séparés auraient fini par ne plus dire la même chose, et l'écart
 * se serait vu comme une erreur de l'un des deux écrans.
 *
 * Rend 0 aux étapes où aucun devis n'existe encore — l'appelant distingue
 * « zéro » de « rien à montrer » avec `etapeAvecMontant`.
 */
export function montantDevisDe(f, devis, etape) {
  return devisDeLEtape(f, devis, etape)
    .reduce((t, v) => t + (Number(v.montant_ht) || 0), 0);
}

/**
 * Tout ce que cette personne a signé, facturé ou non.
 *
 * ⚠ CE N'EST PAS `montantDevisDe(f, devis, 'devis_accepte')`, ET LA NUANCE EST
 * NÉE LE 10/11/2026 : depuis qu'« accepté » écarte les devis déjà facturés, ce
 * montant-là répond à « qu'est-ce qui reste à faire ». L'analyse Meta Ads pose
 * une autre question — « combien ce lead a-t-il rapporté » — et la réponse
 * inclut ce qui est déjà facturé : un lead converti et payé n'a pas rapporté
 * zéro. Elle appelait la première faute de seconde ; sans celle-ci, un lead à
 * trois devis signés et facturés n'aurait plus compté que pour le dernier.
 */
export function montantSigneDe(f, devis) {
  return (devis || [])
    .filter(v => memeQue(v, f) && v.statut === 'signe')
    .reduce((t, v) => t + (Number(v.montant_ht) || 0), 0);
}

/**
 * Les devis de cette personne à cette étape — la sélection, pas la somme.
 *
 * ⚠ SORTIE DE `montantDevisDe` LE 04/11/2026, pour que le pipeline puisse
 * compter ce qui dort sans refaire la sélection de son côté. Deux sélections
 * auraient fini par ne plus désigner les mêmes devis, et l'écart se serait lu
 * comme une erreur de l'un des deux écrans — c'est exactement ce qui venait
 * d'arriver aux MONTANTS.
 */
export function devisDeLEtape(f, devis, etape) {
  const compte = DEVIS_DE_L_ETAPE[etape];
  if (!compte) return [];
  const siens = (devis || []).filter(v => memeQue(v, f) && compte(v));
  if (siens.length) return siens;
  if (!ETAPES_SANS_DEJA_FACTURE.includes(etape)) return devisNonSigneDeLEtape(f, devis, etape);
  // ⚠ LE REPLI EXISTE POUR NE PAS AFFICHER « 0 € » SUR UN DOSSIER QUI VAUT
  // QUELQUE CHOSE. RGD facture souvent un acompte dès la signature : le devis
  // porte alors `facture`, le chantier n'a pas commencé, et le dossier reste à
  // « Devis accepté ». Sans ce repli, sa colonne tomberait à zéro — ce qui se
  // lirait comme une donnée manquante, pas comme une facture déjà partie.
  // On reprend alors le DERNIER devis signé, au sens propre de la demande.
  //
  // ⚠ IL COUVRE « CHANTIER EN COURS » DEPUIS LE 11/11/2026, et il y est encore
  // plus nécessaire qu'à « Devis accepté » : un chantier qui tourne a souvent
  // reçu sa facture d'acompte, et c'est précisément l'étape où l'on regarde
  // combien vaut le chantier. Sans le repli, le filtre neuf y aurait fabriqué
  // des colonnes vides là où il n'y a rien de vide.
  const signes = (devis || []).filter(v => memeQue(v, f) && v.statut === 'signe');
  const quand = (v) => String(v.date_signature || v.date_envoi || v.date_creation || '');
  const dernier = (l) => l.reduce((a, b) => (quand(b) >= quand(a) ? b : a));
  if (signes.length) return [dernier(signes)];
  return devisNonSigneDeLEtape(f, devis, etape);
}

/**
 * Le devis à montrer quand la fiche est passée au-delà de l'envoi SANS
 * qu'aucun devis ne soit signé.
 *
 * ⚠ NÉ LE 07/12/2026 (Élodie : « même si le devis n'est pas accepté, je
 * voudrais quand même voir le montant du devis »). Granger, Pontpoint : le
 * client a signé le 06/12, Mickael a modifié le devis le 07 au matin, et
 * Costructor a remis la version en cours à « ouvert » — la signature reste
 * sur la version écartée. La fiche était à « Devis accepté », sans un devis
 * signé : la colonne affichait « — » sur un dossier de 16 715 €.
 *
 * On prend alors le DERNIER devis encore vivant (ni refusé ni expiré), un
 * devis parti chez le client avant un brouillon. Le montant est le bon, il
 * n'est simplement pas signé : `montantNonSigne` permet à l'écran de le dire.
 */
function devisNonSigneDeLEtape(f, devis, etape) {
  if (!ETAPES_APRES_ENVOI.includes(etape)) return [];
  const vivants = (devis || []).filter(v => memeQue(v, f) && devisOuvert(v));
  if (!vivants.length) return [];
  const partis = vivants.filter(devisEnvoye);
  const l = partis.length ? partis : vivants;
  const quand = (v) => String(v.date_envoi || v.date_creation || '');
  return [l.reduce((a, b) => (quand(b) >= quand(a) ? b : a))];
}
const ETAPES_APRES_ENVOI = ['devis_accepte', 'chantier_encours', 'chantier_termine'];

/** Le montant affiché à cette étape vient-il d'un devis NON signé ? */
export function montantNonSigne(f, devis, etape) {
  if (!ETAPES_APRES_ENVOI.includes(etape)) return false;
  if ((devis || []).some(v => memeQue(v, f) && v.statut === 'signe')) return false;
  return devisNonSigneDeLEtape(f, devis, etape).length > 0;
}


/**
 * Les devis envoyés de cette personne, chacun avec ses relances automatiques.
 *
 * Rend, du plus récent au plus ancien :
 *   [{ numero, envoyeLe, relances: [{ rang, le }] }]
 *
 * ⚠ LA DATE D'ENVOI VIENT DE `date_envoi`, PAS DE `updated_at` NI DU STATUT :
 * c'est la date à laquelle Costructor a réellement expédié le devis, et c'est
 * elle qui arme le calendrier des relances côté serveur. En afficher une autre
 * ferait un écran qui contredit la tâche.
 *
 * ⚠ ON NE GARDE QUE LES ENVOIS RÉUSSIS (`statut = envoye`) : la table conserve
 * aussi les échecs, avec leur motif. Les montrer ici ferait lire « relancé le
 * 17/10 » sur un message qui n'est jamais parti — l'inverse de ce que cette
 * colonne doit dire. Les échecs se regardent dans la table, pas dans une liste
 * de dates.
 *
 * ⚠ ET LES RELANCES SE RATTACHENT AU DEVIS, PAS À LA PERSONNE : quelqu'un peut
 * avoir deux devis en attente, relancés chacun de leur côté.
 */
export function envoisDevisDe(f, devis, envois) {
  return (devis || [])
    .filter(v => memeQue(v, f) && devisEnvoye(v) && v.date_envoi)
    .map(v => ({
      numero: v.numero || '',
      envoyeLe: String(v.date_envoi).slice(0, 10),
      relances: (envois || [])
        .filter(e => e.devis_id === v.id
                  && e.nature === 'relance_devis'
                  && e.statut === 'envoye'
                  && e.envoye_le)
        .map(e => ({ rang: Number(e.rang) || 0, le: String(e.envoye_le).slice(0, 10) }))
        .sort((a, b) => a.rang - b.rang),
    }))
    .sort((a, b) => b.envoyeLe.localeCompare(a.envoyeLe));
}


// La fin des travaux d'une personne : la plus récente de ses chantiers terminés
// (13/10/2026, filtre de période de l'onglet « Chantier terminé »).
//
// ⚠ PAS `date_passage_termine` EN PREMIER : c'est le jour où le chantier a été
// MARQUÉ terminé, pas celui où il l'a été — mesuré le 13/10/2026, 13 chantiers
// sur 24 portent le même 19/06/2026, un marquage en lot. La fin des travaux du
// devis (`work_end_at`) est renseignée sur 19 sur 24 ; à défaut la fin prévue,
// et en dernier recours le jour du marquage, plutôt que rien.
export function finDeChantierDe(f, chantiers) {
  return (chantiers || [])
    .filter(c => memeQue(c, f) && estUnChantier(c) && c.etat === 'termine')
    .map(c => String(c.work_end_at || c.date_fin_prevue || c.date_passage_termine || '').slice(0, 10))
    .filter(Boolean)
    .sort()
    .pop() || '';
}

// L'étape lue sur les FAITS seuls. Elle ne dépend d'aucune saisie, donc elle
// ne ment pas — mais elle ne sait rien avant le premier devis.
export function etapeParLesFaits(f, chantiers, devis, joursVisite) {
  const miens = chantiers.filter(c => memeQue(c, f));
  const ch = miens.filter(estUnChantier);
  if (ch.some(c => c.etat === 'en_cours')) return 'chantier_encours';
  if (ch.some(c => c.etat === 'termine')) return 'chantier_termine';
  const dv = devis.filter(v => memeQue(v, f));
  // ⚠ SEUL UN DEVIS SIGNÉ VAUT ACCEPTATION. Voir l'en-tête : l'état
  // `demarrage` d'un chantier ne le prouve pas, il vient de l'ancien système
  // et peut précéder toute signature.
  if (dv.some(v => v.statut === 'signe')) return 'devis_accepte';
  if (dv.some(devisEnvoye)) return 'devis_envoye';
  if (dv.some(devisOuvert)) return 'devis_encours';
  // ⚠ LE RENDEZ-VOUS EST LE DERNIER FAIT, et il vient après les devis à dessein :
  // quelqu'un chez qui on a déjà signé n'est plus « en rendez-vous », même si
  // une visite reste au calendrier.
  if (miens.filter(estVisiteTechnique).some(c => visiteEnCours(c, joursVisite))) return 'rdv';
  return null;
}

// ⚠ LA FENÊTRE GARANTIE RELEVÉE : J-7 → J+30. C'est un PLANCHER, pas la
// couverture réelle — et la nuance décide du sens de l'erreur.
//
// Le cron relève ces jours-là, toujours. L'écran Agenda en relève d'autres au
// passage, ceux de la semaine qu'on ouvre : la couverture réelle est donc plus
// large, mais elle dépend de ce que quelqu'un a consulté, ce qu'aucun code ne
// peut savoir.
//
// ⚠ NE PAS L'ÉLARGIR À CE QUE L'ÉCRAN *PEUT* COUVRIR. Au-delà de ce plancher,
// l'absence d'événement ne prouve rien, et c'est la date qui décide — lecture
// prudente. Élargir la constante ferait l'erreur inverse, la seule qui coûte :
// une visite supprimée dans Google, un jour que personne n'a ouvert, passerait
// pour encore présente.
//
// Le défaut qui reste est une imprécision, pas une faute : une visite à J+45
// relevée par l'écran sera traitée par sa date alors qu'on sait ce que l'agenda
// en dit. La forme propre n'est pas d'agrandir ce nombre mais de tenir un
// registre des jours relevés — un jour relevé et vide ne laisse aucune trace
// dans `agenda_events`, donc il ne peut pas se déduire des données. Personne ne
// le réclame aujourd'hui.
// (Plus lue par `visiteEnCours` depuis le 30/11/2026 : voir plus bas.)
const FENETRE_RELEVEE = { avant: 7, apres: 30 };

const decalerDeJours = (n) =>
  new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

// Une visite technique compte-t-elle ?
//
// ⚠ OUI DÈS QU'ELLE EXISTE, ET PLUS RIEN NE LA FAIT RECULER (30/11/2026,
// Élodie : « je ne veux pas que le dossier recule automatiquement, je voudrais
// avoir la main dessus […] s'il n'y a pas de mise à jour sur le dossier, il
// faut le laisser en rdv, et quand un devis est en création sur Costructor, il
// doit passer en "devis en cours" »).
//
// La règle d'avant laissait l'agenda décider : une visite absente de Google
// dans la fenêtre relevée (J-7 → J+30) valait annulation, et une visite passée
// sortait de cette fenêtre au bout de sept jours. Résultat constaté le 30/11 :
// Thomas Mougne, vu le 19/11, était RETOMBÉ en « Nouvelle demande » et sa
// fiche ne montrait plus le rendez-vous ; toutes les autres visites de plus
// d'une semaine avaient été avancées à la main pour ne pas subir le même sort.
//
// Désormais :
//   • un rendez-vous posé met le dossier en « RDV » et l'y laisse ;
//   • un devis Costructor (brouillon compris) le fait avancer — `etapeParLesFaits`
//     et `etapeDeDemande` lisent les devis AVANT la visite ;
//   • pour le faire reculer (annulation, erreur), c'est un humain qui change le
//     statut — « Nouveau prospect » ou « Perdu » —, et `remiseAZeroChoisie`
//     fait respecter ce choix tant qu'aucun fait plus récent n'arrive.
//
// `joursVisite` n'est plus lu ici. Le paramètre reste pour ne pas toucher aux
// six écrans qui le passent ; `joursDeVisite` garde son usage d'affichage.
function visiteEnCours(c, _joursVisite) {
  return !!String(c.date_debut_prevue || c.work_start_at || '').slice(0, 10);
}

/**
 * LA VISITE QUI A FAIT RANGER LA FICHE DANS L'ONGLET « RDV ».
 *
 * ⚠ ELLE SE LIT SUR LE CHANTIER, PAS SUR L'AGENDA, et ce n'est pas un détail :
 * c'est `date_debut_prevue` d'un chantier « visite technique » qui décide du
 * classement (voir `etapeParLesFaits`). Rapprocher l'agenda par le nom pour
 * afficher une date donnerait, sur une personne revue deux fois, une date
 * différente de celle qui l'a rangée là — une colonne qui contredit son propre
 * onglet.
 *
 * ⚠ ELLE NE PORTE PAS L'HEURE : `date_debut_prevue` est un `date` en base.
 * L'heure vit dans `agenda_events`, que l'appelant joint par `source_event_id`
 * — le lien EXACT, posé par le relevé. Une visite sur six ne l'a pas (mesuré le
 * 30/09/2026) : sans événement, la date seule, jamais une heure inventée.
 *
 * ⚠ LA PLUS PROCHE À VENIR D'ABORD. Deux visites en cours sont rares mais
 * possibles (une reportée, l'ancienne encore dans la fenêtre relevée) : c'est
 * celle qu'on va honorer qu'on veut lire, pas la plus ancienne.
 */
export function visiteDeLaFiche(f, chantiers, joursVisite) {
  const aujourdhui = decalerDeJours(0);
  const jourDe = (c) => String(c.date_debut_prevue || c.work_start_at || '').slice(0, 10);
  const miennes = (chantiers || [])
    .filter(c => memeQue(c, f) && estVisiteTechnique(c) && visiteEnCours(c, joursVisite))
    .sort((a, b) => jourDe(a).localeCompare(jourDe(b)));
  return miennes.find(c => jourDe(c) >= aujourdhui) || miennes[miennes.length - 1] || null;
}

/**
 * Le SMS de confirmation parti pour CETTE visite, s'il est parti.
 *
 * ⚠ ON NE REND QUE LES ENVOIS RÉUSSIS : la table garde aussi les échecs, avec
 * leur motif. Afficher « confirmé le 27/10 » sur un message qui n'est jamais
 * parti dirait l'inverse de ce qui s'est passé — c'est la même règle que pour
 * les relances de devis, et pour la même raison.
 *
 * ⚠ LA TRACE EST ICI, PAS CHEZ LE PRESTATAIRE : le journal de l'expéditeur dit
 * qu'un SMS est parti, il ne dit pas POUR QUELLE VISITE. Le rattachement n'existe
 * que dans `rgd_envois_auto.chantier_id`.
 */
export function confirmationSmsDe(visite, envois) {
  if (!visite) return null;
  const e = (envois || []).find(x => x.chantier_id === visite.id
    && x.nature === 'confirmation_rdv'
    && x.statut === 'envoye'
    && x.envoye_le);
  return e ? { le: e.envoye_le } : null;
}

// L'étape d'une fiche `rgd_clients`. Les deux tables sont passées en argument
// pour que l'appelant qui en tient déjà une copie ne la relise pas à chaque
// ligne — `etapesRgd()` ci-dessous les lit une fois pour toutes.
// ⚠ LE PLANNING CHANTIER FAIT FOI SUR LES DATES (11/11/2026, Élodie : « je
// voudrais que les chantiers en cours de la base clients & prospects soient
// connectés avec le planning chantier. Sur Costructor il y a des dates de
// chantier mais les dates ne sont pas souvent respectées, je voudrais que ça
// prenne en compte les dates du planning vu que c'est rattaché à une fiche
// projet »).
//
// ⚠ ET ELLE A RAISON SUR LES DONNÉES : mesuré en base le 10/11/2026, AUCUN
// chantier ne porte l'état `en_cours`. La colonne « Chantier en cours » du
// pipeline ne se remplissait donc que par une saisie à la main. Les dates que
// Costructor transmet sont celles du dernier devis signé : chez Thibaud Prié,
// `work_end_at` annonçait déjà le 02/12/2026 sur un chantier marqué TERMINÉ.
//
// Le planning, lui, est tenu à la main par Élodie, dossier par dossier : c'est
// la seule source où un report se corrige. Il l'emporte donc, et dans les deux
// sens :
//   • une ligne de planning qui couvre aujourd'hui → CHANTIER EN COURS ;
//   • toutes les lignes passées → CHANTIER TERMINÉ ;
//   • une ligne à venir ne dit rien : les travaux ne sont pas commencés, ce
//     sont les devis qui décident, comme avant.
//
// ⚠ CE QUE ÇA CHANGE LE JOUR OÙ C'EST ÉCRIT : RIEN. Les deux chantiers
// planifiés commencent le 16/11 et le 04/01. C'est voulu — la règle n'invente
// aucun état, elle attend que le calendrier arrive.
//
// ⚠ ON LIT LA TABLE ENTIÈRE, PAS `chantiersPlanifies()`, et c'est délibéré :
// cette fonction-là masque les chantiers qu'on ne nous a pas partagés. À
// l'étape d'un dossier, ce filtre ferait DEUX VÉRITÉS — la direction verrait
// « Chantier en cours » et un chargé d'affaires « Devis accepté » sur la même
// fiche. Le partage décide de ce qu'on peut LIRE du planning, pas de l'état
// d'une affaire. Et `scope.rgd` filtre déjà les fiches elles-mêmes.
const aujourdhuiIso = () => new Date().toISOString().slice(0, 10);

// ⚠ UNE FIN DÉCLARÉE L'EMPORTE SUR LES DATES (12/11/2026, Élodie : « un bouton
// pour déclarer la fin du chantier »). Déclarer la fin AUJOURD'HUI doit faire
// passer le dossier à « Chantier terminé » TOUT DE SUITE : sans ce test, la
// ligne couvrirait encore la journée en cours (`finDe` rend alors le jour
// même, donc `>= auj`), et le dossier serait resté « en cours » jusqu'à
// minuit — un clic sans effet visible, qu'on reclique.
export function etapeDuPlanning(x, planning = db.t('rgd_planning')) {
  const siennes = (planning || []).filter(c =>
    (c.fiche_id && c.fiche_id === x.id) || (c.demande_id && c.demande_id === x.id));
  if (!siennes.length) return null;
  const auj = aujourdhuiIso();
  const vivantes = siennes.filter(c => !c.fin_reelle);
  // ⚠ `finAuJour` ET NON `finDe` (12/11/2026) : un chantier dont la durée
  // prévue est passée mais dont personne n'a déclaré la fin est TOUJOURS en
  // cours. Avec `finDe`, le dossier serait repassé à « chantier terminé » tout
  // seul au lendemain de la date prévue — sans que rien ne se soit passé sur
  // le chantier.
  if (vivantes.some(c => String(c.date_debut) <= auj && finAuJour(c) >= auj)) return 'chantier_encours';
  if (vivantes.some(c => String(c.date_debut) > auj)) return null;
  return 'chantier_termine';
}

// ⚠ DE NOUVEAUX TRAVAUX CHEZ UN CLIENT DONT LE CHANTIER EST FINI (10/11/2026,
// Élodie : « son chantier est terminé mais il y a eu un nouveau devis entre temps
// pour faire d'autres travaux sur ce même chantier. Je voudrais que lorsque l'on
// détecte un nouveau devis en cours, envoyé ou accepté ça le prenne en compte dans
// le statut d'avancement du projet quand le chantier est terminé »).
//
// ⚠ « NOUVEAU » NE SE LIT PAS SUR UNE DATE, ET TROIS ESSAIS L'ONT MONTRÉ —
// mesurés en base le 10/11/2026, pas supposés. Comparer la date du devis au
// DÉBUT du chantier remontait DIX dossiers finis depuis des mois ; à sa FIN
// PRÉVUE, huit. Ce sont pour la plupart des tranches d'un même chantier, qu'un
// client signe au fil des travaux — la synchronisation les réunit exprès sous
// un seul chantier. Et comparer à la fin RÉELLE ne marche pas davantage :
// `work_end_at` suit le dernier devis signé, donc elle a déjà sauté jusqu'aux
// travaux neufs — chez Thibaud Prié elle vaut déjà le 02/12/2026.
//
// Ce qui distingue un devis à venir d'une tranche ancienne, ce n'est pas QUAND
// il a été écrit, c'est QU'IL RESTE QUELQUE CHOSE À FAIRE :
//   • il n'est pas encore facturé (`facture`, que Costructor pose au départ de
//     la facture) ;
//   • ses travaux ne sont pas finis : aucune date de fin, ou une fin à venir.
// Sur toute la base, un seul client coche les deux cases — celui qu'Élodie a
// signalé. Les huit autres sortis par les essais précédents ont tous leurs devis
// facturés et leurs travaux terminés : ils restent à « Chantier terminé ».
//
// ⚠ ET LE CHANTIER QUI TOURNE L'EMPORTE TOUJOURS, c'est sa seconde phrase :
// « si le chantier est en cours et qu'il y a un nouveau devis », le dossier ne
// bouge pas. Un devis neuf ne fait donc JAMAIS reculer un chantier en cours.
const travauxPasFinis = (v) => {
  const fin = String(v.work_end_at || '').slice(0, 10);
  return !fin || fin >= new Date().toISOString().slice(0, 10);
};

export function etapeDesTravauxNeufs(f, chantiers, devis) {
  const miens = (chantiers || []).filter(c => memeQue(c, f) && estUnChantier(c));
  // Aucun chantier fini : il n'y a rien à relancer. Un chantier en cours :
  // il garde la main, quoi qu'il arrive côté devis.
  if (!miens.some(c => c.etat === 'termine')) return null;
  if (miens.some(c => c.etat === 'en_cours')) return null;
  const neufs = (devis || []).filter(v => memeQue(v, f)
    && !v.facture && !['refuse', 'expire'].includes(v.statut) && travauxPasFinis(v));
  if (!neufs.length) return null;
  if (neufs.some(v => v.statut === 'signe')) return 'devis_accepte';
  if (neufs.some(devisEnvoye)) return 'devis_envoye';
  return 'devis_encours';
}

export function etapeDeFiche(f, chantiers, devis, joursVisite) {
  // Indésirable passe AVANT tout, perdu compris : c'est un jugement sur la
  // personne, et aucun chantier ni devis ne doit le faire oublier.
  if (f.statut_suivi === 'indesirable') return 'indesirable';
  if (f.statut === 'perdu' || f.statut_suivi === 'perdu') return 'archives';
  // Lu, pas brut : « rejetee » se lit « nouveau_prospect », donc il passe par
  // `etapeParLesFaits` comme lui au lieu de tomber dans le repli « demande ».
  const brut = statutSuiviLu(f.statut_suivi);
  // ⚠ UNE REMISE À « NOUVEAU PROSPECT » CHOISIE SORT ICI, AVANT TOUT LE RESTE
  // — avant les faits, avant les devis dormants, et avant le planning. C'est
  // ce qui la rend visible : passer après le planning l'aurait annulée sur
  // tout dossier qui porte un chantier, c'est-à-dire exactement ceux qu'on
  // veut pouvoir remettre au début. C'est la troisième exception à « les faits
  // font avancer, jamais reculer », et la seule que l'utilisateur déclenche.
  if (brut === 'nouveau_prospect' && remiseAZeroChoisie(f, chantiers, devis)) return 'demande';
  const faits = etapeParLesFaits(f, chantiers, devis, joursVisite);
  // ⚠ LES FAITS FONT AVANCER UNE ÉTAPE SAISIE À LA MAIN, JAMAIS RECULER
  // (13/10/2026, Élodie : « quand un brouillon se crée sur Costructor, je
  // voudrais que la fiche projet passe automatiquement à l'étape devis en
  // cours »). Avant, une valeur posée à la main l'emportait toujours : une
  // fiche passée en « RDV planifié » y restait alors que son devis était déjà
  // écrit. Un fait en retard sur la saisie ne la défait pas — on peut savoir
  // avant Costructor qu'un devis est en route.
  const e = !JAMAIS_RENSEIGNE.includes(brut)
    ? plusAvancee(ETAPE_DU_STATUT[brut] || 'demande', faits)
    : (faits || 'demande');
  // ⚠ LA SEULE RÈGLE OÙ UN FAIT DÉFAIT UNE SAISIE, et il faut le dire.
  // Partout ailleurs une valeur posée à la main l'emporte. Ici c'est cette
  // valeur même qui a expiré : quelqu'un a écrit « devis accepté » il y a plus
  // de six mois, et depuis rien n'a commencé. Respecter la saisie garderait le
  // dossier en tête de liste pour toujours, ce qui est précisément ce que la
  // règle vient corriger.
  if (e === 'devis_accepte' && devisDormant(f, devis)) return 'archives';
  // ⚠ LE PLANNING PASSE AVANT TOUT CE QUI RESTE, saisie comprise — c'est le
  // sens de la demande : ses dates font foi. Il ne touche pas aux étapes HORS
  // CYCLE : un dossier en SAV y reste, et les perdus comme les indésirables
  // sont sortis plus haut. Il passe aussi avant les travaux neufs ci-dessous :
  // un client dont le chantier tourne aujourd'hui n'est pas « Devis accepté ».
  const duPlanning = etapeDuPlanning(f);
  if (duPlanning && !ETAPES_HORS_CYCLE.includes(e)) return duPlanning;
  // ⚠ LA SECONDE RÈGLE OÙ UN FAIT DÉFAIT UNE SAISIE, et la seule qui fasse
  // RECULER un dossier dans le cycle. Elle ne se déclenche qu'à une étape, la
  // dernière : un client dont tout est fini et qui rachète des travaux. Partout
  // ailleurs la règle de l'en-tête tient — les faits font avancer, jamais reculer.
  //
  // ⚠ ELLE EST POSÉE APRÈS L'ARCHIVAGE DES DEVIS DORMANTS, EXPRÈS : un dossier
  // qui revient ici a un chantier TERMINÉ derrière lui, ce n'est pas une affaire
  // qui traîne. L'archiver le ferait disparaître de la liste de travail au
  // moment précis où il y a quelque chose à y faire.
  //
  // ⚠ ELLE NE TOUCHE NI AU SAV, NI AUX ARCHIVES, NI AUX INDÉSIRABLES : ces trois
  // étapes sont hors cycle et sortent plus haut, ou ne valent pas
  // `chantier_termine`.
  if (e === 'chantier_termine') {
    const neuf = etapeDesTravauxNeufs(f, chantiers, devis);
    if (neuf) return neuf;
  }
  return e;
}

// La plus avancée de deux étapes du cycle. Hors du cycle (archives,
// indésirable), la saisie l'emporte : on n'en sort pas par un fait.
export function plusAvancee(saisie, faits) {
  const a = ORDRE_ETAPES.indexOf(saisie), b = ORDRE_ETAPES.indexOf(faits);
  return a >= 0 && b > a ? faits : saisie;
}

// L'étape d'une demande du formulaire du site : son statut, que ses DEVIS
// peuvent faire avancer (13/10/2026). Costructor rattache un devis au CONTACT
// de la demande quand l'e-mail correspond, et sans cette lecture le brouillon
// d'un client encore « demande » ne le déplaçait pas.
//
// ⚠ LES DEVIS SONT LUS ICI PAR DÉFAUT, pas exigés de l'appelant : la to do
// list et la fiche ouvrent une demande sans avoir la table sous la main, et un
// écran qui oublierait de la passer rangerait la même demande ailleurs. Les
// chantiers et l'agenda suivent la même règle, pour la même raison.
//
// ⚠ ET UNE VISITE TECHNIQUE COMPTE ICI AUSSI (17/11/2026, Élodie : « on a fait
// nouvelle demande et on a calé un rendez-vous mais la fiche projet ne se
// trouve pas dans rdv […] ça doit se mettre automatiquement »).
//
// Une demande saisie dans le CRM N'A PAS de ligne `rgd_clients` : elle vit dans
// `rgd_demandes` seule. Poser un rendez-vous depuis sa fiche écrit l'événement
// Google et un chantier « visite technique » rattaché au même CONTACT (voir
// `poserRendezVous` dans `rgd-projet.js`) — mais rien n'écrit son statut, et
// cette fonction ne lisait que les devis. Le dossier restait donc à « Nouvelle
// demande » avec un rendez-vous dans trois jours, alors que la MÊME affaire
// portée par une fiche `rgd_clients` passait bien à « RDV » : `etapeParLesFaits`
// y lit la visite depuis le 23/09. Deux chemins, deux rangements — exactement
// ce que l'en-tête de ce fichier interdit.
//
// ⚠ LA VISITE VIENT APRÈS LES DEVIS, comme dans `etapeParLesFaits` : quelqu'un
// chez qui on a déjà chiffré n'est plus « en rendez-vous », même si une visite
// reste au calendrier. Et comme là-bas, c'est l'AGENDA qui dit si le
// rendez-vous tient encore (`visiteEnCours`) — un rendez-vous annulé dans
// Google fait ressortir la demande de l'onglet, sans geste.
//
// ⚠ LES CHANTIERS VONT AUSSI À `remiseAZeroChoisie`, et ce n'est pas un détail :
// sans eux, une remise à « nouveau prospect » faite hier l'emporterait sur un
// rendez-vous pris aujourd'hui. C'est la seconde moitié de la règle du
// 12/11/2026 — « un fait postérieur reprend la main ».
export function etapeDeDemande(d, devis = scope.rgd('rgd_devis'),
  chantiers = scope.rgd('rgd_chantiers'),
  joursVisite = joursDeVisite(scope.rgd('agenda_events'))) {
  if (d.statut === 'indesirable') return 'indesirable';
  if (d.statut === 'perdu') return 'archives';
  const siennes = (chantiers || []).filter(c => memeQue(c, d) && estVisiteTechnique(c));
  // ⚠ MÊME RÈGLE QUE POUR UNE FICHE (12/11/2026) : une remise à « nouveau
  // prospect » choisie l'emporte, avant le planning comme avant les devis.
  if (statutSuiviLu(d.statut) === 'nouveau_prospect'
      && remiseAZeroChoisie(d, siennes, devis)) return 'demande';
  // Une demande aussi peut être planifiée (`demande_id`) : même règle, sans
  // quoi la même affaire se rangerait ailleurs selon qu'elle a une fiche ou non.
  const duPlanning = etapeDuPlanning(d);
  if (duPlanning) return duPlanning;
  const siens = (devis || []).filter(v => memeQue(v, d));
  const faits = siens.some(v => v.statut === 'signe') ? 'devis_accepte'
    : siens.some(devisEnvoye) ? 'devis_envoye'
    : siens.some(devisOuvert) ? 'devis_encours'
    : siennes.some(c => visiteEnCours(c, joursVisite)) ? 'rdv' : null;
  return plusAvancee(ETAPE_DU_STATUT[d.statut] || 'demande', faits);
}

// ⚠ UNE FICHE N'ENTRE DANS LA FRISE QUE SI ELLE VIENT D'UNE PROSPECTION, OU
// SI ELLE A DÉPASSÉ LA PREMIÈRE ÉTAPE. Les 147 fiches Costructor dorment à
// « nouveau_prospect » : sans ce garde, elles rempliraient « Nouvelle demande »
// de gens qui ne sont pas des demandes.
//
// ⚠ `google_calendar` A ÉTÉ AJOUTÉ LE 24/09/2026, et son absence coûtait cher.
// Une fiche née d'une visite technique posée dans l'agenda EST une demande —
// c'en est même la forme la plus nette. Tant qu'elle restait hors de cette
// liste, elle ne se voyait qu'à partir de l'étape « RDV » : la ramener à
// « Nouvelle demande » la faisait DISPARAÎTRE de l'écran, sans message et sans
// trace. Mickael l'a signalé en croyant l'avoir supprimée — « il s'est
// supprimé, remets-le-moi » —, et il n'avait aucune raison de penser autre
// chose : la ligne s'évanouissait.
//
// Ce garde protège des fiches QUI N'ONT JAMAIS ÉTÉ DES DEMANDES — l'annuaire
// Costructor repris en bloc. Il n'a jamais eu pour but d'écarter une personne
// dont on a noté le rendez-vous.
//
// ⚠ ET UN STATUT POSÉ À LA MAIN SUFFIT, DEPUIS LE 12/11/2026. Mesuré à
// l'écran avant de livrer : une fiche Costructor remise à « nouveau prospect »
// QUITTAIT « Chantier terminé » sans arriver dans « Nouvelle demande » — ce
// garde l'écartait. Élodie aurait vu la ligne s'évanouir, exactement comme
// Mickael le 24/09. Le défaut aurait été pire que celui qu'on corrigeait.
//
// Quelqu'un qui pose un statut sur une fiche s'en occupe : elle entre dans la
// frise, quelle que soit son origine. Les 147 fiches Costructor qui dorment
// n'ont, elles, jamais été touchées — elles restent dehors.
export const estProspectParSource = (f) => !!f.apporteur_id || f.source === 'meta_ads'
  || f.source === 'Formulaire site' || f.source === 'manuel'
  || f.source === 'google_calendar' || !!f.statut_suivi_le;

// Les sept étapes avec leur compte, sur la même population que l'écran
// « Clients & prospects ». C'est ce que lit le pipeline de la vue d'ensemble.
export function etapesRgd() {
  const fiches = scope.rgd('rgd_clients');
  const demandes = scope.rgd('rgd_demandes');
  const chantiers = scope.rgd('rgd_chantiers');
  const devis = scope.rgd('rgd_devis');
  // Les jours de visite se calculent UNE FOIS : le faire par fiche relirait
  // l'agenda deux cents fois pour le même résultat.
  const joursVisite = joursDeVisite(scope.rgd('agenda_events'));

  const comptes = Object.fromEntries(ETAPES_CLES.map(k => [k, 0]));
  // ⚠ L'ARGENT SE COMPTE DANS LA MÊME BOUCLE QUE LES PERSONNES (04/11/2026,
  // Élodie : « je veux que cette pipeline soit connectée en permanence avec le
  // tableau de bord Clients & prospects […] les données ne coordonnent pas du
  // tout »). Le pipeline avait son propre calcul, sur une population
  // différente : il additionnait des devis par STATUT, sans regarder où en
  // était la personne. Mesuré ce jour-là, les quatre écarts :
  //   · « Devis en cours » valait 139 627,40 € pour 6 devis — les ENVOYÉS
  //     compris —, quand la liste en montre 47 492,70 € pour 3 ;
  //   · « Devis envoyé » n'affichait AUCUN montant : 92 134,70 € invisibles ;
  //   · « Devis accepté » portait les 833 655,31 € de TOUS les devis signés, y
  //     compris ceux de gens dont le chantier est en cours ou terminé — que la
  //     liste, elle, range à leur étape ;
  //   · « Chantier en cours » affichait 0 €, parce qu'il additionnait les
  //     chantiers à l'état `en_cours` et qu'aucun ne porte cet état.
  // Désormais le montant d'une étape est la somme des devis DES PERSONNES
  // qu'elle compte, par `devisDeLEtape` — la fonction que la liste utilise
  // déjà. Les deux écrans ne peuvent plus diverger : c'est le même calcul sur
  // la même population, pas deux calculs qu'on espère d'accord.
  const montants = Object.fromEntries(ETAPES_CLES.map(k => [k, 0]));
  // Combien de dossiers de l'étape portent un devis : à « Devis en cours »,
  // une partie n'en a pas encore, et un montant seul laisserait croire à une
  // somme sur l'onglet entier. « Clients & prospects » le dit déjà ainsi.
  const chiffres = Object.fromEntries(ETAPES_CLES.map(k => [k, 0]));
  const leursDevis = Object.fromEntries(ETAPES_CLES.map(k => [k, []]));

  const ranger = (x, e) => {
    comptes[e] += 1;
    const siens = devisDeLEtape(x, devis, e);
    if (!siens.length) return;
    chiffres[e] += 1;
    leursDevis[e].push(...siens);
    montants[e] += siens.reduce((t, v) => t + (Number(v.montant_ht) || 0), 0);
  };

  // ⚠ LES QUATRE TABLES SONT PASSÉES, PAS RELUES PAR LIGNE : `etapeDeDemande`
  // sait les lire seule, et le ferait deux cents fois pour le même résultat.
  for (const d of demandes) ranger(d, etapeDeDemande(d, devis, chantiers, joursVisite));
  for (const f of fiches) {
    const e = etapeDeFiche(f, chantiers, devis, joursVisite);
    if (e === 'demande' && !estProspectParSource(f)) continue;
    ranger(f, e);
  }
  return ETAPES_RGD.map(e => ({
    ...e,
    n: comptes[e.key],
    montant: montants[e.key],
    chiffres: chiffres[e.key],
    devis: leursDevis[e.key],
    avecMontant: etapeAvecMontant(e.key),
  }));
}

// ---------------------------------------------------------------- écriture
// Changer l'étape d'une personne, c'est écrire son STATUT — il n'y a pas
// d'autre levier, et c'est voulu : un bouton qui déplacerait l'affichage sans
// écrire mentirait dès le relevé suivant.
//
// ⚠ UN SEUL CHEMIN D'ÉCRITURE DEPUIS LE 25/09/2026, et c'est tout le lot 3.
// Il y en avait deux : une fiche venue de l'application RGD s'écrivait là-bas,
// une fiche née dans le CRM s'écrivait ici — parce que la synchronisation
// reposait `statut_suivi` et `statut` à chaque passage, donc écrire dans le
// reflet n'aurait pas tenu trente minutes. Elle a cessé de les reposer
// (`rgd_clients_et_demandes_sortent_du_releve`) : le CRM est la source, et il
// n'y a plus qu'une adresse.
//
// ⚠ CE QUI A DISPARU AVEC LE SECOND CHEMIN : le renvoi des champs portables
// vers Costructor et l'email à l'apporteur. Le premier est une décision de
// Mickael du 25/09 — le CRM est la base de référence ; le second est inerte,
// `apporteur_id` étant nul sur les 192 fiches.
//
// Cette fonction est la SEULE porte : la liste, la fiche et le pipeline
// l'appellent tous les trois. Deux chemins auraient dérivé l'un de l'autre à la
// première correction — c'est déjà arrivé, l'écran Clients s'en était fabriqué
// un second, replié ici le 25/09.
// ⚠ LA DATE DE RELANCE SE POSE ICI, ET NULLE PART AILLEURS (30/09/2026).
// `ecrireStatut` est la seule porte par laquelle un statut change — le
// tableau, la fiche et le pipeline passent tous par elle —, donc c'est le seul
// endroit où la date ne peut pas être oubliée. La poser dans l'écran aurait
// laissé les deux autres chemins muets.
//
// ⚠ ELLE NE S'ÉCRASE PAS : repasser par « Relance 2 » après avoir corrigé un
// statut ne redate pas une relance déjà faite. On ne pose que ce qui est vide,
// et la fiche permet de corriger à la main — c'est l'humain qui tranche quand
// il sait mieux.
// ⚠ LES TROIS COLONNES SE DÉCLARENT ICI, et les deux écrans les lisent : la
// fiche en montre les trois, le tableau en corrige une. Une liste recopiée dans
// un écran aurait dérivé au premier ajout.
export const COL_RELANCE = ['relance_1_le', 'relance_2_le', 'relance_3_le'];
const CHAMP_RELANCE = {
  relance_1: 'relance_1_le', relance_2: 'relance_2_le', relance_3: 'relance_3_le',
};
const RANG_DU_STATUT = { relance_1: 1, relance_2: 2, relance_3: 3 };

// Le jour LOCAL. ⚠ Jamais `toISOString()` : celui-ci rend de l'UTC, et une
// relance passée à 23 h serait datée du lendemain — même piège que les horaires
// de l'agenda. Écrit une seule fois : il sert à POSER la date et à BORNER les
// champs de saisie, et deux calculs du même jour finiraient par ne plus dire le
// même jour, une nuit sur deux.
export function aujourdhui() {
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

/**
 * « Qui est cette personne », depuis l'annuaire — quatre réponses.
 *
 * ⚠ ELLE ÉCRIT DEUX COLONNES, ET C'EST TOUTE SA RAISON D'ÊTRE. Le menu de
 * l'annuaire mêle deux vocabulaires que le CRM tient séparés : `statut` dit ce
 * qu'EST la fiche (prospect, client, partenaire), `statut_suivi` où en est
 * l'affaire — et « indésirable » vit dans le second, parce que c'est lui que
 * `etapeDeFiche` lit pour ranger la fiche dans son onglet. Demander à l'écran
 * de choisir sa colonne au cas par cas aurait fait deux chemins d'écriture
 * pour un seul menu.
 *
 * ⚠ ON N'EFFACE `statut_suivi` QUE S'IL VAUT « indésirable ». Le vider à chaque
 * passage en « Client » emporterait un « devis accepté » ou un « chantier en
 * cours » posé ailleurs : la fiche changerait d'étape dans le dos de celui qui
 * voulait seulement dire que cette personne est un client.
 *
 * ⚠ ET « indésirable » NE TOUCHE PAS À `statut` : quelqu'un reste le client
 * qu'il a été. On range la personne, on ne réécrit pas son histoire — et c'est
 * ce qui permet de la remettre telle qu'elle était.
 */
export async function ecrireStatutAnnuaire({ uuid, valeur }) {
  const { db } = await import('./db.js');
  const ligne = db.byId('rgd_clients', uuid);
  const patch = valeur === 'indesirable'
    ? { statut_suivi: 'indesirable' }
    : { statut: valeur };
  if (valeur !== 'indesirable' && ligne?.statut_suivi === 'indesirable') {
    patch.statut_suivi = null;
  }
  return db.update('rgd_clients', uuid, patch)
    .then(l => ({ ok: true, ligne: l }))
    .catch(e => ({ ok: false, motif: String(e.message || e).slice(0, 80) }));
}

// ⚠ « A SIGNÉ UN DEVIS » SE DIT ICI, UNE SEULE FOIS. L'annuaire s'en sert pour
// garder quelqu'un qui a signé même si son étape l'a porté ailleurs depuis — un
// devis accepté dormant depuis six mois part aux archives, et la personne
// disparaîtrait de l'annuaire sans que rien ne le dise.
// Le rattachement passe par `memeQue` : contact OU organisation, comme partout
// ailleurs dans ce fichier — un professionnel n'a que la seconde.
export const aSigneUnDevis = (f, devis) =>
  devis.some(v => memeQue(v, f) && v.statut === 'signe');

export async function ecrireStatut({ uuid, cible, statut }) {
  const { db } = await import('./db.js');
  const table = cible === 'demande' ? 'rgd_demandes' : 'rgd_clients';
  const champ = cible === 'demande' ? 'statut' : 'statut_suivi';
  // ⚠ ON DATE CHAQUE SAISIE, PAS SEULEMENT « nouveau prospect » (12/11/2026).
  // Seule cette valeur-là en a besoin aujourd'hui, mais la dater à part aurait
  // laissé une date périmée derrière elle : poser « RDV planifié » puis
  // revenir à « nouveau prospect » aurait comparé le dernier fait à la date
  // d'une saisie bien plus ancienne. Une colonne qui dit « la dernière fois
  // qu'on a touché au statut » ne ment dans aucun cas.
  //
  // ⚠ C'EST LA PORTE UNIQUE, et c'est ce qui rend la règle tenable : la fiche,
  // le tableau et les flèches d'étape passent tous par ici. Un second chemin
  // d'écriture poserait le statut sans la date, et le dossier se remettrait à
  // obéir aux faits sans que rien ne le dise.
  const patch = { [champ]: statut, [cible === 'demande' ? 'statut_le' : 'statut_suivi_le']:
    new Date().toISOString() };

  const champDate = CHAMP_RELANCE[statut];
  if (champDate) {
    const ligne = db.byId(table, uuid);
    if (!ligne?.[champDate]) patch[champDate] = aujourdhui();
  }

  // `db.update` remet la ligne dans le cache : il n'y a rien à avancer à la
  // main, et le redessin la retrouve à sa place.
  // ⚠ ELLE REND AUSSI LA LIGNE FRAÎCHE, et ce n'est pas un bonus : `db.update`
  // REMPLACE la ligne du cache, donc celle que l'écran tenait est orpheline. Le
  // tableau en a besoin pour redessiner la cellule des relances sans tout
  // redessiner — la date que cette fonction vient de poser est dedans.
  return db.update(table, uuid, patch)
    .then(ligne => ({ ok: true, ligne }))
    .catch(e => ({ ok: false, motif: String(e.message || e).slice(0, 80) }));
}

/**
 * La date d'une relance, corrigée à la main.
 *
 * ⚠ UNE SEULE PORTE POUR LES TROIS COLONNES, et ce n'est pas du rangement : la
 * date se pose toute seule dans `ecrireStatut`, la fiche la corrige, et depuis
 * le 01/10/2026 le tableau aussi — trois chemins sur la même colonne. Cet écran
 * s'était déjà fabriqué un second chemin d'écriture pour le statut et les deux
 * ont vécu séparément trois jours ; on ne le refait pas.
 *
 * ⚠ LE RANG EST VÉRIFIÉ CONTRE LA LISTE, jamais interpolé dans un nom de
 * colonne : un rang venu du DOM désignerait une colonne inventée — la requête
 * échouerait, ou pire toucherait autre chose. Même raison que la liste blanche
 * des sous-traitants.
 *
 * ⚠ UNE RELANCE NE SE DATE PAS DANS LE FUTUR : c'est un appel qui a eu lieu, et
 * une année tapée de travers donnerait un « il y a -340 j ». Le refus est ici
 * et non dans l'écran, pour que les deux répondent pareil ; les champs portent
 * `max` en plus, qui grise les jours à venir dans le calendrier mais **ne
 * garantit rien** — un `max` dépassé rend la valeur invalide, il ne l'empêche
 * pas, et la frappe au clavier passe outre.
 *
 * Un jour vide EFFACE la date : c'est le seul moyen de défaire une relance
 * posée par un changement de statut fait par erreur.
 */
export async function majDateRelance({ uuid, cible, rang, jour }) {
  const col = COL_RELANCE[Number(rang) - 1];
  if (!col) return { ok: false, motif: `rang de relance inconnu (${rang})` };
  if (jour && jour > aujourdhui()) {
    return { ok: false, motif: 'une relance se date au jour de l’appel, pas dans le futur' };
  }
  const { db } = await import('./db.js');
  const table = cible === 'demande' ? 'rgd_demandes' : 'rgd_clients';
  try {
    const ligne = await db.update(table, uuid, { [col]: jour || null });
    return { ok: true, colonne: col, ligne };
  } catch (e) { return { ok: false, motif: String(e.message || e).slice(0, 90) }; }
}

/**
 * Laquelle des trois relances le tableau propose de dater — `null` si aucune.
 *
 * ⚠ LE STATUT SEUL DÉCIDE, ET C'EST UNE DEMANDE DU 01/10/2026 : « propose la
 * date de relance que quand on clique sur relance 1, relance 2 ou relance 3 ».
 * Une première version repliait sur la dernière date posée, puis sur R1 — donc
 * un champ de saisie vide sur CHAQUE ligne de l'onglet, y compris sur des
 * dossiers que personne n'a jamais rappelés. Un champ proposé est une question
 * posée : la poser sur un nouveau prospect invite à dater un appel qui n'a pas
 * eu lieu, et met un rang (« R1 ») sur une fiche que rien ne range là.
 *
 * ⚠ CE N'EST PAS UNE RESTRICTION DE DROIT, C'EST L'ORDRE DES GESTES : on passe
 * la fiche en relance, et la date apparaît — déjà posée au jour même par
 * `ecrireStatut`, prête à être corrigée. Le menu de statut est dans la colonne
 * d'à côté.
 */
export function rangRelanceDuStatut(statut) {
  return RANG_DU_STATUT[statut] || null;
}

// La dernière relance d'une ligne, et depuis combien de jours. ⚠ On prend la
// PLUS RÉCENTE des trois et non `relance_3_le` : une fiche peut être à la
// relance 2, et une date posée à la main peut être postérieure à une autre.
// ⚠ `rang` EST LE RANG DE LA COLONNE, PAS LE NOMBRE DE DATES POSÉES (corrigé le
// 01/10/2026) : `dates.length` valait 1 sur une fiche où seule la relance 2
// porte une date, et la pastille affichait « R1 ». Le cas était rare tant que
// les dates se posaient toutes seules dans l'ordre ; il ne l'est plus depuis
// qu'on les saisit à la main dans le tableau.
export function derniereRelance(ligne) {
  const posees = COL_RELANCE
    .map((c, i) => ({ jour: ligne?.[c], rang: i + 1 }))
    .filter(x => x.jour)
    .sort((a, b) => (a.jour < b.jour ? -1 : a.jour > b.jour ? 1 : 0));
  if (!posees.length) return null;
  const { jour, rang } = posees[posees.length - 1];
  const d = new Date(`${jour}T12:00:00`);
  const jours = Math.round((Date.now() - d.getTime()) / 86400000);
  return { jour, jours, rang, nb: posees.length };
}
