// Le rapport d'assistance à la réception — BTP Expertise.
//
// Dernier des livrables AMO, après le rapport de suivi
// (`#/btp/amo-rapport`). Le compte rendu de visite, qui venait entre les deux,
// a été retiré le 11/12/2026.
//
// ⚠ CE N'EST PAS LE PROCÈS-VERBAL DE RÉCEPTION, et l'écran comme le document
// le disent noir sur blanc. Le PV se signe entre le maître d'ouvrage et
// l'entreprise, et c'est le maître d'ouvrage qui PRONONCE la réception. Le
// cabinet l'assiste : il relève, il conseille, il dit ce qu'il faudra
// surveiller. Laisser l'écran parler de « décision » aurait fait franchir au
// cabinet la frontière que tout son référentiel protège — et cette
// frontière-là, franchie, fait basculer la mission dans la responsabilité
// décennale du constructeur (`FRONTIERE_AMO`, `schema.js`).
//
// ⚠ LES RÉSERVES REPRENNENT LE GABARIT DES OBSERVATIONS DE VISITE (`.ov-*`),
// parce que c'est le même geste sur le terrain : une ligne, un lot, une photo,
// la suivante. Ce qui change est ce qui vient APRÈS — une réserve se lève, et
// l'écran la suit jusque-là.
import { db } from '../data/db.js';
import { scope } from '../data/scope.js';
import { esc, toast, openModal, confirm as confirmer } from '../ui.js';
import { poserEspace } from './espace.js';
import { cadreDocBtp as cadre, HASH_MISSIONS as HASH_MISSIONS_BTP, garderRetour } from './btp.js';
import { LOGO, CABINET_PIED } from './btp-fiche.js';
import { missionsAmo } from '../data/btp-amo-suivi.js';
import { informationsAmo } from '../data/btp-amo-rapport.js';
import {
  SEAU_RECEPTIONS_AMO, AVIS_RECEPTION, ORDRE_AVIS, NATURES_RESERVE,
  receptionsAmo, receptionAmo, creerReceptionAmo, majReceptionAmo,
  reservesDe, ajouterReserve, majReserve, supprimerReserve, deplacerReserve,
  leverReserve, deposerPhotoReception, bilanReception, etatReceptionsAmo,
  echeanceDe,
} from '../data/btp-amo-reception.js';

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

const num = (n) => String(n).padStart(2, '0');
const aujourdhui = () => new Date().toISOString().slice(0, 10);

// ⚠ LE NUMÉRO D'UNE RÉSERVE EST SA PLACE PARMI LES RÉSERVES, pas son rang
// dans la liste. Les deux divergent dès qu'une ligne est basculée en « à
// surveiller » : les réserves sortiraient alors numérotées 01, 03, 04, et un
// procès-verbal ne se signe pas avec un trou dans sa numérotation. Un point à
// surveiller, lui, n'est pas numéroté du tout : il n'est pas inscrit au PV, et
// un « 04 » au milieu des réserves se lirait comme une quatrième réserve.
// `rang` reste ce qu'il est — l'ordre d'affichage, et rien d'autre.
function numeroPv(ligne, toutes) {
  if (ligne.nature !== 'reserve') return null;
  const i = toutes.filter(x => x.nature === 'reserve').findIndex(x => x.id === ligne.id);
  return i < 0 ? null : i + 1;
}
const marqueur = (n) => (n ? num(n) : '•');

const lireAdresse = () => {
  const p = new URLSearchParams(location.hash.split('?')[1] || '');
  return {
    mission: p.get('mission') || null,
    ouvert: p.get('reception') || null,
    neuf: p.get('neuf') === '1',
    railOuvert: false,
  };
};

function ecrireAdresse(etat) {
  const p = new URLSearchParams();
  if (etat.ouvert) p.set('reception', etat.ouvert);
  else if (etat.mission) p.set('mission', etat.mission);
  // Le retour vers la fiche projet survit au redessin (voir `btp.js`).
  garderRetour(p);
  const q = p.toString();
  const neuve = '#/btp/amo-reception' + (q ? '?' + q : '');
  if (location.hash !== neuve) history.replaceState(null, '', neuve);
}

const etat = { ...lireAdresse() };

const nomDe = (deal) => informationsAmo(deal).maitreOuvrage || deal.title || 'Sans nom';

// ⚠ UNE TABLE ABSENTE NE DOIT PAS PARLER EN SQL : « relation does not
// exist » ne dit rien à qui ouvre l'écran. La table s'installe par une
// migration, et tant qu'elle n'est pas passée le reste du CRM fonctionne :
// seule la création d'une réception échoue. UN SEUL LIBELLÉ POUR LES DEUX
// CHEMINS — le bouton et l'arrivée par le livrable : même cause, même phrase.
const messageReceptionAmo = (err) => {
  const brut = String((err && err.message) || '');
  return /does not exist|schema cache/i.test(brut)
    ? "L'assistance à la réception n'est pas encore installée sur cet espace. Prévenez Mickael : la mise à jour de la base n'est pas passée."
    : (brut || "La réception n'a pas pu être ouverte.");
};

// Le temps de l'aller-retour. Sans elle la page reste blanche, et un écran
// vide se lit comme une panne.
const vueOuvertureReception = (deal) => `
  <div class="card">
    <div class="card-head"><h2>Assistance à la réception</h2></div>
    <div class="empty" style="padding:26px 4px">Ouverture d'une réception pour
      <b>${esc(nomDe(deal))}</b>…</div>
  </div>`;

const titreReception = (r) => [
  r.lot ? `Réception du lot ${r.lot}` : 'Réception des travaux',
].join('');

// ------------------------------------------------------ la liste des missions

