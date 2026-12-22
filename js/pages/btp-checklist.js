// La check-list visuelle de visite — BTP Expertise.
//
// À quoi sert cet écran : on est devant le bâtiment, souvent une tablette à
// la main, et il faut passer 54 points sans en oublier un. Ce n'est pas un
// formulaire qu'on remplit au bureau après coup : c'est l'outil DE la visite,
// et tout y est pensé pour être tapé debout, au froid, avec des gants.
//
// ⚠ DEUX CHOSES QUI NE SE MÉLANGENT PAS. Le RÉFÉRENTIEL dit ce qu'on va
// regarder, il est le même pour tous. Le RELEVÉ dit ce qu'on a constaté chez
// CE client, ce jour-là. C'est le modèle des tables, et l'écran le respecte :
// il ne propose jamais de corriger un libellé de point depuis une visite.
//
// ⚠ LE CONTENU DU RÉFÉRENTIEL NE VIT PAS DANS CE DÉPÔT (produit tiers, dépôt
// public) : les 8 zones et les 54 points sont en base, importés à la main.
// L'écran sait le dire quand ils manquent plutôt que de s'afficher vide.
//
// ⚠ UN RELEVÉ SE RATTACHE À UNE AFFAIRE, et c'est de l'affaire qu'il tient
// son droit : un chargé d'affaires ne voit que les visites de ses dossiers.
// Imposé par la base (policies via `can_see_deal`, éprouvé en recette en
// lecture ET en écriture) ; l'écran n'en est que le miroir.
import { db } from '../data/db.js';
import { scope } from '../data/scope.js';
import { esc, toast, confirm as confirmer, openModal, closeModal } from '../ui.js';
import { poserEspace } from './espace.js';
import { cadreDocBtp as cadre, HASH_MISSIONS as HASH_MISSIONS_BTP, garderRetour } from './btp.js';
// ⚠ EMPRUNTÉS À L'ATLAS, PAS RECOPIÉS : la teinte d'un niveau d'alerte et la
// façon de demander une image signée n'ont pas à exister en deux exemplaires
// — deux copies finissent par ne plus dire la même chose, et l'écart ne se
// verrait que sur une fiche. Aucun cycle : `btp-atlas.js` ne connaît pas ce
// fichier.
import { ALERTE, ouvrirImage } from './btp-atlas.js';
// ⚠ EMPRUNTEE AU RAPPORT, PAS RECOPIEE : `informations()` sait deduire de la
// fiche projet l'adresse du bien et l'intervenant. Les rededuire ici aurait
// donne deux en-tetes - celui du releve et celui du document - qui finissent
// par ne plus dire la meme chose. Aucun cycle : `data/btp-rapport.js` ne
// connait que `db`, `scope` et `btp-releve.js`.
import { informations } from '../data/btp-rapport.js';
import {
  ETATS, SEAU_RELEVES, zones, pointsDe, tousLesPoints,
  releves, releveDeLAffaire, reponsesDe, bilan, creerReleve, majReleve, repondre, deposerPhoto,
  libresDe, ajouterDesordreLibre, majReponse,
} from '../data/btp-releve.js';

const KEY = 'btp';

const guard = (root) => {
  if (scope.activityKeys.includes(KEY)) return false;
  root.innerHTML = '<div class="card"><div class="empty">Vous n&rsquo;avez pas accès à l&rsquo;activité BTP Expertise.</div></div>';
  return true;
};

const num = (n) => String(n).padStart(2, '0');

// ⚠ L'ÉTAT DE L'ÉCRAN VIT DANS L'ADRESSE, PAS DANS UNE VARIABLE (30/09/2026,
// demandé par Mickael : « je voudrais un bouton retour à la check-list, pour ne
// pas perdre ce que j'étais en train de faire »). Aller lire une fiche de
// l'atlas est un CHANGEMENT D'ÉCRAN : une variable locale serait perdue, et
// l'on reviendrait sur la liste des visites au lieu du point qu'on renseignait.
//
// Trois effets, tous voulus : le retour ramène à la bonne zone ET au bon
// point, le bouton « précédent » du navigateur marche, et une visite en cours
// s'envoie par lien. Même mécanique que les fiches de poste RGD.
const lireAdresse = () => {
  const p = new URLSearchParams(location.hash.split('?')[1] || '');
  const n = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : null; };
  // ⚠ `affaire` EST UN POINT D'ENTREE, PAS UN ETAT (08/12/2026) : il arrive
  // de l'en-tete de la fiche projet, qui sait de quel dossier elle parle mais
  // pas s'il a deja une visite. L'ecran le resout une fois - visite existante,
  // ou creation avec l'affaire deja remplie - puis l'adresse reprend sa forme
  // normale (`?visite=`). `ecrireAdresse` ne le recopie donc pas : un
  // rechargement doit retomber sur la visite, pas redemander laquelle creer.
  // ⚠ `fermes` ET `visee` NE SONT PAS DANS L'ADRESSE, et c'est voulu. Le
  // tiroir d'une anomalie s'ouvre tout seul : un pli fait a la main est une
  // preference de l'instant, pas un etat a partager par lien. Et `visee` ne
  // dure qu'une seconde - le temps que le point suivant s'allume.
  return { ouvert: p.get('visite') || null, affaire: p.get('affaire') || null,
    zone: n(p.get('zone')) ?? 1, point: n(p.get('point')),
    fermes: new Set(), visee: null, partVue: 0, somOuvert: false };
};

// ⚠ `replaceState`, PAS `pushState` : cocher quinze points empilerait quinze
// entrées d'historique, et « précédent » remonterait les clics un par un au
// lieu de ramener à l'écran d'avant.
function ecrireAdresse(etat) {
  const p = new URLSearchParams();
  if (etat.ouvert) p.set('visite', etat.ouvert);
  if (etat.ouvert && etat.zone) p.set('zone', String(etat.zone));
  if (etat.ouvert && etat.point) p.set('point', String(etat.point));
  // Le retour vers la fiche projet survit au redessin (voir `btp.js`).
  garderRetour(p);
  const q = p.toString();
  const neuve = '#/btp/expertise-checklist' + (q ? '?' + q : '');
  if (location.hash !== neuve) history.replaceState(null, '', neuve);
}

// ⚠ UN VRAI LIEN, PAS UN BOUTON QUI AFFICHE UN MESSAGE. Il menait à l'écran
// Formation en disant « ouvrez la fiche 14 » : on arrivait sur le sommaire avec
// un numéro à chercher à la main, c'est-à-dire le travail qu'un renvoi doit
// précisément éviter. L'adresse porte désormais la fiche (`?fiche=14`), donc la
// planche s'ouvre — et le lien se partage.
//
// ⚠ UNE FICHE NON IMPORTÉE N'EST PAS UN LIEN MORT : son numéro s'affiche en
// clair, et on voit qu'il manque quelque chose au lieu de cliquer dans le vide.
// ⚠ LA PLANCHE S'OUVRE PAR-DESSUS LA CHECK-LIST, ON NE CHANGE PLUS D'ÉCRAN
// (30/09/2026, demandé par Mickael : « je n'aime pas le bouton retour, je ne
// trouve pas ça intuitif »). La version d'avant envoyait sur l'écran
// Formation avec un chemin de retour : ça marchait, mais on QUITTAIT son
// relevé pour regarder une image trente secondes, et il fallait apprendre un
// bouton pour en revenir.
//
// Ici on ne quitte rien : la fiche se pose devant, on la ferme, le relevé est
// toujours là — avec la note qu'on était en train d'écrire, puisque rien n'a
// été redessiné.
// ⚠ CES DEUX-CI SONT PARTAGÉES AVEC L'ÉCRAN RAPPORT (30/09/2026), qui tire ses
// désordres de cette check-list et doit donc ouvrir les mêmes planches de la
// même façon. Elles restent ici plutôt que de migrer vers `btp-atlas.js` : leur
// mise en forme est celle de la check-list (classes `.cl-planche*`), et la
// déplacer aurait voulu dire renommer du CSS que Mickael vient de valider.
// Aucun cycle : le rapport descend de la check-list, jamais l'inverse.
export const boutonFiche = (n) => {
  const f = db.t('btp_atlas_fiches').find(x => x.numero === n);
  if (!f) return `<span class="cl-fiche est-absente" title="Fiche non import\u00e9e">${num(n)}</span>`;
  return `<button type="button" class="cl-fiche" data-planche="${n}"
    title="${esc(f.titre)}">${num(n)}</button>`;
};

