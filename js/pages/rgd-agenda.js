// Espace RGD Renova — agenda
//
// LA PRÉSENTATION EST CELLE DU TABLEAU DE BORD (23/09/2026) : un hub en deux
// colonnes — mini-calendrier et prochains rendez-vous à gauche, la semaine en
// grille horaire à droite —, les flèches ‹ ›, et « + Événement ». La liste
// « À venir / Passés » qu'il y avait ici est remplacée : elle disait les mêmes
// rendez-vous, mais on ne lit pas une semaine dans un tableau de lignes.
//
// ⚠ LA SEMAINE, ET RIEN QUE LA SEMAINE (demandé le 24/09/2026). La bascule
// Jour / Semaine est retirée. Deux raisons, et la seconde est la vraie : avec
// deux rendez-vous à venir sur sept, la vue Jour montrait une colonne vide
// neuf fois sur dix ; et une bascule qui garde son choix en mémoire fait
// qu'on rouvre l'écran dans une échelle qu'on n'a pas demandée, sans
// comprendre pourquoi il est vide. Une seule échelle, toujours la même.
//
// ⚠ LA GRILLE S'AFFICHE MÊME SANS UN SEUL RENDEZ-VOUS (même demande). Elle
// était remplacée par un pavé « Aucun rendez-vous », ce qui coûtait deux
// choses : on perdait les repères — quel jour, quelle date, où en est-on dans
// la semaine — et l'écran changeait de forme d'une semaine à l'autre. Une
// semaine libre EST une information, et elle se lit dans une grille vide, pas
// dans une phrase. La phrase reste, en petit, au-dessus.
//
// D'OÙ VIENNENT CES RENDEZ-VOUS, ET PAS D'OÙ ON CROYAIT
// Le tableau de bord RGD a une table `evenements` (232 lignes), et j'avais écrit
// dans la migration du rang 1 qu'elle n'avait pas à être reprise puisqu'elle
// était « déjà poussée vers Google ». C'était faux dans le détail : `evenements`
// porte un `google_event_id` sur **toutes** ses lignes — c'est elle qui est une
// copie de Google, pas l'inverse. Cet écran lit `agenda_events`, c'est-à-dire
// Google relu par le worker, qui est la source.
//
// ⚠ TROIS ÉCARTS AVEC L'ORIGINAL, ET AUCUN N'EST UN OUBLI.
//
// 1. LA FENÊTRE. L'original interroge Google en direct pour le mois affiché ;
//    ici on lit un reflet, qui ne couvre que ce que le worker a relevé. Un
//    calendrier navigable donne envie d'aller loin, et au-delà l'écran serait
//    vide — non pas parce qu'il n'y a rien, mais parce que rien n'a été relevé.
//    La navigation est donc **bornée à la fenêtre**, les flèches se grisent au
//    bout, et les bornes sont écrites sous le calendrier. Un agenda incomplet se
//    lit sinon comme un agenda libre, ce qui est pire que faux.
//
//    ⚠ LES BORNES SE CALCULENT, ELLES NE SE DÉDUISENT PAS DES DONNÉES.
//    La première version prenait `min(day)` et `max(day)` des lignes reçues :
//    c'étaient les bornes du PREMIER et du DERNIER RENDEZ-VOUS, pas celles de la
//    fenêtre. Au 23/09/2026 elle annonçait « relevé jusqu'au 13 octobre » alors
//    que le worker allait à J+30, et **interdisait de naviguer dans les jours
//    relevés mais vides** — des jours dont on sait pourtant qu'ils sont libres,
//    ce qui est une information. Les constantes ci-dessous sont donc le miroir de
//    `PASSE` / `AVENIR` du worker (`worker/src/agenda_crm.js`) : les changer d'un
//    côté sans l'autre fait promettre des jours qu'on n'a pas, ou en cacher.
//
// 2. LES COULEURS. L'original teinte chaque rendez-vous avec le `colorId` de
//    Google. `agenda_events` **n'a pas cette colonne** — le relevé ne la
//    rapatrie pas. On colore donc par **calendrier**, ce que l'on sait
//    (`calendar_id`) : ça rend le même service — distinguer d'un coup d'œil —
//    sans prétendre reproduire la couleur choisie dans Google.
//
// 3. LA FRAÎCHEUR. Pas de pastille « ● Temps réel » : elle lit
//    `/api/google/status`, qui dit si le *watch* Google est actif côté worker.
//    Ce n'est pas ce qui compte ici — ce qui compte, c'est la date du dernier
//    relevé arrivé dans le CRM, et c'est elle qui est affichée.
//
// ⚠ L'ÉCRAN RELÈVE GOOGLE LUI-MÊME EN S'OUVRANT (24/09/2026).
// Avant, il se contentait de lire le reflet, rafraîchi par un cron toutes les
// trente minutes : on pouvait donc tomber sur un agenda vieux d'une demi-heure
// — ou vide, quand l'autre relevé venait d'effacer la journée. Demandé par
// Mickael le 24/09 : « on ne peut pas faire une synchronisation en temps réel,
// ce sera beaucoup plus simple ». Oui, et c'est même plus simple que d'y
// arriver par le cron : quelqu'un qui regarde son agenda est précisément le
// moment où il faut aller voir Google.
//
// `declencher_releve_agenda` est une fonction SECURITY DEFINER déjà ouverte
// aux comptes connectés : elle lit le jeton partagé côté base et appelle
// l'Edge Function. Le jeton ne descend jamais dans le navigateur.
//
// ⚠ ELLE REND LA MAIN AVANT QUE LE RELEVÉ SOIT FAIT. `net.http_post` est
// asynchrone : la fonction rend un numéro de requête, pas un résultat. On
// recharge donc la table DEUX FOIS, à quelques secondes — un seul essai
// tombait trop tôt une fois sur deux. Rien ne clignote entre les deux : on ne
// redessine que si les lignes ont changé.
//
// CRÉER UN RENDEZ-VOUS
// `POST /api/evenements` écrit dans D1 **puis pousse vers Google**
// (`syncEventToGoogle`). Le rendez-vous part donc bien dans l'agenda. ⚠ Mais il
// ne revient dans cet écran qu'au relevé suivant, puisqu'on lit Google et non
// D1 : trente minutes pour aujourd'hui, demain pour un autre jour. La modale le
// dit, sinon on le chercherait en vain dans la grille.
import { db } from '../data/db.js';
import { scope } from '../data/scope.js';
import { esc, isoDay, relDay, toast, openModal, closeModal } from '../ui.js';
import { poserEspace } from './espace.js';
import { cadre, guard, KEY } from './rgd-espace.js';
// ⚠ CET ÉCRAN SERT DÉSORMAIS DEUX STRUCTURES (19/11/2026, Élodie : « on peut
// rajouter l'agenda google sur le crm de la référence courtage ? »). Tout ce
// qui était propre à RGD — l'habillage, le contrôle d'accès, l'adresse de la
// page et la clé d'activité — passe par cet objet. `rgdAgendaPage` garde son
// nom et son comportement ; `courtage-agenda.js` fournit les siens.
//
// ⚠ ET LA CLÉ N'EST PAS DÉCORATIVE : elle filtre `agenda_events.activity`.
// Les deux agendas vivent dans la MÊME table, et c'est elle qui garantit
// qu'un rendez-vous de courtage n'apparaît jamais dans l'agenda de RGD.
const ESPACE_RGD = { cle: KEY, cadre, guard, hash: '#/rgd/agenda', titre: 'RGD Renova — Agenda' };
// ⚠ LE FORMULAIRE A QUITTÉ CE FICHIER LE 30/09/2026, avec les deux calculs
// d'heure qu'il porte : le tableau de bord de BTP Expertise crée désormais ses
// rendez-vous par le même. Il en est SORTI, pas recopié — `decale` et
// `finApres` corrigent chacun un défaut vécu, et deux copies d'une correction
// n'en restent une que jusqu'au jour où l'on n'en corrige qu'une.
import { formulaireEvenement } from './evenement-form.js';
import { decale, finApres } from '../data/evenements.js';
// Ouvrir, déplacer, supprimer : les trois gestes passent par le même module.
import { lireEvenement, modifierEvenement, supprimerEvenement } from '../data/evenements.js';
import { creerAgendaPersonnel } from '../comptes.js';