function vueListe() {
  const liste = missionsAmo();
  if (!liste.length) {
    return `<div class="card"><div class="card-head"><h2>Assistance à la réception</h2></div>
      <div class="empty">Aucune mission AMO pour l'instant.</div></div>`;
  }

  const carte = (d) => {
    const e = etatReceptionsAmo(d.id);
    const i = informationsAmo(d);
    const nom = nomDe(d);
    const lieu = i.bien && i.bien !== nom ? i.bien : '';
    return `
      <article class="am-carte" data-ouvrir="${esc(d.id)}" tabindex="0" role="button">
        <div class="am-carte-h">
          <div><b>${esc(nom)}</b>${lieu ? `<span>${esc(lieu)}</span>` : ''}</div>
          <span class="am-part">${e.receptions}<em>réception${e.receptions > 1 ? 's' : ''}</em></span>
        </div>
        <div class="am-carte-c">
          <span class="${e.derniere ? '' : 'est-terne'}"><em>Dernière</em>${e.derniere
            ? jour(e.derniere.date_reception) : 'aucune'}</span>
          ${e.restantes ? `<span><em>Réserves ouvertes</em>${e.restantes}</span>` : ''}
          ${e.enRetard ? `<span class="est-alerte"><em>En retard</em>${e.enRetard}</span>` : ''}
          ${e.brouillons ? `<span class="est-alerte"><em>Brouillon${e.brouillons > 1 ? 's' : ''}</em>${e.brouillons}</span>` : ''}
        </div>
      </article>`;
  };

  return `
    <div class="card">
      <div class="card-head"><h2>Assistance à la réception</h2>
        <span class="muted small">${liste.length} mission${liste.length > 1 ? 's' : ''}</span></div>
      <p class="am-intro">Ce que le cabinet remet au maître d'ouvrage le jour de la
        réception&nbsp;: ce qui a été relevé, l'avis du cabinet, les réserves à
        inscrire au procès-verbal et ce qu'il faudra surveiller ensuite.
        <b>Le procès-verbal, lui, se signe entre le maître d'ouvrage et
        l'entreprise</b> — ce document ne le remplace pas.</p>
      <div class="am-liste">${liste.map(carte).join('')}</div>
    </div>`;
}

// -------------------------------------------- les réceptions d'une mission

function vueMission(deal) {
  const l = receptionsAmo(deal.id);
  const i = informationsAmo(deal);
  const ligne = (r) => {
    const b = bilanReception(r.id);
    return `
      <article class="vi-l" data-reception="${esc(r.id)}" tabindex="0" role="button">
        <span class="vi-d"><b>${esc(jour(r.date_reception))}</b></span>
        <div class="vi-t">
          <b>${esc(titreReception(r))}</b>
          <span>${esc(AVIS_RECEPTION[r.avis]?.court || '—')}${r.participants
            ? ' · ' + esc(r.participants) : ''}</span>
        </div>
        <div class="vi-c">
          <span><em>Réserves</em>${b.reserves}</span>
          ${b.reserves ? `<span${b.restantes ? '' : ' class="est-faite"'}><em>Levées</em>${b.levees}/${b.reserves}</span>` : ''}
          ${b.enRetard ? `<span class="est-alerte"><em>En retard</em>${b.enRetard}</span>` : ''}
        </div>
        <span class="vi-e ${r.statut === 'finalise' ? 'est-fini' : ''}">${r.statut === 'finalise'
          ? 'Finalisé' : 'Brouillon'}</span>
      </article>`;
  };

  return `
    <div class="card">
      <div class="card-head">
        <h2>${esc(nomDe(deal))}</h2>
        <button type="button" class="btn ghost sm" data-liste>Toutes les missions</button>
      </div>
      ${i.bien ? `<p class="muted small" style="margin:-4px 0 14px">${esc(i.bien)}</p>` : ''}
      ${l.length
        ? `<div class="vi-liste">${l.map(ligne).join('')}</div>`
        : `<div class="empty">Aucune réception sur cette mission.<br>
             <span class="small muted">La réception peut être prononcée lot par lot&nbsp;:
             on en ouvre une par lot reçu.</span></div>`}
      <div class="form-actions" style="justify-content:flex-start;margin-top:14px">
        <a class="btn ghost" href="#/btp/amo-checklist?mission=${esc(deal.id)}">Ouvrir la check-list</a>
        <button type="button" class="btn primary" data-nouvelle>Nouvelle réception</button>
      </div>
    </div>`;
}

// --------------------------------------------------------- une réception

const SECTIONS_R = [
  { cle: 'infos', titre: 'La réception',
    ecrit: (c) => !!(c.r.date_reception && String(c.r.participants || '').trim()) },
  { cle: 'avis', titre: 'L’avis du cabinet',
    ecrit: (c) => !!(c.r.avis && String(c.r.objet || '').trim()) },
  { cle: 'reserves', titre: 'Réserves et points à surveiller',
    // ⚠ UNE RÉCEPTION SANS RÉSERVE EST COMPLÈTE : c'est même le meilleur cas.
    // Exiger une ligne aurait poussé à en inventer une pour passer au vert. Mais
    // dès qu'il Y A des lignes, elles doivent être nommées — l'avis « sans
    // réserve » ne rend pas complète une liste de lignes vides.
    ecrit: (c) => (c.res.length
      ? c.res.every(x => String(x.libelle || '').trim())
      : c.r.avis === 'sans_reserve') },
  { cle: 'suite', titre: 'Conclusions et suite',
    ecrit: (c) => !!String(c.r.conclusions || '').trim() },
];

const partSection = (s, ctx) => {
  if (s.cle !== 'reserves') return s.ecrit(ctx) ? 1 : 0;
  if (!ctx.res.length) return ctx.r.avis === 'sans_reserve' ? 1 : 0;
  return ctx.res.filter(x => String(x.libelle || '').trim()).length / ctx.res.length;
};

const CIRC_MINI = 2 * Math.PI * 11;

function rail(ctx) {
  const reste = SECTIONS_R.filter(s => partSection(s, ctx) < 1).length;
  const fini = ctx.r.statut === 'finalise';
  return `
    <nav class="rp-rail${etat.railOuvert ? '' : ' est-ferme'}">
      <h3>Les quatre sections</h3>
      <button type="button" class="rp-repli" data-repli="1"
              aria-expanded="${etat.railOuvert ? 'true' : 'false'}">
        <span class="rp-repli-t">Aller à une section</span>
        <span class="rp-repli-v">${etat.railOuvert ? 'replier ▴' : 'tout voir ▾'}</span>
      </button>
      <div class="rp-etapes">
        ${SECTIONS_R.map((s, i) => {
          const part = partSection(s, ctx);
          return `
          <button type="button" class="rp-etape ${part === 1 ? 'est-faite' : ''}"
                  data-aller="rp-s-${s.cle}">
            <span class="rp-etape-n">
              <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
                <circle class="piste" cx="13" cy="13" r="11"></circle>
                <circle class="trait" cx="13" cy="13" r="11"
                  style="stroke-dasharray:${CIRC_MINI};stroke-dashoffset:${CIRC_MINI * (1 - part)}"></circle>
              </svg><em>${part === 1 ? '✓' : i + 1}</em></span>
            <span class="rp-etape-t">${esc(s.titre)}</span>
          </button>`;
        }).join('')}
      </div>
      <div class="rp-reste ${reste ? '' : 'est-complet'}">
        <b>${reste}</b> ${reste
          ? `section${reste > 1 ? 's' : ''} à compléter avant de remettre le rapport`
          : 'section à compléter : le rapport peut être remis'}
      </div>
      <button type="button" class="btn ${fini ? 'ghost' : 'green'}" data-statut>${fini
        ? 'Repasser en brouillon' : 'Marquer comme finalisé'}</button>
    </nav>`;
}

