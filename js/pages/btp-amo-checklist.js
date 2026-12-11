// La check-list d'une mission AMO — BTP Expertise.
//
// À quoi sert cet écran : une mission AMO dure des mois et se joue sur trente-
// huit gestes répartis en six phases. On l'ouvre au bureau, entre deux
// réunions, pour savoir ce qui reste — et surtout pour voir venir le moment où
// l'on s'apprête à sortir de son rôle.
//
// ⚠ CE N'EST PAS LA CHECK-LIST DE VISITE, ET LA FORME LE DIT. Celle-là se
// remplit debout devant un bâtiment, en une fois, avec des gants : gros
// boutons, trois états d'observation, tout pensé pour le froid. Celle-ci se
// remplit assis, sur plusieurs mois, et ce qu'elle doit montrer d'un coup
// d'œil est autre chose : où en est la mission, ce qui manque avant de
// facturer, et quels points de frontière ont été traités.
//
// ⚠ LA FRONTIÈRE AMO / MAÎTRISE D'ŒUVRE EST LE SUJET DE L'ÉCRAN, pas une
// mention en bas de page. La franchir fait basculer la mission dans la
// responsabilité décennale du constructeur (`FRONTIERE_AMO`, déjà affichée
// sur `#/btp/amo`). Les sept points concernés sont teintés, comptés à part et
// rappelés en tête : les noyer dans les trente et un autres reviendrait à ne
// pas les avoir écrits.
//
// ⚠ LE SUIVI SE RATTACHE À L'AFFAIRE, jamais à un relevé : une mission est une
// durée, pas un moment. Et chaque point garde la DATE DE SON GESTE — le jour
// où un client conteste, ce qu'on cherche est quand l'alerte a été émise.
import { db } from '../data/db.js';
import { scope } from '../data/scope.js';
import { esc, toast, confirm as confirmer } from '../ui.js';
import { poserEspace } from './espace.js';
import { cadreDocBtp as cadre, HASH_MISSIONS as HASH_MISSIONS_BTP, garderRetour } from './btp.js';
import { ETATS_AMO, FRONTIERE_AMO } from '../data/btp-amo-checklist.js';
import { LIVRABLES_AMO } from '../data/btp-documents.js';
import {
  missionsAmo, suiviDe, noterPoint, effacerPoint,
  bilanAmo, phasesAvecPoints, frontiereDe, jalonsAmo,
} from '../data/btp-amo-suivi.js';

const KEY = 'btp';

const guard = (root) => {
  if (scope.activityKeys.includes(KEY)) return false;
  root.innerHTML = '<div class="card"><div class="empty">Vous n&rsquo;avez pas accès à l&rsquo;activité BTP Expertise.</div></div>';
  return true;
};

const jour = (d) => {
  if (!d) return '';
  const [a, m, j] = String(d).slice(0, 10).split('-');
  return `${j}/${m}/${a}`;
};

// ⚠ LE MAITRE D'OUVRAGE PEUT ETRE UNE PERSONNE MORALE. Une mission AMO est
// souvent portee par une SCI, une SARL ou une copropriete : l'affaire porte
// alors `organisation_id` et pas `contact_id`. Ne chercher que le contact
// laissait le nom vide sur exactement les dossiers les plus gros.
const nomDe = (deal) => {
  const c = deal.contact_id ? db.byId('contacts', deal.contact_id) : null;
  const nom = c ? [c.first_name, c.last_name].filter(Boolean).join(' ').trim() : '';
  if (nom) return nom;
  const o = deal.organisation_id ? db.byId('organisations', deal.organisation_id) : null;
  return o?.name || deal.title || 'Sans nom';
};