// ⚠ L'IMAGE SE DEMANDE APRÈS L'OUVERTURE, jamais avant : son adresse est
// signée et se demande au serveur, alors que le rendu de la fenêtre est
// synchrone. On ouvre donc sur le titre et le niveau — ce qui permet déjà de
// décider — et la planche arrive dedans.
export function ouvrirPlanche(n) {
  const f = db.t('btp_atlas_fiches').find(x => x.numero === n);
  if (!f) return toast(`La fiche ${num(n)} n'est pas encore import\u00e9e`, 'warn');
  const a = ALERTE[f.code_couleur];
  openModal(`Fiche ${num(f.numero)}`, `
    <div class="cl-planche">
      <div class="cl-planche-tete">
        <div>
          <b>${esc(f.titre)}</b>
          <span>${esc(f.famille || '')}</span>
        </div>
        ${a ? `<span class="at-niveau at-niveau-${f.code_couleur}">${esc(a.mot)} \u00b7 ${esc(a.phrase)}</span>` : ''}
      </div>
      <div class="cl-planche-img" id="cl-planche"></div>
      <div class="form-actions">
        <a class="btn ghost" href="#/btp/atlas?fiche=${f.numero}">Ouvrir dans la Formation</a>
        <button type="button" class="btn primary" data-close>Fermer</button>
      </div>
    </div>`, { wide: true, onOpen: (m) => ouvrirImage(m, '#cl-planche', f.image,
      `Fiche ${num(f.numero)} \u2014 ${f.titre}`) });
}
const jour = (d) => d ? new Date(d + 'T12:00:00').toLocaleDateString('fr-FR',
  { day: '2-digit', month: 'long', year: 'numeric' }) : '';

// Les affaires BTP où poser une visite. ⚠ `scope.deals()` filtre déjà ce que
// la personne a le droit de voir : on ne propose pas un dossier sur lequel
// l'écriture serait refusée par la base.
const affairesBtp = () => scope.deals()
  .filter(d => d.activity === 'btp')
  .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

// Le nom qui s'affiche pour une affaire : celui du client d'abord, le titre
// de l'affaire ensuite. On cherche « la visite de Mme Herlin », pas
// « l'affaire #4 ».
function nomAffaire(dealId) {
  const d = db.t('deals').find(x => x.id === dealId);
  if (!d) return 'Affaire introuvable';
  const c = d.contact_id && db.t('contacts').find(x => x.id === d.contact_id);
  const qui = c ? [c.first_name, c.last_name].filter(Boolean).join(' ').trim() : '';
  return qui || d.title || 'Sans nom';
}

const adresseAffaire = (dealId) => {
  const d = db.t('deals').find(x => x.id === dealId);
  const f = d?.fields || {};
  return [f.adresse, f.code_postal, f.ville].filter(Boolean).join(' ');
};

// ---------------------------------------------------------------- L'écran
export const btpChecklistPage = {
  title: () => 'BTP Expertise — Check-list expertise',
  render(root) {
    if (guard(root)) return {};
    const coquille = poserEspace(root);
    // `ouvert` : l'identifiant du relevé affiché, ou null pour la liste.
    // `zone` : la zone dépliée, une seule à la fois — voir plus bas.
    // Il est LU DANS L'ADRESSE : on revient ici depuis une fiche de l'atlas.
    const etat = lireAdresse();

    const dessine = () => {
      const r = etat.ouvert ? releves().find(x => x.id === etat.ouvert) : null;
      // ⚠ UN RELEVÉ QUI N'EXISTE PAS RAMÈNE À LA LISTE : l'adresse peut porter
      // l'identifiant d'une visite supprimée, ou d'un dossier qu'on n'a pas le
      // droit de voir. Un écran vide ne dirait pas pourquoi.
      if (etat.ouvert && !r) etat.ouvert = null;
      ecrireAdresse(etat);
      root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Check-list expertise',
        r ? vueReleve(r, etat) : vueListe());
      lier(root, etat, dessine);
    };

    // ⚠ VENU D'UNE FICHE PROJET : on ouvre SA visite, pas la liste de toutes
    // les visites du cabinet. C'est tout l'interet du bouton - avant, il
    // fallait retrouver a la main le client dont on sortait de la fiche.
    if (etat.affaire && !etat.ouvert) {
      const r = releveDeLAffaire(etat.affaire);
      if (r) { etat.ouvert = r.id; etat.affaire = null; }
    }

    dessine();

    // Aucune visite sur cette affaire : on la cree et on l'ouvre, sans
    // fenetre (voir `ouvrirVisiteDirecte`).
    if (etat.affaire) {
      const cible = etat.affaire; etat.affaire = null;
      ouvrirVisiteDirecte(etat, dessine, cible);
    }
    return { refresh: dessine, destroy: coquille.retirer };
  },
};

// ------------------------------------------------------------- La liste
function vueListe() {
  const l = releves();
  const pretes = tousLesPoints().length;
  return `
    <div class="card">
      <div class="card-head">
        <h2>Visites relevées</h2>
        <span class="grow"></span>
        ${pretes ? '<button type="button" class="btn primary sm" data-neuve="1">+ Nouvelle visite</button>' : ''}
      </div>
      ${!pretes ? `
        <div class="empty">La check-list n'a pas encore été importée.<br>
          <span class="small muted">Les 8 zones et leurs points de contrôle s'importent à la main :
          c'est un document sous licence, il n'est pas dans le dépôt.</span></div>`
      : !l.length ? `
        <div class="empty">Aucune visite relevée pour l'instant.<br>
          <span class="small muted">« + Nouvelle visite » ouvre une check-list rattachée à une affaire.</span></div>`
      : `
        <div class="cl-liste">
          ${l.map(r => {
            const b = bilan(r.id);
            const pct = b.total ? Math.round(b.repondus / b.total * 100) : 0;
            return `
            <button type="button" class="cl-carte${b.anomalies ? ' a-des-anomalies' : ''}" data-ouvrir="${r.id}">
              <div class="cl-carte-tete">
                <b>${esc(nomAffaire(r.deal_id))}</b>
                <span class="cl-date">${esc(jour(r.date_visite))}</span>
              </div>
              ${adresseAffaire(r.deal_id) ? `<span class="cl-adresse">${esc(adresseAffaire(r.deal_id))}</span>` : ''}
              <!-- ⚠ L'AVANCEMENT AVANT TOUT LE RESTE : une visite à moitié
                   relevée est la seule chose qu'on cherche en rouvrant cet
                   écran, et un compte d'anomalies sur 12 points vus n'a pas
                   le même sens que sur 54. -->
              <div class="cl-jauge"><span style="width:${pct}%"></span></div>
              <div class="cl-compte">
                <span>${b.repondus} / ${b.total} points</span>
                ${b.anomalies ? `<span class="cl-pastille est-anomalie">${b.anomalies} anomalie${b.anomalies > 1 ? 's' : ''}</span>` : ''}
                ${b.nv ? `<span class="cl-pastille est-nv">${b.nv} non vérifiable${b.nv > 1 ? 's' : ''}</span>` : ''}
                ${b.photos ? `<span class="cl-pastille">${b.photos} photo${b.photos > 1 ? 's' : ''}</span>` : ''}
              </div>
            </button>`;
          }).join('')}
        </div>`}
    </div>`;
}