const CIRC_ANNEAU = 2 * Math.PI * 45;
const offsetAnneau = (part) => CIRC_ANNEAU * (1 - Math.min(1, Math.max(0, part)));
let partVue = 0;

function bandeau(ctx) {
  const b = bilanReception(ctx.r.id);
  const faites = SECTIONS_R.filter(s => partSection(s, ctx) === 1).length;
  const part = faites / SECTIONS_R.length;
  const avis = AVIS_RECEPTION[ctx.r.avis] || AVIS_RECEPTION.avec_reserves;
  return `
    <div class="rp-tete" data-reception="${esc(ctx.r.id)}">
      <span class="rp-halo rp-halo-1"></span><span class="rp-halo rp-halo-2"></span>
      <div class="rp-tete-corps">
        <div class="rp-tete-t">
          <button type="button" class="rp-retour" data-retour>Toutes les réceptions</button>
          <p class="rp-sur">Assistance à la réception · ${esc(avis.court)}</p>
          <h2>${esc(ctx.t.maitreOuvrage || 'Assistance à la réception')}</h2>
          <p class="rp-tete-lieu">${esc(ctx.t.bien || 'Adresse non renseignée')}
            <span>·</span> ${esc(titreReception(ctx.r).toLowerCase())} du ${esc(jour(ctx.r.date_reception))}</p>
        </div>
        <div class="rp-anneau">
          <svg width="104" height="104" viewBox="0 0 104 104" aria-hidden="true">
            <circle class="piste" cx="52" cy="52" r="45"></circle>
            <circle class="trait" cx="52" cy="52" r="45" data-anneau="${offsetAnneau(part)}"
              data-part="${part}"
              style="stroke-dasharray:${CIRC_ANNEAU};stroke-dashoffset:${offsetAnneau(partVue)}"></circle>
          </svg>
          <b>${faites}/${SECTIONS_R.length}<span>sections</span></b>
        </div>
      </div>
      <div class="rp-tete-c">
        <span class="rp-cpt"><b>${b.reserves}</b> réserve${b.reserves > 1 ? 's' : ''}</span>
        ${b.reserves ? `<span class="rp-cpt"><b>${b.levees}</b> levée${b.levees > 1 ? 's' : ''}</span>` : ''}
        ${b.enRetard ? `<span class="rp-cpt est-alerte"><b>${b.enRetard}</b> en retard</span>` : ''}
        ${b.surveiller ? `<span class="rp-cpt"><b>${b.surveiller}</b> à surveiller</span>` : ''}
        ${ctx.r.statut === 'finalise' ? '<span class="rp-etat rp-etat-finalise">Finalisé</span>' : ''}
      </div>
    </div>`;
}

const section = (i, cle, titre, aide, corps, ctx) => {
  const part = partSection(SECTIONS_R[i - 1], ctx);
  return `
  <section class="rp-sec" id="rp-s-${cle}">
    <div class="rp-sec-h">
      <span class="rp-sec-n">${i}</span>
      <h3>${esc(titre)}</h3>
      <span class="rp-sec-etiq ${part === 1 ? 'est-faite' : ''}">${part === 1 ? 'complète' : 'à compléter'}</span>
    </div>
    ${aide ? `<p class="rp-sec-aide">${esc(aide)}</p>` : ''}
    ${corps}
  </section>`;
};

// 1. La réception elle-même.
function secInfos(ctx) {
  const i = ctx.t;
  return section(1, 'infos', 'La réception',
    'La date, le lot reçu s’il y en a un, et qui était présent.', `
    <div class="rp-grille">
      <label class="rp-champ">
        <span>Date de la réception</span>
        <input type="date" data-champ="date_reception" value="${esc(ctx.r.date_reception || '')}">
      </label>
      <label class="rp-champ">
        <span>Lot reçu <em>vide = réception générale</em></span>
        <input type="text" data-champ="lot" value="${esc(ctx.r.lot || '')}"
               placeholder="Ex. : façade — ou rien">
      </label>
      <label class="rp-champ est-large">
        <span>Présents <em>sur place</em></span>
        <input type="text" data-champ="participants" value="${esc(ctx.r.participants || '')}"
               placeholder="Ex. : M. Alvarez (maître d’ouvrage), Sud Façades (M. Riva), BTP Expertise">
      </label>
    </div>
    <div class="rp-coord">
      <span><em>Chantier</em>${esc(i.bien || '—')}</span>
      <span><em>Maître d’ouvrage</em>${esc(i.maitreOuvrage || '—')}</span>
      <span><em>Intervenant</em>${esc(i.intervenant || '—')}</span>
    </div>
    <p class="rp-source">Tout vient de la fiche projet.
      <button type="button" class="rp-lien" data-fiche-projet>Ouvrir la fiche projet</button></p>`, ctx);
}

// 2. L'avis. ⚠ LE PAVÉ QUI SUIT N'EST PAS UNE PRÉCAUTION DE STYLE : il est la
// raison d'être de l'écran. Un rapport de cabinet qui aurait l'air de
// prononcer la réception ferait franchir la frontière avec la maîtrise
// d'œuvre, et le même pavé est repris sur le document remis.
function secAvis(ctx) {
  const choix = (cle) => {
    const a = AVIS_RECEPTION[cle];
    const on = (ctx.r.avis || 'avec_reserves') === cle;
    return `
      <button type="button" class="av-opt est-${a.ton}${on ? ' on' : ''}" data-avis="${cle}"
              aria-pressed="${on ? 'true' : 'false'}">
        <b>${esc(a.mot)}</b>
        <span>${esc(a.aide)}</span>
      </button>`;
  };
  return section(2, 'avis', 'L’avis du cabinet',
    'Ce que le cabinet conseille au maître d’ouvrage.', `
    <div class="av-choix">${ORDRE_AVIS.map(choix).join('')}</div>
    <div class="av-garde">
      <b>Le cabinet ne prononce pas la réception.</b>
      <p>Elle appartient au maître d’ouvrage, et le procès-verbal se signe entre
        lui et l’entreprise. Ce rapport l’éclaire&nbsp;: il relève, il conseille,
        il dit ce qu’il faudra surveiller.</p>
    </div>
    <label class="rp-bloc">
      <span>Ce qui a été fait ce jour-là</span>
      <textarea data-champ="objet" rows="3"
        placeholder="Ex. : visite de réception du lot façade, ouvrage par ouvrage, en présence de l’entreprise. Les reprises demandées le 05/11 ont été vérifiées.">${esc(ctx.r.objet || '')}</textarea>
    </label>`, ctx);
}