// JUSQU'OÙ ON A LE DROIT DE NAVIGUER.
//
// Ces deux nombres ont changé trois fois en deux jours, et l'histoire dit
// pourquoi ils sont si larges aujourd'hui.
//
// Ils valaient 90 / 365, recopiés de `worker/src/agenda_crm.js` : le bon
// chiffre pour le mauvais relevé, puisque ce worker n'écrivait plus rien.
// Ils sont passés à 7 / 30, la fenêtre du cron Supabase — honnête, mais
// étouffant : au-delà d'un mois, l'écran refusait d'avancer.
//
// ⚠ DEPUIS LE 24/09/2026, L'ÉCRAN RELÈVE LA SEMAINE QU'IL AFFICHE. Le cron ne
// décide donc plus de ce qu'on a le droit de regarder : n'importe quelle
// semaine se remplit en allant la chercher. Ces bornes ne sont plus la limite
// des DONNÉES, seulement celle du bon sens — deux ans de part et d'autre, ce
// qu'aucun chantier ne dépasse. Demandé par Mickael : « je voudrais tous les
// rendez-vous de toutes les semaines, exactement comme le Google Agenda. »
const FENETRE = { passe: 730, avenir: 730 };

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet',
  'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JOURS = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];

const jourLong = (j) => new Date(j + 'T00:00:00')
  .toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

// ⚠ AVEC L'ANNÉE, et c'est nécessaire depuis que la fenêtre fait quinze mois :
// `jourLong` l'omet, si bien que les bornes « du 25 juin au 23 septembre »
// se lisaient comme trois mois alors qu'elles en couvrent quinze. L'année n'est
// ajoutée que lorsqu'elle diffère de l'année en cours — la mettre partout
// alourdit un titre qu'on lit vingt fois par jour.
const jourLongAn = (j) => j.slice(0, 4) === String(new Date().getFullYear())
  ? jourLong(j)
  : `${jourLong(j)} ${j.slice(0, 4)}`;

// La première lettre seulement. `text-transform: capitalize` en CSS les met
// toutes — « Semaine Du Lundi 21 Septembre » — et ce n'est pas du français.
const majuscule = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// `decale` et `finApres` sont importés de `data/evenements.js` : ils servent ici
// à la navigation de la grille et là-bas au calcul de l'heure de fin, et les
// deux pièges qu'ils évitent — la conversion UTC d'une heure locale, et
// l'arithmétique sur un `Date` la nuit du changement d'heure — sont écrits
// au-dessus d'eux, là où on les lira en les modifiant.

// Le lundi de la semaine d'un jour. `getDay()` rend 0 pour dimanche : le `+ 6`
// puis `% 7` ramène lundi à 0, sans quoi une semaine commencerait le dimanche.
const lundiDe = (jour) => {
  const d = new Date(jour + 'T12:00:00');
  return decale(jour, -((d.getDay() + 6) % 7));
};

const minutes = (iso) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };
const hhmm = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

// « il y a 12 min », pour savoir si l'écran est frais ou si le relevé est en
// panne. Un agenda muet sans cette indication se lit comme un agenda vide.
const depuis = (d) => {
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 2) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `il y a ${h} h` : `il y a ${Math.round(h / 24)} j`;
};

// La couleur d'un rendez-vous vient de SON CALENDRIER, pas de Google — voir le
// commentaire d'en-tête. Six teintes qui se distinguent entre elles, prises
// dans les variables du thème ; au-delà on recommence, deux calendriers de la
// même couleur valant mieux qu'une teinte inventée à l'exécution.
const TEINTES = ['var(--accent)', 'var(--blue)', 'var(--green)', 'var(--violet)', 'var(--amber)', 'var(--sea)'];
// ⚠ UNE STRUCTURE PEUT DONNER SA PROPRE PALETTE (19/11/2026, Élodie : « peux-tu
// juste me mettre les rendez-vous de cet agenda sur l'écran du crm de la
// référence courtage en bleu clair »). La première teinte est `var(--accent)`,
// et dans l'espace courtage `--accent` VAUT L'ORANGE de la charte : un agenda
// à un seul calendrier y sortait donc orange. La palette se déclare dans
// l'espace, et le courtage ouvre sur l'azur.
// ⚠ `calendriers` PEUT ÊTRE UNE PALETTE (`Map` calendrier → teinte) depuis le
// 28/10/2026 : la direction voit tout le monde dans la même grille, et c'est
// alors LA PERSONNE qui donne la couleur — l'agenda commun, qui peut compter
// plusieurs calendriers, n'en a qu'une. Voir `palette` dans `draw`.
const teinteDe = (calendriers, id, teintes = TEINTES) => {
  if (calendriers instanceof Map) return calendriers.get(id) || teintes[0];
  const i = calendriers.indexOf(id);
  return teintes[(i < 0 ? 0 : i) % teintes.length];
};

/**
 * Le mini-calendrier de navigation. Les jours hors de la fenêtre relevée sont
 * éteints et non cliquables : proposer un jour dont on ne sait rien reviendrait
 * à promettre une réponse qu'on n'a pas.
 */
function miniCalendrier(mois, jourSel, parJour, min, max) {
  const premier = new Date(mois + '-01T12:00:00');
  const debut = lundiDe(premier.toISOString().slice(0, 10));
  const dansLeMois = (j) => j.slice(0, 7) === mois;
  const cases = [];
  for (let i = 0; i < 42; i++) {
    const j = decale(debut, i);
    if (i >= 35 && !dansLeMois(j)) break;
    const dispo = j >= min && j <= max;
    const n = (parJour.get(j) || []).length;
    cases.push(`<button type="button" class="ag-case${dansLeMois(j) ? '' : ' hors'}${
      j === jourSel ? ' on' : ''}${j === isoDay() ? ' auj' : ''}"
      ${dispo ? `data-jour="${j}"` : 'disabled'}
      title="${esc(jourLongAn(j))}${n ? ` — ${n} rendez-vous` : ''}">
      ${Number(j.slice(8))}${n ? `<i class="ag-pt"></i>` : ''}</button>`);
  }
  const [a, m] = mois.split('-').map(Number);
  const precedent = `${m === 1 ? a - 1 : a}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}`;
  const suivant = `${m === 12 ? a + 1 : a}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}`;
  return `<div class="ag-mini">
    <div class="ag-mini-tete">
      <button type="button" class="icon-btn" data-mois="${precedent}"
        ${precedent + '-28' >= min.slice(0, 7) + '-01' ? '' : 'disabled'}>‹</button>
      <b>${esc(MOIS[m - 1])} ${a}</b>
      <button type="button" class="icon-btn" data-mois="${suivant}"
        ${suivant + '-01' <= max ? '' : 'disabled'}>›</button>
    </div>
    <div class="ag-mini-grille">
      ${JOURS.map(j => `<span class="ag-mini-j">${j[0].toUpperCase()}</span>`).join('')}
      ${cases.join('')}
    </div>
  </div>`;
}

/**
 * Une grille horaire. Les rendez-vous sont posés en absolu sur une échelle de
 * minutes, comme dans un vrai calendrier — et non empilés dans l'ordre, ce qui
 * masquerait les chevauchements, justement ce qu'on vient vérifier.
 *
 * ⚠ LA PLAGE S'ADAPTE : 8 h → 19 h par défaut, élargie si un rendez-vous sort
 * de ces bornes. Une plage fixe ferait disparaître un rendez-vous de 7 h.
 */
// ⚠ `ecriture` COMMANDE LE GLISSER, pas seulement l'affichage : un rendez-vous
// qu'on peut attraper et déposer alors que le serveur refusera l'écriture est
// pire qu'un rendez-vous fixe — le geste a l'air d'avoir marché jusqu'à ce que
// la grille revienne en arrière.
/**
 * ⚠ `pxParHeure` EXISTE POUR QUE LA JOURNÉE TIENNE À L'ÉCRAN SUR TÉLÉPHONE
 * (28/10/2026, Élodie : « du premier abord on ne voit pas les rendez-vous de
 * fin de journée »). Mesuré à 375 px avant correction : la grille faisait
 * 618 px et commençait à 399, donc tout ce qui suivait 17 h tombait sous le
 * bord de l'écran — invisible sans dérouler, et rien ne le signalait.
 *
 * ⚠ CE N'EST PAS UN RÉGLAGE DE CONFORT : une heure vaut 52 px sur ordinateur,
 * et cette valeur était écrite en dur ici. Elle le reste pour l'ordinateur,
 * où la place ne manque pas ; seul le téléphone la resserre.
 */