// ------------------------------------------------------------- Un relevé
//
// ⚠ UNE SEULE ZONE MONTRÉE À LA FOIS, et ce n'est pas pour faire joli : on
// suit le parcours de la visite — extérieur vers intérieur, haut vers bas —
// et les 54 points affichés d'un coup font une page de trois mètres où l'on
// ne sait plus où l'on en est. La zone ouverte est celle qu'on est en train
// de faire.
//
// ⚠ UNE FRISE, PLUS UN ACCORDÉON (08/12/2026, sur maquette validée). Le repli
// de l'accordéon ne servait qu'à une chose : revoir les huit zones d'un coup
// pour savoir où l'on en était. La frise les montre EN PERMANENCE, chacune
// avec sa jauge — le geste n'a plus d'objet, et on ne peut plus se retrouver
// devant un écran sans aucun point.
function vueReleve(r, etat) {
  const zs = zones();
  const b = bilan(r.id);
  const parPoint = new Map(reponsesDe(r.id).filter(x => x.point_id != null).map(x => [x.point_id, x]));
  const libres = zone0 => (zone0 ? libresDe(r.id, zone0.rang) : []);
  // La zone montrée : celle de l'adresse si elle existe encore, la première
  // sinon — un rang disparu à l'import ne doit pas vider l'écran.
  const zone = zs.find(z => z.rang === etat.zone) || zs[0] || null;
  const pts = zone ? pointsDe(zone.rang) : [];
  const faits = pts.filter(p => parPoint.has(p.id)).length;
  const suivante = zone ? zs.find(z => z.rang > zone.rang) : null;
  const reste = Math.max(0, b.total - b.repondus);

  return `
    <div class="cl-releve">
      ${bandeauReleve(r, b, etat)}
      <div class="cl-plan">
      ${sommaireZones(zs, parPoint, etat, zone)}
      <div class="cl-colonne">
      <div class="cl-points">
        ${pts.length
          ? pts.map(p => unPoint(p, parPoint.get(p.id), etat)).join('')
          : '<div class="empty">Cette zone ne porte aucun point de contrôle.</div>'}
        ${libres(zone).map(unLibre).join('')}
        ${zone ? `<button type="button" class="cl-ajout-libre" data-libre-zone="${zone.rang}">
          <span aria-hidden="true">+</span> Ajouter un désordre dans cette zone</button>` : ''}
        ${zone?.photos_a_prendre ? `
          <!-- ⚠ LES PHOTOS À PRENDRE SONT EN PIED DE ZONE, pas en tête : on
               les lit au moment de quitter la zone, quand il est encore temps
               d'y retourner. En tête, on les aurait oubliées huit points plus
               bas. -->
          <p class="cl-photos-zone"><em>Photos à rapporter</em>${esc(zone.photos_a_prendre)}</p>` : ''}
      </div>
      ${pts.length && faits === pts.length ? bandeFinie(suivante) : ''}

      <div class="cl-libres">
        <p class="cl-lbl">Notes de visite</p>
        <textarea class="cl-notes" data-notes="1" rows="3"
          placeholder="Ce qui ne rentre dans aucun point : l'accès, la météo, qui était présent…">${esc(r.notes || '')}</textarea>
      </div>

      ${barreBasse(r, zone, faits, pts.length, reste, suivante)}
      </div>
      </div>
    </div>`;
}

// ⚠ LE BANDEAU PORTE CE QU'ON VIENT CHERCHER EN ROUVRANT UNE VISITE : de qui
// elle est, où, quand, et ce qu'il reste à faire. Le dégradé et les deux halos
// à la dérive sont ceux de la fiche projet (`.fpb-apercu`, js/pages/deal.js) :
// deux en-têtes de la même structure qui ne montent pas de la même encre se
// lisent comme deux applications.
//
// ⚠ L'ANNEAU PART DE LA VALEUR PRÉCÉDENTE, pas de zéro : il se remplit sous
// l'œil quand on coche. `lier` pose la valeur cible après le rendu — une
// transition CSS ne s'anime pas sur un élément qui vient de naître.
const CIRCONFERENCE = 2 * Math.PI * 45;
const offsetAnneau = (part) => CIRCONFERENCE * (1 - Math.min(1, Math.max(0, part)));

function bandeauReleve(r, b, etat) {
  const i = informations(r);
  const part = b.total ? b.repondus / b.total : 0;
  const reste = Math.max(0, b.total - b.repondus);
  const cpt = (cle, n, mot) => `<span class="cl-cpt" data-cpt="${cle}" data-n="${n}"><i>${n}</i> ${mot}</span>`;
  const sous = [i.bien || adresseAffaire(r.deal_id) || 'Adresse non renseignée', i.intervenant]
    .filter(Boolean).join(' · ');
  return `
    <div class="cl-bandeau" data-releve="${esc(r.id)}">
      <span class="cl-halo cl-halo-1"></span><span class="cl-halo cl-halo-2"></span>
      <div class="cl-bandeau-corps">
        <div class="cl-bandeau-t">
          <button type="button" class="cl-retour" data-liste="1">← Toutes les visites</button>
          <p class="cl-sur">Check-list expertise</p>
          <h2>${esc(nomAffaire(r.deal_id))}</h2>
          <p class="cl-bandeau-lieu">${esc(sous)}</p>
        </div>
        <div class="cl-anneau">
          <svg width="104" height="104" viewBox="0 0 104 104" aria-hidden="true">
            <circle class="piste" cx="52" cy="52" r="45"></circle>
            <circle class="trait" cx="52" cy="52" r="45" data-anneau="${offsetAnneau(part)}" data-part="${part}"
              style="stroke-dasharray:${CIRCONFERENCE};stroke-dashoffset:${offsetAnneau(etat.partVue ?? 0)}"></circle>
          </svg>
          <b>${Math.round(part * 100)} %<span>relevé</span></b>
        </div>
      </div>
      <div class="cl-cpts">
        ${cpt('ok', b.ok, 'OK')}
        ${cpt('anomalie', b.anomalies, b.anomalies > 1 ? 'anomalies' : 'anomalie')}
        ${cpt('nv', b.nv, b.nv > 1 ? 'non vérifiables' : 'non vérifiable')}
        ${cpt('photos', b.photos, b.photos > 1 ? 'photos' : 'photo')}
        ${cpt('reste', reste, 'à voir')}
        <label class="cl-date-champ">Visite du
          <input type="date" value="${esc(r.date_visite || '')}" data-date="1">
        </label>
        ${/* ⚠ LA MÉTÉO SE NOTE ICI, PAS DANS LE RAPPORT (09/12/2026). C'était
             la seule information du document qu'on ne pouvait pas écrire au
             moment où on la constate : l'expert est sur place, sous la pluie
             ou au soleil, et le champ l'attendait au bureau trois jours plus
             tard. Le rapport la reprend, et garde la main pour la corriger. */ ''}
        <label class="cl-date-champ cl-meteo-champ">Météo
          <input type="text" value="${esc(r.meteo || '')}" data-meteo="1"
                 placeholder="Temps sec, 14 °C…">
        </label>
      </div>
    </div>`;
}

