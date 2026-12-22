// Espace BTP Expertise : le cabinet pilote son activité ici, sans quitter le CRM.
// Les écrans lisent les données communes (affaires, contacts, activités) filtrées sur
// l'activité « btp », et deux référentiels qui lui appartiennent : fiches DTU et mails types.
import { db } from '../data/db.js';
import { idsDe, urlAgenda, VUES as VUES_CALENDRIER, CLES_AGENDA, modeEmploi } from '../agenda.js';
import { scope } from '../data/scope.js';
import {
  ACTIVITIES, CHANNELS, weightedAmount, stagesDe, stageOf, missionDe, etapeEquivalente, estNouveauLead, estEngagee, ORIGINE_PAR_CANAL, ORIGINE_DEFAUT, NIVEAUX_BTP, niveauxExpertiseParCharge, CAPACITE_BTP,
  HONORAIRES_AMO, MISSIONS_BTP, couleurMission, niveauDe, pointsDe,
  MATRICE_AMO, tauxSuggere, honorairesAmo, PHASES_AMO, FRONTIERE_AMO, FICHE_CHARGE_BTP,
  REMUNERATION_BTP, partRemuneration, partChargeAffaires, tauxCabinetBtp,
  POSITIONNEMENT_EXPERTISE, TYPOLOGIE_EXPERTISE, OFFRE_EXPERTISE_NOTE, QUALIF_EXPERTISE_V6,
  QUALIF_EXPERTISE_REGLE, niveauExpertise, GRAVITE_EXPERTISE, GRAVITE_REGLE, SPECIALISTES_EXPERTISE,
} from '../data/schema.js';
import {
  esc, eur, daysSince, fmtDate, contactName, dealParty, userName, toast,
  openModal, closeModal, confirm, terms, hit,
  searchInput, bindSearch, restoreFocus, csvDownload, marqueResponsable,
  PERIODS, isoDay,
} from '../ui.js';
// Le formulaire de rendez-vous est celui de l'écran Agenda de RGD : il en a été
// SORTI le 30/09/2026 pour servir ici aussi, jamais recopié.
import { formulaireEvenement } from './evenement-form.js';
import { formulaireEmetteur, enregistrerEmetteur } from './btp-factures.js';
import { cartesSourcesBtp } from './btp-sources.js';
import { openDeal, dealForm, moveStage, assignerResponsable, candidatsResponsable, ficheAJour } from './deal.js';
import { contactForm, openContact } from './contacts.js';
import { orgForm, openOrg } from './organisations.js';
import { coquilleEspace, poserEspace, kpiEspace, archiverFiche, restaurerFiche, supprimerDefinitivement, estActive } from './espace.js';
import {
  CROCHETS, champsDe, remplir, donneesDossier, emailDu,
  LIENS_CABINET, CLE_LIENS, poserLiens,
  mailHtml, URL_LOGO, URL_LOGO_PUBLIC, ouvrirCompose, telechargerEml, copierMiseEnPage,
} from './btp-mail.js';
import { champsHonoraires, resultatsHonoraires, questionsComplexite } from './btp-amo.js';
import {
  suiviObjectifs, objectifsVolume, enregistrerObjectifsVolume,
  objectifs as objectifsCa, objectifAnnuel, enregistrerObjectifs, ecoule,
} from '../data/chiffres.js';
import { imprimerFicheDeal } from './btp-fiche.js';
import { vivierBtpPage } from './btp-vivier.js';
import { apporteursBtpPage } from './btp-apporteurs.js';
import { ouvrirCorbeilleBtp } from './btp-corbeille.js';
import { corbeilleBtpEnAttente } from '../data/btp-corbeille.js';
import { TARIFS_EXPERTISE } from '../data/schema.js';
import { grilleTarifsBtp, GRILLE_DEFAUT, enregistrerTarifsBtp, projectionCapacite, enregistrerRemunerationBtp, REMUNERATION_DEFAUT } from '../data/tarifs-btp.js';
import { DEPS_FREQUENTS, REGIONS, nomDep, codeAffiche, libelleDep, normal, chercherDepartements, communesDe, chercherCommunes,
  propresDe, departementsDuRayon, secteurDepuisZones, zonesPropres, zonesDepuisSecteur } from '../data/zones-btp.js';

const KEY = 'btp';
const act = () => ACTIVITIES[KEY];
const isBtp = (row) => !!row && (row.activities || []).includes(KEY);
// ⚠ DEUX LISTES, ET LA DIFFÉRENCE COMPTE. `dealsTous` est le portefeuille du
// cabinet tel que les droits le rendent ; `deals` est ce que la VUE choisie
// laisse voir. Tout l'espace lit la seconde — tableau de bord, pipelines,
// charge, CA, pile des leads — donc filtrer ici les sert tous sans en
// retoucher un seul, et aucun écran ne peut « oublier » de suivre. La
// première ne sert qu'à savoir si une fiche appartient à quelqu'un : sans
// elle, une fiche dont l'affaire est hors vue se lirait comme une fiche sans
// affaire, donc comme un contact de l'annuaire commun.
const dealsTous = () => scope.deals().filter(d => d.activity === KEY);
const deals = () => scope.btpVue(dealsTous());
const activities = () => {
  const ids = new Set(deals().map(d => d.id));
  return scope.activities().filter(a => (a.deal_id && ids.has(a.deal_id))
    || isBtp(db.byId('contacts', a.contact_id)) || isBtp(db.byId('organisations', a.organisation_id)));
};

// Les cinq écrans du cabinet, présentés comme le tableau de bord RGD Renova :
// un menu vertical à gauche, le contenu à droite. « BTP Expertise » reste une ligne
// du menu Pilotage du CRM ; cette coquille vit à l'intérieur de la page.
// Le menu de l'espace, rangé par NATURE DE TRAVAIL (29/09/2026, découpage
// donné par Mickael). Il était plat : neuf entrées à la file, où « DTU » — un
// référentiel qu'on consulte — voisinait avec « Facturation », qu'on tient.
//
// ⚠ LE MENU NE FAIT QU'UN SEUL NIVEAU DE GROUPE, et le découpage demandé en
// voulait deux (Missions → Expertise → Check-list, Rapport). Trois niveaux
// d'indentation dans une colonne de 200 px se lisent mal, et `coquilleEspace`
// ne sait pas les rendre. Quand la check-list et le rapport existeront, le
// choix sera entre deux groupes « EXPERTISE » et « AMO » portant chacun ses
// trois écrans, ou des onglets À L'INTÉRIEUR de l'écran du métier. À trancher
// à ce moment-là, avec les écrans sous les yeux — pas avant.
//
// ⚠ LES ADRESSES RESTENT PLATES. Le routeur du CRM ne lit que deux segments
// après le croisillon : `#/btp/expertise/checklist` n'irait nulle part, il
// faudra `#/btp/checklist-expertise`. Le menu peut s'emboîter, pas l'adresse.
const ONGLETS = [
  { hash: '#/btp', label: 'Tableau de bord' },
  // ⚠ IL A QUITTÉ LE GROUPE « MISSIONS » LE 05/10/2026, demandé par Élodie :
  // « je voudrais que "chargés d'affaires" soit en dessous de tableau de
  // bord ». Il y était rangé parce qu'une mission se confie à quelqu'un —
  // mais cet écran ne porte pas des missions : il porte le réseau, sa charge,
  // le barème de points et la grille de rémunération. On l'ouvre pour
  // RÉPARTIR, pas pour travailler un dossier, et c'est ce qui le met à côté
  // du tableau de bord plutôt que dans la pile des deux métiers.
  { hash: '#/btp/charges', label: "Chargés d'affaires" },
  // ⚠ UNE SEULE ENTRÉE DEPUIS LE 07/12/2026 (Élodie : « je voudrais une page
  // missions avec deux onglets "expertise" et "AMO" pour alléger le menu »).
  // Elle en remplaçait SIX : les deux métiers et leurs quatre outils.
  // ⚠ LES QUATRE OUTILS NE SONT PAS PERDUS : la check-list et le rapport sont
  // deux boutons de L'EN-TÊTE DE LA FICHE PROJET depuis le 08/12/2026 (Élodie :
  // « je voudrais retrouver ces boutons en haut entre fiche projet et le
  // dossier »). Ils ont d'abord vécu dans l'en-tête du pipeline, du 07 au
  // 08/12 : là-bas ils ouvraient la LISTE des visites, et il fallait retrouver
  // son client dedans. Sur la fiche, ils portent l'affaire.
  // ⚠ LEURS ADRESSES VIVENT TOUJOURS, `#/btp/expertise` et `#/btp/amo`
  // comprises : des liens déjà partis les portent, et elles ouvrent la page
  // Missions sur le bon onglet.
  { hash: '#/btp/missions', label: 'Missions',
    ici: (h) => HASHS_MISSIONS.some(x => h === x) },
  // Ce qui alimente le cabinet : les clients à venir, et les gens à recruter.
  { label: 'Prospection', sous: [
    { hash: '#/btp/base', label: 'Base de données' },
    { hash: '#/btp/vivier', label: 'Vivier Experts & AMO' },
    // 15/12/2026 : ceux qui envoient des clients au cabinet, et leur commission.
    { hash: '#/btp/apporteurs', label: 'Apporteurs d’affaires' },
  ] },
  // ⚠ PAS DE REPLI ICI, CONTRAIREMENT À RGD (demandé le 29/09/2026 : « je veux
  // que documentation soit comme missions, prospection et autres »). Il avait
  // été posé repliable en reprenant le motif de l'espace RGD — mais là-bas le
  // groupe replié en compte cinq, qu'on n'ouvre qu'en cas de pépin, alors
  // qu'ici la documentation se consulte en travaillant. Les quatre groupes de
  // BTP se lisent donc de la même façon, et le menu ne demande aucun clic pour
  // montrer ce qu'il contient.
  { label: 'Documentation', sous: [
    { hash: '#/btp/dtu', label: 'DTU' },
    // ⚠ L'ÉCRAN S'APPELLE « FORMATION » DEPUIS LE 29/09/2026 (demandé par
    // Mickael), ET SON ADRESSE NE CHANGE PAS. Il ne portait que l'atlas ; il
    // porte maintenant trois choses qui s'apprennent ensemble — les fiches,
    // les signaux d'alerte et les vingt visites guidées. « Atlas visuels »
    // décrivait un tiers du contenu.
    // Un nom d'écran se renomme, une adresse se casse : `#/btp/atlas` est
    // écrite dans des liens déjà partis et dans le CLAUDE.md du dépôt.
    { hash: '#/btp/atlas', label: 'Formation' },
    { hash: '#/btp/mails', label: 'Mails & modèles' },
  ] },
  // Le groupe « Communication » (08/10/2026), le même que chez RGD Renova moins
  // les Réalisations, que le cabinet n'a pas. Placé sous « Documentation »,
  // qui porte « Formation » — même rang que chez RGD. Direction seule : le groupe
  // entier sort du menu des autres.
  // ⚠ REPLIABLE DEPUIS LE 12/10/2026, comme chez RGD et pour la même demande.
  // ⚠ IL EST LE SEUL GROUPE PLIABLE DE CET ESPACE, ET ÇA NE CONTREDIT PAS LA
  // DÉCISION DU 29/09 : celle-ci portait sur « Documentation », qu'on consulte
  // EN TRAVAILLANT — Mickael voulait quatre groupes qui se lisent pareil. La
  // communication, elle, est à la direction et ne s'ouvre pas tous les jours ;
  // c'est le même usage que le groupe « Autres » de RGD, qui est replié.
  { label: 'Communication', pliable: true, sous: [
    { hash: '#/btp/communication', label: 'Calendrier réseaux sociaux' },
    { hash: '#/btp/analyse', label: 'Analyse' },
  ] },
  // `bas: true` le pousse au pied du menu, séparé par un trait : on n'ouvre pas
  // la facturation pour travailler un dossier, on l'ouvre pour clore un mois.
  // ⚠ REPLIABLE DEPUIS LE 12/10/2026 (demandé par Élodie le jour où
  // « Communication » l'est devenu). Il est donc comme son homonyme de RGD :
  // en bas, séparé par un trait, et replié.
  // ⚠ IL NE PORTE QU'UNE ENTRÉE, et le repli la cache quand même — c'est
  // assumé. La raison n'est pas de gagner de la place sur une ligne, c'est que
  // deux groupes voisins dont un seul porte une flèche se lisent comme un
  // défaut : la régularité du menu vaut plus ici que le clic économisé.
  { label: 'Autres', bas: true, pliable: true, sous: [
    { hash: '#/btp/facturation', label: 'Facturation' },
  ] },
];
// Enveloppe un écran dans la coquille commune aux espaces de structure.
// ⚠ EXPORTÉE POUR LES CINQ ÉCRANS D'OUTILS (`btp-checklist.js`,
// `btp-rapport.js`, `btp-amo-checklist.js`, `btp-amo-rapport.js`,
// `btp-atlas.js`). Recopier le menu là-bas aurait donné deux listes à tenir, et
// la seconde aurait cessé de suivre au premier ajout — le genre d'écart qui ne
// se voit que le jour où un écran n'allume plus rien dans la colonne.
// ⚠ LE SÉLECTEUR DE VUE ET SON BANDEAU (07/10/2026, demandés « même
// fonctionnement que RGD Renova »). Ils vivent dans `cadreBtp`, donc sur TOUS
// les écrans du cabinet, les cinq écrans d'outils compris.
//
// ⚠ CE N'EST PAS SE CONNECTER À SA PLACE, et la différence n'est pas théorique :
// l'usurpation ferait signer les écritures par quelqu'un d'autre et
// l'historique cesserait de dire qui a fait quoi. Seule la population
// regardée change ; les droits, les boutons et la signature restent ceux de
// la direction, et le bandeau le dit.
export const selecteurVueBtp = () => {
  if (!scope.isDirection) return '';
  const vue = scope.vueBtp;
  const nomDirection = scope.producteursDirectionBtp()
    .map(u => u.full_name || u.email).filter(Boolean).join(' · ') || 'La direction';
  return `<label class="esp-vue${vue !== 'direction' ? ' est-filtree' : ''}">
    <span>Vue</span>
    <select id="btp-vue-charge" aria-label="Regarder l’espace comme">
      <option value=""${!vue ? ' selected' : ''}>Toute l’équipe</option>
      <option value="direction"${vue === 'direction' ? ' selected' : ''}>${esc(nomDirection)}</option>
      ${scope.chargesBtp().map(u => `<option value="${esc(u.id)}"${vue === u.id ? ' selected' : ''}>${
        esc(u.full_name || u.email || 'sans nom')}</option>`).join('')}
    </select></label>`;
};

// ⚠ RIEN À DIRE SUR LA VUE PAR DÉFAUT : un bandeau qui énonce l'état normal à
// chaque ouverture cesse d'être lu, et il prend la place de ce qu'on vient
// voir. Même arbitrage que côté RGD le 06/10/2026.
const bandeauVueBtp = () => {
  const vue = scope.vueBtp;
  if (!vue || vue === 'direction') return '';
  const u = db.byId('profiles', vue);
  return `<div class="alert esp-vue-bandeau"><b>👁</b><div>
    <b>Vous regardez l’espace comme ${esc(u?.full_name || 'ce membre de l’équipe')}.</b>
    Les missions, les leads et les fiches affichés sont les siens, et les
    chiffres — CA, charge, objectifs — sont calculés sur eux seuls. Les fiches
    que personne ne porte, partenaires et courtiers compris, restent communes.
    Vos droits ne changent pas : ce que vous écrivez reste signé de votre nom.
    </div></div>`;
};

// Une entrée qui n'ouvrirait qu'un « réservé à la direction » est une porte
// peinte au mur : elle sort du menu des autres.
const RESERVES_DIRECTION_BTP = ['#/btp/communication', '#/btp/analyse', '#/btp/apporteurs'];
const sansDirectionBtp = (liste) => liste
  .filter(o => !RESERVES_DIRECTION_BTP.includes(o.hash))
  .map(o => (o.sous ? { ...o, sous: sansDirectionBtp(o.sous) } : o))
  .filter(o => !o.sous || o.sous.length);
// Même règle que chez RGD (12/10/2026) : le groupe « Communication » est à la
// direction et ne porte rien d'un chargé d'affaires, donc pas de vue par personne.
// Les apporteurs sont ceux du cabinet, pas d'un chargé : pas de vue par personne.
const SANS_VUE_BTP = ['#/btp/communication', '#/btp/analyse', '#/btp/apporteurs'];

export const cadreBtp = (actif, titre, corps, reglages = {}) => coquilleEspace({
  actif, titre, corps: (SANS_VUE_BTP.includes(actif) ? '' : bandeauVueBtp()) + corps,
  commandes: SANS_VUE_BTP.includes(actif) ? undefined : selecteurVueBtp(),
  cle: KEY, marque: act().label, baseline: 'Expertise et conseil bâtiment',
  onglets: scope.isDirection ? ONGLETS : sansDirectionBtp(ONGLETS),
  ...reglages,
});

// ⚠ LE CADRE DES ÉCRANS OÙ L'ON FABRIQUE UN DOCUMENT : les deux check-lists
// et les quatre rapports du cabinet. Leur titre s'inscrit sur un bandeau bleu
// profond, celui du menu (Élodie, 09/12/2026). Il se demande en changeant
// UNE ligne — l'import — et pas en ajoutant un argument aux treize appels à
// `cadre()` que ces six écrans se partagent : un réglage à cocher treize fois
// finit toujours par manquer quelque part.
export const cadreDocBtp = (actif, titre, corps) =>
  cadreBtp(actif, titre, barreRetourFiche() + corps, { teteProfonde: true });

// ⚠ REVENIR D'OÙ L'ON VIENT (11/12/2026, Élodie : « sur la fiche projet,
// quand on clique sur un livrable je voudrais que l'on puisse retourner en
// arrière sur la fiche projet »). La fiche projet est une FENÊTRE, pas un
// écran : elle ne laisse rien dans l'adresse, donc le bouton Précédent du
// navigateur ramenait l'écran de départ sans la rouvrir. C'est le lien qui
// porte le retour, en paramètre `retour=<affaire>`.
//
// ⚠ LA BARRE EST POSÉE ICI, PAS DANS LES SIX ÉCRANS : ils partagent déjà ce
// cadre, et un réglage à répéter six fois finit toujours par manquer quelque
// part — c'est la leçon du bandeau profond, deux jours plus tôt.
// ⚠ CHAQUE ÉCRAN DE DOCUMENT RÉÉCRIT SON ADRESSE à chaque geste
// (`ecrireAdresse`), en la reconstruisant de zéro à partir de son propre état.
// Le `retour=` posé par la fiche projet disparaissait donc au premier
// redessin, et la barre avec lui — mesuré : l'adresse passait de
// `?mission=d8b&retour=d8b` à `?mission=d8b` en moins d'une seconde.
// Les cinq écrans appellent ce gardien avant d'écrire.
export const garderRetour = (p) => {
  const r = new URLSearchParams(location.hash.split('?')[1] || '').get('retour');
  if (r) p.set('retour', r);
  return p;
};

const affaireDeRetour = () => {
  const id = new URLSearchParams(location.hash.split('?')[1] || '').get('retour');
  if (!id) return null;
  const d = db.byId('deals', id);
  return d ? { id, titre: d.title || 'la fiche projet' } : null;
};

function barreRetourFiche() {
  const d = affaireDeRetour();
  if (!d) return '';
  return `
    <div class="esp-retour">
      <button type="button" data-retour-fiche="${esc(d.id)}">
        ← Retour à la fiche projet
      </button>
      <span>${esc(d.titre)}</span>
    </div>`;
}

// ⚠ UN SEUL ÉCOUTEUR, SUR LE DOCUMENT. Les écrans se redessinent à chaque
// coche et un gestionnaire attaché au bouton disparaîtrait avec lui — même
// piège que le sélecteur de vue, juste en dessous.
let retourLie = false;
function lierRetourFiche() {
  if (retourLie) return;
  retourLie = true;
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-retour-fiche]');
    if (!b) return;
    const { openDeal } = await import('./deal.js');
    // ⚠ LA FICHE S'OUVRE PAR-DESSUS LE DOCUMENT, elle ne le remplace pas : on
    // garde sa place dans le relevé. Et si on y modifie quelque chose, l'écran
    // de dessous se redessine — `route()` écoute `hashchange`, comme pour le
    // sélecteur de vue plus bas.
    await openDeal(b.dataset.retourFiche,
      () => window.dispatchEvent(new Event('hashchange')));
  });
}
lierRetourFiche();

// ⚠ L'ÉCOUTEUR EST POSÉ UNE SEULE FOIS, SUR LE DOCUMENT, et pas sur le champ :
// l'en-tête est réécrit à chaque `draw()` d'un écran, donc un gestionnaire
// attaché au `<select>` disparaîtrait au premier redessin — et le sélecteur
// cesserait de répondre sans que rien ne le dise.
// ⚠ ON RE-ROUTE, ON NE RECHARGE PAS : `route()` écoute `hashchange`, et un
// `location.reload()` reprendrait toutes les données pour un changement qui ne
// touche qu'un filtre d'affichage.
let vueBtpEcoutee = false;
function ecouterLaVueBtp() {
  if (vueBtpEcoutee) return;
  vueBtpEcoutee = true;
  document.addEventListener('change', (e) => {
    const sel = e.target.closest('#btp-vue-charge');
    if (!sel) return;
    scope.poserVueBtp(sel.value);
    window.dispatchEvent(new Event('hashchange'));
  });
}
ecouterLaVueBtp();
const cadre = cadreBtp;
const poser = poserEspace;

const guard = (root) => {
  if (scope.activityKeys.includes(KEY)) return false;
  root.innerHTML = '<div class="card"><div class="empty">Vous n&rsquo;avez pas accès à l&rsquo;activité BTP Expertise.</div></div>';
  return true;
};

// Ouvrir une affaire depuis n'importe quelle carte, ligne ou pastille de l'écran.
// ⚠ UN GLISSEMENT NE DOIT PAS OUVRIR LA FICHE. Un depot reussi ne declenche pas
// de clic, mais un glissement RELACHE A COTE en declenche un dans plusieurs
// navigateurs : on relache une carte hors des colonnes et le panneau de
// l'affaire s'ouvre, sans qu'on ait rien demande. Le drapeau retombe au tour
// suivant de la boucle d'evenements, donc apres le clic parasite.
let glisseEnCours = false;

function lierAffaires(root, apres) {
  root.querySelectorAll('[data-deal]').forEach(el => el.onclick = () => {
    if (glisseEnCours) return;
    openDeal(el.dataset.deal, apres);
  });
}

/**
 * Deplacer une mission d'une etape a l'autre a la souris, sur les deux ecrans
 * de metier. Demande de Mickael le 25/09/2026.
 *
 * ⚠ CE N'EST PAS LE SEUL CHEMIN, ET C'EST VOLONTAIRE. L'etape se change aussi
 * depuis le panneau de l'affaire, qui reste le chemin au clavier — le
 * glisser-deposer n'est atteignable ni au clavier ni au doigt sur une tablette.
 * Le retirer du panneau ferait de cet ecran le seul moyen de travailler.
 *
 * ⚠ TOUT PASSE PAR `moveStage`, JAMAIS PAR UN `db.update` DIRECT : elle tient
 * l'historique d'etapes, rouvre une affaire gagnee qu'on ramene en arriere,
 * promeut le contact en client, inscrit l'evenement et previent a l'ecran. Un
 * raccourci ici ferait diverger le glisser-deposer du reste de l'application.
 */
function lierGlisser(root, apres) {
  root.querySelectorAll('.esp-card-deal[draggable="true"]').forEach(carte => {
    carte.addEventListener('dragstart', (e) => {
      glisseEnCours = true;
      e.dataTransfer.setData('text/plain', carte.dataset.deal);
      e.dataTransfer.effectAllowed = 'move';
      carte.classList.add('dragging');
    });
    carte.addEventListener('dragend', () => {
      carte.classList.remove('dragging');
      setTimeout(() => { glisseEnCours = false; }, 0);
    });
  });

  // Une meme mission ne se deplace qu'une fois par rendu : sans ce garde, deux
  // depots rapides enverraient deux ecritures concurrentes sur la meme ligne.
  const dejaBouge = new Set();
  root.querySelectorAll('.esp-col[data-cible]').forEach(col => {
    col.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      col.classList.add('over');
    });
    col.addEventListener('dragleave', (e) => {
      // `dragleave` part aussi en survolant un enfant : on ne retire la marque
      // que si le curseur a vraiment quitte la colonne.
      if (!col.contains(e.relatedTarget)) col.classList.remove('over');
    });
    col.addEventListener('drop', async (e) => {
      e.preventDefault();
      col.classList.remove('over');
      const id = e.dataTransfer.getData('text/plain');
      const vers = col.dataset.cible;
      if (!id || !vers || dejaBouge.has(id)) return;
      const d = db.byId('deals', id);
      // Repose dans sa propre colonne : rien a faire, et surtout pas une trace
      // dans l'historique pour un geste qui n'a rien change.
      if (!d || d.stage === vers) return;
      dejaBouge.add(id);
      await moveStage(d, vers);
      apres();
    });
  });
}

// Les commandes de l'agenda : choix de la vue, raccordement et détachement.
function lierAgenda(root, apres) {
  // Semaine précédente / suivante du dessin téléphone. Une semaine hors de la
  // fenêtre du relevé large (7 jours en arrière, 30 en avant) est relevée à la
  // demande, comme le fait l'agenda de RGD ; on redessine dès que la table change.
  root.querySelectorAll('[data-semaine]').forEach(b => b.onclick = async () => {
    const n = Number(b.dataset.semaine);
    decalageSemaine = n === 0 ? 0 : decalageSemaine + n;
    apres();
    const lundi = isoDay(lundiAgenda());
    if (Date.now() - (releveSemaines.get(lundi) || 0) < 5 * 60000) return;
    releveSemaines.set(lundi, Date.now());
    const dimanche = new Date(lundiAgenda()); dimanche.setDate(dimanche.getDate() + 6);
    try {
      await db.rpc('declencher_releve_agenda_fenetre', { du: lundi, au: isoDay(dimanche) });
      for (const attente of [2500, 4000]) {
        await new Promise(r => setTimeout(r, attente));
        if (await db.recharger('agenda_events')) { apres(); break; }
      }
    } catch { releveSemaines.delete(lundi); }
  });
  // ⚠ ON VISE LE HAUT DE L'ECRAN, ET LE NAVIGATEUR BORNE. La carte est la
  // DERNIERE du tableau de bord : la page ne peut pas la monter plus haut que
  // sa propre fin, et ce scrollTo s'arrete donc avant la cible, sans rien dire.
  // C'est la reserve posee sous .bd-corps qui lui donne la course : avec elle
  // la carte arrive entiere au-dessus de la pastille des rappels et de la
  // bulle de messagerie, qui flottent a 637-674 px et 686-740 px du haut de la
  // fenetre ; sans elle, elle restait a 568 px et la fleche de la semaine
  // suivante tombait sous la pastille, intouchable. Si la reserve disparait,
  // ce bouton redevient un demi-geste. Mesures a 375 px le 09/12/2026.
  root.querySelector('#bd-vers-agenda')?.addEventListener('click', () => {
    const carte = root.querySelector('.agm');
    if (!carte) return;
    window.scrollTo({ top: carte.getBoundingClientRect().top + window.scrollY - 12, behavior: 'smooth' });
  });
  root.querySelectorAll('[data-vue]').forEach(b => b.onclick = () => { retenirVue(b.dataset.vue); apres(); });
  // Un rendez-vous ouvre le panneau de l'agenda RGD : modifier, supprimer.
  // ⚠ IMPORTÉ AU CLIC, pas en tête : le module tire l'espace RGD avec lui, qui
  // n'a rien à faire dans le chargement de l'espace BTP.
  root.querySelectorAll('[data-ev]').forEach(b => b.onclick = async () => {
    const ev = db.t('agenda_events').find(x => x.id === b.dataset.ev);
    if (!ev) return;
    const { panneauEvenement } = await import('./rgd-agenda.js');
    const m = metierDuCalendrier(ev.calendar_id);
    panneauEvenement(ev, true, async () => { await db.recharger('agenda_events').catch(() => {}); apres(); },
      { agenda: m ? `BTP Expertise · ${couleurMission(m).label}` : 'BTP Expertise' });
  });
  root.querySelector('#cal-save')?.addEventListener('click', async () => {
    const v = root.querySelector('#cal-id').value.trim();
    if (!v) return toast("Collez l'identifiant du calendrier", 'warn');
    try {
      if (db.setting(CLES_AGENDA.btp) !== undefined) await db.update('settings', CLES_AGENDA.btp, { value: v });
      else await db.insert('settings', { key: CLES_AGENDA.btp, value: v });
      toast('Agenda raccordé'); apres();
    } catch (err) { toast(err.message, 'err'); }
  });
  root.querySelector('#cal-edit')?.addEventListener('click', async () => {
    try { await db.update('settings', CLES_AGENDA.btp, { value: '' }); toast('Calendrier détaché'); apres(); }
    catch (err) { toast(err.message, 'err'); }
  });
  root.querySelector('#cal-nouveau')?.addEventListener('click', () => formulaireEvenement({
    jour: isoDay(),
    activite: 'btp',
    structure: 'BTP Expertise',
    // ⚠ LE MÉTIER EST DEMANDÉ, ET IL N'A PAS DE DÉFAUT UTILE. Le cabinet tient
    // DEUX agendas Google, un par métier, et le cadre ci-dessus les superpose :
    // ce qu'on voit d'un seul tenant part en réalité dans l'un ou dans l'autre.
    // Se tromper ne se verrait pas ici — les deux s'affichent — mais rangerait
    // la mission dans le mauvais pipeline cinq minutes plus tard.
    metiers: [['expertise', 'Expertise'], ['amo', 'AMO']],
    // ⚠ CE N'EST PAS UN AVERTISSEMENT DÉCORATIF, et il n'y a pas moyen de s'en
    // passer : tout événement posé dans ces deux agendas devient une fiche
    // projet au nom de son titre, contact compris. C'est ce qu'on veut d'un
    // rendez-vous client — c'est même l'intérêt du bouton — et c'est un faux
    // dossier pour une réunion interne. On ne peut pas l'empêcher ici, donc on
    // le dit avant d'enregistrer plutôt que de le laisser découvrir.
    avis: 'Ce rendez-vous créera une <b>fiche projet</b> à ce nom, dans le pipeline choisi. '
      + 'Pour une réunion interne, mieux vaut la poser sur un autre calendrier, depuis Google Agenda.',
    // ⚠ LE CADRE NE SE REMPLIT PAS TOUT SEUL, contrairement à la grille de RGD :
    // c'est Google qui l'affiche, le CRM n'y dessine rien. On le recharge, et on
    // ne promet pas l'instantané — Google met parfois quelques secondes à servir
    // un événement qu'il vient d'accepter.
    pied: 'Créé dans <b>Google Agenda</b> : le cadre se recharge ensuite. '
      + 'S’il n’y est pas encore, il y sera au rafraîchissement suivant.',
    // Sur téléphone il n'y a pas de cadre : on relit la table une fois que le
    // relevé a recopié le nouveau rendez-vous (2 à 3 secondes mesurées).
    apres: () => { setTimeout(async () => { if (await db.recharger('agenda_events')) apres(); }, 3500); },
  }));
}

// Forcer le cadre à relire Google.
//
// ⚠ UN SIMPLE REDESSIN NE SUFFIRAIT PAS : on reconstruirait une iframe avec
// exactement la même adresse, que le navigateur peut servir depuis son cache —
// le rendez-vous qu'on vient de créer n'apparaîtrait pas, et on croirait que
// l'enregistrement a échoué. Le paramètre horodaté change l'adresse sans rien
// changer pour Google, qui ignore ce qu'il ne connaît pas.
//
// ⚠ ET ON NE REDESSINE PAS LA PAGE AUTOUR : le cadre est le seul élément
// concerné, et un `draw()` complet remonterait la vue en haut de l'écran.
function rechargerCadre(root) {
  const cadreGoogle = root.querySelector('#cal-cadre');
  if (!cadreGoogle) return;
  const base = cadreGoogle.src.split('&_=')[0];
  cadreGoogle.src = `${base}&_=${Date.now()}`;
}

// Trois blocs : les chiffres clés, la pipeline des missions, l'agenda Google du cabinet.
const kpi = kpiEspace;

// L'agenda du cabinet, tenu dans Google Agenda et affiché ici. L'identifiant du
// calendrier est rangé dans les réglages du CRM, pas dans le code : le dépôt est public.
// Vue semaine par défaut, le choix reste d'une visite à l'autre.
const CLE_VUE = 'crm_btp_agenda_vue';
// Les vues de l'espace BTP : le cabinet raisonne à la semaine, pas à la journée.
const VUES_AGENDA = VUES_CALENDRIER.filter(([v]) => v !== 'DAY');
const TITRES_VUE = { WEEK: 'Agenda de la semaine', MONTH: 'Agenda du mois', AGENDA: 'Prochains rendez-vous' };

const vueChoisie = () => { try { return localStorage.getItem(CLE_VUE) || 'WEEK'; } catch { return 'WEEK'; } };
const retenirVue = (v) => { try { localStorage.setItem(CLE_VUE, v); } catch { /* navigation privée */ } };

const idsAgenda = () => idsDe('btp');

// ---- Sur téléphone, la semaine dessinée par le CRM (09/12/2026)
// ⚠ LE CADRE DE GOOGLE NE MARCHE PAS SUR TÉLÉPHONE, et on n'y peut rien de ce
// côté. Affiché dans une page qui n'est pas la sienne, Google Agenda a besoin de
// ses cookies « tiers » ; Safari sur iPhone et Chrome sur Android les refusent.
// Il affiche alors « Autorisez Google Agenda à accéder aux cookies nécessaires »,
// et son bouton « Autoriser » ne fait rien (signalé par Élodie le 09/12).
// Or les rendez-vous des deux agendas du cabinet sont DÉJÀ dans le CRM : le
// relevé serveur les recopie dans `agenda_events` (activité 'btp'), et la
// policy de lecture les ouvre à quiconque travaille sur BTP. Sous 760 px, on
// dessine donc la semaine nous-mêmes ; au-delà, le cadre de Google reste.
const surTelephone = () => typeof matchMedia === 'function' && matchMedia('(max-width: 760px)').matches;
let decalageSemaine = 0;
const releveSemaines = new Map();
const lundiAgenda = () => {
  const d = new Date(); d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + decalageSemaine * 7);
  return d;
};
const jourDe = (e) => e.day || isoDay(new Date(e.starts_at));
const heure = (s) => new Date(s).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
// Le métier d'un rendez-vous se lit à son calendrier : un agenda par métier.
const metierDuCalendrier = (cal) => cal && cal === db.setting('btp_calendar_amo') ? 'amo'
  : cal && cal === db.setting('btp_calendar_expertise') ? 'expertise' : null;

// ⚠ UNE SEULE LECTURE DE LA SEMAINE. La carte les dessine, la pastille du
// bandeau les compte. Deux filtres recopies auraient fini par ne plus dire le
// meme nombre, et c'est le genre d'ecart qui ne se voit pas a l'oeil : la
// pastille annoncerait trois rendez-vous au-dessus d'une carte qui en montre
// deux. Tout ce qui a besoin de la semaine passe par ici.
function rdvSemaineBtp() {
  const lundi = lundiAgenda();
  const jours = Array.from({ length: 7 }, (_, i) => { const d = new Date(lundi); d.setDate(lundi.getDate() + i); return d; });
  const du = isoDay(jours[0]), au = isoDay(jours[6]);
  const evs = db.t('agenda_events').filter(e => e.activity === 'btp' && jourDe(e) >= du && jourDe(e) <= au)
    .sort((a, b) => (a.all_day === b.all_day ? 0 : a.all_day ? -1 : 1) || String(a.starts_at).localeCompare(String(b.starts_at)));
  return { jours, du, au, evs };
}

// Le raccourci vers l'agenda, AU TELEPHONE SEULEMENT. La carte reste la
// derniere du tableau de bord (choix du 09/12/2026) : elle commence a 2 059 px
// du haut, soit six ecrans de pouce. Sur ordinateur elle se voit sans defiler,
// le bouton n'y aurait aucun sens.
const raccourciAgenda = () => {
  if (!surTelephone()) return '';
  const n = rdvSemaineBtp().evs.length;
  const dit = n ? `${n} rendez-vous cette semaine` : 'aucun rendez-vous cette semaine';
  return `<button type="button" class="bd-vers-agenda" id="bd-vers-agenda"
    aria-label="Aller a l'agenda, ${esc(dit)}" title="${esc(dit)}">
    <span aria-hidden="true">📅</span> Agenda${n ? `<b>${n}</b>` : ''}</button>`;
};

function agendaTelephone() {
  const { jours, evs } = rdvSemaineBtp();
  const auj = isoDay();
  const fmt = (d, o) => d.toLocaleDateString('fr-FR', o);
  const titreSemaine = decalageSemaine === 0 ? 'Cette semaine' : decalageSemaine === 1 ? 'Semaine prochaine' : decalageSemaine === -1 ? 'Semaine dernière'
    : `Semaine du ${fmt(jours[0], { day: 'numeric', month: 'long' })}`;
  const blocs = jours.map(d => {
    const k = isoDay(d), du_jour = evs.filter(e => jourDe(e) === k);
    if (!du_jour.length && k !== auj) return '';
    return `<div class="agm-jour${k === auj ? ' auj' : ''}">
      <div class="agm-date"><b>${fmt(d, { day: 'numeric' })}</b><span>${fmt(d, { weekday: 'short' })}</span></div>
      <div class="agm-evs">${du_jour.map(e => {
        const m = metierDuCalendrier(e.calendar_id);
        return `<button type="button" class="agm-ev" data-ev="${esc(e.id)}" style="${m ? teinteMission(m) : '--m:#0BBBF6;--m-clair:#E3F4FC;--m-encre:#00729F'}">
          <span class="agm-h">${e.all_day ? 'Journée' : `${heure(e.starts_at)}${e.ends_at ? `<i>${heure(e.ends_at)}</i>` : ''}`}</span>
          <span class="agm-t"><b>${esc(e.title || '(sans titre)')}</b>${e.location ? `<em>${esc(e.location)}</em>` : ''}${m ? `<small>${esc(couleurMission(m).label)}</small>` : ''}</span>
        </button>`;
      }).join('') || '<span class="agm-rien">Aucun rendez-vous aujourd’hui</span>'}</div>
    </div>`;
  }).join('');
  return `<div class="card agenda-card agm">
    <div class="agenda-head">
      <span class="agenda-ico">📅</span>
      <h2>Agenda</h2>
      <span class="grow"></span>
      <button type="button" class="btn sm" id="cal-nouveau">+ Rendez-vous</button>
    </div>
    <div class="agm-nav">
      <button type="button" class="agm-fl" data-semaine="-1" aria-label="Semaine précédente">‹</button>
      <div><b>${esc(titreSemaine)}</b><span>${esc(fmt(jours[0], { day: 'numeric', month: 'short' }))} – ${esc(fmt(jours[6], { day: 'numeric', month: 'short' }))}</span></div>
      <button type="button" class="agm-fl" data-semaine="1" aria-label="Semaine suivante">›</button>
    </div>
    ${decalageSemaine ? '<button type="button" class="agm-auj" data-semaine="0">Revenir à cette semaine</button>' : ''}
    <div class="agm-liste">${blocs || '<p class="agm-vide">Aucun rendez-vous cette semaine.</p>'}</div>
    <p class="muted small">Les rendez-vous des agendas Google du cabinet, relevés par le CRM. Touchez un rendez-vous pour le modifier ou le supprimer.
      <a href="https://calendar.google.com/calendar/r/week" target="_blank" rel="noopener">Ouvrir Google Agenda ↗</a></p>
  </div>
  <style>
  .agm-nav { display: flex; align-items: center; gap: 10px; margin: 0 0 10px; }
  .agm-nav > div { flex: 1; text-align: center; }
  .agm-nav b { display: block; font-size: 15px; color: var(--text); }
  .agm-nav span { font-size: 12px; color: var(--muted); }
  .agm-fl { width: 40px; height: 40px; border-radius: 50%; border: 1px solid var(--line-strong); background: var(--card); font-size: 22px; line-height: 1; color: var(--accent-ink, #004B62); cursor: pointer; }
  .agm-auj { display: block; margin: 0 auto 10px; padding: 6px 14px; border-radius: 99px; border: 0; background: var(--accent-soft); color: var(--accent-ink, #004B62); font-weight: 700; font-size: 12.5px; cursor: pointer; }
  .agm-liste { display: flex; flex-direction: column; gap: 10px; }
  .agm-jour { display: grid; grid-template-columns: 44px minmax(0, 1fr); gap: 10px; align-items: start; }
  .agm-date { display: flex; flex-direction: column; align-items: center; padding: 6px 0; border-radius: 12px; background: var(--card); border: 1px solid var(--line); }
  .agm-date b { font-family: var(--font-display); font-size: 18px; line-height: 1; color: var(--text); }
  .agm-date span { font-size: 10.5px; font-weight: 700; text-transform: uppercase; color: var(--muted); }
  .agm-jour.auj .agm-date { background: var(--accent); border-color: var(--accent); }
  .agm-jour.auj .agm-date b, .agm-jour.auj .agm-date span { color: #fff; }
  .agm-evs { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .agm-ev { display: grid; grid-template-columns: 50px minmax(0, 1fr); gap: 10px; padding: 9px 11px; border-radius: 12px; text-decoration: none; color: inherit;
    background: var(--m-clair); box-shadow: inset 3px 0 0 var(--m); border: 0; width: 100%; text-align: left; font: inherit; cursor: pointer; }
  .agm-ev:hover { filter: brightness(.97); }
  .agm-h { font-size: 12.5px; font-weight: 800; color: var(--m-encre); display: flex; flex-direction: column; }
  .agm-h i { font-style: normal; font-weight: 600; opacity: .75; }
  .agm-t { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
  .agm-t b { font-size: 14px; color: var(--text); overflow-wrap: anywhere; }
  .agm-t em, .agm-t small { font-style: normal; font-size: 12px; color: var(--muted); }
  .agm-t small { color: var(--m-encre); font-weight: 700; }
  .agm-rien, .agm-vide { font-size: 13px; color: var(--muted); padding: 10px 0; margin: 0; }
  /* ⚠ app.css donne un flex-basis de 100 % au titre d'un en-tete d'agenda
     sous 820 px. Il le faut sur l'ecran Agenda complet, dont l'en-tete porte
     le segment des vues et trois boutons ; ici il n'y a que l'icone, le titre
     et le bouton de creation, et la regle cassait l'en-tete en TROIS lignes :
     115 px pour un titre, mesures a 375 px le 09/12/2026. On ne corrige pas
     app.css, c'est le chantier d'une autre session, et la regle y est juste
     pour l'autre ecran. (Aucun accent grave ici : il refermerait le gabarit.) */
  .agm .agenda-head { flex-wrap: nowrap; align-items: center; gap: 8px; }
  .agm .agenda-head h2 { flex-basis: auto; font-size: 17px; }
  .agm .agenda-head .grow { flex: 1 1 0; }
  .agm .agenda-head .btn { flex: 0 0 auto; white-space: nowrap; }
  </style>`;
}

function agenda() {
  const ids = idsAgenda();
  if (!ids.length) {
    return `<div class="card">
      <div class="agenda-head"><span class="agenda-ico">📅</span><h2>Agenda</h2></div>
      <div class="btp-setup">
        <p><b>L&rsquo;agenda Google du cabinet n&rsquo;est pas encore raccordé.</b></p>
        ${modeEmploi()}
        ${scope.isDirection ? `<div class="form">
          <div class="field"><label>Identifiant du calendrier</label><input id="cal-id" placeholder="identifiant@example.com">
            <div class="small muted" style="margin-top:4px">Plusieurs agendas ? Collez leurs identifiants séparés par une virgule — chacun gardera sa couleur.</div></div>
          <div class="form-actions"><button class="btn" id="cal-save">Enregistrer</button></div>
        </div>` : '<p class="muted small">La direction peut le renseigner depuis cet écran.</p>'}
        <p class="muted small">Chaque personne verra l&rsquo;agenda avec son propre compte Google, après avoir été ajoutée au partage. Rien n&rsquo;est rendu public, et aucun mot de passe n&rsquo;est demandé.</p>
      </div>
    </div>`;
  }

  if (surTelephone()) return agendaTelephone();
  return agendaBureau();
}

// ---- Sur ordinateur aussi, la semaine dessinée par le CRM (15/12/2026)
// ⚠ LE CADRE GOOGLE A QUITTÉ LE TABLEAU DE BORD (Élodie : « je voudrais avoir
// la possibilité de supprimer ou modifier un rendez-vous depuis cet écran »).
// Un cadre Google ne se laisse ni cliquer ni compléter par le CRM : rien ne
// pouvait s'y poser. La semaine est donc dessinée depuis `agenda_events`, comme
// au téléphone, et un rendez-vous ouvre le panneau de l'agenda RGD
// (`panneauEvenement`) : Modifier, Supprimer, invités prévenus par Google.
// ⚠ LES VUES MOIS / PROCHAINS RENDEZ-VOUS DISPARAISSENT AVEC LE CADRE : elles
// étaient celles de Google. « Ouvrir dans Google Agenda » reste pour elles.
function agendaBureau() {
  const { jours, evs } = rdvSemaineBtp();
  const auj = isoDay();
  const fmt = (d, o) => d.toLocaleDateString('fr-FR', o);
  const titreSemaine = decalageSemaine === 0 ? 'Cette semaine' : decalageSemaine === 1 ? 'Semaine prochaine' : decalageSemaine === -1 ? 'Semaine dernière'
    : `Semaine du ${fmt(jours[0], { day: 'numeric', month: 'long' })}`;
  const colonnes = jours.map(d => {
    const k = isoDay(d), du_jour = evs.filter(e => jourDe(e) === k);
    const jour = fmt(d, { weekday: 'short' });
    return `<div class="agb-col${k === auj ? ' auj' : ''}">
      <div class="agb-tete"><span>${esc(jour.charAt(0).toUpperCase() + jour.slice(1))}</span><b>${fmt(d, { day: 'numeric' })}</b></div>
      <div class="agb-evs">${du_jour.map(e => {
        const m = metierDuCalendrier(e.calendar_id);
        return `<button type="button" class="agb-ev" data-ev="${esc(e.id)}" title="Modifier ou supprimer" style="${m ? teinteMission(m) : '--m:#0BBBF6;--m-clair:#E3F4FC;--m-encre:#00729F'}">
          <span class="agb-h">${e.all_day ? 'Journée' : `${heure(e.starts_at)}${e.ends_at ? ` – ${heure(e.ends_at)}` : ''}`}</span>
          <b>${esc(e.title || '(sans titre)')}</b>
          ${e.location ? `<em>${esc(e.location)}</em>` : ''}
        </button>`;
      }).join('')}</div>
    </div>`;
  }).join('');
  return `<div class="card agenda-card agb">
    <div class="agenda-head">
      <span class="agenda-ico">📅</span>
      <h2>Agenda de la semaine</h2>
      <span class="grow"></span>
      <button type="button" class="btn sm" id="cal-nouveau">+ Rendez-vous</button>
      ${scope.isDirection ? '<button type="button" class="btn ghost sm" id="cal-edit">Changer de calendrier</button>' : ''}
      <a class="btn ghost sm" href="https://calendar.google.com/calendar/r/week" target="_blank" rel="noopener">Ouvrir dans Google Agenda ↗</a>
    </div>
    <div class="agm-nav agb-nav">
      <button type="button" class="agm-fl" data-semaine="-1" aria-label="Semaine précédente">‹</button>
      <div><b>${esc(titreSemaine)}</b><span>${esc(fmt(jours[0], { day: 'numeric', month: 'long' }))} – ${esc(fmt(jours[6], { day: 'numeric', month: 'long', year: 'numeric' }))}</span></div>
      <button type="button" class="agm-fl" data-semaine="1" aria-label="Semaine suivante">›</button>
    </div>
    ${decalageSemaine ? '<button type="button" class="agm-auj" data-semaine="0">Revenir à cette semaine</button>' : ''}
    <div class="agb-grille">${colonnes}</div>
    <p class="muted small">Les rendez-vous des deux agendas Google du cabinet. Cliquez un rendez-vous pour le modifier ou le supprimer : le changement est fait dans Google, et le client invité est prévenu par Google.</p>
  </div>
  <style>
  .agb-nav { display: flex; align-items: center; gap: 10px; margin: 0 0 12px; }
  .agb-nav > div { flex: 1; text-align: center; }
  .agb-nav b { display: block; font-size: 15px; color: var(--text); }
  .agb-nav span { font-size: 12px; color: var(--muted); }
  .agb .agm-fl { width: 36px; height: 36px; border-radius: 50%; border: 1px solid var(--line-strong); background: var(--card); font-size: 20px; line-height: 1; color: var(--accent-ink, #004B62); cursor: pointer; }
  .agb .agm-auj { display: block; margin: 0 auto 12px; padding: 6px 14px; border-radius: 99px; border: 0; background: var(--accent-soft); color: var(--accent-ink, #004B62); font-weight: 700; font-size: 12.5px; cursor: pointer; }
  .agb-grille { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8px; margin-bottom: 10px; }
  .agb-col { min-width: 0; display: flex; flex-direction: column; gap: 6px; min-height: 180px; padding: 6px; border-radius: 14px; background: #F7F9FC; }
  .agb-col.auj { background: var(--accent-soft, #E3F4FC); }
  .agb-tete { display: flex; align-items: baseline; justify-content: center; gap: 6px; padding: 4px 0 6px; }
  .agb-tete span { font-size: 11.5px; font-weight: 700; text-transform: uppercase; color: var(--muted); }
  .agb-tete b { font-family: var(--font-display); font-size: 18px; color: var(--text); }
  .agb-col.auj .agb-tete b, .agb-col.auj .agb-tete span { color: var(--accent-ink, #004B62); }
  .agb-evs { display: flex; flex-direction: column; gap: 6px; }
  .agb-ev { display: flex; flex-direction: column; gap: 2px; width: 100%; min-width: 0; padding: 7px 8px; border: 0; border-radius: 10px; text-align: left; font: inherit; cursor: pointer;
    background: var(--m-clair); box-shadow: inset 3px 0 0 var(--m); }
  .agb-ev:hover { filter: brightness(.96); }
  .agb-h { font-size: 11.5px; font-weight: 800; color: var(--m-encre); }
  .agb-ev b { font-size: 12.5px; line-height: 1.3; color: var(--text); overflow-wrap: anywhere; }
  .agb-ev em { font-style: normal; font-size: 11.5px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  </style>`;
}

// ---------------------------------------------------------------- Champs de l'espace
// Tous les formulaires du cabinet ont la même allure : des champs en grille, un
// intitulé court en capitales au-dessus, et les petits choix posés sur un segment
// plutôt que cachés dans une liste déroulante — un « Manuel / Automatique » se lit
// et se change d'un geste, pas en deux clics et un déroulé.
//
// La grille reste dans un <form> : la validation du navigateur continue de jouer sur
// les champs requis, et les gestionnaires d'envoi existants n'ont pas à changer.
// `lireGrille` rend le même objet que readForm, aux segments près.

// Un choix tient sur un segment s'il est court et peu nombreux ; au-delà, une liste
// déroulante reste plus lisible qu'une rangée de boutons qui s'enroule.
const tientSurUnSegment = (f) => f.type === 'select'
  && (f.options || []).length <= 3
  && f.options.every(o => String(Array.isArray(o) ? o[1] : o).length <= 16);

function champBtp(f, vals) {
  const v = vals[f.key] ?? f.value ?? '';
  const classe = `mail-champ ${f.half ? '' : 'plein'}`;
  const titre = `<span>${esc(f.label)}${f.required ? ' *' : ''}</span>`;
  const aide = f.hint ? `<em class="mf-champ-aide">${esc(f.hint)}</em>` : '';
  const seg = (options, actif) => `<div class="mf-seg" data-seg="${esc(f.key)}">${options.map(([val, lbl]) =>
    `<button type="button" data-val="${esc(val)}" class="${String(val) === String(actif) ? 'on' : ''}">${esc(lbl)}</button>`).join('')}</div>`;

  if (f.type === 'checkbox') return `<div class="${classe}">${titre}${seg([['1', 'Oui'], ['', 'Non']], v ? '1' : '')}${aide}</div>`;
  if (tientSurUnSegment(f)) {
    return `<div class="${classe}">${titre}${seg(f.options.map(o => (Array.isArray(o) ? o : [o, o])), v)}${aide}</div>`;
  }
  if (f.type === 'select') {
    return `<label class="${classe}">${titre}
      <select name="${esc(f.key)}" ${f.required ? 'required' : ''}>
        <option value="">—</option>
        ${(f.options || []).map(o => { const [val, lbl] = Array.isArray(o) ? o : [o, o];
          return `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(lbl)}</option>`; }).join('')}
      </select>${aide}</label>`;
  }
  if (f.type === 'textarea') {
    return `<label class="${classe}">${titre}
      <textarea name="${esc(f.key)}" rows="${f.rows || 3}" ${f.required ? 'required' : ''}
        ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''}>${esc(v)}</textarea>${aide}</label>`;
  }
  return `<label class="${classe}">${titre}
    <input type="${f.type || 'text'}" name="${esc(f.key)}" value="${esc(v)}" ${f.required ? 'required' : ''}
      ${f.step ? `step="${f.step}"` : ''} ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''}>${aide}</label>`;
}

const grilleBtp = (spec, vals = {}) => `<div class="mf-grille">${spec.map(f => champBtp(f, vals)).join('')}</div>`;

// Les segments ne sont pas des champs de formulaire : il faut les rendre cliquables,
// et les relire à part.
function lierSegments(racine) {
  racine.querySelectorAll('[data-seg]').forEach(groupe => {
    groupe.querySelectorAll('button').forEach(b => b.onclick = () => {
      groupe.querySelectorAll('button').forEach(x => x.classList.remove('on'));
      b.classList.add('on');
    });
  });
}

function lireGrille(racine, spec) {
  const out = {};
  for (const f of spec) {
    const choisi = racine.querySelector(`[data-seg="${f.key}"] button.on`);
    if (choisi) {
      out[f.key] = f.type === 'checkbox' ? choisi.dataset.val === '1' : choisi.dataset.val;
      continue;
    }
    const el = racine.querySelector(`[name="${f.key}"]`);
    if (!el) continue;
    out[f.key] = f.type === 'number' ? (el.value === '' ? null : Number(el.value)) : el.value;
  }
  return out;
}

// ---------------------------------------------------------------- Le réseau et ses missions
// Ce que le pipeline doit MONTRER : les affaires ouvertes, plus les gagnées, qui
// restent visibles dans leur dernière colonne. Une affaire ne doit pas disparaître d'un
// écran parce qu'elle s'est bien terminée.
// ⚠ Ce n'est pas la même chose que ce qui OCCUPE quelqu'un : une mission gagnée est
// finie, elle ne pèse plus aucun point — voir `chargeDe`, qui s'en tient aux ouvertes.
const vivantes = () => {
  const a = act();
  const all = deals();
  return all.filter(d => d.status === 'open')
    .concat(all.filter(d => d.status === 'won' && a.stages.find(x => x.key === d.stage)?.delivery))
    .filter((d, i, t) => t.indexOf(d) === i);
};

// Une pipeline par métier : l'expertise et l'AMO n'ont pas le même déroulé, les mélanger
// dans un seul kanban donnerait des colonnes vides une fois sur deux.
const pipelineDe = (mission) => {
  const siennes = vivantes().filter(d => missionDe(d) === mission);
  const etapes = stagesDe(KEY, mission);
  const colonnes = etapes.map(st => {
    const cartes = siennes.filter(d => d.stage === st.key);
    return { st, cartes, somme: cartes.reduce((t, d) => t + (Number(d.amount) || 0), 0) };
  });
  // UNE AFFAIRE NE DOIT JAMAIS DISPARAÎTRE EN SILENCE. Si son étape appartient à
  // l'autre métier — le cas d'une mission basculée d'expertise en AMO avant que le
  // formulaire ne replace l'étape —, aucune colonne ne l'accueille : elle sortait du
  // pipeline tout en restant comptée dans le pied de page, et le pipeline semblait
  // vide. On les isole pour les montrer, plutôt que de laisser l'écart se deviner.
  const cles = new Set(etapes.map(st => st.key));
  const egarees = siennes.filter(d => !cles.has(d.stage));
  const ouvertes = siennes.filter(d => d.status === 'open');
  return {
    siennes, colonnes, egarees,
    // Deux lectures du même portefeuille : le total des montants, et ce même total
    // pondéré par la probabilité de chaque étape. Les deux libellés ne se confondent pas.
    potentiel: ouvertes.reduce((t, d) => t + (Number(d.amount) || 0), 0),
    pondere: ouvertes.reduce((t, d) => t + weightedAmount(d), 0),
  };
};

// Expertise et AMO se distinguent a l'oeil partout ou elles se cotoient : le bleu de
// la structure pour l'expertise, le vert pour l'AMO. Meme code sur les cartes, les
// listes, les pastilles et la repartition du CA.
const carteAffaire = (d) => {
  const n = niveauDe(d);
  // ⚠ `draggable` ICI, MAIS LE DEPLACEMENT NE MARCHE QUE SUR LES DEUX ECRANS
  // DE METIER : c'est leur kanban qui pose les zones de depot. Ailleurs, la
  // carte se saisit sans que rien ne l'accueille — sans consequence, on la
  // relache et elle revient.
  return `<button type="button" class="esp-card-deal btp-mission" draggable="true"
      style="${teinteMission(missionDe(d))}" data-deal="${d.id}" data-etape="${esc(d.stage || '')}">
    <b>${esc(d.title)}</b>
    <span class="muted">${esc(dealParty(d))}</span>
    ${n ? `<span class="btp-niveau">${esc(n.label)} · ${n.points} pt${n.points > 1 ? 's' : ''}</span>` : ''}
    ${d.amount ? `<span class="esp-card-amount">${eur(d.amount)}</span>` : ''}
  </button>`;
};

// La pastille d'un metier, a poser devant un intitule.
const marqueMission = (m) => `<i class="btp-puce" style="background:${couleurMission(m).couleur}" title="${esc(couleurMission(m).label)}"></i>`;
// Les couleurs d'un metier, posees en variables pour que le CSS s'en serve.
const teinteMission = (m) => { const c = couleurMission(m); return `--m:${c.couleur};--m-clair:${c.clair};--m-encre:${c.encre}`; };

// ⚠ `data-cible` EST CE QUI FAIT DU KANBAN AUTRE CHOSE QU'UN AFFICHAGE.
// Sans lui la colonne ne sait pas quelle etape elle represente, et un depot
// n'a nulle part ou aller. Demande de Mickael le 25/09/2026 : « je voudrais
// aussi avoir la possibilite de glisser avec la souris le projet d'une etape a
// une autre ».
const kanbanHtml = (colonnes) => `<div class="esp-kanban">${colonnes.map(({ st, cartes, somme }) => `
  <div class="esp-col${cartes.length ? ' plein' : ''}" data-cible="${esc(st.key)}">
    <div class="esp-col-head"><b>${esc(st.label)}</b><span>${cartes.length}</span></div>
    <div class="esp-col-sum">${somme ? eur(somme) : '—'}</div>
    <div class="esp-col-body">${cartes.map(carteAffaire).join('') || '<div class="esp-col-vide">—</div>'}</div>
  </div>`).join('')}</div>`;

const MISSIONS = {
  expertise: { titre: 'Expertise', hash: '#/btp/expertise' },
  amo: { titre: 'AMO', hash: '#/btp/amo' },
};

// ⚠ LES DEUX MÉTIERS TIENNENT DANS UNE SEULE PAGE DEPUIS LE 07/12/2026, et
// `MISSIONS[x].hash` reste ce qu'il était : les anciennes adresses ouvrent la
// page sur leur onglet, donc aucun lien déjà parti ne meurt.
export const HASH_MISSIONS = '#/btp/missions';
// Ce que le menu doit allumer : la page, les deux anciennes adresses et les
// six outils, qui n'ont plus d'entrée à eux.
const HASHS_MISSIONS = [HASH_MISSIONS, '#/btp/expertise', '#/btp/amo',
  '#/btp/expertise-checklist', '#/btp/expertise-rapport',
  '#/btp/amo-checklist', '#/btp/amo-rapport',
  '#/btp/amo-reception'];

// ⚠ `OUTILS` A ÉTÉ SUPPRIMÉ LE 08/12/2026, et c'est voulu : la table des deux
// outils d'un métier n'avait plus qu'un lecteur, l'en-tête du pipeline, et les
// boutons sont partis sur la fiche projet. Une table que plus personne ne lit
// se fait rebrancher par mégarde à la première relecture. Les adresses, elles,
// restent dans `HASHS_MISSIONS` au-dessus : le menu doit toujours s'allumer
// quand on ouvre un de ces écrans.

// L'onglet ouvert est une préférence d'écran, comme la période des objectifs
// juste en dessous : localStorage, propre à ce navigateur. On ne veut pas
// repasser sur Expertise chaque fois qu'on revient d'un autre écran.
const CLE_METIER = 'crm_btp_missions_metier';
const lireMetier = () => {
  const v = localStorage.getItem(CLE_METIER);
  return MISSIONS[v] ? v : 'expertise';
};
const garderMetier = (m) => localStorage.setItem(CLE_METIER, m);
// Le référentiel des Missions, replié ou ouvert : propre à l'appareil, comme le
// métier. Replié tant que rien n'a été choisi.
const CLE_REF_OUVERT = 'crm_btp_missions_referentiel';
const refOuvert = () => { try { return localStorage.getItem(CLE_REF_OUVERT) === '1'; } catch { return false; } };
const garderRefOuvert = (o) => { try { localStorage.setItem(CLE_REF_OUVERT, o ? '1' : '0'); } catch { /* navigation privée */ } };
// L'adresse commande quand elle désigne un métier ; sinon c'est le dernier
// onglet ouvert.
const metierDuHash = () => Object.keys(MISSIONS)
  .find(m => location.hash === MISSIONS[m].hash) || null;

// ---- Facturation : ce qui est réellement rentré ----------------------------
// Le suivi de facturation vit sur l'affaire elle-même (`fields.facture_num`,
// `facture_date`, `paiement_date`), en attendant Stripe. Ces fonctions sont ici, et
// non dans l'écran Facturation, parce que le tableau de bord lit les mêmes chiffres :
// « CA encaissé » et « Encaissé en <année> » doivent afficher le même nombre, donc ils
// partagent la définition plutôt que de la recopier.
const champ = (d, k) => ((d.fields || {})[k] || '').toString().trim();
// Une mission est facturable dès que la prestation est engagée : à partir des étapes
// de réalisation (`delivery`), soit le RDV sur place en expertise.
const facturables = () => {
  const a = act();
  return deals().filter(d => d.status !== 'lost' && a.stages.find(s => s.key === d.stage)?.delivery);
};
// Encaissé = payé, et payé pendant l'année demandée. C'est la date de PAIEMENT qui
// compte, pas celle de la facture : une facture de décembre payée en janvier appartient
// à janvier. Sans date de paiement, rien n'est encaissé — un impayé ne compte pas.
const encaissees = (annee) => facturables().filter(d => champ(d, 'paiement_date').slice(0, 4) === annee);
const sommeMontants = (l) => l.reduce((t, d) => t + (Number(d.amount) || 0), 0);

// La charge d'un chargé d'affaires, au sens du manuel : la somme des points de ses
// missions vivantes. Le plafond est structurel — il dit ce que la personne porte, pas
// ce qu'elle fait aujourd'hui.
function chargeDe(userId) {
  // Seules les affaires OUVERTES occupent quelqu'un. Une mission gagnée est terminée —
  // le gain se déclare quand la dernière étape est faite —, elle libère donc sa charge.
  const siennes = vivantes().filter(d => d.owner_id === userId && d.status === 'open');
  const points = siennes.reduce((t, d) => t + pointsDe(d), 0);
  const amo = siennes.filter(d => missionDe(d) === 'amo');
  const anneeEnCours = String(new Date().getFullYear());
  const ca = deals().filter(d => d.owner_id === userId && d.status !== 'lost'
    && (d.won_at || d.stage_changed_at || d.created_at || '').slice(0, 4) === anneeEnCours
    && act().stages.find(x => x.key === d.stage)?.delivery)
    .reduce((t, d) => t + (Number(d.amount) || 0), 0);
  const sature = points >= CAPACITE_BTP.points || amo.length >= CAPACITE_BTP.amoActives;
  // Sans niveau renseigné, une mission ne pèse aucun point : on le signale plutôt que
  // d'afficher une charge faussement basse.
  const sansNiveau = siennes.filter(d => !niveauDe(d)).length;
  const expertises = siennes.filter(d => missionDe(d) === 'expertise');
  const pointsDeLot = (lot) => lot.reduce((t, d) => t + pointsDe(d), 0);
  return {
    siennes, points, amo, ca, sature, sansNiveau,
    expertises: expertises.length,
    ptsExpertise: pointsDeLot(expertises),
    ptsAmo: pointsDeLot(amo),
  };
}

const chargesDAffaires = () => scope.users().filter(u => (u.activities || []).includes(KEY));

// ---------------------------------------------------------------- Tableau de bord
export const btpHomePage = {
  title: () => 'BTP Expertise',
  render(root) {
    if (guard(root)) return {};
    const coquille = poser(root);
    let premierDessin = true;

    const draw = () => {
      const a = act();
      const all = deals();
      const open = all.filter(d => d.status === 'open');
      // « Missions en cours » = le travail qui tourne, de la première étape de
      // réalisation à la dernière. Une mission GAGNÉE en sort : le gain se déclare
      // quand la dernière étape est terminée, donc il n'y a plus rien à faire dessus.
      // Une perdue en sort aussi. Ce compteur répond à « qu'est-ce qui m'occupe ? »,
      // pas à « qu'est-ce que j'ai fait cette année ? ».
      const enCours = all.filter(d => a.stages.find(s => s.key === d.stage)?.delivery && d.status === 'open');
      const nouveaux = all.filter(d => ['lead', 'rdv1'].includes(d.stage) && d.status === 'open');
      const anneeEnCours = String(new Date().getFullYear());
      // Le CA prévisionnel démarre à l'engagement du client — « Lettre de mission »
      // en expertise, « Mission AMO » en AMO — et s'y cumule : les étapes suivantes
      // du métier en font toujours partie. Le seuil est déclaré sur l'activité
      // (`engagement`) et lu par `estEngagee` : le tableau de bord ne connaît aucune
      // clé d'étape en dur. Prévisionnel n'est pas facturé : une mission peut être
      // engagée sans qu'un euro soit encore encaissé, c'est justement ce qu'on veut
      // voir arriver.
      const engagees = all.filter(d => estEngagee(d)
        && (d.won_at || d.stage_changed_at || d.created_at || '').slice(0, 4) === anneeEnCours);
      const caAnnee = engagees.reduce((s, d) => s + (Number(d.amount) || 0), 0);

      // Le CA prévisionnel par métier : c'est la question que pose le manuel — ce que
      // pèse l'AMO à côté de l'expertise, maintenant que le cabinet mène les deux.
      const caDe = (m) => engagees.filter(d => missionDe(d) === m).reduce((s, d) => s + (Number(d.amount) || 0), 0);
      const caExp = caDe('expertise');
      const caAmo = caDe('amo');
      const part = (v) => (caAnnee ? Math.round((v / caAnnee) * 100) : 0);

      // Le récapitulatif d'une pipeline : une barre par étape, dont la hauteur suit
      // le nombre de missions, et le lien vers l'écran du métier, où elle se déplie
      // en entier. Une étape vide garde un socle bas : on voit qu'elle existe.
      const recap = (mission) => {
        const { siennes, colonnes, potentiel } = pipelineDe(mission);
        const m = MISSIONS[mission];
        const max = Math.max(1, ...colonnes.map(c => c.cartes.length));
        return `<section class="card bd-carte bd-pipe" style="${teinteMission(mission)}">
          <div class="bd-tete"><i class="bd-puce"></i><h2>Pipeline ${esc(m.titre)}</h2>
            <a class="bd-lien" href="${m.hash}">Voir tout →</a></div>
          <div class="bd-etapes">${colonnes.map(({ st, cartes }) => `
            <a class="bd-etape${cartes.length ? ' plein' : ''}" href="${m.hash}" title="${esc(st.label)} : ${cartes.length}">
              <b>${cartes.length}</b>
              <span class="bd-fut"><i style="height:${cartes.length ? Math.max(18, Math.round((cartes.length / max) * 100)) : 7}%"></i></span>
              <em>${esc(st.label)}</em>
            </a>`).join('')}</div>
          <p class="bd-pied">${siennes.length} mission${siennes.length > 1 ? 's' : ''} en cours · ${eur(potentiel)} de CA potentiel HT</p>
        </section>`;
      };

      // Encaissé : la même définition que l'écran Facturation, lue au même endroit.
      // Prévisionnel et encaissé sont les deux bouts de la même mission — ce qui est
      // promis, et ce qui est rentré — d'où les deux tuiles côte à côte.
      const payees = encaissees(anneeEnCours);
      const caEncaisse = sommeMontants(payees);

      // Ce que ces chiffres valent POUR CELUI QUI REGARDE. Un chargé d'affaires voit
      // déjà ses seuls dossiers (la RLS filtre par owner_id), mais le montant affiché
      // est celui de la MISSION, pas sa rémunération — d'où la seconde ligne, qui
      // applique la clé de partage dossier par dossier (`partChargeAffaires`, lue sur
      // l'origine du lead de chaque affaire, jamais sur une moyenne).
      // Le prévisionnel reste une PROJECTION : le manuel (§13) paie la part sur les
      // sommes encaissées, pas sur les montants facturés — le libellé le dit.
      const sommePart = (lot) => lot.reduce((t, d) => t + partChargeAffaires(d), 0);
      const maPartPrev = scope.isDirection ? null : sommePart(engagees);
      const maPartEnc = scope.isDirection ? null : sommePart(payees);

      // La charge du réseau ne regarde que la direction : elle sert à répartir les
      // leads, pas à travailler un dossier. Un chargé d'affaires ne voit ni la tuile
      // (remplacée par le CA encaissé) ni le tableau des charges.
      const gens = scope.isDirection
        ? chargesDAffaires().map(u => ({ u, ...chargeDe(u.id) }))
          .sort((x, y) => y.points - x.points || x.u.full_name.localeCompare(y.u.full_name, 'fr'))
        : [];

      // ⚠ LE BANDEAU REPREND LE BLEU DU MENU (`--accent-ink`, #004B62) en dégradé
      // vers un bleu plus clair — choix d'Élodie le 08/12/2026, sur quatre
      // propositions (la version « nuit » était trop sombre). Il REMPLACE l'en-tête
      // blanc de la coquille (« le bandeau qui monte en haut », 08/12) : titre,
      // sélecteur de vue et date y sont posés avec les chiffres clés, sur toute la
      // largeur, et les cartes blanches le chevauchent.
      // L'animation d'entrée ne joue qu'au premier dessin : `draw()` est rappelé à
      // chaque actualisation des données, et la page ne doit pas se rejouer à chaque
      // fois.
      const tuile = ({ label, valeur, sous, note, puce, href }) => `
        <a class="bd-tuile" href="${href}">
          <span class="bd-tuile-lbl"><i style="background:${puce}"></i>${esc(label)}</span>
          <b>${esc(String(valeur))}</b>
          <span class="bd-tuile-sous">${esc(sous)}</span>
          ${note ? `<span class="bd-tuile-note">${esc(note)}</span>` : ''}
        </a>`;
      const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
      // La vue « comme quelqu'un » : le bandeau d'alerte de la coquille est masqué
      // sur cet écran (il s'intercalerait au-dessus du bandeau), on le redit ici.
      const vueRegardee = (scope.vueBtp && scope.vueBtp !== 'direction')
        ? (db.byId('profiles', scope.vueBtp)?.full_name || 'ce membre de l’équipe') : '';

      root.innerHTML = cadre('#/btp', 'Tableau de bord', `${STYLE_ACCUEIL_BTP}
        <div class="bd${premierDessin ? ' bd-anim' : ''}">
          <section class="bd-bandeau">
            <i class="bd-halo bd-halo-1" aria-hidden="true"></i><i class="bd-halo bd-halo-2" aria-hidden="true"></i>
            <div class="bd-entete">
              <div>
                <p class="bd-sur">BTP Expertise</p>
                <h1>Tableau de bord</h1>
                ${vueRegardee ? `<p class="bd-vue-note">Vous regardez l’espace comme ${esc(vueRegardee)} : chiffres et missions sont les siens, vos droits ne changent pas.</p>` : ''}
              </div>
              <div class="bd-cmd">${selecteurVueBtp()}${raccourciAgenda()}<span class="bd-date">${esc(new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</span></div>
            </div>
            <div class="bd-tuiles">
              ${tuile({ label: 'Nouvelles demandes', valeur: nouveaux.length, sous: 'nouveau et RDV tel', puce: '#7FE0FF', href: '#/btp/missions' })}
              ${tuile({ label: 'Missions en cours', valeur: enCours.length, sous: 'expertise et AMO confondues', puce: couleurMission('amo').couleur, href: '#/btp/expertise' })}
              ${tuile({ label: 'CA prévisionnel', valeur: eur(caAnnee), sous: `${pluriel(engagees.length, 'mission')} engagée${engagees.length > 1 ? 's' : ''} en ${anneeEnCours}`,
                note: maPartPrev ? `≈ ${eur(maPartPrev)} pour vous, une fois encaissé` : null, puce: '#34D399', href: '#/btp/facturation' })}
              ${tuile({ label: 'CA encaissé', valeur: eur(caEncaisse), sous: `${pluriel(payees.length, 'mission')} payée${payees.length > 1 ? 's' : ''} en ${anneeEnCours}`,
                note: maPartEnc ? `dont ${eur(maPartEnc)} pour vous` : null, puce: '#FFFFFF', href: '#/btp/facturation' })}
            </div>
          </section>

          <div class="bd-corps">
            <div class="bd-duo">${recap('expertise')}${recap('amo')}</div>

            <div class="bd-duo${scope.isDirection ? ' bd-duo-charge' : ' bd-duo-seul'}">
              ${scope.isDirection ? `<section class="card bd-carte">
                <div class="bd-tete"><h2>Charge des chargés d'affaires</h2>
                  <a class="bd-lien" href="#/btp/charges">Voir l'équipe →</a></div>
                <div class="bd-gens">${gens.map(g => rangCharge(g)).join('')
                  || `<div class="empty">Aucun chargé d'affaires sur BTP Expertise. Cochez l'activité sur leur profil, dans Paramètres.</div>`}</div>
              </section>` : ''}

              <section class="card bd-carte">
                <div class="bd-tete"><h2>Répartition du CA prévisionnel ${esc(anneeEnCours)}</h2></div>
                <div class="bd-ca">
                  ${anneau(caExp, caAmo, caAnnee)}
                  <div class="bd-ca-parts">
                    ${[['expertise', caExp], ['amo', caAmo]].map(([m, v]) => `
                      <div class="bd-ca-part" style="${teinteMission(m)}">
                        <div class="bd-ca-lbl"><span>${esc(couleurMission(m).label)}</span><b>${eur(v)}</b><em>${part(v)} %</em></div>
                        <div class="bd-ca-bar"><i style="width:${part(v)}%"></i></div>
                      </div>`).join('')}
                  </div>
                </div>
                ${!caAnnee ? '<p class="muted small">Aucune mission engagée cette année : la répartition apparaîtra dès la première.</p>' : ''}
              </section>
            </div>

            ${/* D'où viennent les missions (22/12/2026) : voir js/pages/btp-sources.js. */ ''}
            <div class="bd-duo">${cartesSourcesBtp(all)}</div>

            ${agenda()}
          </div>
        </div>`);
      premierDessin = false;

      lierAffaires(root, draw);
      lierAgenda(root, draw);
    };

    draw();
    return { refresh: draw, destroy: coquille.retirer };
  },
};

// L'anneau de repartition, en SVG : deux arcs dont la longueur suit la part de chaque
// metier. Pas de bibliotheque — c'est un cercle et deux traits, et ca evite de charger
// Chart.js pour deux valeurs.
function anneau(caExp, caAmo, total) {
  const R = 52, C = 2 * Math.PI * R;
  const pExp = total ? caExp / total : 0;
  const cE = couleurMission('expertise').couleur;
  const cA = couleurMission('amo').couleur;
  return `<svg class="btp-anneau" viewBox="0 0 130 130" role="img" aria-label="Répartition du chiffre d'affaires entre expertise et AMO">
    <circle cx="65" cy="65" r="${R}" fill="none" stroke="var(--card-2)" stroke-width="16"></circle>
    ${total ? `
      <circle cx="65" cy="65" r="${R}" fill="none" stroke="${cA}" stroke-width="16"
              stroke-dasharray="${C}" stroke-dashoffset="0" transform="rotate(-90 65 65)"></circle>
      <circle cx="65" cy="65" r="${R}" fill="none" stroke="${cE}" stroke-width="16"
              stroke-dasharray="${C * pExp} ${C}" stroke-dashoffset="0" transform="rotate(-90 65 65)"
              stroke-linecap="${pExp > 0 && pExp < 1 ? 'butt' : 'round'}"></circle>` : ''}
    <text x="65" y="61" text-anchor="middle" class="btp-anneau-val">${total ? eur(total) : '—'}</text>
    <text x="65" y="78" text-anchor="middle" class="btp-anneau-lbl">prévisionnel</text>
  </svg>`;
}

// Une rangée de la carte « Charge » du tableau de bord : initiales, nom, jauge
// partagée entre les deux métiers, puis les compteurs. Le détail complet reste
// sur l'écran Chargés d'affaires (`#/btp/charges`).
function rangCharge(g) {
  const pct = (v) => Math.min(100, (v / CAPACITE_BTP.points) * 100);
  const initiales = (g.u.full_name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase();
  const cExp = couleurMission('expertise');
  const cAmo = couleurMission('amo');
  return `<div class="bd-gars${g.sature ? ' sature' : ''}">
    <span class="bd-ini">${esc(initiales)}</span>
    <div class="bd-gars-nom">
      <b>${esc(g.u.full_name)}</b>
      <span>${g.points} / ${CAPACITE_BTP.points} pts${g.sansNiveau ? ` · <em title="${g.sansNiveau} mission(s) sans niveau renseigné : elles ne pèsent aucun point">${g.sansNiveau} sans niveau</em>` : ''}</span>
      <div class="bd-jauge">
        <i style="width:${pct(g.ptsExpertise)}%;background:${cExp.couleur}" title="Expertise : ${g.ptsExpertise} pts"></i>
        <i style="width:${pct(g.ptsAmo)}%;background:${cAmo.couleur}" title="AMO : ${g.ptsAmo} pts"></i>
      </div>
    </div>
    <span class="bd-cpt" style="color:${cExp.encre}" title="Missions d'expertise en cours">Exp. <b>${g.expertises}</b></span>
    <span class="bd-cpt${g.amo.length >= CAPACITE_BTP.amoActives ? ' plein' : ''}" style="color:${cAmo.encre}" title="Missions AMO actives sur ${CAPACITE_BTP.amoActives} possibles">AMO <b>${g.amo.length}/${CAPACITE_BTP.amoActives}</b></span>
    <span class="bd-cpt bd-cpt-ca">${g.ca ? eur(g.ca) : '—'}</span>
  </div>`;
}

// ⚠ LE STYLE DU TABLEAU DE BORD VIT ICI, PAS DANS css/app.css : la feuille
// commune est retravaillée en parallèle, et tout est préfixé `bd-` pour ne rien
// toucher ailleurs. Les couleurs de métier arrivent par `--m` / `--m-encre`
// (teinteMission), le bleu du bandeau par `--accent-ink`, celui du menu.
export const STYLE_ACCUEIL_BTP = `<style>
.bd { --bd-ombre: 0 20px 44px -34px rgba(0,40,60,.55); }
/* L'en-tête de la coquille s'efface sur CET écran seulement (:has), et le corps
   perd ses marges pour que le bandeau aille d'un bord à l'autre. */
.esp-main:has(> .esp-body > .bd) > .esp-head { display: none; }
.esp-body:has(> .bd) { padding: 0 0 50px; }
.esp-body:has(> .bd) > .esp-vue-bandeau { display: none; }
.bd-bandeau { position: relative; overflow: hidden; padding: 32px 28px 92px;
  background: linear-gradient(115deg, var(--accent-ink, #004B62) 0%, #006B88 50%, #0092B8 100%); }
.bd-halo { position: absolute; border-radius: 50%; pointer-events: none; }
.bd-halo-1 { width: 520px; height: 520px; top: -260px; right: -80px; background: radial-gradient(circle, rgba(0,187,246,.55), transparent 65%); animation: bd-derive 18s ease-in-out infinite; }
.bd-halo-2 { width: 440px; height: 440px; bottom: -280px; left: 120px; background: radial-gradient(circle, rgba(247,147,30,.5), transparent 65%); animation: bd-derive 24s ease-in-out infinite reverse; }
.bd-entete { position: relative; display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 26px; }
.bd-sur { margin: 0 0 6px; font-size: 13px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: #7FE0FF; }
.bd-entete h1 { margin: 0; font-family: var(--font-display); font-size: 38px; font-weight: 700; letter-spacing: -.03em; color: #fff; }
.bd-vue-note { margin: 8px 0 0; font-size: 13px; color: #FFE2BF; }
.bd-cmd { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.bd-cmd .esp-vue { display: flex; align-items: center; gap: 6px; margin: 0; padding: 4px 6px 4px 14px; border-radius: 999px;
  background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.24); color: #fff; }
.bd-cmd .esp-vue > span { font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: rgba(255,255,255,.8); }
.bd-cmd .esp-vue select { background: transparent; border: 0; color: #fff; font-weight: 600; font-size: 13px; padding: 4px 6px; box-shadow: none; }
.bd-cmd .esp-vue select option { color: #16172B; }
.bd-cmd .esp-vue.est-filtree { background: #F7931E; border-color: #F7931E; }
.bd-date { padding: 8px 14px; border-radius: 999px; background: #F7931E; color: #2B1600; font-size: 13px; font-weight: 700; }
/* Le raccourci vers l'agenda : la meme pastille claire que le selecteur de
   vue, pour qu'il se lise comme une commande du bandeau et non comme un
   chiffre de plus. Il n'est dessine qu'au telephone. */
.bd-vers-agenda { display: inline-flex; align-items: center; gap: 7px; padding: 7px 13px; border-radius: 999px;
  border: 1px solid rgba(255,255,255,.35); background: rgba(255,255,255,.14); color: #fff;
  font-size: 13px; font-weight: 650; cursor: pointer; }
.bd-vers-agenda b { min-width: 20px; height: 20px; display: inline-grid; place-items: center; border-radius: 999px;
  background: #fff; color: #004B62; font-size: 11.5px; font-weight: 800; }
.bd-tuiles { position: relative; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
.bd-tuile { display: flex; flex-direction: column; gap: 2px; padding: 16px 18px; border-radius: 18px; text-decoration: none; color: #fff;
  background: rgba(255,255,255,.14); border: 1px solid rgba(255,255,255,.26); transition: transform .25s, background .25s; }
.bd-tuile:hover { transform: translateY(-3px); background: rgba(255,255,255,.22); color: #fff; }
.bd-tuile-lbl { display: flex; align-items: center; gap: 8px; font-size: 11.5px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: rgba(255,255,255,.9); }
.bd-tuile-lbl i { width: 9px; height: 9px; border-radius: 50%; flex: none; }
.bd-tuile b { margin-top: 10px; font-family: var(--font-display); font-size: 36px; font-weight: 700; letter-spacing: -.03em; line-height: 1.1; }
.bd-tuile-sous { font-size: 12.5px; color: rgba(255,255,255,.86); }
.bd-tuile-note { margin-top: 4px; font-size: 12px; font-weight: 600; color: #FFE2BF; }
.bd-corps { position: relative; margin: -56px 28px 0; display: flex; flex-direction: column; gap: 18px; }
/* ⚠ DE L'AIR SOUS LA DERNIERE CARTE, AU TELEPHONE. La pastille des rappels
   et la bulle de messagerie flottent a 637-674 px et 686-740 px du haut de la
   fenetre, juste au-dessus de la barre du bas. Sans cette reserve la page
   s'arretait pile sous la carte Agenda : impossible de la remonter, elle
   restait a 568 px et la fleche de la semaine suivante tombait sous la
   pastille, donc intouchable (mesure a 375 px le 09/12/2026).
   La borne est 760 px, celle de surTelephone() : c'est elle qui decide que la
   carte Agenda existe, et les deux doivent basculer ensemble. */
@media screen and (max-width: 760px) { .bd-corps { padding-bottom: 180px; } }
.bd-duo { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
.bd-duo-charge { grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); }
.bd-duo-seul { grid-template-columns: minmax(0, 1fr); }
.bd-carte { margin: 0; border-radius: 20px; box-shadow: var(--bd-ombre); transition: transform .3s, box-shadow .3s; }
.bd-carte:hover { transform: translateY(-2px); box-shadow: 0 26px 50px -30px rgba(0,40,60,.5); }
.bd-tete { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; }
.bd-tete h2 { margin: 0; font-size: 17px; }
.bd-puce { width: 12px; height: 12px; border-radius: 4px; background: var(--m); flex: none; }
.bd-lien { margin-left: auto; font-size: 13px; font-weight: 600; text-decoration: none; white-space: nowrap; }
.bd-etapes { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 7px; align-items: end; }
.bd-etape { display: flex; flex-direction: column; gap: 6px; min-width: 0; text-decoration: none; color: var(--text); }
.bd-etape b { text-align: center; font-family: var(--font-display); font-size: 19px; font-weight: 700; color: var(--muted-2); }
.bd-etape.plein b { color: var(--m-encre); }
.bd-fut { height: 66px; display: flex; align-items: flex-end; background: var(--card-2); border-radius: 10px; overflow: hidden; }
.bd-fut i { display: block; width: 100%; border-radius: 10px; background: var(--line-strong); transform-origin: bottom; }
.bd-etape.plein .bd-fut i { background: linear-gradient(180deg, color-mix(in srgb, var(--m) 70%, #fff), var(--m)); }
.bd-etape:hover .bd-fut { box-shadow: inset 0 0 0 1.5px var(--m); }
.bd-etape em { font-style: normal; font-size: 10.5px; line-height: 1.25; font-weight: 600; color: var(--muted); text-align: center; min-height: 26px; overflow-wrap: anywhere; }
.bd-pied { margin: 12px 0 0; padding-top: 10px; border-top: 1px solid var(--line); font-size: 13px; color: var(--muted); }
.bd-gars { display: grid; grid-template-columns: 38px minmax(0, 1fr) auto auto auto; gap: 14px; align-items: center; padding: 11px 0; border-bottom: 1px solid var(--line); }
.bd-gars:last-child { border-bottom: 0; }
.bd-ini { width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; background: var(--accent-ink, #004B62); color: #7FE0FF; font-weight: 700; font-size: 13px; }
.bd-gars-nom { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.bd-gars-nom b { font-size: 14px; }
.bd-gars-nom > span { font-size: 12.5px; color: var(--muted); }
.bd-gars-nom em { font-style: normal; color: var(--amber); }
.bd-gars.sature .bd-gars-nom > span { color: var(--red); font-weight: 700; }
.bd-jauge { height: 7px; border-radius: 999px; background: var(--card-2); overflow: hidden; display: flex; margin-top: 3px; }
.bd-jauge i { display: block; height: 100%; }
.bd-cpt { font-size: 12px; font-weight: 600; white-space: nowrap; }
.bd-cpt b { font-size: 15px; }
.bd-cpt.plein { padding: 2px 8px; border-radius: 999px; box-shadow: inset 0 0 0 1.5px currentColor; }
.bd-cpt-ca { color: var(--text); font-weight: 700; font-size: 13px; min-width: 64px; text-align: right; }
.bd-ca { display: flex; align-items: center; gap: 24px; flex-wrap: wrap; }
.bd-ca .btp-anneau { width: 140px; height: 140px; flex: none; }
.bd-ca-parts { flex: 1; min-width: 180px; display: flex; flex-direction: column; gap: 14px; }
.bd-ca-lbl { display: flex; align-items: baseline; gap: 8px; font-size: 14px; font-weight: 600; }
.bd-ca-lbl span { color: var(--m-encre); }
.bd-ca-lbl b { margin-left: auto; }
.bd-ca-lbl em { font-style: normal; width: 42px; text-align: right; color: var(--muted); }
.bd-ca-bar { height: 8px; border-radius: 999px; background: var(--card-2); margin-top: 6px; overflow: hidden; }
.bd-ca-bar i { display: block; height: 100%; background: var(--m); border-radius: 999px; }
.bd .agenda-card, .bd-corps > .card:last-child { margin: 0; border-radius: 20px; box-shadow: var(--bd-ombre); }
@keyframes bd-derive { 0%, 100% { transform: translate(0, 0); } 50% { transform: translate(60px, 30px); } }
/* ⚠ PAS D'OPACITÉ DANS L'ENTRÉE : si l'animation ne joue pas (onglet en veille,
   navigateur qui la coupe), l'écran doit rester lisible à sa première image. */
@keyframes bd-monte { from { transform: translateY(16px); } to { transform: none; } }
@keyframes bd-pousse { from { transform: scaleY(.15); } to { transform: scaleY(1); } }
@keyframes bd-remplit { from { width: 0; } }
@keyframes bd-trace { from { stroke-dashoffset: 327; } }
.bd-anim .bd-tuile, .bd-anim .bd-carte, .bd-anim .bd-corps > .card { animation: bd-monte .7s cubic-bezier(.2,.8,.2,1) both; }
.bd-anim .bd-tuile:nth-child(2) { animation-delay: .07s; } .bd-anim .bd-tuile:nth-child(3) { animation-delay: .14s; } .bd-anim .bd-tuile:nth-child(4) { animation-delay: .21s; }
.bd-anim .bd-duo:first-child .bd-carte { animation-delay: .18s; } .bd-anim .bd-duo + .bd-duo .bd-carte { animation-delay: .3s; } .bd-anim .bd-corps > .card { animation-delay: .4s; }
.bd-anim .bd-fut i { animation: bd-pousse 1s cubic-bezier(.2,.8,.2,1) .45s both; }
.bd-anim .bd-jauge i, .bd-anim .bd-ca-bar i { animation: bd-remplit 1.2s .55s both; }
.bd-anim .btp-anneau circle + circle { animation: bd-trace 1.4s .5s both; }
@media (prefers-reduced-motion: reduce) { .bd *, .bd { animation: none !important; transition: none !important; } }
@media screen and (max-width: 1100px) { .bd-tuiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } .bd-duo, .bd-duo-charge { grid-template-columns: minmax(0, 1fr); } }
@media screen and (max-width: 640px) {
  .bd-bandeau { padding: 18px 16px 70px; }
  .bd-entete { margin-bottom: 16px; } .bd-entete h1 { font-size: 26px; }
  .bd-tuiles { gap: 10px; } .bd-tuile { padding: 12px 13px; } .bd-tuile b { font-size: 24px; }
  .bd-corps { margin: -50px 16px 0; }
  .bd-etapes { grid-template-columns: repeat(4, minmax(0, 1fr)); row-gap: 12px; }
  .bd-gars { grid-template-columns: 34px minmax(0, 1fr) auto auto; gap: 10px; }
  /* ⚠ LES EN-TETES DE CARTE PASSENT A LA LIGNE (09/12/2026). Titre, bouton et
     lien tiennent cote a cote a 1 000 px, pas a 343 : sur l'ecran Charges
     d'affaires le titre « Bareme Expertise » se cassait en deux lignes, le
     bouton « Modifier les tarifs » devenait un ovale de trois lignes et
     « Voir les missions » sortait de la carte (mesure a 390 px : il reclamait
     321 px pour 297 de place). */
  .bd-tete { flex-wrap: wrap; row-gap: 8px; }
  .bd-cpt-ca { display: none; }
}
</style>`;

// ---------------------------------------------------------------- Le référentiel AMO
// Le manuel opérationnel V5 porte la doctrine du cabinet : le catalogue, la façon de
// fixer un taux, le déroulé d'une mission, la limite à ne pas franchir. Elle n'avait
// aucune place dans le CRM — il fallait rouvrir le PDF. Ces blocs la mettent sous les
// yeux là où on s'en sert, sur l'écran des missions AMO.

// 3. Le catalogue : les trois niveaux d'AMO et ce qu'ils pèsent. Les honoraires n'y
// figurent pas — ils ne se lisent pas par niveau mais par montant de travaux, et le
// calculateur plus bas y répond mieux qu'une colonne répétée trois fois.
const catalogueAmo = () => {
  const lignes = NIVEAUX_BTP.filter(n => n.mission === 'amo');
  return `<div class="card btp-ref" style="${teinteMission('amo')}">
    <div class="card-head"><h2>Catalogue AMO</h2>
      <span class="grow"></span>
      <span class="muted small">Manuel V5 &middot; §3</span>
    </div>
    <p class="btp-ref-sous">Les trois niveaux de mission, et ce que chacun pèse dans la capacité d'un chargé d'affaires.</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Niveau interne</th><th>Profil de mission</th><th class="num">Points</th></tr></thead>
      <tbody>${lignes.map(n => `<tr>
        <td>${marqueMission('amo')}<b>${esc(n.label)}</b></td>
        <td class="small">${esc(n.contenu)}</td>
        <td class="num"><b class="btp-pts">${n.points}</b></td>
      </tr>`).join('')}</tbody>
    </table></div>
    <p class="btp-ref-phrase">« Honoraires de ${esc(HONORAIRES_AMO.taux)}, selon le montant, la durée, la complexité
      et le niveau d'accompagnement. Minimum d'honoraires : ${eur(HONORAIRES_AMO.minimum)} HT. »</p>
  </div>`;
};

// 4. La matrice. Un tableau ne dit pas de lui-même qu'il se clique : chaque case porte
// donc une pastille à cocher, et la consigne est posée en tête, pas en légende.
const matriceAmo = (scores) => {
  const choisis = scores.filter(v => v !== null).length;
  const total = MATRICE_AMO.criteres.length;
  return `<div class="card btp-ref" style="${teinteMission('amo')}">
    <div class="card-head"><h2>Matrice interne des critères</h2>
      <span class="grow"></span>
      <span class="muted small">Manuel V5 &middot; §4</span>
    </div>
    <p class="btp-ref-sous">${esc(MATRICE_AMO.intro)}</p>
    <p class="btp-ref-action">
      <b>Cochez une case par ligne</b> — le score et le taux se calculent juste en dessous.
      <span>${choisis} sur ${total}</span>
    </p>
    <div class="table-wrap"><table class="btp-matrice">
      <thead><tr><th>Critère</th><th>0 point</th><th>1 point</th><th>2 points</th></tr></thead>
      <tbody>${MATRICE_AMO.criteres.map((c, i) => `<tr class="${scores[i] === null ? 'a-coter' : ''}">
        <!-- ⚠ L'AIDE EST DANS LA CELLULE DU CRITERE, pas en legende sous le
             tableau : une note de bas de tableau se lit une fois et ne se relit
             jamais, alors que la question « qu'est-ce qu'on mesure ici ? » se
             pose au moment de cocher la ligne. -->
        <th scope="row">${esc(c.label)}${c.aide ? `<em class="btp-crit-aide">${esc(c.aide)}</em>` : ''}</th>
        ${c.valeurs.map((v, n) => `<td class="choix ${scores[i] === n ? 'on' : ''}" data-crit="${i}" data-score="${n}"
          role="radio" aria-checked="${scores[i] === n}" tabindex="0">
          <span class="btp-coche"></span>${esc(v)}</td>`).join('')}
      </tr>`).join('')}</tbody>
    </table></div>
    <p class="muted small">${choisis ? "Recliquer une case cochée l'annule." : `Les ${total} lignes sont à coter.`}</p>
  </div>`;
};

// 4 ter. La matrice et le score en UN outil (08/12/2026, Élodie : « alléger
// cette matrice et faciliter au maximum la compréhension de ce tableau qui est
// censé être un outil d'aide »). Cinq questions en mots simples, trois réponses
// courtes à cliquer ; le résultat (score, taux, honoraires) se lit à côté et
// bouge à chaque clic.
// ⚠ LES QUESTIONS ET LEUR RENDU SONT PARTAGÉS AVEC LA FICHE PROJET depuis le
// 11/12/2026 : ils vivent dans `btp-amo.js` (`questionsComplexite`). Les garder
// ici aurait fait deux jeux de questions sur le même barème, soit l'inverse de
// ce que l'intro de l'outil promet : « deux chargés d'affaires doivent arriver
// au même résultat sur le même dossier ».
const outilComplexiteAmo = (scores, travaux, tauxChoisi) => {
  const crit = MATRICE_AMO.criteres;
  const choisis = scores.filter(v => v !== null).length;
  const total = scores.reduce((t, v) => t + (v ?? 0), 0);
  const max = crit.length * 2;
  const palier = choisis ? tauxSuggere(total) : null;
  return `<div class="card btp-ref mx" style="${teinteMission('amo')}">
    <div class="card-head"><h2>Évaluer la complexité de la mission</h2>
      <span class="grow"></span>
      ${choisis ? '<button type="button" class="btn ghost sm" id="mx-raz">Tout effacer</button>' : ''}
      <span class="muted small">Manuel V5 &middot; §4</span>
    </div>
    <p class="mx-intro">Répondez aux ${crit.length} questions : le score, le taux et les honoraires se calculent au fur et à mesure.
      Deux chargés d'affaires doivent arriver au même résultat sur le même dossier.</p>
    <div class="mx-corps">
      ${questionsComplexite({ criteres: crit, cote: (c, i) => scores[i] })}
      <aside class="mx-res">
        <p class="mx-res-lbl">Score de complexité</p>
        <p class="mx-res-score"><b>${total}</b><span>/ ${max}</span></p>
        <div class="mx-paliers">${MATRICE_AMO.paliers.map(p => `<div class="${palier === p ? 'on' : ''}" style="flex:${p.max - p.min + 1}">
          <i></i><b>${p.taux} %</b><span>${p.min}–${p.max}</span></div>`).join('')}</div>
        ${palier
          ? `<p class="mx-res-taux">Taux conseillé : <b>${palier.taux} %</b><span>${esc(palier.regle)}</span></p>`
          : '<p class="mx-res-taux vide">Répondez aux questions pour obtenir le taux.</p>'}
        ${choisis && choisis < crit.length ? `<p class="mx-manque">Encore ${crit.length - choisis} question${crit.length - choisis > 1 ? 's' : ''} : taux provisoire.</p>` : ''}
        <div class="mx-calc">
          <p class="mx-res-lbl">Honoraires</p>
          ${champsHonoraires({ travaux, taux: tauxChoisi ?? (palier ? palier.taux : '') })}
          <div id="hono-res">${resultatHonoraires(scores, travaux, tauxChoisi)}</div>
        </div>
      </aside>
    </div>
    <p class="btp-ref-garde">${esc(MATRICE_AMO.reserve)}</p>
  </div>`;
};

// 4 bis. Le score, le taux qu'il commande, et ce que ce taux donne en euros. Le barème
// d'exemples du manuel a disparu au profit du calculateur : il répond à la même
// question avec le vrai montant du dossier plutôt qu'avec sept montants ronds.
const scoreComplexite = (scores, travaux, tauxChoisi) => {
  const totalPts = scores.reduce((t, v) => t + (v ?? 0), 0);
  const choisis = scores.filter(v => v !== null).length;
  const complet = choisis === MATRICE_AMO.criteres.length;
  const manque = MATRICE_AMO.criteres.length - choisis;
  const palier = tauxSuggere(totalPts);
  return `<div class="card btp-ref" style="${teinteMission('amo')}">
    <div class="card-head"><h2>Score de complexité</h2>
      <span class="grow"></span>
      ${choisis ? '<button type="button" class="btn ghost sm" id="mx-raz">Effacer la cotation</button>' : ''}
      <span class="muted small">Manuel V5 &middot; §4</span>
    </div>

    <div class="btp-score">
      <div class="btp-score-val ${complet ? 'plein' : ''}">
        <b>${totalPts}</b><span>points de complexité sur 10</span>
      </div>
      <span class="btp-score-fleche" aria-hidden="true">→</span>
      <div class="btp-score-taux">
        ${choisis ? `<b>${palier.taux} %</b><span>${esc(palier.regle)}</span>`
          : '<b class="muted">—</b><span>Cotez les critères ci-dessus</span>'}
      </div>
    </div>
    ${choisis && !complet ? `<p class="btp-ref-manque">${manque} critère${manque > 1 ? 's' : ''} encore à coter : ce taux n'est pas définitif.</p>` : ''}

    <div class="btp-score-duo">
      <div class="table-wrap"><table>
        <thead><tr><th class="num">Score</th><th class="num">Taux</th><th>Règle</th></tr></thead>
        <tbody>${MATRICE_AMO.paliers.map(p => `<tr class="${choisis && p === palier ? 'btp-palier-on' : ''}">
          <td class="num">${p.min} à ${p.max}</td>
          <td class="num"><b>${p.taux} %</b></td>
          <td class="small">${esc(p.regle)}</td>
        </tr>`).join('')}</tbody>
      </table></div>

      <div class="btp-calc">
        <h3 class="btp-ref-titre">Calculateur d'honoraires</h3>
        ${champsHonoraires({ travaux, taux: tauxChoisi ?? (scores.some(x => x !== null) ? tauxSuggere(scores.reduce((t, x) => t + (x ?? 0), 0)).taux : '') })}
        <div id="hono-res">${resultatHonoraires(scores, travaux, tauxChoisi)}</div>
      </div>
    </div>
    <p class="btp-ref-garde">${esc(MATRICE_AMO.reserve)}</p>
  </div>`;
};

// Le résultat seul : il se redessine à chaque frappe, sans refaire toute la page —
// sans quoi le champ perdrait le curseur à chaque chiffre saisi.
// Le taux suit la cotation tant qu'on n'y touche pas ; il reste libre ensuite, comme
// le manuel le prévoit avec son taux final distinct du taux suggéré.
function resultatHonoraires(scores, travaux, tauxChoisi) {
  const cotes = scores.filter(v => v !== null).length;
  const sug = cotes ? tauxSuggere(scores.reduce((t, v) => t + (v ?? 0), 0)).taux : null;
  return resultatsHonoraires(travaux, tauxChoisi ?? sug, sug);
}

// 5. Les phases. Le poids dit ce que chacune PÈSE dans la mission, d'où la barre :
// on voit tout de suite que l'accompagnement travaux en fait le tiers.
//
// ⚠ CE N'EST PLUS LA CLÉ DE FACTURATION, et le texte ne doit plus le dire. Le
// manuel V5 présentait ces poids comme tels, mais le cabinet facture désormais en
// trois appels — 40 % à la signature, 40 % au suivi intermédiaire, 20 % à la
// réception (`ACTIVITIES.btp.echeances.amo`, arbitré le 19/09/2026). Laisser
// « clé de facturation » ici donnait deux vérités dans la même application : celui
// qui lit cet écran facturerait 10 % au cadrage, celui qui lit l'échéancier
// facturerait 40 % à la signature. Une seule fait foi, c'est l'échéancier.
// 08/12 : la liste verticale devient une frise horizontale. En haut, une barre
// unique découpée selon les poids (elle se remplit segment par segment) ; dessous,
// les six phases en colonnes sur un fil qui se trace. Survoler une phase allume
// son segment. Textes, poids et étapes du pipeline inchangés.
const phasesAmo = () => `<div class="card btp-ref ph" style="${teinteMission('amo')}">
  <div class="card-head"><h2>Phases d'accompagnement</h2>
    <span class="grow"></span>
    <span class="muted small">Manuel V5 &middot; §5</span>
  </div>
  <div class="ph-barre" aria-hidden="true">${PHASES_AMO.map((p, i) => `<span class="ph-seg" style="flex:${p.poids};--i:${i}"><b>${p.poids}&nbsp;%</b></span>`).join('')}</div>
  <ol class="ph-frise">${PHASES_AMO.map((p, i) => {
    const et = p.etape && act().stages.find(s => s.key === p.etape);
    return `<li class="ph-etape" style="--i:${i}">
      <span class="ph-num">${p.num}</span>
      <b class="ph-nom">${esc(p.label).replace(/ccompagnement/g, 'ccompagne&shy;ment')} <em>${p.poids}&nbsp;%</em></b>
      ${et ? `<span class="ph-pipe">${esc(et.label)}</span>` : ''}
      <span class="ph-txt">${esc(p.contenu)}</span>
    </li>`;
  }).join('')}</ol>
  <p class="muted small">Les six poids font 100 % et disent ce que chaque phase pèse dans la mission.
    <b>Ce n'est pas l'échéancier</b> : une mission se facture en trois fois — 40 % à la signature,
    40 % au suivi intermédiaire, 20 % à la réception —, depuis la fiche de l'affaire.</p>
</div>`;

// 6. La limite à ne pas franchir. Elle est ici parce qu'elle se joue au moment du
// devis, pas au moment du litige.
// 08/12 : la frontière se dessine. À gauche l'AMO (orange), à droite la maîtrise
// d'œuvre (bleu nuit, hachurée : hors mission), une ligne pointillée qui se trace
// entre les deux et une pastille « à signaler » qui bat dessus. Les libellés des
// deux côtés RÉSUMENT les règles 1 et 3 de `FRONTIERE_AMO` ; les quatre règles
// complètes restent affichées dessous et font foi.
// ⚠ SI `FRONTIERE_AMO.regles` CHANGE, relire `FRONTIERE_COTES` : il n'est pas lu
// depuis schema.js et ne suivra pas tout seul.
const FRONTIERE_COTES = {
  amo: ['Assister le maître d’ouvrage', 'Conseiller le maître d’ouvrage'],
  moe: ['Conception', 'Prescription d’exécution', 'Direction d’entreprise', 'Pilotage assimilable à une mission de constructeur'],
};
const frontiereAmo = () => `<div class="card btp-ref fr" style="${teinteMission('amo')}">
  <div class="card-head"><h2>Frontière AMO / maîtrise d'œuvre</h2>
    <span class="grow"></span>
    <span class="muted small">Manuel V5 &middot; §6</span>
  </div>
  <div class="fr-scene">
    <section class="fr-cote fr-amo">
      <p class="fr-eti">Mission AMO</p>
      <h3>L'AMO assiste et conseille</h3>
      <ul>${FRONTIERE_COTES.amo.map((t, i) => `<li style="--i:${i}"><span aria-hidden="true">✓</span>${esc(t)}</li>`).join('')}</ul>
    </section>
    <div class="fr-ligne" aria-hidden="true"><span class="fr-alerte">!</span></div>
    <section class="fr-cote fr-moe">
      <p class="fr-eti">Maîtrise d'œuvre &middot; hors mission</p>
      <h3>Jamais présentée comme telle</h3>
      <ul>${FRONTIERE_COTES.moe.map((t, i) => `<li style="--i:${i}"><span aria-hidden="true">✕</span>${esc(t)}</li>`).join('')}</ul>
      <p class="fr-note">À signaler avant engagement</p>
    </section>
  </div>
  <ol class="fr-regles">${FRONTIERE_AMO.regles.map((r, i) => `<li style="--i:${i}"><span>${i + 1}</span>${esc(r)}</li>`).join('')}</ol>
  <p class="btp-ref-garde"><b>Référence de travail&nbsp;:</b> ${esc(FRONTIERE_AMO.reference)}</p>
</div>`;

// 13. Le partage des honoraires. Deux clés existent, selon l'origine du dossier,
// mais elles portent le MÊME taux : 60 % pour l'indépendant, 40 % pour le
// cabinet au départ (22/12/2026), réglable au curseur par la direction. L'écran le dit alors en une seule carte — deux blocs
// identiques côte à côte feraient lire une différence qui n'existe plus. Dès
// qu'un taux rediverge dans schema.js, les deux blocs reviennent d'eux-mêmes.
// Les taux et les montants viennent tous de REMUNERATION_BTP : rien n'est écrit en
// dur ici, changer la clé dans schema.js suffit à refaire les barres, le simulateur
// et le tableau.
// Depuis le 08/12/2026 (refonte de l'écran) : une barre partagée par clé, un
// simulateur qui calcule les deux parts pour un montant donné, et le tableau des
// exemples replié dessous.
const SIMU_DEFAUT = 9000;
const modeleRemuneration = () => {
  const toutes = REMUNERATION_BTP.origines;
  // Une carte par clé TANT QU'ELLES DIFFÈRENT ; une seule quand elles se valent.
  const memeTaux = toutes.every(x => x.cabinet === toutes[0].cabinet && x.independant === toutes[0].independant);
  const o = memeTaux
    ? [{ cle: 'unique', label: 'Toutes origines', court: 'Toutes origines',
      independant: toutes[0].independant, cabinet: toutes[0].cabinet, memeTaux: true }]
    : toutes;
  return `<section class="card bd-carte ca-remu">
    <div class="bd-tete"><h2>Modèle de rémunération</h2><span class="muted small">Manuel V5 &middot; §13</span></div>
    <p class="ca-sous">Ce qui revient au chargé d'affaires indépendant, et ce qui reste au cabinet${memeTaux ? '' : ", selon l'origine du dossier"}.</p>
    <div class="ca-cles${memeTaux ? ' est-une' : ''}">${o.map(x => `<div class="ca-cle">
      <span class="ca-cle-t">${esc(x.label)}</span>
      ${x.memeTaux && scope.isDirection ? curseurRemuneration(x.independant)
        : `<div class="ca-split" data-split><i style="width:${x.independant}%">${x.independant} % indépendant</i><em>${x.cabinet} % cabinet</em></div>`}
      <p>${x.memeTaux ? "L'origine du dossier ne change pas le partage : la même clé s'applique à tous les dossiers, apportés comme reçus."
        : x.canaux ? `Origine du lead : ${x.canaux.map(c => esc(c)).join(' ou ')}.`
        : 'Toutes les autres origines : site, publicité, partenaire, appel entrant, ancien client.'}</p>
    </div>`).join('')}</div>
    <div class="ca-simu">
      <b>Simulateur</b>
      <label><span class="muted small">Honoraires HT</span>
        <input type="range" id="ca-simu" min="1000" max="30000" step="500" value="${SIMU_DEFAUT}" aria-label="Honoraires HT à simuler"></label>
      <output id="ca-simu-val">${eur(SIMU_DEFAUT)}</output>
      <div class="ca-simu-parts">${o.map(x => `<span class="ca-simu-part ${esc(x.cle)}">${esc(x.court)} : <b data-part="${x.independant}">${eur(partRemuneration(SIMU_DEFAUT, x.independant))}</b> pour l'indépendant</span>`).join('')}</div>
    </div>
    <p class="ca-sous">${memeTaux
      ? "L'origine du lead reste enregistrée sur chaque affaire, mais elle ne change plus le partage : le même taux s'applique partout."
      : "La clé se lit sur l'<b>origine du lead</b> choisie au moment de la fiche découverte, expertise comme AMO — rien d'autre à cocher, rien à ressaisir. Une origine non listée relève du cabinet."}</p>
    <details class="ca-plis"><summary>Le tableau des exemples</summary>
      <div class="table-wrap"><table class="btp-remu">
        <thead>
          <tr><th rowspan="2">Honoraires HT</th>
            ${o.map(x => `<th colspan="2" class="groupe">${esc(x.court)}</th>`).join('')}</tr>
          <tr>${o.map(x => `<th class="num">Indép. ${x.independant} %</th><th class="num cab">Cabinet ${x.cabinet} %</th>`).join('')}</tr>
        </thead>
        <tbody>${REMUNERATION_BTP.exemples.map(h => `<tr>
          <th scope="row">${eur(h)}</th>
          ${o.map(x => `<td class="num"><b>${eur(partRemuneration(h, x.independant))}</b></td>
            <td class="num cab">${eur(partRemuneration(h, x.cabinet))}</td>`).join('')}
        </tr>`).join('')}</tbody>
      </table></div>
    </details>
    <p class="ca-regle"><b>Règle :</b> ${esc(REMUNERATION_BTP.regle)}</p>
  </section>`;
};
// Le curseur du partage (direction seule ; la base refuse aux autres). ⚠ IL
// N'APPARAÎT QUE TANT QUE LES DEUX CLÉS SE VALENT : il pose UN taux pour
// toutes les origines, et le faire glisser sur deux clés différentes les
// aurait fusionnées sans qu'on l'ait demandé.
// ⚠ IL VIT DANS LA CARTE « TOUTES ORIGINES », SOUS SA BARRE (22/12/2026,
// Élodie) : c'est cette barre qu'il fait bouger, il n'a pas à se chercher
// dans un encadré à part.
// ⚠ LE CURSEUR EST LA BARRE ELLE-MÊME (22/12/2026, Élodie : « sur la bande je
// veux pouvoir dérouler directement dessus »). Un <input type="range">
// transparent recouvre la barre ; sa poignée, une pastille blanche, se pose
// sur la frontière bleu / gris. Il déborde d'une demi-poignée de chaque côté
// pour que le centre de la poignée tombe pile sur la frontière à 0 % comme à
// 100 %. Clavier et lecteur d'écran gardent un vrai curseur.
const curseurRemuneration = (part) => `<div class="ca-split-zone">
    <div class="ca-split" data-split><i style="width:${part}%">${part} % indépendant</i><em>${100 - part} % cabinet</em></div>
    <input type="range" id="ca-part" class="ca-split-curseur" min="0" max="100" step="1" value="${part}"
           aria-label="Part de l'indépendant, en pourcentage" title="Faites glisser pour régler le partage">
  </div>
  <p class="ca-split-aide muted small">Faites glisser la barre pour régler le partage : il est enregistré au lâcher, pour tous les dossiers.
    ${part !== REMUNERATION_DEFAUT ? `<button type="button" class="btn ghost sm" id="ca-part-raz">Revenir à ${REMUNERATION_DEFAUT} / ${100 - REMUNERATION_DEFAUT}</button>` : ''}</p>`;

// Le curseur montre le partage pendant qu'on le fait glisser, et ne
// l'enregistre qu'au lâcher : une écriture par pixel aurait noyé la base.
function lierCurseurRemuneration(racine, apres) {
  const c = racine.querySelector('#ca-part');
  if (!c) return;
  const montrer = (p) => {
    racine.querySelectorAll('[data-split]').forEach(s => {
      s.querySelector('i').style.width = `${p}%`;
      s.querySelector('i').textContent = `${p} % indépendant`;
      s.querySelector('em').textContent = `${100 - p} % cabinet`;
    });
    racine.querySelectorAll('.ca-simu-parts [data-part]').forEach(b => { b.dataset.part = p; });
    racine.querySelector('#ca-simu')?.oninput?.();
    c.style.setProperty('--pct', `${p}%`);
  };
  const enregistrer = async (p) => {
    try {
      await enregistrerRemunerationBtp(p);
      toast(`Partage enregistré : ${p} % pour l'indépendant, ${100 - p} % pour le cabinet`);
      apres?.();
    } catch (e) {
      toast(`Enregistrement refusé : ${e.message || e}`, 'err');
    }
  };
  c.oninput = () => montrer(Number(c.value));
  c.onchange = () => enregistrer(Number(c.value));
  racine.querySelector('#ca-part-raz')?.addEventListener('click', () => enregistrer(REMUNERATION_DEFAUT));
  montrer(Number(c.value));
}

// Le simulateur se rebranche à chaque dessin : le HTML est réécrit à chaque fois.
function lierSimulateur(racine) {
  const r = racine.querySelector('#ca-simu');
  if (!r) return;
  r.oninput = () => {
    const h = Number(r.value) || 0;
    racine.querySelector('#ca-simu-val').textContent = eur(h);
    racine.querySelectorAll('.ca-simu-parts [data-part]').forEach(b => { b.textContent = eur(partRemuneration(h, Number(b.dataset.part))); });
    r.style.setProperty('--pct', `${((h - r.min) / (r.max - r.min)) * 100}%`);
  };
  r.oninput();
}

// 8. La fiche métier, sur l'écran du réseau : ce qu'on attend de quelqu'un avant de
// l'habiliter, et ce qu'on lui demande une fois qu'il l'est. Repliée par défaut :
// c'est une référence qu'on ouvre, pas ce qu'on vient voir.
const ficheMetier = () => `<details class="card bd-carte ca-fiche">
  <summary>
    <span class="ca-fiche-ico" aria-hidden="true">📘</span>
    <span><b>Fiche métier — ${esc(FICHE_CHARGE_BTP.intitule)}</b>
      <em>${FICHE_CHARGE_BTP.dimensions.length} compétences attendues, ${FICHE_CHARGE_BTP.missions.length} missions principales · Manuel V5 §8</em></span>
    <span class="ca-fiche-plus">Déplier</span>
  </summary>
  <div class="ca-fiche-corps">
    <div class="ca-dims">${FICHE_CHARGE_BTP.dimensions.map(([d, a]) => `<div><b>${esc(d)}</b><span>${esc(a)}</span></div>`).join('')}</div>
    <div>
      <h3 class="btp-ref-titre">Missions principales</h3>
      <ul class="btp-regles">${FICHE_CHARGE_BTP.missions.map(m => `<li>${esc(m)}</li>`).join('')}</ul>
    </div>
  </div>
</details>`;

// ---------------------------------------------------------------- Le référentiel Expertise
// Le manuel V6, propre au pôle Expertise, dit ce que le cabinet est, ce qu'il sait
// faire, comment il qualifie une mission et où il passe la main. Comme pour l'AMO,
// cette doctrine est posée sur l'écran où l'on s'en sert.

// 1. Le positionnement, et la chaîne de rédaction qui en découle.
const positionnementExpertise = () => `<div class="card btp-ref" style="${teinteMission('expertise')}">
  <div class="card-head"><h2>Positionnement du pôle Expertise</h2>
    <span class="grow"></span>
    <span class="muted small">Manuel V6 &middot; §1</span>
  </div>
  <p class="btp-ref-phrase">${esc(POSITIONNEMENT_EXPERTISE.intro)}</p>
  <div class="table-wrap"><table>
    <tbody>${POSITIONNEMENT_EXPERTISE.principes.map(([k, v], i) => `<tr${i === POSITIONNEMENT_EXPERTISE.principes.length - 1 ? ' class="exp-limite"' : ''}>
      <th scope="row">${esc(k)}</th><td class="small">${esc(v)}</td>
    </tr>`).join('')}</tbody>
  </table></div>
  <div class="mf-bloc-titre" style="margin-top:16px">Principe de rédaction — chaque maillon reste séparé</div>
  <div class="exp-chaine">${POSITIONNEMENT_EXPERTISE.redaction.map(x => `<span>${esc(x)}</span>`).join('<i>→</i>')}</div>
</div>`;

// 2. Ce qu'on sait faire, rangé par famille.
const typologieExpertise = () => `<div class="card btp-ref" style="${teinteMission('expertise')}">
  <div class="card-head"><h2>Typologie des missions</h2>
    <span class="grow"></span>
    <span class="muted small">Manuel V6 &middot; §2</span>
  </div>
  <div class="table-wrap"><table>
    <thead><tr><th>Famille</th><th>Exemples de missions</th></tr></thead>
    <tbody>${TYPOLOGIE_EXPERTISE.map(([f, ex]) => `<tr>
      <td>${marqueMission('expertise')}<b>${esc(f)}</b></td><td class="small">${esc(ex)}</td>
    </tr>`).join('')}</tbody>
  </table></div>
</div>`;

// 3. L'offre : les trois niveaux, leur contenu, leur tarif de travail et leur poids.
const offreExpertise = () => {
  const lignes = NIVEAUX_BTP.filter(n => n.mission === 'expertise');
  return `<div class="card btp-ref" style="${teinteMission('expertise')}">
    <div class="card-head"><h2>Offre commerciale</h2>
      <span class="grow"></span>
      <span class="muted small">Manuel V6 &middot; §3</span>
    </div>
    <div class="table-wrap"><table>
      <thead><tr><th>Prestation</th><th>Ce que comprend la prestation</th><th>Tarif</th><th class="num">Points</th></tr></thead>
      <tbody>${lignes.map(n => `<tr>
        <td>${marqueMission('expertise')}<b>${esc(n.label)}</b></td>
        <td class="small">${esc(n.contenu)}</td>
        <td class="small">${esc(n.tarif)}</td>
        <td class="num"><b class="btp-pts">${n.points}</b></td>
      </tr>`).join('')}</tbody>
    </table></div>
    <p class="btp-ref-garde">${esc(OFFRE_EXPERTISE_NOTE)}</p>
  </div>`;
};

// 4. La qualification. Comme l'outil AMO, elle se remplit question par question ;
// mais rien ne s'additionne : chaque réponse désigne un niveau, et le plus souvent
// désigné l'emporte (`niveauExpertise`, inchangé). 08/12 : la grille 6 × 3 devient
// six questions courtes, le niveau proposé s'affiche à côté. Les textes complets
// restent ceux de `QUALIF_EXPERTISE_V6` : celui de la réponse choisie s'affiche
// sous la question quand il diffère du libellé court.
// ⚠ UN CRITÈRE AJOUTÉ À `QUALIF_EXPERTISE_V6` SANS ENTRÉE ICI s'affiche avec ses
// textes complets et sans « ? » : il ne disparaît pas.
const QUESTIONS_EXPERTISE = {
  desordres: ['Combien de désordres à examiner ?', ['1 sujet ciblé', '1 à 3 sujets liés', 'Multiples'],
    'Le nombre de problèmes constatés et leurs liens. Un sujet ciblé reste léger ; des désordres multiples ou imbriqués demandent une analyse complète.'],
  documents: ['Quel volume de documents ?', ['Faible', 'Moyen', 'Important'],
    'Ce qu’il faudra lire : devis, factures, PV, plans, échanges. Un historique long alourdit la mission.'],
  intervenants: ['Combien de parties en jeu ?', ['1 à 2', 'Plusieurs', 'Multiples'],
    'Les acteurs du dossier : entreprises, assureurs, autres experts, voisins. Plus il y en a, plus la mission est lourde.'],
  mesures: ['Quelles mesures sur place ?', ['Simples', 'Plusieurs', 'Poussées'],
    'Les relevés à faire : simples constats, plusieurs mesures (humidité, niveaux, fissures) ou investigations poussées avec un spécialiste.'],
  enjeu: ['Quel est l’enjeu pour le client ?', ['Information', 'Réclamation', 'Litige'],
    'Ce que le client fera du rapport : s’informer ou décider, réclamer auprès d’une entreprise, ou défendre sa position dans un litige ou une expertise contradictoire.'],
  livrable: ['Quel livrable attendu ?', ['Restitution', 'Rapport complet', 'Rapport renforcé'],
    'Ce qui est remis au client : une restitution courte, un rapport complet, ou un rapport renforcé avec annexes et réunions.'],
};
const NOM_NIVEAU_COURT = (n) => n.label.replace(/^Expertise\s+/i, '').replace(/^Assistance à /i, '').replace(/ de travaux$/i, '').replace(/ & malfaçons$/i, '').replace(/^./, c => c.toUpperCase());
const qualificationExpertise = (cotes) => {
  // Par CHARGE : la 1re réponse désigne le niveau le plus léger, la 3e le plus lourd.
  const niveaux = niveauxExpertiseParCharge();
  const grille = QUALIF_EXPERTISE_V6;
  const sug = niveauExpertise(cotes, grille);
  const faits = grille.filter(c => cotes[c.key] !== undefined).length;
  return `<div class="card btp-ref mx" style="${teinteMission('expertise')}">
    <div class="card-head"><h2>Qualifier le niveau d’expertise</h2>
      <span class="grow"></span>
      ${faits ? '<button type="button" class="btn ghost sm" id="qx-raz">Tout effacer</button>' : ''}
      <span class="muted small">Manuel V6 &middot; §4</span>
    </div>
    <p class="mx-intro">Répondez aux ${grille.length} questions : chaque réponse désigne un niveau, le plus souvent désigné est proposé.</p>
    <div class="mx-corps">
      <ol class="mx-questions">${grille.map((c, i) => {
        const q = QUESTIONS_EXPERTISE[c.key];
        const n = cotes[c.key];
        const fait = n !== undefined;
        return `<li class="mx-q${fait ? ' fait' : ''}">
          <div class="mx-q-tete"><span class="mx-num">${fait ? '✓' : i + 1}</span>
            <b>${esc(q ? q[0] : c.label)}</b>
            ${q ? `<span class="mx-aide bulle-aide" tabindex="0" role="button" aria-label="${esc(q[2])}" data-aide="${esc(q[2])}">?</span>` : ''}</div>
          <div class="mx-choix" role="radiogroup" aria-label="${esc(c.label)}">${c.valeurs.map((v, k) =>
            `<button type="button" class="${n === k ? 'on' : ''}" data-qx="${c.key}" data-score="${k}" role="radio" aria-checked="${n === k}" title="${esc(v)}">
              <span>${esc(q ? q[1][k] : v)}</span><i>${niveaux[k] ? esc(NOM_NIVEAU_COURT(niveaux[k])) : ''}</i></button>`).join('')}</div>
          ${fait && q && c.valeurs[n] !== q[1][n] ? `<p class="mx-detail">${esc(c.valeurs[n])}</p>` : ''}
        </li>`;
      }).join('')}</ol>
      <aside class="mx-res">
        <p class="mx-res-lbl">Niveau proposé</p>
        ${sug
          ? `<p class="mx-res-niv">${esc(sug.niveau.label)}</p>
             <p class="mx-res-taux"><b>${sug.niveau.points} pt${sug.niveau.points > 1 ? 's' : ''}</b> de charge<span>${esc(sug.niveau.tarif)}</span></p>`
          : '<p class="mx-res-taux vide">Répondez aux questions pour obtenir le niveau.</p>'}
        <div class="mx-votes">${niveaux.map((nv, k) => {
          const c = sug ? sug.comptes[k] : 0;
          return `<div class="${sug && sug.niveau === nv ? 'on' : ''}">
            <span>${esc(NOM_NIVEAU_COURT(nv))}</span>
            <i><em style="width:${Math.round(c / grille.length * 100)}%"></em></i><b>${c}</b></div>`;
        }).join('')}</div>
        ${faits < grille.length ? `<p class="mx-manque">${faits ? `Encore ${grille.length - faits} question${grille.length - faits > 1 ? 's' : ''} : niveau provisoire.` : `0 sur ${grille.length}`}</p>` : ''}
      </aside>
    </div>
    <p class="btp-ref-garde">${esc(QUALIF_EXPERTISE_REGLE)}</p>
  </div>`;
};

// 5. La gravité : elle commande l'urgence de la visite et le ton de l'alerte.
// 08/12 : le tableau devient une échelle G0 → G3 qui se remplit, puis quatre cartes
// qui montent l'une après l'autre ; G3 bat comme une alerte. Textes inchangés.
const graviteExpertise = () => {
  const n = GRAVITE_EXPERTISE.length;
  return `<div class="card btp-ref gv" style="${teinteMission('expertise')}">
  <div class="card-head"><h2>Gravité et urgence</h2>
    <span class="grow"></span>
    <span class="muted small">Manuel V6 &middot; §17</span>
  </div>
  <div class="gv-echelle" aria-hidden="true">
    <div class="gv-rail"><i></i></div>
    <div class="gv-crans">${GRAVITE_EXPERTISE.map((g, i) => `<span class="gv-${esc(g.ton)}" style="--i:${i}">${esc(g.code)}</span>`).join('')}</div>
    <div class="gv-bornes"><span>Mineur</span><span>Sécurité des personnes</span></div>
  </div>
  <div class="gv-cartes">${GRAVITE_EXPERTISE.map((g, i) => `<article class="gv-carte gv-${esc(g.ton)}" style="--i:${i}">
    <div class="gv-tete"><span class="gv-code">${esc(g.code)}</span>
      <span class="gv-jauge" aria-label="Gravité ${i + 1} sur ${n}">${GRAVITE_EXPERTISE.map((_, k) => `<i class="${k <= i ? 'on' : ''}" style="--k:${k}"></i>`).join('')}</span></div>
    <p class="gv-def">${esc(g.definition)}</p>
    <p class="gv-action"><span>Action</span>${esc(g.action)}</p>
  </article>`).join('')}</div>
  <p class="btp-ref-garde">${esc(GRAVITE_REGLE)}</p>
</div>`;
};

// 6. Où l'expertise s'arrête. Le pendant de la frontière AMO / maîtrise d'œuvre.
// 08/12 : une tuile par situation, la flèche file vers le spécialiste au survol.
const specialistesExpertise = () => `<div class="card btp-ref btp-garde pm" style="${teinteMission('expertise')}">
  <div class="card-head"><h2>Quand et à qui passer la main</h2>
    <span class="grow"></span>
    <span class="muted small">Manuel V6 &middot; §18</span>
  </div>
  <p class="mx-intro">Au-delà de ces situations, l'expertise s'arrête : on oriente le client vers le bon spécialiste.</p>
  <div class="pm-grille">${SPECIALISTES_EXPERTISE.map(([sit, o], i) => `<div class="pm-tuile" style="--i:${i}">
    <span class="pm-num">${String(i + 1).padStart(2, '0')}</span>
    <p class="pm-sit"><span class="pm-eti">Quand</span>${esc(sit)}</p>
    <span class="pm-eti pm-eti-qui">À qui</span>
    <div class="pm-vers"><span class="pm-fleche" aria-hidden="true"><i></i></span><b>${esc(o)}</b></div>
  </div>`).join('')}</div>
</div>`;

// ---------------------------------------------------------------- Missions, par métier
// Un écran par métier : la pipeline entière, et la liste de ce qui la remplit.
// ---------------------------------------------------------- objectifs
// Le bloc posé au-dessus des deux pipelines de missions : sur la période choisie,
// ce qui est visé, ce qui est fait, et où ça décroche.
//
// ⚠ L'OBJECTIF EST CELUI DU CABINET, pas du métier affiché. Un lead arrive avant
// qu'on sache s'il deviendra une expertise ou une AMO — les étapes `lead` et `rdv1`
// sont communes aux deux déroulés, et `missionDe()` répond « expertise » par défaut.
// Découper l'objectif par métier ferait donc apparaître presque tous les leads du
// côté expertise et presque aucun côté AMO. Le même bloc s'affiche des deux côtés,
// avec les mêmes chiffres : c'est le cabinet qu'on pilote.
const PERIODES_OBJECTIF = [...PERIODS.filter(([k]) => ['month', 'quarter', 'year'].includes(k)), ['dates', 'Dates']];
const pourcent = (v) => Math.round((v || 0) * 100);

// La période regardée : un des trois raccourcis, décalé de `decalage` crans vers le
// passé ou l'avenir, ou deux dates choisies à la main.
//
// ⚠ LA FIN EST EXCLUE, comme partout ailleurs (`inRange` teste `t < end`). Une
// saisie « du 1er au 30 septembre » doit donc se terminer au 1er octobre, sinon
// tout ce qui s'est passé le 30 disparaîtrait des chiffres sans que personne le voie.
const ISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function plageObjectifs(e) {
  if (e.periode === 'dates') {
    const a = e.debut ? new Date(e.debut + 'T00:00:00') : null;
    const b = e.fin ? new Date(e.fin + 'T00:00:00') : null;
    if (!a || !b || b < a) return null;            // saisie incomplète ou à l'envers : on le dit
    const end = new Date(b); end.setDate(end.getDate() + 1);
    return { start: a, end };
  }
  const n = Number(e.decalage) || 0, d = new Date();
  if (e.periode === 'quarter') {
    const s = new Date(d.getFullYear(), (Math.floor(d.getMonth() / 3) + n) * 3, 1);
    return { start: s, end: new Date(s.getFullYear(), s.getMonth() + 3, 1) };
  }
  if (e.periode === 'year') {
    const s = new Date(d.getFullYear() + n, 0, 1);
    return { start: s, end: new Date(s.getFullYear() + 1, 0, 1) };
  }
  const s = new Date(d.getFullYear(), d.getMonth() + n, 1);
  return { start: s, end: new Date(s.getFullYear(), s.getMonth() + 1, 1) };
}
// Ce qu'on lit au-dessus des chiffres, et dans la légende.
function libellePlage(e, r) {
  if (!r) return 'période incomplète';
  if (e.periode === 'dates') {
    const veille = new Date(r.end); veille.setDate(veille.getDate() - 1);
    return `du ${fmtDate(ISO(r.start))} au ${fmtDate(ISO(veille))}`;
  }
  if (e.periode === 'quarter') return `T${Math.floor(r.start.getMonth() / 3) + 1} ${r.start.getFullYear()}`;
  if (e.periode === 'year') return String(r.start.getFullYear());
  return r.start.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}

const valeurJalon = (j, v) => j.unite === 'euros' ? eur(v) : Math.round(v);

// La période regardée est une préférence d'écran, pas une donnée : localStorage
// suffit, et elle reste propre à ce navigateur. L'ancienne clé ne portait que la
// période — une valeur seule s'y relit encore, sans rien perdre.
const CLE_PERIODE = 'crm_btp_objectifs_periode';
function lireObjectifsPeriode() {
  const v = localStorage.getItem(CLE_PERIODE);
  const defaut = { periode: 'month', decalage: 0, debut: '', fin: '' };
  if (!v) return defaut;
  try { return { ...defaut, ...JSON.parse(v) }; } catch { return { ...defaut, periode: v }; }
}
const garderObjectifsPeriode = (e) => localStorage.setItem(CLE_PERIODE,
  JSON.stringify({ periode: e.periode, decalage: e.decalage, debut: e.debut, fin: e.fin }));

function carteObjectifs(e) {
  // Les objectifs du cabinet sont un chiffre de pilotage : ils ne s'affichent pas
  // pour un chargé d'affaires, qui travaille sur ses propres missions.
  if (!scope.canPilotage) return '';
  const r = plageObjectifs(e);
  const lignes = r ? (suiviObjectifs(KEY, r) || []) : [];
  const part = r ? ecoule(r) : 0;
  const regle = scope.isDirection;
  const rien = !r || lignes.every(l => !l.vise);
  const dates = e.periode === 'dates';

  return `<div class="card obj-card">
    <div class="card-head"><h2>Objectifs</h2>
      <div class="seg obj-periode">${PERIODES_OBJECTIF.map(([k, l]) =>
        `<button type="button" data-op="${k}" class="${e.periode === k ? 'active' : ''}">${esc(l)}</button>`).join('')}</div>
      ${dates
        ? `<span class="obj-dates">du <input type="date" id="obj-debut" value="${esc(e.debut || '')}" max="2100-12-31">
             au <input type="date" id="obj-fin" value="${esc(e.fin || '')}" max="2100-12-31"></span>`
        : `<span class="obj-nav">
             <button type="button" class="icon-btn" data-oq="-1" title="Période précédente" aria-label="Période précédente">‹</button>
             <b>${esc(libellePlage(e, r))}</b>
             <button type="button" class="icon-btn" data-oq="1" title="Période suivante" aria-label="Période suivante">›</button>
             ${e.decalage ? '<button type="button" class="lien" data-oq="0">aujourd\'hui</button>' : ''}
           </span>`}
      <span class="grow"></span>
      ${r ? `<span class="mi-obj-aide bulle-aide gauche" tabindex="0" role="button" data-aide="${esc(`Le repère de période est à ${pourcent(part)} % : un objectif au-dessus est en avance. Les leads, les qualifiés et les RDV suivent la même cohorte — les affaires arrivées ${libellePlage(e, r)} —, sans quoi les taux de passage ne voudraient rien dire. Le CA, lui, est celui signé sur la période, quelle que soit la date d'arrivée du dossier.${dates ? " Sur des dates choisies à la main, l'objectif est ramené au prorata de la durée." : ''}`)}">?</span>` : ''}
      ${regle ? '<button class="btn ghost sm" id="obj-regler">Régler</button>' : ''}
    </div>
    ${!r ? `<div class="empty">Choisissez une date de début et une date de fin${
        e.debut && e.fin ? ' — la fin ne peut pas précéder le début.' : '.'}</div>`
    : rien ? `<div class="empty">Aucun objectif n'est encore réglé pour BTP Expertise.${
        regle ? ' Le bouton « Régler » ci-dessus les saisit.' : ' La direction les saisit.'}</div>`
    /* ⚠ DES ANNEAUX, PLUS UN TABLEAU (08/12/2026, Élodie : écran Missions
          « dans l'esprit du tableau de bord », proposition D retenue). Chaque
          jalon garde ses chiffres — réalisé sur visé, part de l'objectif — et
          sa couleur d'avance ou de retard sur la période ; le taux de passage
          et son visé suivent dessous, comme dans l'ancienne colonne.
          ⚠ LA LÉGENDE PASSE DANS L'INFOBULLE du « ? » de l'en-tête : le texte
          n'a pas changé, il ne prend plus cinq lignes sous les anneaux. */
    : `<div class="mi-anneaux">${lignes.map(l => {
      const p = l.part;
      const atteint = p != null && p >= 1;
      const avance = p != null && p >= part;
      const C = 2 * Math.PI * 32;
      const ton = p == null ? 'vide' : atteint ? 'ok' : avance ? '' : 'retard';
      return `<div class="mi-anneau ${ton}" title="${p == null ? 'Aucun objectif' : pourcent(p) + ' % de l’objectif'} · ${pourcent(part)} % de la période écoulée">
        <svg viewBox="0 0 76 76" aria-hidden="true"><circle cx="38" cy="38" r="32"/><circle cx="38" cy="38" r="32"
          stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - Math.min(1, p || 0))).toFixed(1)}"/></svg>
        <div><b>${valeurJalon(l, l.realise)}</b><span>${esc(l.label)}${l.vise > 0 ? `<br>sur ${valeurJalon(l, l.vise)}` : '<br>sans objectif'}</span>
          ${l.taux ? tauxHtml(l.taux) : `<em class="obj-pct">${p == null ? '—' : pourcent(p) + ' %'}</em>`}</div>
      </div>`;
    }).join('')}</div>`}
  </div>`;
}

// Le taux de passage depuis le jalon précédent : le réel, et le visé à côté.
// Un taux réel au-dessus du visé n'est pas forcément une bonne nouvelle s'il porte
// sur trois dossiers — d'où le libellé qui nomme d'où l'on vient.
function tauxHtml(t) {
  if (t.reel == null && t.vise == null) return '';
  const ecart = t.reel != null && t.vise != null ? t.reel - t.vise : null;
  const ton = ecart == null ? '' : ecart >= -0.02 ? 'ok' : 'retard';
  // ⚠ `obj-pct` SUR LE CHIFFRE PRINCIPAL, ET SUR LUI SEUL. C'est lui qui doit
  // tomber dans la même colonne que les pourcentages des lignes sans taux ; le
  // « visé » est une précision, elle suit. Sans cette distinction la cellule
  // s'alignait en bloc et « 20 % » se retrouvait sous « visé 60 % ».
  return `<span class="obj-conv ${ton}" title="Taux de passage depuis « ${esc(t.depuis)} »">
    <span class="obj-pct">${t.reel == null ? '—' : pourcent(t.reel) + ' %'}</span>
    ${t.vise != null ? `<em>visé ${pourcent(t.vise)} %</em>` : ''}</span>`;
}

/**
 * Réglage des objectifs — direction seulement.
 *
 * ⚠ DEUX SAISIES POUR LA MÊME CHOSE, et c'est voulu : on entre un NOMBRE, ou le
 * TAUX de passage depuis la ligne du dessus, et l'autre se recalcule. C'est la même
 * grandeur vue de deux façons — « je veux 12 qualifiés » ou « je veux convertir
 * 60 % de mes leads » —, et selon le jour l'une ou l'autre est la plus naturelle.
 * Le nombre reste ce qui est ENREGISTRÉ : le taux n'est qu'une façon de l'écrire,
 * il n'est stocké nulle part, sinon deux vérités cohabiteraient.
 *
 * ⚠ LE CA N'EST PAS STOCKÉ ICI. Il vit dans l'objectif annuel de la structure,
 * partagé avec le tableau de bord du groupe : on affiche son douzième pour rester
 * dans une saisie mensuelle, et on réécrit l'annuel. Un chiffre, une source.
 */
function modaleObjectifs(apres) {
  const jalons = ACTIVITIES[KEY].objectifs;
  const volumes = objectifsVolume()[KEY] || {};
  const valeurs = Object.fromEntries(jalons.map(j => [j.cle, j.unite === 'euros'
    ? Math.round(objectifAnnuel(KEY) / 12)
    : Number(volumes[j.cle]) || 0]));

  const champ = (j, i) => {
    // ⚠ UN TAUX RELIE DEUX GRANDEURS DE MÊME NATURE. Il faut donc que la ligne du
    // dessus ET celle-ci soient des nombres : « 12 000 € rapportés à 10 RDV » n'est
    // pas un taux de passage mais un panier moyen, et il est dit ailleurs, en clair.
    // Sans cette condition la ligne du CA proposait « 120 000 % de RDV terrain ».
    const precedent = i > 0 && j.unite !== 'euros' && jalons[i - 1].unite !== 'euros' ? jalons[i - 1] : null;
    return `<tr>
      <th>${esc(j.label)}</th>
      <td><input type="number" min="0" step="${j.unite === 'euros' ? '100' : '1'}"
        data-obj="${j.cle}" value="${valeurs[j.cle] || ''}" inputmode="numeric">
        <span class="obj-unite">${j.unite === 'euros' ? '€ HT / mois' : '/ mois'}</span></td>
      <td>${precedent ? `<input type="number" min="0" max="100" step="1" data-taux="${j.cle}"
        data-depuis="${precedent.cle}" inputmode="numeric"><span class="obj-unite">% de « ${esc(precedent.label)} »</span>` : ''}</td>
    </tr>`;
  };

  const m = openModal('Objectifs mensuels — BTP Expertise', `
    <p class="muted small">Saisis par mois. Un trimestre en vaut trois, une année douze.
      Renseigne le <b>nombre</b> ou le <b>taux de passage</b> : l'autre se met à jour tout seul.</p>
    <table class="obj-reglage"><tbody>${jalons.map(champ).join('')}</tbody></table>
    <p class="muted small" id="obj-panier"></p>
    <div class="form-actions"><button class="btn ghost" data-close>Annuler</button>
      <button class="btn" id="obj-ok">Enregistrer</button></div>`);

  const nb = (cle) => m.querySelector(`[data-obj="${cle}"]`);
  const tx = (cle) => m.querySelector(`[data-taux="${cle}"]`);
  const lire = (el) => Number(el.value) || 0;

  // Redessine ce qui DÉCOULE de la saisie, jamais ce qu'on est en train de taper.
  const rafraichir = (saufCle = null) => {
    jalons.forEach((j, i) => {
      const t = tx(j.cle); if (!t) return;
      const base = lire(nb(jalons[i - 1].cle)), v = lire(nb(j.cle));
      if (j.cle !== saufCle) t.value = base > 0 ? Math.round((v / base) * 100) : '';
    });
    const rdv = lire(nb('rdv')), ca = lire(nb('ca'));
    const p = m.querySelector('#obj-panier');
    p.innerHTML = rdv > 0 && ca > 0
      ? `Soit <b>${esc(eur(Math.round(ca / rdv)))}</b> de CA signé par RDV terrain visé.`
      : '';
  };

  jalons.forEach((j, i) => {
    nb(j.cle).oninput = () => rafraichir();
    const t = tx(j.cle);
    if (t) t.oninput = () => {                       // le taux commande le nombre
      const base = lire(nb(jalons[i - 1].cle));
      nb(j.cle).value = Math.round((base * lire(t)) / 100);
      rafraichir(j.cle);
    };
  });
  rafraichir();

  m.querySelector('#obj-ok').onclick = async () => {
    const vols = Object.fromEntries(jalons.filter(j => j.unite !== 'euros').map(j => [j.cle, lire(nb(j.cle))]));
    await enregistrerObjectifsVolume(KEY, vols);
    // Le CA rejoint l'objectif ANNUEL de la structure, sans toucher aux autres.
    const mensuel = lire(nb('ca'));
    const base = { ...objectifsCa().base };
    delete base.periode; delete base.mois;
    await enregistrerObjectifs({ ...base, [KEY]: mensuel * 12 });
    closeModal();
    toast('Objectifs enregistrés');
    apres?.();
  };
}

// ⚠ UNE SEULE PAGE POUR LES DEUX MÉTIERS (07/12/2026). Elle était déjà
// fabriquée deux fois par la même fonction, le métier étant la seule
// différence : il passe donc de la fermeture à l'état, et `draw()` le relit à
// chaque dessin. Rien d'autre n'a bougé dans le corps de l'écran.
// ⚠ LES MISSIONS À RELANCER (15/12/2026, Élodie). Une proposition envoyée et
// pas signée : l'étape « Lettre de mission » en Expertise, « Rédaction mission
// AMO » en AMO — ses deux choix, pas une déduction. Elle apparaît après
// SEPT JOURS sans mouvement, comptés depuis le dernier changement d'étape ou
// la dernière relance notée (`fields.relance_le`). Ce n'est PAS une alerte
// (refusée le même jour) : une liste qu'on lit en ouvrant Missions.
//
// « Relancer » note la relance (date + compte, `fields.relances`), puis ouvre
// Mails & modèles sur LEUR modèle et LE dossier, destinataire rempli :
// « Relance devis J+3 » / « Relance proposition AMO J+3 » la première fois,
// « Dernière relance … J+7 » ensuite. La relance est notée dès le clic, même
// si le mail n'est finalement pas envoyé : la mission revient dans 7 jours.
const DELAI_RELANCE = 7;
const ETAPE_RELANCE = { expertise: 'proposition', amo: 'amo_cadrage' };
const MODELES_RELANCE = {
  expertise: ['Relance devis J+3', 'Dernière relance devis J+7'],
  amo: ['Relance proposition AMO J+3', 'Dernière relance AMO J+7'],
};
const joursDepuis = (iso) => {
  const t = Date.parse(iso || ''); if (!t) return null;
  return Math.floor((Date.now() - t) / 86400000);
};
const aRelancer = (mission) => deals()
  .filter(d => d.status === 'open' && d.stage === ETAPE_RELANCE[mission])
  .map(d => {
    const relance = champ(d, 'relance_le');
    const depuis = [d.stage_changed_at, relance].filter(Boolean).sort().pop() || d.created_at;
    return { d, jours: joursDepuis(depuis), relance, n: Number((d.fields || {}).relances) || 0 };
  })
  .filter(x => x.jours != null && x.jours >= DELAI_RELANCE)
  .sort((a, b) => b.jours - a.jours);
function blocARelancer(mission) {
  const l = aRelancer(mission);
  if (!l.length) return '';
  return `<section class="card mi-relances">
    <div class="card-head"><h2>À relancer <span class="mi-relances-n">${l.length}</span></h2>
      <span class="muted small">${esc(MISSIONS[mission].titre)} · proposition envoyée, sans réponse depuis ${DELAI_RELANCE} jours ou plus</span></div>
    <div class="mi-relances-l">${l.map(({ d, jours, relance, n }) => `
      <div class="mi-relance">
        <button type="button" class="mi-relance-nom" data-deal="${d.id}"><b>${esc(d.title)}</b>
          <span>${esc(dealParty(d) || '')}${d.amount ? ` · ${esc(eur(d.amount))} HT` : ''}</span></button>
        <span class="mi-relance-j"><b>${jours} j</b>${n ? `${n} relance${n > 1 ? 's' : ''} · dernière le ${esc(fmtDate(relance))}` : 'jamais relancée'}</span>
        <button type="button" class="btn sm" data-relancer="${d.id}" data-mission="${mission}">✉ Relancer</button>
      </div>`).join('')}</div>
  </section>`;
}
function lierRelances(root) {
  root.querySelectorAll('[data-relancer]').forEach(b => b.onclick = async () => {
    const d = db.byId('deals', b.dataset.relancer); if (!d) return;
    const n = Number((d.fields || {}).relances) || 0;
    const t = new Date(); const ajd = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    b.disabled = true;
    try {
      await db.update('deals', d.id, { fields: { ...(d.fields || {}), relance_le: ajd, relances: n + 1 } });
    } catch (err) { b.disabled = false; return toast(err.message, 'err'); }
    const titres = MODELES_RELANCE[b.dataset.mission] || [];
    const voulu = titres[Math.min(n, titres.length - 1)];
    const modele = db.t('mail_templates').find(m => m.activity === KEY && m.title === voulu);
    if (!modele) toast(`Relance notée. Modèle « ${voulu} » introuvable : choisissez-en un.`, 'warn');
    location.hash = `#/btp/mails?dossier=${encodeURIComponent(d.id)}${modele ? `&modele=${encodeURIComponent(modele.id)}` : ''}`;
  });
}

const pageMissions = () => ({
  title: () => `BTP Expertise — ${MISSIONS[metierDuHash() || lireMetier()].titre}`,
  render(root) {
    if (guard(root)) return {};
    const coquille = poser(root);
    // La cotation de la matrice de taux vit dans l'état de la page : elle survit aux
    // redessins, et rien n'est enregistré — c'est une aide au devis, pas une donnée.
    const state = { q: '', focus: null, scores: MATRICE_AMO.criteres.map(() => null), travaux: '', taux: null, cotesExp: {},
      // La période choisie survit au changement d'écran et au rechargement : on
      // ne veut pas repasser au mois chaque fois qu'on ouvre l'autre métier.
      // L'onglet : l'adresse d'abord, le dernier ouvert ensuite. Y arriver par
      // `#/btp/amo` pose donc AUSSI l'onglet pour la prochaine fois.
      metier: metierDuHash() || lireMetier(), ref: { expertise: 0, amo: 0 },
      ...lireObjectifsPeriode() };
    garderMetier(state.metier);
    // L'entrée animée ne joue qu'au premier dessin (même règle qu'au tableau de
    // bord) : `draw()` est rappelé à chaque frappe, chaque onglet, chaque dépôt.
    let premierDessin = true;

    const draw = () => {
      const mission = state.metier;
      const { siennes, colonnes, egarees } = pipelineDe(mission);
      const ts = terms(state.q);
      const liste = siennes.filter(d => hit([d.title, dealParty(d), d.notes], ts))
        .sort((x, y) => (y.amount || 0) - (x.amount || 0));

      /* ⚠ LE PIPELINE EST EN TÊTE, AVANT LES TUILES ET LES OBJECTIFS
         (05/10/2026, demandé par Élodie : « je voudrais que dans les écrans
         expertise et AMO, les pipelines soient tout en haut de la page pour
         avoir un visuel sur l'ensemble des affaires en cours »). Même arbitrage
         que la vue d'ensemble de RGD le 25/09 : on n'ouvre pas cet écran le
         matin pour lire un montant, mais pour voir où en sont les affaires —
         le CA potentiel ne bouge pas d'un jour à l'autre, le pipeline si.
         ⚠ LE BANDEAU DU MÉTIER RESTE AU-DESSUS : il tient sur une ligne et dit
         sur lequel des deux pipelines on se trouve, ce qu'un kanban nu ne dirait
         pas. ⚠ LES TUILES NE SONT PAS RETIRÉES : la consigne « pas de chiffres
         clés en tête » vaut pour l'espace RGD, pas pour BTP, et personne ne l'a
         demandé ici. */
      // ⚠ LE TITRE NE RÉPÈTE PAS LE MÉTIER (07/12/2026, Élodie : « enlève
      // missions - expertise alors »). Il disait « Missions — Expertise » au-dessus
      // d'un onglet « Expertise » actif, d'un bandeau « Expertise » et d'un
      // « Pipeline Expertise » : quatre fois le même mot sur une demi-hauteur
      // d'écran. L'onglet dit lequel est ouvert, le titre dit où l'on est.
      // ⚠ L'ONGLET DU NAVIGATEUR GARDE LE MÉTIER, lui : c'est tout ce qu'on y lit
      // quand plusieurs onglets sont ouverts (voir `title` plus haut).
      // ⚠ MÊME BANDEAU QUE LE TABLEAU DE BORD ET LES CHARGÉS D'AFFAIRES
      // (08/12/2026, Élodie : les propositions « doux et coloré » refusées,
      // « pas du tout dans le même style que les écrans tableau de bord et
      // chargés d'affaires »). Bandeau compact des chargés, les deux onglets de
      // métier posés DEDANS à la place des tuiles chiffrées, puis les cartes
      // blanches qui le chevauchent. Le contenu de la page ne change pas.
      const vueRegardee = (scope.vueBtp && scope.vueBtp !== 'direction')
        ? (db.byId('profiles', scope.vueBtp)?.full_name || 'ce membre de l’équipe') : '';
      root.innerHTML = cadre(HASH_MISSIONS, 'Missions', `${STYLE_ACCUEIL_BTP}${STYLE_CHARGES_BTP}${STYLE_MISSIONS_BTP}
        <div class="bd ca mi mi-${mission === 'amo' ? 'amo' : 'expertise'}${premierDessin ? ' bd-anim' : ''}" style="${teinteMission(mission)}">
        <section class="bd-bandeau">
          <i class="bd-halo bd-halo-1" aria-hidden="true"></i><i class="bd-halo bd-halo-2" aria-hidden="true"></i>
          <div class="bd-entete">
            <div>
              <p class="bd-sur">BTP Expertise</p>
              <h1>Missions</h1>
              ${vueRegardee ? `<p class="bd-vue-note">Vous regardez l’espace comme ${esc(vueRegardee)} : chiffres et missions sont les siens, vos droits ne changent pas.</p>` : ''}
            </div>
            <div class="bd-cmd">${selecteurVueBtp()}<span class="bd-date">${esc(new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</span></div>
          </div>
        ${/* ⚠ DEUX CARTES CHIFFRÉES, PAS UN SEGMENT (07/12/2026). Élodie a refusé
              le segment — « je n'aime pas comment tu présentes les onglets » — et
              choisi celle-ci devant quatre propositions dessinées et cliquables.
              Chaque métier porte SON compte de missions et SON CA potentiel : le
              métier qu'on ne regarde pas dit quand même ce qu'il devient, ce
              qu'aucun onglet ne faisait.
              ⚠ LE BANDEAU DU MÉTIER A DISPARU AVEC ELLES, et c'était dans la
              proposition : il ne portait qu'une description (« Constat, analyse et
              rapport ») et, pour l'AMO, un taux d'honoraires écrit DEUX FOIS plus
              bas dans la même page — cadre de référence AMO et calculateur
              d'honoraires. Rien ne s'est donc perdu.
              ⚠ `pipelineDe` EST APPELÉ POUR LES DEUX MÉTIERS, forcément : la carte
              de celui qui dort porte ses chiffres à lui. */ ''}
        <div class="btp-metiers mi-onglets">${Object.keys(MISSIONS).map(m => {
          const p = pipelineDe(m);
          const c = couleurMission(m);
          const ouvert = m === mission;
          return `<button type="button" class="btp-metier${ouvert ? ' on' : ''}" data-metier="${m}"
            aria-pressed="${ouvert}" style="--mc:${c.couleur};--mi:${c.encre}">
            <span class="btp-metier-nom"><i class="btp-metier-puce"></i>${esc(MISSIONS[m].titre)}</span>
            <span class="btp-metier-chif">${p.siennes.length} mission${p.siennes.length > 1 ? 's' : ''}
              · ${esc(eur(p.potentiel))} potentiels</span>
          </button>`;
        }).join('')}</div>
        </section>
        <div class="bd-corps btp-page-mission">
        ${/* ⚠ CHECK-LIST ET RAPPORT NE SONT PLUS ICI (08/12/2026). Ils ont tenu
              un jour dans cet en-tête, et le défaut est apparu à l'usage : d'ici
              ils ouvraient la LISTE de toutes les visites, où il fallait
              retrouver son client à la main. Ils sont partis dans l'en-tête de
              la fiche projet (`deal.js`), où ils portent l'affaire ouverte et
              mènent DIRECTEMENT à sa check-list et à son rapport.
              Élodie : « je voudrais retrouver ces boutons en haut entre fiche
              projet et le dossier ». Ne pas les remettre là : un bouton qui
              dépend d'un dossier n'a rien à faire au-dessus de tous. */ ''}
        ${blocARelancer(mission)}
        <div class="card">
          <div class="card-head"><h2>Pipeline ${esc(MISSIONS[mission].titre)}</h2>
            <span class="btp-tete-outils">
              ${/* ⚠ « + Projet », PAS « + Fiche découverte » (07/12/2026, Élodie).
                    Le bouton ouvre `btp-projet.js`, la fiche projet unique qui a
                    remplacé les deux fiches découverte le 25/09/2026 ; le libellé
                    était le dernier endroit à l'appeler encore autrement. Le métier
                    ne figure plus dedans : il se choisit dans le formulaire, à
                    l'étape « Mission ». */ ''}
              <button class="btn" id="m-new">+ Projet</button>
            </span>
          </div>
          ${kanbanHtml(colonnes)}
          ${egarees.length ? `<div class="btp-egarees">
            <p><b>${egarees.length} mission${egarees.length > 1 ? 's' : ''}</b> de ce métier ${egarees.length > 1 ? 'sont' : 'est'} à une étape de l'autre pipeline : ${egarees.length > 1 ? 'elles n\'apparaissent' : 'elle n\'apparaît'} donc dans aucune colonne ci-dessus.</p>
            <ul>${egarees.map(d => `<li><button type="button" class="lien" data-deal="${d.id}">${esc(d.title)}</button>
              <span class="muted">— étape « ${esc(stageOf(KEY, d.stage)?.label || d.stage)} »</span>
              <button type="button" class="btn ghost sm" data-replacer="${d.id}">Replacer dans ${esc(MISSIONS[mission].titre)}</button></li>`).join('')}</ul>
          </div>` : ''}
        </div>

        ${/* ⚠ PLUS AUCUNE TUILE EN HAUT DE CET ÉCRAN (07/12/2026). Les deux
              premières étaient parties le matin — elles répétaient les chiffres
              des cartes de métier à dix centimètres. La troisième, « Sans
              niveau », est partie l'après-midi : Élodie, capture à l'appui,
              « enlève le sans niveau stp ».
              ⚠ L'ALERTE NE DISPARAÎT PAS DU CRM, elle n'est plus résumée ICI :
              une mission sans niveau se reconnaît sur sa carte du pipeline, qui
              ne porte alors aucune ligne « AMO étendue · 5 pts » ; le compte se
              relit au tableau de bord du pôle et dans la colonne Points de la
              liste, plus bas sur cette page.
              ⚠ `btp-kpi-seule` reste dans app.css sans plus servir : cette
              feuille ne se modifie pas, elle s'allonge. */ ''}

        ${/* ⚠ OBJECTIFS ET MISSIONS CÔTE À CÔTE (08/12/2026, proposition D),
              comme « Charge des chargés » et « Répartition du CA » au tableau de
              bord. Un chargé d'affaires ne voit pas les objectifs : la liste
              prend alors toute la largeur (`.mi-duo.seul`). */ ''}
        ${(() => { const obj = carteObjectifs(state); return `<div class="mi-duo${obj ? '' : ' seul'}">${obj}`; })()}
        <div class="card mi-missions">
          <div class="card-head"><h2>Les missions</h2>
            ${searchInput('m-q', state, 'Rechercher une mission, un client…')}
            <span class="muted small">${liste.length} ligne${liste.length > 1 ? 's' : ''}</span>
            <!-- ⚠ LA CORBEILLE S'OUVRE D'OÙ LES AFFAIRES VIVENT. Les vues de
                 #/btp/base décrivent des CONTACTS : y glisser des affaires
                 jetées aurait donné un tableau dont la moitié des colonnes
                 n'ont pas de sens. ⚠ ET LE BOUTON NE S'AFFICHE QUE S'IL Y A
                 QUELQUE CHOSE DEDANS : une corbeille vide proposée en
                 permanence invite à chercher ce qu'on n'a pas perdu. -->
            ${corbeilleBtpEnAttente().length
              ? `<button type="button" class="btn ghost sm" id="m-corbeille" title="Les affaires jetées : rien n'est détruit, elles se reprennent d'ici">🗑 Corbeille <span class="cnt">${corbeilleBtpEnAttente().length}</span></button>`
              : ''}
          </div>
          ${/* ⚠ UNE LISTE À PASTILLES, PLUS UN TABLEAU (08/12/2026, proposition D
                retenue par Élodie) : même lecture que « Charge des chargés » au
                tableau de bord. Rien n'a disparu des huit colonnes — mission,
                client et chargé sur la ligne de gauche, l'étape en étiquette, le
                montant en gros avec le niveau et les points dessous (« niveau à
                renseigner » en orange quand il manque), la fiche imprimable au bout. */ ''}
          <div class="mi-liste">${liste.map(d => {
            const n = niveauDe(d);
            const resp = d.owner_id && db.byId('profiles', d.owner_id);
            const ini = resp ? (resp.full_name || '?').split(/\s+/).map(x => x[0] || '').join('').slice(0, 2).toUpperCase() : '!';
            return `<div class="mi-ligne click" role="button" tabindex="0" data-deal="${d.id}">
              <span class="mi-av${resp ? '' : ' libre'}" title="${resp ? esc(resp.full_name) : 'À attribuer'}">${esc(ini)}</span>
              <span class="mi-ligne-txt"><b>${esc(d.title)}</b><small>${esc(dealParty(d))} · ${marqueResponsable(d.owner_id)}</small></span>
              <span class="mi-etape">${esc(act().stages.find(s => s.key === d.stage)?.label || d.stage)}</span>
              <span class="mi-mt">${d.amount ? eur(d.amount) : '—'}${n
                ? `<small>${esc(n.label)} · ${n.points} pts</small>`
                : '<small class="manque">niveau à renseigner</small>'}</span>
              ${d.fields?.decouverte
                ? `<button type="button" class="btn ghost sm" data-fiche="${d.id}" title="Imprimer la fiche de mission">Fiche</button>`
                : '<span></span>'}
            </div>`;
          }).join('') || `<div class="empty">Aucune mission ${esc(MISSIONS[mission].titre)} en cours.</div>`}</div>
        </div>

        </div>

        ${/* ⚠ LE RÉFÉRENTIEL EN SOMMAIRE (08/12/2026, Élodie : « je n'aime pas
              comment tu présentes les référentiels du métier », puis « le
              sommaire » devant tuiles et onglets). Une carte : la liste des fiches
              à gauche, UNE fiche à droite — la première par défaut, la dernière
              ouverte ensuite (`state.ref`, par métier). Les cinq ou six fiches
              empilées faisaient les trois quarts de la hauteur de la page.
              ⚠ SEULE LA FICHE OUVERTE EST DESSINÉE : les liaisons plus bas
              (cotation, calculateur d'honoraires) sont toutes conditionnelles,
              elles ne trouvent rien quand leur fiche est fermée. */ ''}
        ${(() => {
          const fiches = mission === 'amo' ? [
            ['Catalogue AMO', () => catalogueAmo()],
            ['Phases d’accompagnement', () => phasesAmo()],
            // ⚠ MATRICE ET SCORE RESTENT ENSEMBLE, en un seul outil depuis le
            // 08/12 (`outilComplexiteAmo`) : on répond à gauche, le taux et les
            // honoraires se lisent à droite. Séparés, on cocherait sans voir le résultat.
            ['Complexité et honoraires', () => outilComplexiteAmo(state.scores, state.travaux, state.taux)],
            ['Frontière AMO / maîtrise d’œuvre', () => frontiereAmo()],
          ] : [
            ['Positionnement du pôle Expertise', () => positionnementExpertise()],
            ['Offre commerciale', () => offreExpertise()],
            ['Typologie des missions', () => typologieExpertise()],
            ['Qualification du niveau', () => qualificationExpertise(state.cotesExp)],
            ['Gravité et urgence', () => graviteExpertise()],
            ['Quand et à qui passer la main', () => specialistesExpertise()],
          ];
          const k = Math.min(fiches.length - 1, Math.max(0, Number(state.ref[mission]) || 0));
          // ⚠ LE RÉFÉRENTIEL EST REPLIÉ PAR DÉFAUT (15/12/2026, Élodie, sur la
          // piste « alléger les écrans métier ») : ouvert, il prenait 710 px sur
          // 2 330, près d'un tiers de la page, pour une doctrine qu'on relit
          // rarement. Replié, il tient en une ligne ; l'état ouvert/fermé est
          // retenu sur l'appareil, pour les deux métiers ensemble.
          const ouvert = refOuvert();
          const tete = `<button type="button" class="mi-ref-h" data-ref-basculer aria-expanded="${ouvert}">
              <h2>Référentiel ${esc(MISSIONS[mission].titre)}</h2><span>${fiches.length} fiches</span>
              <b class="mi-ref-bascule">${ouvert ? 'Replier' : 'Ouvrir'}<i aria-hidden="true">${ouvert ? '▴' : '▾'}</i></b></button>`;
          if (!ouvert) return `<section class="mi-ref replie">${tete}</section>`;
          return `<section class="mi-ref">
            ${tete}
            <nav class="mi-ref-nav" aria-label="Fiches du référentiel">${fiches.map(([t], i) =>
              `<button type="button" data-ref="${i}" class="${i === k ? 'on' : ''}" aria-pressed="${i === k}"><em>${String(i + 1).padStart(2, '0')}</em><span>${esc(t)}</span></button>`).join('')}</nav>
            <div class="mi-ref-zone">${fiches[k][1]()}</div>
          </section>`;
        })()}
        </div></div>`);
      premierDessin = false;

      // ⚠ CHANGER D'ONGLET CHANGE AUSSI L'ADRESSE quand on vient d'une ancienne
      // (`#/btp/expertise`) : sans ça, l'URL dirait Expertise devant un écran
      // AMO. Sur `#/btp/missions` il n'y a rien à changer, on redessine.
      root.querySelectorAll('[data-metier]').forEach(b => b.onclick = () => {
        const m = b.dataset.metier;
        if (m === state.metier) return;
        state.metier = m;
        garderMetier(m);
        if (location.hash === HASH_MISSIONS) draw();
        else location.hash = HASH_MISSIONS;
      });

      bindSearch(root, 'm-q', state, draw); restoreFocus(root, state);
      root.querySelector('#m-corbeille')?.addEventListener('click', () => ouvrirCorbeilleBtp(draw));
      lierAffaires(root, draw);
      lierRelances(root);
      lierGlisser(root, draw);
      root.querySelectorAll('.mi-ligne[data-deal]').forEach(el => el.onkeydown = (e) => {
        if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); el.click(); }
      });
      root.querySelector('[data-ref-basculer]')?.addEventListener('click', () => {
        garderRefOuvert(!refOuvert());
        draw();
      });
      root.querySelectorAll('[data-ref]').forEach(b => b.onclick = () => {
        state.ref[state.metier] = Number(b.dataset.ref);
        draw();
      });
      root.querySelectorAll('[data-op]').forEach(b => b.onclick = () => {
        state.periode = b.dataset.op;
        state.decalage = 0;                       // changer d'échelle remet sur la période courante
        // Passer sur « Dates » sans bornes ouvrirait un écran vide : on part du
        // mois en cours, que la personne élargit ou resserre ensuite.
        if (state.periode === 'dates' && !(state.debut && state.fin)) {
          const d = new Date(), fin = new Date(d.getFullYear(), d.getMonth() + 1, 0);
          state.debut = ISO(new Date(d.getFullYear(), d.getMonth(), 1));
          state.fin = ISO(fin);
        }
        garderObjectifsPeriode(state); draw();
      });
      root.querySelectorAll('[data-oq]').forEach(b => b.onclick = () => {
        const n = Number(b.dataset.oq);
        state.decalage = n === 0 ? 0 : (Number(state.decalage) || 0) + n;
        garderObjectifsPeriode(state); draw();
      });
      // Une borne se modifie sans redessiner tant que l'autre n'est pas cohérente :
      // `change` ne part qu'une fois la date complète, contrairement à `input`.
      ['debut', 'fin'].forEach(quoi => {
        const el = root.querySelector('#obj-' + quoi);
        if (el) el.onchange = () => { state[quoi] = el.value; garderObjectifsPeriode(state); draw(); };
      });
      root.querySelector('#obj-regler')?.addEventListener('click', () => modaleObjectifs(draw));
      // Replacer une égarée : même rang dans le déroulé de ce métier, et une trace.
      root.querySelectorAll('[data-replacer]').forEach(b => b.onclick = async () => {
        const d = db.byId('deals', b.dataset.replacer);
        const vers = etapeEquivalente(KEY, d.stage, mission);
        if (!vers) return toast('Aucune étape équivalente dans ce pipeline', 'warn');
        await moveStage(d, vers);
        draw();
      });
      root.querySelectorAll('[data-fiche]').forEach(b => b.onclick = (e) => {
        e.stopPropagation();
        const d = db.byId('deals', b.dataset.fiche);
        // Même règle qu'à la fiche : la feuille imprimée reprend les valeurs
        // COURANTES, pas la copie figée du jour de la découverte.
        if (d?.fields?.decouverte) imprimerFicheDeal(ficheAJour(d));
      });
      // Une mission saisie ici naît dans son métier : la fiche projet ouvre avec le
      // type déjà choisi, et se change à l'étape « Mission » si l'on s'est trompé.
      root.querySelector('#m-new').onclick = () =>
        dealForm(KEY, null, { fields: { type_mission: mission } }, draw);

      // Une case cliquée cote son critère ; la recliquer l'annule, pour repartir d'un
      // devis sans avoir à tout effacer.
      const coter = (td) => {
        const i = Number(td.dataset.crit);
        const n = Number(td.dataset.score);
        state.scores[i] = state.scores[i] === n ? null : n;
        state.taux = null;        // on repasse au taux que la cotation suggère
        draw();
      };
      root.querySelectorAll('[data-crit]').forEach(td => {
        td.onclick = () => coter(td);
        td.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); coter(td); } };
      });
      root.querySelector('#mx-raz')?.addEventListener('click', () => {
        state.scores = MATRICE_AMO.criteres.map(() => null);
        state.taux = null;
        draw();
      });

      // La grille du V6 ne s'additionne pas : recliquer une case l'annule, et le
      // niveau proposé suit le compte des critères.
      root.querySelectorAll('[data-qx]').forEach(td => {
        const coter = () => {
          const cle = td.dataset.qx;
          const n = Number(td.dataset.score);
          if (state.cotesExp[cle] === n) delete state.cotesExp[cle]; else state.cotesExp[cle] = n;
          draw();
        };
        td.onclick = coter;
        td.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); coter(); } };
      });
      root.querySelector('#qx-raz')?.addEventListener('click', () => { state.cotesExp = {}; draw(); });

      // Seuls les résultats se redessinent à la frappe : les deux champs gardent leur
      // curseur. Le raccourci vers le taux suggéré est recréé à chaque mise à jour.
      const champTravaux = root.querySelector('#hono-travaux');
      const champTaux = root.querySelector('#hono-taux');
      const majHonoraires = () => {
        const res = root.querySelector('#hono-res');
        if (!res) return;
        res.innerHTML = resultatHonoraires(state.scores, state.travaux, state.taux);
        res.querySelectorAll('[data-taux]').forEach(b => b.onclick = () => {
          state.taux = Number(b.dataset.taux);
          if (champTaux) champTaux.value = state.taux;
          majHonoraires();
        });
      };
      majHonoraires();
      if (champTravaux) champTravaux.oninput = () => { state.travaux = champTravaux.value; majHonoraires(); };
      if (champTaux) champTaux.oninput = () => {
        state.taux = champTaux.value === '' ? null : Number(champTaux.value);
        majHonoraires();
      };
    };

    draw();
    return { refresh: draw, destroy: coquille.retirer };
  },
});

// ⚠ TROIS CLÉS, UNE SEULE PAGE : `btp_missions`, et les deux anciennes, que le
// routeur lit toujours. Chacune construit la page ; c'est `metierDuHash()` qui
// dit l'onglet à ouvrir.
export const btpMissionsPage = pageMissions();
export const btpExpertisePage = btpMissionsPage;
export const btpAmoPage = btpMissionsPage;

// ---------------------------------------------------------------- Chargés d'affaires
// Le réseau se déclare à la main : une fiche peut exister avant que la personne ait un
// compte CRM. `profile_id` fait le lien quand elle en a un — et c'est ce lien qui
// permet de calculer sa charge, puisque les missions portent un owner_id.
const TABLE_CHARGES = 'btp_charges_affaires';
const fichesReseau = () => db.t(TABLE_CHARGES).slice()
  .sort((a, b) => (b.actif !== false) - (a.actif !== false) || String(a.nom).localeCompare(String(b.nom), 'fr'));

// La fiche d'un chargé d'affaires, sur le même principe que le formulaire de mission :
// qui est la personne, puis ce qu'elle peut porter. Les deux écrans se redessinent
// depuis un seul état, donc rien ne se perd en passant de l'un à l'autre.
//
// ⚠ `existante` peut arriver SANS id : c'est le cas quand on crée la fiche d'un
// utilisateur du CRM déjà connu, avec ses coordonnées pré-remplies. Seule la présence
// d'un id distingue une modification d'une création — s'en remettre à la seule
// existence de l'objet ferait passer une création pour une mise à jour.
// ⚠ DEUX STATUTS SEULEMENT (08/12/2026, Élodie : « enlève salarié, en cours de
// recrutement mais garde autre au cas où »). Une fiche ancienne qui porterait un
// autre statut le garde et le montre : le retirer de la liste ne doit pas
// l'effacer en silence à la prochaine modification.
const STATUTS_CHARGE = ['Indépendant', 'Autre'];

// Les jours qui restent avant l'échéance de l'assurance (négatif : expirée).
const joursAvant = (date) => {
  if (!date) return null;
  const j = new Date(`${String(date).slice(0, 10)}T00:00:00`);
  const auj = new Date(); auj.setHours(0, 0, 0, 0);
  return Math.round((j - auj) / 86400000);
};
const ALERTE_ASSURANCE = 30;
function etatAssurance(date) {
  const n = joursAvant(date);
  if (n == null) return { cls: 'muet', txt: "Sans date d'échéance, aucune alerte ne pourra prévenir de son expiration." };
  if (n < 0) return { cls: 'rouge', txt: `Assurance expirée depuis ${-n} jour${-n > 1 ? 's' : ''} : à renouveler avant de lui confier une mission.`, court: 'Assurance expirée' };
  if (n <= ALERTE_ASSURANCE) return { cls: 'att', txt: `Assurance à renouveler : elle expire dans ${n} jour${n > 1 ? 's' : ''}.`, court: `Assurance : expire dans ${n} j` };
  return { cls: 'ok', txt: `Assurance valide encore ${n} jours. Une alerte apparaîtra ${ALERTE_ASSURANCE} jours avant l'échéance.` };
}

// La fiche d'un chargé d'affaires (08/12/2026, proposition A choisie sur le
// canevas : « profil vivant »). À gauche, une carte d'identité qui se remplit
// pendant la saisie ; à droite, le formulaire d'un seul tenant en cinq sections.
//
// ⚠ L'EXPERTISE N'A PAS DE PLAFOND À ELLE : elle se compte DANS les points,
// alors que l'AMO a les points ET un plafond d'affaires actives. L'ancien écran
// ne montrait que le plafond AMO, et Élodie a cru l'expertise oubliée (« on ne
// retrouve que l'AMO »). La section Capacité le dit maintenant en deux cartes.
//
// ⚠ `existante` peut arriver SANS id : c'est le cas quand on crée la fiche d'un
// utilisateur du CRM déjà connu, avec ses coordonnées pré-remplies. Seule la
// présence d'un id distingue une modification d'une création.
function ficheCharge(existante, apres) {
  const edition = !!existante?.id;
  const users = scope.users();
  const v = {
    nom: existante?.nom || '',
    statut: existante?.statut || STATUTS_CHARGE[0],
    email: existante?.email || '',
    telephone: existante?.telephone || '',
    adresse: existante?.adresse || '',
    code_postal: existante?.code_postal || '',
    ville: existante?.ville || '',
    secteur: Array.isArray(existante?.secteur) ? existante.secteur.slice() : [],
    siret: existante?.siret || '',
    assurance: existante?.assurance || '',
    assurance_echeance: existante?.assurance_echeance ? String(existante.assurance_echeance).slice(0, 10) : '',
    profile_id: existante?.profile_id || '',
    points_max: existante?.points_max ?? CAPACITE_BTP.points,
    amo_max: existante?.amo_max ?? CAPACITE_BTP.amoActives,
    actif: existante?.actif !== false,
    notes: existante?.notes || '',
  };
  // Le secteur : la liste structurée si la fiche en a une, sinon ce que l'ancien
  // champ texte permet d'en déduire (un numéro de département). Le reste de
  // l'ancienne saisie est gardé tel quel et réécrit à l'enregistrement.
  const aDesZones = Array.isArray(existante?.zones) && existante.zones.length > 0;
  const ancien = zonesDepuisSecteur(aDesZones ? [] : v.secteur);
  v.zones = aDesZones ? JSON.parse(JSON.stringify(existante.zones)) : ancien.zones;
  const secteurLibre = ancien.libres;
  const statuts = STATUTS_CHARGE.includes(v.statut) ? STATUTS_CHARGE : [...STATUTS_CHARGE, v.statut];
  const cExp = couleurMission('expertise'), cAmo = couleurMission('amo');
  const expertises = NIVEAUX_BTP.filter(n => n.mission === 'expertise').sort((a, b) => a.points - b.points);

  const m = openModal(edition ? existante.nom : "Nouveau chargé d'affaires", `${STYLE_FICHE_CA}
    <div class="cf-grille">
      <aside class="cf-apercu">
        <i class="cf-halo cf-halo-1" aria-hidden="true"></i><i class="cf-halo cf-halo-2" aria-hidden="true"></i>
        <div class="cf-apercu-corps" id="cf-apercu"></div>
      </aside>
      <div class="cf-form">
        <div class="cf-tete"><h2>${edition ? 'Fiche chargé d’affaires' : 'Nouveau chargé d’affaires'}</h2>
          <button type="button" class="cf-fermer" data-close aria-label="Fermer">✕</button></div>

        <h3 class="cf-sec"><b>1</b>Identité</h3>
        <div class="cf-ligne">
          <div><span class="cf-lbl">Statut</span>
            <div class="cf-seg">${statuts.map(st => `<button type="button" class="${st === v.statut ? 'on' : ''}" data-statut="${esc(st)}">${esc(st)}</button>`).join('')}</div></div>
          <label class="cf-champ cf-large"><span class="cf-lbl">Nom et prénom *</span>
            <input id="c-nom" data-v="nom" value="${esc(v.nom)}" placeholder="Camille Ferrand" autocomplete="off"></label>
        </div>
        <div class="cf-g2">
          <label class="cf-champ"><span class="cf-lbl">E-mail</span><input data-v="email" type="email" value="${esc(v.email)}" placeholder="camille@exemple.fr"></label>
          <label class="cf-champ"><span class="cf-lbl">Téléphone</span><input data-v="telephone" type="tel" value="${esc(v.telephone)}" placeholder="06 12 34 56 78"></label>
        </div>

        <h3 class="cf-sec"><b>2</b>Adresse et secteur</h3>
        <div class="cf-g3">
          <label class="cf-champ"><span class="cf-lbl">Adresse</span><input data-v="adresse" value="${esc(v.adresse)}" placeholder="14 avenue de Grasse"></label>
          <label class="cf-champ"><span class="cf-lbl">Code postal</span><input data-v="code_postal" value="${esc(v.code_postal)}" inputmode="numeric" placeholder="06600"></label>
          <label class="cf-champ"><span class="cf-lbl">Ville</span><input data-v="ville" value="${esc(v.ville)}" placeholder="Antibes"></label>
        </div>
        <div class="cf-champ" style="margin-top:12px"><span class="cf-lbl">Secteur d'intervention</span>
          <div class="cf-zones" id="cf-zones"></div>
          ${secteurLibre.length ? `<span class="cf-aide">Ancienne saisie conservée : ${esc(secteurLibre.join(', '))}</span>` : ''}</div>

        <h3 class="cf-sec"><b>3</b>Indépendant</h3>
        <div class="cf-g3 cf-g3-ind">
          <label class="cf-champ"><span class="cf-lbl">SIRET</span><input data-v="siret" value="${esc(v.siret)}" inputmode="numeric" placeholder="812 345 678 00021"></label>
          <label class="cf-champ"><span class="cf-lbl">Assurance RC pro / décennale</span><input data-v="assurance" value="${esc(v.assurance)}" placeholder="Assureur, n° de contrat"></label>
          <label class="cf-champ"><span class="cf-lbl">Échéance</span><input data-v="assurance_echeance" type="date" value="${esc(v.assurance_echeance)}"></label>
        </div>
        <p class="cf-alerte" id="cf-assurance"></p>

        <h3 class="cf-sec"><b>4</b>Capacité et objectif</h3>
        <p class="cf-chap">Ce qu’il peut porter en même temps, et ce que cela donne sur une année.</p>
        <div class="cf-capa-boite"><div class="cf-capa">
          <div class="cf-points">
            <div class="cf-points-tete"><span class="cf-lbl">Capacité en même temps</span>
              <span class="cf-points-v"><input type="number" id="c-points" min="1" max="60" step="1" value="${esc(v.points_max)}" aria-label="Capacité en points"> pts</span></div>
            <div class="cf-plateau" id="cf-plateau"></div>
            <div class="cf-echelle"><span>1</span><span id="cf-echelle-max"></span></div>
            <p class="cf-alerte att" id="cf-plateau-trop" hidden></p>
            <div class="cf-boite">
              <div><span class="cf-lbl" style="color:${cAmo.encre}">AMO menées en parallèle</span><span class="cf-note" id="cf-amo-note"></span></div>
              <div class="cf-pas"><button type="button" data-amo="-1" aria-label="Une AMO de moins">−</button><b id="cf-amo-v"></b><button type="button" data-amo="1" aria-label="Une AMO de plus">+</button></div>
            </div>
            <div class="cf-boite cf-boite-exp">
              <span class="cf-lbl" style="color:${cExp.encre}">Il reste pour les expertises</span>
              <span class="cf-reste" style="color:${cExp.encre}" id="cf-reste"></span> <span class="cf-note" id="cf-eq-exp"></span>
            </div>
          </div>
          <div class="cf-an">
            <span class="cf-lbl">Ce que ça donne sur un an</span>
            <div class="cf-tuiles">
              <div class="cf-tuile" style="--m:${cAmo.couleur};--m-clair:${cAmo.clair};--m-encre:${cAmo.encre}"><b id="cf-an-amo"></b><span id="cf-ca-amo"></span></div>
              <div class="cf-tuile" style="--m:${cExp.couleur};--m-clair:${cExp.clair};--m-encre:${cExp.encre}"><b id="cf-an-exp"></b><span id="cf-ca-exp"></span></div>
            </div>
            <div class="cf-annuel">
              <div><span>Capacité annuelle (plein)</span><b id="cf-plein"></b></div>
              <div class="cf-conseil"><span id="cf-conseil-lbl"></span><b id="cf-conseil"></b></div>
            </div>
            <span class="cf-lbl" style="margin-top:16px">Ce qui revient au cabinet</span>
            <div class="cf-part"><b id="cf-part"></b><span id="cf-part-sous"></span></div>
            <p class="cf-note" id="cf-part-note" style="margin:8px 0 0"></p>
          </div>
        </div></div>
        <div class="cf-hyp" id="cf-hyp"></div>
        <p class="cf-note" style="margin:8px 0 0">Hypothèses du cabinet, réglées une fois pour tous les chargés. Les durées sont à remplacer par les délais réels dès les premiers dossiers clôturés (le manuel V5 le prévoit).</p>

        <h3 class="cf-sec"><b>5</b>Compte CRM</h3>
        <div class="cf-g2 cf-g2-bas">
          <label class="cf-champ"><span class="cf-lbl">Utilisateur relié</span>
            <select id="c-profil">
              <option value="">— aucun pour l'instant —</option>
              ${users.map(u => `<option value="${u.id}" ${u.id === v.profile_id ? 'selected' : ''}>${esc(u.full_name)}</option>`).join('')}
            </select></label>
          <p class="cf-alerte" id="cf-compte"></p>
        </div>
        <label class="cf-champ" style="margin-top:12px"><span class="cf-lbl">Notes</span>
          <textarea data-v="notes" rows="2" placeholder="Spécialités, points d'attention…">${esc(v.notes)}</textarea></label>

        <div class="cf-pied">
          ${edition ? '<button type="button" class="btn ghost" id="ca-del">Supprimer</button>' : ''}
          <div class="cf-seg cf-seg-petit">
            <button type="button" class="${v.actif ? 'on' : ''}" data-actif="1">Active</button>
            <button type="button" class="${v.actif ? '' : 'on'}" data-actif="0">En sommeil</button>
          </div>
          <span class="cf-espace"></span>
          <button type="button" class="btn ghost" data-close>Annuler</button>
          <button type="button" class="btn cf-ok" id="c-ok">${edition ? 'Enregistrer la fiche' : 'Créer la fiche'}</button>
        </div>
      </div>
    </div>`, { wide: true });
  m.classList.add('cf');

  const $ = (sel) => m.querySelector(sel);
  // La charge réelle, quand la fiche est reliée à un compte : c'est elle que
  // l'aperçu montre, à côté de la capacité saisie.
  const charge = () => (v.profile_id ? chargeDe(v.profile_id) : null);

  const initiales = () => String(v.nom || '').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase() || '?';
  const apercu = () => {
    const c = charge();
    const max = Number(v.points_max) || 0;
    const amoMax = Number(v.amo_max) || 0;
    const ass = etatAssurance(v.assurance_echeance);
    const etat = !v.actif ? ['sommeil', 'En sommeil']
      : c && (c.points >= max || c.amo.length >= amoMax) ? ['sature', 'Saturé'] : ['dispo', 'Disponible'];
    const pct = (x) => (max ? Math.min(100, (x / max) * 100) : 0);
    const sous = [v.statut, v.ville].filter(Boolean).join(' · ');
    $('#cf-apercu').innerHTML = `
      <p class="cf-sur">Aperçu en direct</p>
      <div class="cf-av">${esc(initiales())}</div>
      <h2>${esc(v.nom || 'Nom à saisir')}</h2>
      <p class="cf-sous">${esc(sous)}</p>
      <span class="cf-etat ${etat[0]}"><i></i>${etat[1]}</span>
      <ul class="cf-coord">
        ${v.email ? `<li><span>✉</span>${esc(v.email)}</li>` : ''}
        ${v.telephone ? `<li><span>☎</span>${esc(v.telephone)}</li>` : ''}
        ${secteurDepuisZones(v.zones).concat(secteurLibre).length ? `<li><span>⌖</span>${esc(secteurDepuisZones(v.zones).concat(secteurLibre).join(' · '))}</li>` : ''}
        ${v.assurance_echeance ? `<li class="${ass.cls}"><span>🛡</span>${ass.court ? esc(ass.court) : `Assurée jusqu’au ${esc(fmtDate(v.assurance_echeance))}`}</li>` : ''}
      </ul>
      <div class="cf-jauge">
        <span class="cf-jauge-lbl">Capacité</span>
        ${c ? `<b>${c.points} / ${max} pts</b>
          <div class="cf-barre"><i style="width:${pct(c.ptsExpertise)}%;background:#7FE0FF"></i><i style="width:${pct(c.ptsAmo)}%;background:${cAmo.couleur}"></i></div>
          <span>expertise ${c.ptsExpertise} · AMO ${c.ptsAmo} · ${c.amo.length} AMO / ${amoMax}</span>`
        : `<b>${max} pts</b><span>${v.profile_id ? '' : 'Charge calculée dès qu’un compte CRM est relié.'}</span>`}
      </div>`;
  };

  // La partie 4 : le plateau de points tel qu'il se remplit (les AMO d'abord,
  // puis des expertises dans ce qui reste), et ce que cela donne sur un an
  // avec les hypothèses du cabinet (grille des tarifs). 08/12/2026, maquette A.
  const COURTS = { exp_reception: ['réception', 'réceptions'], exp_preachat: ['pré-achat', 'pré-achats'], exp_desordres: ['désordres', 'désordres'] };
  const euros = (x) => `${Math.round(x).toLocaleString('fr-FR').replace(/\s/g, '\u00a0')}\u00a0€`;
  // ⚠ LE TAUX N'EST PLUS ÉCRIT ICI. Il valait 30 en dur pendant que le modèle
  // de rémunération portait 45 et 35 : deux écrans, deux réponses. Il vient
  // maintenant de REMUNERATION_BTP, qui est la règle du cabinet (manuel V5
  // §13). Si ses deux clés redivergent, on ne peut plus donner un nombre
  // unique : on affiche la fourchette plutôt que d'en choisir un.
  const pluriel = (k, un, plus) => `${k} ${k > 1 ? plus : un}`;
  const capacite = () => {
    const pr = projectionCapacite(Number(v.points_max) || 0, Number(v.amo_max) || 0);
    const h = pr.h, P = Math.max(0, Math.min(60, pr.pts));
    const blocs = [];
    let reste = P, k = 0;
    for (let a = 0; a < pr.nAmo && reste > 0; a++) {
      const n = Math.min(h.amo_points, reste);
      blocs.push(`<i class="amo" style="grid-column:span ${n};animation-delay:${(0.08 + k++ * 0.1).toFixed(2)}s" title="Une AMO : ${h.amo_points} pts"><span class="l">${n === h.amo_points ? `AMO · ${n} pts` : `AMO · ${n}/${h.amo_points}`}</span><span class="c">AMO</span></i>`);
      reste -= n;
    }
    while (reste >= h.exp_points && h.exp_points > 0) {
      blocs.push(`<i class="exp" style="grid-column:span ${h.exp_points};animation-delay:${(0.08 + k++ * 0.1).toFixed(2)}s" title="Une expertise : ${h.exp_points} pts"><span class="l">Exp. ${h.exp_points}</span><span class="c">Exp.</span></i>`);
      reste -= h.exp_points;
    }
    if (reste > 0) blocs.push(`<i class="libre" style="grid-column:span ${reste};animation-delay:${(0.08 + k++ * 0.1).toFixed(2)}s">+${reste}</i>`);
    const plateau = $('#cf-plateau');
    plateau.style.gridTemplateColumns = `repeat(${Math.max(1, P)}, minmax(0, 1fr))`;
    plateau.innerHTML = blocs.join('');
    $('#cf-echelle-max').textContent = `${P} pts`;
    const trop = $('#cf-plateau-trop');
    trop.hidden = !pr.depasse;
    trop.textContent = pr.depasse ? `${pluriel(pr.nAmo, 'AMO demande', 'AMO demandent')} ${pr.nAmo * h.amo_points} pts : ${pr.depasse} de plus que la capacité.` : '';

    $('#cf-amo-v').textContent = pr.nAmo;
    $('#cf-amo-note').textContent = `au plus ${pr.nAmo} · chacune occupe ~${h.amo_points} pts pendant ${h.amo_mois} mois`;
    $('#cf-reste').textContent = `${pr.ptsExp} pt${pr.ptsExp > 1 ? 's' : ''}`;
    const eq = expertises.filter(x => x.points > 0).slice().reverse()
      .map(x => { const n = Math.floor(pr.ptsExp / x.points); const nm = COURTS[x.key] || [x.label, x.label]; return `${n} ${nm[n > 1 ? 1 : 0]}`; });
    $('#cf-eq-exp').textContent = pr.ptsExp > 0
      ? `≈ ${eq.slice(0, -1).join(' ou ')} à la fois${eq.length > 1 ? `, ou ${eq[eq.length - 1]}` : ''}`
      : 'aucune expertise en même temps';

    $('#cf-an-amo').textContent = `≈ ${pluriel(Math.round(pr.amoAn), 'AMO', 'AMO')}`;
    $('#cf-ca-amo').textContent = `${euros(pr.caAmo)} HT`;
    $('#cf-an-exp').textContent = `≈ ${pluriel(Math.round(pr.expAn), 'expertise', 'expertises')}`;
    $('#cf-ca-exp').textContent = `${euros(pr.caExp)} HT`;
    $('#cf-plein').textContent = euros(pr.total);
    $('#cf-conseil-lbl').textContent = `Objectif conseillé à ${h.remplissage} %`;
    $('#cf-conseil').textContent = euros(pr.conseille);
    // ⚠ IL N'Y A PLUS QU'UN SEUL OBJECTIF À L'ÉCRAN (09/12/2026). Un champ
    // « objectif de CA annuel retenu » se tenait ici, sous une ligne calculée
    // qui s'appelait aussi « objectif » : les deux portaient le plus souvent
    // le même nombre, et rien ne disait que l'un était proposé et l'autre
    // décidé. La question posée à cet endroit n'est plus « quel objectif lui
    // donne-t-on » mais « combien le cabinet en garde ».
    const taux = tauxCabinetBtp();
    const bas = taux[0] || 0, haut = taux[taux.length - 1] || 0;
    const part = (t) => Math.round((pr.conseille * t) / 100);
    const unSeul = bas === haut;
    $('#cf-part').textContent = unSeul ? euros(part(bas)) : `${euros(part(bas))} à ${euros(part(haut))}`;
    $('#cf-part-sous').textContent = unSeul
      ? `${bas} % de l'objectif conseillé (${euros(pr.conseille)})`
      : `${bas} % à ${haut} % de l'objectif conseillé (${euros(pr.conseille)}), selon l'origine des dossiers`;
    $('#cf-part-note').textContent = unSeul
      ? `Il reste ${euros(pr.conseille - part(bas))} pour l'indépendant. Ce montant suit la capacité réglée ci-dessus : il se recalcule, il n'est pas enregistré sur la fiche.`
      : `Il reste ${euros(pr.conseille - part(haut))} à ${euros(pr.conseille - part(bas))} pour l'indépendant, selon l'origine des dossiers. Ces montants suivent la capacité réglée ci-dessus : ils se recalculent, ils ne sont pas enregistrés sur la fiche.`;
    $('#cf-hyp').innerHTML = `
      <span>Expertise : <b>${h.exp_semaines} semaine${h.exp_semaines > 1 ? 's' : ''}</b> de la commande au rapport · <b>${h.exp_points} pts</b> · <b>${euros(h.exp_panier)} HT</b></span>
      <span>AMO : <b>${h.amo_mois} mois</b> · <b>${h.amo_points} pts</b> · <b>${euros(h.amo_honoraires)} HT</b></span>
      <span>Remplissage : <b>${h.remplissage} %</b></span>`;
  };

  const assurance = () => { const a = etatAssurance(v.assurance_echeance); const el = $('#cf-assurance'); el.className = `cf-alerte ${a.cls}`; el.textContent = a.txt; };
  const compte = () => {
    const el = $('#cf-compte');
    el.className = `cf-alerte ${v.profile_id ? 'ok' : 'att'}`;
    el.textContent = v.profile_id ? 'Ses missions seront comptées dans sa charge.'
      : "Sans compte relié, sa charge restera à zéro : les missions portent l'identifiant d'un utilisateur du CRM.";
  };

  // ⚠ LES ESPACES SONT POSÉS PENDANT LA FRAPPE, et le curseur doit rester où il
  // est : reformater la valeur le renvoie à la fin, donc corriger un chiffre au
  // milieu d'un SIRET ferait repartir la frappe du bout. On compte les chiffres
  // qui précèdent le curseur, on reformate, puis on le replace après ce même
  // nombre de chiffres.
  // Le SIRET suit sa forme légale 3-3-3-5 (les neuf chiffres du SIREN, puis le
  // NIC de cinq) et non un groupe de trois répété, qui couperait le NIC en
  // « 000 21 ». Le téléphone va par paires.
  const GROUPES_FICHE = { siret: [3, 3, 3, 5], telephone: [2, 2, 2, 2, 2] };
  const espacer = (brut, cases) => {
    const d = String(brut || '').replace(/\D/g, '');
    const bouts = [];
    let i = 0, n = 0;
    while (i < d.length) {
      // Au-delà des cases prévues on reprend la dernière : un numéro plus long
      // que prévu garde ses paires au lieu de s'agglutiner d'un coup.
      const t = cases[Math.min(n++, cases.length - 1)];
      bouts.push(d.slice(i, i + t));
      i += t;
    }
    return bouts.join(' ');
  };
  // Un numéro écrit à l'international (« +33 6 12… ») n'est pas touché : ses
  // groupes ne sont pas ceux d'un numéro français, et les redécouper par deux
  // le rendrait faux à lire.
  const poserEspaces = (el) => {
    const cases = GROUPES_FICHE[el.dataset.v];
    if (!cases || el.value.includes('+')) return;
    const vise = document.activeElement === el;
    const avant = el.value.slice(0, vise ? (el.selectionStart ?? el.value.length) : el.value.length)
      .replace(/\D/g, '').length;
    const neuf = espacer(el.value, cases);
    if (neuf === el.value) return;
    el.value = neuf;
    if (!vise) return;
    let p = 0, vus = 0;
    while (p < neuf.length && vus < avant) { if (/\d/.test(neuf[p])) vus++; p++; }
    // Un curseur laissé juste avant un espace se retrouverait derrière lui au
    // chiffre suivant : on le pousse de l'autre côté.
    while (p < neuf.length && neuf[p] === ' ') p++;
    try { el.setSelectionRange(p, p); } catch { /* champ sans curseur */ }
  };
  // ⚠ EFFACER UN ESPACE DOIT EFFACER LE CHIFFRE D'AVANT. Sinon la touche de
  // retour paraît morte : elle retire l'espace, le reformatage le remet, et
  // rien ne bouge à l'écran. On recule le curseur d'un cran avant que la
  // touche agisse.
  m.querySelectorAll('[data-v="siret"], [data-v="telephone"]').forEach(el => {
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Backspace' || el.selectionStart !== el.selectionEnd) return;
      const p = el.selectionStart;
      if (p > 0 && el.value[p - 1] === ' ') el.setSelectionRange(p - 1, p - 1);
    });
    // Une fiche enregistrée avant ce jour porte ses chiffres collés : on les
    // espace à l'ouverture, et l'état de saisie suit pour que l'enregistrement
    // garde la forme lue à l'écran.
    poserEspaces(el);
    v[el.dataset.v] = el.value;
  });

  // Chaque saisie met à jour l'aperçu, sans redessiner le formulaire : redessiner
  // ferait perdre le curseur au milieu d'un mot.
  m.querySelectorAll('[data-v]').forEach(el => el.addEventListener('input', () => {
    poserEspaces(el);
    v[el.dataset.v] = el.value;
    if (el.dataset.v === 'assurance_echeance') assurance();
    apercu();
  }));
  m.querySelectorAll('[data-statut]').forEach(b => b.onclick = () => {
    v.statut = b.dataset.statut;
    m.querySelectorAll('[data-statut]').forEach(x => x.classList.toggle('on', x === b));
    apercu();
  });
  m.querySelectorAll('[data-actif]').forEach(b => b.onclick = () => {
    v.actif = b.dataset.actif === '1';
    m.querySelectorAll('[data-actif]').forEach(x => x.classList.toggle('on', x === b));
    apercu();
  });
  const pts = $('#c-points');
  pts.oninput = () => { v.points_max = pts.value; capacite(); apercu(); };
  m.querySelectorAll('[data-amo]').forEach(b => b.onclick = () => {
    v.amo_max = Math.max(0, Math.min(CAPACITE_BTP.amoActives * 3, (Number(v.amo_max) || 0) + Number(b.dataset.amo)));
    capacite(); apercu();
  });
  $('#c-profil').onchange = (e) => { v.profile_id = e.target.value; compte(); apercu(); };
  $('#c-ok').onclick = enregistrer;
  $('#ca-del')?.addEventListener('click', supprimer);

  selecteurZones($('#cf-zones'), v.zones, apercu);
  assurance(); compte(); capacite(); apercu();
  setTimeout(() => $('#c-nom')?.focus(), 50);

  async function enregistrer() {
    if (!v.nom.trim()) { toast('Le nom est nécessaire', 'warn'); $('#c-nom').focus(); return; }
    const bouton = $('#c-ok');
    bouton.disabled = true;
    const net = (x) => String(x ?? '').trim() || null;
    const ligne = {
      nom: v.nom.trim(),
      statut: v.statut,
      email: net(v.email),
      telephone: net(v.telephone),
      adresse: net(v.adresse),
      code_postal: net(v.code_postal),
      ville: net(v.ville),
      zones: zonesPropres(v.zones),
      secteur: [...secteurDepuisZones(zonesPropres(v.zones)), ...secteurLibre],
      siret: net(v.siret),
      assurance: net(v.assurance),
      assurance_echeance: v.assurance_echeance || null,
      profile_id: v.profile_id || null,
      points_max: Number(v.points_max) || CAPACITE_BTP.points,
      amo_max: Number(v.amo_max) || 0,
      actif: v.actif,
      notes: net(v.notes),
    };
    try {
      if (edition) await db.update(TABLE_CHARGES, existante.id, { ...ligne, updated_at: new Date().toISOString() });
      else await db.insert(TABLE_CHARGES, ligne);
      closeModal(true);
      toast(edition ? 'Fiche mise à jour' : `${ligne.nom} rejoint le réseau`);
      apres();
    } catch (err) {
      bouton.disabled = false;
      toast(err.message, 'err');
    }
  }

  async function supprimer() {
    if (!await confirm(`Supprimer la fiche de ${existante.nom} ? Ses missions ne sont pas touchées.`)) return;
    try { await db.remove(TABLE_CHARGES, existante.id); closeModal(true); toast('Fiche supprimée'); apres(); }
    catch (err) { toast(err.message, 'err'); }
  }
}

// ---------------------------------------------------------------- Secteur d'intervention
// Le sélecteur de zones de la fiche (08/12/2026). Un ou plusieurs départements ;
// pour chacun, le département entier, certaines villes, ou un rayon autour d'une
// ville, montré sur une carte. Les données et les règles sont dans
// `js/data/zones-btp.js` ; ici, l'écran seul.
//
// ⚠ LA CARTE N'EMPRUNTE AUCUNE BIBLIOTHÈQUE. Ce sont les tuiles d'OpenStreetMap
// posées à la main autour de la ville, et le cercle dessiné par-dessus en SVG.
// Une bibliothèque chargée depuis un CDN tiers est une panne en attente (voir
// la page « version ouverte sur un CDN »), et il ne s'agit ici que de montrer
// un cercle qu'on glisse sur une carte : 200 lignes valent mieux qu'une dépendance.
const TUILE = 256;
const lon2x = (lon, z) => ((lon + 180) / 360) * 2 ** z * TUILE;
const lat2y = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z * TUILE;
};
const x2lon = (x, z) => (x / (2 ** z * TUILE)) * 360 - 180;
const y2lat = (y, z) => {
  const n = Math.PI - (2 * Math.PI * y) / (2 ** z * TUILE);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
};
// Mètres par pixel à cette latitude et ce zoom (projection Web Mercator).
const mParPx = (lat, z) => (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;
const distanceKm = (a, b) => {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

// La carte d'un rayon, qu'on manipule (08/12/2026, Élodie : « je voudrais que la
// carte et le rayon soient plus efficaces et interactifs ») :
//   - glisser le fond déplace la carte ; molette ou + / − zooment ;
//   - le point orange se glisse : au lâcher, il se pose sur la commune la plus
//     proche, qui devient le centre ; un clic ailleurs fait de même ;
//   - la poignée blanche sur le bord règle le rayon au kilomètre ;
//   - au survol, le nom de la commune et sa distance au centre.
// `communes` : celles de la zone ET des départements voisins (un rayon ne
// s'arrête pas à une frontière) ; `propres` : les départements de la zone, les
// seuls où le centre peut se poser. `rappel('direct' | 'fin')` prévient le
// sélecteur pendant et après un geste. La vue (centre, zoom) survit aux redessins.
const vuesCarte = new WeakMap();
const KM_MAX = 150;
function carteRayon(boite, zone, communes, propres, rappel) {
  boite.innerHTML = `<div class="cf-carte-tuiles"></div><svg class="cf-carte-svg" aria-hidden="true"></svg>
    <div class="cf-carte-btns">
      <button type="button" data-zoom="1" aria-label="Zoomer">+</button>
      <button type="button" data-zoom="-1" aria-label="Dézoomer">−</button>
      <button type="button" data-recadre title="Recadrer sur le rayon" aria-label="Recadrer sur le rayon">⤢</button>
    </div>
    <div class="cf-carte-bulle" hidden></div>
    <span class="cf-carte-osm">© OpenStreetMap</span>`;
  const calque = boite.querySelector('.cf-carte-tuiles');
  const svg = boite.querySelector('.cf-carte-svg');
  const bulle = boite.querySelector('.cf-carte-bulle');
  const imgs = new Map();
  let W = 0, H = 0;
  const mesurer = () => { W = Math.max(240, boite.clientWidth || 480); H = W < 520 ? 260 : 320; boite.style.height = `${H}px`; };
  mesurer();

  const R = () => zone.rayon;
  const rayonPx = (z) => (R().km * 1000) / mParPx(R().lat, z);
  let vue = vuesCarte.get(zone);
  const recadrer = () => {
    let z = 14;
    while (z > 5 && rayonPx(z) > (Math.min(W, H) / 2) * 0.8) z--;
    vue = { lat: R().lat, lon: R().lon, z };
    vuesCarte.set(zone, vue);
  };
  if (!vue) recadrer();
  const origine = () => [lon2x(vue.lon, vue.z) - W / 2, lat2y(vue.lat, vue.z) - H / 2];
  const versPx = (lat, lon) => { const [x0, y0] = origine(); return [lon2x(lon, vue.z) - x0, lat2y(lat, vue.z) - y0]; };
  const versGeo = (px, py) => { const [x0, y0] = origine(); return { lat: y2lat(y0 + py, vue.z), lon: x2lon(x0 + px, vue.z) }; };

  const geo = communes.filter(c => c.lat != null && c.lon != null);
  const posables = geo.some(c => propres.has(c.dep)) ? geo.filter(c => propres.has(c.dep)) : geo;
  const plusProche = (p) => posables.reduce((m, c) => (!m || distanceKm(p, c) < distanceKm(p, m) ? c : m), null);
  let dedans = [], visibles = [];

  // Les tuiles déjà posées restent : seules leurs positions changent, sinon la
  // carte clignoterait à chaque mouvement.
  const poserTuiles = () => {
    const [x0, y0] = origine();
    const n = 2 ** vue.z, vues = new Set();
    for (let tx = Math.floor(x0 / TUILE); tx <= Math.floor((x0 + W) / TUILE); tx++) {
      for (let ty = Math.floor(y0 / TUILE); ty <= Math.floor((y0 + H) / TUILE); ty++) {
        if (ty < 0 || ty >= n) continue;
        const cle = `${vue.z}/${tx}/${ty}`;
        vues.add(cle);
        let im = imgs.get(cle);
        if (!im) {
          im = document.createElement('img');
          im.alt = ''; im.draggable = false;
          im.src = `https://tile.openstreetmap.org/${vue.z}/${((tx % n) + n) % n}/${ty}.png`;
          calque.appendChild(im);
          imgs.set(cle, im);
        }
        im.style.transform = `translate(${Math.round(tx * TUILE - x0)}px, ${Math.round(ty * TUILE - y0)}px)`;
      }
    }
    for (const [cle, im] of imgs) if (!vues.has(cle)) { im.remove(); imgs.delete(cle); }
  };

  const poserDessus = () => {
    const r = R();
    const [cx, cy] = versPx(r.lat, r.lon), rp = rayonPx(vue.z);
    dedans = geo.filter(c => distanceKm(r, c) <= r.km);
    const dans = new Set(dedans);
    visibles = geo.map(c => { const [x, y] = versPx(c.lat, c.lon); return { c, x, y }; })
      .filter(p => p.x > -6 && p.y > -6 && p.x < W + 6 && p.y < H + 6);
    const t = vue.z <= 8 ? 1.8 : vue.z <= 10 ? 2.6 : 3.4;
    const rond = (p, k) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${k}"/>`;
    const f = (v) => v.toFixed(1);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `<circle class="cf-carte-zone" cx="${f(cx)}" cy="${f(cy)}" r="${f(rp)}"/>
      <g class="cf-carte-hors">${visibles.filter(p => !dans.has(p.c)).map(p => rond(p, t * 0.75)).join('')}</g>
      <g class="cf-carte-communes">${visibles.filter(p => dans.has(p.c)).map(p => rond(p, t)).join('')}</g>
      <line class="cf-carte-trait" x1="${f(cx)}" y1="${f(cy)}" x2="${f(cx + rp)}" y2="${f(cy)}"/>
      <text class="cf-carte-km" x="${f(cx + rp / 2)}" y="${f(cy - 9)}">${r.km} km</text>
      <circle class="cf-carte-bord" data-h="bord" cx="${f(cx + rp)}" cy="${f(cy)}" r="9"><title>Glisser pour régler le rayon</title></circle>
      <circle class="cf-carte-centre" data-h="centre" cx="${f(cx)}" cy="${f(cy)}" r="10"><title>Glisser pour déplacer le centre</title></circle>`;
  };
  const rendre = () => { poserTuiles(); poserDessus(); };

  const zoomer = (d, px = W / 2, py = H / 2) => {
    const z2 = Math.max(5, Math.min(16, vue.z + d));
    if (z2 === vue.z) return;
    const g = versGeo(px, py);   // le point sous la souris reste sous la souris
    const x = lon2x(g.lon, z2) - (px - W / 2), y = lat2y(g.lat, z2) - (py - H / 2);
    vue = { z: z2, lon: x2lon(x, z2), lat: y2lat(y, z2) };
    vuesCarte.set(zone, vue);
    rendre();
  };
  const local = (e) => { const b = boite.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };

  const survol = (px, py) => {
    let best = null, d2 = 100;
    for (const p of visibles) { const d = (p.x - px) ** 2 + (p.y - py) ** 2; if (d < d2) { d2 = d; best = p; } }
    if (!best) { bulle.hidden = true; return; }
    bulle.hidden = false;
    bulle.textContent = `${best.c.nom} · ${Math.round(distanceKm(R(), best.c))} km`;
    bulle.style.left = `${best.x}px`; bulle.style.top = `${best.y}px`;
  };

  let geste = null;
  boite.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('.cf-carte-btns')) return;
    geste = { h: e.target.dataset?.h || null, x: e.clientX, y: e.clientY, bouge: false, vue: { ...vue } };
    boite.setPointerCapture(e.pointerId);
    boite.classList.add(geste.h ? 'tire' : 'glisse');
    bulle.hidden = true;
    e.preventDefault();
  });
  boite.addEventListener('pointermove', (e) => {
    const [px, py] = local(e);
    if (!geste) { survol(px, py); return; }
    const dx = e.clientX - geste.x, dy = e.clientY - geste.y;
    if (!geste.bouge && Math.abs(dx) + Math.abs(dy) < 4) return;
    geste.bouge = true;
    if (geste.h === 'centre') {
      const g = versGeo(px, py);
      zone.rayon = { ...R(), lat: g.lat, lon: g.lon };
      poserDessus(); rappel('direct');
    } else if (geste.h === 'bord') {
      const km = Math.round(distanceKm(R(), versGeo(px, py)));
      zone.rayon = { ...R(), km: Math.max(1, Math.min(KM_MAX, km)) };
      poserDessus(); rappel('direct');
    } else {
      const v = geste.vue;
      const x = lon2x(v.lon, v.z) - dx, y = lat2y(v.lat, v.z) - dy;
      vue = { z: v.z, lon: x2lon(x, v.z), lat: y2lat(y, v.z) };
      vuesCarte.set(zone, vue);
      rendre();
    }
  });
  const fin = (e) => {
    if (!geste) return;
    const g0 = geste;
    geste = null;
    boite.classList.remove('glisse', 'tire');
    if (g0.h === 'centre' || (!g0.h && !g0.bouge && e.type === 'pointerup')) {
      const [px, py] = local(e);
      const proche = plusProche(g0.h === 'centre' ? R() : versGeo(px, py));
      if (proche) zone.rayon = { ...R(), nom: proche.nom, code: proche.code, lat: proche.lat, lon: proche.lon };
      poserDessus(); rappel('fin');
    } else if (g0.h === 'bord') {
      if (rayonPx(vue.z) > (Math.min(W, H) / 2) * 0.98) { recadrer(); rendre(); }
      rappel('fin');
    }
  };
  boite.addEventListener('pointerup', fin);
  boite.addEventListener('pointercancel', fin);
  boite.addEventListener('pointerleave', () => { if (!geste) bulle.hidden = true; });
  let dernier = 0;
  boite.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (Date.now() - dernier < 180) return;
    dernier = Date.now();
    zoomer(e.deltaY < 0 ? 1 : -1, ...local(e));
  }, { passive: false });
  boite.querySelectorAll('[data-zoom]').forEach(b => b.onclick = () => zoomer(Number(b.dataset.zoom)));
  boite.querySelector('[data-recadre]').onclick = () => { recadrer(); rendre(); };
  new ResizeObserver(() => {
    const avant = W;
    mesurer();
    if (W !== avant) rendre();
  }).observe(boite);

  rendre();
  return {
    dedans: () => dedans,
    // Le rayon a changé hors de la carte (curseur, raccourcis) : recadrer si le
    // cercle déborde ou devient minuscule.
    maj() {
      const rp = rayonPx(vue.z), m = Math.min(W, H) / 2;
      if (rp > m * 0.95 || (rp < m * 0.3 && vue.z < 14)) recadrer();
      rendre();
    },
  };
}

// Le sélecteur complet. `zones` est modifié sur place ; `change()` prévient la
// fiche (aperçu, résumé).
function selecteurZones(boite, zones, change) {
  const listes = new Map();        // dep → communes chargées (ou 'attente', 'erreur')
  const charger = (dep) => {
    if (listes.has(dep)) return;
    listes.set(dep, 'attente');
    communesDe(dep).then(l => { listes.set(dep, l); reconnaitre(dep, l); redessine(); })
      .catch(() => { listes.set(dep, 'erreur'); redessine(); });
  };
  // Une ville tapée avant que la liste n'arrive (l'Île-de-France en demande huit)
  // reste du texte sans position : on la reconnaît dès que la liste est là, pour
  // que la carte puisse s'ouvrir.
  const reconnaitre = (dep, liste) => {
    for (const z of zones) {
      if (z.dep !== dep) continue;
      const r = z.rayon;
      if (z.mode === 'rayon' && r?.nom && r.lat == null) {
        const c = chercherCommunes(liste, r.nom, [], 1)[0];
        if (c) { z.rayon = { ...r, nom: c.nom, code: c.code, lat: c.lat, lon: c.lon }; vuesCarte.delete(z); change(); }
      }
      (z.villes || []).forEach((v, k) => {
        if (v.code) return;
        const c = liste.find(x => normal(x.nom) === normal(v.nom));
        if (c) z.villes[k] = { nom: c.nom, code: c.code };
      });
    }
  };
  // Les communes d'une zone et de ses voisins, sans doublon.
  const communesCarte = (dep) => {
    const vu = new Map();
    for (const d of departementsDuRayon(dep)) {
      const l = listes.get(d);
      if (Array.isArray(l)) for (const c of l) vu.set(c.code, c);
    }
    return [...vu.values()];
  };
  const cartes = new Map();        // index de zone → carte montée
  // ⚠ LA LISTE ARRIVE PENDANT QU'ON TAPE. Redessiner sans précaution ferait
  // perdre le champ, le curseur et les lettres déjà tapées.
  const redessine = () => {
    const a = document.activeElement;
    const attr = a && boite.contains(a) ? [...a.attributes].find(x => /^data-.*-in$/.test(x.name)) || (a.id ? { name: 'id', value: a.id } : null) : null;
    const garde = attr ? { sel: attr.name === 'id' ? `#${attr.value}` : `[${attr.name}="${attr.value}"]`, val: a.value } : null;
    dessine();
    const el = garde && boite.querySelector(garde.sel);
    if (el) { el.value = garde.val; el.focus(); if (garde.val) el.dispatchEvent(new Event('input')); }
  };

  const sugg = (items, cle) => items.length
    ? `<div class="cf-sugg" data-sugg="${cle}">${items.map((it, i) => `<button type="button" class="${i === 0 ? 'on' : ''}" data-choix="${i}">${it}</button>`).join('')}</div>` : '';

  const carteZone = (z, i) => {
    const liste = listes.get(z.dep);
    const etat = liste === 'attente' ? '<span class="cf-aide">Chargement des communes…</span>'
      : liste === 'erreur' ? '<span class="cf-aide att">Liste des communes indisponible : tapez le nom puis Entrée.</span>' : '';
    const choix = REGIONS[z.dep]
      ? [['tout', 'Toute la région'], ['deps', 'Certains départements'], ['villes', 'Certaines villes'], ['rayon', 'Rayon autour d’une ville']]
      : [['tout', 'Tout le département'], ['villes', 'Certaines villes'], ['rayon', 'Rayon autour d’une ville']];
    const modes = `<div class="cf-seg cf-seg-petit">${choix
      .map(([k, l]) => `<button type="button" class="${z.mode === k ? 'on' : ''}" data-mode="${k}" data-z="${i}">${l}</button>`).join('')}</div>`;
    let corps = '';
    if (z.mode === 'deps' && REGIONS[z.dep]) {
      // Les départements de la région, à cocher (08/12, Élodie : « je voudrais
      // pouvoir retrouver les départements de l'Île-de-France »).
      corps = `<div class="cf-deps">${REGIONS[z.dep].map(d => `<button type="button" class="${(z.deps || []).includes(d) ? 'on' : ''}" data-dep-region="${d}" data-z="${i}" aria-pressed="${(z.deps || []).includes(d)}"><b>${d}</b> ${esc(nomDep(d))}</button>`).join('')}</div>
        <span class="cf-aide">${(z.deps || []).length ? `${z.deps.length} département${z.deps.length > 1 ? 's' : ''} sur ${REGIONS[z.dep].length}.` : 'Cliquez sur les départements où il intervient.'}</span>`;
    } else if (z.mode === 'villes') {
      corps = `<div class="cf-tags" data-tags="${i}">
          ${(z.villes || []).map((v, k) => `<span class="cf-tag">${esc(v.nom)}<button type="button" data-retire-ville="${k}" data-z="${i}" aria-label="Retirer ${esc(v.nom)}">×</button></span>`).join('')}
          <input data-ville-in="${i}" placeholder="+ ajouter une ville" autocomplete="off">
        </div><div class="cf-sugg-place" data-sugg-place="${i}"></div>${etat}`;
    } else if (z.mode === 'rayon') {
      const r = z.rayon || {};
      const km = Number(r.km) || 20;
      corps = `<div class="cf-rayon">
          <div class="cf-rayon-ville">${r.nom
            ? `<span class="cf-tag cf-tag-centre">⌖ <span data-centre-nom="${i}">${esc(r.nom)}</span><button type="button" data-retire-centre="${i}" aria-label="Changer de ville">×</button></span>`
            : `<input class="cf-rayon-in" data-centre-in="${i}" placeholder="Ville au centre du rayon" autocomplete="off"><div class="cf-sugg-place" data-sugg-place="${i}"></div>`}</div>
          <label class="cf-rayon-km"><input type="range" min="1" max="${KM_MAX}" step="1" value="${km}" data-km="${i}" aria-label="Rayon en kilomètres"><b data-km-v="${i}">${km} km</b></label>
          <div class="cf-km-vite">${[10, 20, 30, 50].map(k => `<button type="button" class="${k === km ? 'on' : ''}" data-km-vite="${k}" data-z="${i}">${k} km</button>`).join('')}</div>
        </div>${etat}
        ${r.nom && r.lat != null ? `<div class="cf-carte" data-carte="${i}"></div>
        <div class="cf-carte-pied">
          <details class="cf-carte-det"><summary data-carte-note="${i}">…</summary><div class="cf-carte-liste" data-carte-liste="${i}"></div></details>
          <span class="cf-aide">Glissez le point orange pour déplacer le centre, la poignée blanche pour régler le rayon. Molette ou + / − pour zoomer.</span>
        </div>` : ''}`;
    }
    return `<div class="cf-zone">
      <div class="cf-zone-tete"><span class="cf-zone-code">${esc(codeAffiche(z.dep))}</span><b>${esc(z.nom)}</b>
        <button type="button" class="cf-zone-retire" data-retire-zone="${i}" aria-label="Retirer ${esc(z.nom)}">×</button></div>
      ${modes}${corps ? `<div class="cf-zone-corps">${corps}</div>` : ''}
    </div>`;
  };

  // Met d'accord le curseur, les raccourcis, le nom du centre et le décompte
  // avec le rayon, sans redessiner la carte (un geste est peut-être en cours).
  const synchro = (i, quand, initial) => {
    const z = zones[i], r = z.rayon || {};
    const q = (s) => boite.querySelector(s);
    const km = q(`[data-km="${i}"]`);
    if (km && Number(km.value) !== r.km) km.value = r.km;
    const kv = q(`[data-km-v="${i}"]`);
    if (kv) kv.textContent = `${r.km} km`;
    boite.querySelectorAll(`[data-km-vite][data-z="${i}"]`).forEach(b => b.classList.toggle('on', Number(b.dataset.kmVite) === r.km));
    const nom = q(`[data-centre-nom="${i}"]`);
    if (nom && r.nom) nom.textContent = r.nom;
    const carte = cartes.get(i);
    if (carte) {
      const d = carte.dedans(), pr = propresDe(z.dep);
      const hors = d.filter(c => !pr.has(c.dep)).length;
      const charge = departementsDuRayon(z.dep).some(x => listes.get(x) === 'attente');
      const note = q(`[data-carte-note="${i}"]`);
      if (note) note.textContent = charge && !d.length ? 'Chargement des communes…'
        : `${d.length} commune${d.length > 1 ? 's' : ''} dans ce rayon${hors ? ` (dont ${hors} hors ${nomDep(z.dep)})` : ''} — voir la liste`;
      const liste = q(`[data-carte-liste="${i}"]`);
      if (liste && quand === 'fin') {
        liste.innerHTML = [...d].sort((a, b) => distanceKm(r, a) - distanceKm(r, b))
          .map(c => `<span class="${pr.has(c.dep) ? '' : 'hors'}">${esc(c.nom)}<i>${Math.round(distanceKm(r, c))} km</i></span>`).join('');
      }
    }
    if (!initial) change();
  };

  const dessine = () => {
    const pris = zones.map(z => z.dep);
    const frequents = DEPS_FREQUENTS.filter(c => !pris.includes(c));
    boite.innerHTML = `
      ${zones.map(carteZone).join('')}
      <div class="cf-dep-ajout">
        <input class="cf-dep-in" id="cf-dep-in" placeholder="${zones.length ? '+ un autre département' : 'Ajouter un département : numéro ou nom'}" autocomplete="off">
        <div class="cf-sugg-place" data-sugg-place="dep"></div>
        ${frequents.length ? `<div class="cf-dep-vite">${frequents.map(c => `<button type="button" data-dep-vite="${c}">+ ${esc(libelleDep(c))}</button>`).join('')}</div>` : ''}
      </div>`;
    lier();
    cartes.clear();
    zones.forEach((z, i) => {
      if (z.mode !== 'rayon') return;
      departementsDuRayon(z.dep).forEach(charger);
      const bc = z.rayon?.lat != null && boite.querySelector(`[data-carte="${i}"]`);
      if (!bc) return;
      cartes.set(i, carteRayon(bc, z, communesCarte(z.dep), propresDe(z.dep), (quand) => synchro(i, quand)));
      synchro(i, 'fin', true);
    });
  };

  // Une liste de propositions sous un champ, au clavier comme à la souris.
  const autoComplete = (input, place, chercher, choisir) => {
    let items = [];
    let actif = 0;
    const montre = () => {
      items = chercher(input.value);
      actif = 0;
      place.innerHTML = sugg(items.map(x => x.html), 'x');
      place.querySelectorAll('[data-choix]').forEach(b => b.onmousedown = (e) => { e.preventDefault(); choisir(items[Number(b.dataset.choix)].val); });
    };
    input.addEventListener('input', montre);
    input.addEventListener('focus', montre);
    input.addEventListener('blur', () => setTimeout(() => { place.innerHTML = ''; }, 120));
    input.addEventListener('keydown', (e) => {
      const btns = place.querySelectorAll('[data-choix]');
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!btns.length) return;
        e.preventDefault();
        actif = (actif + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length;
        btns.forEach((b, k) => b.classList.toggle('on', k === actif));
        btns[actif]?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (items[actif]) choisir(items[actif].val);
        else if (input.value.trim()) choisir(null, input.value.trim());
      } else if (e.key === 'Escape') { place.innerHTML = ''; }
    });
  };

  const ajouterDep = (code, garderFocus) => {
    if (!code || zones.some(z => z.dep === code)) return;
    zones.push({ dep: code, nom: nomDep(code), mode: 'tout' });
    change(); dessine();
    if (garderFocus) boite.querySelector('#cf-dep-in')?.focus();
  };

  const lier = () => {
    const depIn = boite.querySelector('#cf-dep-in');
    autoComplete(depIn, boite.querySelector('[data-sugg-place="dep"]'),
      (q) => chercherDepartements(q, zones.map(z => z.dep)).map(([c, n]) => ({ val: c, html: `<b>${esc(codeAffiche(c))}</b> ${esc(n)}` })),
      (code) => ajouterDep(code, true));
    boite.querySelectorAll('[data-dep-vite]').forEach(b => b.onclick = () => ajouterDep(b.dataset.depVite));
    boite.querySelectorAll('[data-retire-zone]').forEach(b => b.onclick = () => { zones.splice(Number(b.dataset.retireZone), 1); change(); dessine(); });
    boite.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => {
      const z = zones[Number(b.dataset.z)];
      z.mode = b.dataset.mode;
      if (z.mode === 'villes') z.villes ||= [];
      if (z.mode === 'deps') z.deps ||= [];
      if (z.mode === 'rayon') z.rayon ||= { km: 20 };
      if (z.mode === 'villes' || z.mode === 'rayon') charger(z.dep);
      change(); dessine();
      boite.querySelector(`[data-ville-in="${b.dataset.z}"], [data-centre-in="${b.dataset.z}"]`)?.focus();
    });
    boite.querySelectorAll('[data-ville-in]').forEach(inp => {
      const i = Number(inp.dataset.villeIn), z = zones[i];
      charger(z.dep);
      autoComplete(inp, boite.querySelector(`[data-sugg-place="${i}"]`),
        (q) => { const l = listes.get(z.dep); return Array.isArray(l) ? chercherCommunes(l, q, (z.villes || []).map(v => v.code)).map(c => ({ val: c, html: `${esc(c.nom)} <span>${esc(c.cp)}</span>` })) : []; },
        (c, libre) => {
          const v = c ? { nom: c.nom, code: c.code } : { nom: libre, code: null };
          if (!(z.villes || []).some(x => normal(x.nom) === normal(v.nom))) (z.villes ||= []).push(v);
          change(); dessine();
          boite.querySelector(`[data-ville-in="${i}"]`)?.focus();
        });
    });
    boite.querySelectorAll('[data-dep-region]').forEach(b => b.onclick = () => {
      const z = zones[Number(b.dataset.z)], d = b.dataset.depRegion;
      z.deps = (z.deps || []).includes(d) ? z.deps.filter(x => x !== d) : [...(z.deps || []), d];
      change(); dessine();
    });
    boite.querySelectorAll('[data-retire-ville]').forEach(b => b.onclick = () => {
      zones[Number(b.dataset.z)].villes.splice(Number(b.dataset.retireVille), 1); change(); dessine();
    });
    boite.querySelectorAll('[data-tags]').forEach(t => t.onclick = (e) => { if (e.target === t) t.querySelector('input')?.focus(); });
    boite.querySelectorAll('[data-centre-in]').forEach(inp => {
      const i = Number(inp.dataset.centreIn), z = zones[i];
      charger(z.dep);
      autoComplete(inp, boite.querySelector(`[data-sugg-place="${i}"]`),
        (q) => { const l = listes.get(z.dep); return Array.isArray(l) ? chercherCommunes(l, q).map(c => ({ val: c, html: `${esc(c.nom)} <span>${esc(c.cp)}</span>` })) : []; },
        (c, libre) => {
          z.rayon = { km: Number(z.rayon?.km) || 20, nom: c ? c.nom : libre, code: c?.code || null, lat: c?.lat ?? null, lon: c?.lon ?? null };
          vuesCarte.delete(z);
          change(); dessine();
        });
    });
    boite.querySelectorAll('[data-retire-centre]').forEach(b => b.onclick = () => {
      const z = zones[Number(b.dataset.retireCentre)];
      z.rayon = { km: Number(z.rayon?.km) || 20 };
      vuesCarte.delete(z);
      change(); dessine();
      boite.querySelector(`[data-centre-in="${b.dataset.retireCentre}"]`)?.focus();
    });
    const regler = (i, km, quand) => {
      const z = zones[i];
      z.rayon = { ...(z.rayon || {}), km };
      cartes.get(i)?.maj();
      synchro(i, quand);
    };
    boite.querySelectorAll('[data-km]').forEach(r => {
      const i = Number(r.dataset.km);
      r.oninput = () => regler(i, Number(r.value), 'direct');
      r.onchange = () => regler(i, Number(r.value), 'fin');
    });
    boite.querySelectorAll('[data-km-vite]').forEach(b => b.onclick = () => regler(Number(b.dataset.z), Number(b.dataset.kmVite), 'fin'));
  };

  // Les communes des zones déjà précises, pour la carte et les propositions.
  zones.forEach(z => { if (z.mode === 'villes' || z.mode === 'rayon') charger(z.dep); });
  dessine();
}

// Styles de la fiche (préfixe cf-). La fenêtre vit hors de `.ca`, d'où un bloc à part.
const STYLE_FICHE_CA = `<style>
.modal.cf { width: min(1180px, calc(100% - 32px)); border: 0; border-radius: 24px; overflow: clip; box-shadow: 0 40px 90px -40px rgba(0,20,40,.7); animation: cf-monte .45s cubic-bezier(.2,.8,.2,1) both; }
.modal.cf > .modal-head { display: none; }
.modal.cf > .modal-body { padding: 0; }
@keyframes cf-monte { from { transform: translateY(18px); } to { transform: none; } }
@keyframes cf-derive { 0%, 100% { transform: translate(0, 0); } 50% { transform: translate(40px, 24px); } }
@keyframes cf-pop { 0% { transform: scale(0); } 70% { transform: scale(1.15); } 100% { transform: scale(1); } }
@keyframes cf-pouls { 0%, 100% { box-shadow: 0 0 0 0 rgba(52,211,153,.55); } 50% { box-shadow: 0 0 0 6px rgba(52,211,153,0); } }
.cf-grille { display: grid; grid-template-columns: 310px minmax(0, 1fr); }
.cf-apercu { position: relative; overflow: clip; color: #fff; background: linear-gradient(160deg, var(--accent-ink, #004B62) 0%, #006B88 55%, #0092B8 100%); }
.cf-halo { position: absolute; border-radius: 50%; pointer-events: none; }
.cf-halo-1 { width: 320px; height: 320px; top: -140px; right: -120px; background: radial-gradient(circle, rgba(0,187,246,.6), transparent 65%); animation: cf-derive 16s ease-in-out infinite; }
.cf-halo-2 { width: 300px; height: 300px; bottom: -150px; left: -90px; background: radial-gradient(circle, rgba(247,147,30,.5), transparent 65%); animation: cf-derive 22s ease-in-out infinite reverse; }
.cf-apercu-corps { position: sticky; top: 0; padding: 30px 26px; }
.cf-sur { margin: 0; font-size: 11px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #7FE0FF; }
.cf-av { width: 88px; height: 88px; margin: 20px 0 14px; border-radius: 26px; display: grid; place-items: center; background: rgba(255,255,255,.16); border: 2px solid rgba(255,255,255,.4); font-family: var(--font-display); font-size: 32px; font-weight: 700; }
.cf-apercu h2 { margin: 0; font-family: var(--font-display); font-size: 24px; font-weight: 700; letter-spacing: -.02em; color: #fff; text-transform: none; overflow-wrap: anywhere; }
.cf-sous { margin: 4px 0 12px; min-height: 1.3em; color: rgba(255,255,255,.85); font-size: 14px; }
.cf-etat { display: inline-flex; align-items: center; gap: 6px; padding: 4px 11px; border-radius: 999px; font-size: 12px; font-weight: 700; background: rgba(255,255,255,.92); }
.cf-etat i { width: 7px; height: 7px; border-radius: 50%; }
.cf-etat.dispo { color: #0E7A55; } .cf-etat.dispo i { background: #12B886; animation: cf-pouls 2s infinite; }
.cf-etat.sature { color: #B42318; } .cf-etat.sature i { background: #F04438; }
.cf-etat.sommeil { color: #5A6178; } .cf-etat.sommeil i { background: #98A2B3; }
.cf-coord { list-style: none; margin: 20px 0 0; padding: 0; display: grid; gap: 9px; font-size: 13.5px; }
.cf-coord li { display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: 6px; overflow-wrap: anywhere; }
.cf-coord li span { opacity: .8; }
.cf-coord li.att { color: #FFD9A8; font-weight: 700; } .cf-coord li.rouge { color: #FFB4AB; font-weight: 700; }
.cf-jauge { margin-top: 22px; padding: 14px; border-radius: 16px; background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.24); display: grid; gap: 4px; }
.cf-jauge-lbl { font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #7FE0FF; }
.cf-jauge b { font-family: var(--font-display); font-size: 26px; font-weight: 700; }
.cf-jauge > span:last-child { font-size: 12px; color: rgba(255,255,255,.85); }
.cf-barre { display: flex; height: 8px; border-radius: 99px; background: rgba(255,255,255,.2); overflow: hidden; margin: 4px 0 2px; }
.cf-barre i { transition: width .5s cubic-bezier(.2,.8,.2,1); }
.cf-form { padding: 26px 32px 24px; min-width: 0; }
.cf-tete { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.cf-tete h2 { margin: 0; font-family: var(--font-display); font-size: 22px; font-weight: 700; letter-spacing: -.02em; text-transform: none; color: var(--text); }
.cf-fermer { border: 0; background: transparent; font-size: 18px; color: var(--muted); cursor: pointer; padding: 6px 8px; border-radius: 8px; }
.cf-fermer:hover { background: #EEF2F8; }
.cf-sec { display: flex; align-items: center; gap: 10px; margin: 22px 0 12px; font-family: var(--font-display); font-size: 15px; font-weight: 700; letter-spacing: 0; text-transform: none; color: var(--text); }
.cf-sec b { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 9px; background: #E3F4FC; color: #00729F; font-size: 14px; }
.cf-lbl { display: block; margin-bottom: 6px; font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
.cf-champ { display: block; min-width: 0; }
.cf-champ input, .cf-champ select, .cf-champ textarea { width: 100%; box-sizing: border-box; padding: 11px 13px; border: 1.5px solid #DDE3EC; border-radius: 12px; font-size: 14px; background: #fff; transition: border-color .2s, box-shadow .2s; }
.cf-champ input:focus, .cf-champ select:focus, .cf-champ textarea:focus { outline: none; border-color: #039BE5; box-shadow: 0 0 0 4px rgba(3,155,229,.14); }
.cf-ligne { display: flex; gap: 14px; align-items: flex-end; flex-wrap: wrap; }
.cf-large { flex: 1 1 260px; }
.cf-g2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-top: 12px; }
.cf-g2-bas { align-items: end; margin-top: 0; }
.cf-g3 { display: grid; grid-template-columns: 2fr 1fr 1.4fr; gap: 14px; }
.cf-g3-ind { grid-template-columns: 1.2fr 1.5fr 1fr; }
.cf-seg { display: inline-flex; padding: 4px; gap: 4px; border-radius: 14px; background: #EEF2F8; }
.cf-seg button { border: 0; background: transparent; padding: 9px 18px; border-radius: 10px; font-size: 13.5px; font-weight: 600; color: var(--muted); cursor: pointer; transition: background .2s, color .2s, box-shadow .2s; }
.cf-seg button.on { background: #fff; color: var(--text); box-shadow: 0 4px 12px -6px rgba(0,30,60,.4); }
.cf-seg-petit button { padding: 7px 13px; font-size: 12.5px; }
.cf-tags { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 7px 9px; min-height: 46px; box-sizing: border-box; border: 1.5px solid #DDE3EC; border-radius: 12px; background: #fff; cursor: text; }
.cf-tags:focus-within { border-color: #039BE5; box-shadow: 0 0 0 4px rgba(3,155,229,.14); }
.cf-tag { display: inline-flex; align-items: center; gap: 4px; padding: 5px 6px 5px 11px; border-radius: 999px; background: #E3F4FC; color: #00729F; font-size: 12.5px; font-weight: 600; animation: cf-pop .3s both; }
.cf-tag button { border: 0; background: transparent; color: inherit; font-size: 15px; line-height: 1; cursor: pointer; padding: 0 4px; border-radius: 50%; }
.cf-tag button:hover { background: rgba(0,114,159,.15); }
.cf-tags input { flex: 1 1 140px; border: 0; outline: none; box-shadow: none; padding: 5px 4px; font-size: 14px; min-width: 120px; background: transparent; }
.cf-aide { display: block; margin-top: 6px; font-size: 12px; color: var(--muted); }
.cf-alerte { margin: 10px 0 0; padding: 10px 13px; border-radius: 12px; font-size: 13px; }
.cf-g2-bas .cf-alerte { margin: 0; }
.cf-alerte.ok { background: #E3F6EE; color: #0E7A55; }
.cf-alerte.att { background: #FEF1E2; color: #C2410C; }
.cf-alerte.rouge { background: #FDECEA; color: #B42318; font-weight: 600; }
.cf-alerte.muet { background: #F5F8FC; color: var(--muted); }
.cf-zones { display: grid; gap: 10px; }
.cf-zone { position: relative; border: 1.5px solid #DDE3EC; border-radius: 14px; padding: 12px 14px; background: #fff; animation: cf-monte .3s both; }
/* La liste de propositions déborde de sa carte : la carte qui a le focus passe
   devant les suivantes, sinon la liste glisse dessous (chaque carte animée est
   sa propre couche). */
.cf-zone:focus-within, .cf-dep-ajout:focus-within { z-index: 30; }
.cf-zone-tete { display: flex; align-items: center; gap: 10px; }
.cf-zone-code { min-width: 30px; height: 28px; padding: 0 8px; border-radius: 9px; display: grid; place-items: center; background: #039BE5; color: #fff; font-family: var(--font-display); font-weight: 700; font-size: 13px; }
.cf-zone-tete b { font-size: 14.5px; }
.cf-zone-retire { margin-left: auto; border: 0; background: transparent; color: var(--muted); font-size: 18px; cursor: pointer; padding: 2px 8px; border-radius: 8px; }
.cf-zone-retire:hover { background: #FDECEA; color: #B42318; }
.cf-zone > .cf-seg { display: flex; flex-wrap: wrap; margin-top: 10px; }
.cf-zone-corps { margin-top: 10px; }
.cf-dep-ajout { position: relative; }
.cf-dep-in, .cf-rayon-in { width: 100%; box-sizing: border-box; padding: 11px 13px; border: 1.5px solid #DDE3EC; border-radius: 12px; font-size: 14px; background: #fff; }
.cf-dep-in:focus, .cf-rayon-in:focus { outline: none; border-color: #039BE5; box-shadow: 0 0 0 4px rgba(3,155,229,.14); }
.cf-sugg-place { position: relative; z-index: 30; }
.cf-sugg { position: absolute; z-index: 30; left: 0; right: 0; top: 4px; max-height: 260px; overflow: auto; padding: 4px; background: #fff; border: 1px solid #DDE3EC; border-radius: 12px; box-shadow: 0 18px 40px -20px rgba(0,30,60,.5); }
.cf-sugg button { display: block; width: 100%; text-align: left; border: 0; background: transparent; padding: 8px 10px; border-radius: 8px; font-size: 13.5px; color: var(--text); cursor: pointer; }
.cf-sugg button.on, .cf-sugg button:hover { background: #E3F4FC; }
.cf-sugg button span { margin-left: 6px; font-size: 12px; color: var(--muted); }
.cf-dep-vite, .cf-km-vite { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.cf-dep-vite button, .cf-km-vite button { border: 1.5px dashed #B9C6D6; background: #fff; border-radius: 999px; padding: 5px 11px; font-size: 12.5px; font-weight: 600; color: #5A6178; cursor: pointer; }
.cf-dep-vite button:hover, .cf-km-vite button:hover { border-color: #039BE5; border-style: solid; color: #00729F; }
.cf-km-vite { margin-top: 0; flex: 1 1 100%; }
.cf-deps { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 6px; }
.cf-deps button { display: flex; align-items: center; gap: 8px; text-align: left; border: 1.5px solid #DDE3EC; background: #fff; border-radius: 12px; padding: 8px 11px; font-size: 13px; font-weight: 600; color: var(--text); cursor: pointer; transition: background .2s, border-color .2s; }
.cf-deps button b { min-width: 26px; height: 22px; border-radius: 7px; display: grid; place-items: center; background: #EEF2F8; color: #5A6178; font-size: 12px; }
.cf-deps button:hover { border-color: #039BE5; }
.cf-deps button.on { border-color: #039BE5; background: #E3F4FC; color: #00729F; }
.cf-deps button.on b { background: #039BE5; color: #fff; }
.cf-km-vite button.on { border-style: solid; border-color: #F7931E; background: #FEF1E2; color: #C2410C; }
.cf-rayon { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; }
.cf-rayon-ville { flex: 1 1 220px; position: relative; }
.cf-rayon-km { flex: 1 1 220px; display: flex; align-items: center; gap: 10px; }
.cf-rayon-km input { flex: 1; accent-color: #F7931E; }
.cf-rayon-km b { min-width: 62px; text-align: right; font-family: var(--font-display); font-size: 17px; }
.cf-tag-centre { background: #FEF1E2; color: #C2410C; }
.cf-carte { position: relative; overflow: hidden; margin-top: 12px; border-radius: 14px; background: #E8EEF4; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
.cf-carte.glisse { cursor: grabbing; }
.cf-carte.tire { cursor: grabbing; }
.cf-carte-tuiles img { position: absolute; left: 0; top: 0; width: 256px; height: 256px; max-width: none; user-select: none; pointer-events: none; }
.cf-carte-svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.cf-carte-svg [data-h] { pointer-events: auto; }
.cf-carte-zone { fill: rgba(3,155,229,.15); stroke: #039BE5; stroke-width: 2.5; }
.cf-carte-hors circle { fill: #5A6178; opacity: .3; }
.cf-carte-communes circle { fill: #004B62; opacity: .75; }
.cf-carte-trait { stroke: #039BE5; stroke-width: 1.5; stroke-dasharray: 5 4; }
.cf-carte-km { font-family: var(--font-display); font-size: 13px; font-weight: 700; fill: #00729F; text-anchor: middle; paint-order: stroke; stroke: #fff; stroke-width: 4px; stroke-linejoin: round; }
.cf-carte-bord { fill: #fff; stroke: #039BE5; stroke-width: 3; cursor: ew-resize; filter: drop-shadow(0 2px 3px rgba(0,30,60,.35)); }
.cf-carte-centre { fill: #F7931E; stroke: #fff; stroke-width: 3; cursor: move; filter: drop-shadow(0 2px 3px rgba(0,30,60,.4)); }
.cf-carte-btns { position: absolute; top: 8px; right: 8px; display: grid; gap: 5px; }
.cf-carte-btns button { width: 32px; height: 32px; border: 0; border-radius: 9px; background: #fff; box-shadow: 0 3px 10px -2px rgba(0,30,60,.35); font-size: 17px; font-weight: 700; line-height: 1; color: #00729F; cursor: pointer; }
.cf-carte-btns button:hover { background: #E3F4FC; }
.cf-carte-bulle { position: absolute; pointer-events: none; transform: translate(-50%, calc(-100% - 10px)); padding: 4px 9px; border-radius: 8px; background: #0B2A3A; color: #fff; font-size: 12px; font-weight: 600; white-space: nowrap; }
.cf-carte-osm { position: absolute; left: 6px; bottom: 4px; padding: 1px 5px; border-radius: 4px; background: rgba(255,255,255,.85); font-size: 10px; color: #333; }
.cf-carte-pied { margin-top: 8px; }
.cf-carte-det summary { cursor: pointer; font-size: 13.5px; font-weight: 600; color: var(--text); }
.cf-carte-liste { display: flex; flex-wrap: wrap; gap: 5px 6px; margin-top: 8px; max-height: 170px; overflow: auto; }
.cf-carte-liste span { padding: 3px 9px; border-radius: 999px; background: #EEF4FA; font-size: 12px; }
.cf-carte-liste span.hors { background: #FEF1E2; }
.cf-carte-liste i { font-style: normal; color: var(--muted); margin-left: 5px; }
.cf-aide.att { color: #C2410C; }
.cf-chap { margin: -6px 0 16px 40px; font-size: 13.5px; color: var(--muted); }
.cf-note { font-size: 12.5px; color: var(--muted); }
.cf-capa-boite { container-type: inline-size; }
.cf-capa { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 26px; }
@container (max-width: 700px) { .cf-capa { grid-template-columns: minmax(0, 1fr); gap: 20px; } }
.cf-points { padding: 20px 22px; border-radius: 18px; background: #F5F8FC; }
.cf-points-tete { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
.cf-points-tete .cf-lbl { margin: 0; }
.cf-points-v { display: inline-flex; align-items: baseline; gap: 4px; font-size: 14px; color: var(--muted); }
.cf-points-v input { width: 64px; border: 0; background: transparent; box-shadow: none; text-align: right; font-family: var(--font-display); font-size: 30px; font-weight: 700; letter-spacing: -.02em; color: var(--text); padding: 0; }
.cf-points-v input:focus { outline: none; text-decoration: underline; text-decoration-color: #039BE5; }
.cf-plateau { display: grid; gap: 5px; margin: 16px 0 10px; container-type: inline-size; }
.cf-plateau .c { display: none; }
@container (max-width: 300px) { .cf-plateau .l { display: none; } .cf-plateau .c { display: inline; } }
.cf-plateau i { height: 30px; min-width: 0; overflow: hidden; border-radius: 9px; display: flex; align-items: center; justify-content: center; font-style: normal; font-size: 11.5px; font-weight: 700; color: #fff; white-space: nowrap; animation: cf-pop .4s both; }
.cf-plateau i.amo { background: #F7931E; }
.cf-plateau i.exp { background: #039BE5; }
.cf-plateau i.libre { background: #B3E1F7; color: #00729F; }
.cf-echelle { display: flex; justify-content: space-between; font-size: 12px; color: var(--muted); }
#cf-plateau-trop { margin-top: 10px; }
.cf-boite { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 18px; padding: 14px 16px; border-radius: 14px; background: #fff; }
.cf-boite .cf-lbl { margin: 0; }
.cf-boite-exp { display: block; margin-top: 10px; }
.cf-reste { font-family: var(--font-display); font-size: 19px; font-weight: 700; letter-spacing: -.02em; }
.cf-pas { display: inline-flex; align-items: center; gap: 10px; padding: 4px; border-radius: 12px; background: #fff; border: 1.5px solid #DDE3EC; flex: none; }
.cf-pas b { min-width: 22px; text-align: center; font-family: var(--font-display); font-size: 18px; font-weight: 700; }
.cf-pas button { width: 30px; height: 30px; border-radius: 9px; border: 0; background: #EEF2F8; color: var(--text); font-size: 17px; font-weight: 700; cursor: pointer; line-height: 1; }
.cf-pas button:hover { background: #FEF1E2; color: #C2410C; }
.cf-tuiles { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
.cf-tuile { padding: 14px 16px; border-radius: 14px; background: var(--m-clair); border-left: 5px solid var(--m); color: var(--m-encre); }
.cf-tuile b { display: block; font-family: var(--font-display); font-size: 24px; font-weight: 700; letter-spacing: -.02em; }
.cf-tuile span { font-size: 12.5px; }
.cf-annuel { margin-top: 12px; padding: 16px 18px; border-radius: 16px; background: linear-gradient(115deg, #004B62, #0092B8); color: #fff; }
.cf-annuel > div { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
.cf-annuel span { font-size: 12px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; opacity: .85; }
.cf-annuel b { font-family: var(--font-display); font-size: 22px; font-weight: 700; letter-spacing: -.02em; }
.cf-annuel .cf-conseil { margin-top: 6px; color: #FFD9A8; }
.cf-annuel .cf-conseil span { opacity: 1; }
.cf-annuel .cf-conseil b { font-size: 30px; }
.cf-an > .cf-lbl { display: block; }
/* Ce qui revient au cabinet, là où se tenait le champ de l'objectif retenu.
   Une valeur qui se lit, plus une valeur qui se saisit : pas de bordure de
   champ ni de curseur de texte, sinon on essaie d'écrire dedans. */
.cf-part { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; padding: 14px 16px; border: 1.5px solid #DDE3EC; border-radius: 12px; background: #fff; }
.cf-part b { font-family: var(--font-display); font-size: 26px; font-weight: 700; letter-spacing: -.02em; color: var(--text); }
.cf-part span { font-size: 13px; font-weight: 600; color: var(--muted); }
.cf-hyp { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 22px; }
.cf-hyp span { display: inline-flex; align-items: center; gap: 4px; padding: 7px 11px; border-radius: 10px; background: #F5F8FC; border: 1px dashed #C6D1DF; font-size: 12.5px; color: #3C4559; }
.cf-hyp span b { color: var(--text); }
.cf-pied { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 24px; padding-top: 18px; border-top: 1px solid var(--line); }
.cf-espace { flex: 1; }
.cf-ok { background: linear-gradient(115deg, var(--accent-ink, #004B62), #039BE5); border: 0; color: #fff; box-shadow: 0 10px 24px -12px rgba(3,155,229,.9); }
@media (prefers-reduced-motion: reduce) { .modal.cf, .modal.cf * { animation: none !important; transition: none !important; } }
@media screen and (max-width: 860px) {
  .cf-grille { grid-template-columns: minmax(0, 1fr); }
  .cf-apercu-corps { position: relative; padding: 20px 20px 18px; display: grid; grid-template-columns: 64px minmax(0, 1fr); column-gap: 14px; align-items: center; }
  .cf-sur { grid-column: 1 / -1; margin-bottom: 10px; }
  .cf-av { width: 64px; height: 64px; margin: 0; border-radius: 20px; font-size: 24px; grid-row: span 3; }
  .cf-apercu h2 { font-size: 20px; } .cf-sous { margin: 2px 0 6px; } .cf-etat { justify-self: start; }
  .cf-coord { display: none; }
  .cf-jauge { grid-column: 1 / -1; margin-top: 14px; }
  .cf-form { padding: 20px 18px; }
  .cf-g2, .cf-g3, .cf-g3-ind, .cf-capa { grid-template-columns: minmax(0, 1fr); }
  .cf-chap { margin-left: 0; }
  .cf-pied .cf-espace { display: none; }
}
</style>`;


export const btpChargesPage = {
  title: () => "BTP Expertise — Chargés d'affaires",
  render(root) {
    if (guard(root)) return {};
    const coquille = poser(root);
    let premierDessin = true;

    const draw = () => {
      // Qui voit quoi. La charge des autres sert à répartir les leads : c'est un geste
      // de direction. Un chargé d'affaires ne voit donc que SA ligne — mais il garde
      // l'écran, car c'est ici que vivent le barème de points, les règles de capacité
      // et sa grille de rémunération, qu'il a toute raison de consulter.
      const mien = scope.user?.id || null;
      const visibles = scope.isDirection ? fichesReseau() : fichesReseau().filter(f => f.profile_id === mien);

      // Une ligne par fiche du réseau, sa charge lue sur le compte CRM quand il existe.
      const lignes = visibles.map(f => {
        const charge = f.profile_id ? chargeDe(f.profile_id) : null;
        const max = f.points_max || CAPACITE_BTP.points;
        const amoMax = f.amo_max || CAPACITE_BTP.amoActives;
        return {
          f, charge, max, amoMax,
          points: charge ? charge.points : 0,
          sature: charge ? (charge.points >= max || charge.amo.length >= amoMax) : false,
        };
      });
      // Les utilisateurs du CRM rattachés à BTP qui n'ont pas encore de fiche : on les
      // montre plutôt que de les oublier, avec de quoi créer leur fiche d'un clic.
      const sansFiche = scope.isDirection
        ? chargesDAffaires().filter(u => !fichesReseau().some(f => f.profile_id === u.id))
        : [];

      // Les chiffres du bandeau, sur les fiches visibles (la sienne seule pour un
      // chargé d'affaires). Les fiches en sommeil ne comptent pas dans la capacité.
      const actives = lignes.filter(l => l.f.actif !== false);
      const avecCompte = actives.filter(l => l.charge);
      const ptsPris = avecCompte.reduce((t, l) => t + l.points, 0);
      const ptsMax = avecCompte.reduce((t, l) => t + l.max, 0);
      const amoPrises = avecCompte.reduce((t, l) => t + l.charge.amo.length, 0);
      const amoMax = avecCompte.reduce((t, l) => t + l.amoMax, 0);
      const caReseau = avecCompte.reduce((t, l) => t + (l.charge.ca || 0), 0);
      // Même source que la carte du membre : le conseillé calculé, plus
      // l'objectif saisi. La population ne change pas (les fiches actives),
      // pour qu'un seul des deux paramètres bouge à la fois.
      const objReseau = actives.reduce((t, l) =>
        t + projectionCapacite(Number(l.f.points_max) || 0, Number(l.f.amo_max) || 0).conseille, 0);
      const dispo = actives.filter(l => !l.sature).length;
      const annee = String(new Date().getFullYear());
      const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
      const vueRegardee = (scope.vueBtp && scope.vueBtp !== 'direction')
        ? (db.byId('profiles', scope.vueBtp)?.full_name || 'ce membre de l’équipe') : '';
      const tuile = ({ label, valeur, sous, puce }) => `
        <div class="bd-tuile">
          <span class="bd-tuile-lbl"><i style="background:${puce}"></i>${esc(label)}</span>
          <b>${esc(String(valeur))}</b>
          <span class="bd-tuile-sous">${esc(sous)}</span>
        </div>`;

      // ⚠ MÊME BANDEAU QUE LE TABLEAU DE BORD (08/12/2026, Élodie : « la A mais avec
      // les encadrés des membres de l'équipe de la C »). Une carte par personne,
      // puis les barèmes, les règles en tuiles, la rémunération avec simulateur, la
      // fiche métier repliée. Styles : STYLE_ACCUEIL_BTP + STYLE_CHARGES_BTP.
      root.innerHTML = cadre('#/btp/charges', "Chargés d'affaires", `${STYLE_ACCUEIL_BTP}${STYLE_CHARGES_BTP}
        <div class="bd ca${premierDessin ? ' bd-anim' : ''}">
          <section class="bd-bandeau">
            <i class="bd-halo bd-halo-1" aria-hidden="true"></i><i class="bd-halo bd-halo-2" aria-hidden="true"></i>
            <div class="bd-entete">
              <div>
                <p class="bd-sur">BTP Expertise</p>
                <h1>Chargés d'affaires</h1>
                ${vueRegardee ? `<p class="bd-vue-note">Vous regardez l’espace comme ${esc(vueRegardee)} : chiffres et missions sont les siens, vos droits ne changent pas.</p>` : ''}
              </div>
              <div class="bd-cmd">${selecteurVueBtp()}<span class="bd-date">${esc(new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</span>
                ${scope.isDirection ? `<button type="button" class="ca-nouveau" id="ca-new">+ Chargé d'affaires</button>` : ''}</div>
            </div>
            <div class="bd-tuiles">
              ${tuile({ label: scope.isDirection ? 'Chargés actifs' : 'Ma fiche', valeur: actives.length,
                sous: scope.isDirection ? `${dispo} disponible${dispo > 1 ? 's' : ''}${sansFiche.length ? ` · ${sansFiche.length} sans fiche` : ''}` : (actives.length ? 'active' : 'pas encore créée'), puce: '#7FE0FF' })}
              ${tuile({ label: 'Capacité utilisée', valeur: `${ptsPris} / ${ptsMax} pts`, sous: `${ptsMax ? Math.round((ptsPris / ptsMax) * 100) : 0} % ${scope.isDirection ? 'du réseau occupé' : 'de votre capacité'}`, puce: '#34D399' })}
              ${tuile({ label: 'AMO actives', valeur: `${amoPrises} / ${amoMax}`, sous: `${CAPACITE_BTP.amoActives} au plus par personne`, puce: couleurMission('amo').couleur })}
              ${tuile({ label: `CA produit ${annee}`, valeur: eur(caReseau), sous: objReseau ? `objectif ${eur(objReseau)}` : 'missions engagées cette année', puce: '#FFFFFF' })}
            </div>
          </section>

          <div class="bd-corps">
            <div class="ca-equipe">
              ${lignes.map(l => carteMembre(l)).join('')}
              ${scope.isDirection ? `<div class="ca-ajout">
                <button type="button" class="ca-ajout-btn" data-nouveau="1"><span>+</span><b>Ajouter un chargé d'affaires</b></button>
                ${sansFiche.length ? `<p class="muted small">Déjà sur le CRM, sans fiche :</p>
                  <div class="ca-ajout-liste">${sansFiche.map(u => `<button type="button" class="ca-mini" data-creer="${u.id}">+ ${esc(u.full_name)}</button>`).join('')}</div>`
                  : '<p class="muted small">Une personne peut figurer ici avant d’avoir un compte CRM.</p>'}
              </div>` : (lignes.length ? '' : `<div class="card bd-carte"><div class="empty">Votre fiche de réseau n'a pas encore été créée : la direction la pose depuis cet écran. Le barème et la grille de rémunération ci-dessous restent valables.</div></div>`)}
            </div>

            <div class="bd-duo">${['expertise', 'amo'].map(m => tableauPoints(m)).join('')}</div>

            <section class="ca-regles">${[
              [String(CAPACITE_BTP.points), 'points par défaut', 'structurels, ajustables fiche par fiche'],
              [String(CAPACITE_BTP.amoActives), 'AMO actives', 'au maximum en même temps'],
              ['⟳', 'Expertise', 'ses points se libèrent à la clôture'],
              ['⏳', 'AMO', 'elle occupe la capacité longtemps'],
              ['🔗', 'Compte CRM', 'sans lui, pas de charge calculée'],
            ].map(([a, b, c]) => `<div class="card bd-carte"><span class="ca-regle-v">${a}</span><b>${esc(b)}</b><span class="muted small">${esc(c)}</span></div>`).join('')}</section>
            <p class="muted small ca-regle-note">La <b>charge structurelle</b> est la responsabilité totale du portefeuille ; la charge du moment peut être moindre.</p>

            ${modeleRemuneration()}
            ${ficheMetier()}
          </div>
        </div>`);
      premierDessin = false;

      lierAffaires(root, draw);
      lierSimulateur(root);
      lierCurseurRemuneration(root, draw);
      root.querySelectorAll('#ca-new, [data-nouveau]').forEach(b => b.onclick = () => ficheCharge(null, draw));
      root.querySelectorAll('[data-tarifs]').forEach(b => b.onclick = () => editeurTarifs(draw));
      root.querySelectorAll('[data-fiche-ca]').forEach(b => b.onclick = () => ficheCharge(db.byId(TABLE_CHARGES, b.dataset.ficheCa), draw));
      // Fiche pré-remplie depuis un compte du CRM : pas d'id, donc une création.
      root.querySelectorAll('[data-creer]').forEach(b => b.onclick = () => {
        const u = db.byId('profiles', b.dataset.creer);
        ficheCharge({ nom: u.full_name, email: u.email, profile_id: u.id, actif: true }, draw);
      });
      // « Ses missions » : la page Missions, regardée comme cette personne — le même
      // geste que le sélecteur de vue, en un clic depuis sa carte.
      root.querySelectorAll('[data-ses-missions]').forEach(b => b.onclick = () => {
        scope.poserVueBtp(b.dataset.sesMissions);
        location.hash = HASH_MISSIONS;
      });
    };

    draw();
    return { refresh: draw, destroy: coquille.retirer };
  },
};

// Le barème d'un métier : une pastille par niveau, à la taille de ce qu'il pèse.
// Un tableau par métier plutôt qu'un seul mélange : on cherche « combien pèse une
// AMO étendue », pas « quel est le barème général ».
function tableauPoints(mission) {
  const c = couleurMission(mission);
  const lignes = NIVEAUX_BTP.filter(n => n.mission === mission);
  return `<section class="card bd-carte ca-bareme" style="${teinteMission(mission)}">
    <div class="bd-tete"><i class="bd-puce"></i><h2>Barème ${esc(c.label)}</h2>
      ${scope.isDirection ? '<button type="button" class="ca-tarifs" data-tarifs="1">Modifier les tarifs</button>' : ''}
      <a class="bd-lien" href="${MISSIONS[mission].hash}">Voir les missions →</a></div>
    ${lignes.map(n => `<div class="ca-niveau">
      <span class="ca-pts">${n.points}</span>
      <div><b>${esc(n.label.replace(/^(Expertise|AMO) ?/, '')) || esc(n.label)}</b><span>${esc(n.contenu)}</span></div>
      <em>${esc(n.tarif)}</em>
    </div>`).join('')}
    <p class="muted small ca-bareme-pied">${mission === 'amo'
      ? `Honoraires : ${esc(HONORAIRES_AMO.taux)}, minimum ${eur(HONORAIRES_AMO.minimum)} HT.`
      : 'Les points se libèrent à la clôture de la mission.'}</p>
  </section>`;
}

// ⚠ L'ÉDITEUR DE LA GRILLE TARIFAIRE (08/12/2026, Élodie : « avoir la main pour
// modifier les tarifs directement depuis cet écran et que ça mette
// automatiquement à jour la fiche projet »). Il n'écrit qu'une ligne de
// `settings` ; `tarifs-btp.js` la réapplique aux objets que la fiche projet, le
// calculateur AMO et ces barèmes lisent déjà. Seuls les montants et les taux se
// changent : les tranches portent des libellés écrits, voir `tarifs-btp.js`.
function editeurTarifs(apres) {
  const g = grilleTarifsBtp();
  const D = GRILLE_DEFAUT;
  const T = TARIFS_EXPERTISE;
  const NOMS = { exp_preachat: 'Pré-achat', exp_reception: 'Réception de travaux', exp_desordres: 'Désordres & malfaçons' };
  const nonDevis = (seuils) => seuils.filter(x => !x.devis);
  const devis = (seuils) => seuils.find(x => x.devis)?.libelle;
  const champ = (cle, libelle, valeur, defaut, unite = '€') => `<label class="tf-ligne">
      <span>${esc(libelle)}</span>
      <span class="tf-saisie"><input type="number" min="0" step="1" inputmode="decimal" data-tf="${cle}" value="${valeur}"><i>${unite}</i></span>
      <small class="${valeur !== defaut ? 'tf-change' : ''}" data-tf-defaut="${cle}">${valeur !== defaut ? `origine ${esc(String(defaut))} ${unite}` : ''}</small>
    </label>`;
  const bloc = (titre, corps, pied = '') => `<section class="tf-bloc"><h3>${esc(titre)}</h3>${corps}${pied ? `<p class="tf-pied">${esc(pied)}</p>` : ''}</section>`;
  const tranches = (cle, seuils) => nonDevis(seuils).map((x, i) => champ(`${cle}.${i}`, x.libelle, g[cle][i], D[cle][i])).join('');
  const sp = T.specifique;

  const m = openModal('Grille tarifaire — BTP Expertise', `
    <style>
      .tf { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
      .tf-bloc { border: 1px solid var(--line); border-radius: 14px; padding: 12px 14px; }
      .tf-bloc h3 { margin: 0 0 6px; font-size: 13px; text-transform: none; letter-spacing: 0; color: var(--text); }
      .tf-ligne { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; align-items: center; padding: 5px 0; }
      .tf-ligne > span:first-child { font-size: 13px; }
      .tf-saisie { display: inline-flex; align-items: center; gap: 6px; }
      .tf-saisie input { width: 92px; text-align: right; }
      .tf-saisie i { font-style: normal; color: var(--muted); font-size: 12px; width: 30px; }
      .tf-ligne small { grid-column: 1 / -1; font-size: 11px; color: var(--muted); }
      .tf-ligne small:empty { display: none; }
      .tf-ligne small.tf-change { color: #C2410C; }
      .tf-pied { margin: 6px 0 0; font-size: 11.5px; color: var(--muted); }
      .tf-titre { grid-column: 1 / -1; margin: 6px 0 -4px; font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
      .tf-titre.exp { color: #00729F; } .tf-titre.amo { color: #C2410C; }
      .tf-actions { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-top: 16px; }
      .tf-actions .tf-origine { margin-right: auto; }
    </style>
    <p class="muted small">Les nouveaux prix s'appliquent tout de suite aux fiches projet et au calculateur, pour toute l'équipe.
      Les fiches déjà enregistrées gardent le montant qu'elles portent. Les tranches (m², km, montants) ne changent pas : seuls les prix se modifient.</p>
    <div class="tf">
      <p class="tf-titre exp">Expertise — tarifs TTC</p>
      ${bloc('Tarif de base', Object.keys(T.base).map(k => champ(`base.${k}`, NOMS[k] || k, g.base[k], D.base[k])).join(''))}
      ${bloc('Supplément surface', tranches('surface', T.surface), `${devis(T.surface)} : sur devis.`)}
      ${bloc('Supplément déplacement (aller simple)', tranches('deplacement', T.deplacement), `${devis(T.deplacement)} : sur devis.`)}
      ${bloc('Pré-achat : type de bien', Object.keys(g.bien).map(k => champ(`bien.${k}`, k, g.bien[k], D.bien[k])).join('')
        + champ('analyse', 'Analyse documentaire importante', g.analyse, D.analyse), `${sp.exp_preachat.valeurs.filter(v => v.devis).map(v => v.est).join(', ')} : sur devis. L'analyse documentaire vaut pour les trois expertises.`)}
      ${bloc('Réception : montant des travaux', tranches('travaux', sp.exp_reception.seuils), `${devis(sp.exp_reception.seuils)} : sur devis.`)}
      ${bloc('Désordres : nombre de désordres', tranches('desordres', sp.exp_desordres.seuils), `${devis(sp.exp_desordres.seuils)} : sur devis.`)}
      <p class="tf-titre amo">AMO — honoraires</p>
      ${bloc('Taux par palier de score', MATRICE_AMO.paliers.map((p, i) => champ(`amo.taux.${i}`, `Score ${p.min} à ${p.max}`, g.amo.taux[i], D.amo.taux[i], '%')).join(''),
        'Le taux suggéré par la matrice ; la fourchette affichée aux clients en découle.')}
      ${bloc("Minimum d'honoraires", champ('amo.minimum', 'Minimum HT', g.amo.minimum, D.amo.minimum), 'Sous ce montant, la fiche le signale sans forcer le calcul.')}
      <p class="tf-titre">Capacité — hypothèses</p>
      ${bloc('Une expertise', champ('capacite.exp_semaines', 'De la commande au rapport', g.capacite.exp_semaines, D.capacite.exp_semaines, 'sem.')
        + champ('capacite.exp_points', 'Points occupés', g.capacite.exp_points, D.capacite.exp_points, 'pts')
        + champ('capacite.exp_panier', 'Panier moyen HT', g.capacite.exp_panier, D.capacite.exp_panier))}
      ${bloc('Une AMO', champ('capacite.amo_mois', 'Durée', g.capacite.amo_mois, D.capacite.amo_mois, 'mois')
        + champ('capacite.amo_points', 'Points occupés', g.capacite.amo_points, D.capacite.amo_points, 'pts')
        + champ('capacite.amo_honoraires', 'Honoraires moyens HT', g.capacite.amo_honoraires, D.capacite.amo_honoraires))}
      ${bloc('Remplissage', champ('capacite.remplissage', 'Part de la capacité visée', g.capacite.remplissage, D.capacite.remplissage, '%'),
        "Sert à la partie 4 des fiches chargé d'affaires : capacité annuelle et objectif conseillé. À remplacer par les délais réels dès les premiers dossiers clôturés.")}
    </div>
    <div class="tf-actions">
      <button class="btn ghost tf-origine" id="tf-origine" type="button">Revenir aux tarifs d'origine</button>
      <button class="btn ghost" data-close type="button">Annuler</button>
      <button class="btn" id="tf-ok" type="button">Enregistrer</button>
    </div>`);

  // Relit la saisie dans la forme de la grille : `base.exp_preachat`, `surface.1`…
  const lire = () => {
    const out = JSON.parse(JSON.stringify(g));
    let vide = null;
    m.querySelectorAll('[data-tf]').forEach(el => {
      const v = el.value.trim() === '' ? NaN : Number(el.value.replace(',', '.'));
      if (!Number.isFinite(v) || v < 0) vide = vide || el;
      // Durées, points et remplissage divisent le calcul de capacité : jamais zéro.
      if (/^capacite\.(exp_semaines|exp_points|amo_mois|amo_points|remplissage)$/.test(el.dataset.tf) && !(v > 0)) vide = vide || el;
      if (el.dataset.tf === 'capacite.remplissage' && v > 100) vide = vide || el;
      const chemin = el.dataset.tf.split('.');
      let o = out;
      while (chemin.length > 1) o = o[chemin.shift()];
      o[chemin[0]] = v;
    });
    return { grille: out, vide };
  };
  const defautDe = (cle) => cle.split('.').reduce((o, k) => o?.[k], D);
  m.querySelectorAll('[data-tf]').forEach(el => el.oninput = () => {
    const d = defautDe(el.dataset.tf);
    const note = m.querySelector(`[data-tf-defaut="${el.dataset.tf}"]`);
    const change = Number(el.value) !== d;
    note.textContent = change ? `origine ${d} ${el.nextElementSibling?.textContent || ''}` : '';
    note.classList.toggle('tf-change', change);
  });
  m.querySelector('#tf-origine').onclick = () => {
    m.querySelectorAll('[data-tf]').forEach(el => { el.value = defautDe(el.dataset.tf); el.oninput(); });
  };
  m.querySelector('#tf-ok').onclick = async () => {
    const { grille, vide } = lire();
    if (vide) { vide.focus(); toast('Une valeur est vide, négative ou hors limite', 'warn'); return; }
    const b = m.querySelector('#tf-ok');
    b.disabled = true;
    try {
      await enregistrerTarifsBtp(grille);
      closeModal();
      toast('Grille tarifaire enregistrée');
      apres?.();
    } catch (e) {
      b.disabled = false;
      toast(`Enregistrement refusé : ${e.message || e}`, 'err');
    }
  };
}

// La carte d'un membre du réseau : qui, ce qu'il porte, ce qu'il produit, et ses
// missions en étiquettes cliquables (elles ouvrent l'affaire).
function carteMembre({ f, charge, max, amoMax, points, sature }) {
  const pct = (v) => (max ? Math.min(100, (v / max) * 100) : 0);
  // ⚠ LE REPÈRE N'EST PLUS SAISI, IL EST CALCULÉ (09/12/2026). L'objectif
  // retenu a été retiré de la fiche ; le CA réel se compare maintenant au
  // conseillé, 70 % de la capacité, qui suit les points tout seul. Plus rien
  // à tenir à jour à la main, donc plus de repère oublié à l'ancienne valeur.
  const objectif = projectionCapacite(Number(f.points_max) || 0, Number(f.amo_max) || 0).conseille;
  const cExp = couleurMission('expertise');
  const cAmo = couleurMission('amo');
  const initiales = String(f.nom || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase();
  const etat = f.actif === false ? ['sommeil', 'En sommeil'] : sature ? ['sature', 'Saturé'] : ['dispo', 'Disponible'];
  return `<section class="card bd-carte ca-membre${f.actif === false ? ' en-sommeil' : ''}">
    <div class="ca-membre-tete">
      <span class="ca-av">${esc(initiales)}</span>
      <div class="ca-membre-id"><h3>${esc(f.nom)}</h3><span>${esc([f.statut || '—', f.ville, f.email].filter(Boolean).join(' · '))}</span>
        ${etatAssurance(f.assurance_echeance).court ? `<em class="ca-assurance ${etatAssurance(f.assurance_echeance).cls}">🛡 ${esc(etatAssurance(f.assurance_echeance).court)}</em>` : ''}</div>
      <span class="ca-etat ${etat[0]}"><i></i>${etat[1]}</span>
    </div>
    <div class="ca-membre-corps">
      ${joindre(f)}
      ${charge ? `
        <div class="ca-charge"><span class="muted small">Charge structurelle</span>
          <b>${points}<small> / ${max} pts</small></b></div>
        <div class="bd-jauge ca-jauge">
          <i style="width:${pct(charge.ptsExpertise)}%;background:${cExp.couleur}" title="Expertise : ${charge.ptsExpertise} pts"></i>
          <i style="width:${pct(charge.ptsAmo)}%;background:${cAmo.couleur}" title="AMO : ${charge.ptsAmo} pts"></i>
        </div>
        ${charge.sansNiveau ? `<p class="ca-alerte" title="Elles ne pèsent aucun point tant que le niveau n'est pas renseigné">${pluriel(charge.sansNiveau, 'mission')} sans niveau</p>` : ''}
        <div class="ca-cases">
          <div class="exp" style="${teinteMission('expertise')}"><span>Expertise</span><b>${charge.expertises}</b><em>${charge.ptsExpertise} pts</em></div>
          <div class="amo${charge.amo.length >= amoMax ? ' plein' : ''}" style="${teinteMission('amo')}"><span>AMO</span><b>${charge.amo.length}<small>/${amoMax}</small></b><em>${charge.ptsAmo} pts</em></div>
          <div class="ca"><span>CA ${new Date().getFullYear()}</span><b>${charge.ca ? eur(charge.ca) : '—'}</b><em>${objectif ? 'sur ' + eur(objectif) : 'sans objectif'}</em></div>
        </div>
        ${charge.siennes.length ? `<div class="ca-missions">${charge.siennes.map(d => {
          const n = niveauDe(d);
          return `<button type="button" class="ca-mission" style="${teinteMission(missionDe(d))}" data-deal="${d.id}" title="${esc(d.title)}">
            <i></i><span>${esc(d.title)}</span><em>${n ? n.points + ' pt' + (n.points > 1 ? 's' : '') : 'sans niveau'}</em></button>`;
        }).join('')}</div>` : '<p class="muted small">Aucune mission en cours.</p>'}
        ${blocVisites(charge.siennes)}
        ${blocBilan(f.profile_id)}`
      : `<p class="ca-alerte">Pas de compte CRM relié : sa charge n'est pas calculée.</p>`}
      ${scope.isDirection ? `<div class="ca-actions">
        <button type="button" class="ca-mini" data-fiche-ca="${f.id}">✎ Modifier la fiche</button>
        ${f.profile_id ? `<button type="button" class="ca-mini" data-ses-missions="${esc(f.profile_id)}">Voir ses missions →</button>` : ''}
      </div>` : ''}
    </div>
  </section>`;
}
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

// ⚠ CE QUI MANQUAIT À LA CARTE (15/12/2026, Élodie, points 1 et 2 de ma liste) :
// ses prochaines visites, et le joindre en un geste. La date est celle de la
// fiche projet (`fields.date_visite`), la seule que le chargé saisit ; les
// visites passées n'y figurent pas, la carte dit ce qui vient.
const jourCourt = (iso) => {
  const t = new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
function blocVisites(siennes) {
  const auj = new Date(); const ajd = `${auj.getFullYear()}-${String(auj.getMonth() + 1).padStart(2, '0')}-${String(auj.getDate()).padStart(2, '0')}`;
  const a = siennes
    .map(d => ({ d, j: String(d.fields?.date_visite || '').slice(0, 10) }))
    .filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x.j) && x.j >= ajd)
    .sort((x, y) => x.j.localeCompare(y.j));
  const sansDate = siennes.filter(d => !/^\d{4}-\d{2}-\d{2}$/.test(String(d.fields?.date_visite || '').slice(0, 10))).length;
  return `<div class="ca-visites">
    <span class="ca-visites-t">Prochaines visites</span>
    ${a.length ? a.slice(0, 3).map(({ d, j }) => `<button type="button" class="ca-visite${j === ajd ? ' auj' : ''}" data-deal="${d.id}" title="${esc(d.title)}">
        <b>${j === ajd ? 'Aujourd’hui' : esc(jourCourt(j))}</b><span>${esc(d.title)}</span></button>`).join('')
      + (a.length > 3 ? `<span class="muted small">et ${a.length - 3} autre${a.length - 3 > 1 ? 's' : ''}</span>` : '')
      : '<span class="muted small">Aucune visite datée à venir.</span>'}
    ${sansDate ? `<span class="ca-visites-sans">${pluriel(sansDate, 'mission')} sans date de visite</span>` : ''}
  </div>`;
}
// ⚠ LE BILAN DE L'ANNÉE (15/12/2026, Élodie) : ce que le chargé a FAIT cette
// année, à côté de la charge qui dit ce qu'il PORTE aujourd'hui. Trois mesures,
// chacune datée par son propre événement :
//   - reçues    : missions créées cette année (`created_at`) ;
//   - terminées : missions gagnées cette année (`won_at`, à défaut la date du
//                 dernier changement d'étape), Expertise et AMO séparées ;
//   - encaissé  : montant HT des missions payées cette année (`paiement_date`,
//                 la même date que l'écran Facturation).
function blocBilan(userId) {
  const annee = String(new Date().getFullYear());
  const siennes = deals().filter(d => d.owner_id === userId);
  const recues = siennes.filter(d => String(d.created_at || '').startsWith(annee)).length;
  const finies = siennes.filter(d => d.status === 'won' && String(d.won_at || d.stage_changed_at || '').startsWith(annee));
  const exp = finies.filter(d => missionDe(d) === 'expertise').length;
  const amo = finies.filter(d => missionDe(d) === 'amo').length;
  const encaisse = sommeMontants(siennes.filter(d => d.status !== 'lost' && champ(d, 'paiement_date').startsWith(annee)));
  return `<div class="ca-bilan">
    <span class="ca-visites-t">Bilan ${annee}</span>
    <div class="ca-bilan-l">
      <div><b>${recues}</b><span>reçue${recues > 1 ? 's' : ''}</span></div>
      <div><b>${finies.length}</b><span>terminée${finies.length > 1 ? 's' : ''}</span><em>${exp} exp. · ${amo} AMO</em></div>
      <div><b>${encaisse ? eur(encaisse) : '—'}</b><span>encaissé HT</span></div>
    </div>
  </div>`;
}
function joindre(f) {
  const tel = String(f.telephone || '').replace(/[^\d+]/g, '');
  if (!tel && !f.email) return '';
  return `<div class="ca-joindre">
    ${tel ? `<a class="ca-mini ca-appel" href="tel:${esc(tel)}">☎ Appeler · ${esc(f.telephone)}</a>` : ''}
    ${f.email ? `<a class="ca-mini" href="mailto:${esc(f.email)}">✉ Mail</a>` : ''}
  </div>`;
}

// ⚠ STYLES DE L'ÉCRAN, ICI ET PAS DANS css/app.css (feuille travaillée en
// parallèle). Préfixe `ca-` ; le bandeau et les cartes viennent de STYLE_ACCUEIL_BTP.
export const STYLE_CHARGES_BTP = `<style>
.ca-nouveau { padding: 9px 16px; border-radius: 999px; border: 0; background: #fff; color: var(--accent-ink, #004B62); font-weight: 700; font-size: 13px; cursor: pointer; }
.ca-nouveau:hover { background: #E3F4FC; }
.ca .bd-tuile { cursor: default; }
/* ⚠ BANDEAU COMPACT (08/12/2026, Élodie : « ça ressemble un peu trop à l'écran
   tableau de bord, diminue la hauteur du bandeau »). Même dégradé, mais titre
   plus petit et chiffres en bandes basses : la valeur à gauche, le libellé à
   droite, au lieu des grandes tuiles du tableau de bord. */
.ca .bd-bandeau { padding: 20px 28px 54px; }
.ca .bd-entete { margin-bottom: 14px; align-items: center; }
.ca .bd-sur { margin-bottom: 2px; font-size: 11.5px; }
.ca .bd-entete h1 { font-size: 28px; }
.ca .bd-tuiles { gap: 10px; }
.ca .bd-tuile { display: grid; grid-template-columns: auto minmax(0, 1fr); grid-template-areas: "v l" "v s"; column-gap: 12px; row-gap: 1px; align-items: center; padding: 9px 14px; border-radius: 14px; }
.ca .bd-tuile:hover { transform: none; }
.ca .bd-tuile b { grid-area: v; margin: 0; font-size: 24px; }
.ca .bd-tuile-lbl { grid-area: l; font-size: 10.5px; }
.ca .bd-tuile-sous { grid-area: s; font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ca .bd-corps { margin-top: -34px; }
.ca-equipe { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 18px; }
.ca-membre { padding: 0; overflow: hidden; display: flex; flex-direction: column; }
.ca-membre.en-sommeil { opacity: .7; }
.ca-membre-tete { display: flex; align-items: center; gap: 14px; padding: 18px 20px; background: linear-gradient(135deg, #E3F4FC, #FEF1E2); }
.ca-av { width: 54px; height: 54px; flex: none; border-radius: 50%; display: grid; place-items: center; background: var(--accent-ink, #004B62); color: #7FE0FF; font-family: var(--font-display); font-weight: 700; font-size: 18px; box-shadow: 0 0 0 4px #fff; }
.ca-membre-id { min-width: 0; flex: 1; }
.ca .ca-membre-id h3 { margin: 0; font-size: 18px; font-family: var(--font-display); text-transform: none; letter-spacing: -.01em; color: var(--text); line-height: 1.2; }
.ca-assurance { display: inline-block; margin-top: 4px; padding: 2px 8px; border-radius: 999px; font-size: 11.5px; font-style: normal; font-weight: 700; }
.ca-assurance.att { background: #FEF1E2; color: #C2410C; } .ca-assurance.rouge { background: #FDECEA; color: #B42318; }
.ca-membre-id span { display: block; font-size: 12.5px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ca-etat { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; white-space: nowrap; }
.ca-etat i { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.ca-etat.dispo { background: #E3F6EE; color: #0E7A55; } .ca-etat.dispo i { animation: ca-pouls 2s infinite; }
.ca-etat.sature { background: var(--red-soft); color: var(--red); }
.ca-etat.sommeil { background: var(--card-2); color: var(--muted); }
.ca-membre-corps { padding: 16px 20px 18px; display: flex; flex-direction: column; gap: 10px; flex: 1; }
.ca-charge { display: flex; justify-content: space-between; align-items: baseline; }
.ca-charge b { font-family: var(--font-display); font-size: 24px; } .ca-charge small { font-size: 14px; color: var(--muted); font-weight: 600; }
.ca-jauge { height: 12px; margin: 0; }
.ca-alerte { margin: 0; font-size: 12.5px; font-weight: 600; color: var(--amber); }
.ca-cases { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.ca-cases > div { padding: 10px 12px; border-radius: 14px; display: flex; flex-direction: column; min-width: 0; }
.ca-cases .exp, .ca-cases .amo { background: var(--m-clair); color: var(--m-encre); }
.ca-cases .amo.plein { box-shadow: inset 0 0 0 1.5px var(--m); }
.ca-cases .ca { background: #E3F6EE; color: #0E7A55; }
.ca-cases span { font-size: 12px; font-weight: 700; }
.ca-cases b { font-family: var(--font-display); font-size: 22px; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ca-cases .ca b { font-size: 17px; }
.ca-cases small { font-size: 13px; } .ca-cases em { font-style: normal; font-size: 11.5px; opacity: .85; }
.ca-missions { display: flex; flex-wrap: wrap; gap: 6px; }
.ca-mission { display: inline-flex; align-items: center; gap: 7px; max-width: 100%; padding: 5px 9px; border-radius: 10px; border: 1px solid color-mix(in srgb, var(--m) 30%, transparent); background: var(--m-clair); color: var(--m-encre); font-size: 12px; font-weight: 600; cursor: pointer; }
.ca-mission i { width: 7px; height: 7px; border-radius: 50%; background: var(--m); flex: none; }
.ca-mission span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ca-mission em { font-style: normal; font-weight: 700; opacity: .8; white-space: nowrap; }
.ca-mission:hover { border-color: var(--m); }
.ca-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; padding-top: 6px; }
.ca-joindre { display: flex; flex-wrap: wrap; gap: 8px; }
.ca-joindre .ca-mini { text-decoration: none; display: inline-flex; align-items: center; gap: 6px; }
.ca-visites { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 14px; background: #F3F7FB; }
.ca-visites-t { font-size: 11.5px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); }
.ca-visite { display: flex; align-items: baseline; gap: 10px; padding: 6px 8px; border: 0; border-radius: 9px; background: var(--card); text-align: left; cursor: pointer; font-size: 13px; color: var(--text); min-width: 0; }
.ca-visite b { flex: none; min-width: 88px; color: var(--accent-ink, #004B62); }
.ca-visite span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ca-visite.auj b { color: #C2410C; }
.ca-visite:hover { box-shadow: 0 0 0 1px var(--accent-ink, #004B62) inset; }
.ca-visites-sans { font-size: 12px; font-weight: 600; color: #B45309; }
.mi-relances { border-left: 4px solid #F59E0B; }
.mi-relances .card-head { flex-wrap: wrap; gap: 4px 12px; }
.mi-relances-n { display: inline-grid; place-items: center; min-width: 24px; height: 24px; padding: 0 7px; margin-left: 6px; border-radius: 99px; background: #FEF1E2; color: #B45309; font-size: 13px; vertical-align: 2px; }
.mi-relances-l { display: flex; flex-direction: column; }
.mi-relance { display: flex; align-items: center; gap: 14px; padding: 10px 2px; border-top: 1px solid #EEF1F5; flex-wrap: wrap; }
.mi-relance-nom { flex: 1 1 240px; min-width: 0; border: 0; background: none; padding: 0; text-align: left; cursor: pointer; }
.mi-relance-nom b { display: block; font-size: 14px; color: #262C42; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mi-relance-nom span { font-size: 12.5px; color: var(--muted); }
.mi-relance-nom:hover b { text-decoration: underline; }
.mi-relance-j { display: flex; flex-direction: column; font-size: 12px; color: var(--muted); min-width: 150px; }
.mi-relance-j b { font-family: var(--font-display); font-size: 17px; color: #B45309; }
.ca-bilan { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 14px; border: 1px solid #E6ECF3; }
.ca-bilan-l { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.ca-bilan-l div { min-width: 0; display: flex; flex-direction: column; }
.ca-bilan-l b { font-family: var(--font-display); font-size: 19px; line-height: 1.15; color: #262C42; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ca-bilan-l span { font-size: 12px; font-weight: 600; color: var(--muted); }
.ca-bilan-l em { font-style: normal; font-size: 11.5px; color: #9AA3B2; }
.ca-mini { padding: 7px 12px; border-radius: 10px; border: 1px solid var(--line-strong); background: var(--card); color: var(--accent-ink, #004B62); font-weight: 600; font-size: 12.5px; cursor: pointer; }
.ca-mini:hover { border-color: var(--accent-ink, #004B62); }
.ca-ajout { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 22px; min-height: 260px; border: 2px dashed #C9D6E3; border-radius: 20px; text-align: center; }
.ca-ajout p { margin: 0; }
.ca-ajout-btn { display: flex; flex-direction: column; align-items: center; gap: 10px; border: 0; background: none; color: var(--accent-ink, #004B62); cursor: pointer; font-size: 15px; }
.ca-ajout-btn span { width: 56px; height: 56px; border-radius: 50%; background: #E3F4FC; display: grid; place-items: center; font-size: 28px; transition: transform .25s; }
.ca-ajout-btn:hover span { transform: scale(1.1) rotate(90deg); }
.ca-ajout-liste { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
.ca-bareme .bd-tete { margin-bottom: 6px; }
.ca-niveau { display: grid; grid-template-columns: 46px minmax(0, 1fr) auto; gap: 14px; align-items: center; padding: 12px 0; border-top: 1px solid var(--line); }
.ca-pts { width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; background: var(--m); color: #fff; font-family: var(--font-display); font-size: 20px; font-weight: 700; }
.ca-niveau b { display: block; font-size: 14px; } .ca-niveau b::first-letter { text-transform: uppercase; }
.ca-niveau div > span { font-size: 12.5px; color: var(--muted); }
.ca-niveau em { font-style: normal; font-size: 12.5px; font-weight: 700; color: var(--m-encre); white-space: nowrap; }
.ca-bareme-pied { margin: 8px 0 0; }
.ca-tarifs { margin-left: auto; padding: 6px 12px; border-radius: 999px; border: 1px solid var(--m); background: #fff; color: var(--m-encre, var(--text)); font-weight: 700; font-size: 12px; cursor: pointer; }
.ca-tarifs:hover { background: var(--m-clair, #F4F6F8); }
.ca-tarifs + .bd-lien { margin-left: 12px; }
.ca-regles { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 14px; }
.ca-regles .bd-carte { padding: 16px 18px; display: flex; flex-direction: column; gap: 2px; }
.ca-regle-v { font-family: var(--font-display); font-size: 26px; font-weight: 700; color: var(--accent-ink, #004B62); }
.ca-regle-note { margin: -6px 4px 0; }
.ca-sous { margin: 0 0 14px; color: var(--muted); font-size: 13.5px; }
.ca-cles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; margin-bottom: 16px; }
/* Une seule clé : elle prend toute la largeur au lieu de laisser une colonne
   vide à côté d'elle. */
.ca-cles.est-une { grid-template-columns: minmax(0, 1fr); }
.ca-cle-t { font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
.ca-split { display: flex; height: 46px; border-radius: 14px; overflow: hidden; margin-top: 10px; background: var(--card-2); }
.ca-split i { display: flex; align-items: center; padding: 0 14px; font-style: normal; font-weight: 700; color: #fff; white-space: nowrap; background: linear-gradient(90deg, var(--accent-ink, #004B62), #0092B8); }
.ca-split em { flex: 1; display: flex; align-items: center; justify-content: flex-end; padding: 0 14px; font-style: normal; font-weight: 700; color: var(--accent-ink, #004B62); white-space: nowrap; }
.ca-cle p { margin: 8px 0 0; font-size: 12.5px; color: var(--muted); }
.ca-split-zone { position: relative; display: flow-root; }
.ca-split-zone .ca-split i { transition: none; }
.ca-split-curseur { position: absolute; top: 10px; bottom: 0; left: -9px; width: calc(100% + 18px); height: 46px; margin: 0;
  -webkit-appearance: none; appearance: none; background: transparent; cursor: ew-resize; touch-action: none; }
.ca-split-curseur:focus { outline: none; }
.ca-split-curseur::-webkit-slider-runnable-track { height: 46px; background: transparent; border: 0; }
.ca-split-curseur::-moz-range-track { height: 46px; background: transparent; border: 0; }
.ca-split-curseur::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 18px; height: 56px; margin-top: -5px;
  border-radius: 9px; background: #fff; border: 3px solid #004B62; box-shadow: 0 2px 8px rgba(0,40,60,.3); cursor: ew-resize; }
.ca-split-curseur::-moz-range-thumb { width: 12px; height: 50px; border-radius: 9px; background: #fff; border: 3px solid #004B62;
  box-shadow: 0 2px 8px rgba(0,40,60,.3); cursor: ew-resize; }
.ca-split-curseur:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 4px rgba(0,146,184,.35); }
.ca-split-aide { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 10px 0 0; }
.ca-simu { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; padding: 14px 18px; border-radius: 16px; background: var(--card-2); margin-bottom: 14px; }
.ca-simu label { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 220px; }
.ca-simu input[type=range] { flex: 1; accent-color: #0092B8; }
.ca-simu output { font-family: var(--font-display); font-size: 22px; font-weight: 700; min-width: 100px; }
.ca-simu-parts { display: flex; gap: 8px; flex-wrap: wrap; }
.ca-simu-part { padding: 6px 12px; border-radius: 999px; font-size: 12.5px; font-weight: 600; background: #E3F4FC; color: #00729F; }
.ca-simu-part.apporte { background: #FEF1E2; color: #C2410C; }
.ca-plis summary { cursor: pointer; font-weight: 600; font-size: 13.5px; color: var(--accent-ink, #004B62); margin-bottom: 8px; }
.ca-regle { margin: 12px 0 0; font-size: 13px; color: var(--muted); } .ca-regle b { color: var(--text); }
.ca-fiche { padding: 0; }
.ca-fiche summary { display: flex; align-items: center; gap: 14px; padding: 18px 22px; cursor: pointer; list-style: none; }
.ca-fiche summary::-webkit-details-marker { display: none; }
.ca-fiche-ico { width: 42px; height: 42px; flex: none; border-radius: 12px; background: #E3F4FC; display: grid; place-items: center; font-size: 20px; }
.ca-fiche summary b { display: block; font-size: 15.5px; } .ca-fiche summary em { font-style: normal; font-size: 12.5px; color: var(--muted); }
.ca-fiche-plus { margin-left: auto; font-weight: 600; font-size: 13px; color: var(--accent-ink, #004B62); white-space: nowrap; }
.ca-fiche-plus::after { content: " ▾"; } .ca-fiche[open] .ca-fiche-plus::after { content: " ▴"; }
.ca-fiche[open] .ca-fiche-plus { font-size: 0; } .ca-fiche[open] .ca-fiche-plus::after { font-size: 13px; content: "Replier ▴"; }
.ca-fiche-corps { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 24px; padding: 0 22px 20px; }
.ca-dims { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.ca-dims div { padding: 10px 12px; border-radius: 12px; background: var(--card-2); }
.ca-dims b { display: block; font-size: 13.5px; } .ca-dims span { font-size: 12.5px; color: var(--muted); }
@keyframes ca-pouls { 0%, 100% { box-shadow: 0 0 0 0 rgba(18,184,134,.5); } 50% { box-shadow: 0 0 0 6px rgba(18,184,134,0); } }
@keyframes ca-pop { 0% { transform: scale(.4); } 70% { transform: scale(1.12); } 100% { transform: scale(1); } }
.bd-anim .ca-pts { animation: ca-pop .5s .45s both; }
.bd-anim .ca-membre, .bd-anim .ca-ajout, .bd-anim .ca-regles .bd-carte { animation: bd-monte .7s cubic-bezier(.2,.8,.2,1) .15s both; }
.bd-anim .ca-split i { animation: bd-remplit 1.2s .5s both; }
@media screen and (max-width: 1100px) { .ca-regles { grid-template-columns: repeat(3, minmax(0, 1fr)); } .ca-fiche-corps { grid-template-columns: minmax(0, 1fr); } }
@media screen and (max-width: 640px) {
  .ca-equipe { grid-template-columns: minmax(0, 1fr); }
  .ca-regles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ca-cles, .ca-dims { grid-template-columns: minmax(0, 1fr); }
  .ca-niveau { grid-template-columns: 40px minmax(0, 1fr); } .ca-niveau em { grid-column: 2; }
  .ca-split i, .ca-split em { font-size: 12.5px; padding: 0 10px; }
  .ca .bd-bandeau { padding: 16px 16px 46px; } .ca .bd-entete h1 { font-size: 22px; }
  .ca .bd-tuile { grid-template-columns: minmax(0, 1fr); grid-template-areas: "l" "v" "s"; padding: 8px 11px; row-gap: 2px; } .ca .bd-tuile b { font-size: 20px; }
  .ca .bd-entete { margin-bottom: 12px; } .ca .bd-date { display: none; }
  /* ⚠ LE SOUS-TITRE D'UNE TUILE PASSE A LA LIGNE (09/12/2026). L'ellipse plus
     haut est faite pour les quatre tuiles cote a cote ; empilees sur
     telephone, « missions engagees cette annee » s'arretait a « cette ... »
     (143 px de place pour 172 demandes). */
  .ca .bd-tuile-sous { white-space: normal; overflow: visible; }
  .ca .bd-corps { margin-top: -30px; }
}
</style>`;

// ⚠ STYLES DE L'ÉCRAN MISSIONS, préfixe `mi`. Le bandeau, les cartes et le
// bandeau compact viennent de STYLE_ACCUEIL_BTP et STYLE_CHARGES_BTP (`.ca`) :
// seul ce qui est propre à l'écran est ici — les onglets dans le bandeau, et
// les cartes du corps arrondies comme celles des deux autres écrans.
const STYLE_MISSIONS_BTP = `<style>
.mi .mi-onglets { position: relative; margin: 0; gap: 12px; }
.mi .btp-metier { display: flex; flex-direction: column; gap: 2px; padding: 11px 16px; border-radius: 14px; color: #fff;
  background: rgba(255,255,255,.14); border: 1px solid rgba(255,255,255,.26); transition: transform .25s, background .25s; }
.mi .btp-metier:hover { background: rgba(255,255,255,.22); border-color: rgba(255,255,255,.4); }
.mi .btp-metier-nom { font-family: var(--font-display); font-size: 18px; letter-spacing: -.01em; }
.mi .btp-metier-chif { margin: 0; font-size: 12.5px; color: rgba(255,255,255,.86); }
.mi .btp-metier-puce { width: 10px; height: 10px; background: var(--mc); box-shadow: 0 0 0 2px rgba(255,255,255,.5); }
.mi .btp-metier.on { background: #fff; border-color: #fff; color: var(--mi); box-shadow: 0 14px 30px -18px rgba(0,0,0,.45); }
.mi .btp-metier.on .btp-metier-chif { color: var(--muted); }
.mi .btp-metier.on .btp-metier-puce { background: var(--mc); box-shadow: none; }
.mi .bd-corps > .card, .mi .bd-corps > .btp-duo > .card { margin: 0; border-radius: 20px; border: 0; box-shadow: var(--bd-ombre); }
.mi .esp-col { border-radius: 14px; }
/* Chaque métier sa couleur (08/12/2026, Élodie : « quelque chose qui distingue
   visuellement la page de l'expertise et l'AMO avec les couleurs qui les
   représentent »). Bandeau bleu pour l'expertise, orange pour l'AMO — les
   couleurs de MISSIONS_BTP — et un liseré de la même couleur sur chaque carte. */
/* Puis « mets plus les couleurs de la charte en avant » (08/12) : les teintes
   du logo — cyan #0BBBF6, orange #FF8A00, bleu nuit #262C42. Bandeau parti du
   bleu nuit vers la couleur vive du métier, filet cyan | orange en tête comme les deux bâtiments du logo. */
.mi-expertise { --vif: #0BBBF6; --vif-encre: #0A7FB5; }
/* L encre de l AMO suit celle du metier (#C2410C) : #B35F00 etait un brun,
   une QUATRIEME palette AMO en plus de MISSIONS_BTP. */
.mi-amo { --vif: #FF8A00; --vif-encre: #C2410C; }
.mi-expertise .bd-bandeau { background: #0BBBF6; }
.mi-amo .bd-bandeau { background: #FF8A00; }
/* « Mieux sans dégradé » (08/12) : aplat de la couleur du logo, halos et filet
   cyan | orange retirés (sur l'aplat, une moitié du filet disparaissait). */
.mi .bd-halo { display: none; }
.mi .bd-entete h1, .mi .btp-metier { text-shadow: 0 1px 2px rgba(38,44,66,.25); }
.mi .btp-metier.on { text-shadow: none; }
.mi-expertise .bd-sur, .mi-amo .bd-sur { color: #262C42; }
.mi .btp-metier.on { box-shadow: inset 0 -4px 0 var(--mc), 0 14px 30px -18px rgba(0,0,0,.45); }
.mi .btp-metier.on .btp-metier-nom { color: #262C42; }
.mi .bd-corps > .card, .mi .bd-corps > .btp-duo > .card { border-top: 5px solid var(--vif); }
.mi { --bd-ombre: 0 22px 44px -28px color-mix(in srgb, var(--vif) 55%, transparent); }
/* ⚠ PROPOSITION D (08/12/2026) : le corps de la page dans l'esprit du tableau
   de bord — titres en bleu nuit précédés d'une pastille de la couleur du métier,
   colonnes du pipeline qui s'allument quand elles portent une mission,
   objectifs en anneaux et missions en liste côte à côte, référentiel en sommaire. */
.mi .bd-corps h2 { color: #262C42; display: flex; align-items: center; gap: 10px; }
.mi .bd-corps > .card > .card-head h2::before, .mi-duo > .card > .card-head h2::before, .mi-ref-h h2::before {
  content: ''; flex: none; width: 10px; height: 10px; border-radius: 50%; background: var(--vif); }
.mi .esp-kanban { gap: 12px; }
.mi .esp-col { background: #F4F6F9; border: 0; padding: 12px; }
.mi .esp-col-head b { font-size: 13px; color: #262C42; }
.mi .esp-col-head span { min-width: 26px; height: 26px; padding: 0 6px; box-sizing: border-box; border-radius: 99px; display: inline-grid; place-items: center;
  font-weight: 800; font-size: 13px; background: #fff; color: #9AA3B2; }
.mi .esp-col.plein { background: color-mix(in srgb, var(--vif) 9%, #fff); }
.mi .esp-col.plein .esp-col-head span { background: var(--vif); color: #fff; }
.mi .esp-col.plein .esp-col-sum { font-weight: 700; color: var(--vif-encre); }
.mi .esp-col-vide { opacity: .35; }
.mi .esp-card-deal { border-radius: 12px; box-shadow: 0 8px 20px -14px rgba(38,44,66,.5); transition: transform .2s; }
.mi .esp-card-deal:hover { transform: translateY(-2px); }
.mi-duo { display: grid; grid-template-columns: minmax(360px, 1fr) minmax(0, 1.55fr); gap: 18px; align-items: start; }
.mi-duo.seul { grid-template-columns: 1fr; }
.mi-duo > .card { margin: 0; border-radius: 20px; border: 0; border-top: 5px solid var(--vif); box-shadow: var(--bd-ombre); }
.mi-obj-aide { width: 22px; height: 22px; border-radius: 50%; display: inline-grid; place-items: center; font-size: 12px; font-weight: 800; cursor: help;
  background: color-mix(in srgb, var(--vif) 14%, #fff); color: var(--vif-encre); }
.mi-anneaux { display: grid; grid-template-columns: 1fr 1fr; gap: 16px 10px; padding: 4px 2px 6px; }
.mi-anneau { display: flex; align-items: center; gap: 12px; min-width: 0; }
.mi-anneau svg { width: 72px; height: 72px; flex: none; transform: rotate(-90deg); }
.mi-anneau circle { fill: none; stroke-width: 9; }
.mi-anneau circle:first-child { stroke: #EEF1F5; }
.mi-anneau circle + circle { stroke: var(--vif); stroke-linecap: round; }
.mi-anneau.ok circle + circle { stroke: var(--green); } .mi-anneau.retard circle + circle { stroke: var(--amber); }
.mi-anneau.vide circle + circle { stroke: transparent; }
.mi-anneau b { display: block; font-family: var(--font-display); font-size: 21px; line-height: 1.1; color: #262C42; }
.mi-anneau span { display: block; font-size: 12.5px; color: var(--muted); line-height: 1.3; }
.mi-anneau .obj-pct { font-style: normal; font-size: 12px; font-weight: 700; color: var(--vif-encre); }
.mi-anneau.ok .obj-pct { color: var(--green); } .mi-anneau.retard .obj-pct { color: var(--amber); }
.mi-anneau .obj-conv { display: block; font-size: 12px; } .mi-anneau .obj-conv .obj-pct { font-size: 12px; }
.mi-anneau .obj-conv em { font-style: normal; margin-left: 4px; }
.mi-liste { display: flex; flex-direction: column; }
.mi-ligne { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto auto auto; gap: 12px; align-items: center; padding: 12px 8px; border-radius: 14px;
  cursor: pointer; transition: background .2s; }
.mi-ligne + .mi-ligne { border-top: 1px solid #EEF1F5; }
.mi-ligne:hover, .mi-ligne:focus-visible { background: color-mix(in srgb, var(--vif) 8%, #fff); outline: none; }
.mi-av { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; font-size: 13px; color: #fff; background: #262C42; }
.mi-av.libre { background: var(--amber); }
.mi-ligne-txt b { display: block; font-size: 14.5px; line-height: 1.3; color: #262C42; }
.mi-ligne-txt small { font-size: 12.5px; color: var(--muted); }
.mi-etape { font-size: 12px; font-weight: 700; padding: 5px 10px; border-radius: 99px; white-space: nowrap;
  background: color-mix(in srgb, var(--vif) 14%, #fff); color: var(--vif-encre); }
.mi-mt { font-family: var(--font-display); font-size: 17px; color: #262C42; text-align: right; white-space: nowrap; }
.mi-mt small { display: block; font-family: var(--font-body, inherit); font-size: 11.5px; color: var(--muted); }
.mi-mt small.manque { color: var(--amber); font-weight: 600; }
.mi-ref { display: grid; grid-template-columns: 240px minmax(0, 1fr); background: #fff; border-radius: 20px; border-top: 5px solid var(--vif);
  box-shadow: var(--bd-ombre); overflow: hidden; }
.mi-ref-h { grid-column: 1 / -1; display: flex; align-items: baseline; gap: 10px; padding: 18px 22px 6px; }
button.mi-ref-h { all: unset; box-sizing: border-box; grid-column: 1 / -1; display: flex; align-items: baseline; gap: 10px; padding: 18px 22px 6px; cursor: pointer; }
.mi-ref.replie { grid-template-columns: 1fr; }
.mi-ref.replie button.mi-ref-h { padding: 18px 22px; }
button.mi-ref-h:focus-visible { outline: 2px solid var(--vif); outline-offset: -4px; border-radius: 16px; }
.mi-ref-bascule { margin-left: auto; align-self: center; display: inline-flex; align-items: center; gap: 6px; padding: 7px 14px; border-radius: 999px;
  font-size: 13px; font-weight: 700; color: var(--vif-encre); background: color-mix(in srgb, var(--vif) 10%, #fff); }
button.mi-ref-h:hover .mi-ref-bascule { background: color-mix(in srgb, var(--vif) 18%, #fff); }
.mi-ref-bascule i { font-style: normal; font-size: 11px; }
.mi-ref-h h2 { margin: 0; font-size: 19px; }
.mi-ref-h span { color: var(--muted); font-size: 13px; }
.mi-ref-nav { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px 16px; border-right: 1px solid #EEF1F5; }
.mi-ref-nav button { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 12px;
  font-weight: 600; font-size: 14px; line-height: 1.3; color: #262C42; transition: background .2s, color .2s; }
.mi-ref-nav button:hover, .mi-ref-nav button:focus-visible { background: color-mix(in srgb, var(--vif) 9%, #fff); }
.mi-ref-nav button.on { background: var(--vif); color: #fff; }
.mi-ref-nav em { font-style: normal; font-weight: 800; font-size: 12px; color: var(--vif-encre); opacity: .75; }
.mi-ref-nav button.on em { color: #fff; opacity: .85; }
.mi-ref-zone { min-width: 0; animation: bd-monte .4s cubic-bezier(.2,.8,.2,1) both; }
.mi-ref-zone > .card { margin: 0; border: 0; border-radius: 0; box-shadow: none; }
.mi-ref-pile > .card { margin: 0; border: 0; border-radius: 0; box-shadow: none; }
.mi-ref-pile > .card + .card { border-top: 1px solid #EEF1F5; }
.mi-ref-zone > .card > .card-head h2 { font-size: 20px; }
.bd-anim.mi .mi-duo, .bd-anim.mi .mi-ref { animation: bd-monte .7s cubic-bezier(.2,.8,.2,1) .25s both; }
.bd-anim.mi .mi-anneau circle + circle { animation: mi-trace 1.4s .5s both; }
@keyframes mi-trace { from { stroke-dashoffset: 201.1; } }
/* Frontière AMO / maîtrise d'œuvre (08/12) */
.fr-scene { display: grid; grid-template-columns: minmax(0, 1fr) 44px minmax(0, 1fr); align-items: stretch; margin: 4px 0 16px; }
.fr-cote { padding: 16px 18px; border-radius: 16px; animation-duration: .6s; animation-timing-function: cubic-bezier(.2,.8,.2,1); animation-fill-mode: both; }
.fr-amo { background: color-mix(in srgb, var(--vif) 10%, #fff); box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--vif) 40%, #fff); animation-name: fr-gauche; }
.fr-moe { color: #fff; animation-name: fr-droite; animation-delay: .15s;
  background: repeating-linear-gradient(135deg, #262C42 0 12px, #2E3550 12px 24px); }
.fr-eti { margin: 0 0 4px; font-size: 10.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--vif-encre); }
.fr-moe .fr-eti { color: rgba(255,255,255,.65); }
.fr-cote h3 { margin: 0 0 10px; font-family: var(--font-display); font-size: 17px; color: #262C42; text-transform: none; letter-spacing: 0; }
.fr-moe h3 { color: #fff; }
.fr-cote ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.fr-cote li { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; font-weight: 600; line-height: 1.35;
  animation: gv-monte .45s cubic-bezier(.2,.8,.2,1) both; animation-delay: calc(.55s + var(--i) * .1s); }
.fr-cote li span { flex: none; width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 800; }
.fr-amo li { color: #262C42; } .fr-amo li span { background: var(--vif); color: #fff; }
.fr-moe li { color: rgba(255,255,255,.88); } .fr-moe li span { background: #E5484D; color: #fff; }
.fr-note { margin: 12px 0 0; display: inline-block; font-size: 11.5px; font-weight: 800; color: #FFC27A; letter-spacing: .02em; }
.fr-ligne { position: relative; display: grid; place-items: center; }
.fr-ligne::before { content: ''; position: absolute; top: 6px; bottom: 6px; left: calc(50% - 1.5px); width: 3px;
  background: repeating-linear-gradient(180deg, #E5484D 0 8px, transparent 8px 14px); transform-origin: top; animation: fr-trace .8s .35s ease-out both; }
.fr-alerte { position: relative; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; background: #E5484D; color: #fff;
  font-weight: 900; font-size: 16px; box-shadow: 0 0 0 4px #fff; animation: gv-pop .4s 1s both; }
.fr-alerte::after { content: ''; position: absolute; inset: 0; border-radius: 50%; border: 2px solid #E5484D; animation: gv-bat 1.6s 1.4s ease-out infinite; }
.fr-regles { list-style: none; margin: 0 0 10px; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 14px; }
.fr-regles li { display: flex; gap: 10px; align-items: flex-start; font-size: 12.5px; line-height: 1.45; color: #262C42; padding: 10px 12px; border-radius: 12px; background: #F7F8FA;
  animation: gv-monte .45s cubic-bezier(.2,.8,.2,1) both; animation-delay: calc(.9s + var(--i) * .08s); }
.fr-regles li span { flex: none; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; font-size: 11.5px; font-weight: 800;
  background: #fff; color: var(--vif-encre); box-shadow: inset 0 0 0 1.5px var(--vif); }
@keyframes fr-gauche { from { opacity: 0; transform: translateX(-24px); } }
@keyframes fr-droite { from { opacity: 0; transform: translateX(24px); } }
@keyframes fr-trace { from { transform: scaleY(0); } }
@media screen and (max-width: 720px) {
  .fr-scene { grid-template-columns: 1fr; grid-template-rows: auto 44px auto; }
  .fr-ligne::before { top: calc(50% - 1.5px); bottom: auto; left: 6px; right: 6px; width: auto; height: 3px;
    background: repeating-linear-gradient(90deg, #E5484D 0 8px, transparent 8px 14px); transform-origin: left; animation-name: ph-seg; }
  .fr-regles { grid-template-columns: 1fr; }
}

/* Phases d'accompagnement AMO (08/12) */
.ph-barre { display: flex; gap: 3px; height: 26px; margin: 2px 0 16px; }
.ph-seg { position: relative; display: grid; place-items: center; min-width: 0; border-radius: 7px; color: #fff; font-size: 11.5px;
  background: var(--vif);
  transform-origin: left; animation: ph-seg .5s cubic-bezier(.2,.8,.2,1) both; animation-delay: calc(.1s + var(--i) * .12s);
  transition: transform .2s, filter .2s; }
.ph-seg b { white-space: nowrap; overflow: hidden; }
.ph:has(.ph-etape:hover) .ph-seg { filter: saturate(.35) opacity(.55); }
.ph:has(.ph-etape:nth-child(1):hover) .ph-seg:nth-child(1) { filter: none; transform: scaleY(1.25); }
.ph:has(.ph-etape:nth-child(2):hover) .ph-seg:nth-child(2) { filter: none; transform: scaleY(1.25); }
.ph:has(.ph-etape:nth-child(3):hover) .ph-seg:nth-child(3) { filter: none; transform: scaleY(1.25); }
.ph:has(.ph-etape:nth-child(4):hover) .ph-seg:nth-child(4) { filter: none; transform: scaleY(1.25); }
.ph:has(.ph-etape:nth-child(5):hover) .ph-seg:nth-child(5) { filter: none; transform: scaleY(1.25); }
.ph:has(.ph-etape:nth-child(6):hover) .ph-seg:nth-child(6) { filter: none; transform: scaleY(1.25); }
.ph-frise { list-style: none; margin: 0 0 12px; padding: 0; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px; position: relative; }
.ph-frise::before { content: ''; position: absolute; left: 13px; right: 13px; top: 13px; height: 2px; background: color-mix(in srgb, var(--vif) 35%, #fff);
  transform-origin: left; animation: ph-seg 1s .2s cubic-bezier(.2,.8,.2,1) both; }
.ph-etape { position: relative; display: flex; flex-direction: column; gap: 4px; min-width: 0; padding: 0 2px 4px; border-radius: 12px;
  animation: gv-monte .5s cubic-bezier(.2,.8,.2,1) both; animation-delay: calc(.3s + var(--i) * .1s); }
.ph-num { position: relative; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; margin-bottom: 4px;
  background: #fff; color: var(--vif-encre); font-weight: 800; font-size: 13px; box-shadow: inset 0 0 0 2px var(--vif); transition: background .2s, color .2s, transform .2s; }
.ph-etape:hover .ph-num { background: var(--vif); color: #fff; transform: scale(1.12); }
.ph-nom { font-size: 12.5px; letter-spacing: -.01em; color: #262C42; line-height: 1.25; hyphens: auto; overflow-wrap: break-word; }
.ph-nom em { font-style: normal; font-weight: 800; color: var(--vif-encre); font-size: 12px; white-space: nowrap; }
.ph-pipe { align-self: flex-start; max-width: 100%; font-size: 10.5px; font-weight: 700; color: var(--vif-encre); padding: 2px 7px;
  background: color-mix(in srgb, var(--vif) 12%, #fff); line-height: 1.3; border-radius: 8px; }
.ph-txt { font-size: 12px; line-height: 1.45; color: var(--muted); }
@keyframes ph-seg { from { transform: scaleX(0); } }
@media screen and (max-width: 980px) { .ph-frise { grid-template-columns: repeat(3, minmax(0, 1fr)); row-gap: 16px; } .ph-frise::before { display: none; } }
@media screen and (max-width: 520px) { .ph-frise { grid-template-columns: repeat(2, minmax(0, 1fr)); } .ph-seg b { font-size: 10px; } }

/* Gravité et urgence (08/12) */
.gv { --g-ok: #2E9E6A; --g-info: #0BBBF6; --g-warn: #FF8A00; --g-bad: #E5484D; }
.gv .gv-ok { --g: var(--g-ok); } .gv .gv-info { --g: var(--g-info); } .gv .gv-warn { --g: var(--g-warn); } .gv .gv-bad { --g: var(--g-bad); }
.gv-echelle { margin: 4px 0 18px; }
.gv-rail { height: 10px; border-radius: 99px; background: #EEF0F4; overflow: hidden; }
.gv-rail i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, var(--g-ok), var(--g-info), var(--g-warn), var(--g-bad));
  transform-origin: left; animation: gv-remplit 1.2s cubic-bezier(.2,.8,.2,1) both; }
.gv-crans { display: grid; grid-template-columns: repeat(4, 1fr); margin-top: 8px; }
.gv-crans span { justify-self: center; font-weight: 800; font-size: 13px; color: var(--g); opacity: 0; animation: gv-pop .4s ease-out both; animation-delay: calc(.25s + var(--i) * .22s); }
.gv-bornes { display: flex; justify-content: space-between; margin-top: 2px; font-size: 11.5px; color: var(--muted); }
.gv-cartes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.gv-carte { position: relative; padding: 16px; border-radius: 16px; background: color-mix(in srgb, var(--g) 7%, #fff); border-top: 4px solid var(--g);
  display: flex; flex-direction: column; gap: 10px; animation: gv-monte .55s cubic-bezier(.2,.8,.2,1) both; animation-delay: calc(.15s + var(--i) * .12s);
  transition: transform .2s, box-shadow .2s; }
.gv-carte:hover { transform: translateY(-4px); box-shadow: 0 12px 26px -14px color-mix(in srgb, var(--g) 70%, transparent); }
.gv-tete { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.gv-code { position: relative; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; background: var(--g); color: #fff;
  font-family: var(--font-display); font-weight: 800; font-size: 16px; }
.gv-bad .gv-code::after { content: ''; position: absolute; inset: 0; border-radius: 50%; border: 2px solid var(--g); animation: gv-bat 1.6s ease-out infinite; }
.gv-jauge { display: flex; gap: 3px; align-items: flex-end; }
.gv-jauge i { width: 6px; border-radius: 3px; background: color-mix(in srgb, var(--g) 18%, #fff); height: calc(8px + var(--k) * 5px); }
.gv-jauge i.on { background: var(--g); animation: gv-barre .35s ease-out both; animation-delay: calc(.5s + var(--i) * .12s + var(--k) * .08s); }
.gv-def { margin: 0; font-size: 13.5px; font-weight: 600; color: #262C42; }
.gv-action { margin: auto 0 0; padding: 9px 11px; border-radius: 10px; background: #fff; font-size: 12.5px; color: #262C42; }
.gv-action span { display: block; font-size: 10.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--g); margin-bottom: 2px; }
@keyframes gv-remplit { from { transform: scaleX(0); } }
@keyframes gv-pop { from { opacity: 0; transform: translateY(6px) scale(.8); } to { opacity: 1; transform: none; } }
@keyframes gv-monte { from { opacity: 0; transform: translateY(16px); } }
@keyframes gv-bat { 0% { transform: scale(1); opacity: .8; } 100% { transform: scale(1.6); opacity: 0; } }
@keyframes gv-barre { from { transform: scaleY(0); } }
.gv-jauge i { transform-origin: bottom; }
@media screen and (max-width: 980px) { .gv-cartes { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media screen and (max-width: 520px) { .gv-cartes { grid-template-columns: 1fr; } }

/* Quand passer la main (08/12) */
.pm-grille { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 10px; }
.pm-tuile { position: relative; padding: 14px 16px; border-radius: 16px; background: #F7F8FA; overflow: hidden;
  display: flex; flex-direction: column; gap: 10px; animation: gv-monte .5s cubic-bezier(.2,.8,.2,1) both; animation-delay: calc(.1s + var(--i) * .07s);
  transition: background .25s, transform .25s; }
.pm-tuile::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--vif); transform: scaleY(0); transform-origin: top; transition: transform .3s; }
.pm-tuile:hover { background: color-mix(in srgb, var(--vif) 8%, #fff); transform: translateY(-2px); }
.pm-tuile:hover::before { transform: none; }
.pm-num { font-family: var(--font-display); font-weight: 800; font-size: 12px; color: var(--vif-encre); letter-spacing: .05em; }
.pm-sit { margin: 0; font-weight: 700; font-size: 14px; color: #262C42; }
.pm-eti { display: block; font-size: 10.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--vif-encre); margin-bottom: 3px; }
.pm-eti-qui { margin: auto 0 -4px; }
.pm-vers { display: flex; align-items: center; gap: 10px; min-width: 0; }
.pm-vers b { flex: 1; min-width: 0; font-size: 12.5px; font-weight: 600; line-height: 1.35; color: #262C42; padding: 7px 11px; border-radius: 12px; background: #fff;
  box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--vif) 45%, #fff); transition: background .25s, color .25s, box-shadow .25s; }
.pm-tuile:hover .pm-vers b { background: var(--vif); color: #fff; box-shadow: none; }
.pm-fleche { position: relative; flex: none; width: 26px; height: 2px; background: var(--vif); border-radius: 2px; transition: width .3s; }
.pm-fleche::after { content: ''; position: absolute; right: -1px; top: -4px; width: 8px; height: 8px; border-top: 2px solid var(--vif); border-right: 2px solid var(--vif); transform: rotate(45deg); }
.pm-fleche i { position: absolute; top: -2px; left: 0; width: 6px; height: 6px; border-radius: 50%; background: var(--vif); animation: pm-file 2.2s ease-in-out infinite; animation-delay: calc(var(--i) * .25s); }
.pm-tuile:hover .pm-fleche { width: 40px; }
@keyframes pm-file { 0% { left: 0; opacity: 0; } 20% { opacity: 1; } 70% { opacity: 1; } 100% { left: calc(100% - 6px); opacity: 0; } }

@media screen and (max-width: 980px) { .mi-duo { grid-template-columns: 1fr; } }
@media screen and (max-width: 760px) {
  .mi-ref { grid-template-columns: 1fr; }
  /* ⚠ LE SOMMAIRE RESTE UNE LISTE, MEME SUR TELEPHONE (09/12/2026). En rangee
     qui defile, ses six titres demandaient 1 326 px pour 343 px de place : on
     lisait « Positionnement du pole Expertise » et la moitie du « 02 », sans
     rien qui dise que quatre autres fiches suivaient. Mesure a 390 px. */
  .mi-ref-nav { border-right: 0; border-bottom: 1px solid #EEF1F5; padding: 8px 10px; }
  .mi-ref-nav button { padding: 9px 12px; font-size: 13.5px; }

  /* ⚠ LE PIPELINE SE LIT DE HAUT EN BAS SUR TELEPHONE (09/12/2026). Les huit
     etapes en colonnes demandent 1 428 px : a 390 px on en voyait une et
     demie, la deuxieme coupee, et un mur de 220 px de vide. Elles se posent
     donc les unes sous les autres, et UNE ETAPE VIDE TIENT SUR UNE LIGNE —
     son nom et son zero — pour que les etapes qui portent quelque chose se
     voient tout de suite. Rien n'est masque : tout est la, plus court. */
  .mi .esp-kanban { grid-auto-flow: row; grid-auto-columns: minmax(0, 1fr);
    gap: 8px; overflow-x: visible; }
  .mi .esp-col:not(.plein) { flex-direction: row; align-items: center;
    gap: 10px; padding: 9px 12px; }
  .mi .esp-col:not(.plein) .esp-col-head { flex: 1; }
  .mi .esp-col:not(.plein) .esp-col-sum,
  .mi .esp-col:not(.plein) .esp-col-body { display: none; }
  .mi-ligne { grid-template-columns: 36px minmax(0, 1fr); gap: 4px 12px; }
  .mi-av { width: 36px; height: 36px; grid-row: span 2; }
  .mi-mt { grid-column: 2; text-align: left; display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; font-size: 16px; }
  .mi-mt small { display: inline; }
  .mi-anneaux { gap: 14px 8px; } .mi-anneau { gap: 8px; } .mi-anneau svg { width: 60px; height: 60px; }
  .mi-etape, .mi-ligne > .btn, .mi-ligne > span:last-child:empty { display: none; }
}
/* ⚠ LES « ? » OUVRENT UNE BULLE, PLUS UNE INFOBULLE DU NAVIGATEUR (08/12/2026,
   Élodie : « sur les points d'interrogation je voudrais un texte qui explique
   la nature de ce champ »). L'attribut « title » ne s'affiche qu'après une
   longue attente au survol, et jamais au doigt : la bulle s'ouvre au survol,
   au clavier et au toucher (focus), avec le texte de « data-aide ». */
.bulle-aide { position: relative; outline: none; }
.bulle-aide::after { content: attr(data-aide); position: absolute; z-index: 30; top: calc(100% + 8px); left: -10px; width: max-content; max-width: 300px;
  padding: 10px 12px; border-radius: 12px; background: #262C42; color: #fff; font-size: 12.5px; font-weight: 500; line-height: 1.45;
  letter-spacing: 0; text-transform: none; text-align: left; white-space: normal; box-shadow: 0 14px 30px -12px rgba(0,0,0,.45);
  opacity: 0; visibility: hidden; transform: translateY(-4px); transition: opacity .15s, transform .15s, visibility .15s; pointer-events: none; }
.bulle-aide.gauche::after { left: auto; right: -10px; }
.bulle-aide:hover::after, .bulle-aide:focus::after { opacity: 1; visibility: visible; transform: none; }
.bulle-aide:hover, .bulle-aide:focus { background: var(--vif); color: #fff; box-shadow: none; }
@media screen and (max-width: 520px) { .bulle-aide::after { max-width: 240px; } }
.bd-anim.mi .btp-metier { animation: bd-monte .7s cubic-bezier(.2,.8,.2,1) both; }
.bd-anim.mi .btp-metier + .btp-metier { animation-delay: .07s; }
.bd-anim.mi .bd-corps > .card, .bd-anim.mi .bd-corps > .btp-duo { animation: bd-monte .7s cubic-bezier(.2,.8,.2,1) .15s both; }
@media screen and (max-width: 640px) {
  .mi .mi-onglets { grid-template-columns: 1fr 1fr; gap: 8px; }
  .mi .btp-metier { padding: 9px 12px; } .mi .btp-metier-nom { font-size: 15px; }
  .mi .btp-metier-chif { font-size: 11.5px; }
}
</style>`;

// ---------------------------------------------------------------- Base de données
// L'onglet « Prospects » a disparu : il désignait exactement la même population que
// « Nouveaux leads ». L'origine d'un lead ne se devine donc plus depuis le canal du
// contact — elle se lit sur l'affaire, colonne « Origine » de la pile.

// « Nouveaux leads » et « Prospects » designent les memes personnes : ce qui les
// separe est le moment, pas la nature. Un prospect reste un NOUVEAU LEAD tant que
// l'entretien d'appel n'a pas eu lieu ; une fois cette etape passee, il entre dans
// la base definitive et ne reparait plus dans la pile.
//
// D'ou le critere : les deux premieres etapes du pipeline BTP — « Nouveau » et
// « RDV tel » — sont l'avant-entretien. Elles sont communes aux deux metiers du
// cabinet et garanties en tete de liste (voir ACTIVITIES.btp dans schema.js), ce
// qui rend la regle valable pour une expertise comme pour une AMO.
//
// Ce n'est PAS « sans responsable » : un lead attribue reste un nouveau lead tant
// que l'appel n'a pas eu lieu, et c'est bien ce qu'on veut suivre.
//
// Les etapes concernees sont declarees sur l'activite (`avantEntretien` dans
// schema.js) et lues par `estNouveauLead` : moveStage s'en sert aussi, pour
// promouvoir le contact en client quand l'affaire quitte la pile. Une seule
// definition, sinon les deux ecrans finiraient par ne plus dire la meme chose.

// D'ou vient le lead. Trois provenances possibles, dans cet ordre de precision :
//   - un apporteur nomme — partenaire, courtier, ou un contact : c'est le plus
//     precis, et c'est ce qu'on veut lire en premier ;
//   - le formulaire du site, qui ecrit `fields.origine` (« Formulaire btpexpertise.fr ») ;
//   - a defaut le canal CRM, pour une affaire saisie a la main.
// On montre la mention la plus precise disponible, sans inventer celle qui manque.
const origineDe = (d) => {
  const org = d.referrer_org_id && db.byId('organisations', d.referrer_org_id);
  if (org) return `${org.partner_job === 'Courtier' ? 'Courtier' : 'Partenaire'} · ${org.name}`;
  const c = d.referrer_contact_id && db.byId('contacts', d.referrer_contact_id);
  if (c) return `Partenaire · ${contactName(c)}`;
  // Canal « apporteur » sans apporteur nomme : on le dit quand meme, sans inventer
  // un nom que personne n'a saisi.
  if (d.channel === 'Partenaire / apporteur') return 'Partenaire';
  return ORIGINE_PAR_CANAL[d.channel] || ORIGINE_DEFAUT;
};

// Transmettre le rendez-vous au charge d'affaires.
//
// LE CRM N'A PAS RECU LE MAIL D'ORIGINE : la confirmation part du site vers le
// client, elle ne passe pas par ici, il n'y a donc rien a « faire suivre » au sens
// strict. Ce que le CRM peut faire — et qui revient au meme pour le destinataire —
// c'est preparer le message avec les memes informations, deja adresse a la bonne
// personne. `mailto:` ouvre la messagerie du poste ; rien n'est envoye sans que
// la personne clique sur Envoyer, et le CRM n'a besoin d'aucun serveur de mail.
const mailTransfert = (d) => {
  const p = d.owner_id && db.byId('profiles', d.owner_id);
  if (!p?.email) return null;
  const c = d.contact_id && db.byId('contacts', d.contact_id);
  const r = rdvTelephonique(d);
  const lignes = [
    `Bonjour ${p.full_name.split(/\s+/)[0]},`, '',
    'Je te transmets ce rendez-vous, tu en es le chargé d\'affaires.', '',
    `Rendez-vous téléphonique : ${r.texte || 'à planifier'}`,
    `Demande : ${d.title}`,
    `Origine : ${origineDe(d)}`,
    c ? `Client : ${contactName(c)}` : null,
    c?.phone ? `Téléphone : ${c.phone}` : null,
    c?.email ? `E-mail : ${c.email}` : null,
    d.fields?.problematique ? `Problématique : ${d.fields.problematique}` : null,
    d.fields?.type_bien ? `Type de bien : ${d.fields.type_bien}` : null,
    d.fields?.adresse ? `Ville / adresse : ${d.fields.adresse}` : null,
    '', `L'affaire dans le CRM : ${location.origin}${location.pathname}#/pipeline/${d.activity}`,
  ].filter(x => x !== null);
  return `mailto:${encodeURIComponent(p.email)}`
    + `?subject=${encodeURIComponent(`RDV — ${d.title}`)}`
    + `&body=${encodeURIComponent(lignes.join('\n'))}`;
};

// Le rendez-vous telephonique : quand l'appel est prevu.
//
// La date vit a deux endroits et ils ne disent pas la meme chose. `fields.date_visite`
// ne porte QUE le jour ; c'est la TACHE de type « rdv » creee avec le lead qui porte
// l'heure (`due_time`), parce que c'est elle qui alimente « Ma journee ». On lit donc
// la tache en premier, et on retombe sur le champ du formulaire si elle a disparu —
// une date sans heure vaut mieux que rien.
//
// `passe` sert a signaler un appel dont l'heure est depassee alors que le lead n'a
// pas bouge : c'est exactement le cas qu'on veut voir dans la pile.
const rdvTelephonique = (d) => {
  const t = db.t('activities')
    .filter(a => a.deal_id === d.id && a.type === 'rdv' && a.due_date)
    .sort((a, b) => (a.due_date + (a.due_time || '')).localeCompare(b.due_date + (b.due_time || '')))[0];
  const jour = t?.due_date || d.fields?.date_visite || null;
  if (!jour) return { texte: '', passe: false };
  const heure = t?.due_time || '';
  const quand = new Date(`${jour}T${heure || '23:59'}`);
  return { texte: `${fmtDate(jour)}${heure ? ` à ${heure}` : ''}`, passe: quand < new Date() };
};

// ⚠ LES SIX VUES SONT LES TUILES DU BANDEAU depuis le 08/12/2026, d'où la
// pastille : elle tient le rôle du point de couleur des tuiles du tableau de
// bord. L'orange va à la pile qui demande une action, le cyan aux clients —
// les deux teintes de la charte —, le gris à ce qui dort.
const VUES = [
  { key: 'leads', label: 'Nouveaux leads', puce: '#FF8A00' },
  { key: 'clients', label: 'Clients', puce: '#0BBBF6' },
  { key: 'partenaires', label: 'Partenaires', puce: '#34D399' },
  { key: 'courtiers', label: 'Courtiers', puce: '#7FE0FF' },
  { key: 'tous', label: 'Dossiers clos', puce: '#9AA3B2' },
  { key: 'archives', label: 'Archivés', puce: '#C9D6E3' },
];

// ⚠ STYLES DE LA BASE DE DONNÉES, préfixe `bb`. Le bandeau, les cartes et le
// bandeau compact viennent de STYLE_ACCUEIL_BTP et STYLE_CHARGES_BTP (`.ca`),
// les onglets posés DANS le bandeau de STYLE_MISSIONS_BTP : c'est le gabarit
// déjà validé sur le tableau de bord, les chargés d'affaires et les missions
// (08/12/2026, « inspire-toi des écrans tableau de bord, chargés d'affaires et
// missions »). Seul ce qui est propre à cet écran est ici.
//
// ⚠ LES SIX VUES SONT LES TUILES DU BANDEAU, ce ne sont pas deux rangées. Le
// segment d'onglets et la rangée de chiffres disaient la même chose à deux
// centimètres l'un de l'autre : la tuile porte le nom ET le compte, et celle
// qu'on ouvre devient blanche — un seul objet à l'écran au lieu de deux.
//
// ⚠ LA LISTE GARDE SES COLONNES ALIGNÉES. La grille d'une vue est écrite UNE
// FOIS, en `--cols` sur le conteneur : la ligne d'étiquettes et toutes les
// lignes la partagent, donc elles ne peuvent pas se désaligner. Un tableau
// aurait fait ça aussi, mais pas les pastilles, les avatars ni les deux niveaux
// de texte qui remplacent quatre colonnes de l'ancienne version (Type, Ville,
// Téléphone, E-mail tiennent dans la cellule du nom).
const STYLE_BASE_BTP = `<style>
.bb .bd-bandeau { padding: 20px 28px 64px; }
.bb .bd-corps { margin-top: -40px; }
.bb-onglets { position: relative; display: flex; gap: 10px; flex-wrap: wrap; }
.bb-onglet { display: flex; flex-direction: column; gap: 1px; min-width: 0; padding: 9px 15px; border-radius: 14px; cursor: pointer;
  color: #fff; background: rgba(255,255,255,.14); border: 1px solid rgba(255,255,255,.26); transition: transform .25s, background .25s; }
.bb-onglet:hover { background: rgba(255,255,255,.24); border-color: rgba(255,255,255,.4); transform: translateY(-2px); }
.bb-onglet-nom { display: flex; align-items: center; gap: 8px; font-size: 11px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: rgba(255,255,255,.9); white-space: nowrap; }
.bb-onglet-nom i { width: 9px; height: 9px; border-radius: 50%; background: var(--p); flex: none; }
.bb-onglet b { font-family: var(--font-display); font-size: 23px; font-weight: 700; line-height: 1.15; }
.bb-onglet.on { background: #fff; border-color: #fff; color: var(--accent-ink, #004B62);
  box-shadow: inset 0 -4px 0 var(--p), 0 14px 30px -18px rgba(0,0,0,.45); }
.bb-onglet.on .bb-onglet-nom { color: var(--muted); }
.bb-onglet.on:hover { transform: none; }
.bb-carte { padding: 0; overflow: hidden; }
.bb-barre { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 14px 18px; border-bottom: 1px solid #EEF1F5; }
.bb-barre .grow { flex: 1; }
.bb-cpt { font-size: 12.5px; font-weight: 600; color: var(--muted); white-space: nowrap; }
.bb-note { margin: 0; padding: 12px 18px; background: #F7F8FA; border-bottom: 1px solid #EEF1F5; font-size: 12.5px; line-height: 1.45; color: var(--muted); }
.bb-note b { color: var(--text); }
.bb-liste { padding: 4px 10px 10px; }
.bb-entetes, .bb-ligne { display: grid; grid-template-columns: var(--cols); gap: 14px; align-items: center; }
.bb-entetes { padding: 10px 10px 8px; font-size: 10.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #9AA3B2; }
.bb-entetes span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bb-entetes .a-d { text-align: right; }
.bb-entetes .a-c { justify-self: center; }
.bb-ligne { padding: 11px 10px; border-radius: 14px; cursor: pointer; transition: background .2s; }
.bb-ligne + .bb-ligne { border-top: 1px solid #EEF1F5; }
.bb-ligne:hover, .bb-ligne:focus-visible { background: #F1FAFE; outline: none; }
.bb-ligne:hover + .bb-ligne, .bb-ligne:hover { border-top-color: transparent; }
.bb-av { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; font-size: 13px; color: #fff; background: #262C42; }
.bb-av.dort { background: #C9D6E3; color: #5A6B7A; }
.bb-jour { display: flex; flex-direction: column; align-items: center; justify-content: center; width: 46px; padding: 5px 0; border-radius: 12px; background: #F4F6F9; }
.bb-jour b { font-family: var(--font-display); font-size: 17px; line-height: 1; color: #262C42; }
.bb-jour span { font-size: 10px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); }
.bb-txt { min-width: 0; }
.bb-txt b { display: block; font-size: 14.5px; line-height: 1.3; color: #262C42; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bb-txt b .btp-puce { margin-right: 7px; }
.bb-txt span { display: block; font-size: 12.5px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bb-txt span a { color: var(--accent-ink, #004B62); text-decoration: none; }
.bb-txt span a:hover { text-decoration: underline; }
.bb-txt span i { font-style: normal; color: #C9D6E3; margin: 0 3px; }
.bb-txt span em { font-style: normal; color: #9AA3B2; }
.bb-cell { min-width: 0; }
.bb-cell.bb-txt b { font-size: 13.5px; font-weight: 600; color: #4A5868; }
.bb-eti { justify-self: start; max-width: 100%; padding: 5px 10px; border-radius: 99px; font-size: 12px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  background: #EEF1F5; color: #4A5868; }
.bb-eti.accent { background: #E3F4FC; color: #00729F; }
.bb-eti.chaud { background: #FEF1E2; color: #C2410C; }
.bb-eti.froid { background: var(--red-soft); color: var(--red); }
.bb-eti.creux { background: transparent; color: #9AA3B2; font-weight: 600; padding-left: 0; }
.bb-mt { font-family: var(--font-display); font-size: 16.5px; color: #262C42; text-align: right; white-space: nowrap; }
.bb-mt.vide { font-family: inherit; font-size: 13px; color: #9AA3B2; }
.bb-nb { justify-self: center; min-width: 34px; height: 34px; padding: 0 9px; box-sizing: border-box; border-radius: 99px; display: inline-grid; place-items: center;
  font-family: var(--font-display); font-size: 16px; background: #EEF1F5; color: #9AA3B2; }
.bb-nb.plein { background: #E3F6EE; color: #0E7A55; }
/* ⚠ LE CHOIX DU CHARGÉ D'AFFAIRES RESTE UNE LISTE DÉROULANTE, mais elle ne
   ressemble plus à un champ de formulaire posé dans un tableau : pastille
   arrondie, sans flèche tant qu'on ne la survole pas. Le geste ne change pas. */
.bb-ligne select { max-width: 100%; padding: 6px 10px; border-radius: 99px; border: 1px solid var(--line-strong); background: #fff;
  font-size: 12.5px; font-weight: 600; color: #262C42; box-shadow: none; }
.bb-ligne select:hover, .bb-ligne select:focus { border-color: #0BBBF6; }
.bb-acts { display: flex; align-items: center; justify-content: flex-end; gap: 4px; }
.bb-acts .btn { padding: 6px 9px; border-radius: 10px; }
.bb-rond { width: 32px; height: 32px; padding: 0; display: inline-grid; place-items: center; border-radius: 50%; border: 1px solid var(--line-strong);
  background: #fff; color: var(--accent-ink, #004B62); font-size: 14px; cursor: pointer; text-decoration: none; }
.bb-rond:hover { border-color: #0BBBF6; background: #F1FAFE; }
.bb-rond.danger { color: var(--red); }
.bb-rond.danger:hover { border-color: var(--red); background: var(--red-soft); }
.bb-rond.mort { border-style: dashed; color: #C9D6E3; cursor: default; }
.bb-vide { padding: 34px 18px; text-align: center; color: var(--muted); font-size: 13.5px; }
.bd-anim .bb-ligne { animation: bd-monte .5s cubic-bezier(.2,.8,.2,1) both; }
.bd-anim .bb-onglet { animation: bd-monte .6s cubic-bezier(.2,.8,.2,1) both; }
@media screen and (max-width: 1100px) {
  /* Sans etiquettes de colonne, chaque valeur descend sous le nom. Le titre peut
     alors tenir sur deux lignes au lieu de se couper, et les trois gestes de la
     fiche s'alignent a droite sous la ligne — jamais coupes, c'etait le defaut
     de l'ancien tableau. */
  .bb-entetes { display: none; }
  .bb-ligne { grid-template-columns: 46px minmax(0, 1fr) auto; row-gap: 6px; column-gap: 10px; }
  .bb-txt b { white-space: normal; overflow-wrap: anywhere; }
  .bb-ligne > .bb-eti, .bb-ligne > .bb-mt, .bb-ligne > .bb-nb, .bb-ligne > select, .bb-ligne > .bb-cell { grid-column: 2 / -1; justify-self: start; text-align: left; }
  .bb-acts { grid-column: 2 / -1; justify-content: flex-end; flex-wrap: wrap; }
  /* Le ✉ d'un lead est seul : il monte au coin de la ligne. Les trois boutons
     d'une fiche vivent dans la classe .bb-acts et ne sont donc pas vises ici. */
  .bb-ligne > .bb-rond { grid-column: 3; grid-row: 1; justify-self: end; }
}
@media screen and (max-width: 640px) {
  .bb .bd-bandeau { padding: 16px 16px 50px; }
  .bb .bd-corps { margin-top: -34px; }
  .bb-onglets { gap: 8px; }
  .bb-onglet { flex: 1 1 calc(50% - 4px); padding: 8px 11px; }
  .bb-onglet b { font-size: 19px; }
  .bb-barre { padding: 12px 14px; }
  .bb-liste { padding: 2px 6px 8px; }
  .bb-ligne { padding: 10px 8px; }
  /* ⚠ LA LIGNE DE CONTACT PASSE A LA LIGNE (09/12/2026). le sous-titre d une ligne porte
     une ellipse pour la vue en colonnes ; sur telephone elle reclamait 422 px
     pour 262 et l'e-mail disparaissait derriere les points de suspension. */
  .bb-txt span { white-space: normal; overflow: visible; overflow-wrap: anywhere; }
}
</style>`;


// Les initiales d'un nom, pour l'avatar d'une ligne.
const initialesBtp = (nom) => String(nom || '?').split(/\s+/).filter(Boolean)
  .slice(0, 2).map(x => x[0]).join('').toUpperCase() || '?';

// Le timbre de date d'un lead : le jour en gros, le mois dessous. Une date
// complète dans une colonne de 46 px se serait coupée ; l'année ne dit rien
// d'utile sur une pile qui se vide en quelques jours (elle reste dans le CSV).
const timbreBtp = (iso) => {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d.getTime())) return '<span class="bb-jour"><b>—</b></span>';
  return `<span class="bb-jour" title="${esc(fmtDate(iso))}"><b>${d.getDate()}</b>`
    + `<span>${esc(d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', ''))}</span></span>`;
};

export const btpBasePage = {
  title: () => 'BTP Expertise — Base de données',
  render(root) {
    if (guard(root)) return {};
    const coquille = poser(root);
    // On ouvre sur les nouveaux leads s'il y en a : c'est ce qui demande une action.
    const aTraiter = () => deals().filter(estNouveauLead);
    const vues = () => VUES;
    // Les trois onglets se suivent dans le temps et ne se chevauchent JAMAIS :
    //   Nouveaux leads   affaire ouverte, entretien d'appel pas encore passé
    //   Clients          affaire ouverte, entretien passé — le dossier vit
    //   Tous les contacts  plus aucune affaire en cours : gagnée, perdue, ou
    //                      aucun dossier. C'est l'après, pas un fourre-tout.
    // Le calcul se fait sur l'ETAT DE L'AFFAIRE et non sur `contacts.type` :
    // l'état ne peut pas mentir, alors que le type est une saisie qui peut
    // rester en arrière (c'est exactement ce qui s'était produit).
    const clientActif = (c) => deals().some(d =>
      d.contact_id === c.id && d.status === 'open' && !estNouveauLead(d));
    const enPile = (c) => deals().some(d => d.contact_id === c.id && estNouveauLead(d));
    const state = { vue: aTraiter().length ? 'leads' : 'clients', q: '', canal: '', focus: null };
    // L'animation d'entrée ne joue qu'à l'ouverture : elle rejouerait à chaque
    // frappe dans la recherche, et la liste sauterait sous les doigts.
    let premierDessin = true;

    // Créer depuis cet écran, c'est créer pour BTP Expertise : l'activité est cochée
    // d'avance, et le type suit la vue ouverte. Sans cela la fiche n'apparaîtrait pas ici.
    const nouveau = () => {
      const surOrg = ['partenaires', 'courtiers'].includes(state.vue);
      if (surOrg) orgForm(null, draw, null, 'Partenaire'); else contactForm(null, draw);
      const f = document.querySelector(surOrg ? '#o-form' : '#c-form');
      if (!f) return;
      const coche = f.querySelector(`input[name="activities"][value="${KEY}"]`);
      if (coche) coche.checked = true;
      // On est dans l'espace du cabinet : l'activité est décidée, inutile de la demander.
      coche?.closest('.field')?.setAttribute('hidden', '');
      if (surOrg && state.vue === 'courtiers') { const j = f.querySelector('[name="partner_job"]'); if (j) j.value = 'Courtier'; }
      if (!surOrg && state.vue !== 'tous') { const t = f.querySelector('[name="type"]'); if (t) t.value = state.vue === 'clients' ? 'Client' : 'Prospect'; }
    };

    // ⚠ LE MEME CHIFFRE CHANGE DE NATURE A L'ENGAGEMENT, exactement comme sur
    // la fiche (25/09/2026 : « je veux retrouver la colonne budget ou montant
    // en fonction des étapes dans les tableaux de la base de données »).
    // Avant « Lettre de mission » / « Mission AMO signée » c'est le budget que
    // le client annonce ; après, le montant de la mission qu'on lui facture.
    // Le seuil n'est pas recopié : `estEngagee` le déclare une seule fois.
    //
    // ⚠ UN TIRET N'EST PAS UN ZERO. Une affaire sans chiffre affiche « — » :
    // écrire 0 € ferait lire « cette mission ne rapporte rien » là où la
    // réalité est « personne ne l'a chiffrée ».
    const chiffreDe = (d) => {
      if (!d) return { texte: '', engagee: false };
      const engagee = estEngagee(d);
      const v = engagee
        ? Number(d.amount) || 0
        : Number(d.fields?.montant_travaux ?? d.fields?.budget_annonce ?? d.amount) || 0;
      return { texte: v ? eur(v) : '', engagee };
    };

    const draw = () => {
      const ts = terms(state.q);
      // Les archives ne se mélangent à rien : elles ont leur onglet, et elles
      // sortent de tous les autres. C'est la seule raison d'être de l'archivage.
      // ⚠ UNE FICHE SUIT SES AFFAIRES, ET UNE FICHE SANS AFFAIRE RESTE À TOUS.
      // C'est la règle posée côté RGD : ce qui n'appartient à personne ne se
      // filtre pas. Un partenaire, un courtier, un prospect pas encore
      // qualifié n'ont pas de dossier à eux — ce sont les carnets d'adresses du
      // cabinet, et les cacher dans la vue d'un chargé d'affaires reviendrait à
      // lui retirer l'annuaire au lieu de lui montrer son portefeuille.
      // ⚠ LES AFFAIRES SE COMPTENT UNE FOIS, pas une fois par ligne : la base
      // affiche jusqu'à plusieurs centaines de fiches, et un `filter` imbriqué
      // dans un `filter` les reparcourrait toutes à chaque ligne.
      const vuesIds = new Set(deals().map(d => d.id));
      const porteurs = new Map();
      for (const d of dealsTous()) {
        if (!d.contact_id) continue;
        if (!porteurs.has(d.contact_id)) porteurs.set(d.contact_id, false);
        if (vuesIds.has(d.id)) porteurs.set(d.contact_id, true);
      }
      // `undefined` veut dire « aucune affaire », ce qui n'est PAS « aucune
      // affaire visible » : la première reste à tout le monde, la seconde non.
      const dansLaVue = (row) => porteurs.get(row.id) !== false;
      // ⚠ LES ORGANISATIONS NE SE FILTRENT PAS, ET C'EST UNE CORRECTION DE
      // L'ESSAI : elles ne s'affichent que sous « Partenaires » et
      // « Courtiers », c'est-à-dire l'annuaire du cabinet. En les faisant
      // suivre leurs affaires, un partenaire qui porte par ailleurs une
      // mission disparaîssait de la vue d'un chargé d'affaires — mesuré en
      // démo, 3 partenaires contre 2. On lui retirait un carnet d'adresses
      // pour lui montrer un portefeuille.
      const tousContacts = scope.contacts().filter(isBtp)
        .filter(dansLaVue);
      const toutesOrgs = scope.orgs().filter(isBtp);
      const contacts = tousContacts.filter(estActive);
      const orgs = toutesOrgs.filter(estActive);
      const surOrg = ['partenaires', 'courtiers'].includes(state.vue);
      const surLeads = state.vue === 'leads';
      const surArchives = state.vue === 'archives';

      let lignes = [];
      if (surLeads) {
        lignes = aTraiter()
          .filter(d => hit([d.title, dealParty(d), d.fields?.problematique, origineDe(d)], ts))
          .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
          .map(d => {
            const r = rdvTelephonique(d);
            return { id: d.id, lead: true, recu: d.created_at, origine: origineDe(d), nom: d.title,
                     client: dealParty(d), rdv: r.texte, rdvPasse: r.passe, chiffre: chiffreDe(d),
                     responsable: userName(d.owner_id), mission: missionDe(d), activity: d.activity,
                     ownerId: d.owner_id, detailOrigine: d.fields?.origine || d.channel || '',
                     mailto: mailTransfert(d) };
          });
        // Les coordonnées ne sont plus ici : elles vivent dans la fiche du contact,
        // qu'un clic sur la ligne ouvre. Ce que la pile doit montrer, c'est quand
        // l'appel est prévu — c'est lui qui fait sortir le lead de la pile.
      } else if (surArchives) {
        lignes = [
          ...tousContacts.filter(c => !estActive(c)).map(c => ({
            id: c.id, org: false, nom: contactName(c), detail: c.type, ville: c.city,
            tel: c.phone, mail: c.email, archive: c.archived_at,
          })),
          ...toutesOrgs.filter(o => !estActive(o)).map(o => ({
            id: o.id, org: true, nom: o.name, detail: o.partner_job || o.type, ville: o.city,
            tel: o.phone, mail: o.email, archive: o.archived_at,
          })),
        ].filter(r => hit([r.nom, r.detail, r.ville, r.mail, r.tel], ts))
         .sort((a, b) => (b.archive || '').localeCompare(a.archive || ''));
      } else if (surOrg) {
        const filtre = state.vue === 'courtiers' ? (o) => o.partner_job === 'Courtier' : (o) => o.type === 'Partenaire';
        lignes = orgs.filter(filtre)
          .filter(o => hit([o.name, o.partner_job, o.city, o.email, o.phone], ts))
          .map(o => ({
            id: o.id, org: true, nom: o.name, detail: o.partner_job || o.type, ville: o.city,
            tel: o.phone, mail: o.email, apports: deals().filter(d => d.referrer_org_id === o.id).length,
          }));
      } else {
        const filtre = {
          clients: clientActif,
          tous: (c) => !clientActif(c) && !enPile(c),
        }[state.vue];
        lignes = contacts.filter(filtre)
          .filter(c => !state.canal || c.channel === state.canal)
          .filter(c => hit([contactName(c), c.email, c.phone, c.city, c.channel], ts))
          .map(c => {
            const d = deals().find(x => x.contact_id === c.id);
            return {
              id: c.id, nom: contactName(c), detail: c.type, ville: c.city, tel: c.phone, mail: c.email,
              canal: c.channel || '—', affaire: d ? d.title : null, dealId: d ? d.id : null, chiffre: chiffreDe(d),
              responsable: d ? userName(d.owner_id) : '', ownerId: d ? d.owner_id : null,
            };
          });
      }

      // Le choix du responsable, partout ou il a un sens. Sans affaire rattachee il
      // n'y a rien a attribuer ; hors direction on affiche le nom sans le modifier,
      // la distribution restant un acte de la direction.
      const choixResponsable = (dealId, ownerId, activity = KEY) => {
        if (!dealId) return '<span class="muted">—</span>';
        if (!scope.isDirection) return ownerId ? esc(userName(ownerId)) : '<span class="pill warn">À attribuer</span>';
        return `<select data-attr="${dealId}" aria-label="Chargé d'affaires">
          <option value="">${ownerId ? '—' : 'À attribuer…'}</option>
          ${candidatsResponsable(activity).map(u => `<option value="${u.id}" ${u.id === ownerId ? 'selected' : ''}>${esc(u.full_name)}${u.role === 'direction' ? ' (direction)' : ''}</option>`).join('')}
        </select>`;
      };

      // Les trois gestes d'une ligne, ecrits une fois pour les fiches et pour
      // les organisations. Ils vivent dans leur propre colonne a droite : c'est
      // ce qui les empechait d'etre coupes quand ils suivaient la derniere
      // cellule d'un tableau de dix colonnes.
      const ligneOutils = (r) => `<button type="button" class="bb-rond" data-modif="${r.id}" title="Modifier">✎</button>
        <button type="button" class="bb-rond" data-archiver="${r.id}" title="Archiver : la fiche sort des listes, rien n'est supprimé">🗄</button>${scope.canSupprimerFiche
          ? `<button type="button" class="bb-rond danger" data-suppr="${r.id}" data-org="${r.org ? 1 : ''}" title="Supprimer définitivement, avec ses affaires et son historique">🗑</button>` : ''}`;

      const compte = (v) => {
        if (v === 'leads') return aTraiter().length;
        if (v === 'archives') return tousContacts.filter(c => !estActive(c)).length + toutesOrgs.filter(o => !estActive(o)).length;
        if (v === 'partenaires') return orgs.filter(o => o.type === 'Partenaire').length;
        if (v === 'courtiers') return orgs.filter(o => o.partner_job === 'Courtier').length;
        if (v === 'tous') return contacts.filter(c => !clientActif(c) && !enPile(c)).length;
        return contacts.filter(clientActif).length;
      };

      // Une vue = une grille, écrite UNE SEULE FOIS : la ligne d'étiquettes et
      // toutes les lignes de la liste la partagent par `--cols`, elles ne
      // peuvent donc pas se désaligner. Les quatre anciennes colonnes Type,
      // Ville, Téléphone et E-mail tiennent dans la cellule du nom.
      const mt = state.vue === 'clients' ? 'Montant' : 'Budget';
      const grille = surLeads
        ? { cols: '46px minmax(0,1.4fr) minmax(0,1fr) 92px 150px 196px 42px',
            tetes: ['Reçu', 'Demande', 'Origine', ['Budget', 'd'], 'RDV téléphonique', "Chargé d'affaires", ''] }
        : surArchives
          ? { cols: '40px minmax(0,1.6fr) 130px 130px 140px', tetes: ['', 'Nom', 'Type', 'Archivé le', ''] }
          : surOrg
            ? { cols: '40px minmax(0,1.6fr) 150px 164px 92px',
                tetes: ['', 'Nom', 'Métier', ['Affaires apportées', 'c'], ''] }
            : { cols: '40px minmax(0,1.6fr) 118px minmax(0,1fr) 196px 110px 92px',
                tetes: ['', 'Nom', 'Canal', 'Affaire', "Chargé d'affaires", [mt, 'd'], ''] };

      // Les coordonnées sous le nom : ce qui existe, séparé par des points
      // médians. Un tiret pour quatre champs vides ne dirait rien de plus.
      const coords = (parts) => parts.filter(Boolean).join(' <i>·</i> ')
        || '<em>aucune coordonnée</em>';
      const lienTel = (t) => (t ? `<a href="tel:${esc(t)}">${esc(t)}</a>` : null);
      const lienMail = (m) => (m ? `<a href="mailto:${esc(m)}">${esc(m)}</a>` : null);
      const fiche = (r) => `<div class="bb-txt"><b>${esc(r.nom)}</b>
        <span title="${esc([r.detail, r.ville, r.tel, r.mail].filter(Boolean).join(' · '))}">${coords([
          r.org || surArchives ? null : esc(r.detail || ''), esc(r.ville || ''), lienTel(r.tel), lienMail(r.mail),
        ])}</span></div>`;
      const acts = (dedans) => `<div class="bb-acts">${dedans}</div>`;
      const vide = (quoi) => `<div class="bb-vide">${quoi}</div>`;

      const corps = surLeads
        ? lignes.map(r => `<div class="bb-ligne" role="button" tabindex="0" data-lead="${r.id}">
            ${timbreBtp(r.recu)}
            <div class="bb-txt"><b>${marqueMission(r.mission)}${esc(r.nom)}</b>
              <span>${r.client ? esc(r.client) : '<em>client à rattacher</em>'}</span></div>
            <span class="bb-eti ${r.origine ? '' : 'creux'}"${r.detailOrigine ? ` title="${esc(r.detailOrigine)}"` : ''}>${esc(r.origine || '—')}</span>
            <span class="bb-mt ${r.chiffre.texte ? '' : 'vide'}">${esc(r.chiffre.texte || '—')}</span>
            ${r.rdv
              ? `<span class="bb-eti ${r.rdvPasse ? 'froid' : 'accent'}">${esc(r.rdv)}</span>`
              : '<span class="bb-eti chaud">À planifier</span>'}
            ${choixResponsable(r.id, r.ownerId, r.activity)}
            ${r.mailto
              ? `<a class="bb-rond" href="${esc(r.mailto)}" title="Préparer le message de transmission au chargé d'affaires">✉</a>`
              : `<span class="bb-rond mort" title="${r.ownerId ? "Ce chargé d'affaires n'a pas d'adresse e-mail dans son profil" : 'Attribuez le lead pour pouvoir le transmettre'}">✉</span>`}
          </div>`).join('') || vide('Aucun lead en attente. Tout est distribué.')
        : lignes.map(r => `<div class="bb-ligne" role="button" tabindex="0" data-fiche="${r.id}">
            <span class="bb-av${surArchives ? ' dort' : ''}">${esc(initialesBtp(r.nom))}</span>
            ${fiche(r)}
            ${surArchives
              ? `<span class="bb-eti">${esc(r.detail || '—')}</span>
                 <span class="bb-eti creux">${esc(fmtDate(r.archive))}</span>
                 ${acts(`<button type="button" class="btn ghost sm" data-restaurer="${r.id}" data-org="${r.org ? 1 : ''}" title="Remettre cette fiche dans les listes actives">↩ Restaurer</button>${scope.canSupprimerFiche
                    ? `<button type="button" class="bb-rond danger" data-suppr="${r.id}" data-org="${r.org ? 1 : ''}" title="Supprimer définitivement, avec ses affaires et son historique">🗑</button>` : ''}`)}`
              : surOrg
                ? `<span class="bb-eti accent">${esc(r.detail || '—')}</span>
                   <span class="bb-nb ${r.apports ? 'plein' : ''}" title="${r.apports} affaire${r.apports > 1 ? 's' : ''} apportée${r.apports > 1 ? 's' : ''}">${r.apports}</span>
                   ${acts(ligneOutils(r))}`
                : `<span class="bb-eti ${r.canal && r.canal !== '—' ? '' : 'creux'}">${esc(r.canal)}</span>
                   <div class="bb-cell bb-txt">${r.affaire ? `<b>${esc(r.affaire)}</b>` : '<span class="bb-eti creux">Aucune affaire</span>'}</div>
                   ${choixResponsable(r.dealId, r.ownerId)}
                   <span class="bb-mt ${r.chiffre?.texte ? '' : 'vide'}">${esc(r.chiffre?.texte || '—')}</span>
                   ${acts(ligneOutils(r))}`}
          </div>`).join('') || vide('Aucune fiche dans cette vue.');

      // ⚠ MÊME BANDEAU QUE LE TABLEAU DE BORD, LES CHARGÉS D'AFFAIRES ET LES
      // MISSIONS (08/12/2026 : « change le visuel et la présentation de cet
      // écran […] inspire-toi des écrans tableau de bord, chargés d'affaires et
      // missions »). Bandeau compact des chargés, les six vues posées DEDANS en
      // tuiles chiffrées comme les onglets de métier des missions, puis la
      // carte blanche qui le chevauche. Les données ne changent pas.
      root.innerHTML = cadre('#/btp/base', "Base de données", `${STYLE_ACCUEIL_BTP}${STYLE_CHARGES_BTP}${STYLE_BASE_BTP}
        <div class="bd ca bb${premierDessin ? ' bd-anim' : ''}">
          <section class="bd-bandeau">
            <i class="bd-halo bd-halo-1" aria-hidden="true"></i><i class="bd-halo bd-halo-2" aria-hidden="true"></i>
            <div class="bd-entete">
              <div>
                <p class="bd-sur">BTP Expertise</p>
                <h1>Base de données</h1>
              </div>
              <div class="bd-cmd">${selecteurVueBtp()}<span class="bd-date">${esc(new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</span>
                ${surArchives ? '' : `<button type="button" class="ca-nouveau" id="${surLeads ? 'b-lead' : 'b-new'}">+ ${surLeads ? 'Nouveau lead' : surOrg ? (state.vue === 'courtiers' ? 'Courtier' : 'Partenaire') : 'Contact'}</button>`}</div>
            </div>
            <div class="bb-onglets">${vues().map(v => `<button type="button" class="bb-onglet${state.vue === v.key ? ' on' : ''}" data-vue="${v.key}"
              aria-pressed="${state.vue === v.key}" style="--p:${v.puce}">
              <span class="bb-onglet-nom"><i></i>${esc(v.label)}</span><b>${compte(v.key)}</b>
            </button>`).join('')}</div>
          </section>

          <div class="bd-corps">
            <div class="card bd-carte bb-carte">
              <div class="bb-barre">
                ${searchInput('b-q', state, 'Rechercher un nom, une ville, un email…')}
                ${surOrg || surLeads ? '' : `<select id="b-canal"><option value="">Tous les canaux</option>${CHANNELS.map(c => `<option ${state.canal === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>`}
                <span class="grow"></span>
                <span class="bb-cpt">${lignes.length} ligne${lignes.length > 1 ? 's' : ''}</span>
                <button class="btn ghost sm" id="b-export">Export CSV</button>
              </div>
              ${surArchives ? `<p class="bb-note">Les fiches mises de côté. <b>Rien n'a été supprimé</b>&nbsp;: affaires, tâches et historique sont intacts, et une fiche restaurée revient exactement là où elle était.${scope.canSupprimerFiche ? ' La suppression définitive, elle, n\'est possible que d\'ici et n\'appartient qu\'à la direction.' : ''}</p>` : ''}
              ${surLeads ? `<p class="bb-note">Les demandes dont le premier entretien téléphonique n'a pas encore eu lieu&nbsp;: formulaire du site, apport d'un partenaire ou d'un courtier, ou saisie à la main. Choisissez un chargé d'affaires pour la confier&nbsp;; le lead quitte cette pile une fois l'entretien passé, et son contact devient client.</p>` : ''}
              <div class="bb-liste" style="--cols:${grille.cols}">
                <div class="bb-entetes" aria-hidden="true">${grille.tetes.map(c => Array.isArray(c) ? `<span class="a-${c[1]}">${c[0]}</span>` : `<span>${c}</span>`).join('')}</div>
                ${corps}
              </div>
            </div>
          </div>
        </div>`);
      premierDessin = false;

      bindSearch(root, 'b-q', state, draw); restoreFocus(root, state);
      root.querySelectorAll('[data-vue]').forEach(b => b.onclick = () => { state.vue = b.dataset.vue; draw(); });
      root.querySelector('#b-canal')?.addEventListener('change', e => { state.canal = e.target.value; draw(); });
      // La ligne ouvre la fiche complète ; le crayon va droit au formulaire, d'où l'on
      // peut aussi supprimer (le CRM refuse la suppression d'un contact qui porte des affaires).
      // Attribuer depuis la liste : un choix dans le selecteur suffit, la ligne
      // quitte la pile au redessin. Meme chemin que le bouton de la fiche
      // d'affaire — responsable, taches orphelines et trace dans l'historique.
      root.querySelectorAll('[data-attr]').forEach(sel => sel.onchange = async () => {
        const id = sel.value; if (!id) return;
        const d = db.byId('deals', sel.dataset.attr);
        sel.disabled = true;
        try { await assignerResponsable(d, id); toast(`« ${d.title} » attribué à ${userName(id)}`); }
        catch (e) { sel.disabled = false; return toast(e.message, 'err'); }
        draw();
      });
      // La ligne ouvre l'affaire, sauf si l'on vise le selecteur.
      root.querySelectorAll('[data-lead]').forEach(tr => tr.onclick = (e) => {
        // Le sélecteur et le lien de transmission vivent leur vie : ouvrir la
        // fiche par-dessus les avalerait.
        if (e.target.closest('select, a')) return;
        openDeal(tr.dataset.lead, draw);
      });
      root.querySelectorAll('[data-fiche]').forEach(tr => tr.onclick = (e) => {
        // Un téléphone, un e-mail et le choix du chargé d'affaires vivent leur
        // vie : ouvrir la fiche par-dessus les avalerait.
        if (e.target.closest('a, select, [data-modif], [data-archiver], [data-restaurer], [data-suppr]')) return;
        // Dans les archives les deux natures cohabitent : c'est la ligne qui dit
        // laquelle, pas l'onglet.
        const org = surArchives ? !!db.byId('organisations', tr.dataset.fiche) : surOrg;
        org ? openOrg(tr.dataset.fiche, draw) : openContact(tr.dataset.fiche, draw);
      });
      // Une ligne n'est plus un `<tr class="click">` : elle annonce
      // `role="button"`, donc elle doit répondre à Entrée et à Espace. Le test
      // sur la cible laisse les liens et le sélecteur garder leurs touches.
      root.querySelectorAll('.bb-ligne').forEach(l => l.onkeydown = (e) => {
        if ((e.key !== 'Enter' && e.key !== ' ') || e.target !== l) return;
        e.preventDefault(); l.click();
      });
      root.querySelectorAll('[data-modif]').forEach(b => b.onclick = () => (surOrg
        ? orgForm(db.byId('organisations', b.dataset.modif), draw)
        : contactForm(db.byId('contacts', b.dataset.modif), draw)));
      root.querySelectorAll('[data-archiver]').forEach(b => b.onclick = () =>
        archiverFiche(surOrg ? 'organisations' : 'contacts', b.dataset.archiver, draw));
      root.querySelectorAll('[data-restaurer]').forEach(b => b.onclick = () =>
        restaurerFiche(b.dataset.org ? 'organisations' : 'contacts', b.dataset.restaurer, draw));
      root.querySelectorAll('[data-suppr]').forEach(b => b.onclick = () =>
        supprimerDefinitivement(b.dataset.org ? 'organisations' : 'contacts', b.dataset.suppr, draw));
      root.querySelector('#b-new')?.addEventListener('click', () => nouveau());
      // Une affaire neuve nait a la premiere etape du pipeline : elle atterrit
      // donc dans cette pile, exactement comme un lead venu du site.
      root.querySelector('#b-lead')?.addEventListener('click', () => dealForm(KEY, null, {}, draw));
      // ⚠ ON ÉCARTE `mailto`, PAS `mail` (08/12/2026). Le champ à ne pas
      // exporter est le lien de transmission d'un lead ; il s'appelait `mail`,
      // comme l'adresse d'un contact, et l'e-mail de TOUTES les fiches manquait
      // donc au CSV depuis le début — sans que rien le signale. Les deux champs
      // portent maintenant deux noms.
      // ⚠ `chiffre` EST UN OBJET {texte, engagee} : exporté tel quel, le tableur
      // recevait `{"texte":"900 €","engagee":false}`. On n'en sort que le
      // montant, sous le nom que la vue donne à sa colonne.
      // ⚠ LES DATES SORTENT EN jj/mm/aaaa, ET LE PASSAGE EST GÉNÉRIQUE
      // (08/12/2026). La date de réception d'un lead partait telle quelle,
      // « 2026-12-07T08:00:00.000Z » : illisible, et un tableur français n'y voit
      // pas une date — donc ni tri ni filtre par mois. La date d'archivage avait
      // le même défaut. On ne nomme pas les deux champs : le troisième ajouté
      // repartirait en ISO sans que rien le signale, exactement comme `mailto`
      // ci-dessus. Le motif est strict (année-mois-jour, puis fin de chaîne, un
      // espace ou un T) et la date doit être valide, sinon la valeur passe
      // intacte. Une date SEULE reçoit minuit local, sans quoi elle se lirait en
      // UTC et reculerait d'un jour — c'est ce que fait déjà `fmtDate` (ui.js).
      // Le jour expédié est celui que la ligne affiche, le fuseau est le même.
      const dateCsv = (v) => {
        if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}([T ]|$)/.test(v)) return v;
        const d = new Date(v.length === 10 ? `${v}T00:00:00` : v);
        return isNaN(d.getTime()) ? v
          : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
      };
      root.querySelector('#b-export').onclick = () => csvDownload(`btp-${state.vue}.csv`,
        lignes.map(({ id, org, dealId, lead, activity, ownerId, mailto, rdvPasse, chiffre, ...reste }) => {
          const l = chiffre ? { ...reste, [mt.toLowerCase()]: chiffre.texte } : reste;
          return Object.fromEntries(Object.entries(l).map(([k, v]) => [k, dateCsv(v)]));
        }));
    };

    draw();
    return { refresh: draw, destroy: coquille.retirer };
  },
};

// ---------------------------------------------------------------- Fiches DTU
// Présentation reprise du centre de ressources du tableau de bord RGD Renova :
// les fiches sont rangées en chapitres par domaine, et une fiche s'ouvre en pleine
// page — hero, points clés à maîtriser, erreurs fréquentes à éviter.
// Les teintes ci-dessous appartiennent au contenu (le domaine du bâtiment), pas à
// l'interface : l'accent du CRM reste celui de la structure ouverte.
const DOMAINES = {
  'Maçonnerie': { icon: '🧱', tint: '#a26a3c', tagline: 'Murs porteurs, chaînages, dallages et enduits — le squelette du bâtiment' },
  'Bois': { icon: '🪵', tint: '#8e6c3c', tagline: 'Ossature, charpente, panneaux — la structure qui travaille avec l’humidité' },
  'Charpente': { icon: '🪵', tint: '#8e6c3c', tagline: 'Structures bois, ossatures et façades — la colonne vertébrale' },
  'Couverture': { icon: '🏠', tint: '#d9472b', tagline: 'Tuiles, ardoises, zinc — la première ligne de défense contre les intempéries' },
  'Étanchéité': { icon: '💧', tint: '#3b9eae', tagline: 'Toitures-terrasses, planchers extérieurs — zéro tolérance à l\'infiltration' },
  'Façades': { icon: '🏛️', tint: '#a89478', tagline: 'Enduits, revêtements, chapes — la peau visible du bâti' },
  'Fondations': { icon: '⛰️', tint: '#7a6a55', tagline: 'Semelles, dallages, cuvelage — ce sur quoi tout repose' },
  'Plâtrerie': { icon: '🧰', tint: '#9a9a9a', tagline: 'Cloisons sèches, doublages, plafonds — le plus utilisé en rénovation' },
  'Isolation': { icon: '🧥', tint: '#d9a527', tagline: 'ITI, combles, planchers — au cœur de la rénovation énergétique' },
  'Plomberie': { icon: '🚿', tint: '#3b9eae', tagline: 'Alimentation, évacuation, ANC — hygiène et confort quotidien' },
  'Chauffage': { icon: '🔥', tint: '#FD7A2C', tagline: 'Chaudières, planchers chauffants — la performance thermique' },
  'Ventilation': { icon: '🌀', tint: '#5b8def', tagline: 'VMC simple et double flux — évacuation de l\'humidité intérieure' },
  'Sols': { icon: '🟫', tint: '#8e6c3c', tagline: 'Parquets, PVC, résines — le sol qui vit tous les jours' },
  'Carrelage': { icon: '◼️', tint: '#4a4a4a', tagline: 'Sols scellés et collés — un des DTU les plus expertisés' },
  'Parquet': { icon: '🪵', tint: '#8e6c3c', tagline: 'Cloué, collé, flottant — trois familles, trois DTU distincts' },
  'Peinture': { icon: '🎨', tint: '#FD7A2C', tagline: 'Peintures, papiers peints, revêtements muraux — la finition visible' },
  'Finitions': { icon: '🎨', tint: '#FD7A2C', tagline: 'Peintures et revêtements muraux — la finition visible' },
  'Menuiseries': { icon: '🪟', tint: '#5b8def', tagline: 'Fenêtres et portes — étanchéité à l\'air et à l\'eau critique' },
  'Électricité': { icon: '⚡', tint: '#d9a527', tagline: 'NF C 15-100 — la sécurité des personnes' },
  'Fumisterie': { icon: '🔥', tint: '#b0553a', tagline: 'Conduits de fumée et raccordements — risque incendie et monoxyde' },
};
const domaineMeta = (d) => DOMAINES[d] || { icon: '📐', tint: '#7a8794', tagline: 'Normes techniques du domaine' };

const DTU_FORM = [
  { key: 'code', label: 'Numéro', required: true, half: true, placeholder: 'NF DTU 20.1' },
  { key: 'domain', label: 'Domaine', half: true, placeholder: 'Maçonnerie' },
  { key: 'title', label: 'Intitulé', required: true },
  { key: 'summary', label: 'Ce que couvre la norme', type: 'textarea', rows: 3 },
  { key: 'key_points', label: 'Points clés à maîtriser', type: 'textarea', rows: 8, hint: 'Une ligne par point, sous la forme « Titre :: explication ».' },
  { key: 'common_errors', label: 'Erreurs fréquentes à éviter', type: 'textarea', rows: 6, hint: 'Même forme : « Titre :: ce qu\'on observe ».' },
  { key: 'checkpoints', label: 'Points de contrôle du cabinet', type: 'textarea', rows: 6, hint: 'Votre pratique de terrain, une ligne par point.' },
  { key: 'link', label: 'Lien vers la norme', half: true, placeholder: 'https://…' },
  { key: 'essential', label: 'Marquer « Top 10 »', type: 'checkbox', half: true },
  { key: 'notes', label: 'Notes internes', type: 'textarea', rows: 3 },
];

// Les listes {titre, detail} s'éditent en texte : une ligne, deux points doubles.
const listeVersTexte = (l) => (Array.isArray(l) ? l : []).map(p => `${p.titre} :: ${p.detail}`).join('\n');
const texteVersListe = (t) => String(t || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
  const i = l.indexOf('::');
  return i === -1 ? { titre: l, detail: '' } : { titre: l.slice(0, i).trim(), detail: l.slice(i + 2).trim() };
});
const asListe = (v) => Array.isArray(v) ? v : [];
const enClair = (t) => esc(t).replace(/\n/g, '<br>');

// 08/12/2026 : la liste passe sur le gabarit des autres écrans BTP (bandeau,
// tuiles, carte blanche). Elle empilait 17 chapitres pleine largeur pour 34
// fiches : il fallait défiler longtemps pour en voir peu. Les domaines vivent
// désormais dans une colonne à gauche ; « Tous » garde le rangement par
// chapitre, en plus serré. La fiche ouverte, le formulaire et l'export PDF ne
// changent pas.
const ONGLETS_DTU = [
  { key: 'toutes', label: 'Toutes les fiches', puce: '#0BBBF6', test: () => true },
  { key: 'top', label: 'Top 10', puce: '#F7931E', test: f => !!f.essential },
  { key: 'acompleter', label: 'Sans contrôle du cabinet', puce: '#C9D6E3', test: f => !String(f.checkpoints || '').trim() },
];
// Le domaine ouvert est une préférence d'écran, comme l'onglet des Missions :
// localStorage, propre à ce navigateur. Depuis le 09/12/2026 l'écran n'affiche
// plus qu'un domaine à la fois ; revenir dessus doit rouvrir celui qu'on
// travaillait, pas le premier de la liste.
const CLE_DOMAINE_DTU = 'crm_btp_dtu_domaine';
const lireDomaineDtu = () => { try { return localStorage.getItem(CLE_DOMAINE_DTU) || ''; } catch { return ''; } };
const garderDomaineDtu = (d) => { try { localStorage.setItem(CLE_DOMAINE_DTU, d); } catch { /* navigation privée */ } };
const STYLE_DTU = `<style>
.dt-corps { display: grid; grid-template-columns: 236px minmax(0, 1fr); align-items: start; }
.dt-nav { position: sticky; top: 12px; display: flex; flex-direction: column; gap: 2px; padding: 14px 10px 16px; border-right: 1px solid #EEF1F5; }
.dt-nav > span { font-size: 10.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #9AA3B2; margin: 0 0 6px 10px; }
.dt-dom { all: unset; box-sizing: border-box; cursor: pointer; display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; align-items: center; gap: 9px;
  padding: 6px 8px; border-radius: 11px; font-size: 13px; font-weight: 600; color: #4A5868; transition: background .2s, color .2s, transform .2s;
  animation: bd-monte .4s cubic-bezier(.2,.8,.2,1) both; animation-delay: var(--i); }
.dt-dom em { font-style: normal; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dt-dom i { width: 28px; height: 28px; border-radius: 9px; display: grid; place-items: center; font-style: normal; font-size: 14px; background: color-mix(in srgb, var(--t) 14%, #fff); }
.dt-dom b { min-width: 24px; padding: 2px 7px; box-sizing: border-box; border-radius: 99px; text-align: center; font-size: 11.5px; font-family: var(--font-display); background: #F4F6F9; color: #9AA3B2; }
.dt-dom:hover, .dt-dom:focus-visible { background: color-mix(in srgb, var(--t) 9%, #fff); color: #262C42; transform: translateX(3px); }
.dt-dom.on { background: color-mix(in srgb, var(--t) 14%, #fff); color: #262C42; font-weight: 800; box-shadow: inset 3px 0 0 var(--t); }
.dt-dom.on b { background: var(--t); color: #fff; }
.dt-dom.vide { opacity: .45; }
.dt-fiches { padding: 6px 20px 22px; min-width: 0; }
.dt-chap { display: flex; align-items: center; gap: 12px; margin: 16px 0 10px; }
.dt-chap i { width: 36px; height: 36px; border-radius: 11px; display: grid; place-items: center; font-style: normal; font-size: 17px; background: color-mix(in srgb, var(--t) 16%, #fff); flex: none; }
.dt-chap h2 { margin: 0; font-family: var(--font-display); font-size: 17px; color: #262C42; }
.dt-chap p { margin: 1px 0 0; font-size: 12.5px; color: #9AA3B2; }
.dt-chap.grand { margin: 18px 0 14px; padding: 16px 18px; border-radius: 16px; background: linear-gradient(120deg, color-mix(in srgb, var(--t) 16%, #fff), #fff 80%); }
.dt-chap.grand i { width: 48px; height: 48px; font-size: 24px; border-radius: 14px; background: #fff; box-shadow: 0 8px 20px -14px rgba(0,0,0,.4); }
.dt-chap.grand h2 { font-size: 22px; }
.dt-grille { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 12px; }
.dt-carte { all: unset; box-sizing: border-box; cursor: pointer; position: relative; display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 14px 16px 12px 18px;
  border-radius: 16px; background: #fff; border: 1px solid #EEF1F5; overflow: hidden; transition: transform .25s, box-shadow .25s, border-color .25s;
  animation: bd-monte .45s cubic-bezier(.2,.8,.2,1) both; animation-delay: var(--i); }
.dt-carte::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--t); transform-origin: top; transform: scaleY(.35); transition: transform .3s; }
.dt-carte:hover, .dt-carte:focus-visible { transform: translateY(-3px); border-color: color-mix(in srgb, var(--t) 40%, #fff); box-shadow: 0 18px 34px -24px rgba(0,40,60,.5); }
.dt-carte:hover::before, .dt-carte:focus-visible::before { transform: scaleY(1); }
.dt-tete { display: flex; align-items: center; gap: 8px; }
.dt-code { font-family: var(--font-display); font-size: 14px; font-weight: 700; color: var(--t); white-space: nowrap; }
.dt-top { padding: 2px 8px; border-radius: 99px; font-size: 10.5px; font-weight: 800; background: #FEF1E2; color: #C2410C; white-space: nowrap; }
.dt-titre { font-size: 14px; font-weight: 700; line-height: 1.3; color: #262C42; }
.dt-res { font-size: 12.5px; line-height: 1.45; color: var(--muted); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.dt-pied { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: auto; padding-top: 8px; border-top: 1px solid #F1F3F6; }
.dt-pied span { display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: 99px; font-size: 11.5px; font-weight: 700; }
.dt-pied .ok { background: #E3F6EE; color: #0E7A55; } .dt-pied .err { background: var(--red-soft); color: var(--red); }
.dt-pied .ctl { background: #E3F4FC; color: #00729F; } .dt-pied .manque { background: #F4F6F9; color: #9AA3B2; font-weight: 600; }
.dt-pied em { margin-left: auto; font-style: normal; font-size: 12px; font-weight: 700; color: var(--t); opacity: 0; transform: translateX(-6px); transition: opacity .25s, transform .25s; }
.dt-carte:hover .dt-pied em, .dt-carte:focus-visible .dt-pied em { opacity: 1; transform: none; }
.dt-dom-sel { display: none; }
@media screen and (max-width: 900px) {
  .dt-corps { grid-template-columns: minmax(0, 1fr); }
  .dt-nav { display: none; }
  .dt-fiches { padding: 4px 14px 18px; }
  /* Sur telephone ce selecteur remplace a lui seul la colonne des domaines :
     c'est la commande principale de l'ecran, pas un filtre d'appoint. Il porte
     donc le bandeau de l'ecran, et la pastille du domaine ouvert a gauche
     (--t, posee en ligne) -- la meme couleur que dans la colonne de gauche. */
  .dt-dom-sel {
    display: block; flex: 1 1 auto; width: auto; max-width: none;
    height: 46px; padding: 0 42px 0 36px; border: 0; border-radius: 13px;
    -webkit-appearance: none; appearance: none;
    background:
      url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23ffffff' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E") no-repeat right 14px center / 15px,
      radial-gradient(circle at 18px 50%, var(--t, #FFFFFF) 0 5px, rgba(255,255,255,0) 5.5px),
      linear-gradient(115deg, var(--accent-ink, #004B62) 0%, #006B88 55%, #0092B8 100%);
    color: #fff; font: 800 15.5px/46px inherit; letter-spacing: .005em;
    box-shadow: 0 7px 18px rgba(0, 75, 98, .26);
  }
  /* La liste qui se deroule reste celle du telephone : on ne peut pas la
     dessiner, mais on peut au moins garantir qu'elle est lisible. */
  .dt-dom-sel option { color: #26324A; background: #fff; font-weight: 600; }
  .dt-dom-sel:focus-visible { outline: 3px solid #0BBBF6; outline-offset: 2px; }
}
@media (prefers-reduced-motion: reduce) { .dt-dom, .dt-carte { animation: none; } }
</style>`;

export const btpDtuPage = {
  title: () => 'BTP Expertise — DTU',
  render(root) {
    if (guard(root)) return {};
    const coquille = poser(root);
    const state = { q: '', domaine: lireDomaineDtu(), onglet: 'toutes', fiche: null, focus: null };
    let premierDessin = true;

    const editer = (f, apres) => {
      const valeurs = f ? { ...f, key_points: listeVersTexte(f.key_points), common_errors: listeVersTexte(f.common_errors) } : {};
      const m = openModal(f ? `Fiche ${f.code}` : 'Nouvelle fiche', `<form class="form" id="dtu-form">${grilleBtp(DTU_FORM, valeurs)}
        <div class="form-actions">${f ? '<button type="button" class="btn ghost" id="dtu-del">Supprimer</button>' : ''}
        <button type="button" class="btn ghost" data-close>Annuler</button><button class="btn" type="submit">Enregistrer</button></div></form>`, { wide: true });
      lierSegments(m);
      m.querySelector('#dtu-form').onsubmit = async (e) => {
        e.preventDefault();
        const v = lireGrille(e.target, DTU_FORM);
        v.key_points = texteVersListe(v.key_points);
        v.common_errors = texteVersListe(v.common_errors);
        try {
          if (f) await db.update('dtu_sheets', f.id, v); else await db.insert('dtu_sheets', { ...v, position: 999 });
          closeModal(true); toast('Fiche enregistrée'); apres();
        } catch (err) { toast(err.message, 'err'); }
      };
      m.querySelector('#dtu-del')?.addEventListener('click', async () => {
        if (!await confirm(`Supprimer la fiche ${f.code} ?`)) return;
        await db.remove('dtu_sheets', f.id); closeModal(true); toast('Fiche supprimée'); state.fiche = null; apres();
      });
    };

    // ---- La veille : ce que le robot a constaté et réécrit
    //
    // ⚠ LA FICHE DIT QU'ELLE A ÉTÉ RÉÉCRITE PAR UN ROBOT, ET QUAND. Décidé le
    // 25/09/2026 : la veille publie sans relecture humaine. Le lecteur doit donc
    // pouvoir faire la différence entre une fiche rédigée par le cabinet et une
    // fiche remise à jour automatiquement — sans quoi il accorderait la même
    // confiance aux deux, sur un sujet où se tromper engage sa responsabilité.
    //
    // ⚠ ET IL DOIT POUVOIR REVENIR EN ARRIÈRE. `dtu_revisions` garde le contenu
    // d'avant en entier ; « Restaurer » le repose. C'est le filet qui rend la
    // publication automatique tenable.
    const revisionsDe = (f) => db.t('dtu_revisions')
      .filter(r => r.sheet_id === f.id)
      .sort((a, b) => String(b.cree_le).localeCompare(String(a.cree_le)));

    const restaurer = async (rev, apres) => {
      const avant = rev.avant || {};
      try {
        await db.update('dtu_sheets', rev.sheet_id, {
          title: avant.title, summary: avant.summary,
          key_points: avant.key_points, common_errors: avant.common_errors,
          checkpoints: avant.checkpoints,
          version: rev.version_avant || null,
          maj_auto_le: null,
        });
        await db.remove('dtu_revisions', rev.id);
        toast('Version précédente restaurée');
        apres();
      } catch (e) { toast(e.message, 'err'); }
    };

    const bandeauVeille = (f, apres) => {
      const revs = revisionsDe(f);
      const derniere = revs[0];
      if (!f.verifie_le && !derniere) return '';
      const auto = f.maj_auto_le && derniere;
      return `<div class="dtu-veille ${auto ? 'est-auto' : ''}">
        <div>
          ${auto
            ? `<b>Réécrite automatiquement le ${esc(fmtDate(f.maj_auto_le))}</b>
               <div class="s">${esc(derniere.constat || 'Changement constaté au catalogue.')}</div>`
            : `<b>Vérifiée le ${esc(fmtDate(f.verifie_le))}</b>
               <div class="s">Aucun changement constaté depuis.</div>`}
          ${f.version ? `<div class="s muted">Version suivie : ${esc(f.version)}</div>` : ''}
        </div>
        <span class="grow"></span>
        ${derniere?.source ? `<a class="btn ghost sm" href="${esc(derniere.source)}" target="_blank" rel="noopener">La source ↗</a>` : ''}
        ${auto ? `<button type="button" class="btn ghost sm" data-dtu-restaurer="${esc(String(derniere.id))}">Restaurer l’ancienne</button>` : ''}
      </div>`;
    };

    // ---- Une fiche, en pleine page
    const section = (titre, kicker, icone, items, type, tint) => asListe(items).length ? `
      <section class="fiche-section ${type}">
        <div class="fiche-section-head">
          <span class="fiche-section-icon" style="background:${tint}1e;color:${tint}">${icone}</span>
          <div><div class="fiche-section-kicker">${kicker}</div><h2>${esc(titre)}</h2></div>
        </div>
        <div class="fiche-points">${asListe(items).map((p, i) => `
          <div class="fiche-point">
            <span class="fiche-point-num" style="background:${tint}1e;color:${tint}">${i + 1}</span>
            <div><div class="fiche-point-title">${esc(p.titre)}</div>${p.detail ? `<div class="fiche-point-detail">${enClair(p.detail)}</div>` : ''}</div>
          </div>`).join('')}</div>
      </section>` : '';

    const ficheHtml = (f) => {
      const meta = domaineMeta(f.domain);
      const perso = (f.checkpoints || '').split('\n').filter(Boolean);
      return `
        <div class="fiche-topbar">
          <button type="button" class="btn ghost sm" id="f-back">← Toutes les fiches</button>
          <span class="grow"></span>
          ${f.link ? `<a class="btn ghost sm" href="${esc(f.link)}" target="_blank" rel="noopener">Voir la norme ↗</a>` : ''}
          <button type="button" class="btn ghost sm" id="f-pdf">⬇ PDF</button>
          <button type="button" class="btn sm" id="f-edit">Modifier</button>
        </div>
        <article class="fiche-detail">
          <header class="fiche-hero" style="background:linear-gradient(135deg,${meta.tint}18 0%,${meta.tint}08 100%)">
            <div class="fiche-hero-icon" style="background:${meta.tint}25;color:${meta.tint}">${meta.icon}</div>
            <div>
              <div class="fiche-hero-meta">
                <span class="fiche-hero-eyebrow" style="color:${meta.tint}">Normes DTU</span>
                ${f.domain ? `<span class="fiche-hero-sep">·</span><span>${esc(f.domain)}</span>` : ''}
                ${f.essential ? '<span class="fiche-hero-badge">★ Top 10</span>' : ''}
              </div>
              <h1 class="fiche-hero-title"><span style="color:${meta.tint}">${esc(f.code)}</span> — ${esc(f.title)}</h1>
              ${f.summary ? `<p class="fiche-hero-resume">${enClair(f.summary)}</p>` : ''}
            </div>
          </header>
          <div class="fiche-content">
            ${bandeauVeille(f)}
            ${section('Points clés à maîtriser', 'À MAÎTRISER', '✓', f.key_points, 'ok', meta.tint)}
            ${section('Erreurs fréquentes à éviter', 'À ÉVITER', '⚠', f.common_errors, 'err', 'var(--red)')}
            ${section('Points de contrôle du cabinet', 'SUR PLACE', '☑', perso.map(l => ({ titre: l, detail: '' })), 'perso', 'var(--accent)')}
            ${!perso.length ? '<div class="card"><div class="empty">Aucun point de contrôle du cabinet. « Modifier » pour y mettre votre pratique de terrain.</div></div>' : ''}
            ${f.notes ? `<section class="fiche-section"><div class="fiche-section-head"><div><div class="fiche-section-kicker">INTERNE</div><h2>Notes</h2></div></div><p>${enClair(f.notes)}</p></section>` : ''}
          </div>
        </article>`;
    };

    // Export : mise en page reprise de l'export PDF du tableau de bord RGD Renova.
    // Chaque fiche est un tableau : le thead et le tfoot se répètent sur chaque page
    // (seule méthode fiable en impression), d'où le bandeau de pied sur toutes les
    // pages. @page sans marge supprime les mentions automatiques du navigateur.
    const exporter = (fiches) => {
      const SAUT = String.fromCharCode(10);
      const jour = new Date().toLocaleDateString('fr-FR');
      // Groupées par domaine pour que les fiches d'un même métier se suivent
      const noms = [...new Set(fiches.map(f => f.domain || 'Sans domaine'))];
      const groupes = noms.map(d => [d, domaineMeta(d), fiches.filter(f => (f.domain || 'Sans domaine') === d)]);

      const section = (kicker, titre, icone, cls, items) => asListe(items).length ? `
        <section class="pdf-section">
          <div class="pdf-section-header">
            <div class="pdf-section-icon ${cls}-icon">${icone}</div>
            <div>
              <div class="pdf-section-kicker ${cls}-kicker">${kicker}</div>
              <h2 class="pdf-section-title">${esc(titre)}</h2>
            </div>
          </div>
          <div class="pdf-points">${asListe(items).map((p, i) => `
            <div class="pdf-point">
              <span class="pdf-point-num ${cls}-num">${String(i + 1).padStart(2, '0')}</span>
              <div class="pdf-point-body">
                <div class="pdf-point-title">${esc(p.titre)}</div>
                ${p.detail ? `<div class="pdf-point-detail">${enClair(p.detail)}</div>` : ''}
              </div>
            </div>`).join('')}</div>
        </section>` : '';

      const page = (f, meta) => {
        const perso = (f.checkpoints || '').split(SAUT).filter(Boolean);
        return `<table class="pdf-doc" style="--t:${meta.tint}">
          <thead><tr><td><div class="pdf-header-spacer"></div></td></tr></thead>
          <tfoot><tr><td>
            <div class="pdf-footer">
              <span class="pdf-footer-logo-wrap"><img class="pdf-footer-logo" src="assets/logos/btp.png" alt="BTP Expertise" onerror="this.remove()"></span>
              <span class="pdf-footer-text"><strong>Document interne</strong><br>${esc(f.code)} · édité le ${jour}</span>
            </div>
          </td></tr></tfoot>
          <tbody><tr><td>
            <div class="pdf-hero">
              <div class="pdf-hero-icon">${meta.icon}</div>
              <div class="pdf-hero-body">
                <div class="pdf-hero-kicker">NORMES DTU${f.domain ? ` · ${esc(f.domain.toUpperCase())}` : ''}${f.essential ? ' · ★ TOP 10' : ''}</div>
                <h1 class="pdf-hero-title"><span class="pdf-hero-code">${esc(f.code)}</span> — ${esc(f.title)}</h1>
                ${f.summary ? `<p class="pdf-hero-resume">${enClair(f.summary)}</p>` : ''}
              </div>
            </div>
            <div class="pdf-content-inner">
              ${section('À MAÎTRISER', 'Points clés à maîtriser', '✓', 'pdf-check', f.key_points)}
              ${section('À ÉVITER', 'Erreurs fréquentes à éviter', '⚠', 'pdf-warn', f.common_errors)}
              ${section('SUR PLACE', 'Points de contrôle du cabinet', '☑', 'pdf-site', perso.map(l => ({ titre: l, detail: '' })))}
              ${f.link ? `<p class="pdf-lien">Texte officiel : ${esc(f.link)}</p>` : ''}
            </div>
          </td></tr></tbody>
        </table>`;
      };

      const zone = document.getElementById('print-root') || Object.assign(document.createElement('div'), { id: 'print-root' });
      // Le document commence directement par la première fiche : ni couverture ni
      // sommaire, ils ne faisaient qu'ajouter des pages à faire défiler.
      zone.innerHTML = groupes.map(([, meta, l]) => l.map(f => page(f, meta)).join('')).join('');

      if (!zone.parentNode) document.body.appendChild(zone);
      document.body.classList.add('impression');
      const fini = () => { document.body.classList.remove('impression'); window.removeEventListener('afterprint', fini); };
      window.addEventListener('afterprint', fini);
      setTimeout(() => window.print(), 60);
    };

    const draw = () => {
      const toutes = db.t('dtu_sheets').slice()
        .sort((a, b) => (a.position || 0) - (b.position || 0) || String(a.code).localeCompare(String(b.code)));

      if (state.fiche) {
        const f = db.byId('dtu_sheets', state.fiche);
        if (!f) { state.fiche = null; return draw(); }
        root.innerHTML = cadre('#/btp/dtu', 'DTU', ficheHtml(f));
        root.querySelector('#f-back').onclick = () => { state.fiche = null; draw(); };
        root.querySelector('#f-edit').onclick = () => editer(f, draw);
        root.querySelector('#f-pdf').onclick = () => exporter([f]);
        // ⚠ `data-dtu-restaurer` ET NON `data-restaurer` : ce dernier sert
        // déjà aux fiches archivées de la base BTP. Deux écrans, deux gestes, un
        // seul nom d'attribut : la collision ne se verrait que le jour où les
        // deux cohabiteraient dans la même page.
        root.querySelectorAll('[data-dtu-restaurer]').forEach(b => b.onclick = () => {
          const rev = db.t('dtu_revisions').find(r => String(r.id) === b.dataset.dtuRestaurer);
          if (rev) restaurer(rev, draw);
        });
        return;
      }

      const ts = terms(state.q);
      const onglet = ONGLETS_DTU.find(o => o.key === state.onglet) || ONGLETS_DTU[0];
      // Les domaines dans l'ordre des fiches (position), comme les anciens chapitres.
      const domaines = [...new Set(toutes.map(f => f.domain || 'Sans domaine'))];
      const avantDomaine = toutes.filter(onglet.test)
        .filter(f => hit([f.code, f.title, f.domain, f.summary, f.checkpoints, f.notes,
          listeVersTexte(f.key_points), listeVersTexte(f.common_errors)], ts));
      const domOf = (f) => f.domain || 'Sans domaine';
      // ⚠ UN DOMAINE EST TOUJOURS OUVERT. Celui qu'on retient peut avoir disparu
      // (fiche déplacée, domaine renommé) : on retombe alors sur le premier.
      if (!domaines.includes(state.domaine)) state.domaine = domaines[0] || '';
      // Chercher, ou demander le Top 10, porte sur TOUTES les fiches : limité au
      // domaine ouvert, « Top 10 » en rendrait zéro ou une, et un numéro qu'on
      // ne sait pas classer resterait introuvable.
      const horsDomaine = !!ts.length || state.onglet !== 'toutes';
      const liste = horsDomaine ? avantDomaine : avantDomaine.filter(f => domOf(f) === state.domaine);
      const nbDom = (d) => avantDomaine.filter(f => domOf(f) === d).length;

      let n = 0;
      const carteDtu = (f) => {
        const meta = domaineMeta(f.domain);
        const pts = asListe(f.key_points).length, errs = asListe(f.common_errors).length;
        const ctl = (f.checkpoints || '').split('\n').filter(l => l.trim()).length;
        return `<button type="button" class="dt-carte" data-f="${f.id}" style="--t:${meta.tint};--i:${Math.min(n++, 14) * 0.03}s">
          <span class="dt-tete"><span class="dt-code">${esc(f.code)}</span>${f.essential ? '<span class="dt-top">★ Top 10</span>' : ''}</span>
          <span class="dt-titre">${esc(f.title)}</span>
          ${f.summary ? `<span class="dt-res">${esc(f.summary)}</span>` : ''}
          <span class="dt-pied">${pts ? `<span class="ok">✓ ${pts}</span>` : '<span class="manque">à documenter</span>'}${errs ? `<span class="err">⚠ ${errs}</span>` : ''}${ctl ? `<span class="ctl">☑ ${ctl}</span>` : ''}<em>Lire →</em></span>
        </button>`;
      };
      const chapitre = (d, grand) => {
        const meta = domaineMeta(d === 'Sans domaine' ? '' : d);
        return `<div class="dt-chap${grand ? ' grand' : ''}" style="--t:${meta.tint}"><i>${meta.icon}</i><div><h2>${esc(d)}</h2><p>${esc(meta.tagline)}</p></div></div>`;
      };
      const contenu = !liste.length
        ? `<div class="bb-vide">${toutes.length ? 'Aucune fiche ne correspond.' : 'Aucune fiche. Lancez <code>supabase/lot7-btp-dtu.sql</code> pour charger le référentiel, ou créez la première.'}</div>`
        : !horsDomaine
          ? `${chapitre(state.domaine, true)}<div class="dt-grille">${liste.map(carteDtu).join('')}</div>`
          : domaines.filter(d => nbDom(d) && liste.some(f => domOf(f) === d)).map(d => `${chapitre(d)}<div class="dt-grille">${liste.filter(f => domOf(f) === d).map(carteDtu).join('')}</div>`).join('');

      root.innerHTML = cadre('#/btp/dtu', 'DTU', `${STYLE_ACCUEIL_BTP}${STYLE_CHARGES_BTP}${STYLE_BASE_BTP}${STYLE_DTU}
        <div class="bd ca bb dt${premierDessin ? ' bd-anim' : ''}">
          <section class="bd-bandeau">
            <i class="bd-halo bd-halo-1" aria-hidden="true"></i><i class="bd-halo bd-halo-2" aria-hidden="true"></i>
            <div class="bd-entete">
              <div>
                <p class="bd-sur">BTP Expertise &middot; documentation</p>
                <h1>Fiches DTU</h1>
              </div>
              <div class="bd-cmd">
                <button type="button" class="bd-date" id="b-pdf" style="border:0;cursor:pointer">⬇ Exporter en PDF</button>
                <button type="button" class="ca-nouveau" id="b-new">+ Fiche</button>
              </div>
            </div>
            <div class="bb-onglets">${ONGLETS_DTU.map(o => `<button type="button" class="bb-onglet${state.onglet === o.key ? ' on' : ''}" data-onglet="${o.key}"
              aria-pressed="${state.onglet === o.key}" style="--p:${o.puce}">
              <span class="bb-onglet-nom"><i></i>${esc(o.label)}</span><b>${toutes.filter(o.test).length}</b>
            </button>`).join('')}</div>
          </section>
          <div class="bd-corps">
            <div class="card bd-carte bb-carte">
              <div class="bb-barre">
                ${searchInput('b-q', state, 'Rechercher un numéro, un mot du titre, un point de contrôle…')}
                <select id="b-dom" class="dt-dom-sel" aria-label="Domaine" style="--t:${domaineMeta(state.domaine === 'Sans domaine' ? '' : state.domaine).tint}">${domaines.map(d => `<option ${state.domaine === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>
                <span class="grow"></span>
                <span class="bb-cpt">${liste.length} fiche${liste.length > 1 ? 's' : ''}</span>
              </div>
              <div class="dt-corps">
                <nav class="dt-nav" aria-label="Domaines">
                  <span>Domaines</span>
                  ${domaines.map((d, i) => { const meta = domaineMeta(d === 'Sans domaine' ? '' : d); const k = nbDom(d); return `<button type="button" class="dt-dom${state.domaine === d && !horsDomaine ? ' on' : ''}${k ? '' : ' vide'}" data-dom="${esc(d)}" style="--t:${meta.tint};--i:${0.03 + i * 0.02}s"><i>${meta.icon}</i><em>${esc(d)}</em><b>${k}</b></button>`; }).join('')}
                </nav>
                <div class="dt-fiches">${contenu}</div>
              </div>
            </div>
          </div>
        </div>`);
      premierDessin = false;

      bindSearch(root, 'b-q', state, draw); restoreFocus(root, state);
      // ⚠ CHOISIR UN DOMAINE VIDE LA RECHERCHE ET REVIENT A « Toutes les fiches ».
      // Sans ça, cliquer sur Plomberie pendant une recherche ne changerait rien
      // à l'écran : les résultats passent outre le domaine, et on cliquerait
      // dans le vide sans comprendre pourquoi.
      const choisirDomaine = (d) => {
        state.domaine = d; state.q = ''; state.onglet = 'toutes';
        garderDomaineDtu(d); draw();
      };
      root.querySelector('#b-dom').onchange = e => choisirDomaine(e.target.value);
      root.querySelectorAll('[data-dom]').forEach(b => b.onclick = () => choisirDomaine(b.dataset.dom));
      root.querySelectorAll('[data-onglet]').forEach(b => b.onclick = () => { state.onglet = b.dataset.onglet; draw(); });
      root.querySelector('#b-new').onclick = () => editer(null, draw);
      root.querySelector('#b-pdf').onclick = () => exporter(liste);
      root.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { state.fiche = b.dataset.f; draw(); });
    };

    draw();
    return { refresh: draw, destroy: coquille.retirer };
  },
};

// ---------------------------------------------------------------- Mails & modèles
// Les séquences du cabinet, rangées comme dans le dossier d'origine : trois
// dossiers, chacun sa couleur, et à l'intérieur la chronologie des envois avec
// la référence de chaque mail (C1…C5, E1…E14, B1…B14).
// ⚠ LES TROIS COULEURS SONT CELLES DES METIERS BTP, pas des teintes libres.
// L'AMO etait en violet #7B4FAE : le violet a ete retire des metiers BTP
// ailleurs dans le CRM, il revenait ici. L'AMO est orange, l'expertise bleue,
// et l'amont (avant le rendez-vous) prend le bleu nuit de la charte -- un
// second orange se serait confondu avec l'AMO.
const SEQUENCES = [
  { theme: 'Avant le rendez-vous téléphonique', court: 'Avant le RDV', icon: '☎', tint: '#0E9F6E',
    sous: 'De la prise de rendez-vous au premier échange' },
  { theme: 'Séquence expertise', court: 'Expertise', icon: '🔍', tint: '#039BE5',
    sous: 'Du devis à la remise du rapport' },
  { theme: 'Séquence AMO', court: 'AMO', icon: '🏗', tint: '#F7931E',
    sous: "De la proposition d'accompagnement au suivi post-mission" },
];
const sequenceDe = (theme) => SEQUENCES.find(s => s.theme === theme)
  || { theme, court: theme, icon: '✉', tint: '#7a8794', sous: '' };

// Les styles de cet ecran vivent ICI et non dans css/app.css : la feuille est
// partagee et en chantier dans d'autres sessions. Deux classes (.ml .mail-*)
// suffisent a passer devant les regles d'app.css, qui n'en portent qu'une.
const STYLE_MAILS_BTP = `<style>
.ml .mail-suite { margin-top: 0; }
.ml .mail-etape { padding: 11px 16px 11px 14px; gap: 12px; align-items: center; border-radius: 0; }
.ml .mail-etape + .mail-etape { border-top: 1px solid var(--line); }
.ml .mail-etape-corps { gap: 1px; }
.ml .mail-etape-corps b { font-size: 13.5px; line-height: 1.3; }
.ml .mail-etape-objet, .ml .mail-etape-quand { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Le « quand » etait en gris minuscule sous l'objet. C'est lui qui fait choisir
   un modele : il remonte sous le titre, a la taille de l'objet qu'il remplace. */
.ml .mail-etape-quand { font-size: 12.5px; color: var(--muted); }
.ml .mail-seq-tete h2 { font-size: 16px; }
@supports not (color: color-mix(in srgb, #000 10%, #fff)) {
  .ml .mail-part { background: #F1F4F8; border-color: #E2E8F0; }
}
/* Le mode affiche est celui de la base, pas un « auto / manuel » reconstruit :
   Conditionnel et Recurrent ont leur propre couleur, sinon ils se lisaient
   comme du manuel. */
.ml .mail-mode { flex-shrink: 0; font-size: 11px; font-weight: 700; letter-spacing: .02em;
  padding: 3px 10px; border-radius: 999px; background: #F1F4F8; color: #6B7686; white-space: nowrap; }
.ml .mail-mode.auto { background: #E4F7EC; color: #1C7A47; }
/* ⚠ PAS LA CLASSE main : app.css:156 la definit pour la mise en page
   (flex: 1; display: flex). L'etiquette heritait de sa largeur et
   s'etirait jusqu'au bord de la ligne. */
.ml .mail-mode.ml-avous { background: #FFF1DD; color: #9A5A00; }
/* L'entete de section etait du texte noir sur blanc. Elle reprend la tuile
   d'icone carree des fiches DTU, et une teinte du moment qui s'efface vers la
   droite -- le seul ecran BTP dont le corps ne portait ni icone ni degrade. */
.ml .mail-seq-tete { position: relative; overflow: hidden; display: flex; align-items: center;
  gap: 13px; padding: 13px 16px; margin: 0; border-bottom: 1px solid var(--line); }
.ml .mail-seq-tete::before { content: ''; position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(100deg, var(--u, #039BE5) 0%, transparent 58%); opacity: .12; }
.ml .mail-seq-tete > * { position: relative; }
.ml .mail-seq-ico { flex-shrink: 0; width: 42px; height: 42px; border-radius: 13px;
  display: grid; place-items: center; font-size: 19px; line-height: 1; color: #fff;
  background: var(--u, #039BE5); box-shadow: 0 6px 15px rgba(0, 75, 98, .26); }
.ml .mail-seq-tete p { margin: 2px 0 0; }
.ml .mail-repart { display: flex; gap: 6px; flex-shrink: 0; }
.ml .mail-part { font-size: 11.5px; font-weight: 700; padding: 3px 9px; border-radius: 999px;
  color: var(--t); background: color-mix(in srgb, var(--t) 13%, #fff);
  border: 1px solid color-mix(in srgb, var(--t) 28%, #fff); white-space: nowrap; }
/* Le filet du metier, comme la carte DTU : il rend la ligne AMO et la ligne
   expertise distinctes AVANT meme de lire la reference. */
.ml .mail-etape { box-shadow: inset 3px 0 0 var(--t); }
.ml .mail-etape:nth-child(even) { background: #FAFCFE; }
.ml .mail-etape:hover { background: #F2F8FC; }
.ml .mail-mode::before { content: ''; display: inline-block; width: 6px; height: 6px;
  border-radius: 50%; margin-right: 6px; vertical-align: 1px; background: currentColor; }
/* Les deux tableaux du moment. La hauteur est celle du plus long, et chaque
   colonne porte la couleur de son metier en haut et dans son entete. */
.ml .mail-cols { display: grid; grid-template-columns: repeat(var(--n, 2), minmax(0, 1fr)); }
.ml .mail-col { min-width: 0; box-shadow: inset 0 3px 0 var(--t); }
.ml .mail-col + .mail-col { border-left: 1px solid var(--line); }
.ml .mail-col-tete { position: relative; overflow: hidden; display: flex; align-items: center;
  gap: 8px; padding: 9px 14px 8px; border-bottom: 1px solid var(--line); }
.ml .mail-col-tete::before { content: ''; position: absolute; inset: 0; background: var(--t); opacity: .09; }
.ml .mail-col-nom { position: relative; font-size: 11.5px; font-weight: 800;
  letter-spacing: .09em; text-transform: uppercase; color: var(--t); }
.ml .mail-col-tete b { position: relative; margin-left: auto; font-size: 13px;
  font-weight: 800; color: var(--t); }
/* Dans une colonne, le filet du metier ferait doublon avec l'entete et la
   barre du haut : il sort, et la place revient au titre. */
.ml .mail-col .mail-etape { box-shadow: none; padding-left: 14px; }
.ml .bb-carte { padding: 0; overflow: hidden; }
.ml .bb-barre { padding: 12px 16px; border-bottom: 1px solid var(--line); }
@media screen and (max-width: 820px) {
  /* Une ligne tenait sur 173 a 309 px : titre casse sur trois lignes, objet sur
     trois, « quand » sur deux. Le « quand » part -- il est dans la fiche du
     modele -- le titre garde deux lignes, et l'objet une seule. */
  .ml .mail-etape { display: grid; grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 3px 10px; padding: 10px 14px 11px 12px; }
  .ml .mail-etape-ref { grid-area: 1 / 1; }
  .ml .mail-etape-corps b { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
    overflow: hidden; }
  /* ⚠ L'OBJET ET LE BOUTON PARTAGENT LA DEUXIEME RANGEE. Le bouton seul sur sa
     rangee ajoutait 36 px a chacune des 14 lignes, pour un geste qui se fait
     de toute facon depuis la fiche (c'est la qu'on choisit le dossier et le
     destinataire). */
  .ml .mail-etape-corps { display: contents; }
  .ml .mail-etape-corps b { grid-area: 1 / 2; }
  .ml .mail-etape-quand { grid-area: 2 / 2 / 3 / 4; display: block; white-space: normal;
    -webkit-line-clamp: 2; -webkit-box-orient: vertical; display: -webkit-box; }
  .ml .mail-mode { grid-area: 1 / 3; align-self: start; }
  .ml .mail-etape::before { left: 15px; }
  /* En flex, la tuile, le titre, le sous-titre et les pastilles se partageaient
     375 px : titre sur deux lignes, sous-titre sur quatre. */
  .ml .mail-seq-tete { display: grid; grid-template-columns: auto minmax(0, 1fr);
    gap: 0 11px; align-items: center; padding: 12px 14px; }
  .ml .mail-seq-ico { grid-row: 1; width: 38px; height: 38px; font-size: 17px; border-radius: 12px; }
  .ml .mail-seq-tete > div { grid-column: 2; grid-row: 1; }
  .ml .mail-seq-tete .grow { display: none; }
  .ml .mail-repart { grid-column: 1 / -1; grid-row: 2; margin-top: 9px; }
  /* Deux colonnes de 187 px couperaient tous les titres : elles s'empilent. */
  .ml .mail-cols { grid-template-columns: minmax(0, 1fr); }
  .ml .mail-col + .mail-col { border-left: 0; border-top: 1px solid var(--line); }
  .ml .mail-col .mail-etape { padding-left: 12px; }
}
</style>`;

// Les quatre moments du dossier. `mail_templates.moment` porte la valeur
// depuis supabase/lot12-mails-moment.sql (09/12/2026) ; momentDe() ne deduit
// plus que pour un modele qui ne l'a pas.
const MOMENTS_MAIL = [
  { key: 'avant', label: 'Avant le rendez-vous', puce: '#6FE3B6', tuile: '#0E9F6E', icon: '☎',
    sous: 'Du créneau réservé au premier échange' },
  { key: 'proposition', label: 'La proposition', puce: '#7FD3F0', tuile: '#0D6E9E', icon: '✎',
    sous: 'Le devis ou la proposition, et ses relances' },
  { key: 'mission', label: 'Pendant la mission', puce: '#0BBBF6', tuile: '#039BE5', icon: '⚙',
    sous: 'Du démarrage aux points d’avancement' },
  { key: 'fin', label: 'Fin de mission', puce: '#00729F', tuile: '#00729F', icon: '✓',
    sous: 'Le livrable, la clôture et l’après' },
];
const momentDe = (m) => {
  // La colonne `moment` fait foi depuis le 09/12/2026. Ce qui suit n'est qu'un
  // repli pour les modeles qui ne la portent pas : import ancien, ou creation
  // sans choix explicite.
  if (MOMENTS_MAIL.some(o => o.key === m.moment)) return m.moment;
  const p = m.position || 0;
  if (String(m.theme || '').startsWith('Avant')) return p <= 40 ? 'avant' : 'proposition';
  if (p <= 30) return 'proposition';
  // ⚠ LE SEUIL DE LA FIN DIFFERE ENTRE LES DEUX SEQUENCES : en expertise, la
  // remise du rapport (E10, position 100) ouvre la fin ; en AMO, c'est la fin
  // de mission (B12, position 120). Un seuil unique rangeait E10 et E11 dans
  // « Pendant la mission ».
  return p < (m.theme === 'Séquence expertise' ? 100 : 120) ? 'mission' : 'fin';
};

const MAIL_FORM = [
  { key: 'theme', label: 'Séquence', type: 'select', options: SEQUENCES.map(s => s.theme), required: true, half: true },
  { key: 'ref', label: 'Référence', half: true, placeholder: 'E7' },
  { key: 'title', label: 'Nom du modèle', required: true },
  { key: 'trigger_text', label: 'Quand l\'envoyer', half: true, placeholder: 'Trois jours après le devis, sans réponse' },
  // ⚠ LES CINQ MODES DE LA BASE, pas deux. Le select n'offrait que « Manuel »
  // et « Automatique » : ouvrir un modele « Conditionnel », « Récurrent » ou
  // « Manuel / conditionnel » le laissait sur l'option vide, et l'enregistrer
  // effaçait son mode.
  { key: 'mode', label: 'Mode', type: 'select', half: true,
    options: ['Automatique', 'Conditionnel', 'Récurrent', 'Manuel / conditionnel', 'Manuel'] },
  { key: 'moment', label: 'Moment du dossier', type: 'select', half: true,
    hint: 'Vide : déduit de la séquence et de la position',
    options: MOMENTS_MAIL.map(o => [o.key, o.label]) },
  { key: 'subject', label: 'Objet du mail' },
  { key: 'body', label: 'Corps du mail', type: 'textarea', rows: 16, required: true },
];

export const btpMailsPage = {
  title: () => 'BTP Expertise — Mails & modèles',
  render(root) {
    if (guard(root)) return {};
    const coquille = poser(root);
    const state = { seq: MOMENTS_MAIL[0].key, q: '', modele: null, focus: null, dossier: null, dest: '', saisie: {} };
    // Ouvert depuis « Relancer » (Missions) : le modèle et le dossier arrivent
    // dans l'adresse, le destinataire se tire du dossier comme au choix manuel.
    {
      const p = new URLSearchParams(location.hash.split('?')[1] || '');
      const dossier = p.get('dossier'), modele = p.get('modele');
      if (dossier && db.byId('deals', dossier)) { state.dossier = dossier; state.dest = emailDu(db.byId('deals', dossier)) || ''; }
      if (modele && db.byId('mail_templates', modele)) {
        state.modele = modele;
        state.seq = db.byId('mail_templates', modele).theme || state.seq;
      }
    }

    const editer = (m0, apres) => {
      const m = openModal(m0 ? `${m0.ref ? m0.ref + ' — ' : ''}${m0.title}` : 'Nouveau modèle',
        `<form class="form" id="mail-form">${grilleBtp(MAIL_FORM, m0 || { theme: state.seq })}
          <div class="form-actions">${m0 ? '<button type="button" class="btn ghost" id="mail-del">Supprimer</button>' : ''}
          <button type="button" class="btn ghost" data-close>Annuler</button><button class="btn" type="submit">Enregistrer</button></div></form>`,
        { wide: true });
      lierSegments(m);
      m.querySelector('#mail-form').onsubmit = async (e) => {
        e.preventDefault();
        const v = lireGrille(e.target, MAIL_FORM);
        try {
          if (m0) await db.update('mail_templates', m0.id, v);
          else await db.insert('mail_templates', { ...v, activity: KEY, position: 999 });
          closeModal(true); toast('Modèle enregistré'); apres();
        } catch (err) { toast(err.message, 'err'); }
      };
      m.querySelector('#mail-del')?.addEventListener('click', async () => {
        if (!await confirm(`Supprimer le modèle « ${m0.title} » ?`)) return;
        await db.remove('mail_templates', m0.id); closeModal(true); toast('Modèle supprimé');
        state.modele = null; apres();
      });
    };

    const auto = (m) => (m.mode || '').toLowerCase() === 'automatique';

    // ---- Les liens du cabinet
    // Quatre crochets des modeles ne changent jamais : l'avis Google, la prise
    // et la gestion du rendez-vous, la signature du devis. Ils vivent dans
    // `settings` sous une seule cle, et le moteur les pose ensuite comme le
    // telephone. Tant qu'un lien est vide, son crochet reste un champ a
    // remplir : rien ne se degrade si le reglage n'est pas fait.
    const LIENS_FORM = LIENS_CABINET.map((l, i) => ({
      // Pas de `half` : champBtp pose alors la classe `plein` lui-meme.
      key: `lien${i}`, label: l.label, hint: l.aide, placeholder: 'https://…',
    }));
    const lireLiens = () => {
      try {
        const v = db.setting(CLE_LIENS);
        return (typeof v === 'string' ? JSON.parse(v) : v) || {};
      } catch { return {}; }
    };
    const reglerLiens = (apres) => {
      const actuels = lireLiens();
      const valeurs = {};
      LIENS_CABINET.forEach((l, i) => { valeurs[`lien${i}`] = actuels[l.cle] || ''; });
      const m = openModal('Liens du cabinet', `<form class="form" id="ml-liens">
        <p class="muted small" style="margin:0 0 14px">Ces adresses reviennent dans les mails sans jamais changer. Renseignees ici, le CRM les pose tout seul&nbsp;; laissees vides, elles restent des champs a remplir a chaque envoi.</p>
        ${grilleBtp(LIENS_FORM, valeurs)}
        <div class="form-actions"><button type="button" class="btn ghost" data-close>Annuler</button><button class="btn" type="submit">Enregistrer</button></div></form>`);
      m.querySelector('#ml-liens').onsubmit = async (e) => {
        e.preventDefault();
        const v = lireGrille(e.target, LIENS_FORM);
        const out = {};
        LIENS_CABINET.forEach((l, i) => { out[l.cle] = String(v[`lien${i}`] || '').trim(); });
        try {
          const payload = JSON.stringify(out);
          if (db.t('settings').some(x => x.key === CLE_LIENS)) await db.update('settings', CLE_LIENS, { value: payload });
          else await db.insert('settings', { key: CLE_LIENS, value: payload });
          poserLiens(out);
          closeModal(true); toast('Liens enregistres'); apres();
        } catch (err) { toast(err.message, 'err'); }
      };
    };

    // ⚠ LA LISTE NE REPETE PAS LE MODE DE LA BASE, elle repond a la question
    // qu'on se pose en la parcourant : est-ce que ca part tout seul, ou est-ce
    // a moi de l'envoyer. « Conditionnel » et « Récurrent » ne repondaient pas
    // -- quelqu'un doit constater l'absence au rendez-vous, ou decider qu'un
    // point d'avancement est du. Le mode exact reste dans la fiche du modele.

    // ---- Composer un mail à partir d'un modèle
    // Les crochets du modèle ne se demandent plus dans une fenêtre qui bloque :
    // on choisit le dossier, le CRM y prend ce qu'il sait (prénom, adresse,
    // référence, montant, date de visite), et ce qui reste se saisit au-dessus de
    // l'aperçu, qui se met à jour à mesure. Ce qu'on voit est ce qui part.
    const dossiersBtp = () => db.t('deals')
      .filter(d => d.activity === KEY)
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

    const dossierCourant = () => (state.dossier ? db.byId('deals', state.dossier) : null);
    const valeursDe = () => ({ ...donneesDossier(dossierCourant()), ...state.saisie });

    const sujetFinal = (m) => remplir(m.subject || '', valeursDe());
    const htmlFinal = (m, logo) => mailHtml(sujetFinal(m), remplir(m.body || '', valeursDe()), logo);

    // Dans l'aperçu seulement, les crochets encore vides sont surlignés. Le mail
    // envoyé ne porte évidemment pas ce surlignage.
    const htmlApercu = (m) => mailHtml(sujetFinal(m), remplir(m.body || '', valeursDe()), URL_LOGO).replace(CROCHETS,
      (brut) => `<span style="background:#FFE9A8;color:#7A5B00;border-radius:3px;padding:0 3px">${brut}</span>`);

    const trousDe = (m) => champsDe(`${m.subject || ''}\n${m.body || ''}`, donneesDossier(dossierCourant()));

    const texteFinal = (m) => {
      const v = valeursDe();
      const s = remplir(m.subject || '', v);
      return s ? `${s}\n\n${remplir(m.body || '', v)}` : remplir(m.body || '', v);
    };

    // ⚠ LA FICHE NE CHARGE AUCUN AUTRE BLOC DE STYLE. Mesure au banc :
    // `document.querySelectorAll('style').length` y vaut zero, et la fiche
    // n'est pas dans le `.ml` de la vue liste -- mes regles ecrites en
    // `.ml .mail-…` ne mordaient nulle part, les zones de texte restaient a
    // 220 px dans une colonne de grille. On ne pose pas `ml` sur la fiche :
    // tout STYLE_MAILS_BTP tomberait dessus. Les selecteurs ci-dessous n'en
    // ont pas besoin, le seul concurrent d'app.css etant
    // `.mf-grille .mail-champ.plein`, qui ne s'applique pas ici.
    const STYLE_PERSO_BTP = `<style>
/* Un libelle sur deux lignes ([RENDEZ-VOUS / VISITE / REUNION]) faisait
   descendre SA case et la rangee partait en escalier. Les cases se posent
   au bas de leur rangee, les libelles restent en haut. */
.mail-envoi-champs .mail-champ { justify-content: flex-end; }
.mail-envoi-champs .mail-champ > span { margin-bottom: auto; }
.mail-envoi-champs .ml-plein { grid-column: 1 / -1; }
.mail-envoi-champs .ml-plein > span { margin-bottom: 0; }
.mail-envoi-champs .ml-plein textarea { min-height: 0; line-height: 1.55; }
.mail-champ .ml-aide { font-size: 11.5px; font-style: normal; line-height: 1.4; color: var(--muted); }
/* Une liste se lit comme une liste : le chiffre devant chaque ligne saisie. */
.mail-envoi-champs .ml-liste textarea { font-variant-numeric: tabular-nums; }
</style>`;

    // ⚠ TROIS SORTES DE CHAMPS, PAS UNE. Tout etait une case d'une seule
    // ligne : « description factuelle de la difficulte » comme « motif ». Et
    // « point 1 / point 2 / point 3 » faisaient trois cases dont le nombre
    // etait fige par le modele.
    //   - `liste` : UNE zone de texte, une ligne par element. Le geste est
    //     « taper, Entree » ; pas de bouton a cliquer pour ajouter une ligne.
    //     Les lignes alimentent [point 1], [point 2]… dans l'ordre, et les
    //     crochets sans ligne disparaissent du mail avec leur puce.
    //   - `long` : trois lignes, pleine largeur, pour une phrase.
    //   - le reste : la case d'avant.
    const champTrou = (c) => {
      const v = esc(state.saisie[c.cle] || '');
      const cle = esc(c.cle);
      if (c.liste) return `
        <label class="mail-champ trou ml-plein ml-liste"><span>${esc(c.label)}</span>
          <textarea data-trou="${cle}" rows="${Math.max(2, Math.min(6, c.max || 3))}" placeholder="Un par ligne">${v}</textarea>
          <i class="ml-aide">Un par ligne&nbsp;; le mail en reprend exactement le nombre.</i>
        </label>`;
      if (c.long) return `
        <label class="mail-champ trou ml-plein"><span>${esc(c.label)}</span>
          <textarea data-trou="${cle}" rows="2" placeholder="À compléter">${v}</textarea>
        </label>`;
      return `
        <label class="mail-champ trou"><span>${esc(c.label)}</span>
          <input type="text" data-trou="${cle}" value="${v}" placeholder="à compléter">
        </label>`;
    };

    // ---- Un modèle, en pleine page
    const vueModele = (m) => {
      const s = sequenceDe(m.theme);
      const dossiers = dossiersBtp();
      const trous = trousDe(m);
      return `${STYLE_PERSO_BTP}
      <div class="fiche-topbar">
        <button type="button" class="btn ghost sm" id="m-back">← ${esc((MOMENTS_MAIL.find(o => o.key === momentDe(m)) || MOMENTS_MAIL[0]).label)}</button>
        <span class="grow"></span>
        <button type="button" class="btn ghost sm" id="m-eml" title="Télécharge le mail entier, mise en page comprise ; à ouvrir avec Outlook">Fichier .eml</button>
        <button type="button" class="btn sm" id="m-open">Ouvrir dans Outlook</button>
        <button type="button" class="btn ghost sm" id="m-edit">Modifier</button>
      </div>
      <article class="card mail-envoi" style="--t:${s.tint}">
        <header class="mail-vue-tete">
          <span class="mail-vue-ref">${esc(m.ref || '—')}</span>
          <div class="mail-vue-corps">
            <div class="mail-vue-seq">${esc(s.icon)} ${esc(m.theme)}</div>
            <h2>${esc(m.title)}</h2>
            ${m.trigger_text ? `<p class="mail-vue-quand"><b>Quand&nbsp;:</b> ${esc(m.trigger_text)}</p>` : ''}
          </div>
          <span class="mail-mode ${auto(m) ? 'auto' : ''}">${esc(m.mode || 'Manuel')}</span>
        </header>

        <div class="mail-envoi-champs">
          <label class="mail-champ"><span>Dossier</span>
            <select id="m-dossier">
              <option value="">— aucun dossier —</option>
              ${dossiers.map(d => `<option value="${d.id}" ${d.id === state.dossier ? 'selected' : ''}>${esc(d.title || 'Sans titre')}</option>`).join('')}
            </select>
          </label>
          <label class="mail-champ"><span>Destinataire</span>
            <input type="email" id="m-dest" value="${esc(state.dest || '')}" placeholder="client@exemple.fr">
          </label>
          ${trous.map(champTrou).join('')}
        </div>
        <p class="mail-envoi-note muted small">${dossiers.length
          ? (state.dossier
            ? `Le CRM a rempli ce qu'il sait de ce dossier. ${trous.length ? `${trous.length} champ${trous.length > 1 ? 's' : ''} à compléter ci-dessus.` : 'Rien ne manque.'}`
            : `Choisissez un dossier pour que le CRM remplisse prénom, adresse, référence et montant.${trous.length ? ` ${trous.length} champs sont à compléter à la main pour l'instant.` : ''}`)
          : "Aucune affaire BTP dans le CRM pour l'instant : les champs se saisissent à la main."}</p>
      </article>

      <div class="mail-apercu"><iframe id="m-apercu" title="Aperçu du mail"></iframe></div>`;
    };

    // L'aperçu vit dans un cadre isolé : les styles du CRM ne doivent pas déteindre
    // sur le mail, ni l'inverse. On règle sa hauteur sur son contenu après chargement.
    let minuteur = null;
    const rafraichirApercu = (m) => {
      const vitre = root.querySelector("#m-apercu");
      if (!vitre) return;
      vitre.onload = () => {
        const d = vitre.contentDocument;
        if (d) vitre.style.height = Math.max(320, d.body.scrollHeight + 8) + 'px';
      };
      vitre.srcdoc = htmlApercu(m);
    };
    const rafraichirPlusTard = (m) => {
      clearTimeout(minuteur);
      minuteur = setTimeout(() => rafraichirApercu(m), 250);
    };

    const draw = () => {
      // Les liens du cabinet sont relus a chaque affichage : le reglage peut
      // avoir ete fait depuis un autre poste, ou dans un autre onglet.
      poserLiens(lireLiens());
      const tous = db.t('mail_templates').filter(m => m.activity === KEY);
      const ordre = (a, b) => (a.position || 0) - (b.position || 0) || String(a.ref || '').localeCompare(String(b.ref || ''));

      if (state.modele) {
        const m = db.byId('mail_templates', state.modele);
        if (!m) { state.modele = null; return draw(); }
        root.innerHTML = cadre('#/btp/mails', 'Mails & modèles', vueModele(m));
        rafraichirApercu(m);

        root.querySelector('#m-back').onclick = () => { state.seq = momentDe(m); state.modele = null; draw(); };
        root.querySelector('#m-edit').onclick = () => editer(m, draw);

        root.querySelector('#m-dossier').onchange = (e) => {
          state.dossier = e.target.value || null;
          state.dest = emailDu(dossierCourant()) || state.dest || '';
          draw();
        };
        root.querySelector('#m-dest').oninput = (e) => { state.dest = e.target.value; };
        root.querySelectorAll('[data-trou]').forEach(champ => champ.oninput = () => {
          state.saisie[champ.dataset.trou] = champ.value;
          rafraichirPlusTard(m);
        });

        const restantsDe = () => trousDe(m).filter(c => !String(state.saisie[c.cle] || '').trim()).length;
        const alerteRestants = (n) => { if (n) toast(`${n} champ${n > 1 ? 's restent' : ' reste'} entre crochets`, 'warn'); };

        // Un seul geste : la mise en page part au presse-papiers et la fenêtre de
        // rédaction s'ouvre. L'ordre compte — voir ouvrirCompose dans btp-mail.js.
        root.querySelector('#m-open').onclick = () => {
          const copie = copierMiseEnPage(htmlFinal(m, URL_LOGO_PUBLIC), texteFinal(m))
            .then(() => true).catch(() => false);
          ouvrirCompose({ a: state.dest, sujet: sujetFinal(m) });
          copie.then(ok => {
            toast(ok
              ? 'Outlook s\'ouvre — posez la mise en page avec Ctrl+V'
              : 'Outlook s\'ouvre — la copie a été refusée, utilisez le fichier .eml', ok ? undefined : 'warn');
            alerteRestants(restantsDe());
          });
        };

        root.querySelector('#m-eml').onclick = async () => {
          try {
            await telechargerEml({
              a: state.dest, sujet: sujetFinal(m), html: htmlFinal(m),
              nom: `${m.ref || 'mail'}-${sujetFinal(m)}`,
            });
            toast('Mail téléchargé — ouvrez-le avec Outlook');
            alerteRestants(restantsDe());
          } catch (err) { toast(err.message, 'err'); }
        };
        return;
      }

      // Les quatre moments du dossier, les deux metiers melanges. Un moment
      // vide reste affiche : son compte a zero dit quelque chose.
      const dossiers = MOMENTS_MAIL
        .map(o => ({ ...o, court: o.label, tint: o.puce,
          mails: tous.filter(m => momentDe(m) === o.key).sort(ordre) }));

      const ts = terms(state.q);
      const recherche = state.q.trim().length > 0;
      const trouves = tous.filter(m => hit([m.ref, m.title, m.theme, m.subject, m.body, m.trigger_text], ts)).sort(ordre);
      const courant = dossiers.find(d => d.key === state.seq) || dossiers.find(d => d.mails.length) || dossiers[0];

      // Les deux metiers cote a cote, un tableau chacun. La hauteur du moment
      // devient celle du plus long des deux, pas leur somme : « Pendant la
      // mission » passe de 14 rangees a 8.
      // ⚠ UNE SEULE COLONNE NE S'OUVRE PAS. « Avant le rendez-vous » n'a que
      // des C : un tableau etroit avec un entete de metier n'y aurait aucun
      // sens, la liste reste pleine largeur.
      const colonnes = (mails) => {
        const vide = '<div class="empty">Aucun modèle à ce moment du dossier.</div>';
        if (!mails.length) return `<div class="mail-suite">${vide}</div>`;
        const groupes = METIERS
          .map(q => ({ nom: q.court, tint: q.tint, mails: mails.filter(m => sequenceDe(m.theme) === q) }))
          .filter(g => g.mails.length);
        // ⚠ CE QUI N'EST NI AMO NI EXPERTISE NE FAIT PAS UNE TROISIEME COLONNE.
        // Un seul modele aujourd'hui (C5, « Demande hors perimetre ») ; en
        // colonne il ramenait les trois a 333 px, le titre le plus long passait
        // sur trois lignes et la rangee a 111 px contre 59 ailleurs. Il passe
        // en bande sous les colonnes, pleine largeur.
        const autres = mails.filter(m => !METIERS.includes(sequenceDe(m.theme)));
        const bloc = (g) => `<section class="mail-col" style="--t:${g.tint}">
            <header class="mail-col-tete"><span class="mail-col-nom">${esc(g.nom)}</span><b>${g.mails.length}</b></header>
            <div class="mail-suite">${g.mails.map(m => ligne(m, sequenceDe(m.theme))).join('')}</div>
          </section>`;
        // ⚠ PAS DE BANDE SANS COLONNES. « Avant le rendez-vous » n'a que des C :
        // tous « hors des deux metiers », alors que ce moment est le leur. La
        // bande n'a de sens qu'a cote des colonnes qu'elle complete.
        if (groupes.length < 2) {
          return `<div class="mail-suite">${mails.map(m => ligne(m, sequenceDe(m.theme))).join('')}</div>`;
        }
        const bas = autres.length ? bloc({ nom: 'Hors parcours', tint: '#7A8798', mails: autres }) : '';
        return `<div class="mail-cols" style="--n:${groupes.length}">${groupes.map(bloc).join('')}</div>${bas}`;
      };

      // ⚠ NE NOMMER QUE LES DEUX METIERS. La troisieme sequence (« Avant le
      // rendez-vous telephonique ») n'en est pas un : sur « La proposition »,
      // la repartition sortait « 3 Expertise, 3 AMO, 1 Avant le RDV ». Le
      // reste passe en « N autre », pour que la somme des pastilles fasse
      // toujours le compte annonce a gauche de la barre.
      const METIERS = SEQUENCES.filter(q => !String(q.theme).startsWith('Avant'));
      const repartition = (mails) => {
        const n = {};
        mails.forEach(m => { const q = sequenceDe(m.theme); n[q.court] = (n[q.court] || 0) + 1; });
        const parts = METIERS.filter(q => n[q.court])
          .sort((a, b) => n[b.court] - n[a.court])
          .map(q => `<span class="mail-part" style="--t:${q.tint}">${n[q.court]} ${esc(q.court)}</span>`);
        const reste = mails.length - METIERS.reduce((t, q) => t + (n[q.court] || 0), 0);
        if (reste > 0) parts.push(`<span class="mail-part" style="--t:#7A8798">${reste} autre${reste > 1 ? 's' : ''}</span>`);
        return parts.length > 1 ? `<span class="mail-repart">${parts.join('')}</span>` : '';
      };

      const ligne = (m, s) => `
        <button type="button" class="mail-etape" data-m="${m.id}" style="--t:${s.tint}" title="${esc(s.court)}${m.subject ? ` — objet : ${esc(m.subject)}` : ''}">
          <span class="mail-etape-ref">${esc(m.ref || '·')}</span>
          <span class="mail-etape-corps">
            <b>${esc(m.title)}</b>
            ${m.trigger_text ? `<span class="mail-etape-quand">${esc(m.trigger_text)}</span>` : ''}
          </span>
          <span class="mail-mode ${auto(m) ? 'auto' : 'ml-avous'}">${auto(m) ? 'Part tout seul' : 'À envoyer'}</span>
        </button>`;

      // Les trois sequences deviennent les onglets DU bandeau. En cartes
      // au-dessus de la liste, elles prenaient 261 px sur telephone avant le
      // premier mail, et l'ecran n'avait pas le bandeau des autres ecrans BTP.
      root.innerHTML = cadre('#/btp/mails', 'Mails & modèles', `${STYLE_ACCUEIL_BTP}${STYLE_CHARGES_BTP}${STYLE_BASE_BTP}${STYLE_MAILS_BTP}
        <div class="bd ca bb ml">
          <section class="bd-bandeau">
            <i class="bd-halo bd-halo-1" aria-hidden="true"></i><i class="bd-halo bd-halo-2" aria-hidden="true"></i>
            <div class="bd-entete">
              <div>
                <p class="bd-sur">BTP Expertise &middot; documentation</p>
                <h1>Mails &amp; modèles</h1>
              </div>
              <div class="bd-cmd">
                <button type="button" class="btn ghost sm" id="b-liens">Liens du cabinet</button>
                <button type="button" class="ca-nouveau" id="b-new">+ Modèle</button>
              </div>
            </div>
            <div class="bb-onglets">${dossiers.map(d => `<button type="button" class="bb-onglet${d.key === courant?.key && !recherche ? ' on' : ''}" data-seq="${esc(d.key)}"
              aria-pressed="${d.key === courant?.key && !recherche}" style="--p:${d.puce}">
              <span class="bb-onglet-nom"><i></i>${esc(d.label)}</span><b>${d.mails.length}</b>
            </button>`).join('')}</div>
          </section>
          <div class="bd-corps">
            <div class="card bd-carte bb-carte mail-seq" style="--t:${recherche ? '#0BBBF6' : (courant ? courant.puce : '#0BBBF6')};--u:${courant ? courant.tuile : '#039BE5'}">
              <div class="bb-barre">
                ${searchInput('b-q', state, 'Rechercher dans tous les mails…')}
                <span class="grow"></span>
                <span class="bb-cpt">${recherche ? `${trouves.length} résultat${trouves.length > 1 ? 's' : ''} sur ${tous.length}` : `${courant ? courant.mails.length : 0} mail${courant && courant.mails.length > 1 ? 's' : ''}`}</span>
              </div>
              ${recherche
                ? `<div class="mail-suite">${trouves.map(m => ligne(m, sequenceDe(m.theme))).join('') || '<div class="empty">Aucun modèle ne correspond.</div>'}</div>`
                : courant ? `<div class="mail-seq-tete">
                    <span class="mail-seq-ico" aria-hidden="true">${courant.icon}</span>
                    <div><h2>${esc(courant.label)}</h2><p>${esc(courant.sous)}</p></div>
                  </div>
                  ${colonnes(courant.mails)}`
                : '<div class="empty">Aucun modèle. Lancez le script d&rsquo;import des séquences du cabinet, ou créez le premier.</div>'}
            </div>
          </div>
        </div>`);

      bindSearch(root, 'b-q', state, draw); restoreFocus(root, state);
      root.querySelectorAll('[data-seq]').forEach(b => b.onclick = () => { state.seq = b.dataset.seq; state.q = ''; draw(); });
      root.querySelector('#b-new').onclick = () => editer(null, draw);
      root.querySelector('#b-liens').onclick = () => reglerLiens(draw);
      root.querySelectorAll('[data-m]').forEach(l => l.onclick = () => { state.modele = l.dataset.m; draw(); });
    };

    draw();
    return { refresh: draw, destroy: coquille.retirer };
  },
};

// ---------------------------------------------------------------- Facturation
// En attendant Stripe, la facturation se suit sur l'affaire elle-même : trois champs
// (n° de facture, facturée le, payée le) rangés dans `fields`, comme les autres champs
// métier de l'activité. Le jour où Stripe est raccordé, ces colonnes deviendront le
// reflet des factures Stripe sans que l'écran change de forme.
const FACTU_FORM = [
  { key: 'facture_num', label: 'N° de facture', half: true, placeholder: '2026-014' },
  { key: 'facture_date', label: 'Facturée le', type: 'date', half: true },
  { key: 'paiement_date', label: 'Payée le', type: 'date', half: true },
];

// Facturation au gabarit des écrans BTP (15/12/2026). Les tuiles du bandeau
// sont des boutons : elles choisissent la vue, la tuile choisie s'éclaire.
const STYLE_FACTU_BTP = `<style>
.fa .fa-tuiles { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.fa .fa-tuile { font: inherit; text-align: left; cursor: pointer; }
.fa .fa-tuile.on { background: rgba(255,255,255,.3); border-color: #fff; box-shadow: 0 0 0 1px #fff inset; }
.fa .fa-tuile:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.fa .fa-toutes { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; padding: 7px 14px; border-radius: 999px;
  font-size: 13px; font-weight: 700; color: #00729F; background: #EEF6FB; }
.fa .fa-toutes b { font-size: 12px; opacity: .75; }
.fa .fa-toutes.on { background: #039BE5; color: #fff; }
.fa .fa-toutes:focus-visible { outline: 2px solid #039BE5; outline-offset: 2px; }
.fa .table-wrap { margin: 0; }
.fa .table-wrap td .retard { color: var(--red); font-weight: 600; }
@media screen and (max-width: 1100px) { .fa .fa-tuiles { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
/* Au téléphone, les trois tuiles restent sur une ligne : empilées, elles
   prenaient 280 px avant le premier chiffre du tableau. Le sous-titre tombe. */
@media screen and (max-width: 640px) {
  .fa .fa-tuiles { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .fa .fa-tuile { padding: 10px 10px; }
  .fa .fa-tuile .bd-tuile-lbl { font-size: 9.5px; letter-spacing: .04em; align-items: flex-start; }
  .fa .fa-tuile .bd-tuile-lbl i { margin-top: 2px; }
  .fa .fa-tuile b { font-size: 17px; margin-top: 6px; white-space: nowrap; }
  .fa .fa-tuile .bd-tuile-sous { display: none; }
}
</style>`;

const FACTU_VUES = [
  { key: 'a_facturer', label: 'À facturer' },
  { key: 'impayees', label: 'En attente de paiement' },
  { key: 'payees', label: 'Payées' },
  { key: 'toutes', label: 'Toutes' },
];

export const btpFacturationPage = {
  title: () => 'BTP Expertise — Facturation',
  render(root) {
    if (guard(root)) return {};
    const coquille = poser(root);
    const state = { vue: 'a_facturer', q: '', focus: null };
    let premierDessin = true;

    const saisir = (d, apres) => {
      const m = openModal(`Facturation — ${d.title}`,
        `<form class="form" id="factu-form">${grilleBtp(FACTU_FORM, d.fields || {})}
          <p class="small muted" style="flex-basis:100%;margin:0">Montant de la mission : <b>${d.amount ? eur(d.amount) : 'non renseigné'}</b> HT. Il se modifie sur la fiche de l&rsquo;affaire.</p>
          <div class="form-actions"><button type="button" class="btn ghost" data-close>Annuler</button><button class="btn" type="submit">Enregistrer</button></div>
        </form>`);
      lierSegments(m);
      m.querySelector('#factu-form').onsubmit = async (e) => {
        e.preventDefault();
        try {
          await db.update('deals', d.id, { fields: { ...(d.fields || {}), ...lireGrille(e.target, FACTU_FORM) } });
          closeModal(true); toast('Facturation enregistrée'); apres();
        } catch (err) { toast(err.message, 'err'); }
      };
    };

    const draw = () => {
      const a = act();
      const toutes = facturables();
      const anneeEnCours = String(new Date().getFullYear());

      const aFacturer = toutes.filter(d => !champ(d, 'facture_date'));
      const impayees = toutes.filter(d => champ(d, 'facture_date') && !champ(d, 'paiement_date'));
      const payees = toutes.filter(d => champ(d, 'paiement_date'));
      const somme = sommeMontants;
      const encaisse = somme(encaissees(anneeEnCours));

      const listes = { a_facturer: aFacturer, impayees, payees, toutes };
      const lignes = (listes[state.vue] || toutes)
        .filter(d => hit([d.title, dealParty(d), champ(d, 'facture_num')], terms(state.q)))
        .sort((x, y) => (champ(y, 'facture_date') || y.stage_changed_at || '').localeCompare(champ(x, 'facture_date') || x.stage_changed_at || ''));

      // ⚠ L'ÉCRAN PREND LE BANDEAU DES AUTRES ÉCRANS BTP (15/12/2026, Élodie :
      // « fais l'allure générale »). Même gabarit que la Base de données et
      // Mails & modèles (`bd ca bb`) : titre et export dans le bandeau, les
      // trois montants en tuiles dessus, les vues en onglets, une carte
      // blanche qui le chevauche. Les tuiles CHOISISSENT la vue : avant, trois
      // cartes de chiffres et quatre boutons de vue disaient deux fois la même
      // chose, et cliquer un chiffre ne menait nulle part.
      const tuileFactu = (vue, label, valeur, sous, puce) => `
        <button type="button" class="bd-tuile fa-tuile${state.vue === vue ? ' on' : ''}" data-vue="${vue}" aria-pressed="${state.vue === vue}">
          <span class="bd-tuile-lbl"><i style="background:${puce}"></i>${esc(label)}</span>
          <b>${esc(valeur)}</b>
          <span class="bd-tuile-sous">${esc(sous)}</span>
        </button>`;
      root.innerHTML = cadre('#/btp/facturation', 'Facturation', `${STYLE_ACCUEIL_BTP}${STYLE_CHARGES_BTP}${STYLE_BASE_BTP}${STYLE_FACTU_BTP}
        <div class="bd ca bb fa${premierDessin ? ' bd-anim' : ''}">
          <section class="bd-bandeau">
            <i class="bd-halo bd-halo-1" aria-hidden="true"></i><i class="bd-halo bd-halo-2" aria-hidden="true"></i>
            <div class="bd-entete">
              <div>
                <p class="bd-sur">BTP Expertise</p>
                <h1>Facturation</h1>
              </div>
              <div class="bd-cmd">${scope.isDirection ? '<button type="button" class="btn ghost sm" id="f-reglages">Réglages des factures</button>' : ''}<button type="button" class="btn ghost sm" id="f-export">Export CSV</button></div>
            </div>
            <div class="bd-tuiles fa-tuiles">
              ${tuileFactu('a_facturer', 'À facturer', eur(somme(aFacturer)), `${aFacturer.length} mission${aFacturer.length > 1 ? 's' : ''} livrée${aFacturer.length > 1 ? 's' : ''} sans facture`, '#7FE0FF')}
              ${tuileFactu('impayees', 'En attente de paiement', eur(somme(impayees)), `${impayees.length} facture${impayees.length > 1 ? 's' : ''} émise${impayees.length > 1 ? 's' : ''}`, '#FFB86B')}
              ${tuileFactu('payees', `Encaissé en ${anneeEnCours}`, eur(encaisse), `${payees.length} mission${payees.length > 1 ? 's' : ''} payée${payees.length > 1 ? 's' : ''} au total`, '#34D399')}
            </div>
          </section>

          <div class="bd-corps">
            <div class="card bd-carte bb-carte">
              <div class="bb-barre">
                ${searchInput('f-q', state, 'Rechercher une mission, un client, un n° de facture…')}
                <span class="grow"></span>
                <button type="button" class="fa-toutes${state.vue === 'toutes' ? ' on' : ''}" data-vue="toutes" aria-pressed="${state.vue === 'toutes'}">Toutes les missions <b>${toutes.length}</b></button>
                <span class="bb-cpt">${lignes.length} ligne${lignes.length > 1 ? 's' : ''} · ${eur(somme(lignes))} HT</span>
              </div>
              <p class="bb-note"><b>Les factures s’émettent depuis la fiche de la mission</b>, onglet Facturation : numéro automatique (2026-001…), PDF à envoyer au client, puis « Marquer payée ». Les colonnes ci-dessous suivent toutes seules.</p>
              <div class="table-wrap"><table>
                <thead><tr><th>Mission</th><th>Client</th><th>Étape</th><th class="num">Montant HT</th><th>N° facture</th><th>Facturée le</th><th>Payée le</th><th></th></tr></thead>
                <tbody>${lignes.map(d => {
                  const num = champ(d, 'facture_num'), fait = champ(d, 'facture_date'), paye = champ(d, 'paiement_date');
                  const retard = fait && !paye && daysSince(fait) > 30;
                  return `<tr>
                    <td><b>${esc(d.title)}</b></td>
                    <td>${esc(dealParty(d))}</td>
                    <td>${esc(a.stages.find(s => s.key === d.stage)?.label || d.stage)}</td>
                    <td class="num">${d.amount ? eur(d.amount) : '—'}</td>
                    <td>${num ? esc(num) : '—'}</td>
                    <td>${fait ? fmtDate(fait) : '<span class="muted">à émettre</span>'}</td>
                    <td>${paye ? fmtDate(paye) : (fait ? `<span class="${retard ? 'retard' : 'muted'}">en attente${retard ? ` · ${daysSince(fait)} j` : ''}</span>` : '—')}</td>
                    <td class="num"><button type="button" class="btn ghost sm" data-factu="${d.id}">${fait ? 'Ouvrir' : 'Facturer'}</button></td>
                  </tr>`;
                }).join('') || '<tr><td colspan="8"><div class="empty">Aucune mission dans cette vue.</div></td></tr>'}</tbody>
              </table></div>
            </div>
          </div>
        </div>`);
      premierDessin = false;

      bindSearch(root, 'f-q', state, draw); restoreFocus(root, state);
      root.querySelectorAll('[data-vue]').forEach(b => b.onclick = () => { state.vue = b.dataset.vue; draw(); });
      // ⚠ PLUS DE SAISIE ICI (15/12/2026) : la facture s'émet sur la fiche, qui
      // tient le numéro et le PDF. `saisir` reste pour mémoire, sans appelant.
      root.querySelectorAll('[data-factu]').forEach(b => b.onclick = () => openDeal(b.dataset.factu, draw));
      root.querySelector('#f-reglages')?.addEventListener('click', () => {
        const m = openModal('Réglages des factures', formulaireEmetteur(), { wide: true });
        m.querySelector('#bf-reglages').onsubmit = async (e) => {
          e.preventDefault();
          try { await enregistrerEmetteur(e.target); closeModal(true); toast('Réglages enregistrés'); draw(); }
          catch (err) { toast(err.message, 'err'); }
        };
      });
      root.querySelector('#f-export').onclick = () => csvDownload('btp-facturation.csv', lignes.map(d => ({
        mission: d.title, client: dealParty(d), etape: a.stages.find(s => s.key === d.stage)?.label,
        montant_ht: d.amount, n_facture: champ(d, 'facture_num'), facturee_le: champ(d, 'facture_date'), payee_le: champ(d, 'paiement_date'),
      })));
    };

    draw();
    return { refresh: draw, destroy: coquille.retirer };
  },
};

// ---------------------------------------------------------------- Apporteurs d'affaires
// L'écran vit dans `btp-apporteurs.js` ; il reçoit d'ici les feuilles du
// gabarit et les définitions du cabinet (missions visibles, missions engagées,
// ouverture d'une affaire, nouvelle fiche projet), qu'il ne peut pas importer
// sans boucler.
export const btpApporteursPage = {
  title: () => 'BTP Expertise — Apporteurs d’affaires',
  render(root) {
    if (guard(root)) return {};
    const coquille = poser(root);
    root.innerHTML = cadre('#/btp/apporteurs', 'Apporteurs d’affaires', '');
    const vue = apporteursBtpPage.render(root.querySelector('.esp-body'), {
      styles: `${STYLE_ACCUEIL_BTP}${STYLE_CHARGES_BTP}${STYLE_BASE_BTP}`,
      deals, facturables,
      ouvrirAffaire: (id, apres) => openDeal(id, apres),
      nouvelleMission: (presets, apres) => dealForm(KEY, null, presets, () => apres?.()),
    });
    return {
      refresh: () => vue.refresh?.(),
      destroy: () => { vue.destroy?.(); coquille.retirer(); },
    };
  },
};

// ---------------------------------------------------------------- Vivier Experts & AMO
// Le recrutement de l'équipe terrain : l'écran est celui du module `btp-vivier.js`,
// rendu dans la coquille du cabinet, comme le vivier courtiers dans son espace.
// Ce n'est pas la base des apporteurs d'affaires (module distinct à venir).
export const btpVivierPage = {
  title: () => 'BTP Expertise — Vivier Experts & AMO',
  render(root) {
    if (guard(root)) return {};
    const coquille = poser(root);
    // 08/12/2026 : le vivier prend le gabarit des autres écrans (bandeau, tuiles,
    // lignes). Ses classes bd-/ca-/bb- vivent dans les trois feuilles passées au
    // module, qui les réécrit avec le bandeau à chaque dessin.
    root.innerHTML = cadre('#/btp/vivier', 'Vivier Experts & AMO', '');
    const vue = vivierBtpPage.render(root.querySelector('.esp-body'), { styles: `${STYLE_ACCUEIL_BTP}${STYLE_CHARGES_BTP}${STYLE_BASE_BTP}` });
    return {
      refresh: () => vue.refresh?.(),
      destroy: () => { vue.destroy?.(); coquille.retirer(); },
    };
  },
};