// 3. Les réserves.
function uneReserve(r, rang, total, reception, toutes) {
  const ech = echeanceDe(r, reception);
  const retard = !r.levee && r.nature === 'reserve' && ech && ech < aujourdhui();
  const classes = ['ov'];
  if (r.nature === 'reserve' && !r.levee) classes.push('est-vigilance');
  if (r.levee) classes.push('est-levee');
  if (retard) classes.push('est-retard');
  return `
    <article class="${classes.join(' ')}" data-reserve="${esc(r.id)}">
      <div class="ov-h">
        <span class="ov-n${r.nature === 'reserve' ? '' : ' est-puce'}"
              title="${r.nature === 'reserve' ? 'Num\u00e9ro au proc\u00e8s-verbal' : 'Point \u00e0 surveiller : pas de num\u00e9ro au PV'}">${marqueur(numeroPv(r, toutes))}</span>
        <input type="text" class="ov-lib" data-res-champ="libelle" value="${esc(r.libelle || '')}"
               placeholder="La réserve en une ligne">
        <div class="ov-outils">
          <button type="button" class="ov-b" data-monter ${rang === 0 ? 'disabled' : ''} title="Monter">▴</button>
          <button type="button" class="ov-b" data-descendre ${rang === total - 1 ? 'disabled' : ''} title="Descendre">▾</button>
          <button type="button" class="ov-b est-suppr" data-supprimer title="Retirer">×</button>
        </div>
      </div>
      <div class="ov-c">
        <div class="ov-txt">
          <div class="rp-grille">
            <label class="rp-champ">
              <span>Lot</span>
              <input type="text" data-res-champ="lot" value="${esc(r.lot || '')}"
                     placeholder="Ex. : plomberie">
            </label>
            <label class="rp-champ">
              <span>Localisation</span>
              <input type="text" data-res-champ="localisation" value="${esc(r.localisation || '')}"
                     placeholder="Ex. : salle de bains, étage">
            </label>
            <label class="rp-champ">
              <span>Nature</span>
              <select data-res-nature>
                ${Object.entries(NATURES_RESERVE).map(([k, v]) =>
                  `<option value="${k}"${r.nature === k ? ' selected' : ''}>${esc(v.mot)}</option>`).join('')}
              </select>
            </label>
            <label class="rp-champ">
              <span>Délai propre <em>si différent</em></span>
              <input type="date" data-res-champ="delai" value="${esc(r.delai || '')}">
            </label>
          </div>
          <label class="rp-bloc">
            <span>Description</span>
            <textarea data-res-champ="description" rows="2"
              placeholder="Ce qui est constaté, où exactement, et ce qui est attendu">${esc(r.description || '')}</textarea>
          </label>
          ${r.nature === 'reserve' ? `
            <div class="ov-levee">
              <label class="ov-bascule">
                <input type="checkbox" data-res-levee ${r.levee ? 'checked' : ''}>
                <span>${r.levee
                  ? `Levée le ${esc(jour(r.date_levee) || '—')}`
                  : 'Non levée'}</span>
              </label>
              ${/* ⚠ PAS D'ÉCHÉANCE SUR UNE RÉSERVE DÉJÀ LEVÉE : « levée le 04,
                    à lever avant le 07 » met deux dates côte à côte dont une
                    seule compte encore, et c'est la première. */ ''}
              ${ech && !r.levee ? `<span class="ov-ech${retard ? ' est-retard' : ''}">${retard
                ? 'Échéance dépassée le ' : 'À lever avant le '}${esc(jour(ech))}</span>` : ''}
            </div>` : `
            <p class="ov-note">Un point à surveiller ne bloque pas la réception&nbsp;:
              il accompagne l’année de parfait achèvement.</p>`}
        </div>
        <div class="ov-ph">
          ${(r.photos || []).map((c, i) => `
            <figure class="cl-vignette" data-photo="${esc(c)}" data-rang="${i}">
              <div class="cl-vignette-img">Chargement…</div>
              <button type="button" class="cl-retirer" data-retirer="${i}" title="Retirer cette photo">×</button>
            </figure>`).join('')}
          <label class="cl-ajout" title="Ajouter une photo">
            <span aria-hidden="true">+</span>
            <input type="file" accept="image/*" capture="environment" multiple hidden data-ajout>
          </label>
        </div>
      </div>
    </article>`;
}

function secReserves(ctx) {
  const b = bilanReception(ctx.r.id);
  return section(3, 'reserves', 'Réserves et points à surveiller',
    'Les réserves sont numérotées dans l’ordre où elles seront inscrites au procès-verbal. Un point à surveiller n’y figure pas, et n’a donc pas de numéro.',
    `${ctx.res.length
      ? `<div class="ov-liste">${ctx.res.map((r, i) =>
          uneReserve(r, i, ctx.res.length, ctx.r, ctx.res)).join('')}</div>`
      : `<div class="empty">Aucune réserve ni point à surveiller.<br>
           <span class="small muted">${ctx.r.avis === 'sans_reserve'
             ? 'C’est cohérent avec l’avis « sans réserve ».'
             : 'Une réception sans réserve est le meilleur cas — pensez alors à passer l’avis en « sans réserve ».'}</span></div>`}
     ${b.reserves ? `<p class="rp-source">${b.levees} réserve${b.levees > 1 ? 's' : ''}
       levée${b.levees > 1 ? 's' : ''} sur ${b.reserves}${b.enRetard
         ? ` · <b class="est-alerte">${b.enRetard} hors délai</b>` : ''}</p>` : ''}
     <div class="form-actions" style="justify-content:flex-start">
       <button type="button" class="btn" data-ajouter-res>Ajouter une réserve</button>
     </div>`, ctx);
}