// ⚠ LE SOMMAIRE DES ZONES (09/12/2026, maquette D). Sur ordinateur c'est la
// colonne de gauche, qui reste en place quand on descend la liste des points.
// Sur téléphone il n'y a pas de côté : il se replie derrière sa ligne
// courante, qu'on touche pour dérouler les huit zones. Le repli se referme
// tout seul quand on en choisit une — sinon il faudrait deux gestes pour un.
function sommaireZones(zs, parPoint, etat, zone) {
  return `
    <div class="cl-som${etat.somOuvert ? '' : ' est-ferme'}">
      <p class="cl-som-t">${zs.length} zone${zs.length > 1 ? 's' : ''}</p>
      <button type="button" class="cl-zone cl-repli" data-repli="1"
              aria-expanded="${etat.somOuvert ? 'true' : 'false'}">
        <span class="cl-zone-n">${zone ? zone.rang : '—'}</span>
        <span class="cl-zone-dit">
          <span class="cl-zone-t">${esc(zone?.titre || 'Aucune zone')}</span>
        </span>
        <span class="cl-som-voir">${etat.somOuvert ? 'replier ▴' : 'tout voir ▾'}</span>
      </button>
      <div class="cl-som-liste">${zs.map(z => chipZone(z, parPoint, etat)).join('')}</div>
      ${STYLE_LIBRES}
    </div>`;
}

// Une zone du sommaire : son rang, sa jauge, son ratio, et le point rouge qui
// dit qu'elle porte des anomalies — c'est elle qu'on rouvrira pour le rapport.
function chipZone(z, parPoint, etat) {
  const pts = pointsDe(z.rang);
  const faits = pts.filter(p => parPoint.has(p.id)).length;
  const anos = pts.filter(p => parPoint.get(p.id)?.etat === 'anomalie').length
    + (etat.ouvert ? libresDe(etat.ouvert, z.rang).length : 0);
  const finie = pts.length > 0 && faits === pts.length;
  const pct = pts.length ? Math.round(faits / pts.length * 100) : 0;
  return `
    <button type="button" class="cl-zone${z.rang === etat.zone ? ' on' : ''}${finie ? ' est-finie' : ''}${anos ? ' a-des-anomalies' : ''}"
            data-zone="${z.rang}" aria-pressed="${z.rang === etat.zone}"
            title="${faits}/${pts.length} relevés${anos ? ` · ${anos} anomalie${anos > 1 ? 's' : ''}` : ''}">
      <span class="cl-zone-n">${finie ? '✓' : z.rang}</span>
      <span class="cl-zone-dit">
        <span class="cl-zone-t">${esc(z.titre)}</span>
        <span class="cl-zone-jauge"><i style="width:${pct}%"></i></span>
      </span>
      <span class="cl-zone-avance">${faits}/${pts.length}</span>
    </button>`;
}

const bandeFinie = (suivante) => `
  <div class="cl-fini">
    <span class="cl-fini-rond" aria-hidden="true">✓</span>
    <p><b>Zone terminée</b>${suivante
      ? `Zone suivante : ${esc(suivante.titre)}.`
      : 'Toutes les zones sont relevées. Le rapport peut être rédigé.'}</p>
  </div>`;

// ⚠ LA BARRE RESTE SOUS LE POUCE (`sticky`, voir css/app.css) : on renseigne
// une zone en défilant, et les deux gestes qui suivent — passer à la zone
// d'après, écrire le rapport — n'ont pas à se chercher en haut de page.
//
// ⚠ « RÉDIGER LE RAPPORT » N'EST JAMAIS VERROUILLÉ, même visite incomplète :
// la maquette le grisait, mais le rapport s'ouvre déjà depuis le menu et
// depuis la fiche projet — un bouton grisé ici n'empêcherait rien et ferait
// croire à un passage obligé. Il passe en vert quand tout est relevé : le
// signal reste, la porte ne ferme pas.
function barreBasse(r, zone, faits, total, reste, suivante) {
  const tout = reste === 0;
  return `
    <div class="cl-barre">
      <span class="cl-barre-etat">
        ${zone ? `Zone ${zone.rang} · <b>${faits}/${total}</b> relevés · ` : ''}
        <b>${reste}</b> point${reste > 1 ? 's' : ''} restant${reste > 1 ? 's' : ''} sur la visite
      </span>
      ${suivante ? `<button type="button" class="btn ghost" data-suivante="${suivante.rang}">Zone suivante →</button>` : ''}
      <a class="btn${tout ? ' green' : ''}" href="#/btp/expertise-rapport?visite=${esc(r.id)}&rediger=1">Rédiger le rapport</a>
    </div>`;
}

// ------------------------------------------------------------- Un point
//
// ⚠ TROIS BOUTONS, PAS UNE LISTE DÉROULANTE. On tape ça debout devant un mur,
// parfois avec des gants : un menu à ouvrir puis une option à viser, 54 fois,
// est le meilleur moyen pour que la check-list reste dans la voiture.
//
// ⚠ LE TIROIR S'OUVRE TOUT SEUL QUAND IL SERT (08/12/2026) : « Anomalie » et
// « N.V. » appellent tous deux une explication, et il fallait avant un second
// geste pour l'écrire. Il reste fermable à la main, et demandable sur un point
// OK — on garde parfois la preuve de ce qui est conforme.
const tiroirOuvert = (p, rep, etat) => {
  if (etat.fermes.has(p.id)) return false;
  return etat.point === p.id || rep?.etat === 'anomalie' || rep?.etat === 'nv'
    || !!rep?.note || !!rep?.photos?.length;
};