// ⚠ ET LE SOUS-TITRE NE REPETE PAS LE TITRE. Sans adresse, il retombait sur
// `deal.title` que le titre affichait deja : le meme texte deux fois, l'un
// sous l'autre. Mieux vaut rien qu'un doublon.
const lieuDe = (deal, titre) => {
  const l = [deal.fields?.adresse, deal.fields?.ville].filter(Boolean).join(', ');
  if (l) return l;
  const t = deal.title || '';
  return t && t !== titre ? t : '';
};

const euros = (n) => (Number(n) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 0 }) + ' €';

// ⚠ L'ÉTAT VIT DANS L'ADRESSE, comme sur les deux autres écrans BTP : une
// mission en cours s'envoie par lien, et le bouton « précédent » du navigateur
// fait ce qu'on attend de lui.
const lireAdresse = () => {
  const p = new URLSearchParams(location.hash.split('?')[1] || '');
  const n = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : null; };
  // `somOuvert` ne va PAS dans l'adresse : c'est un geste du téléphone, pas un
  // endroit de la mission. Un lien envoyé à quelqu'un ne doit pas lui ouvrir
  // un repli.
  // `partVue` : la part DEJA PEINTE par l'anneau. Il repart d'elle et monte,
  // au lieu de resauter de zero a chaque point coche.
  return { ouvert: p.get('mission') || null, phase: n(p.get('phase')) ?? 1,
    somOuvert: false, partVue: 0, menuLivrables: false };
};

// `replaceState`, jamais `pushState` : cocher vingt points empilerait vingt
// entrées d'historique.
function ecrireAdresse(etat) {
  const p = new URLSearchParams();
  if (etat.ouvert) p.set('mission', etat.ouvert);
  if (etat.ouvert && etat.phase) p.set('phase', String(etat.phase));
  // Le retour vers la fiche projet survit au redessin (voir `btp.js`).
  garderRetour(p);
  const q = p.toString();
  const neuve = '#/btp/amo-checklist' + (q ? '?' + q : '');
  if (location.hash !== neuve) history.replaceState(null, '', neuve);
}

const etat = { ...lireAdresse() };

// ------------------------------------------------------ la liste des missions

function vueListe() {
  const liste = missionsAmo();
  if (!liste.length) {
    return `<div class="card"><div class="card-head"><h2>Missions AMO</h2></div>
      <div class="empty">Aucune mission AMO pour l'instant.<br>
        <span class="small muted">Une mission apparaît ici dès que sa fiche projet
        est enregistrée en AMO.</span></div></div>`;
  }

  const carte = (d) => {
    const b = bilanAmo(d.id);
    const f = frontiereDe(d.id);
    const nom = nomDe(d);
    const lieu = lieuDe(d, nom);
    return `
      <article class="am-carte" data-ouvrir="${esc(d.id)}" tabindex="0" role="button">
        <div class="am-carte-h">
          <div>
            <b>${esc(nom)}</b>
            ${lieu ? `<span>${esc(lieu)}</span>` : ''}
          </div>
          <span class="am-part">${b.pourcent}<em>%</em></span>
        </div>
        <div class="am-jauge"><span style="width:${b.pourcent}%"></span></div>
        <div class="am-carte-c">
          <span><em>Traités</em>${b.traites}/${b.attendus}</span>
          ${b.alertes ? `<span class="est-alerte"><em>Vigilance</em>${b.alertes}</span>` : ''}
          ${b.horsJeu ? `<span class="est-terne"><em>Sans objet</em>${b.horsJeu}</span>` : ''}
          <span class="${f.traites < f.total ? 'est-frontiere' : ''}"><em>Frontière</em>${f.traites}/${f.total}</span>
        </div>
      </article>`;
  };

  return `
    <div class="card">
      <div class="card-head"><h2>Missions AMO</h2>
        <span class="muted small">${liste.length} mission${liste.length > 1 ? 's' : ''}</span></div>
      <p class="am-intro">Trente-huit points, six phases. Les points de
        <b>frontière</b> sont ceux sur lesquels une mission bascule dans la
        responsabilité du constructeur&nbsp;: ils se comptent à part.</p>
      <div class="am-liste">${liste.map(carte).join('')}</div>
    </div>`;
}