/**
 * La plage d'heures que la grille doit couvrir : 8 h - 19 h par défaut, élargie
 * à ce que les rendez-vous du jour exigent.
 *
 * ⚠ UNE SEULE DÉFINITION, LUE PAR LA GRILLE ET PAR LE CALCUL DE SON ÉCHELLE.
 * Deux copies finiraient par ne plus donner la même plage, et l'échelle serait
 * calculée pour une journée que la grille ne dessine pas — le genre d'écart qui
 * ne se voit qu'à l'écran, sur un téléphone, et seulement certains jours.
 */
function plageHoraire(jours, parJour) {
  const evts = jours.flatMap(j => parJour.get(j) || []).filter(e => !e.all_day);
  let debut = 8 * 60, fin = 19 * 60;
  for (const e of evts) {
    debut = Math.min(debut, Math.floor(minutes(e.starts_at) / 60) * 60);
    fin = Math.max(fin, Math.ceil(minutes(e.ends_at || e.starts_at) / 60) * 60);
  }
  return { debut, fin, heures: (fin - debut) / 60 };
}

/**
 * Les rendez-vous d'une journée qui se chevauchent, côte à côte.
 *
 * ⚠ DEMANDÉ LE 28/10/2026 PAR ÉLODIE pour la vue « Tout le monde » : « si des
 * rendez-vous se chevauchent je voudrais qu'on les voie sur la même ligne avec
 * des couleurs différentes ». Ils s'empilaient l'un sur l'autre sur toute la
 * largeur de la colonne, et celui du dessous disparaissait — on ne voyait pas
 * que Franck et Mickael étaient pris à la même heure. Les couleurs, elles,
 * existaient déjà (une par personne).
 *
 * Rend, pour chaque rendez-vous, sa voie et le nombre de voies de SON groupe :
 * deux rendez-vous qui se touchent partagent la colonne en deux ; un rendez-vous
 * seul garde toute la largeur, même le même jour qu'un groupe.
 */
function voies(evts) {
  const bornes = (e) => {
    const d = minutes(e.starts_at);
    return [d, e.ends_at ? Math.max(minutes(e.ends_at), d + 30) : d + 60];
  };
  const tries = evts.slice().sort((a, b) => bornes(a)[0] - bornes(b)[0] || bornes(b)[1] - bornes(a)[1]);
  const out = new Map();
  let groupe = [], finGroupe = -1, finsDesVoies = [];
  const clore = () => { for (const e of groupe) out.get(e).n = finsDesVoies.length; };
  for (const e of tries) {
    const [d, f] = bornes(e);
    // Un rendez-vous qui commence après la fin de tout le groupe en ouvre un
    // nouveau : il reprend la largeur entière.
    if (d >= finGroupe) { clore(); groupe = []; finsDesVoies = []; finGroupe = -1; }
    let v = finsDesVoies.findIndex(fin => fin <= d);
    if (v < 0) { v = finsDesVoies.length; finsDesVoies.push(f); } else finsDesVoies[v] = f;
    out.set(e, { v, n: 1 });
    groupe.push(e);
    finGroupe = Math.max(finGroupe, f);
  }
  clore();
  return out;
}

// ⚠ EXPORTÉE DEPUIS LE 19/11/2026 : le tableau de bord dessine sa semaine
// avec CETTE grille, pas avec une copie. Élodie, devant une première version
// en lignes : « je ne voulais pas cette présentation en ligne mais plutôt des
// colonnes comme un calendrier hebdomadaire ». Deux calendriers hebdomadaires
// dans la même application auraient divergé au premier correctif — et celui-ci
// sait déjà placer les chevauchements côte à côte et tracer l'heure qu'il est.
export function grille(jours, parJour, calendriers, ecriture, pxParHeure = 52, teintes = TEINTES) {
  const { debut, fin } = plageHoraire(jours, parJour);
  const hauteur = (fin - debut) / 60 * pxParHeure;
  const y = (min) => (min - debut) / (fin - debut) * hauteur;

  const heures = [];
  for (let h = debut / 60; h <= fin / 60; h++) {
    heures.push(`<div class="ag-heure" style="top:${y(h * 60)}px">${String(h).padStart(2, '0')}:00</div>`);
  }

  const colonnes = jours.map(j => {
    const duJour = (parJour.get(j) || []);
    const journee = duJour.filter(e => e.all_day);
    const cales = duJour.filter(e => !e.all_day)
      .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
    return `<div class="ag-col${j === isoDay() ? ' auj' : ''}">
      <div class="ag-col-tete">
        <span class="ag-col-j">${esc(JOURS[(new Date(j + 'T12:00:00').getDay() + 6) % 7])}</span>
        <b>${Number(j.slice(8))}</b>
        ${journee.length ? `<span class="ag-journee" title="${esc(journee.map(e => e.title).join(' · '))}">
          ${journee.length} journée${journee.length > 1 ? 's' : ''}</span>` : ''}
      </div>
      <div class="ag-piste" style="height:${hauteur}px"
        data-piste="${j}" data-debut="${debut}" data-plage="${fin - debut}">
        ${heures.map((_, i) => `<div class="ag-ligne" style="top:${y((debut / 60 + i) * 60)}px"></div>`).join('')}
        ${j === isoDay() ? (() => {
          const m = new Date().getHours() * 60 + new Date().getMinutes();
          return m >= debut && m <= fin ? `<div class="ag-now" style="top:${y(m)}px"></div>` : '';
        })() : ''}
        ${((voie) => cales.map(e => {
          const d = minutes(e.starts_at);
          // La voie du rendez-vous : `left` et `width` en ligne, qui priment
          // sur `.ag-evt` (pleine largeur) seulement quand il y a chevauchement.
          const { v, n } = voie.get(e) || { v: 0, n: 1 };
          const cote = n > 1 ? `left:calc(3px + (100% - 6px) * ${v} / ${n});right:auto;width:calc((100% - 6px) / ${n} - 2px);` : '';
          const f = e.ends_at ? Math.max(minutes(e.ends_at), d + 30) : d + 60;
          // ⚠ UN BOUTON, PLUS UN LIEN VERS GOOGLE (30/09/2026, demandé :
          // « pouvoir cliquer sur le rdv pour en savoir plus »). Le lien
          // emmenait dans un autre outil, dans un autre onglet, pour lire ce
          // que le CRM a déjà — et il ne permettait ni de déplacer ni de
          // supprimer. Il n'est pas perdu : le panneau le propose.
          // ⚠ `ag-court` : moins de 26 px de haut, le titre et l'heure ne
          // tiennent pas l'un sous l'autre. Le tableau de bord (32 px par heure
          // depuis le 02/12/2026) les pose alors sur une seule ligne ; l'écran
          // Agenda n'a pas de règle pour cette classe et reste inchangé.
          return `<button type="button" class="ag-evt${y(f) - y(d) < 26 ? ' ag-court' : ''}" data-ev="${esc(e.id)}"
                ${ecriture ? 'draggable="true"' : ''}
                style="top:${y(d)}px;height:${Math.max(18, y(f) - y(d))}px;${cote}
                --ag-teinte:${teinteDe(calendriers, e.calendar_id, teintes)}"
                title="${esc(e.title || '')}${e.location ? ' — ' + esc(e.location) : ''}">
            <b>${esc(e.title || '(sans titre)')}</b>
            <span>${esc(hhmm(e.starts_at))}${e.location ? ' · ' + esc(e.location) : ''}</span>
          </button>`;
        }).join(''))(voies(cales))}
      </div>
    </div>`;
  }).join('');

  return `<div class="ag-grille">
    <div class="ag-heures" style="height:${hauteur}px">${heures.join('')}</div>
    <div class="ag-cols">${colonnes}</div>
  </div>`;
}