// 4. Conclusions, délais, signature.
const secSuite = (ctx) => section(4, 'suite', 'Conclusions et suite',
  'Le délai de levée, le départ de la garantie de parfait achèvement, et la signature.', `
  <label class="rp-bloc">
    <span>Conclusions</span>
    <textarea data-champ="conclusions" rows="4"
      placeholder="Ex. : l’ouvrage est en état d’être reçu. Le cabinet conseille de prononcer la réception en inscrivant les réserves ci-dessus au procès-verbal.">${esc(ctx.r.conclusions || '')}</textarea>
  </label>
  <div class="rp-grille">
    <label class="rp-champ">
      <span>Délai de levée des réserves</span>
      <input type="date" data-champ="delai_levee" value="${esc(ctx.r.delai_levee || '')}">
    </label>
    <label class="rp-champ">
      <span>Départ de la garantie de parfait achèvement</span>
      <input type="date" data-champ="depart_gpa" value="${esc(ctx.r.depart_gpa || '')}">
    </label>
  </div>
  <div class="rp-grille">
    <label class="rp-champ">
      <span>Lieu</span>
      <input type="text" data-champ="lieu_signature" value="${esc(ctx.r.lieu_signature || '')}"
             placeholder="Ville de signature">
    </label>
    <label class="rp-champ">
      <span>Date</span>
      <input type="date" data-champ="date_signature" value="${esc(ctx.r.date_signature || '')}">
    </label>
  </div>`, ctx);

function barreBasse(ctx) {
  return `
    <div class="rp-barre">
      <span class="rp-barre-etat">${ctx.r.statut === 'finalise'
        ? 'Rapport <b>finalisé</b>' : 'Brouillon <b>enregistré</b>'} · ${esc(titreReception(ctx.r).toLowerCase())} du ${esc(jour(ctx.r.date_reception))}</span>
      <a class="btn ghost" href="#/btp/amo-checklist?mission=${esc(ctx.deal.id)}">Ouvrir la check-list</a>
      <button type="button" class="btn" data-apercu>Aperçu du document</button>
    </div>`;
}

function apresRendu(root) {
  const anneau = root.querySelector('[data-anneau]');
  if (!anneau) return;
  const cible = anneau.dataset.anneau;
  requestAnimationFrame(() => { anneau.style.strokeDashoffset = cible; });
  partVue = Number(anneau.dataset.part) || 0;
}

// ------------------------------------------------------------ le document