function unPoint(p, rep, etat) {
  const e = rep?.etat;
  const ouvert = tiroirOuvert(p, rep, etat);
  const nv = e === 'nv';
  return `
    <article class="cl-point${e ? ' est-' + e : ''}${etat.visee === p.id ? ' est-visee' : ''}" data-pt="${p.id}">
      <div class="cl-point-haut">
        <div class="cl-point-t">
          <b>${esc(p.libelle)}</b>
          <div class="cl-point-bas">
            <!-- ⚠ LES FICHES SONT VISIBLES DÈS LE DÉBUT, sur tous les points et
                 sans rien avoir coché (30/09/2026, demandé par Mickael). Elles
                 ne s'affichaient qu'une fois « Anomalie » posé, au motif que 54
                 renvois permanents ne se liraient plus. C'ÉTAIT LE MAUVAIS
                 RAISONNEMENT : on ouvre la fiche AVANT de trancher, pour savoir
                 si ce qu'on voit en est une. -->
            ${p.fiches?.length ? `<span class="cl-fiches">${p.fiches.map(boutonFiche).join('')}</span>` : ''}
            ${rep?.note ? '<span class="cl-a-note">note</span>' : ''}
            ${rep?.photos?.length ? `<span class="cl-a-note">${rep.photos.length} photo${rep.photos.length > 1 ? 's' : ''}</span>` : ''}
            <button type="button" class="cl-plus" data-detail="${p.id}" aria-expanded="${ouvert}">
              ${ouvert ? 'Fermer' : 'Note et photos'}
            </button>
          </div>
        </div>
        <div class="cl-choix" role="group" aria-label="${esc(p.libelle)}">
          ${Object.entries(ETATS).map(([cle, o]) => `
            <button type="button" class="cl-b cl-b-${cle}${e === cle ? ' on' : ''}"
              data-etat="${cle}" data-point="${p.id}" title="${esc(o.aide)}"
              aria-pressed="${e === cle}">${esc(o.mot)}</button>`).join('')}
        </div>
      </div>

      <!-- ⚠ LE TIROIR EST TOUJOURS DANS LE DOM, c'est sa hauteur qui s'anime
           (grid-template-rows 0fr → 1fr). Le plier et le déplier ne redessine
           donc PAS l'écran : la note en cours de frappe reste, et le geste
           s'anime au lieu de sauter.
           ⚠ LES VIGNETTES, ELLES, NE SE DEMANDENT QU'À L'OUVERTURE : leur
           adresse est signée côté serveur, et 54 tiroirs fermés auraient lancé
           autant de requêtes pour des images que personne ne regarde. -->
      <div class="cl-detail${ouvert ? ' est-ouvert' : ''}"><div><div class="cl-detail-c">
        <p class="cl-lbl">${nv ? 'Pourquoi ce point n’a pas pu être vérifié' : 'Ce que vous constatez'}</p>
        <textarea class="cl-note" data-note="${p.id}" rows="2"
          placeholder="${nv ? 'Toit inaccessible, cave fermée, meuble devant le mur…'
            : 'Ce qu\'on a mesuré, où exactement, depuis quand…'}">${esc(rep?.note || '')}</textarea>
        <div class="cl-photos">
          ${(rep?.photos || []).map((c, i) => `
            <figure class="cl-vignette" data-photo="${esc(c)}" data-point="${p.id}" data-rang="${i}">
              <div class="cl-vignette-img">Chargement…</div>
              <button type="button" class="cl-retirer" data-retirer="${p.id}" data-rang="${i}"
                title="Retirer cette photo">×</button>
            </figure>`).join('')}
          <label class="cl-ajout" title="Ajouter une photo">
            <span aria-hidden="true">+</span>
            <!-- capture ouvre l'appareil photo sur un téléphone, et reste
                 sans effet sur un ordinateur : la visite se fait dehors. -->
            <input type="file" accept="image/*" capture="environment" multiple hidden
                   data-ajout="${p.id}">
          </label>
        </div>
      </div></div></div>
    </article>`;
}

// ------------------------------------------------------- Un désordre ajouté
//
// ⚠ PAS DE TROIS BOUTONS : on ne l'ajoute que parce qu'on l'a vu, c'est une
// anomalie par nature. Le tiroir est toujours ouvert — l'intitulé, le constat
// et les photos sont toute sa raison d'être.
// ⚠ SES STYLES SONT ICI, PAS DANS css/app.css (feuille partagée) ; il
// reprend la carte d'un point (`cl-point est-anomalie`) et n'ajoute que ce qui
// lui est propre.
const STYLE_LIBRES = `<style>
  .cl-point.est-libre .cl-libre-titre { width: 100%; font: inherit; font-size: 15px; font-weight: 700;
    border: 1px solid transparent; border-radius: 8px; padding: 4px 6px; margin-left: -6px; background: transparent; color: inherit; }
  .cl-point.est-libre .cl-libre-titre:hover, .cl-point.est-libre .cl-libre-titre:focus { border-color: var(--line-strong); background: var(--card); outline: none; }
  .cl-libre-marque { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700;
    background: #fbe9e6; color: #c8483c; }
  .cl-libre-suppr { border: 0; background: none; color: var(--muted); font: inherit; font-size: 12.5px; cursor: pointer; text-decoration: underline; }
  .cl-libre-suppr:hover { color: var(--red); }
  .cl-ajout-libre { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%;
    padding: 14px; border: 1.5px dashed var(--line-strong); border-radius: 14px; background: transparent;
    font: inherit; font-weight: 700; color: var(--accent-ink, var(--text)); cursor: pointer; }
  .cl-ajout-libre span { font-size: 18px; line-height: 1; }
  .cl-ajout-libre:hover { border-color: var(--accent); background: var(--card); }
</style>`;

function unLibre(rep) {
  const id = esc(rep.id);
  return `
    <article class="cl-point est-anomalie est-libre" data-pt="l-${id}">
      <div class="cl-point-haut">
        <div class="cl-point-t">
          <input class="cl-libre-titre" data-libre-titre="${id}" value="${esc(rep.libelle || '')}"
                 aria-label="Intitulé du désordre" maxlength="160">
          <div class="cl-point-bas">
            <span class="cl-libre-marque">Ajouté à la main</span>
            ${rep.photos?.length ? `<span class="cl-a-note">${rep.photos.length} photo${rep.photos.length > 1 ? 's' : ''}</span>` : ''}
            <button type="button" class="cl-libre-suppr" data-libre-suppr="${id}">Supprimer</button>
          </div>
        </div>
      </div>
      <div class="cl-detail est-ouvert"><div><div class="cl-detail-c">
        <p class="cl-lbl">Ce que vous constatez</p>
        <textarea class="cl-note" data-libre-note="${id}" rows="2"
          placeholder="Ce qu'on a mesuré, où exactement, depuis quand…">${esc(rep.note || '')}</textarea>
        <div class="cl-photos">
          ${(rep.photos || []).map((c, i) => `
            <figure class="cl-vignette" data-photo="${esc(c)}" data-rang="${i}">
              <div class="cl-vignette-img">Chargement…</div>
              <button type="button" class="cl-retirer" data-libre-retirer="${id}" data-rang="${i}"
                title="Retirer cette photo">×</button>
            </figure>`).join('')}
          <label class="cl-ajout" title="Ajouter une photo">
            <span aria-hidden="true">+</span>
            <input type="file" accept="image/*" capture="environment" multiple hidden
                   data-libre-ajout="${id}">
          </label>
        </div>
      </div></div></div>
    </article>`;
}

// Le désordre ajouté : intitulé obligatoire, constat facultatif. Les photos se
// posent ensuite sur sa carte, comme sur un point.
function nouveauLibre(etat, zoneRang, dessine) {
  const z = zones().find(x => x.rang === zoneRang);
  openModal('Ajouter un désordre', `
    <form id="cl-libre">
      <p class="muted small" style="margin-top:0">Zone ${zoneRang}${z ? ` · ${esc(z.titre)}` : ''}</p>
      <div class="field">
        <label>Le désordre *</label>
        <input id="cl-libre-t" required maxlength="160" placeholder="Ex. : fissure en escalier sur le mur du garage">
      </div>
      <div class="field">
        <label>Ce que vous constatez</label>
        <textarea id="cl-libre-n" rows="3" placeholder="Où exactement, son étendue, depuis quand…"></textarea>
      </div>
      <div class="form-actions">
        <button type="button" class="btn ghost" data-close>Annuler</button>
        <button type="submit" class="btn primary">Ajouter</button>
      </div>
    </form>`, { onOpen: (m) => {
      const t = m.querySelector('#cl-libre-t');
      t.focus();
      m.querySelector('#cl-libre').onsubmit = async (ev) => {
        ev.preventDefault();
        const libelle = t.value.trim();
        if (!libelle) return toast('Écrivez le désordre', 'warn');
        try {
          await ajouterDesordreLibre(etat.ouvert, zoneRang, libelle, m.querySelector('#cl-libre-n').value.trim());
          closeModal();
          toast('Désordre ajouté', 'ok');
          dessine();
        } catch (e) { toast('Désordre non ajouté : ' + e.message, 'warn'); }
      };
    } });
}