// Le formulaire de création vit dans `evenement-form.js` : il est partagé avec
// le tableau de bord de BTP Expertise depuis le 30/09/2026. Ce qu'il faut en
// savoir ici : il crée DIRECTEMENT dans Google, et le rendez-vous EN REVIENT
// avant que la réponse arrive — le serveur relève la journée visée et attend,
// d'où le redessin qui suit l'enregistrement.

// ⚠ `p2` EST PARTI AVEC LE FORMULAIRE dans `evenement-form.js`, qui ne
// l'exporte pas — et il reste utilisé ici pour composer les heures envoyées au
// serveur. On le redonne sur place : élargir l'interface d'un module partagé
// pour deux chiffres coûterait plus cher que cette ligne.
// ⚠ `node --check` NE VOIT PAS CE GENRE DE TROU : il valide la syntaxe, pas les
// liaisons. Sans cette ligne, le premier déplacement lèverait un ReferenceError
// à l'exécution, et nulle part avant.
const p2 = (n) => String(n).padStart(2, '0');

// ------------------------------------- ouvrir, et déplacer à la souris
// ⚠ LE GLISSER ET LES CHAMPS SONT LES DEUX CHEMINS DU MÊME GESTE, et aucun des
// deux ne suffit seul (30/09/2026). Le glisser est le plus direct à la souris,
// mais **il ne fonctionne pas au doigt** — constaté sur les photos des
// réalisations, d'où les flèches ajoutées là-bas — et il ne peut pas déposer
// un rendez-vous sur un jour qui n'est pas affiché. Les champs du panneau font
// les deux.
const PAS_MIN = 15;

function lierGrille(root, ecriture, apres) {
  // ⚠ ON RETROUVE LE RENDEZ-VOUS DANS LA MÊME SOURCE QUE LE DESSIN,
  // `scope.rgd(...)`, et jamais dans une copie gardée de côté : le relevé
  // remplace ces lignes, et une copie désignerait un rendez-vous qui n'existe
  // plus à l'identique.
  const parId = (id) => db.t('agenda_events').find(e => e.id === id) || null;

  root.querySelectorAll('[data-ev]').forEach(b => {
    b.onclick = () => {
      const ev = parId(b.dataset.ev);
      if (ev) panneauEvenement(ev, ecriture, apres);
    };
    if (!ecriture) return;
    b.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', b.dataset.ev);
      e.dataTransfer.effectAllowed = 'move';
      b.classList.add('est-pris');
    });
    b.addEventListener('dragend', () => b.classList.remove('est-pris'));
  });

  if (!ecriture) return;

  root.querySelectorAll('[data-piste]').forEach(piste => {
    // ⚠ IL FAUT ANNULER `dragover` POUR QUE `drop` EXISTE. Sans
    // `preventDefault`, le navigateur refuse le dépôt et rien ne se passe —
    // même piège que la zone de fichiers de la fiche projet.
    piste.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      piste.classList.add('survol');
    });
    piste.addEventListener('dragleave', () => piste.classList.remove('survol'));

    piste.addEventListener('drop', async (e) => {
      e.preventDefault();
      piste.classList.remove('survol');
      const ev = parId(e.dataTransfer.getData('text/plain'));
      if (!ev) return;

      // L'heure visée se lit de la POSITION DU CURSEUR dans la piste, rapportée
      // à la plage horaire que la colonne couvre — celle-ci s'adapte aux
      // rendez-vous du jour, elle n'est donc pas toujours 8 h → 19 h.
      const boite = piste.getBoundingClientRect();
      const debut = Number(piste.dataset.debut);
      const plage = Number(piste.dataset.plage);
      const brut = debut + ((e.clientY - boite.top) / boite.height) * plage;
      // Arrondi au quart d'heure : au pixel près on obtiendrait 14 h 03.
      const mins = Math.max(0, Math.min(24 * 60 - PAS_MIN,
        Math.round(brut / PAS_MIN) * PAS_MIN));
      const jour = piste.dataset.piste;

      // ⚠ LA DURÉE EST REPORTÉE : on déplace un rendez-vous, on ne le
      // raccourcit pas. Sans fin connue, une heure — même défaut que le dessin.
      const d0 = new Date(ev.starts_at);
      const duree = ev.ends_at
        ? Math.max(PAS_MIN, Math.round((new Date(ev.ends_at) - d0) / 60000)) : 60;

      // Reposé exactement où il était : rien à écrire, et surtout aucun message
      // de report à envoyer au client pour un rendez-vous qui n'a pas bougé.
      const h = Math.floor(mins / 60);
      const mn = mins % 60;
      if (jour === ev.day && h * 60 + mn === d0.getHours() * 60 + d0.getMinutes()) return;

      // ⚠ `finApres` ATTEND L'HEURE EN CHAÎNE « HH:MM », PAS UN NOMBRE : avec
      // un nombre, `String(14).split(':')` rend `['14']`, les minutes valent
      // `undefined` et la fin part en `TNaN:NaN`. Google refuserait — mais le
      // défaut ne se voit ni à l'écran ni au contrôle de syntaxe, seulement en
      // lisant ce qui est réellement envoyé.
      toast('Déplacement…');
      const r = await modifierEvenement({
        evenement: ev.id,
        date_debut: `${jour}T${p2(h)}:${p2(mn)}:00`,
        date_fin: finApres(jour, `${p2(h)}:${p2(mn)}`, duree),
      });
      if (!r.ok) return toast(r.motif, 'err');
      toast(r.donnees.releve
        ? `Déplacé à ${p2(h)}:${p2(mn)}`
        : 'Déplacé dans Google — visible au prochain relevé');
      apres?.();
    });
  });
}