function documentHtml(ctx) {
  const t = ctx.t, r = ctx.r;
  const b = bilanReception(r.id);
  const avis = AVIS_RECEPTION[r.avis] || AVIS_RECEPTION.avec_reserves;
  const reserves = ctx.res.filter(x => x.nature === 'reserve');
  const surveiller = ctx.res.filter(x => x.nature === 'surveiller');

  const lignesTexte = (s) => String(s || '').split('\n').filter(l => l.trim())
    .map(l => `<p>${esc(l)}</p>`).join('');

  const info = (label, valeur, large) => `
    <div${large ? ' class="rp-doc-large"' : ''}><dt>${esc(label)}</dt>
      <dd>${valeur ? esc(valeur) : '<span class="rp-doc-vide">—</span>'}</dd></div>`;
  const siInfo = (label, valeur, large) => valeur ? info(label, valeur, large) : '';

  const titreSec = (n, t2) => `<h2 class="rp-doc-sec"><span>${n}</span>${esc(t2)}</h2>`;

  const cases = [
    [b.reserves, b.reserves > 1 ? 'Réserves' : 'Réserve', b.reserves ? 'orange' : null],
    [b.levees, b.levees > 1 ? 'Levées' : 'Levée', null],
    [b.enRetard, 'Hors délai', 'rouge'],
    [b.surveiller, 'À surveiller', null],
  ].filter(([n]) => n > 0);

  const fiche = (o) => {
    const npv = numeroPv(o, ctx.res);
    const desc = String(o.description || '').trim();
    const ech = echeanceDe(o, r);
    const lieu = [o.lot, o.localisation].filter(Boolean).join(' · ');
    const photos = o.photos || [];
    const corps = desc || photos.length || (o.nature === 'reserve' && (ech || o.levee));
    return `
    <section class="rp-doc-f">
      <div class="rp-doc-f-h">
        <span class="rp-doc-f-n">${marqueur(npv)}</span>
        <span class="rp-doc-f-t">${esc(String(o.libelle || '').trim() || 'Réserve')}
          ${lieu ? `<em>${esc(lieu)}</em>` : ''}</span>
        ${o.nature === 'reserve' && o.levee
          ? '<span class="rp-doc-code rp-doc-code-vert">Levée</span>' : ''}
      </div>
      ${corps ? `<div class="rp-doc-f-c">
        <dl class="rp-doc-f-txt">
          ${desc ? `<dt>Constat</dt><dd>${esc(desc)}</dd>` : ''}
          ${/* ⚠ UNE ÉCHÉANCE DÉPASSÉE LE DIT : le rapport se relit des semaines
                plus tard, et « à lever avant le 03/12 » sur un document daté du
                09 laisse le lecteur faire la soustraction lui-même. */ ''}
          ${o.nature === 'reserve' ? (o.levee
            ? `<dt>Levée</dt><dd>Levée le ${esc(jour(o.date_levee) || '—')}.</dd>`
            : (ech
              ? (ech < aujourdhui()
                ? `<dt>Non levée</dt><dd>L'échéance du ${esc(jour(ech))} est dépassée.</dd>`
                : `<dt>À lever avant</dt><dd>${esc(jour(ech))}</dd>`)
              : '')) : ''}
        </dl>
        ${photos.length ? `<div class="rp-doc-f-ph">${photos.map(c => `
          <figure data-photo="${esc(c)}"><div class="rp-vign"></div></figure>`).join('')}</div>` : ''}
      </div>` : ''}
    </section>`;
  };

  return `
  <article class="rp-doc est-amo">
    <header class="rp-doc-tete">
      <img class="rp-doc-logo" src="${LOGO}" alt="BTP Expertise">
      <div class="rp-doc-ident"><b>Assistance à la réception</b>${esc(titreReception(r))} du ${esc(jour(r.date_reception))}</div>
    </header>
    <div class="rp-doc-filet"></div>

    <div class="rp-doc-titre">
      <p class="rp-doc-sur">Rapport d'assistance à la réception — mission AMO</p>
      <h1>${esc(t.maitreOuvrage || 'Assistance à la réception')}</h1>
      <p class="rp-doc-lieu">${esc([t.bien, `${titreReception(r).toLowerCase()} du ${jour(r.date_reception)}`,
        t.intervenant].filter(x => x && x !== '—').join(' · '))}</p>
    </div>

    ${/* ⚠ L'AVIS EN PREMIER, ET EN TOUTES LETTRES : c'est ce que le maître
          d'ouvrage cherche en ouvrant le document, et c'est ce qui l'engage. */ ''}
    <div class="rp-doc-retenir">
      <h3>L'avis du cabinet</h3>
      <p><b>${esc(avis.mot)}.</b> ${esc(avis.aide)}</p>
      ${cases.length ? `<div class="rp-doc-cases">
        ${cases.map(([n, mot, couleur]) => `
          <div class="rp-doc-case${couleur ? ` rp-doc-case-${couleur}` : ''}">
            <b>${n}</b><span>${esc(mot)}</span></div>`).join('')}
      </div>` : ''}
      ${/* ⚠ LA PORTÉE EST DANS LE MÊME PAVÉ QUE L'AVIS, pas dans un cadre à
            elle. Elle y garde toute sa visibilité — c'est le premier bloc du
            document — et le cadre séparé coûtait 130 px qui repoussaient la
            première réserve à la feuille suivante, puis la signature à une
            troisième (vu sur le PDF, pas déduit). */ ''}
      <p class="rp-doc-note"><b>La réception est prononcée par le maître
      d'ouvrage</b>, et le procès-verbal se signe entre lui et l'entreprise. Le
      présent rapport ne s'y substitue pas&nbsp;: il rend compte de ce que le
      cabinet a relevé au titre de son assistance, de l'avis qu'il donne et des
      points qu'il recommande de surveiller.</p>
    </div>

    ${titreSec(1, 'La réception')}
    <dl class="rp-doc-infos">
      ${info('Chantier / adresse', t.bien, true)}
      ${info('Maître d’ouvrage', t.maitreOuvrage)}
      ${info('Intervenant', t.intervenant)}
      ${info('Date de la réception', jour(r.date_reception))}
      ${siInfo('Lot reçu', r.lot)}
      ${info('Présents sur place', r.participants, true)}
    </dl>

    ${titreSec(2, 'Ce qui a été fait ce jour-là')}
    <div class="rp-doc-texte">${lignesTexte(r.objet)
      || '<p class="rp-doc-vide">Non renseigné.</p>'}</div>

    ${/* ⚠ PAS DE TABLEAU RÉCAPITULATIF SOUS LES FICHES. Il a été écrit, puis
          retiré en regardant le PDF : il redonnait les trois mêmes lignes avec
          la même échéance, juste au-dessous. Chaque fiche porte déjà son état
          — deux endroits pour la même date, c'est un de trop
          ([[feedback_chiffre_en_double_garde_fou]]). */ ''}
    ${titreSec(3, 'Réserves')}
    ${reserves.length
      ? reserves.map(fiche).join('')
      : '<p class="rp-doc-rien">Aucune réserve n\'est à inscrire au procès-verbal.</p>'}

    ${titreSec(4, 'Points à surveiller')}
    ${surveiller.length
      ? surveiller.map(fiche).join('')
      : '<p class="rp-doc-rien">Aucun point à surveiller à l\'issue de cette réception.</p>'}

    ${titreSec(5, 'Conclusions et suite')}
    <div class="rp-doc-texte">${lignesTexte(r.conclusions)
      || '<p class="rp-doc-vide">Conclusions non renseignées.</p>'}</div>
    ${/* ⚠ DEUX PHRASES PLUTÔT QU'UN TABLEAU DE DEUX LIGNES. Le pavé de
          définitions faisait 90 px pour deux dates, et il ne restait pas la
          place en bas de page : les dates ET la signature partaient seules sur
          une troisième feuille (vu sur le PDF, pas déduit). Dit en toutes
          lettres, c'est deux lignes de texte — et ça se lit mieux. */ ''}
    ${r.delai_levee || r.depart_gpa ? `
      <div class="rp-doc-limites"><b>Les dates à retenir</b>
        ${r.delai_levee ? `<p>Les réserves doivent être levées avant le
          ${esc(jour(r.delai_levee))}.</p>` : ''}
        ${r.depart_gpa ? `<p>La garantie de parfait achèvement court à compter du
          ${esc(jour(r.depart_gpa))}, pour une durée d'un an.</p>` : ''}
      </div>` : ''}

    <div class="rp-doc-signature">
      <div><span>Lieu et date</span><b>${esc([r.lieu_signature, jour(r.date_signature)]
        .filter(x => x && x !== '—').join(', ') || '—')}</b></div>
      <div><span>L'intervenant</span><b>${esc(t.intervenant || '—')}</b></div>
    </div>

    <div class="rp-doc-pied"><i></i>
      <span>${esc(CABINET_PIED.ligne1)}</span>
      <span>${esc(CABINET_PIED.ligne2)}</span></div>
  </article>`;
}

async function chargerPhotos(root, selecteurVignette) {
  const figures = [...root.querySelectorAll('figure[data-photo]')];
  await Promise.all(figures.map(async (f) => {
    const zone = f.querySelector(selecteurVignette);
    if (!zone || f.dataset.chargee) return;
    f.dataset.chargee = '1';
    const brut = f.dataset.photo;
    try {
      const url = /^(data:|https?:)/.test(brut)
        ? brut : await db.fileUrl(brut, { bucket: SEAU_RECEPTIONS_AMO });
      zone.innerHTML = `<img src="${esc(url)}" alt="Photo de réception">`;
    } catch (e) {
      zone.innerHTML = `<span class="cl-vignette-ko" title="${esc(e.message || '')}">introuvable</span>`;
    }
  }));
}