function lierLibres(root, etat, dessine) {
  const q = (s) => [...root.querySelectorAll(s)];
  const repDe = (id) => reponsesDe(etat.ouvert).find(x => x.id === id);
  q('[data-libre-zone]').forEach(b => b.onclick = () => nouveauLibre(etat, Number(b.dataset.libreZone), dessine));
  q('[data-libre-titre]').forEach(i => i.onchange = async () => {
    const v = i.value.trim();
    if (!v) { i.value = repDe(i.dataset.libreTitre)?.libelle || ''; return toast('Le désordre doit garder un intitulé', 'warn'); }
    try { await majReponse(i.dataset.libreTitre, { libelle: v }); toast('Intitulé enregistré', 'ok'); }
    catch (e) { toast('Intitulé non enregistré : ' + e.message, 'warn'); }
  });
  q('[data-libre-note]').forEach(t => t.onchange = async () => {
    try { await majReponse(t.dataset.libreNote, { note: t.value.trim() || null }); toast('Note enregistrée', 'ok'); }
    catch (e) { toast('Note non enregistrée : ' + e.message, 'warn'); }
  });
  q('[data-libre-suppr]').forEach(b => b.onclick = async () => {
    // ⚠ LES PHOTOS RESTENT DANS LE STOCKAGE, comme quand on retire une photo
    // d'un point : on cesse de les désigner, on ne détruit pas une preuve.
    if (!await confirmer('Supprimer ce désordre ajouté ? Il disparaîtra aussi du rapport.')) return;
    try { await db.remove('btp_releve_reponses', b.dataset.libreSuppr); dessine(); }
    catch (e) { toast('Désordre non supprimé : ' + e.message, 'warn'); }
  });
  q('[data-libre-ajout]').forEach(i => i.onchange = async () => {
    const rep = repDe(i.dataset.libreAjout);
    if (!rep || !i.files?.length) return;
    const neufs = [];
    // Le chemin commence par le relevé, c'est ce que contrôle le seau ; le
    // second segment désigne le désordre ajouté.
    for (const f of i.files) {
      try { neufs.push(await deposerPhoto(etat.ouvert, `libre-${rep.id}`, f)); }
      catch (e) { toast(`${f.name} : ${e.message}`, 'warn'); }
    }
    if (!neufs.length) return;
    try {
      await majReponse(rep.id, { photos: [...(rep.photos || []), ...neufs] });
      toast(`${neufs.length} photo${neufs.length > 1 ? 's' : ''} ajoutée${neufs.length > 1 ? 's' : ''}`, 'ok');
      dessine();
    } catch (e) { toast('Photos non rattachées : ' + e.message, 'warn'); }
  });
  q('[data-libre-retirer]').forEach(b => b.onclick = async () => {
    const rep = repDe(b.dataset.libreRetirer);
    if (!rep) return;
    if (!await confirmer('Retirer cette photo du relevé ?')) return;
    const rang = Number(b.dataset.rang);
    try { await majReponse(rep.id, { photos: rep.photos.filter((_, k) => k !== rang) }); dessine(); }
    catch (e) { toast('Photo non retirée : ' + e.message, 'warn'); }
  });
}