// ------------------------------------------------ le panneau d'un rendez-vous
// ⚠ IL REMPLACE LE LIEN VERS GOOGLE, il ne s'y ajoute pas : on venait ici pour
// savoir ce qu'il y a dans un rendez-vous, et il fallait ouvrir un autre outil.
//
// ⚠ AUCUN `confirm()` DE `ui.js` SUR CET ÉCRAN : il appelle `closeModal(true)`
// et REMPLACE la fenêtre courante — le panneau disparaîtrait avant la réponse,
// et la saisie d'horaire avec lui. Sixième occurrence du piège dans ce dépôt.
// La suppression tient donc en DEUX CLICS sur le même bouton, qui se désarme
// seul au bout de quatre secondes pour qu'un bouton rouge oublié ne piège pas
// le clic suivant.
// ⚠ EXPORTÉ POUR BTP EXPERTISE (15/12/2026) : le tableau de bord BTP ouvre le
// MÊME panneau sur ses rendez-vous, plutôt qu'une copie qui divergerait. Les
// fonctions serveur lisent la structure sur la ligne `agenda_events`. `agenda`
// remplace l'identifiant brut du calendrier par un nom lisible (« Expertise »).
export function panneauEvenement(ev, ecriture, apres, { agenda } = {}) {
  const finie = ev.ends_at ? new Date(ev.ends_at) : null;
  const debut = new Date(ev.starts_at);
  // La durée est reportée telle quelle quand on change l'heure de début : on
  // déplace un rendez-vous, on ne le raccourcit pas.
  const dureeMin = finie ? Math.max(15, Math.round((finie - debut) / 60000)) : 60;

  // ⚠ CE QUE LE CRM CROIT SAVOIR DES INVITÉS EST PARTIEL, et on ne modifie
  // JAMAIS sur cette base : `agenda_events.invites` ne porte que les externes,
  // et seulement pour les visites. La vraie liste arrive de `lire-evenement`,
  // après l'ouverture — d'où un état qui commence à « on ne sait pas encore »
  // et un bloc invités qui reste en lecture tant qu'elle n'est pas là.
  const etat = { invites: null, organisateurs: [], charge: false, touche: false };

  const lignesFixes = () => [
    ['Quand', ev.all_day
      ? `${jourLongAn(ev.day)} — journée entière`
      : `${jourLongAn(ev.day)} · ${hhmm(ev.starts_at)}${finie ? ` → ${hhmm(ev.ends_at)}` : ''}`],
    ['Agenda', agenda ?? ev.calendar_id ?? ''],
  ].filter(([, v]) => v);

  const blocInvites = () => {
    if (!etat.charge) {
      return `<p class="evd-attente">Lecture des invités dans Google…</p>`;
    }
    if (etat.invites === null) {
      return `<p class="evd-attente est-echec">Invités illisibles — ils ne sont pas modifiables ici.</p>`;
    }
    return `
      <div class="ev-puces" id="evd-invites"></div>
      ${ecriture ? `<input class="ev-nu" id="evd-invite" type="email"
          placeholder="Ajouter un invité (adresse email)" autocomplete="off">` : ''}
      ${etat.organisateurs.length ? `<p class="evd-attente">Organisateur : ${
        esc(etat.organisateurs.join(', '))} — il ne se retire pas d’ici.</p>` : ''}`;
  };

  const corpsHtml = () => `
    <div class="evd-corps">
      ${lignesFixes().map(([k, v]) => `<div class="evd-ligne"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}
      ${ev.link ? `<a class="evd-google" href="${esc(ev.link)}" target="_blank" rel="noopener">Ouvrir dans Google Agenda ↗</a>` : ''}

      <div class="evd-titre-bloc">Le rendez-vous</div>
      <label class="mail-champ plein"><span>Titre</span>
        <input id="evd-titre" value="${esc(ev.title || '')}" ${ecriture ? '' : 'readonly'}></label>
      <label class="mail-champ plein"><span>Lieu</span>
        <input id="evd-lieu" value="${esc(ev.location || '')}" placeholder="Adresse du chantier"
          ${ecriture ? '' : 'readonly'}></label>
      <label class="mail-champ plein"><span>Description</span>
        <textarea id="evd-description" rows="3" ${ecriture ? '' : 'readonly'}>${esc(ev.description || '')}</textarea></label>

      <div class="evd-titre-bloc">Invités</div>
      ${blocInvites()}

      ${ecriture && !ev.all_day ? `
        <div class="evd-titre-bloc">Quand</div>
        <div class="evd-deplacer">
          <label><span>Date</span><input type="date" id="ev-d-jour" value="${esc(ev.day)}"></label>
          <label><span>Début</span><input type="time" id="ev-d-heure" value="${esc(hhmm(ev.starts_at))}" step="300"></label>
          <label><span>Durée</span><input type="number" id="ev-d-duree" value="${dureeMin}" min="15" step="15"> min</label>
        </div>` : ''}
      ${ecriture ? '<p class="mf-aide">Les invités recevront un message de mise à jour.</p>' : ''}
    </div>
    <div class="form-actions">
      <button type="button" class="btn ghost" data-close>Fermer</button>
      ${ecriture ? '<button type="button" class="btn ghost evd-danger" id="ev-supprimer">Supprimer</button>' : ''}
      ${ecriture ? '<button type="button" class="btn" id="ev-deplacer">Enregistrer</button>' : ''}
    </div>`;

  const m = openModal(ev.title || '(sans titre)', corpsHtml(), { wide: false });
  const q = (sel) => m.querySelector(sel);

  // ⚠ ON NE REDESSINE QUE LE CORPS, JAMAIS LA MODALE : `openModal` reconstruit
  // la croix de fermeture avec le contenu, et un `innerHTML` sur la fenêtre
  // l'emporterait. Même précaution que sur la fiche partenaire.
  const redessine = () => {
    const saisie = {
      titre: q('#evd-titre')?.value, lieu: q('#evd-lieu')?.value,
      description: q('#evd-description')?.value,
      jour: q('#ev-d-jour')?.value, heure: q('#ev-d-heure')?.value, duree: q('#ev-d-duree')?.value,
    };
    m.querySelector('.modal-body').innerHTML = corpsHtml();
    // La saisie en cours vit dans le DOM : sans cette reprise, l'arrivée des
    // invités effacerait un lieu qu'on était en train de corriger.
    for (const [k, v] of Object.entries({ '#evd-titre': saisie.titre, '#evd-lieu': saisie.lieu,
      '#evd-description': saisie.description, '#ev-d-jour': saisie.jour,
      '#ev-d-heure': saisie.heure, '#ev-d-duree': saisie.duree })) {
      if (v !== undefined && q(k)) q(k).value = v;
    }
    lier();
  };

  const dessineInvites = () => {
    const zone = q('#evd-invites');
    if (!zone || !etat.invites) return;
    zone.innerHTML = etat.invites.length
      ? etat.invites.map((e, i) => `<span class="ev-puce">${esc(e)}${
        ecriture ? `<button type="button" data-oter="${i}" aria-label="Retirer">×</button>` : ''}</span>`).join('')
      : '<span class="evd-attente">Aucun invité.</span>';
    zone.querySelectorAll('[data-oter]').forEach(b => b.onclick = () => {
      etat.invites.splice(Number(b.dataset.oter), 1);
      etat.touche = true;
      dessineInvites();
    });
  };

  const ajouteInvite = () => {
    const i = q('#evd-invite');
    if (!i) return true;
    const v = i.value.trim().toLowerCase();
    if (!v) return true;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) { toast('Adresse invalide', 'warn'); return false; }
    if (etat.invites.includes(v)) { i.value = ''; return true; }
    if (etat.invites.length >= 20) { toast('Vingt invités au maximum', 'warn'); return false; }
    etat.invites.push(v); i.value = ''; etat.touche = true; dessineInvites();
    return true;
  };

  let arme = null;

  function lier() {
    dessineInvites();
    const champ = q('#evd-invite');
    if (champ) {
      champ.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); ajouteInvite(); }
      };
      // ⚠ On valide AUSSI à la sortie du champ : une adresse tapée puis laissée
      // là doit compter, sinon on croit avoir convié quelqu'un qui n'a rien reçu.
      champ.onblur = () => ajouteInvite();
    }

    q('#ev-deplacer')?.addEventListener('click', async () => {
      ajouteInvite();
      const b = q('#ev-deplacer');
      const champs = { evenement: ev.id };

      // ⚠ ON N'ENVOIE QUE CE QUI A CHANGÉ : un PATCH qui reposerait tout
      // écraserait ce que la fonction ne connaît pas, et ferait partir un message
      // de mise à jour pour un rendez-vous identique.
      const titre = q('#evd-titre').value.trim();
      const lieu = q('#evd-lieu').value;
      const desc = q('#evd-description').value;
      if (titre && titre !== (ev.title || '')) champs.titre = titre;
      if (lieu !== (ev.location || '')) champs.lieu = lieu;
      if (desc !== (ev.description || '')) champs.description = desc;
      if (etat.touche && etat.invites) champs.invites = [...etat.invites];

      if (!ev.all_day && q('#ev-d-jour')) {
        const jour = q('#ev-d-jour').value;
        const heure = q('#ev-d-heure').value;
        const duree = Number(q('#ev-d-duree').value) || 60;
        if (!jour || !heure) return toast('Date et heure sont nécessaires', 'warn');
        const [h, mn] = heure.split(':').map(Number);
        const bouge = jour !== ev.day
          || h * 60 + mn !== debut.getHours() * 60 + debut.getMinutes()
          || duree !== dureeMin;
        if (bouge) {
          champs.date_debut = `${jour}T${p2(h)}:${p2(mn)}:00`;
          champs.date_fin = finApres(jour, `${p2(h)}:${p2(mn)}`, duree);
        }
      }

      if (Object.keys(champs).length === 1) return toast('Rien n’a changé');

      b.disabled = true; b.textContent = 'Enregistrement…';
      const r = await modifierEvenement(champs);
      if (!r.ok) { b.disabled = false; b.textContent = 'Enregistrer'; return toast(r.motif, 'err'); }
      // ⚠ `releve: false` N'EST PAS UN ÉCHEC : le changement est chez Google, le
      // relevé suivant le rapportera. Le dire comme une erreur ferait
      // recommencer, donc prévenir le client deux fois.
      toast(r.donnees.releve ? 'Rendez-vous enregistré'
        : 'Enregistré dans Google — visible au prochain relevé');
      closeModal(true);
      apres?.();
    });

    q('#ev-supprimer')?.addEventListener('click', async () => {
      const b = q('#ev-supprimer');
      if (!arme) {
        arme = setTimeout(() => { arme = null; b.classList.remove('est-arme'); b.textContent = 'Supprimer'; }, 4000);
        b.classList.add('est-arme');
        b.textContent = (etat.invites?.length ?? ev.attendees)
          ? 'Confirmer — les invités seront prévenus' : 'Confirmer la suppression';
        return;
      }
      clearTimeout(arme); arme = null;
      b.disabled = true; b.textContent = 'Suppression…';
      const r = await supprimerEvenement({ evenement: ev.id });
      if (!r.ok) { b.disabled = false; b.textContent = 'Supprimer'; return toast(r.motif, 'err'); }
      toast(r.donnees.deja_parti ? 'Rendez-vous déjà supprimé dans Google' : 'Rendez-vous supprimé');
      closeModal(true);
      apres?.();
    });
  }

  lier();

  // La vraie liste, demandée à Google après l'ouverture : le panneau s'affiche
  // tout de suite, les invités arrivent ensuite.
  lireEvenement({ evenement: ev.id }).then(r => {
    if (!m.isConnected) return;   // panneau fermé entre-temps
    etat.charge = true;
    if (r.ok) {
      etat.invites = r.donnees.invites || [];
      etat.organisateurs = r.donnees.organisateurs || [];
    }
    redessine();
  });

  return m;
}

// Le jour visé par l'adresse : `#/rgd/agenda?jour=2026-10-06`.
//
// ⚠ C'EST LA FICHE CLIENT QUI S'EN SERT (25/09/2026, demandé par Mickael :
// « je voudrais plutôt voir le rendez-vous dans l'agenda du tableau de bord »).
// Le bloc des rendez-vous y ouvrait Google Agenda, c'est-à-dire un autre outil
// dans un autre onglet, pour une information que le CRM affiche déjà.
//
// ⚠ LE ROUTEUR RETIRE DÉJÀ LA CHAÎNE DE REQUÊTE du nom de page (`route()` dans
// `app.js`), donc l'écran la relit lui-même — même mécanique que
// `rgd-clients.js` et `rgd-formations.js`.
//
// ⚠ UNE DATE HORS FENÊTRE EST IGNORÉE plutôt que suivie : les flèches se
// grisent aux bornes, s'y poser d'emblée donnerait un écran vide dont on ne
// pourrait pas sortir vers l'avant. Une date illisible l'est aussi.
function jourDemande() {
  const brut = (location.hash.split('?')[1] || '');
  const vise = new URLSearchParams(brut).get('jour') || '';
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(vise)) return isoDay();
  const min = decale(isoDay(), -FENETRE.passe);
  const max = decale(isoDay(), FENETRE.avenir);
  return (vise >= min && vise <= max) ? vise : isoDay();
}