function apercu(ctx) {
  const m = openModal('Aperçu du rapport', `
    <div class="rp-apercu">${documentHtml(ctx)}</div>
    <div class="form-actions">
      <button type="button" class="btn ghost" data-close>Fermer</button>
      <button type="button" class="btn primary" id="rp-imprimer">Imprimer / PDF</button>
    </div>`, { wide: true, onOpen: (el) => chargerPhotos(el, '.rp-vign') });

  m.querySelector('#rp-imprimer').onclick = () => {
    const doc = m.querySelector('.rp-doc');
    const zone = document.getElementById('print-root')
      || Object.assign(document.createElement('div'), { id: 'print-root' });
    zone.innerHTML = '';
    zone.appendChild(doc.cloneNode(true));
    if (!zone.parentNode) document.body.appendChild(zone);

    // ⚠ LES MARGES DE LA FEUILLE SE POSENT ICI, pas dans la feuille de style :
    // le CRM déclare déjà `@page { size: A4; margin: 0 }` pour les fiches DTU,
    // et `@page` ne sait lire ni une classe ni un parent.
    const marges = document.createElement('style');
    marges.textContent = '@page { size: A4; margin: 14mm 13mm; }';
    document.head.appendChild(marges);

    document.body.classList.add('impression');
    const fini = () => {
      document.body.classList.remove('impression');
      marges.remove();
      window.removeEventListener('afterprint', fini);
    };
    window.addEventListener('afterprint', fini);
    setTimeout(() => window.print(), 60);
  };
}

// ------------------------------------------------------------------ l'écran