// ---------------------------------------------------------------- Le liage
function lier(root, etat, dessine) {
  const q = (s) => [...root.querySelectorAll(s)];

  q('[data-ouvrir]').forEach(b => b.onclick = () => {
    etat.ouvert = b.dataset.ouvrir; etat.zone = 1; etat.point = null; dessine();
  });
  const versListe = root.querySelector('[data-liste]');
  if (versListe) versListe.onclick = () => { etat.ouvert = null; dessine(); };

  const neuve = root.querySelector('[data-neuve]');
  if (neuve) neuve.onclick = () => nouvelleVisite(etat, dessine);

  // ⚠ LA ZONE CHOISIE NE SE REFERME PLUS (08/12/2026). Le repli servait a
  // revoir les huit zones d'un coup ; le sommaire les montre en permanence, et
  // un ecran sans aucun point n'apprend rien a personne.
  q('[data-zone]').forEach(b => b.onclick = () => {
    etat.zone = Number(b.dataset.zone);
    // Le sommaire deroule sur telephone se referme : on l'a ouvert POUR
    // choisir, le garder ouvert mettrait huit lignes entre le titre et le
    // premier point.
    etat.somOuvert = false;
    etat.point = null; etat.visee = null; etat.fermes.clear(); dessine();
  });
  const repli = root.querySelector('[data-repli]');
  if (repli) repli.onclick = () => { etat.somOuvert = !etat.somOuvert; dessine(); };
  const suivante = root.querySelector('[data-suivante]');
  if (suivante) suivante.onclick = () => {
    etat.zone = Number(suivante.dataset.suivante);
    etat.point = null; etat.visee = null; etat.fermes.clear(); dessine();
    root.querySelector('.cl-plan')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // ⚠ PLIER UN TIROIR NE REDESSINE PAS L'ECRAN : on bascule la classe sur le
  // DOM en place. Deux raisons, et la seconde est la vraie : la note en cours
  // de frappe survit, et la transition de hauteur S'ANIME - sur un element
  // qui vient de naitre, une transition CSS ne part jamais.
  q('[data-detail]').forEach(b => b.onclick = () => {
    const id = Number(b.dataset.detail);
    const carte = b.closest('[data-pt]');
    const tiroir = carte.querySelector('.cl-detail');
    const ouvre = !tiroir.classList.contains('est-ouvert');
    tiroir.classList.toggle('est-ouvert', ouvre);
    b.textContent = ouvre ? 'Fermer' : 'Note et photos';
    b.setAttribute('aria-expanded', String(ouvre));
    if (ouvre) { etat.fermes.delete(id); etat.point = id; vignettesDe(carte); }
    else { etat.fermes.add(id); if (etat.point === id) etat.point = null; }
    ecrireAdresse(etat);
  });

  // ⚠ RECLIQUER L'ÉTAT DÉJÀ CHOISI L'EFFACE. On se trompe de bouton en
  // tapant debout, et sans cela la seule sortie serait de laisser une réponse
  // fausse — pire que pas de réponse du tout sur un document qui engage.
  q('[data-etat]').forEach(b => b.onclick = async () => {
    const pointId = Number(b.dataset.point);
    const rep = reponsesDe(etat.ouvert).find(x => x.point_id === pointId);
    try {
      if (rep && rep.etat === b.dataset.etat) await db.remove('btp_releve_reponses', rep.id);
      else await repondre(etat.ouvert, pointId, { etat: b.dataset.etat });
      // ⚠ L'AUTO-AVANCE EST CE QUI CHANGE LA VISITE : on renseigne un point,
      // le suivant vient se placer sous le pouce et s'allume une seconde.
      // Sans elle il faut viser la ligne d'apres a chaque fois, debout, avec
      // des gants. Elle ne se declenche QUE sur une premiere reponse : en
      // corrigeant un point deja releve, on veut rester dessus.
      if (!rep) {
        const pts = pointsDe(etat.zone);
        const dejaRepondu = new Set(reponsesDe(etat.ouvert).map(x => x.point_id));
        const i = pts.findIndex(p => p.id === pointId);
        etat.visee = pts.slice(i + 1).find(p => !dejaRepondu.has(p.id))?.id ?? null;
        // Un tiroir qu'on vient de plier se rouvre si la reponse l'appelle :
        // « Anomalie » pose sur un point referme doit redemander le constat.
        etat.fermes.delete(pointId);
      }
      dessine();
    } catch (e) { toast('Enregistrement refusé : ' + e.message, 'warn'); }
  });

  // ⚠ LA NOTE S'ENREGISTRE AU `change`, PAS À LA FRAPPE : à chaque touche on
  // écrirait en base et on redessinerait sous le doigt. Et il faut un état
  // avant d'avoir une note — un point commenté mais non classé ne veut rien
  // dire, donc on pose « anomalie », qui est la raison d'écrire.
  q('[data-note]').forEach(t => t.onchange = async () => {
    const pointId = Number(t.dataset.note);
    const rep = reponsesDe(etat.ouvert).find(x => x.point_id === pointId);
    try {
      await repondre(etat.ouvert, pointId, { note: t.value.trim() || null, etat: rep?.etat || 'anomalie' });
      toast('Note enregistrée', 'ok');
      dessine();
    } catch (e) { toast('Note non enregistrée : ' + e.message, 'warn'); }
  });

  const notes = root.querySelector('[data-notes]');
  if (notes) notes.onchange = async () => {
    try { await majReleve(etat.ouvert, { notes: notes.value.trim() || null }); toast('Notes enregistrées', 'ok'); }
    catch (e) { toast('Notes non enregistrées : ' + e.message, 'warn'); }
  };

  const date = root.querySelector('[data-date]');
  if (date) date.onchange = async () => {
    if (!date.value) return;
    try { await majReleve(etat.ouvert, { date_visite: date.value }); toast('Date enregistrée', 'ok'); }
    catch (e) { toast('Date non enregistrée : ' + e.message, 'warn'); }
  };

  // ⚠ PAS DE REDESSIN APRÈS LA MÉTÉO : le champ vit dans le DOM, et redessiner
  // l'écran sur un `change` fermerait les tiroirs ouverts plus bas. Rien
  // d'autre sur cet écran n'affiche la valeur.
  const meteo = root.querySelector('[data-meteo]');
  if (meteo) meteo.onchange = async () => {
    try {
      await majReleve(etat.ouvert, { meteo: meteo.value.trim() || null });
      toast('Météo enregistrée', 'ok');
    } catch (e) { toast('Météo non enregistrée : ' + e.message, 'warn'); }
  };

  // ⚠ LA FENÊTRE NE REDESSINE PAS L'ÉCRAN EN SE FERMANT : une note en cours de
  // frappe vit dans le champ, pas dans l'état, et un redessin l'effacerait.
  q('[data-planche]').forEach(b => b.onclick = () => ouvrirPlanche(Number(b.dataset.planche)));

  q('[data-ajout]').forEach(i => i.onchange = () => {
    if (i.files?.length) ajouterPhotos(etat, Number(i.dataset.ajout), i.files, dessine);
  });
  q('[data-retirer]').forEach(b => b.onclick = () => retirerPhoto(etat, b, dessine));

  // ⚠ SEULEMENT LES TIROIRS OUVERTS. Les vignettes demandent leur URL signee
  // au serveur apres le rendu ; les 54 tiroirs etant desormais tous dans le
  // DOM, les demander toutes aurait lance cinquante requetes pour des images
  // que personne ne regarde. `vignettesDe` reprend la main a l'ouverture.
  q('.cl-detail.est-ouvert').forEach(vignettesDe);
  lierLibres(root, etat, dessine);

  apresRendu(root, etat);
}

// Les vignettes d'un tiroir, demandees une seule fois : une image deja chargee
// ne se redemande pas quand on replie puis redeplie.
function vignettesDe(dans) {
  dans.querySelectorAll('[data-photo]').forEach((f) => {
    if (f.dataset.chargee) return;
    f.dataset.chargee = '1';
    montrerVignette(f);
  });
}

// ⚠ CE QUI NE PEUT SE FAIRE QU'APRES LE RENDU, et qui fait tout le mouvement
// de l'ecran : l'anneau part de sa valeur precedente et monte, les compteurs
// qui ont bouge battent une fois, et le point suivant se place sous le pouce.
// Aucun de ces trois gestes ne peut s'ecrire dans le gabarit - une transition
// CSS ne s'anime pas sur un element qui vient de naitre.
function apresRendu(root, etat) {
  const anneau = root.querySelector('[data-anneau]');
  if (anneau) {
    const cible = anneau.dataset.anneau;
    requestAnimationFrame(() => { anneau.style.strokeDashoffset = cible; });
  }

  const bandeau = root.querySelector('[data-releve]');
  if (bandeau) {
    const neuf = {};
    root.querySelectorAll('[data-cpt]').forEach(el => { neuf[el.dataset.cpt] = el.dataset.n; });
    // Le battement ne vaut que pour LA MEME visite : en ouvrant une autre
    // fiche, tous les chiffres changent et tout se mettrait a battre.
    if (compteAvant && compteAvant.id === bandeau.dataset.releve) {
      for (const cle of Object.keys(neuf)) {
        if (compteAvant.n[cle] === undefined || compteAvant.n[cle] === neuf[cle]) continue;
        const el = root.querySelector(`[data-cpt="${cle}"]`);
        el.classList.add('pulse');
        setTimeout(() => el.classList.remove('pulse'), 260);
      }
    }
    compteAvant = { id: bandeau.dataset.releve, n: neuf };
  }

  // La part qui vient d'etre peinte devient le point de depart de la suivante.
  if (anneau) etat.partVue = Number(anneau.dataset.part) || 0;

  if (etat.visee) {
    const el = root.querySelector(`[data-pt="${etat.visee}"]`);
    etat.visee = null;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => el.classList.remove('est-visee'), 1400);
    }
  }
}

// La derniere valeur affichee des compteurs, pour savoir lesquels ont bouge.
// Hors de `etat` : elle ne decrit pas la visite, seulement ce que l'ecran
// montrait il y a un instant.
let compteAvant = null;

// ------------------------------------------------------- Les gestes lourds
// ⚠ DEPUIS UNE FICHE PROJET, LA CHECK-LIST S'OUVRE DIRECTEMENT (11/12/2026,
// Élodie : « je ne veux plus du formulaire "nouvelle visite" avec le bouton
// ouvrir la check-list »). La fiche sait déjà de quel dossier il s'agit : la
// fenêtre ne faisait que redemander le client, déjà rempli, et une date.
// La date est celle du rendez-vous prévu sur l'affaire (`date_visite`), sinon
// aujourd'hui ; elle se corrige dans le bandeau (« Visite du »).
// La fenêtre reste pour « + Nouvelle visite » de la liste, et pour une affaire
// hors de la liste (périmètre, autre métier) : là, on ne crée rien à l'aveugle.
// ⚠ UNE SEULE CRÉATION À LA FOIS PAR AFFAIRE : un écran remonté deux fois de
// suite (rechargement, double toucher) créerait deux visites sur le dossier.
const visitesEnCreation = new Set();
async function ouvrirVisiteDirecte(etat, dessine, dealId) {
  const d = affairesBtp().find(x => x.id === dealId);
  if (!d) return nouvelleVisite(etat, dessine, dealId);
  if (visitesEnCreation.has(dealId)) return;
  visitesEnCreation.add(dealId);
  try {
    const prevue = String(d.fields?.date_visite || '').slice(0, 10);
    const r = releveDeLAffaire(dealId)
      || await creerReleve(dealId, /^\d{4}-\d{2}-\d{2}$/.test(prevue) ? prevue : undefined);
    etat.ouvert = r.id; etat.zone = 1; etat.point = null;
    dessine();
  } catch (e) {
    toast('Check-list non ouverte : ' + e.message, 'warn');
  } finally {
    visitesEnCreation.delete(dealId);
  }
}