// ---------------------------------------------------------- une mission

// ⚠ LE MÊME BANDEAU QUE LA CHECK-LIST D'EXPERTISE, pas un cousin (Élodie,
// 09/12/2026 : « pour la check list AMO je veux exactement la même que celle
// de l'expertise »). Il reprend ses classes `.cl-bandeau` / `.cl-anneau` /
// `.cl-cpt` : le dégrardé profond, les deux halos à la dérive, l'anneau qui se
// remplit sous l'œil et les pastilles de comptage. Une seule feuille de style
// pour les deux écrans — c'est la seule manière qu'ils ne divergent plus.
const CIRCONFERENCE = 2 * Math.PI * 45;
const offsetAnneau = (part) => CIRCONFERENCE * (1 - Math.min(1, Math.max(0, part)));

function bandeau(deal, b, f) {
  const nom = nomDe(deal);
  const lieu = lieuDe(deal, nom);
  const part = b.attendus ? b.traites / b.attendus : 1;
  const cpt = (cle, n, mot) => `<span class="cl-cpt" data-cpt="${cle}" data-n="${n}"><i>${n}</i> ${mot}</span>`;
  const horsFrontiere = Math.max(0, f.total - f.traites);
  return `
    <div class="cl-bandeau" data-mission="${esc(deal.id)}">
      <span class="cl-halo cl-halo-1"></span><span class="cl-halo cl-halo-2"></span>
      <div class="cl-bandeau-corps">
        <div class="cl-bandeau-t">
          <button type="button" class="cl-retour" data-liste="1">← Toutes les missions</button>
          <p class="cl-sur">Check-list AMO</p>
          <h2>${esc(nom)}</h2>
          ${lieu ? `<p class="cl-bandeau-lieu">${esc(lieu)}</p>` : ''}
        </div>
        <div class="cl-anneau">
          <svg width="104" height="104" viewBox="0 0 104 104" aria-hidden="true">
            <circle class="piste" cx="52" cy="52" r="45"></circle>
            <circle class="trait" cx="52" cy="52" r="45" data-anneau="${offsetAnneau(part)}" data-part="${part}"
              style="stroke-dasharray:${CIRCONFERENCE};stroke-dashoffset:${offsetAnneau(etat.partVue ?? 0)}"></circle>
          </svg>
          <b>${Math.round(part * 100)} %<span>traité</span></b>
        </div>
      </div>
      <div class="cl-cpts">
        ${cpt('traites', b.traites, 'traités')}
        ${cpt('alertes', b.alertes, b.alertes > 1 ? 'points de vigilance' : 'point de vigilance')}
        ${cpt('horsjeu', b.horsJeu, 'sans objet')}
        ${cpt('frontiere', horsFrontiere, 'frontière à traiter')}
        ${cpt('reste', b.reste, 'à traiter')}
      </div>
    </div>`;
}

// ⚠ LA GARDE SORT DU BANDEAU, elle ne le suit pas dedans : sur fond profond
// l'ambre de l'alerte ne se lisait plus, et c'est l'avertissement le plus
// important de l'écran. Elle se pose juste dessous, sur fond clair.
const gardeFrontiere = (f) => {
  const reste = f.total - f.traites;
  if (reste <= 0) return '';
  return `
    <p class="am-garde">
      <b>${reste} point${reste > 1 ? 's' : ''} de frontière non traité${reste > 1 ? 's' : ''}.</b>
      ${esc(FRONTIERE_AMO.regles[0])}
    </p>`;
};