export const btpReceptionAmoPage = {
  title: () => 'BTP Expertise — Assistance à la réception',

  render(root) {
    if (guard(root)) return {};
    const coquille = poserEspace(root);
    Object.assign(etat, lireAdresse());

    const contexte = (r) => {
      const deal = db.byId('deals', r.deal_id) || {};
      return { r, deal, t: informationsAmo(deal), res: reservesDe(r.id) };
    };

    const q = (s) => [...root.querySelectorAll(s)];

    function dessine() {
      ecrireAdresse(etat);

      // ⚠ ARRIVÉE PAR LE MENU DES LIVRABLES : on ouvre une réception neuve au
      // lieu de la liste vide. Le marqueur ne vient QUE de ce menu — par le
      // menu de gauche, la liste s'affiche comme avant.
      //
      // ⚠ LE DRAPEAU TOMBE AVANT L'ATTENTE, jamais après : `dessine` repasse
      // pendant l'aller-retour vers la base, et un garde posé au retour
      // créerait une seconde réception. `ecrireAdresse`, juste au-dessus, a
      // déjà retiré le marqueur de l'adresse : un rechargement n'en crée pas
      // une de plus.
      if (etat.neuf) {
        etat.neuf = false;
        const cible = etat.mission ? db.byId('deals', etat.mission) : null;
        if (cible) {
          creerReceptionAmo(cible.id)
            .then((r) => { etat.ouvert = r.id; })
            .catch((err) => toast(messageReceptionAmo(err), 'err'))
            .finally(() => dessine());
          root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Assistance à la réception',
            vueOuvertureReception(cible));
          return;
        }
      }

      if (etat.ouvert) {
        const r = receptionAmo(etat.ouvert);
        if (!r) {
          etat.ouvert = null;
          toast('Cette réception n’existe pas ou ne vous est pas accessible', 'warn');
          return dessine();
        }
        const ctx = contexte(r);
        root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Assistance à la réception', `
          ${bandeau(ctx)}
          <div class="rp-corps">
            <div class="rp-plan">
              ${rail(ctx)}
              <div class="rp-secs">
                ${secInfos(ctx)}
                ${secAvis(ctx)}
                ${secReserves(ctx)}
                ${secSuite(ctx)}
              </div>
            </div>
            ${barreBasse(ctx)}
          </div>`);
        brancherReception(ctx);
        chargerPhotos(root, '.cl-vignette-img');
        apresRendu(root);
        return;
      }

      if (etat.mission) {
        const deal = db.byId('deals', etat.mission);
        if (!deal) {
          etat.mission = null;
          toast('Cette mission n’existe pas ou ne vous est pas accessible', 'warn');
          return dessine();
        }
        root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Assistance à la réception', vueMission(deal));
        brancherMission(deal);
        return;
      }

      root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Assistance à la réception', vueListe());
      q('[data-ouvrir]').forEach(c => {
        const aller = () => { etat.mission = c.dataset.ouvrir; dessine(); };
        c.onclick = aller;
        c.onkeydown = (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); aller(); }
        };
      });
    }

    function brancherMission(deal) {
      q('[data-liste]').forEach(b => b.onclick = () => { etat.mission = null; dessine(); });
      q('[data-reception]').forEach(c => {
        const aller = () => { etat.ouvert = c.dataset.reception; dessine(); };
        c.onclick = aller;
        c.onkeydown = (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); aller(); }
        };
      });
      q('[data-nouvelle]').forEach(b => b.onclick = async () => {
        b.disabled = true;
        try {
          const r = await creerReceptionAmo(deal.id);
          etat.ouvert = r.id; toast('Réception ouverte'); dessine();
        } catch (e) {
          b.disabled = false;
          toast(messageReceptionAmo(e), 'err');
        }
      });
    }

    function brancherReception(ctx) {
      const r = ctx.r;

      const enregistrer = async (champs) => {
        try { await majReceptionAmo(r.id, champs); rafraichirTete(); }
        catch (e) { toast(e.message, 'err'); }
      };

      const rafraichirTete = () => {
        const frais = contexte(receptionAmo(r.id) || r);
        const tete = root.querySelector('.rp-tete');
        if (!tete) return;
        tete.outerHTML = bandeau(frais);
        const rl = root.querySelector('.rp-rail');
        if (rl) rl.outerHTML = rail(frais);
        brancherTete(frais);
        apresRendu(root);
      };

      const brancherTete = (c) => {
        q('[data-apercu]').forEach(b => b.onclick = () =>
          apercu(contexte(receptionAmo(c.r.id) || c.r)));
        q('[data-retour]').forEach(b => b.onclick = () => {
          etat.mission = c.deal.id; etat.ouvert = null; dessine();
        });
        q('[data-repli]').forEach(b => b.onclick = () => {
          etat.railOuvert = !etat.railOuvert; rafraichirTete();
        });
        q('[data-aller]').forEach(b => b.onclick = () => {
          const cible = root.querySelector('#' + b.dataset.aller);
          if (!cible) return;
          etat.railOuvert = false;
          q('.rp-etape').forEach(x => x.classList.toggle('on', x === b));
          cible.scrollIntoView({ behavior: 'smooth', block: 'start' });
          cible.classList.add('est-visee');
          setTimeout(() => cible.classList.remove('est-visee'), 1400);
        });
        q('[data-statut]').forEach(b => b.onclick = async () => {
          const frais = receptionAmo(c.r.id);
          if (!frais) return;
          const vers = frais.statut === 'finalise' ? 'brouillon' : 'finalise';
          if (vers === 'finalise') {
            const bil = bilanReception(frais.id);
            const manque = [
              String(frais.conclusions || '').trim() ? '' : 'pas de conclusions',
              bil.sansLibelle ? `${bil.sansLibelle} ligne(s) sans libellé` : '',
              (frais.avis === 'avec_reserves' && !bil.reserves)
                ? 'avis « avec réserves » mais aucune réserve inscrite' : '',
              (frais.avis === 'sans_reserve' && bil.reserves)
                ? 'avis « sans réserve » mais des réserves inscrites' : '',
              (bil.reserves && !frais.delai_levee && !ctx.res.some(x => x.delai))
                ? 'aucun délai de levée' : '',
            ].filter(Boolean);
            // ⚠ ON PRÉVIENT, ON N'INTERDIT PAS : un cas réel finit toujours par
            // sortir de la grille, et bloquer forcerait à écrire n'importe quoi.
            if (manque.length && !await confirmer(
              `Il reste : ${manque.join(', ')}. Marquer quand même comme finalisé ?`)) return;
          }
          await majReceptionAmo(frais.id, { statut: vers });
          toast(vers === 'finalise' ? 'Rapport finalisé' : 'Repassé en brouillon', 'ok');
          dessine();
        });
      };
      brancherTete(ctx);

      q('[data-champ]').forEach(ch => {
        ch.onchange = () => enregistrer({ [ch.dataset.champ]: ch.value.trim() || null });
      });

      q('[data-avis]').forEach(b => b.onclick = async () => {
        try { await majReceptionAmo(r.id, { avis: b.dataset.avis }); dessine(); }
        catch (e) { toast(e.message, 'err'); }
      });

      q('[data-fiche-projet]').forEach(b => b.onclick = () => {
        import('./btp-projet.js').then(({ ficheProjet }) =>
          ficheProjet(ctx.deal, {}, () => dessine()));
      });

      q('[data-ajouter-res]').forEach(b => b.onclick = async () => {
        b.disabled = true;
        try { await ajouterReserve(r.id); dessine(); }
        catch (e) { b.disabled = false; toast(e.message, 'err'); }
      });

      q('.ov').forEach(carte => {
        const id = carte.dataset.reserve;
        carte.querySelectorAll('[data-res-champ]').forEach(ch => {
          ch.onchange = async () => {
            try { await majReserve(id, { [ch.dataset.resChamp]: ch.value.trim() || null }); }
            catch (e) { toast(e.message, 'err'); }
            rafraichirTete();
          };
        });
        const nature = carte.querySelector('[data-res-nature]');
        if (nature) nature.onchange = async () => {
          // ⚠ UN POINT À SURVEILLER NE SE LÈVE PAS : en basculant la nature on
          // efface la levée, sinon le document affiche « levée le … » sur une
          // ligne qui n'est plus une réserve.
          const champs = { nature: nature.value };
          if (nature.value !== 'reserve') { champs.levee = false; champs.date_levee = null; }
          try { await majReserve(id, champs); dessine(); }
          catch (e) { toast(e.message, 'err'); }
        };
        const levee = carte.querySelector('[data-res-levee]');
        if (levee) levee.onchange = async () => {
          try { await leverReserve(id, levee.checked); dessine(); }
          catch (e) { toast(e.message, 'err'); }
        };
        const bouton = (sel) => carte.querySelector(sel);
        if (bouton('[data-monter]')) bouton('[data-monter]').onclick = async () => {
          await deplacerReserve(r.id, id, 'haut'); dessine();
        };
        if (bouton('[data-descendre]')) bouton('[data-descendre]').onclick = async () => {
          await deplacerReserve(r.id, id, 'bas'); dessine();
        };
        if (bouton('[data-supprimer]')) bouton('[data-supprimer]').onclick = async () => {
          const o = ctx.res.find(x => x.id === id);
          // ⚠ ON DEMANDE : le numéro d'une réserve est peut-être déjà recopié
          // sur un procès-verbal signé.
          const npv = o ? numeroPv(o, ctx.res) : null;
          if (!await confirmer(npv
            ? `Retirer la réserve n° ${num(npv)} ? Les suivantes seront renumérotées.`
            : 'Retirer ce point à surveiller ?')) return;
          try { await supprimerReserve(id); dessine(); }
          catch (e) { toast(e.message, 'err'); }
        };
        const ajout = carte.querySelector('[data-ajout]');
        if (ajout) ajout.onchange = async () => {
          const fichiers = [...(ajout.files || [])];
          if (fichiers.length) await ajouterPhotos(r.id, id, fichiers, dessine);
        };
        carte.querySelectorAll('[data-retirer]').forEach(b => b.onclick = async (ev) => {
          ev.stopPropagation();
          await retirerPhoto(id, Number(b.dataset.retirer), dessine);
        });
      });
    }

    dessine();
    return { destroy: coquille.retirer };
  },
};

async function ajouterPhotos(receptionId, reserveId, fichiers, dessine) {
  const o = db.byId('btp_amo_reserves', reserveId);
  const deja = o?.photos || [];
  const neufs = [];
  for (const f of fichiers) {
    try { neufs.push(await deposerPhotoReception(receptionId, f)); }
    catch (e) { toast(`${f.name} : ${e.message}`, 'warn'); }
  }
  if (!neufs.length) return;
  try {
    await majReserve(reserveId, { photos: [...deja, ...neufs] });
    toast(`${neufs.length} photo${neufs.length > 1 ? 's' : ''} ajoutée${neufs.length > 1 ? 's' : ''}`, 'ok');
    dessine();
  } catch (e) { toast('Photos non rattachées : ' + e.message, 'warn'); }
}

async function retirerPhoto(reserveId, rang, dessine) {
  const o = db.byId('btp_amo_reserves', reserveId);
  if (!o?.photos?.length) return;
  // ⚠ UNE PHOTO RETIRÉE EST UNE PREUVE QUI PART : on demande, et le fichier
  // RESTE dans le stockage — le rapport cesse seulement de le désigner.
  if (!await confirmer('Retirer cette photo du rapport ?')) return;
  try {
    await majReserve(reserveId, { photos: o.photos.filter((_, i) => i !== rang) });
    dessine();
  } catch (e) { toast('Photo non retirée : ' + e.message, 'warn'); }
}