/**
 * L'écran Agenda d'une structure. `espace` porte ce qui change d'une structure
 * à l'autre : la clé d'activité, l'habillage, le contrôle d'accès, l'adresse.
 */
export const pageAgenda = (espace) => ({
  title: () => espace.titre,
  render(root) {
    const { cle: KEY, cadre, guard } = espace;
    // La palette de la structure, ou celle par défaut.
    const PALETTE = espace.teintes || TEINTES;
    if (guard(root)) return {};
    const coquille = poserEspace(root);
    // Le jour courant n'est PAS retenu d'une visite à l'autre : on ouvre un
    // agenda pour savoir où on en est, pas pour retrouver la semaine qu'on
    // regardait la dernière fois. (L'échelle ne se retient plus non plus —
    // il n'y en a qu'une.)
    // ⚠ LE MINI-CALENDRIER SUIT LE JOUR VISÉ, pas le mois courant : arriver
    // depuis une fiche sur la semaine du 5 octobre avec un mini-calendrier
    // resté en septembre fait chercher à deux endroits où l'on est.
    const jourOuvert = jourDemande();
    const state = {
      jour: jourOuvert,
      mois: jourOuvert.slice(0, 7),
      ecriture: scope.canRgd,
      // ⚠ AU REPOS AU DÉPART, et pas « en cours ». Mis à « en-cours » ici,
      // le mot restait affiché pour toujours en mode démo, où `rafraichir`
      // renonce avant de l'éteindre.
      releve: 'repos',
      motif: '',
      // L'agenda regardé par la direction (28/10/2026) : '' = tous ensemble,
      // `commun`, ou un profil. Retenu d'une visite à l'autre.
      agendaVu: (() => { try { return localStorage.getItem('crm_rgd_agenda_vu') || ''; } catch { return ''; } })(),
    };
    // ⚠ LE DROIT D'ÉCRIRE EST `scope.canRgd`, PLUS LE JETON DE L'APPLICATION
    // RGD (25/09/2026) : la fonction serveur revérifie `has_activity('rgd')`
    // auprès de la base, dont `scope.canRgd` est le miroir. Il est connu tout
    // de suite, d'où la disparition du redessin en différé.

    // ⚠ NE RIEN TENTER APRÈS LA FERMETURE DE L'ÉCRAN. Les deux rechargements
    // arrivent plusieurs secondes après ; sans ce drapeau ils redessineraient
    // dans un `root` que l'application a déjà remplacé.
    let vivant = true;

    // ⚠ UNE SEMAINE DÉJÀ RELEVÉE NE SE RELÈVE PAS DEUX FOIS DE SUITE. Sans ce
    // registre, faire l'aller-retour ‹ › entre deux semaines rappelait Google
    // à chaque clic — sept requêtes par pression sur une flèche. On garde donc
    // l'heure du dernier relevé de chaque lundi ; « ↻ Actualiser » passe
    // outre, c'est à ça qu'il sert.
    const releveLe = new Map();
    const FRAIS = 60000;

    const rafraichir = async ({ force = false } = {}) => {
      // Le mode démo n'a ni Edge Function ni Google : la fonction n'existe pas
      // et l'appel lèverait. On garde l'écran lisible sans elle.
      if (db.demo) return;
      const lundi = lundiDe(state.jour);
      if (!force && Date.now() - (releveLe.get(lundi) || 0) < FRAIS) return;
      releveLe.set(lundi, Date.now());
      state.releve = 'en-cours'; peindreEtat();
      try {
        // ⚠ LA SEMAINE AFFICHÉE, PAS LA JOURNÉE EN COURS. C'était
        // `declencher_releve_agenda({ large: false })`, qui ne relève
        // qu'aujourd'hui : naviguer d'une semaine à l'autre ne montrait que ce
        // que le passage de 8 h avait attrapé, et rien au-delà de trente jours.
        await db.rpc('declencher_releve_agenda_fenetre',
          { du: lundi, au: decale(lundi, 6) });
        for (const attente of [2500, 4000]) {
          await new Promise(r => setTimeout(r, attente));
          if (!vivant) return;
          // `refresh` ne prévient que si les lignes ont VRAIMENT changé : un
          // relevé qui ne trouve rien de neuf ne fait pas sauter l'écran.
          if (await db.recharger('agenda_events')) break;
        }
        if (!vivant) return;
        state.releve = 'fait'; draw();
      } catch (e) {
        if (!vivant) return;
        // Un relevé qui échoue n'efface rien : l'écran garde le reflet
        // précédent et le dit, plutôt que de faire croire à un agenda vide.
        // Un relevé raté ne doit pas être considéré comme fait : on retire
        // la semaine du registre pour que le prochain passage la retente.
        releveLe.delete(lundi);
        state.releve = 'echec'; state.motif = String(e.message || e).slice(0, 80);
        peindreEtat();
      }
    };

    // Repeindre le seul mot qui change, sans refaire l'écran : un `draw()`
    // complet à chaque étape ferait clignoter la grille pour rien.
    const peindreEtat = () => {
      const el = root.querySelector('#ag-etat');
      if (el) el.outerHTML = etatHtml();
    };
    const etatHtml = () => {
      const t = state.releve === 'en-cours' ? 'Mise à jour depuis Google…'
        : state.releve === 'echec' ? `Google injoignable — ${state.motif || ''}`
        : '';
      return `<span class="small muted" id="ag-etat"${
        state.releve === 'echec' ? ' style="color:var(--red)"' : ''}>${esc(t)}</span>`;
    };

    // ⚠ SANS AGENDA À SOI, L'ÉCRAN NE MONTRE RIEN — et surtout pas celui de la
    // structure. Demandé par Élodie le 06/10/2026 après un essai sur le compte
    // d'un chargé d'affaires. Il ne s'agit pas d'une protection : la policy
    // rend bien toutes les lignes à qui porte l'activité. Il s'agit de ne pas
    // présenter comme « son » agenda celui de quelqu'un d'autre.
    //
    // ⚠ ET ON DIT POURQUOI, AVEC LE BOUTON SOUS LA MAIN : un écran vide sans
    // explication se lit comme une panne, et la panne se signale à la
    // direction au lieu de se résoudre d'un clic.
    const sansAgenda = () => `
      <section class="card">
        <div class="card-head"><h2>Votre agenda</h2></div>
        <p>Vous n’avez pas encore d’agenda RGD Renova. Tant qu’il n’existe pas, cet écran reste vide :
          ce qui s’affiche ici, ce sont <b>vos</b> rendez-vous, pas ceux de l’équipe.</p>
        <p class="muted small">Rien à connecter, aucun mot de passe à donner : le cabinet crée le
          calendrier et vous le partage. Vous recevrez une invitation Google à accepter, et il
          apparaîtra dans votre Google Agenda à côté des autres.</p>
        <div class="form-actions"><button class="btn" id="ag-creer">Créer mon agenda RGD Renova</button></div>
        <div id="ag-creer-retour"></div>
      </section>`;

    const draw = () => {
      // ⚠ `aUnAgendaAVoir` ET NON `mesAgendas` : la direction n'a pas d'agenda
      // à elle et regarde celui d'entrée — lui proposer d'en créer un cacherait
      // l'agenda où arrivent les leads derrière un bouton.
      if (!db.demo && !scope.aUnAgendaAVoir(KEY)) {
        root.innerHTML = cadre(espace.hash, 'Agenda', sansAgenda());
        const b = root.querySelector('#ag-creer');
        if (b) b.onclick = async () => {
          const zone = root.querySelector('#ag-creer-retour');
          b.disabled = true; b.textContent = 'Création…';
          try {
            const r = await creerAgendaPersonnel(scope.user.id, KEY);
            // ⚠ LE MESSAGE PASSE PAR UN `toast`, PAS PAR LE BLOC : on redessine
            // juste après, et le bloc disparaîtrait avec l'écran qu'il explique.
            toast(r.deja ? 'Vous aviez déjà un agenda'
              : r.partage ? 'Agenda créé — acceptez l’invitation Google pour le voir'
                          : 'Agenda créé, mais le partage a échoué', r.partage === false ? 'warn' : undefined);
            await db.recharger('agendas_personnels').catch(() => {});
            draw(); rafraichir();
          } catch (e) {
            zone.innerHTML = `<p class="muted small" style="color:var(--red)">${esc(e.message)}</p>`;
            b.disabled = false; b.textContent = 'Créer mon agenda RGD Renova';
          }
        };
        return;
      }
      const aujourdhui = isoDay();
      // ⚠ `voitAgenda` EN PLUS DU FILTRE D'ACTIVITÉ : `scope.rgd` ne cloisonne
      // pas cette table (elle n'a pas de propriétaire à lire, seulement un
      // calendrier), et la direction y échappe de toute façon. Voir
      // `scope.voitAgenda` : chacun ne voit que ses calendriers dès qu'il en a
      // un, et rien ne change tant qu'il n'en a pas.
      const visibles = db.t('agenda_events')
        .filter(e => e.activity === KEY && scope.voitAgenda(e));

      // ⚠ LA DIRECTION VOIT TOUS LES AGENDAS, ET CHOISIT LEQUEL REGARDER
      // (28/10/2026). Les couleurs sont tirées de la liste ENTIÈRE et non de ce
      // qui est affiché : un agenda garde sa teinte quand on en isole un autre,
      // sinon le bleu de Franck deviendrait le vert de quelqu'un d'autre.
      //
      // ⚠ UNE COULEUR PAR PERSONNE, PAS PAR CALENDRIER (28/10/2026, Élodie :
      // « une couleur différente par utilisateur pour qu'on puisse voir les rdv
      // de tout le monde dans le même agenda »). L'agenda commun en a une seule,
      // même s'il réunit plusieurs calendriers ; chaque personne la sienne,
      // dans l'ordre de la liste — donc la même d'un jour à l'autre. Les
      // boutons au-dessus de la grille servent de légende.
      const agendas = scope.agendasAViser(KEY);
      const palette = new Map();
      agendas.forEach((a, i) => a.calendriers.forEach(c => palette.set(c, PALETTE[i % PALETTE.length])));
      if (state.agendaVu && !agendas.some(a => a.valeur === state.agendaVu)) state.agendaVu = '';
      const calendriersTous = [...new Set(visibles.map(e => e.calendar_id).filter(Boolean))].sort();
      const vise = state.agendaVu ? agendas.find(a => a.valeur === state.agendaVu).calendriers : null;
      const tous = vise ? visibles.filter(e => vise.includes(e.calendar_id)) : visibles;
      const choixAgendas = agendas.length > 1 ? `<div class="ag-qui" role="group" aria-label="Agenda affiché">
        <button type="button" class="ag-qui-b${state.agendaVu ? '' : ' on'}" data-agenda-vu="">Tout le monde</button>
        ${agendas.map(a => `<button type="button" class="ag-qui-b${state.agendaVu === a.valeur ? ' on' : ''}"
          data-agenda-vu="${esc(a.valeur)}" style="--ag-teinte:${teinteDe(palette, a.calendriers[0], PALETTE)}">
          <i></i>${esc(a.libelle)}</button>`).join('')}
      </div>` : '';

      // La fenêtre relevée, CALCULÉE et non déduite des lignes reçues : un jour
      // sans rendez-vous est un jour libre, pas un jour inconnu, et il doit
      // rester consultable. Voir l'encadré en tête de fichier.
      const min = decale(aujourdhui, -FENETRE.passe);
      const max = decale(aujourdhui, FENETRE.avenir);
      if (state.jour < min) state.jour = min;
      if (state.jour > max) state.jour = max;

      const parJour = new Map();
      for (const e of tous) {
        if (!parJour.has(e.day)) parJour.set(e.day, []);
        parJour.get(e.day).push(e);
      }
      const calendriers = calendriersTous;
      // Pour qui n'est pas de la direction, rien ne change : une teinte par
      // calendrier, comme avant.
      const teintes = palette.size ? palette : calendriers;
      const vu = tous.map(e => e.synced_at).filter(Boolean)
        .reduce((m, s) => Math.max(m, new Date(s).getTime()), 0);

      // ⚠ SUR TÉLÉPHONE, UN JOUR À LA FOIS (27/10/2026, Élodie : l'agenda
      // « pas du tout ergonomique » sur téléphone). Sept colonnes dans 390 px
      // en font 50 chacune : un rendez-vous n'y montrait que trois lettres. On
      // garde la semaine sous forme de bande de sept jours à toucher, et la
      // grille ne montre que le jour choisi, sur toute la largeur. Les flèches
      // avancent alors d'un jour. Même seuil que la barre du bas (820 px).
      const telephone = matchMedia('(max-width: 820px)').matches;
      const semaine = Array.from({ length: 7 }, (_, i) => decale(lundiDe(state.jour), i));
      const affiches = telephone ? [state.jour] : semaine;
      const pas = telephone ? 1 : 7;
      const precedent = decale(state.jour, -pas);
      const suivant = decale(state.jour, pas);
      const vide = !affiches.some(j => (parJour.get(j) || []).length);
      const bandeJours = telephone ? `<div class="ag-bande" role="tablist" aria-label="Jours de la semaine">${semaine.map(j => {
        const n = (parJour.get(j) || []).length;
        return `<button type="button" role="tab" class="ag-bande-j${j === state.jour ? ' on' : ''}${j === aujourdhui ? ' auj' : ''}"
          data-jour="${j}" aria-selected="${j === state.jour}">
          <span>${esc(JOURS[(new Date(j + 'T12:00:00').getDay() + 6) % 7].slice(0, 3))}</span>
          <b>${Number(j.slice(8))}</b>${n ? '<i></i>' : ''}</button>`;
      }).join('')}</div>` : '';

      // Les prochains rendez-vous, toutes dates confondues : c'est ce qu'on
      // vient chercher quand on ouvre un agenda sans savoir quel jour regarder.
      //
      // ⚠ TROIS SUR TÉLÉPHONE, SIX SUR ORDINATEUR (28/10/2026). Sur ordinateur
      // la liste vit dans une colonne de côté, où elle ne coûte rien ; sur
      // téléphone elle passe EN TÊTE, demandé par Élodie, et six lignes y
      // faisaient 475 px — l'agenda du jour était repoussé hors de l'écran, ce
      // qui remplaçait un défaut par un autre.
      const maintenant = Date.now();
      const prochains = tous
        .filter(e => e.all_day ? e.day >= aujourdhui : new Date(e.starts_at).getTime() >= maintenant)
        .sort((a, b) => String(a.day).localeCompare(String(b.day))
          || (a.all_day === b.all_day ? new Date(a.starts_at) - new Date(b.starts_at) : a.all_day ? -1 : 1))
        .slice(0, telephone ? 3 : 6);

      // ⚠ L'ÉCHELLE DE LA GRILLE SE CALCULE SUR LA PLACE QUI RESTE, et non sur
      // une valeur choisie une fois pour toutes : une journée de 8 h à 19 h
      // tient en onze heures, une journée qui déborde en compte quinze, et la
      // même échelle donnerait un écran plein dans un cas et un débordement
      // dans l'autre.
      //
      // ⚠ LE PLANCHER DE 30 px EST UNE LIMITE DE LISIBILITÉ, PAS UN DÉTAIL :
      // en dessous, un rendez-vous d'une heure n'a plus la hauteur d'une ligne
      // de texte et son titre devient illisible. Une journée très étalée
      // débordera donc un peu plutôt que de devenir impossible à lire — et
      // c'est le bon compromis, parce qu'une grille illisible ne se répare pas
      // en déroulant.
      const pxParHeure = telephone
        ? Math.max(30, Math.min(52, Math.floor(430 / Math.max(1, plageHoraire(affiches, parJour).heures))))
        : 52;

      const titre = telephone ? majuscule(jourLongAn(state.jour)) : majuscule(`semaine du ${jourLongAn(lundiDe(state.jour))}`);

      const corps = `
        <div class="ag-hub">
          <aside class="ag-cote">
            ${miniCalendrier(state.mois, state.jour, parJour, min, max)}

            <section class="card ag-prochains">
              <div class="card-head"><h2>Prochains rendez-vous</h2></div>
              ${prochains.length ? prochains.map(e => `
                <a class="ag-prochain" ${e.link ? `href="${esc(e.link)}" target="_blank" rel="noopener"` : ''}
                   style="--ag-teinte:${teinteDe(teintes, e.calendar_id, PALETTE)}">
                  <span class="ag-prochain-q">${esc(relDay(e.day))}</span>
                  <b>${esc(e.title || '(sans titre)')}</b>
                  <span class="muted s">${e.all_day ? 'journée entière' : esc(hhmm(e.starts_at))}${
                    e.location ? ' · ' + esc(e.location) : ''}</span>
                </a>`).join('') : '<div class="empty">Aucun rendez-vous à venir dans la fenêtre relevée.</div>'}
            </section>

            <p class="small muted ag-fenetre">
              Relevé du <b>${esc(jourLongAn(min))}</b> au <b>${esc(jourLongAn(max))}</b>${
                vu ? `, ${esc(depuis(new Date(vu)))}` : ''}.
              <b>Google est relu pour chaque semaine que vous ouvrez</b> — ces bornes ne
              limitent que la navigation, pas ce qu’on sait. « ↻ Actualiser » relit la
              semaine affichée sur-le-champ.
              ${calendriers.length ? `<br>Agendas lus : ${esc(calendriers.join(' · '))}.` : ''}
            </p>
          </aside>

          <section class="ag-principal">
            <div class="ag-barre">
              <button type="button" class="icon-btn" data-aller="${precedent}"
                ${precedent >= min ? '' : 'disabled'} title="Précédent">‹</button>
              <b class="ag-titre">${esc(titre)}</b>
              <button type="button" class="icon-btn" data-aller="${suivant}"
                ${suivant <= max ? '' : 'disabled'} title="Suivant">›</button>
              <!-- ⚠ LE BOUTON SE COMPARE A LA SEMAINE, PAS AU JOUR. En se
                   comparant au jour il restait affiche des qu'on cliquait une
                   case du mini-calendrier dans la semaine en cours, et
                   proposait de revenir la ou on etait deja. (Aucun accent
                   grave ici : il refermerait le gabarit.) -->
              ${telephone
                ? (state.jour !== aujourdhui ? `<button type="button" class="btn ghost sm" data-aller="${aujourdhui}">Aujourd’hui</button>` : '')
                : lundiDe(state.jour) !== lundiDe(aujourdhui)
                ? `<button type="button" class="btn ghost sm" data-aller="${aujourdhui}">Cette semaine</button>` : ''}
              <span class="grow"></span>
              ${etatHtml()}
              <button type="button" class="btn ghost sm" id="ag-relever"
                title="Relire Google maintenant">↻ Actualiser</button>
              ${state.ecriture ? '<button type="button" class="btn primary" id="ag-nouveau">+ Événement</button>' : ''}
            </div>

            ${choixAgendas}
            ${bandeJours}
            <section class="card ag-cadre">
              ${vide ? `<p class="ag-libre">Aucun rendez-vous ${telephone ? 'ce jour-là' : 'cette semaine'}.</p>` : ''}
              ${grille(affiches, parJour, teintes, state.ecriture, pxParHeure, PALETTE)}
            </section>
          </section>
        </div>`;

      root.innerHTML = cadre(espace.hash, 'Agenda', corps);

      // ⚠ CHANGER DE SEMAINE, C'EST ALLER LA CHERCHER. Dessiner d'abord —
      // l'écran répond tout de suite, avec ce qu'on a — puis relever : la
      // grille se complète une seconde plus tard si Google en sait plus.
      root.querySelectorAll('[data-aller]').forEach(b => b.onclick = () => {
        state.jour = b.dataset.aller;
        state.mois = state.jour.slice(0, 7);
        draw(); rafraichir();
      });
      root.querySelectorAll('[data-jour]').forEach(b => b.onclick = () => {
        state.jour = b.dataset.jour;
        draw(); rafraichir();
      });
      root.querySelectorAll('[data-mois]').forEach(b => b.onclick = () => {
        state.mois = b.dataset.mois;
        draw();
      });
      lierGrille(root, state.ecriture, () => rafraichir({ force: true }));
      const nouveau = root.querySelector('#ag-nouveau');
      // ⚠ APRÈS UNE CRÉATION, ON RELÈVE — on ne redessine pas. Le rendez-vous
      // vient de partir dans Google par le tableau de bord ; c'est de Google
      // qu'il doit revenir, sinon l'écran ne le montrerait qu'au cron suivant.
      // La direction choisit l'agenda ; l'agenda regardé est proposé d'office.
      if (nouveau) nouveau.onclick = () => formulaireEvenement({
        jour: state.jour, activite: 'rgd', structure: 'RGD Renova',
        agendas: agendas.map(a => [a.valeur, a.libelle]),
        agenda: agendas.some(a => a.valeur === state.agendaVu) ? state.agendaVu : scope.agendaParDefaut(KEY),
        apres: () => rafraichir({ force: true }),
      });
      root.querySelectorAll('[data-agenda-vu]').forEach(b => b.onclick = () => {
        state.agendaVu = b.dataset.agendaVu;
        try { localStorage.setItem('crm_rgd_agenda_vu', state.agendaVu); } catch { /* navigation privée */ }
        draw();
      });
      root.querySelector('#ag-relever').onclick = () => rafraichir({ force: true });
    };

    draw();
    rafraichir();
    return {
      refresh: draw,
      destroy() { vivant = false; coquille.retirer(); },
    };
  },
});

// La page de RGD, inchangée pour qui l'importe.
export const rgdAgendaPage = pageAgenda(ESPACE_RGD);