// ⚠ LE SOMMAIRE DES PHASES — MÊME FORME QUE LA CHECK-LIST DE VISITE
// (maquette D, validée le 09/12/2026 sur `btp-checklist.js`, reportée ici le
// 09/12/2026 : « je pensais qu'elle avait été modifiée en même temps »).
// Il réemploie les classes `.cl-som` / `.cl-zone` de cet écran-là, EXPRÈS :
// deux feuilles de style jumelles finissent toujours par diverger, et c'est
// exactement ce qui vient d'arriver. La barre horizontale qu'il remplace
// cachait le titre des phases sur téléphone (`.am-phase-t { display: none }`)
// — il ne restait qu'un numéro et un ratio.
function sommairePhases(phases, courante) {
  const ligne = (p) => `
    <button type="button" class="cl-zone${p.num === courante.num ? ' on' : ''}${
      p.complete ? ' est-finie' : ''}${p.alertes ? ' a-des-anomalies' : ''}"
            data-phase="${p.num}" aria-pressed="${p.num === courante.num}"
            title="${p.traites}/${p.attendus} traités${p.alertes
              ? ` · ${p.alertes} point${p.alertes > 1 ? 's' : ''} de vigilance` : ''}">
      <span class="cl-zone-n">${p.complete ? '✓' : p.num}</span>
      <span class="cl-zone-dit">
        <span class="cl-zone-t">${esc(p.label)}</span>
        <span class="cl-zone-jauge"><i style="width:${
          p.attendus ? Math.round(p.traites / p.attendus * 100) : 0}%"></i></span>
      </span>
      <span class="cl-zone-avance">${p.traites}/${p.attendus}</span>
    </button>`;
  return `
    <div class="cl-som${etat.somOuvert ? '' : ' est-ferme'}">
      <p class="cl-som-t">${phases.length} phase${phases.length > 1 ? 's' : ''}</p>
      <button type="button" class="cl-zone cl-repli" data-repli="1"
              aria-expanded="${etat.somOuvert ? 'true' : 'false'}">
        <span class="cl-zone-n">${courante.num}</span>
        <span class="cl-zone-dit">
          <span class="cl-zone-t">${esc(courante.label)}</span>
        </span>
        <span class="cl-som-voir">${etat.somOuvert ? 'replier ▴' : 'tout voir ▾'}</span>
      </button>
      <div class="cl-som-liste">${phases.map(ligne).join('')}</div>
    </div>`;
}

// Les jalons de facturation : ce qui devait être fait avant d'appeler l'argent.
function blocJalons(deal) {
  const jalons = jalonsAmo(deal);
  if (!jalons.length) return '';
  return `
    <div class="am-jalons">
      <h3>Avant de facturer</h3>
      <div class="am-jalons-l">
        ${jalons.map(j => `
          <div class="am-jalon ${j.pret ? 'est-pret' : ''} ${j.atteinte ? 'est-atteinte' : ''}">
            <div class="am-jalon-h">
              <b>${esc(j.label)}</b>
              <span>${esc(euros(j.montant))}</span>
            </div>
            <p>${esc(j.phases.join(' · '))}</p>
            <span class="am-jalon-e">${j.pret
              ? 'Tout est traité'
              : `${j.reste} point${j.reste > 1 ? 's' : ''} à traiter`}</span>
          </div>`).join('')}
      </div>
      <p class="am-note">L'écran prévient, il n'interdit rien&nbsp;: une facture peut
        partir sur une phase incomplète, en le sachant.</p>
    </div>`;
}

const pastille = (ligne) => {
  if (!ligne) return '<span class="am-etat am-etat-vide">À faire</span>';
  const e = ETATS_AMO[ligne.etat];
  return `<span class="am-etat am-etat-${ligne.etat}">${esc(e?.mot || ligne.etat)}</span>`;
};

