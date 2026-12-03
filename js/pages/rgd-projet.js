// La fiche projet de RGD Renova — un seul formulaire, deux portes d'entrée
//
// ⚠ ELLE REMPLACE `rgd-demande-saisie.js` ET `rgd-fiche-modif.js` (01/10/2026,
// demandé par Mickael : « je voudrais créer une fiche projet pour rgd quand on
// clique sur + nouvelle demande et quand on veut modifier les informations de
// la fiche »). C'est le mouvement fait chez BTP Expertise le 25/09 : trois
// formulaires qui écrivaient dans la même table, trois présentations, et un
// seul d'entre eux savait modifier. Ce que chaque porte ne posait pas et ce que
// ça coûtait est écrit dans `js/data/rgd-projet.js`, qui porte l'écriture.
//
// ⚠ CE QU'ELLE REPREND DE LA FICHE PROJET BTP : la barre d'étapes, la
// circulation dans les deux sens, l'enregistrement disponible à chaque étape,
// les puces à la place des listes déroulantes. Les styles sont les SIENS
// (`.mf-pas`, `.mf-grille`, `.mail-champ`, `.fa-chip`), pas des copies : ils
// retombent déjà sur `--accent` quand `--m` n'est pas posé, et deux fiches
// projet qui se ressemblent s'apprennent une fois.
//
// ⚠ L'ORDRE DES ÉTAPES EST CELUI DE MICKAEL (01/10/2026) : **Le projet · Le
// rendez-vous · Le prospect**. Il remplace « Le prospect · Le projet · Le
// suivi » de la veille, et ce n'est pas un détail de présentation : au
// téléphone on qualifie d'abord — de quoi s'agit-il, où, quel budget —, on
// cale la visite, et on prend les coordonnées à la fin. C'est le même
// retournement que la fiche projet de BTP Expertise le 29/09, pour la même
// raison. Les quatre champs du suivi (connu via, recommandation, apporteur,
// commentaire) **n'ont pas disparu** : Mickael ne les a pas listés, mais les
// supprimer retirerait une saisie qui existe ; ils sont passés sous un trait,
// au bas de « Le prospect », qui est l'étape qui parle de la personne.
//
// ⚠ ELLE REVIENT SUR LE « UN SEUL ÉCRAN, DEUX COLONNES » DU 23/09/2026, et il
// faut dire pourquoi. L'argument d'alors tient toujours : on saisit pendant un
// appel, avec la personne au bout du fil, et un formulaire qui impose son ordre
// fait perdre ce qui vient dans un autre. Ce qui le rendait vrai, c'était le
// « Continuer » du site : des étapes VERROUILLÉES, qu'on ne pouvait franchir
// qu'en remplissant. Ici les trois étapes sont des onglets — toutes cliquables,
// tout le temps, dans les deux sens — et **« Créer la demande » est disponible
// dès la première**. Rien n'est gated : ni la navigation, ni l'enregistrement.
// Seul l'affichage est paginé.
//
// ⚠ LES DEUX PORTES OUVRENT MAINTENANT LA MÊME FENÊTRE (01/10/2026, après-midi,
// demandé : « quand on modifie la fiche du projet je voudrais que ce soit le
// formulaire de la fiche projet qui s'ouvre, ce sera plus clair visuellement »).
// Le matin, « Modifier » le rendait dans la colonne de la fiche : il y tenait,
// mais à l'étroit — la semaine de créneaux et le duo commentaire/rappel sont
// dessinés pour la largeur d'une modale. La fiche se rouvre derrière, voir
// `rgd-fiche.js`.
//
// ⚠ PAS DE `confirm()` DE `ui.js` ICI NON PLUS : il appelle `closeModal(true)`
// et REMPLACE la fenêtre courante — c'est donc le formulaire entier qui
// disparaîtrait, avec les trois écrans qu'on vient de remplir pendant l'appel.
// Septième occurrence du piège dans ce dépôt. Il n'y a donc aucune
// confirmation : le formulaire n'efface rien.
import { scope } from '../data/scope.js';
import { metierDe, fenetresDuJour } from '../data/rgd-metiers.js';
import { esc, openModal, closeModal, toast, toastGeste, fmtDate } from '../ui.js';
// ⚠ `aujourdhui` DE `rgd-etapes.js` N'EST PAS IMPORTÉ ICI, ET C'EST VOULU :
// deux fonctions de ce fichier déclarent déjà un `const aujourdhui` local, qui
// la MASQUERAIT sans un mot — le piège s'est déjà payé dans `rgd-fiche.js`.
//
// ⚠ `COL_RELANCE` ET `majDateRelance` ONT QUITTÉ CE FICHIER LE 02/10/2026 avec
// le bloc des relances (demandé par Élodie). Elles restent la porte unique des
// trois colonnes, appelées par le tableau et par `ecrireStatut` : c'est le
// FORMULAIRE qui ne les écrit plus, pas la règle qui disparaît.
import { titresPrestationsCreees, chargerTitresPrestations } from '../data/rgd-prestations.js';
import { sourcesAjoutees, ajouterSource } from '../data/rgd-sources.js';
import { creerPartenaire } from '../data/rgd-partenaires.js';
import { DEMANDEUR, BIEN, RESIDENCE, TRAVAUX, BUDGETS, CONNU, listeTravaux, CHANTIERS,
         CONNU_RECOMMANDATION, CONNU_APPORTEUR } from '../data/rgd-formulaire.js';
import { valeursProjet, valeursSuivi, personneDe, enregistrerProjet, ditCreneau,
         adresseChantier, apercuRappel,
         metiersDepannables, typesDePanne, metierDepannage, estDepannage } from '../data/rgd-projet.js';
import {
  lireCreneaux, occupationDuJour, placesLibres, hhmm, lundiDe,
  aujourdhuiParis, maintenantParis, DUREES,
} from '../data/rgd-creneaux.js';
import { decale } from '../data/evenements.js';
import { ORDRE_ETAPES } from '../data/rgd-etapes.js';

const ECRANS = ['projet', 'rendezvous', 'prospect'];
const TITRES = { projet: 'Le projet', rendezvous: 'Le rendez-vous', prospect: 'Le prospect' };

// ⚠ « LE PROSPECT » DEVIENT « LE CLIENT » QUAND LE CHANTIER DEMARRE (demande du
// 13/10/2026). Quelqu'un dont les travaux sont en cours n'est plus un prospect,
// et l'ecran qui porte ses coordonnees ne doit pas dire le contraire a celui
// qui le rappelle.
// ⚠ LE SEUIL EST « chantier en cours », ET IL SE LIT DANS `ORDRE_ETAPES` :
// ecrire le nom de l'etape a la main ici en ferait une seconde definition, qui
// cesserait de suivre le jour ou une etape s'intercale. Tout ce qui vient APRES
// compte aussi — un chantier termine n'est pas un retour a l'etat de prospect.
// ⚠ ET SANS ETAPE CONNUE, ON DIT « prospect » : `indexOf` rend -1 sur une
// creation, ou l'on ne sait encore rien de personne.
const DEBUT_CLIENT = ORDRE_ETAPES.indexOf('chantier_encours');
const estUnClient = (etape) => {
  const i = ORDRE_ETAPES.indexOf(etape);
  return i >= 0 && i >= DEBUT_CLIENT;
};

// La semaine affichée par le choix de créneau. Six jours : RGD travaille le
// samedi, pas le dimanche — une colonne vide tous les sept jours ne dit rien
// et prend un sixième de la largeur.
const JOURS_SEMAINE = 6;
const NOMS_JOURS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
// Jusqu'où on peut avancer. `agenda-creneaux` plafonne à 45 jours : proposer
// d'aller au-delà donnerait une semaine vide sans que rien ne le dise.
const SEMAINES_MAX = 6;

// Les puces de RGD prennent la couleur de la structure. `--m` n'est pas posé
// ailleurs dans cet espace, et `.fa-chip` retombe sur `--accent` sans lui ; on
// le pose quand même pour que la barre d'étapes, qui n'a pas ce repli, suive
// la marque au lieu de rester grise.
const TEINTE = '--m:var(--accent);--m-clair:var(--accent-soft);--m-encre:var(--accent-ink)';

/**
 * Le formulaire, monté dans un élément que l'appelant fournit.
 *
 * ⚠ IL NE S'OUVRE PAS LUI-MÊME : les DEUX portes l'hébergent dans une modale
 * qu'elles ouvrent — « + Nouvelle demande » par `nouvelleDemandeRgd` ci-dessous,
 * « Modifier » par la fiche, qui se rouvre derrière lui à la fermeture. Il a
 * été rendu EN PLACE dans la colonne de la fiche le 01/10/2026 au matin, et
 * Mickael l'a fait sortir le jour même : « ce sera plus clair visuellement ».
 * Garder le montage dans un élément fourni plutôt que d'appeler `openModal`
 * ici laisse l'appelant maître de sa fenêtre — c'est lui qui sait ce qu'il
 * faut rouvrir derrière.
 *
 * `cible`  l'instantané de la fiche (`ficheDe`), ou `null` pour une création.
 */