async function nouvelleVisite(etat, dessine, affairePrete) {
  const l = affairesBtp();
  if (!l.length) return toast('Aucune affaire BTP \u00e0 laquelle rattacher une visite', 'warn');

  // ⚠ ON ÉCRIT LE NOM DU CLIENT, ON NE LE CHERCHE PLUS DANS UNE LISTE
  // (30/09/2026, demandé par Mickael). Un sélecteur va très bien à six
  // affaires et devient impraticable à deux cents : on sait qui on va voir,
  // on tape les trois premières lettres.
  //
  // ⚠ UN `datalist`, PAS UN COMPOSANT À ÉCRIRE : il filtre, il se navigue au
  // clavier, il s'ouvre en liste complète si on ne tape rien, et il se
  // comporte comme le champ natif du téléphone — or cet écran s'ouvre aussi
  // sur une tablette. Même choix que la colonne « Apporté par » des
  // partenaires RGD.
  //
  // ⚠ CE QUI EST TAPÉ EST UN LIBELLÉ, PAS UN IDENTIFIANT : on le retrouve
  // dans la table faite ici. Deux clients de même nom sont départagés par
  // l'adresse, déjà dans le libellé ; si le texte ne correspond à rien, on le
  // DIT au lieu de créer la visite sur la première affaire venue.
  const libelle = (d) => {
    const a = adresseAffaire(d.id);
    return `${nomAffaire(d.id)}${a ? ' \u00b7 ' + a : ''}`;
  };
  const parLibelle = new Map(l.map(d => [libelle(d), d.id]));
  // ⚠ L'AFFAIRE PEUT ARRIVER DEJA CHOISIE (depuis une fiche projet) : on
  // prerempli EXACTEMENT le libelle du `datalist`, sinon la soumission ne le
  // retrouverait pas dans `parLibelle`. On ne verrouille pas le champ : on peut
  // etre parti de la mauvaise fiche, et un champ grise ne se corrige pas. Si
  // l'affaire n'est pas dans la liste - perimetre, autre metier -, on ne
  // prerempli rien plutot que d'ecrire un nom faux.
  const dejaChoisie = affairePrete ? l.find(d => d.id === affairePrete) : null;
  const aujourdhui = new Date().toISOString().slice(0, 10);

  openModal('Nouvelle visite', `
    <form id="cl-neuve">
      <div class="field">
        <label>Client ou affaire *</label>
        <input id="cl-affaire" list="cl-affaires" autocomplete="off" required
               value="${dejaChoisie ? esc(libelle(dejaChoisie)) : ''}"
               placeholder="Tapez les premi\u00e8res lettres du nom\u2026">
        <datalist id="cl-affaires">
          ${l.map(d => `<option value="${esc(libelle(d))}"></option>`).join('')}
        </datalist>
        <div class="small muted" style="margin-top:4px">
          ${l.length} affaire${l.length > 1 ? 's' : ''} BTP ouverte${l.length > 1 ? 's' : ''} \u00e0 votre nom.
        </div>
      </div>
      <div class="field">
        <label>Date de la visite</label>
        <input type="date" id="cl-date" value="${aujourdhui}">
        <div class="small muted" style="margin-top:4px">
          Le jour o\u00f9 l\u2019on est all\u00e9 sur place, pas celui de la saisie.
        </div>
      </div>
      <div class="form-actions">
        <button type="button" class="btn ghost" data-close>Annuler</button>
        <button type="submit" class="btn primary">Ouvrir la check-list</button>
      </div>
    </form>`, { onOpen: (m) => {
      const champ = m.querySelector('#cl-affaire');
      champ.focus();
      m.querySelector('#cl-neuve').onsubmit = async (ev) => {
        ev.preventDefault();
        const saisi = champ.value.trim();
        let dealId = parLibelle.get(saisi);
        // Repli : on accepte une saisie partielle si elle ne désigne qu'UNE
        // affaire. Deux correspondances, on ne choisit pas à la place de
        // l'utilisateur.
        if (!dealId) {
          const bas = saisi.toLowerCase();
          const candidats = [...parLibelle.entries()].filter(([k]) => k.toLowerCase().includes(bas));
          if (saisi && candidats.length === 1) dealId = candidats[0][1];
          else if (candidats.length > 1) return toast(`\u00ab ${saisi} \u00bb d\u00e9signe ${candidats.length} affaires : pr\u00e9cisez`, 'warn');
        }
        if (!dealId) return toast('Aucune affaire ne correspond \u00e0 ce nom', 'warn');
        try {
          const r = await creerReleve(dealId, m.querySelector('#cl-date').value || aujourdhui);
          closeModal();
          etat.ouvert = r.id; etat.zone = 1; etat.point = null;
          dessine();
        } catch (e) { toast('Visite non cr\u00e9\u00e9e : ' + e.message, 'warn'); }
      };
    } });
}

async function ajouterPhotos(etat, pointId, fichiers, dessine) {
  const rep = reponsesDe(etat.ouvert).find(x => x.point_id === pointId);
  const deja = rep?.photos || [];
  const neufs = [];
  for (const f of fichiers) {
    try { neufs.push(await deposerPhoto(etat.ouvert, pointId, f)); }
    catch (e) { toast(`${f.name} : ${e.message}`, 'warn'); }
  }
  if (!neufs.length) return;
  try {
    // ⚠ L'ÉTAT SUIT LA PHOTO : on ne photographie pas ce qui va bien. Si le
    // point n'est pas encore classé, la photo vaut constat d'anomalie — mais
    // un état DÉJÀ posé n'est jamais écrasé, même « OK » (on garde parfois
    // une preuve de ce qui est conforme).
    await repondre(etat.ouvert, pointId, { photos: [...deja, ...neufs], etat: rep?.etat || 'anomalie' });
    toast(`${neufs.length} photo${neufs.length > 1 ? 's' : ''} ajoutée${neufs.length > 1 ? 's' : ''}`, 'ok');
    dessine();
  } catch (e) { toast('Photos non rattachées : ' + e.message, 'warn'); }
}

async function retirerPhoto(etat, bouton, dessine) {
  const pointId = Number(bouton.dataset.retirer);
  const rang = Number(bouton.dataset.rang);
  const rep = reponsesDe(etat.ouvert).find(x => x.point_id === pointId);
  if (!rep) return;
  // ⚠ UNE PHOTO RETIRÉE EST UNE PREUVE QUI PART : on demande, et le fichier
  // RESTE dans le stockage — le relevé cesse seulement de le désigner.
  // Effacer pour de bon un cliché de visite ne se fait pas d'un geste dans un
  // accordéon.
  if (!await confirmer('Retirer cette photo du relev\u00e9 ?')) return;
  const restantes = rep.photos.filter((_, i) => i !== rang);
  try { await repondre(etat.ouvert, pointId, { photos: restantes }); dessine(); }
  catch (e) { toast('Photo non retir\u00e9e : ' + e.message, 'warn'); }
}

async function montrerVignette(figure) {
  const zone = figure.querySelector('.cl-vignette-img');
  const brut = figure.dataset.photo;
  try {
    // Deux sortes de valeurs dans la même colonne : un chemin en production,
    // une adresse `data:` en démonstration. Le test porte sur « c'est déjà
    // une adresse », jamais sur « ce n'est pas un chemin ».
    const url = /^(data:|https?:)/.test(brut) ? brut : await db.fileUrl(brut, { bucket: SEAU_RELEVES });
    zone.innerHTML = `<img src="${esc(url)}" alt="Photo de visite">`;
  } catch (e) {
    zone.innerHTML = '<span class="cl-cassee" title="' + esc(e.message || '') + '">introuvable</span>';
  }
}