function unPoint(p) {
  const auteur = p.ligne?.auteur_id ? db.byId('profiles', p.ligne.auteur_id) : null;
  return `
    <div class="am-p ${p.frontiere ? 'est-frontiere' : ''} ${p.ligne ? 'est-traite' : ''}
                ${p.ligne?.etat === 'alerte' ? 'est-alerte' : ''}" data-point="${p.id}">
      <div class="am-p-h">
        <div class="am-p-t">
          <b>${esc(p.libelle)}</b>
          ${p.frontiere ? '<span class="am-f">frontière</span>' : ''}
          ${p.aide ? `<p>${esc(p.aide)}</p>` : ''}
        </div>
        ${pastille(p.ligne)}
      </div>
      <div class="am-p-b">
        ${Object.entries(ETATS_AMO).map(([cle, e]) => `
          <button type="button" class="am-b am-b-${cle} ${p.ligne?.etat === cle ? 'on' : ''}"
                  data-etat="${cle}" title="${esc(e.aide)}">${esc(e.mot)}</button>`).join('')}
        ${p.ligne ? '<button type="button" class="am-b am-b-annule" data-annule>Remettre à faire</button>' : ''}
      </div>
      ${p.ligne ? `
        <div class="am-p-d">
          <label class="am-champ">
            <span>Le ${jour(p.ligne.fait_le)}${auteur ? ' · ' + esc(auteur.full_name) : ''}</span>
            <input type="date" data-date value="${esc(p.ligne.fait_le || '')}">
          </label>
          <label class="am-champ est-large">
            <span>Note</span>
            <textarea data-note rows="2"
              placeholder="${p.frontiere
                ? 'Ce qui a été dit au client, et par quel écrit'
                : 'Précision utile plus tard'}">${esc(p.ligne.note || '')}</textarea>
          </label>
        </div>` : ''}
    </div>`;
}

function vueMission(deal) {
  const b = bilanAmo(deal.id);
  const f = frontiereDe(deal.id);
  const phases = phasesAvecPoints(deal.id);
  const courante = phases.find(p => p.num === etat.phase) || phases[0];

  return `
    <div class="cl-releve">
      ${bandeau(deal, b, f)}
      ${gardeFrontiere(f)}
      <div class="cl-plan">
      ${sommairePhases(phases, courante)}
      <div class="cl-colonne">

      <section class="am-sec">
        <div class="am-sec-h">
          <div>
            <h3>${courante.num}. ${esc(courante.label)}</h3>
            <p>${esc(courante.contenu)}</p>
          </div>
          <span class="am-poids" title="Part de la mission, selon le manuel">${courante.poids}<em>%</em></span>
        </div>
        <div class="am-points">${courante.points.map(unPoint).join('')}</div>
      </section>

      ${blocJalons(deal)}
      ${barreBasse(deal, b, courante, phases)}
      </div>
      </div>
    </div>`;
}

// ⚠ LA BARRE BASSE EST CELLE DE L'AUTRE CHECK-LIST : elle colle au bas de la
// fenêtre, dit où l'on en est, mène à la phase suivante et au rapport. C'est
// le geste qui manquait ici — on finissait une phase et il fallait remonter
// au sommaire pour passer à la suivante.
function barreBasse(deal, b, courante, phases) {
  const suivante = phases.find(p => p.num > courante.num && !p.complete)
    || phases.find(p => p.num === courante.num + 1);
  const tout = b.reste === 0;
  return `
    <div class="cl-barre">
      <span class="cl-barre-etat">
        Phase ${courante.num} · <b>${courante.traites}/${courante.attendus}</b> traités ·
        <b>${b.reste}</b> point${b.reste > 1 ? 's' : ''} restant${b.reste > 1 ? 's' : ''} sur la mission
      </span>
      ${suivante ? `<button type="button" class="btn ghost" data-suivante="${suivante.num}">Phase suivante →</button>` : ''}
      ${menuLivrables(deal, tout)}
    </div>`;
}