export function ficheProjetRgd({ dans, cible = null, apporteurs = null,
                                 propose = {}, apres, annuler } = {}) {
  const x = cible;
  const f = x?.ligne || {};
  const p = x ? personneDe(f) : null;
  const l = p?.ligne || {};
  const pro = !!p?.pro;
  const estDemande = x?.genre === 'demande';
  const proj = x ? valeursProjet(x) : {};
  const suivi = x ? valeursSuivi(x) : { aLeContexte: true };
  // ⚠ UNE CRÉATION ÉCRIT UNE DEMANDE, donc elle a le contexte. Les trois
  // champs d'origine (type de demandeur, connu via, recommandation) n'existent
  // que sur `rgd_demandes` : voir `valeursSuivi`.
  const aLeContexte = suivi.aLeContexte;
  // ⚠ UNE SEULE LECTURE DE L'ETAPE : deux endroits qui decident du mot
  // finiraient par afficher « Le client » en tete d'un ecran qui parle du
  // prospect. `x.etape` est pose par la fiche, qui le calcule deja pour sa
  // frise ; une creation n'en a pas, et c'est bien un prospect.
  const motPersonne = estUnClient(x?.etape) ? 'du client' : 'du prospect';
  const titreEcran = (nom) =>
    (nom === 'prospect' && estUnClient(x?.etape) ? 'Le client' : TITRES[nom]);

  // On montre la société quand elle existe, sinon la personne : c'est sous ce
  // nom-là qu'un partenaire se désigne au téléphone.
  // ⚠ RELUE À CHAQUE DESSIN (03/12/2026) : un partenaire créé depuis la fiche
  // (« + Nouveau partenaire… ») doit apparaître tout de suite dans la liste.
  // ⚠ SANS LES FOURNISSEURS, même règle que l'écran Apporteurs d'affaires
  // (`estApporteur`) — sauf celui déjà posé sur la fiche, qu'on ne cache pas.
  const choixApporteurs = () => {
    const base = scope.rgd('rgd_apporteurs');
    return ((base && base.length ? base : apporteurs) || [])
      .filter(a => (a.type_partenaire || 'apporteur') !== 'fournisseur' || a.id === v.apporteur_id)
      .map(a => [a.id, a.societe || a.raison_sociale
        || [a.prenom, a.nom].filter(Boolean).join(' ') || '(sans nom)'])
      .sort((a, b) => a[1].localeCompare(b[1], 'fr'));
  };
  const NOUVEAU_PARTENAIRE = '__nouveau';

  // ⚠ DÉCLARÉ AVANT `v`, ET CE N'EST PAS UN DÉTAIL DE RANGEMENT : `v` s'en sert
  // deux lignes plus bas pour poser les travaux de l'ouvrier. Plus bas dans le
  // fichier, il tombait dans la zone morte du `const` — « Cannot access
  // 'monMetier' before initialization », et la fenêtre s'ouvrait VIDE, sans
  // autre signe que la console.
  //
  // Le métier de la personne connectée, lu une seule fois. `null` pour tout le
  // monde sauf les comptes que `rgd-metiers.js` nomme — et c'est lui qui
  // décide lequel des deux écrans « Le projet » s'affiche.
  const monMetier = metierDe(scope.user);

  // ⚠ LES HEURES SONT CELLES DE QUI REÇOIT LE RENDEZ-VOUS, pas de qui le pose.
  // La direction choisit l'agenda visé (`v.rdv_agenda` porte un identifiant de
  // profil) : poser une visite chez l'électricien un mardi parce que MICKAEL
  // est libre le mardi mettrait le rendez-vous dans un agenda où personne ne
  // sera. Hors direction, `rdv_agenda` est vide et c'est le sien.
  const quiRecoitLeRdv = () => {
    const id = String(v.rdv_agenda || '').trim();
    // `scope.users()` plutôt qu'un import de `db` : cet écran ne parle qu'au
    // scope, et y faire entrer la base pour une recherche par identifiant
    // ajouterait une dépendance que rien d'autre ici ne justifie.
    if (id && id !== 'commun') return scope.users().find(u => u.id === id) || scope.user;
    // ⚠ « commun » N'EST À PERSONNE, donc aucune contrainte : c'est l'agenda où
    // tombent les leads, et le borner sur les heures de qui le regarde
    // fermerait la moitié de la semaine à toute l'équipe.
    return id === 'commun' ? null : scope.user;
  };

  const etatPas = { pas: 1 };
  // Le champ « Autre… » de « Connu via » est-il ouvert ?
  let autreConnu = false;
  // « + Nouveau partenaire… » d'« Apporté par » ouvert (03/12/2026).
  let nouvelApporteur = false;
  const v = {
    prenom: pro ? '' : (l.first_name ?? f.prenom ?? ''),
    nom: pro ? '' : (l.last_name ?? f.nom ?? ''),
    raison_sociale: pro ? (l.name || '') : '',
    telephone: l.phone || f.telephone || propose.telephone || '',
    email: l.email ?? f.email ?? '',
    adresse: l.address ?? f.adresse ?? '',
    code_postal: l.postal_code ?? f.code_postal ?? '',
    ville: l.city ?? f.ville ?? '',
    type_demandeur: suivi.type_demandeur || '',
    type_projet: proj.type_projet || '',
    type_intervention: proj.type_intervention || '',
    superficie: proj.superficie || '',
    types_travaux: listeTravaux(proj.types_travaux),
    depannage_type: listeTravaux(proj.depannage_type),
    // ⚠ LA VOIE N'EST PAS UNE COLONNE, ELLE SE DÉDUIT (01/12/2026, Élodie :
    // « je voudrais que l'on demande dès le début si c'est un dépannage ou une
    // intervention »). Un corps de métier coché sans chantier EST un dépannage,
    // le CRM le sait déjà — c'est ce qui choisit le mail envoyé au client.
    // L'écrire une seconde fois en base finirait par contredire les travaux.
    //
    // ⚠ VIDE À LA CRÉATION, ET C'EST LA DEMANDE : tant qu'on n'a pas répondu,
    // la suite de l'étape ne s'affiche pas. Une fiche déjà remplie, elle, ouvre
    // sur sa voie, même si elle ne porte aucun travail (alors « intervention »,
    // le cas général avant aujourd'hui).
    voie: estDepannage(proj) ? 'depannage'
      : ((proj.types_travaux || '').length || (proj.projet_description || '').length ? 'chantier' : ''),
    intervention_electrique: proj.intervention_electrique || '',
    budget_annonce: proj.budget_annonce || '',
    adresse_chantier: proj.adresse_chantier || '',
    code_postal_chantier: proj.code_postal_chantier || '',
    ville_chantier: proj.ville_chantier || '',
    projet_description: proj.projet_description || '',
    comment_connu: suivi.comment_connu || '',
    recommandation: suivi.recommandation || '',
    apporteur_id: suivi.apporteur_id || '',
    commentaire: suivi.commentaire || '',
    // Le créneau retenu. Vide tant qu'on n'a rien choisi — prendre un
    // rendez-vous n'est pas obligatoire pour noter une demande.
    rdv_jour: '', rdv_heure: '', rdv_duree: 60,
    // Le SMS de confirmation automatique, 24 h avant (01/12/2026). Coché par
    // défaut : c'est ce qui se passait jusqu'ici pour toutes les visites.
    rdv_sms: true,
    adresse_differente: false,
    // Le rappel à poser dans la to-do. ⚠ C'EST UNE ACTION, PAS UNE VALEUR
    // STOCKÉE : vide à chaque ouverture, même sur une fiche qui en porte déjà
    // un. Le pré-remplir ferait recréer le même rappel à chaque
    // enregistrement, et il n'existe aucune colonne qui le porterait.
    rappel_jour: '', rappel_heure: '', rappel_objet: '',
  };

  // ⚠ LE MÉTIER SE POSE À LA CRÉATION, ET SEULEMENT À LA CRÉATION (28/10/2026).
  // La fiche de l'ouvrier affiche ses travaux au lieu de les proposer : sans
  // cette ligne, une demande qu'il saisit partirait SANS type de travaux, donc
  // sans rien pour l'aiguiller ni la retrouver. Et `!x` est essentiel — une
  // fiche existante ouverte en modification garde ce qu'elle porte, fût-ce
  // « Plomberie » : écraser là serait détruire une donnée pour faire joli.
  if (!x && monMetier && !v.types_travaux.length) v.types_travaux = [monMetier];

  // ⚠ LA CASE SE DEVINE À L'OUVERTURE, ET ELLE NE SE DEVINE QU'UNE FOIS. Une
  // fiche dont le prospect habite ailleurs que son chantier doit rouvrir avec
  // « adresse différente » DÉJÀ cochée — sinon le premier enregistrement
  // recopierait l'adresse du chantier par-dessus la sienne, en silence.
  // Les deux adresses vides, ou identiques, laissent la case décochée : c'est
  // le cas courant, et c'est ce que la case est là pour éviter de retaper.
  v.adresse_differente = (() => {
    const ch = adresseChantier(v);
    const rien = (a) => !a.adresse && !a.code_postal && !a.ville;
    const sien = { adresse: v.adresse.trim(), code_postal: v.code_postal.trim(), ville: v.ville.trim() };
    if (rien(sien) || rien(ch)) return false;
    const pareil = (a, b2) => String(a || '').trim().toLowerCase() === String(b2 || '').trim().toLowerCase();
    return !(pareil(sien.adresse, ch.adresse) && pareil(sien.code_postal, ch.code_postal)
      && pareil(sien.ville, ch.ville));
  })();

  // ⚠ CE QUI EST LU CHEZ GOOGLE NE VIT PAS DANS `v` : `v` est la saisie, ceci
  // est une lecture. La confondre avec la saisie ferait repartir une requête à
  // chaque frappe, et enregistrer l'agenda de la semaine avec la fiche.
  const agenda = {
    semaine: lundiDe(aujourdhuiParis()),
    occupes: null, lu_a: null, demo: false, erreur: null, charge: false,
  };
  // ⚠ LA DIRECTION CHOISIT L'AGENDA OÙ POSER LA VISITE (28/10/2026) : celui du
  // responsable de la fiche d'office, s'il en a un. Les créneaux montrés sont
  // ceux de CET agenda — en montrer un et écrire dans un autre ferait poser
  // la visite par-dessus un rendez-vous réel. Vide pour les autres rôles.
  const agendasDirection = scope.agendasAViser('rgd');
  if (agendasDirection.length && !v.rdv_agenda) v.rdv_agenda = scope.agendaParDefaut('rgd', f.owner_id);

  // Les visites déjà posées pour cette fiche. Elles viennent des chantiers, pas
  // de l'agenda : c'est le chantier qui relie un rendez-vous à une personne.
  const visitesDejaLa = () => {
    if (!x) return [];
    const cid = f.contact_id;
    const oid = f.organisation_id;
    if (!cid && !oid) return [];
    return (scope.rgd('rgd_chantiers') || [])
      .filter(c => c.statut_d1 === 'visite_technique'
        && ((cid && c.contact_id === cid) || (oid && c.organisation_id === oid))
        && c.date_debut_prevue)
      .sort((a, b) => String(b.date_debut_prevue).localeCompare(String(a.date_debut_prevue)));
  };

  // ⚠ L'HEURE D'UNE VISITE DÉJÀ PRISE VIENT DE L'AGENDA, PAS DU CHANTIER
  // (02/10/2026, demandé : « quand on veut modifier la fiche projet d'un
  // prospect qui a déjà ou qui a déjà eu un rdv on rappelle la date et
  // l'heure »). `date_debut_prevue` est un `date` : l'heure n'y est pas.
  //
  // ⚠ ON PASSE PAR `source_event_id`, LE LIEN EXACT, jamais par un
  // rapprochement de noms : sur quelqu'un revu deux fois, le nom ramènerait
  // l'heure d'un autre rendez-vous que celui qu'on affiche. Même règle que la
  // colonne « Rendez-vous » de l'écran Clients.
  //
  // ⚠ SANS ÉVÉNEMENT LIÉ, ON LE DIT — on n'invente pas « 00:00 », qui se
  // lirait comme un rendez-vous à minuit.
  const heureDeLaVisite = (c) => {
    if (!c?.source_event_id) return '';
    const ev = (scope.rgd('agenda_events') || [])
      .find(e => e.google_id === c.source_event_id);
    if (!ev || ev.all_day || !ev.starts_at) return '';
    return new Date(ev.starts_at)
      .toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  };

  const nomEcran = () => ECRANS[etatPas.pas - 1] || 'projet';
  const nomDit = () => (v.raison_sociale || [v.prenom, v.nom].filter(Boolean).join(' ')).trim();

  // ------------------------------------------------------------- les briques
  const champ = (cle, libelle, opts = {}) => `
    <label class="mail-champ ${opts.plein ? 'plein' : ''}" data-champ="${cle}">
      <span>${esc(libelle)}</span>
      <input id="rgp-${cle}" name="${cle}" type="${opts.type || 'text'}"
        ${opts.inputmode ? `inputmode="${opts.inputmode}"` : ''}
        ${opts.placeholder ? `placeholder="${esc(opts.placeholder)}"` : ''}
        value="${esc(v[cle] ?? '')}"></label>`;

  const zone = (cle, libelle, lignes, placeholder) => `
    <label class="mail-champ plein" data-champ="${cle}">
      <span>${esc(libelle)}</span>
      <textarea id="rgp-${cle}" name="${cle}" rows="${lignes}"
        placeholder="${esc(placeholder)}">${esc(v[cle] ?? '')}</textarea></label>`;

  // ⚠ UNE VALEUR DÉJÀ EN BASE QUI N'EST PAS DANS LA LISTE Y EST AJOUTÉE,
  // COCHÉE, en trait discontinu. Sans ça elle ne s'afficherait nulle part et le
  // premier enregistrement l'EFFACERAIT en silence. Le cas est réel, pas
  // théorique : des demandes portent « Menuiseries » là où la liste dit
  // « Menuiserie PVC », et un budget « 15 000 € » qui n'est dans aucune
  // tranche. Le vocabulaire a bougé avec le temps, ce n'est pas au formulaire
  // de trancher.
  const avecLesPresentes = (liste, presentes) =>
    [...liste, ...presentes.filter(y => y && !liste.includes(y))];

  const bloc = (cle, libelle, liste, retenues, multi, classe = '') => `
    <div class="mail-champ plein" data-champ="${cle}">
      <span>${esc(libelle)}${multi && retenues.length ? ` · ${retenues.length} sélectionné${retenues.length > 1 ? 's' : ''}` : ''}</span>
      <div class="fa-chips ${classe}" data-${multi ? 'puces' : 'puce'}="${cle}">
        ${avecLesPresentes(liste, retenues).map(o => `
          <button type="button" class="fa-chip ${retenues.includes(o) ? 'on' : ''}${liste.includes(o) ? '' : ' est-hors-liste'}"
            data-val="${esc(o)}">${esc(o)}</button>`).join('')}
      </div>
    </div>`;

  // ⚠ UNE VALEUR QU'ON MONTRE SANS LA PROPOSER. Le formulaire de l'ouvrier
  // électricien affiche ses travaux au lieu de les offrir au choix : la rangée
  // de douze puces ne lui servait qu'à cocher toujours la même. Elle MONTRE
  // `v[cle]` tel qu'il est — jamais « Électricité » en dur : une fiche déjà
  // enregistrée en « Plomberie » afficherait sinon un métier qui n'est pas le
  // sien, et le premier enregistrement l'écraserait.
  const fige = (cle, libelle) => `
    <div class="mail-champ plein" data-champ="${cle}">
      <span>${esc(libelle)}</span>
      <div class="fa-chips">
        ${(v[cle] || []).map(o => `<span class="fa-chip on est-fige">${esc(o)}</span>`).join('')
          || '<span class="muted small">—</span>'}
      </div>
    </div>`;

  const puces = (cle, libelle, liste) => bloc(cle, libelle, liste, v[cle], true);
  // ⚠ UN SEUL CHOIX, MAIS RANGÉ DANS UNE LISTE (01/12/2026, Élodie : « dans
  // dépannage je devrais pouvoir sélectionner qu'un seul métier »). `puce` ne
  // convient pas : elle écrit une chaîne, et `types_travaux` est une liste
  // partout ailleurs — y poser un texte le ferait relire de travers par la
  // fiche, par le mail et par `estDepannage`. Le rendu est celui d'un choix
  // multiple, c'est le clic qui remplace au lieu d'ajouter.
  const puceSeule = (cle, libelle, liste) =>
    bloc(cle, libelle, liste, v[cle], true).replace(`data-puces="${cle}"`, `data-puce-seule="${cle}"`);
  const puce = (cle, libelle, liste, classe = '') =>
    bloc(cle, libelle, liste, v[cle] ? [v[cle]] : [], false, classe);

  // « Connu via » : la liste de l'écran Sources, plus les sources ajoutées par
  // l'équipe, plus « Autre… » qui ouvre un champ (03/12/2026, Élodie : « ajoute-
  // le aussi sur la fiche projet »). ⚠ PLUS SUR UNE SEULE LIGNE : la liste
  // grandit à chaque source ajoutée, elle passe à la ligne.
  // ⚠ « Ajouter » écrit la source dans la liste partagée TOUT DE SUITE (comme
  // sur l'écran Sources) ; sur la fiche, elle ne s'écrit qu'à l'enregistrement.
  const blocConnu = () => {
    const liste = [...CONNU, ...sourcesAjoutees().filter(a => !CONNU.includes(a))];
    return puce('comment_connu', 'Connu via', liste).replace(/<\/div>\s*<\/div>\s*$/, `
        ${autreConnu ? `<span class="rgp-autre">
          <input id="rgp-autre-connu" type="text" maxlength="60" placeholder="Préciser la source…" aria-label="Autre source">
          <button type="button" class="fa-chip on" id="rgp-autre-ok">Ajouter</button>
          <button type="button" class="fa-chip" id="rgp-autre-x" aria-label="Annuler">×</button></span>`
        : '<button type="button" class="fa-chip rgp-autre-btn" id="rgp-autre-ouvrir">Autre…</button>'}
      </div>
    </div>`);
  };

  // ------------------------------------------------------------- les écrans
  // ⚠ L'ORDRE DES CHAMPS EST CELUI QUE MICKAEL A ÉCRIT (01/10/2026), y compris
  // « Détails du projet » AVANT le budget : on décrit ce qu'il y a à faire,
  // puis ce que ça peut coûter. L'inverse fait annoncer un prix sur un projet
  // qu'on n'a pas fini d'entendre.
  // ⚠ DEUX ÉCRANS « LE PROJET » DEPUIS LE 28/10/2026, ET C'EST DEMANDÉ. Élodie,
  // pour Franck : « je voudrais que pour franck son formulaire soit simplifié »,
  // avec la liste exacte des champs. Un ouvrier électricien ne qualifie pas une
  // affaire, il note une intervention : le budget annoncé et le choix du métier
  // ne lui servent à rien, et l'intervention électrique n'existe que pour lui.
  //
  // ⚠ LE PARTAGE SE FAIT PAR LES HELPERS, PAS PAR COPIE. `champ`, `zone`,
  // `puce` et le bloc d'adresse sont les mêmes des deux côtés : c'est ce qui
  // fait qu'une correction d'adresse — celle du 01/10, trois colonnes sur une
  // ligne — vaut pour les deux écrans sans qu'on y pense. Le jour où un champ
  // s'ajoute pour tout le monde, il s'ajoute DEUX fois ici ; c'est le prix de
  // deux formulaires, et il est plus petit que celui d'un seul qui essaierait
  // de servir les deux usages.
  const ecranProjet = () => (monMetier ? ecranProjetMetier() : ecranProjetComplet());

  // La question d'entrée, puis la voie choisie. ⚠ LES DEUX VOIES PARTAGENT LES
  // MÊMES HELPERS ET LES MÊMES COLONNES : un dépannage n'est pas une autre sorte
  // de fiche, c'est la même fiche avec moins de questions.
  const VOIES = [
    ['depannage', 'Dépannage', 'Une panne, une fuite, un remplacement.'],
    ['chantier', 'Intervention', 'Un chantier de rénovation, puis un devis.'],
  ];
  const blocVoie = () => `
    <div class="mail-champ plein" data-champ="voie">
      <span>De quoi s'agit-il ?</span>
      <div class="rgp-voies">
        ${VOIES.map(([cle, titre, aide]) => `
          <button type="button" class="rgp-voie ${v.voie === cle ? 'on' : ''}" data-voie="${cle}">
            <b>${esc(titre)}</b><span>${esc(aide)}</span></button>`).join('')}
      </div>
    </div>`;

  // ⚠ CE QUI NE S'AFFICHE PAS EN DÉPANNAGE : type de bien, usage du bien,
  // superficie et budget annoncé. Pour une fuite sous un évier, aucun des
  // quatre ne sert, et ils occupaient la moitié de l'écran. Ils ne sont pas
  // effacés pour autant — une fiche qui les porte les garde, et les retrouve
  // en repassant par « Intervention ».
  const blocDepannage = () => {
    const metiers = metiersDepannables();
    const metier = metierDepannage(v);
    const pannes = metier ? typesDePanne(metier) : [];
    return `
      ${puceSeule('types_travaux', 'Métier', metiers.map(m => m.nom))}
      ${metier ? puces('depannage_type', 'Types de panne', pannes) : ''}
      ${zone('projet_description', 'Détails', 3,
        'Ce qui ne va pas, depuis quand, ce qui a déjà été essayé…')}
      ${blocAdresseChantier()}`;
  };

  const ecranProjetComplet = () => `
    <div class="mf-grille">
      ${blocVoie()}
      ${v.voie === 'depannage' ? blocDepannage() : v.voie === 'chantier' ? ecranProjetChantier() : ''}
    </div>`;

  const ecranProjetChantier = () => `
      ${puce('type_projet', 'Type de bien', BIEN)}
      ${puce('type_intervention', 'Usage du bien', RESIDENCE)}
      ${champ('superficie', 'Superficie', { type: 'number', inputmode: 'numeric', placeholder: 'm²' })}
      ${puces('types_travaux', 'Types de travaux', [...TRAVAUX, ...titresPrestationsCreees()])}
      <!-- ⚠ « DÉTAILS DU PROJET », pas « Ce que la personne demande » : c'est le
           nom que Mickael lui donne, et c'est la MÊME colonne en base. En créer
           une seconde aurait donné deux textes libres que personne ne saurait
           départager. (Pas d'accent grave dans un commentaire HTML pose au
           milieu d'un gabarit : il FERME le gabarit, et node --check ne le voit
           pas — refait ici le 01/10/2026, vu au premier chargement.) -->
      ${zone('projet_description', 'Détails du projet', 4,
        'Ce qu’il y a à faire, pièce par pièce : l’état actuel, ce que la personne veut obtenir, ses délais, ce qui l’inquiète…')}
      ${puce('budget_annonce', 'Budget annoncé', BUDGETS)}
      <!-- ⚠ L'ADRESSE DU CHANTIER EST EN TROIS CHAMPS depuis le 01/10/2026
           (demande du jour) et ce n'est pas qu'une affaire de saisie : le
           chantier que le CRM ecrit porte adresse, code postal et ville en
           trois colonnes. Avec un seul champ libre, la visite partait avec la
           rue du chantier et le code postal DU PROSPECT. -->
      ${blocAdresseChantier()}`;

  // L'adresse du chantier, partagée par les deux voies et par l'écran de
  // l'ouvrier. ⚠ EN TROIS CHAMPS depuis le 01/10/2026 : le chantier que le CRM
  // écrit porte adresse, code postal et ville en trois colonnes. Avec un seul
  // champ libre, la visite partait avec la rue du chantier et le code postal DU
  // PROSPECT.
  const blocAdresseChantier = () => `
      <div class="rgp-adresse plein">
        ${champ('adresse_chantier', 'Adresse du chantier')}
        ${champ('code_postal_chantier', 'Code postal')}
        ${champ('ville_chantier', 'Ville')}
      </div>`;

  // L'écran de l'ouvrier : l'ordre est celui qu'Élodie a écrit, champ par
  // champ. Pas de budget annoncé — ce n'est pas lui qui chiffre.
  const ecranProjetMetier = () => `
    <div class="mf-grille">
      ${puce('type_projet', 'Type de bien', BIEN)}
      ${puce('type_intervention', 'Usage du bien', RESIDENCE)}
      ${champ('superficie', 'Superficie', { type: 'number', inputmode: 'numeric', placeholder: 'm²' })}
      ${'' /* Son métier, montré et non proposé : voir `fige`. Il est posé à la
         création (`valeursProjet`), pas ici — pour qu'une fiche ouverte en
         modification garde ce qu'elle porte. */}
      ${fige('types_travaux', 'Types de travaux')}
      ${'' /* ⚠ LE CHAMP EXISTE, LE TABLEAU DES PRESTATIONS N'EXISTE PAS ENCORE.
         Élodie : « Intervention électrique : (tableau à venir avec les
         prestations et tarifs pour en extraire une facture) ». D'ici là c'est
         du texte libre, et la colonne est faite pour ça — y mettre un
         identifiant de prestation aujourd'hui demanderait d'inventer un
         catalogue et des prix que personne n'a écrits. Quand le tableau
         arrivera, il aura sa table à lui (une ligne par prestation, son prix),
         et ce champ redeviendra ce qu'il est : la note à côté du devis. */}
      ${champ('intervention_electrique', 'Intervention électrique',
        { plein: true, placeholder: 'Ce qu’il y a à faire : tableau, mise aux normes, point lumineux…' })}
      ${zone('projet_description', 'Détails du projet', 4,
        'Ce qu’il y a à faire, pièce par pièce : l’état actuel, ce que la personne veut obtenir, ses délais, ce qui l’inquiète…')}
      ${blocAdresseChantier()}
    </div>`;

  // ⚠ L'ADRESSE TIENT SUR UNE SEULE LIGNE (demandé le 01/10/2026) : rue, code
  // postal, ville. Dans une `.mf-grille` en `auto-fit`, les trois champs
  // tombaient où la place les menait — le code postal sous la rue, la ville
  // toute seule à la ligne suivante. `.rgp-adresse` les tient en 3fr / 1fr / 2fr.
  const ecranProspect = () => `
    <div class="mf-grille">
      ${pro ? champ('raison_sociale', 'Raison sociale', { plein: true })
            : champ('nom', 'Nom') + champ('prenom', 'Prénom')}
      ${champ('telephone', 'Téléphone', { type: 'tel', placeholder: '06 …' })}
      ${champ('email', 'E-mail', { type: 'email', placeholder: 'nom@exemple.fr' })}
      <!-- ⚠ PRE-REMPLI DEPUIS LE CHANTIER, et la case dit quand ca ne l'est
           pas (01/10/2026, demande du jour). Neuf fois sur dix la personne
           habite la ou on intervient ; la faire retaper trois champs est du
           travail pour rien. Decochee, les champs montrent l'adresse du
           chantier EN LECTURE : on voit ce qui sera enregistre, et on ne peut
           pas modifier une copie qui serait reecrite a l'enregistrement. -->
      <label class="rgp-memeadresse plein">
        <input type="checkbox" id="rgp-adresse_differente"
          ${v.adresse_differente ? 'checked' : ''}>
        <span>L’adresse ${esc(motPersonne)} est <b>différente</b> de celle du chantier</span>
      </label>
      ${(() => {
        const ch = adresseChantier(v);
        const vide = !ch.adresse && !ch.code_postal && !ch.ville;
        if (v.adresse_differente || vide) {
          return `<div class="rgp-adresse plein">
            ${champ('adresse', 'Adresse')}
            ${champ('code_postal', 'Code postal')}
            ${champ('ville', 'Ville')}
          </div>${vide && !v.adresse_differente
            ? '<p class="rgp-note plein">Aucune adresse de chantier n’est renseignée : celle-ci reste la sienne.</p>'
            : ''}`;
        }
        const lu = (lbl, val) => `<label class="mail-champ"><span>${esc(lbl)}</span>
          <input value="${esc(val || '')}" disabled></label>`;
        return `<div class="rgp-adresse plein est-reprise">
          ${lu('Adresse', ch.adresse)}${lu('Code postal', ch.code_postal)}${lu('Ville', ch.ville)}
        </div>`;
      })()}
      ${aLeContexte ? puce('type_demandeur', 'Type de demandeur', DEMANDEUR) : ''}

      <!-- ⚠ CE QUI SUIT N'ÉTAIT PAS DANS LA LISTE DE MICKAEL, ET N'EST PAS
           SUPPRIMÉ POUR AUTANT. Les quatre champs du suivi sont la seule façon
           de corriger un apporteur ou un commentaire — c'est précisément le
           trou que la fiche projet venait de boucher la veille. Les retirer
           parce qu'ils ne sont pas cités le rouvrirait. Ils passent sous un
           trait : on les voit, ils ne s'imposent pas. -->
      <div class="rgp-second plein">
        <span>Provenance et suivi</span>
      </div>
      <!-- La provenance : la meme liste que l'ecran Sources (03/12/2026). -->
      ${aLeContexte ? blocConnu() : ''}
      ${aLeContexte && v.comment_connu === CONNU_RECOMMANDATION
        ? champ('recommandation', 'Recommandé par',
            { plein: true, placeholder: 'Nom de la personne ou du partenaire' })
        : ''}
      <!-- ⚠ LA LISTE DES APPORTEURS N'APPARAIT QUE SUR « Partenaire /
           apporteur » (demande du jour) — ET AUSSI DES QU'UN APPORTEUR EST
           DEJA POSE, quelle que soit la provenance. Sans ce second cas, une
           fiche ancienne rattachee a un apporteur mais dont le « connu via »
           dit autre chose perdrait l'acces a son propre champ : on ne pourrait
           plus ni le lire ni le corriger, alors que la fiche l'affiche. -->
      ${aLeContexte && v.comment_connu !== CONNU_APPORTEUR && !v.apporteur_id ? '' : `
      <label class="mail-champ plein" data-champ="apporteur_id">
        <span>Apporté par</span>
        <select id="rgp-apporteur_id" name="apporteur_id">
          <option value="">—</option>
          ${choixApporteurs().map(([id, nom]) => `
            <option value="${esc(id)}"${id === v.apporteur_id ? ' selected' : ''}>${esc(nom)}</option>`).join('')}
          <option value="${NOUVEAU_PARTENAIRE}">+ Nouveau partenaire…</option>
        </select>
        ${nouvelApporteur ? `<span class="rgp-autre rgp-nouvel-app">
          <input id="rgp-app-nom" type="text" maxlength="80" placeholder="Société ou nom du partenaire" aria-label="Nouveau partenaire">
          <button type="button" class="fa-chip on" id="rgp-app-ok">Ajouter</button>
          <button type="button" class="fa-chip" id="rgp-app-x" aria-label="Annuler">×</button></span>` : ''}</label>`}
      <!-- ⚠ LE COMMENTAIRE ET LE RAPPEL SONT COTE A COTE (demande du jour) :
           on note ce qu'on retient de la personne et le moment ou on la
           rappelle dans le meme geste, a la fin de l'appel.
           ⚠ CE COMMENTAIRE-LA PARLE DE LA PERSONNE, pas du projet : le projet
           a deja le sien, a la premiere etape. C'est le meme champ que la
           colonne « Note » du tableau. Et SURTOUT PAS d'accent grave dans ce
           commentaire HTML : il refermerait le gabarit. -->
      <div class="rgp-duo plein">
        ${zone('commentaire', 'Commentaire', 4,
          'Ce qu’il faut savoir sur elle : disponibilités, ton de l’échange…')}
        ${blocRappel()}
      </div>
      ${aLeContexte ? '' : `<p class="rgp-note plein">Le type de demandeur, le « connu via » et
        la recommandation ne sont posés que sur une demande : cette fiche vient de
        l’application RGD, qui ne les porte pas.</p>`}
    </div>`;

  // ------------------------------------------------------------- le rappel
  //
  // ⚠ IL VA DANS LA VRAIE TO-DO DU CRM (`activities`), pas dans une seconde
  // liste à côté (01/10/2026, demandé : « un système où on peut planifier des
  // rappels qui seront automatiquement inscrits dans la to do list du CRM
  // Groupe »). C'est la table que lisent « Ma journée », la liste des tâches et
  // les compteurs : y écrire est la seule façon que le rappel se voie là où on
  // regarde le matin.
  //
  // ⚠ C'EST UNE ACTION, PAS UN CHAMP DE LA FICHE : rien en base ne porte « le
  // rappel de cette fiche ». Le champ repart donc vide à chaque ouverture, et
  // les rappels déjà posés se lisent dessous. Le pré-remplir recréerait le même
  // rappel à chaque enregistrement.
  const rappelsEnCours = () => {
    const cid = f.contact_id;
    const oid = f.organisation_id;
    if (!x || (!cid && !oid)) return [];
    return (scope.rgd('activities') || [])
      .filter(a => !a.done && a.due_date
        && ((cid && a.contact_id === cid) || (oid && a.organisation_id === oid)))
      .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
  };

  // Les raccourcis. On raccroche et on pose un rappel : taper une date au
  // clavier pour « dans trois jours » est plus long que de le dire.
  const RACCOURCIS = [[1, 'Demain'], [3, 'Dans 3 j'], [7, 'Dans 1 sem.'], [30, 'Dans 1 mois']];

  const blocRappel = () => {
    const deja = rappelsEnCours();
    const aujourdhui = aujourdhuiParis();
    return `
      <div class="mail-champ rgp-rappel" data-champ="rappel_jour">
        <span>Rappel</span>
        <div class="fa-chips rgp-uneligne">
          ${RACCOURCIS.map(([n, lbl]) => `
            <button type="button" class="fa-chip ${v.rappel_jour === decale(aujourdhui, n) ? 'on' : ''}"
              data-rappel="${n}">${esc(lbl)}</button>`).join('')}
        </div>
        <div class="rgp-rappel-quand">
          <input type="date" id="rgp-rappel_jour" value="${esc(v.rappel_jour)}" min="${aujourdhui}">
          <input type="time" id="rgp-rappel_heure" value="${esc(v.rappel_heure)}"
            ${v.rappel_jour ? '' : 'disabled'}>
          ${v.rappel_jour ? '<button type="button" class="btn ghost sm" id="rgp-rappel-non">Retirer</button>' : ''}
        </div>
        <!-- ⚠ L'OBJET EST TOUJOURS LA, ET C'EST UNE CORRECTION (01/10/2026,
             Mickael : « je n'ai pas de champs sous la date »). Je ne l'avais
             affiche qu'une fois la date choisie, pour economiser une ligne sur
             un ecran qu'on remplit au telephone. C'etait a cote : un champ
             qu'on ne voit pas est un champ qui n'existe pas, et il venait
             justement d'etre demande. On ne cache pas un champ derriere la
             saisie d'un autre. -->
        <textarea id="rgp-rappel_objet" rows="2"
          placeholder="Pourquoi le rappeler : relancer sur le devis, attendre le retour du syndic…"
        >${esc(v.rappel_objet)}</textarea>
        <!-- ⚠ ET IL FAUT DIRE QUE SANS DATE RIEN NE PART : un objet saisi seul
             serait jete en silence a l'enregistrement, ce qui est pire que le
             champ cache. -->
        <p class="rgp-rappel-dit ${!v.rappel_jour && v.rappel_objet.trim() ? 'est-manque' : ''}">${
          v.rappel_jour ? `Dans la to-do : « <b>${esc(apercuRappel(v))}</b> ».`
          : v.rappel_objet.trim()
            ? 'Il manque la date : sans elle, ce rappel ne sera pas posé.'
            : 'Aucun rappel. Choisissez une date pour en poser un dans la to-do du CRM.'}</p>
        ${deja.length ? `<ul class="rgp-rappel-deja">${deja.slice(0, 3).map(a => `
          <li>Déjà prévu : ${esc(fmtDate(a.due_date))}${a.due_time ? ` à ${esc(a.due_time)}` : ''}
            — ${esc(a.title)}</li>`).join('')}</ul>` : ''}
      </div>`;
  };

  // ---------------------------------------------------- l'écran rendez-vous
  //
  // ⚠ CE QUI EST MONTRÉ EST LU CHEZ GOOGLE À L'INSTANT, pas dans le reflet du
  // CRM : voir l'en-tête de `data/rgd-creneaux.js`. Un rendez-vous pris ce
  // matin pour la semaine prochaine n'est pas dans le reflet avant demain, et
  // c'est exactement celui par-dessus lequel on poserait une visite.
  //
  // ⚠ ON MONTRE CE QUI OCCUPE, PAS SEULEMENT CE QUI RESTE. Une colonne qui
  // n'afficherait que les heures libres ne dirait pas POURQUOI le mardi
  // après-midi manque — et on ne saurait pas si ça vaut la peine de décaler.
  const ecranRendezVous = () => {
    const aujourdhui = aujourdhuiParis();
    const jours = Array.from({ length: JOURS_SEMAINE }, (_, i) => decale(agenda.semaine, i));
    const premiereSemaine = lundiDe(aujourdhui);
    const derniereSemaine = decale(premiereSemaine, 7 * SEMAINES_MAX);
    const dejaLa = visitesDejaLa();

    const tete = `
      <div class="rgp-cal-tete">
        <div class="rgp-cal-nav">
          <button type="button" class="btn ghost sm" id="rgp-sem-prec"
            ${agenda.semaine <= premiereSemaine ? 'disabled' : ''}>‹</button>
          <b>${esc(libelleSemaine(jours[0], jours[jours.length - 1]))}</b>
          <button type="button" class="btn ghost sm" id="rgp-sem-suiv"
            ${agenda.semaine >= derniereSemaine ? 'disabled' : ''}>›</button>
        </div>
        ${agendasDirection.length > 1 ? `<div class="rgp-cal-duree">
          <span>Agenda</span>
          ${agendasDirection.map(a => `
            <button type="button" class="fa-chip ${v.rdv_agenda === a.valeur ? 'on' : ''}"
              data-agenda-de="${esc(a.valeur)}">${esc(a.libelle)}</button>`).join('')}
        </div>` : ''}
        <div class="rgp-cal-duree">
          <span>Durée</span>
          ${DUREES.map(([m, lbl]) => `
            <button type="button" class="fa-chip ${Number(v.rdv_duree) === m ? 'on' : ''}"
              data-duree="${m}">${esc(lbl)}</button>`).join('')}
        </div>
      </div>`;

    if (agenda.erreur) {
      return `${tete}<p class="rgp-cal-vide">L’agenda n’a pas pu être lu — ${esc(agenda.erreur)}.
        <br>La demande s’enregistre quand même, le rendez-vous se posera depuis l’écran Agenda.</p>
        ${piedRdv(dejaLa)}`;
    }
    if (!agenda.occupes) {
      return `${tete}<p class="rgp-cal-vide">Lecture de l’agenda…</p>${piedRdv(dejaLa)}`;
    }

    const colonnes = jours.map((jour, i) => {
      const occ = occupationDuJour(agenda.occupes, jour);
      const fen = fenetresDuJour(quiRecoitLeRdv(), jour);
      const libres = placesLibres(occ, {
        duree: Number(v.rdv_duree) || 60,
        // ⚠ PAS DE CRÉNEAU DANS LE PASSÉ : seulement pour aujourd'hui, et
        // seulement aujourd'hui — borner les autres jours sur l'heure courante
        // masquerait toutes les matinées à partir de midi.
        avant: jour === aujourdhui ? maintenantParis() : null,
        fenetres: fen,
      });
      const passe = jour < aujourdhui;
      // ⚠ « COMPLET » ET « NE TRAVAILLE PAS » NE SE DISENT PAS PAREIL. Les deux
      // donnent une colonne vide, et les confondre ferait chercher un trou dans
      // un agenda là où il n'y a tout simplement personne — on rappellerait le
      // client pour proposer « un autre créneau ce jeudi » qui n'existera
      // jamais. `fen` vaut `[]` quand la journée est hors de ses heures, et
      // `null` quand la personne n'a pas d'horaires déclarés.
      const horsHeures = Array.isArray(fen) && !fen.length;
      return `
        <div class="rgp-jour ${passe ? 'est-passe' : ''}">
          <div class="rgp-jour-tete">
            <b>${esc(NOMS_JOURS[i] || '')}</b>
            <span>${esc(String(Number(jour.slice(8, 10))))}/${esc(jour.slice(5, 7))}</span>
          </div>
          ${occ.length ? `<ul class="rgp-occupe">${occ.map(o => `
            <li title="${esc(o.titre)}">${o.journee ? 'journée'
              : `${esc(hhmm(o.debut))}`} · ${esc(o.titre)}</li>`).join('')}</ul>` : ''}
          ${passe ? '<p class="rgp-jour-rien">passé</p>'
            : libres.length ? `<div class="rgp-libres">${libres.map(t => `
                <button type="button" class="rgp-creneau ${v.rdv_jour === jour && v.rdv_heure === hhmm(t) ? 'on' : ''}"
                  data-jour="${jour}" data-heure="${esc(hhmm(t))}">${esc(hhmm(t))}</button>`).join('')}</div>`
              : `<p class="rgp-jour-rien">${horsHeures ? 'ne travaille pas' : 'complet'}</p>`}
        </div>`;
    }).join('');

    const source = agenda.demo
      ? '<span class="rgp-cal-source est-demo">Jeu d’exemple — en vrai, l’agenda est lu chez Google à l’ouverture.</span>'
      : `<span class="rgp-cal-source">Agenda lu à l’instant${agenda.lu_a
          ? ` (${esc(new Date(agenda.lu_a).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }))})` : ''}.</span>`;

    return `${tete}<div class="rgp-cal">${colonnes}</div>${source}${piedRdv(dejaLa)}`;
  };

  const libelleSemaine = (du, au) => {
    const m = (j) => new Date(`${j}T12:00:00Z`)
      .toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
    return `${m(du)} → ${m(au)}`;
  };

  // ⚠ CE QUI EST DIT SOUS LA GRILLE EST LA MOITIÉ UTILE DE L'ÉCRAN : sans
  // créneau choisi, il faut écrire que la fiche s'enregistre quand même —
  // sinon on cherche le bouton qui n'existe pas.
  const piedRdv = (dejaLa) => `
    ${dejaLa.length ? `<div class="rgp-rdv-deja">
      <span>Déjà prévu</span>
      <ul>${dejaLa.slice(0, 3).map(c => `<li>Visite technique du
        <b>${esc(fmtDate(c.date_debut_prevue))}</b>${heureDeLaVisite(c)
          ? ' à <b>' + esc(heureDeLaVisite(c)) + '</b>'
          : ' <span class="muted">(heure inconnue)</span>'}</li>`).join('')}</ul>
    </div>` : ''}
    <div class="rgp-rdv-choix ${v.rdv_jour ? 'est-pris' : ''}">
      ${v.rdv_jour
        ? `<b>Visite le ${esc(ditCreneau(v))}</b>
           <button type="button" class="btn ghost sm" id="rgp-rdv-retirer">Retirer</button>
           <p>Le rendez-vous sera créé dans l’agenda à l’enregistrement, et le
              client recevra une confirmation par e-mail${v.email ? '.'
                : ' <b>— mais aucune adresse e-mail n’est renseignée pour l’instant.</b>'}</p>
           <!-- La case du SMS (01/12/2026, Elodie). Cochee par defaut. -->
           <label class="check rgp-rdv-sms">
             <input type="checkbox" id="rgp-rdv-sms" ${v.rdv_sms !== false ? 'checked' : ''}>
             <span>Envoyer le SMS de confirmation automatique, 24 h avant le rendez-vous${
               v.telephone ? '' : ' <b>— aucun téléphone renseigné pour l’instant</b>'}</span>
           </label>`
        : '<b>Aucun créneau choisi</b>'}
    </div>`;

  const RENDU = { projet: ecranProjet, rendezvous: ecranRendezVous, prospect: ecranProspect };

  const pied = () => `
    <div class="rgp-pied">
      <button type="button" class="btn ghost" id="rgp-annuler">Annuler</button>
      <span class="grow"></span>
      ${etatPas.pas > 1 ? '<button type="button" class="btn ghost" id="rgp-retour">← Retour</button>' : ''}
      ${etatPas.pas < ECRANS.length ? '<button type="button" class="btn ghost" id="rgp-suite">Suivant →</button>' : ''}
      <!-- ⚠ ENREGISTRER EST DISPONIBLE À CHAQUE ÉTAPE, et ce n'est pas un
           confort : on saisit pendant un appel, et un appel se coupe. Le
           formulaire a trois écrans, il n'a pas trois conditions. -->
      <button type="button" class="btn" id="rgp-ok">${x ? 'Enregistrer' : 'Créer la demande'}</button>
    </div>`;

  const dessine = () => {
    dans.innerHTML = `
      <div class="rgp" style="${TEINTE}">
        <div class="mf-pas rgp-pas">
          ${ECRANS.map((nom, i) => `
            <div class="mf-pas-item ${etatPas.pas === i + 1 ? 'on' : 'fait'}" data-pas="${i + 1}">
              <span class="mf-pas-num">${i + 1}</span>${esc(titreEcran(nom))}
            </div>`).join('<i class="mf-pas-lien"></i>')}
        </div>
        ${RENDU[nomEcran()]()}
        ${x ? '' : `<p class="rgp-note">Créée <b>dans le CRM</b> : elle apparaît tout de suite,
          et aucune synchronisation ne l’écrasera.</p>`}
        ${pied()}
      </div>`;
    lier();
  };

  // Un champ texte écrit dans `v` à la frappe : le redessin d'un clic sur une
  // puce détruit le champ, et ce qui n'est pas déjà dans `v` partirait avec lui.
  const poser = (cle) => {
    const el = dans.querySelector(`#rgp-${cle}`);
    if (el) el.oninput = () => { v[cle] = el.value; };
  };

  const marque = (cles) => {
    dans.querySelectorAll('.mail-champ').forEach(c => c.classList.remove('est-manquant'));
    let premier = null;
    for (const cle of cles) {
      if (String(v[cle] ?? '').trim()) continue;
      const b = dans.querySelector(`[data-champ="${cle}"]`);
      b?.classList.add('est-manquant');
      premier = premier || b;
    }
    premier?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return !premier;
  };

  const lier = () => {
    // ⚠ LES TROIS ÉTAPES SONT TOUTES CLIQUABLES, TOUT LE TEMPS. C'est ce qui
    // remplace le « tout sous les yeux » de l'écran unique : on ne franchit
    // rien, on choisit ce qu'on regarde — et on y revient d'un clic quand la
    // personne au téléphone change de sujet.
    dans.querySelectorAll('[data-pas]').forEach(b => b.onclick = () => {
      etatPas.pas = Number(b.dataset.pas); dessine();
    });
    dans.querySelector('#rgp-retour')?.addEventListener('click', () => { etatPas.pas -= 1; dessine(); });
    dans.querySelector('#rgp-suite')?.addEventListener('click', () => { etatPas.pas += 1; dessine(); });
    dans.querySelector('#rgp-annuler')?.addEventListener('click', () => annuler?.());
    dans.querySelector('#rgp-ok')?.addEventListener('click', enregistrer);

    dans.querySelectorAll('[data-puces]').forEach(g => {
      const cle = g.dataset.puces;
      g.querySelectorAll('.fa-chip').forEach(b => b.onclick = () => {
        const y = b.dataset.val;
        v[cle] = v[cle].includes(y) ? v[cle].filter(z => z !== y) : [...v[cle], y];
        dessine();
      });
    });
    // La question d'entrée. ⚠ PASSER À « DÉPANNAGE » RETIRE LES CHANTIERS
    // COCHÉS, et il le faut : un chantier coché ferait repartir la fiche en
    // intervention au premier enregistrement — c'est lui qui tranche, pas la
    // voie choisie à l'écran. Dans l'autre sens, le type de panne s'efface :
    // une rénovation de cuisine n'a pas de type de panne, et le garder
    // l'enverrait en base sans que rien ne le montre.
    dans.querySelectorAll('[data-voie]').forEach(b => b.onclick = () => {
      const voie = b.dataset.voie;
      if (voie === v.voie) return;
      v.voie = voie;
      if (voie === 'depannage') {
        v.types_travaux = (v.types_travaux || []).filter(t => !CHANTIERS.includes(t));
      } else {
        // ⚠ UNE LISTE VIDE, PAS UNE CHAÎNE VIDE : `depannage_type` porte
        // plusieurs types de panne depuis qu'Élodie l'a demandé, et les puces
        // appellent `.filter` dessus. Une chaîne faisait planter le dessin au
        // retour en dépannage — l'écran restait figé sur l'intervention.
        v.depannage_type = [];
      }
      dessine();
    });
    // Le choix unique rangé dans une liste : le clic REMPLACE, un second clic
    // sur la même puce déselectionne — c'est le seul moyen de revenir à « rien
    // de choisi » après s'être trompé, comme pour `puce`.
    dans.querySelectorAll('[data-puce-seule]').forEach(g => {
      const cle = g.dataset.puceSeule;
      g.querySelectorAll('.fa-chip').forEach(b => b.onclick = () => {
        const y = b.dataset.val;
        v[cle] = (v[cle] || []).includes(y) ? [] : [y];
        // Changer de métier change les types de panne proposés : garder ceux de
        // l'autre métier afficherait des pannes que sa grille ne connaît pas,
        // et les enverrait en base à l'enregistrement.
        if (cle === 'types_travaux') v.depannage_type = [];
        dessine();
      });
    });
    dans.querySelectorAll('[data-puce]').forEach(g => {
      const cle = g.dataset.puce;
      g.querySelectorAll('.fa-chip').forEach(b => b.onclick = () => {
        // Un second clic sur la puce retenue la désélectionne : c'est le seul
        // moyen de revenir à « rien de choisi » après s'être trompé.
        v[cle] = v[cle] === b.dataset.val ? '' : b.dataset.val;
        dessine();
      });
    });
    // « Autre… » dans « Connu via ». ⚠ APRÈS la boucle `data-puce` : ces trois
    // boutons portent `fa-chip` et elle leur a déjà posé son clic, qu'on
    // remplace ici.
    const ouvrirAutre = dans.querySelector('#rgp-autre-ouvrir');
    if (ouvrirAutre) ouvrirAutre.onclick = () => { autreConnu = true; dessine(); };
    const champAutre = dans.querySelector('#rgp-autre-connu');
    if (champAutre) {
      champAutre.focus();
      const fermer = () => { autreConnu = false; dessine(); };
      const ok = dans.querySelector('#rgp-autre-ok');
      dans.querySelector('#rgp-autre-x').onclick = fermer;
      ok.onclick = async () => {
        if (!champAutre.value.trim()) { champAutre.focus(); return; }
        ok.disabled = true;
        const a = await ajouterSource(champAutre.value, CONNU);
        if (!a.ok) { toast(`Source non ajoutée — ${a.motif}`, 'err'); ok.disabled = false; return; }
        v.comment_connu = a.nom;
        autreConnu = false;
        dessine();
      };
      // Entrée ajoute, Échap referme le champ — sans enregistrer ni fermer la fiche.
      champAutre.onkeydown = (e) => {
        if (e.key === 'Enter') { e.preventDefault(); ok.click(); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermer(); }
      };
    }

    const ecran = nomEcran();
    if (ecran === 'prospect') {
      // Les champs du suivi vivent sur cet écran depuis le 01/10 : voir le
      // bloc « Provenance et suivi » dans `ecranProspect`.
      ['raison_sociale', 'prenom', 'nom', 'telephone', 'email', 'adresse',
        'code_postal', 'ville', 'recommandation', 'commentaire'].forEach(poser);
      const ap = dans.querySelector('#rgp-apporteur_id');
      if (ap) ap.onchange = () => {
        if (ap.value === NOUVEAU_PARTENAIRE) { nouvelApporteur = true; dessine(); return; }
        v.apporteur_id = ap.value;
      };
      // ⚠ « + Nouveau partenaire… » (03/12/2026, Élodie : « je voudrais pouvoir
      // ajouter un partenaire ici ») crée la fiche TOUT DE SUITE dans
      // l'annuaire, en apporteur actif — la même que le bouton de l'écran
      // Apporteurs d'affaires, qui la complétera (téléphone, secteur…).
      // L'attacher à la fiche projet, lui, attend « Enregistrer », comme le
      // reste du formulaire.
      const champApp = dans.querySelector('#rgp-app-nom');
      if (champApp) {
        champApp.focus();
        const fermerApp = () => { nouvelApporteur = false; dessine(); };
        const okApp = dans.querySelector('#rgp-app-ok');
        dans.querySelector('#rgp-app-x').onclick = fermerApp;
        okApp.onclick = async () => {
          const nom = champApp.value.trim();
          if (!nom) { champApp.focus(); return; }
          const cle = (t) => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
          const deja = choixApporteurs().find(([, n]) => cle(n) === cle(nom));
          if (deja) {
            v.apporteur_id = deja[0]; nouvelApporteur = false;
            toast(`« ${deja[1]} » existait déjà : choisi`);
            dessine(); return;
          }
          okApp.disabled = true;
          const r = await creerPartenaire({ societe: nom, type_partenaire: 'apporteur' });
          if (!r.ok) { toast(`Partenaire non créé — ${r.motif}`, 'err'); okApp.disabled = false; return; }
          v.apporteur_id = r.ligne?.id || '';
          nouvelApporteur = false;
          toast(`« ${nom} » ajouté aux apporteurs d’affaires`);
          dessine();
        };
        champApp.onkeydown = (e) => {
          if (e.key === 'Enter') { e.preventDefault(); okApp.click(); }
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermerApp(); }
        };
      }

      // Le rappel. ⚠ Les raccourcis POSENT une date dans le champ, ils ne le
      // remplacent pas : on clique « Dans 3 j » puis on ajuste si besoin.
      dans.querySelectorAll('[data-rappel]').forEach(b2 => b2.onclick = () => {
        const j = decale(aujourdhuiParis(), Number(b2.dataset.rappel));
        v.rappel_jour = v.rappel_jour === j ? '' : j;
        if (!v.rappel_jour) v.rappel_heure = '';
        dessine();
      });
      const rj = dans.querySelector('#rgp-rappel_jour');
      // ⚠ `change` ET PAS `input` SUR UNE DATE : à la frappe, « 0002-01-01 »
      // passe par le gestionnaire avant que l'année soit finie de taper.
      if (rj) rj.onchange = () => { v.rappel_jour = rj.value; dessine(); };
      const rh = dans.querySelector('#rgp-rappel_heure');
      if (rh) rh.oninput = () => { v.rappel_heure = rh.value; };
      const ro = dans.querySelector('#rgp-rappel_objet');
      // ⚠ ON NE REDESSINE PAS A LA FRAPPE : le champ serait detruit et recree a
      // chaque caractere, et le curseur partirait avec l'ancien — defaut deja
      // vecu sur le montant des travaux de la fiche projet BTP. Seule la
      // phrase d'apercu est remise a jour, en place.
      if (ro) ro.oninput = () => {
        v.rappel_objet = ro.value;
        const dit = dans.querySelector('.rgp-rappel-dit');
        if (!dit) return;
        // Les mêmes trois cas que le rendu, sinon la phrase et l'écran se
        // contredisent dès qu'on tape sans avoir choisi de date.
        const manque = !v.rappel_jour && v.rappel_objet.trim();
        dit.classList.toggle('est-manque', !!manque);
        dit.innerHTML = v.rappel_jour
          ? `Dans la to-do : « <b>${esc(apercuRappel(v))}</b> ».`
          : manque
            ? 'Il manque la date : sans elle, ce rappel ne sera pas posé.'
            : 'Aucun rappel. Choisissez une date pour en poser un dans la to-do du CRM.';
      };
      // ⚠ RETIRER LA DATE N'EFFACE PLUS L'OBJET : le champ reste visible, donc
      // effacer son contenu se verrait comme une perte — on vient d'écrire
      // trois lignes et elles disparaissent sous les yeux. Sans date, rien
      // n'est posé de toute façon, et la phrase le dit.
      dans.querySelector('#rgp-rappel-non')?.addEventListener('click', () => {
        v.rappel_jour = ''; v.rappel_heure = ''; dessine();
      });

      const diff = dans.querySelector('#rgp-adresse_differente');
      // ⚠ COCHER VIDE LES TROIS CHAMPS (01/10/2026, demandé : « si on coche que
      // l'adresse est différente ça supprime automatiquement le champ
      // pré-rempli »). J'avais fait l'inverse — recopier le chantier pour
      // n'avoir qu'un numéro à changer —, et c'est à côté : on coche pour
      // saisir une AUTRE adresse, et un champ déjà rempli oblige à l'effacer
      // avant de taper, à la main, trois fois.
      //
      // ⚠ SEUL LE CLIC VIDE, JAMAIS L'OUVERTURE DE LA FICHE. `onchange` ne part
      // que sur un geste ; la case cochée d'office à l'ouverture, parce que le
      // prospect habite ailleurs, ne passe pas par ici — sinon rouvrir une
      // fiche effacerait l'adresse qu'elle porte.
      if (diff) diff.onchange = () => {
        v.adresse_differente = diff.checked;
        if (diff.checked) {
          // ⚠ ON MET DE CÔTÉ AVANT DE VIDER. Sans ça, cocher puis se raviser
          // PERDAIT l'adresse du prospect dès que le chantier n'en a pas —
          // trouvé à l'essai, sur une fiche dont l'adresse de chantier est
          // vide : les trois champs partaient et rien ne les ramenait.
          v._adresseAvant = { adresse: v.adresse, code_postal: v.code_postal, ville: v.ville };
          v.adresse = ''; v.code_postal = ''; v.ville = '';
        }
        // ⚠ ET DÉCOCHER REPOSE CELLE DU CHANTIER (02/10/2026, demandé : « si on
        // reclique dessus pour "même adresse" ça remet automatiquement
        // l'adresse du projet »). L'enregistrement le faisait déjà — c'est
        // `adresseProspect` qui tranche —, mais `v` restait vide : on cochait,
        // on se ravisait, et les trois champs qu'on venait d'effacer restaient
        // blancs sous les yeux. La valeur est désormais VRAIMENT reposée, donc
        // ce qu'on voit est ce qui sera écrit.
        else {
          // Décocher repose l'adresse du CHANTIER — c'est ce que « même
          // adresse » veut dire. À défaut, on rend ce qu'on avait mis de côté :
          // un chantier sans adresse ne doit pas effacer celle du prospect.
          const ch = adresseChantier(v);
          const aUneAdresse = ch.adresse || ch.code_postal || ch.ville;
          const remis = aUneAdresse ? ch : (v._adresseAvant || { adresse: '', code_postal: '', ville: '' });
          v.adresse = remis.adresse || ''; v.code_postal = remis.code_postal || '';
          v.ville = remis.ville || '';
        }
        dessine();
        // Le curseur dans le premier des trois champs qu'on vient de vider :
        // c'est la seule raison de cocher.
        dans.querySelector('#rgp-adresse')?.focus();
      };
      return;
    }
    if (ecran === 'projet') {
      ['superficie', 'adresse_chantier', 'code_postal_chantier', 'ville_chantier',
        'projet_description'].forEach(poser);
      return;
    }

    // --- l'écran rendez-vous
    dans.querySelector('#rgp-sem-prec')?.addEventListener('click', () => {
      agenda.semaine = decale(agenda.semaine, -7); chargerAgenda(true);
    });
    dans.querySelector('#rgp-sem-suiv')?.addEventListener('click', () => {
      agenda.semaine = decale(agenda.semaine, 7); chargerAgenda(true);
    });
    // ⚠ CHANGER LA DURÉE NE RELIT PAS L'AGENDA : ce qui est occupé ne dépend
    // pas de la durée qu'on cherche, seules les places libres se recalculent.
    // Relire ferait un appel réseau à chaque clic sur « 1 h 30 ».
    // Changer d'agenda, c'est relire : ce qui est occupé n'est plus le même, et
    // un créneau retenu dans l'autre agenda n'a plus de raison d'être libre.
    dans.querySelectorAll('[data-agenda-de]').forEach(b2 => b2.onclick = () => {
      if (v.rdv_agenda === b2.dataset.agendaDe) return;
      v.rdv_agenda = b2.dataset.agendaDe;
      v.rdv_jour = ''; v.rdv_heure = '';
      chargerAgenda(true);
    });
    dans.querySelectorAll('[data-duree]').forEach(b2 => b2.onclick = () => {
      v.rdv_duree = Number(b2.dataset.duree);
      // ⚠ UN CRÉNEAU RETENU PEUT NE PLUS TENIR : passer de 1 h à 2 h sur un
      // 17:30 déborderait la fermeture, ou mordrait sur le rendez-vous
      // suivant. On le relâche plutôt que d'enregistrer un horaire impossible.
      if (v.rdv_jour && !encorePossible()) { v.rdv_jour = ''; v.rdv_heure = ''; }
      dessine();
    });
    dans.querySelector('#rgp-rdv-sms')?.addEventListener('change', (e) => {
      v.rdv_sms = e.target.checked;
    });
    dans.querySelectorAll('[data-jour][data-heure]').forEach(b2 => b2.onclick = () => {
      const meme = v.rdv_jour === b2.dataset.jour && v.rdv_heure === b2.dataset.heure;
      v.rdv_jour = meme ? '' : b2.dataset.jour;
      v.rdv_heure = meme ? '' : b2.dataset.heure;
      dessine();
    });
    dans.querySelector('#rgp-rdv-retirer')?.addEventListener('click', () => {
      v.rdv_jour = ''; v.rdv_heure = ''; dessine();
    });
    chargerAgenda(false);
  };

  /** Le créneau retenu tient-il encore, à la durée courante ? */
  const encorePossible = () => {
    if (!agenda.occupes || !v.rdv_jour || !v.rdv_heure) return true;
    const occ = occupationDuJour(agenda.occupes, v.rdv_jour);
    const [h, m] = v.rdv_heure.split(':').map(Number);
    return placesLibres(occ, {
      duree: Number(v.rdv_duree) || 60,
      // ⚠ LE MÊME FILTRE QU'À L'AFFICHAGE, et c'est le point : ce contrôle
      // relit l'heure retenue au moment d'enregistrer. Sans les fenêtres ici,
      // un créneau choisi puis rendu invalide par un changement d'agenda ou de
      // durée passerait quand même.
      fenetres: fenetresDuJour(quiRecoitLeRdv(), v.rdv_jour),
    }).includes(h * 60 + m);
  };

  /**
   * Va lire l'agenda, puis redessine.
   *
   * ⚠ ON NE REDESSINE QUE SI L'ÉCRAN EST ENCORE CELUI-LÀ : la lecture prend une
   * seconde, et pendant ce temps on peut être reparti sur « Le prospect ». Un
   * redessin aveugle y ramènerait la grille, en effaçant un nom en train d'être
   * tapé.
   */
  async function chargerAgenda(force) {
    if (agenda.charge && !force) return;
    if (!force && agenda.occupes) return;
    agenda.charge = true;
    if (force) { agenda.occupes = null; agenda.erreur = null; dessine(); }
    const du = agenda.semaine;
    const r = await lireCreneaux({ du, au: decale(du, JOURS_SEMAINE - 1), pour: v.rdv_agenda || null });
    // La semaine a pu changer pendant l'appel : on jette une réponse périmée
    // plutôt que d'afficher les créneaux d'une autre semaine.
    if (agenda.semaine !== du) return;
    agenda.charge = false;
    if (r.ok) {
      agenda.occupes = r.occupes; agenda.lu_a = r.lu_a; agenda.demo = !!r.demo; agenda.erreur = null;
    } else {
      agenda.occupes = []; agenda.erreur = r.motif;
    }
    if (nomEcran() === 'rendezvous') dessine();
  }

  // Le code postal qui a décidé de l'aiguillage, pour que le message dise
  // POURQUOI la demande est partie — « dans le 06 » et non « parce que c'est la
  // règle ». Même ordre que `rgd-metiers.js` : le chantier, le prospect à
  // défaut.
  const depDit = (q) => (String(q.code_postal_chantier || '').trim()
    || String(q.code_postal || '').trim()).slice(0, 2);

  async function enregistrer() {
    // ⚠ LE NOM ET UN MOYEN DE RAPPEL, RIEN DE PLUS, ET SEULEMENT À LA CRÉATION.
    // Le site exige onze champs parce qu'il parle à un inconnu qu'il ne pourra
    // pas relancer. Ici c'est quelqu'un de la maison qui saisit, souvent pendant
    // l'appel : refuser la fiche faute de superficie perdrait le prospect pour
    // de bon. Le nom seul ne suffit pas non plus — une fiche qu'on ne peut pas
    // rappeler n'est pas un prospect, c'est une ligne.
    //
    // ⚠ AUCUNE EXIGENCE NOUVELLE EN MODIFICATION : l'ancien formulaire n'en
    // avait pas, et en ajouter une bloquerait l'enregistrement de fiches qui se
    // corrigent très bien aujourd'hui.
    if (!x) {
      const cleNom = pro ? 'raison_sociale' : 'nom';
      if (!String(v[cleNom] ?? '').trim()) {
        etatPas.pas = 1; dessine(); marque([cleNom]);
        return toast('Le nom est obligatoire', 'warn');
      }
      if (!v.email.trim() && !v.telephone.trim()) {
        etatPas.pas = 1; dessine(); marque(['email', 'telephone']);
        return toast('Un e-mail ou un téléphone, au moins : sans quoi la demande ne se rappelle pas', 'warn');
      }
    }
    const ok = dans.querySelector('#rgp-ok');
    const libelle = ok.textContent;
    ok.disabled = true; ok.textContent = x ? 'Enregistrement…' : 'Création…';
    const r = await enregistrerProjet(x, v);
    if (!r.ok) {
      ok.disabled = false; ok.textContent = libelle;
      return toast(`Non enregistré — ${r.motif}`, 'err');
    }
    // ⚠ CE QUE LE RENDEZ-VOUS A DONNÉ SE DIT, MÊME QUAND TOUT VA BIEN : poser
    // une visite envoie un mail à un client et crée une ligne dans l'agenda de
    // quelqu'un. Un « Enregistré » muet laisserait se demander si c'est parti.
    if (r.rdv) {
      if (!r.rdv.ok) {
        toast(`Fiche enregistrée, mais le rendez-vous n’a pas pu être pris — ${r.rdv.motif}`, 'warn');
      } else if (r.rdv.manques?.length) {
        toast(`Rendez-vous pris — ${r.rdv.manques.join(' ; ')}`, 'warn');
      } else {
        toast(`Rendez-vous pris${r.rdv.mail ? ' et confirmation envoyée' : ''}`);
      }
    }
    // ⚠ UN AIGUILLAGE SE DIT, ET SE DÉFAIT (28/10/2026, Élodie : un message
    // « avec possibilité d'annuler »). La demande vient de partir chez
    // quelqu'un d'autre : muette, elle disparaîtrait de la liste de celui qui
    // vient de la saisir sans qu'il sache pourquoi — le genre de magie qui fait
    // ressaisir la fiche une seconde fois. Le bouton rend la main sans rouvrir
    // la fiche.
    if (r.aiguillage) {
      toastGeste(
        `${r.aiguillage.metier} dans le ${depDit(v)} — envoyée à ${r.aiguillage.vers.full_name}`,
        {
          libelle: 'Garder',
          action: async () => {
            await r.aiguillage.reprendre();
            toast('Demande gardée');
            apres?.(r);
          },
        });
    }
    // Le rappel se dit aussi : il crée une tâche dans la to-do de quelqu'un.
    if (r.rappel && !r.rappel.ok) {
      toast(`Le rappel n’a pas pu être posé — ${r.rappel.motif}`, 'warn');
    } else if (r.rappel?.ok && !r.rdv) {
      toast(`Rappel ajouté à la to-do pour le ${fmtDate(r.rappel.jour)}`);
    }
    apres?.(r);
  }

  dessine();

  // ⚠ LES PRESTATIONS CRÉÉES ARRIVENT APRÈS LE PREMIER DESSIN, et c'est sans
  // conséquence : la liste vient d'un document du site, pas du cache, donc on
  // ne peut pas l'avoir avant d'ouvrir. Elle est retenue pour la session — le
  // second formulaire ouvert les a d'emblée.
  //
  // ⚠ ON NE REDESSINE PAS SOUS LES DOIGTS DE QUELQU'UN QUI ÉCRIT. Un clic sur
  // une puce redessine déjà tout le formulaire, c'est donc un geste admis ici ;
  // mais le faire pendant une saisie déplacerait le curseur. Si quelqu'un est
  // dans un champ, on laisse : le prochain clic de puce ou changement d'étape
  // fera apparaître les valeurs, et il en reste beaucoup à faire avant
  // d'arriver aux travaux.
  chargerTitresPrestations().then((titres) => {
    if (!titres.length) return;
    const actif = document.activeElement;
    if (actif && /^(INPUT|TEXTAREA|SELECT)$/.test(actif.tagName)) return;
    dessine();
  }).catch(() => {});

  return { nomDit };
}

/**
 * « + Nouvelle demande » — la même fiche projet, dans sa propre fenêtre.
 *
 * ⚠ C'EST LA SEULE DIFFÉRENCE ENTRE LES DEUX PORTES : ici une modale, là un
 * morceau de la fiche. Le formulaire, lui, est le même objet — c'était tout le
 * sujet de la demande.
 */
export function nouvelleDemandeRgd(apporteurs, apres) {
  const m = openModal('Nouvelle demande', '<div id="rgp-hote"></div>', { wide: true });
  ficheProjetRgd({
    dans: m.querySelector('#rgp-hote'),
    apporteurs,
    annuler: () => closeModal(),
    apres: () => { closeModal(); toast('Demande créée'); apres?.(); },
  });
  // Le premier champ du premier écran. Ce n'est plus le prénom depuis le
  // 01/10 : la première étape est « Le projet », et son premier champ est une
  // rangée de puces — il n'y a donc rien à focaliser, et `?.` suffit.
  m.querySelector('#rgp-prenom')?.focus();
}