// ⚠ PLUSIEURS LIVRABLES, PAS UN (09/12/2026, Élodie : « quand on clique sur
// rédiger le rapport je voudrais une liste déroulante avec les 3 livrables »).
// Le bouton menait au seul rapport de suivi ; les autres livrables ne
// s'atteignaient que par le menu de gauche, où il fallait rechercher sa
// mission à la main alors qu'on en sortait.
//
// Ils étaient trois ; le compte rendu de visite a été retiré le 11/12/2026.
// Le menu lit `LIVRABLES_AMO` et n'a donc rien eu à changer — c'est
// exactement pourquoi la liste est nommée à un seul endroit.
//
// ⚠ LE MENU S'OUVRE VERS LE HAUT : la barre est collée au bas de la fenêtre,
// un menu vers le bas sortirait de l'écran. `bottom: calc(100% + 8px)`, pas
// `top` — c'est l'inverse du menu de compte, qui pend d'une barre de titre.
function menuLivrables(deal, tout) {
  return `
    <div class="cl-livrables${etat.menuLivrables ? ' est-ouvert' : ''}">
      <button type="button" class="btn${tout ? ' green' : ''}" data-livrables="1"
        aria-expanded="${etat.menuLivrables ? 'true' : 'false'}">Rédiger un livrable ▴</button>
      ${etat.menuLivrables ? `
        <div class="cl-livrables-menu">
          ${LIVRABLES_AMO.map(l => `
            <a class="cl-livrable" href="${l.hash(deal.id)}">
              <i aria-hidden="true">${l.icone}</i>
              <span><b>${esc(l.titre)}</b>${esc(l.aide)}</span>
            </a>`).join('')}
        </div>` : ''}
    </div>`;
}

// ⚠ LE MENU SE FERME DE LUI-MÊME, et les deux écouteurs sont posés UNE FOIS
// sur le document, pas à chaque rendu : `dessine` repeint la barre à chaque
// coche, et des écouteurs reposés à chaque fois s'empileraient sans jamais
// être retirés. Le garde `etat.menuLivrables` évite de redessiner l'écran
// entier au moindre clic.
let fermetureLiee = false;
function lierFermeture(dessine) {
  if (fermetureLiee) return;
  fermetureLiee = true;
  document.addEventListener('click', (e) => {
    if (!etat.menuLivrables) return;
    if (e.target.closest('.cl-livrables')) return;
    etat.menuLivrables = false; dessine();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !etat.menuLivrables) return;
    etat.menuLivrables = false; dessine();
  });
}

// ⚠ CE QUI NE PEUT SE FAIRE QU'APRÈS LE RENDU, repris tel quel de la
// check-list d'expertise : une transition CSS ne s'anime pas sur un élément
// qui vient de naître. L'anneau part de sa valeur précédente et monte ; les
// compteurs qui ont bougé battent une fois.
let compteAvant = null;
function apresRendu(root) {
  const anneau = root.querySelector('[data-anneau]');
  if (anneau) {
    const cible = anneau.dataset.anneau;
    requestAnimationFrame(() => { anneau.style.strokeDashoffset = cible; });
  }
  const bandeauEl = root.querySelector('[data-mission]');
  if (bandeauEl) {
    const neuf = {};
    root.querySelectorAll('[data-cpt]').forEach(el => { neuf[el.dataset.cpt] = el.dataset.n; });
    // Le battement ne vaut que pour LA MÊME mission : en ouvrant une autre,
    // tous les chiffres changent et tout se mettrait à battre.
    if (compteAvant && compteAvant.id === bandeauEl.dataset.mission) {
      for (const cle of Object.keys(neuf)) {
        if (compteAvant.n[cle] === undefined || compteAvant.n[cle] === neuf[cle]) continue;
        const el = root.querySelector(`[data-cpt="${cle}"]`);
        el.classList.add('pulse');
        setTimeout(() => el.classList.remove('pulse'), 260);
      }
    }
    compteAvant = { id: bandeauEl.dataset.mission, n: neuf };
  }
  // La part qui vient d'être peinte devient le point de départ de la suivante.
  if (anneau) etat.partVue = Number(anneau.dataset.part) || 0;
}

// ------------------------------------------------------------------ l'écran

export const btpAmoChecklistPage = {
  title: () => 'BTP Expertise — Check-list AMO',

  render(root) {
    if (guard(root)) return {};
    const coquille = poserEspace(root);
    Object.assign(etat, lireAdresse());
    const q = (s) => [...root.querySelectorAll(s)];

    function dessine() {
      ecrireAdresse(etat);
      const deal = etat.ouvert ? db.byId('deals', etat.ouvert) : null;

      if (etat.ouvert && !deal) {
        // Une mission qui n'existe pas ramène à la liste : un écran vide se lit
        // comme une panne.
        etat.ouvert = null;
        toast('Cette mission n’existe pas ou ne vous est pas accessible', 'warn');
        return dessine();
      }

      root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Check-list AMO',
        deal ? vueMission(deal) : vueListe());

      if (!deal) {
        q('[data-ouvrir]').forEach(c => {
          const aller = () => { etat.ouvert = c.dataset.ouvrir; etat.phase = 1; dessine(); };
          c.onclick = aller;
          c.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aller(); } };
        });
        return;
      }

      q('[data-liste]').forEach(b => b.onclick = () => { etat.ouvert = null; dessine(); });
      q('[data-phase]').forEach(b => b.onclick = () => {
        // Choisir une phase referme le repli du téléphone : sinon il faudrait
        // deux gestes pour un.
        etat.phase = Number(b.dataset.phase); etat.somOuvert = false; dessine();
      });
      q('[data-repli]').forEach(b => b.onclick = () => {
        etat.somOuvert = !etat.somOuvert; dessine();
      });
      q('[data-suivante]').forEach(b => b.onclick = () => {
        etat.phase = Number(b.dataset.suivante); etat.somOuvert = false; dessine();
      });
      q('[data-livrables]').forEach(b => b.onclick = (e) => {
        e.stopPropagation();
        etat.menuLivrables = !etat.menuLivrables; dessine();
      });
      apresRendu(root);
      lierFermeture(dessine);

      q('.am-p').forEach(bloc => {
        const id = Number(bloc.dataset.point);
        const ligne = suiviDe(deal.id).find(s => s.point_id === id) || null;

        bloc.querySelectorAll('[data-etat]').forEach(b => b.onclick = async () => {
          try {
            await noterPoint(deal.id, id, { etat: b.dataset.etat });
            dessine();
          } catch (e) {
            // ⚠ « relation … does not exist » ne dit rien à qui ouvre l'écran :
            // la table arrive par une migration, et tant qu'elle n'est pas
            // passée seul ce bouton échoue.
            const brut = String(e.message || '');
            toast(/does not exist|schema cache/i.test(brut)
              ? "La check-list AMO n'est pas encore installée sur cet espace. Prévenez Mickael : la mise à jour de la base n'est pas passée."
              : brut, 'err');
          }
        });

        bloc.querySelector('[data-annule]')?.addEventListener('click', async () => {
          if (!ligne) return;
          if (!await confirmer('Remettre ce point « à faire » ? La date et la note seront perdues.')) return;
          try { await effacerPoint(ligne.id); dessine(); }
          catch (e) { toast(e.message, 'err'); }
        });

        // ⚠ AU `change`, JAMAIS À LA FRAPPE : réécrire l'écran à chaque
        // caractère ferait perdre le curseur au milieu d'une phrase.
        bloc.querySelector('[data-date]')?.addEventListener('change', async (e) => {
          try { await noterPoint(deal.id, id, { fait_le: e.target.value || null }); dessine(); }
          catch (err) { toast(err.message, 'err'); }
        });
        bloc.querySelector('[data-note]')?.addEventListener('change', async (e) => {
          try { await noterPoint(deal.id, id, { note: e.target.value.trim() || null }); }
          catch (err) { toast(err.message, 'err'); }
        });
      });
    }

    dessine();
    return { destroy: coquille.retirer };
  },
};
