// Le compte rendu de visite d'une mission AMO — BTP Expertise.
//
// Deuxième des trois livrables AMO, après le rapport de suivi (`#/btp/amo-rapport`).
//
// ⚠ IL NE SE CONFOND PAS AVEC LE RAPPORT DE SUIVI. Le rapport dit où en est la
// MISSION, il est unique et se réédite à chaque jalon ; ce compte rendu-ci dit
// ce qu'on a vu un JOUR DONNÉ sur le chantier, et il y en a autant que de
// passages. Les deux se remettent au même client et ne se remplacent pas.
//
// ⚠ ET CE N'EST PAS LA CHECK-LIST D'EXPERTISE NON PLUS : aucune question posée
// d'avance. On écrit les observations dans l'ordre où on les fait, chacune avec
// son lot, son constat, sa préconisation et ses photos — et une case
// « vigilance » qui la remonte dans le tableau de fin.
//
// ⚠ LA MISE EN PAGE DU DOCUMENT EST CELLE DU CABINET (`.rp-doc-*`, validée le
// 09/12/2026), en orange comme le rapport AMO et la fiche de mission. Trois
// documents du même cabinet qui ne montent pas de la même encre se lisent comme
// trois cabinets.
import { db } from '../data/db.js';
import { scope } from '../data/scope.js';
import { esc, toast, openModal, confirm as confirmer } from '../ui.js';
import { poserEspace } from './espace.js';
import { cadreDocBtp as cadre, HASH_MISSIONS as HASH_MISSIONS_BTP } from './btp.js';
import { LOGO, CABINET_PIED } from './btp-fiche.js';
import { missionsAmo } from '../data/btp-amo-suivi.js';
import { informationsAmo } from '../data/btp-amo-rapport.js';
import {
  SEAU_VISITES_AMO, visitesAmo, visiteAmo, creerVisiteAmo, majVisiteAmo,
  supprimerVisiteAmo, observationsDe, ajouterObservation, majObservation,
  supprimerObservation, deplacerObservation, deposerPhotoVisite,
  bilanVisite, etatVisitesAmo,
} from '../data/btp-amo-visite.js';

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

// ⚠ L'ÉTAT VIT DANS L'ADRESSE, comme sur les quatre autres écrans BTP. Deux
// paramètres : `mission` ouvre la liste des visites d'une affaire, `visite`
// ouvre une visite. Un seul n'aurait pas suffi — on arrive ici par la mission
// (depuis le rapport AMO) comme par la visite (depuis un lien envoyé).
const lireAdresse = () => {
  const p = new URLSearchParams(location.hash.split('?')[1] || '');
  return {
    mission: p.get('mission') || null,
    ouvert: p.get('visite') || null,
    neuf: p.get('neuf') === '1',
    railOuvert: false,
  };
};

function ecrireAdresse(etat) {
  const p = new URLSearchParams();
  if (etat.ouvert) p.set('visite', etat.ouvert);
  else if (etat.mission) p.set('mission', etat.mission);
  const q = p.toString();
  const neuve = '#/btp/amo-visite' + (q ? '?' + q : '');
  if (location.hash !== neuve) history.replaceState(null, '', neuve);
}

const etat = { ...lireAdresse() };

const nomDe = (deal) => {
  const i = informationsAmo(deal);
  return i.maitreOuvrage || deal.title || 'Sans nom';
};

// ⚠ UNE TABLE ABSENTE NE DOIT PAS PARLER EN SQL : « relation
// "public.btp_amo_visites" does not exist » ne dit rien à qui ouvre l'écran.
// La table s'installe par une migration, et tant qu'elle n'est pas passée le
// reste du CRM fonctionne : seule la création d'une visite échoue. UN SEUL
// LIBELLÉ POUR LES DEUX CHEMINS — le bouton et l'arrivée par le livrable :
// même cause, même phrase.
const messageVisiteAmo = (err) => {
  const brut = String((err && err.message) || '');
  return /does not exist|schema cache/i.test(brut)
    ? "Les visites AMO ne sont pas encore installées sur cet espace. Prévenez Mickael : la mise à jour de la base n'est pas passée."
    : (brut || "Le compte rendu n'a pas pu être ouvert.");
};

// Le temps de l'aller-retour. Sans elle la page reste blanche, et un écran
// vide se lit comme une panne.
const vueOuvertureVisite = (deal) => `
  <div class="card">
    <div class="card-head"><h2>Compte rendu de visite</h2></div>
    <div class="empty" style="padding:26px 4px">Ouverture d'un compte rendu pour
      <b>${esc(nomDe(deal))}</b>…</div>
  </div>`;

// ------------------------------------------------------ la liste des missions

function vueListe() {
  const liste = missionsAmo();
  if (!liste.length) {
    return `<div class="card"><div class="card-head"><h2>Comptes rendus de visite</h2></div>
      <div class="empty">Aucune mission AMO pour l'instant.<br>
        <span class="small muted">Une mission apparaît ici dès que sa fiche projet
        est enregistrée en AMO.</span></div></div>`;
  }

  const carte = (d) => {
    const e = etatVisitesAmo(d.id);
    const i = informationsAmo(d);
    const nom = nomDe(d);
    const lieu = i.bien && i.bien !== nom ? i.bien : '';
    return `
      <article class="am-carte" data-ouvrir="${esc(d.id)}" tabindex="0" role="button">
        <div class="am-carte-h">
          <div>
            <b>${esc(nom)}</b>
            ${lieu ? `<span>${esc(lieu)}</span>` : ''}
          </div>
          <span class="am-part">${e.visites}<em>visite${e.visites > 1 ? 's' : ''}</em></span>
        </div>
        <div class="am-carte-c">
          <span class="${e.derniere ? '' : 'est-terne'}"><em>Dernière</em>${e.derniere
            ? jour(e.derniere.date_visite) : 'aucune'}</span>
          ${e.observations ? `<span><em>Observations</em>${e.observations}</span>` : ''}
          ${e.brouillons ? `<span class="est-alerte"><em>Brouillon${e.brouillons > 1 ? 's' : ''}</em>${e.brouillons}</span>` : ''}
        </div>
      </article>`;
  };

  return `
    <div class="card">
      <div class="card-head"><h2>Comptes rendus de visite</h2>
        <span class="muted small">${liste.length} mission${liste.length > 1 ? 's' : ''}</span></div>
      <p class="am-intro">Un compte rendu par passage sur le chantier&nbsp;:
        ce qui a été observé ce jour-là, ce qu'on préconise, et ce qui reste à
        surveiller. À ne pas confondre avec le <b>rapport de suivi</b>, qui dit
        où en est la mission entière.</p>
      <div class="am-liste">${liste.map(carte).join('')}</div>
    </div>`;
}

// ------------------------------------------------- les visites d'une mission

function vueMission(deal) {
  const l = visitesAmo(deal.id);
  const i = informationsAmo(deal);
  const ligne = (v) => {
    const b = bilanVisite(v.id);
    return `
      <article class="vi-l" data-visite="${esc(v.id)}" tabindex="0" role="button">
        <span class="vi-d"><b>${esc(jour(v.date_visite))}</b></span>
        <div class="vi-t">
          <b>${esc(String(v.objet || '').trim() || 'Visite de chantier')}</b>
          ${v.participants ? `<span>${esc(v.participants)}</span>` : ''}
        </div>
        <div class="vi-c">
          <span><em>Observations</em>${b.observations}</span>
          ${b.vigilances ? `<span class="est-alerte"><em>Vigilance</em>${b.vigilances}</span>` : ''}
          ${b.photos ? `<span><em>Photos</em>${b.photos}</span>` : ''}
        </div>
        <span class="vi-e ${v.statut === 'finalise' ? 'est-fini' : ''}">${v.statut === 'finalise'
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
        : `<div class="empty">Aucune visite enregistrée sur cette mission.<br>
             <span class="small muted">Le compte rendu se remplit sur place&nbsp;:
             une observation, une photo, la suivante.</span></div>`}
      <div class="form-actions" style="justify-content:flex-start;margin-top:14px">
        <a class="btn ghost" href="#/btp/amo-rapport?mission=${esc(deal.id)}">Rapport de suivi</a>
        <a class="btn ghost" href="#/btp/amo-reception?mission=${esc(deal.id)}">Réception</a>
        <button type="button" class="btn primary" data-nouvelle>Nouvelle visite</button>
      </div>
    </div>`;
}

// ------------------------------------------------------------ une visite

const SECTIONS_V = [
  { cle: 'infos', titre: 'La visite',
    ecrit: (c) => !!(c.v.date_visite && String(c.v.participants || '').trim()) },
  { cle: 'objet', titre: 'Objet de la visite',
    ecrit: (c) => !!String(c.v.objet || '').trim() },
  { cle: 'obs', titre: 'Observations',
    ecrit: (c) => c.obs.length > 0 && c.obs.every(o => String(o.libelle || '').trim()) },
  { cle: 'suite', titre: 'Conclusions et suite',
    ecrit: (c) => !!String(c.v.conclusions || '').trim() },
];

const partSection = (s, ctx) => {
  if (s.cle !== 'obs') return s.ecrit(ctx) ? 1 : 0;
  if (!ctx.obs.length) return 0;
  return ctx.obs.filter(o => String(o.libelle || '').trim()).length / ctx.obs.length;
};

const CIRC_MINI = 2 * Math.PI * 11;

function rail(ctx) {
  const reste = SECTIONS_V.filter(s => partSection(s, ctx) < 1).length;
  const fini = ctx.v.statut === 'finalise';
  return `
    <nav class="rp-rail${etat.railOuvert ? '' : ' est-ferme'}">
      <h3>Les quatre sections</h3>
      <button type="button" class="rp-repli" data-repli="1"
              aria-expanded="${etat.railOuvert ? 'true' : 'false'}">
        <span class="rp-repli-t">Aller à une section</span>
        <span class="rp-repli-v">${etat.railOuvert ? 'replier ▴' : 'tout voir ▾'}</span>
      </button>
      <div class="rp-etapes">
        ${SECTIONS_V.map((s, i) => {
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
          ? `section${reste > 1 ? 's' : ''} à compléter avant de remettre le compte rendu`
          : 'section à compléter : le compte rendu peut être remis'}
      </div>
      <button type="button" class="btn ${fini ? 'ghost' : 'green'}" data-statut>${fini
        ? 'Repasser en brouillon' : 'Marquer comme finalisé'}</button>
    </nav>`;
}

const CIRC_ANNEAU = 2 * Math.PI * 45;
const offsetAnneau = (part) => CIRC_ANNEAU * (1 - Math.min(1, Math.max(0, part)));
let partVue = 0;

function bandeau(ctx) {
  const b = bilanVisite(ctx.v.id);
  const faites = SECTIONS_V.filter(s => partSection(s, ctx) === 1).length;
  const part = faites / SECTIONS_V.length;
  return `
    <div class="rp-tete" data-visite="${esc(ctx.v.id)}">
      <span class="rp-halo rp-halo-1"></span><span class="rp-halo rp-halo-2"></span>
      <div class="rp-tete-corps">
        <div class="rp-tete-t">
          <button type="button" class="rp-retour" data-retour>Toutes les visites</button>
          <p class="rp-sur">Compte rendu de visite · ${ctx.v.statut === 'finalise' ? 'finalisé' : 'brouillon'}</p>
          <h2>${esc(ctx.t.maitreOuvrage || 'Compte rendu de visite')}</h2>
          <p class="rp-tete-lieu">${esc(ctx.t.bien || 'Adresse non renseignée')}
            <span>·</span> visite du ${esc(jour(ctx.v.date_visite))}</p>
        </div>
        <div class="rp-anneau">
          <svg width="104" height="104" viewBox="0 0 104 104" aria-hidden="true">
            <circle class="piste" cx="52" cy="52" r="45"></circle>
            <circle class="trait" cx="52" cy="52" r="45" data-anneau="${offsetAnneau(part)}"
              data-part="${part}"
              style="stroke-dasharray:${CIRC_ANNEAU};stroke-dashoffset:${offsetAnneau(partVue)}"></circle>
          </svg>
          <b>${faites}/${SECTIONS_V.length}<span>sections</span></b>
        </div>
      </div>
      <div class="rp-tete-c">
        <span class="rp-cpt"><b>${b.observations}</b> observation${b.observations > 1 ? 's' : ''}</span>
        ${b.vigilances ? `<span class="rp-cpt est-alerte"><b>${b.vigilances}</b> vigilance${b.vigilances > 1 ? 's' : ''}</span>` : ''}
        <span class="rp-cpt"><b>${b.photos}</b> photo${b.photos > 1 ? 's' : ''}</span>
        ${ctx.v.statut === 'finalise' ? '<span class="rp-etat rp-etat-finalise">Finalisé</span>' : ''}
      </div>
    </div>`;
}

const section = (i, cle, titre, aide, corps, ctx) => {
  const part = partSection(SECTIONS_V[i - 1], ctx);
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

// 1. La visite : sa date, qui était là. ⚠ LE CHANTIER ET LE MAÎTRE D'OUVRAGE
// NE SE SAISISSENT PAS ICI : ils viennent de la fiche projet, et une deuxième
// case où les retaper serait une deuxième vérité. On les corrige à la source.
function secInfos(ctx) {
  const i = ctx.t;
  return section(1, 'infos', 'La visite',
    'La date et les présents. Le chantier et le maître d’ouvrage viennent de la fiche projet.', `
    <div class="rp-grille">
      <label class="rp-champ">
        <span>Date de la visite</span>
        <input type="date" data-champ="date_visite" value="${esc(ctx.v.date_visite || '')}">
      </label>
      <label class="rp-champ est-large">
        <span>Présents <em>sur place</em></span>
        <input type="text" data-champ="participants" value="${esc(ctx.v.participants || '')}"
               placeholder="Ex. : M. Alvarez (maître d’ouvrage), Sud Façades (M. Riva), BTP Expertise">
      </label>
    </div>
    <div class="rp-coord">
      <span><em>Chantier</em>${esc(i.bien || '—')}</span>
      <span><em>Maître d’ouvrage</em>${esc(i.maitreOuvrage || '—')}</span>
      <span><em>Intervenant</em>${esc(i.intervenant || '—')}</span>
      ${i.niveau ? `<span><em>Mission</em>${esc(i.niveau)}</span>` : ''}
    </div>
    <p class="rp-source">Tout vient de la fiche projet.
      <button type="button" class="rp-lien" data-fiche-projet>Ouvrir la fiche projet</button></p>`, ctx);
}

// 2. L'objet.
const secObjet = (ctx) => section(2, 'objet', 'Objet de la visite',
  'Pourquoi on y est allé ce jour-là. Une phrase suffit.', `
  <label class="rp-bloc">
    <textarea data-champ="objet" rows="3"
      placeholder="Ex. : point de chantier n° 4 — avancement du lot façade et reprise des appuis de fenêtre signalée le mois dernier.">${esc(ctx.v.objet || '')}</textarea>
  </label>`, ctx);

// 3. Les observations. Le cœur du compte rendu.
function uneObservation(o, rang, total) {
  return `
    <article class="ov ${o.vigilance ? 'est-vigilance' : ''}" data-obs="${esc(o.id)}">
      <div class="ov-h">
        <span class="ov-n">${num(o.rang)}</span>
        <input type="text" class="ov-lib" data-obs-champ="libelle" value="${esc(o.libelle || '')}"
               placeholder="Ce qu’on observe, en une ligne">
        <div class="ov-outils">
          <button type="button" class="ov-b" data-monter ${rang === 0 ? 'disabled' : ''}
                  title="Monter">▴</button>
          <button type="button" class="ov-b" data-descendre ${rang === total - 1 ? 'disabled' : ''}
                  title="Descendre">▾</button>
          <button type="button" class="ov-b est-suppr" data-supprimer title="Retirer">×</button>
        </div>
      </div>
      <div class="ov-c">
        <div class="ov-txt">
          <div class="rp-grille">
            <label class="rp-champ">
              <span>Lot / ouvrage</span>
              <input type="text" data-obs-champ="lot" value="${esc(o.lot || '')}"
                     placeholder="Ex. : façade sud">
            </label>
            <label class="rp-champ ov-vig">
              <span>Point de vigilance</span>
              <label class="ov-bascule">
                <input type="checkbox" data-obs-vigilance ${o.vigilance ? 'checked' : ''}>
                <span>${o.vigilance ? 'Oui — il remonte dans le tableau de fin'
                  : 'Non — simple observation'}</span>
              </label>
            </label>
          </div>
          <label class="rp-bloc">
            <span>Constat</span>
            <textarea data-obs-champ="constat" rows="2"
              placeholder="Ce qu’on a vu, où exactement, et dans quel état">${esc(o.constat || '')}</textarea>
          </label>
          <label class="rp-bloc">
            <span>Préconisation</span>
            <textarea data-obs-champ="preconisation" rows="2"
              placeholder="Ce qu’il faut faire, et avant quand">${esc(o.preconisation || '')}</textarea>
          </label>
        </div>
        <div class="ov-ph">
          ${(o.photos || []).map((c, i) => `
            <figure class="cl-vignette" data-photo="${esc(c)}" data-rang="${i}">
              <div class="cl-vignette-img">Chargement…</div>
              <button type="button" class="cl-retirer" data-retirer="${i}"
                      title="Retirer cette photo">×</button>
            </figure>`).join('')}
          <label class="cl-ajout" title="Ajouter une photo">
            <span aria-hidden="true">+</span>
            <!-- capture ouvre l'appareil photo sur un téléphone et reste sans
                 effet sur un ordinateur : la visite se fait dehors. -->
            <input type="file" accept="image/*" capture="environment" multiple hidden data-ajout>
          </label>
        </div>
      </div>
    </article>`;
}

function secObs(ctx) {
  return section(3, 'obs', 'Observations',
    'Dans l’ordre où vous les faites. Le numéro suit le parcours, pas la gravité.',
    `${ctx.obs.length
      ? `<div class="ov-liste">${ctx.obs.map((o, i) => uneObservation(o, i, ctx.obs.length)).join('')}</div>`
      : `<div class="empty">Aucune observation.<br>
           <span class="small muted">Une observation, une photo, la suivante.</span></div>`}
     <div class="form-actions" style="justify-content:flex-start">
       <button type="button" class="btn" data-ajouter-obs>Ajouter une observation</button>
     </div>`, ctx);
}

// 4. Conclusions et suite.
const secSuite = (ctx) => section(4, 'suite', 'Conclusions et suite',
  'Ce que le client doit retenir, et ce qui vient ensuite.', `
  <label class="rp-bloc">
    <span>Conclusions</span>
    <textarea data-champ="conclusions" rows="4"
      placeholder="Ex. : l’avancement est conforme au calendrier. Deux reprises sont demandées avant la prochaine situation.">${esc(ctx.v.conclusions || '')}</textarea>
  </label>
  <label class="rp-bloc">
    <span>Ce qui vient ensuite <em>facultatif</em></span>
    <textarea data-champ="suite" rows="3"
      placeholder="Ex. : l’entreprise transmet son plan de calepinage sous huitaine ; le maître d’ouvrage tranche sur la teinte.">${esc(ctx.v.suite || '')}</textarea>
  </label>
  <div class="rp-grille">
    <label class="rp-champ">
      <span>Prochaine visite <em>facultatif</em></span>
      <input type="date" data-champ="prochaine_visite" value="${esc(ctx.v.prochaine_visite || '')}">
    </label>
    <label class="rp-champ">
      <span>Lieu</span>
      <input type="text" data-champ="lieu_signature" value="${esc(ctx.v.lieu_signature || '')}"
             placeholder="Ville de signature">
    </label>
    <label class="rp-champ">
      <span>Date</span>
      <input type="date" data-champ="date_signature" value="${esc(ctx.v.date_signature || '')}">
    </label>
  </div>`, ctx);

function barreBasse(ctx) {
  return `
    <div class="rp-barre">
      <span class="rp-barre-etat">${ctx.v.statut === 'finalise'
        ? 'Compte rendu <b>finalisé</b>' : 'Brouillon <b>enregistré</b>'} · visite du ${esc(jour(ctx.v.date_visite))}</span>
      <a class="btn ghost" href="#/btp/amo-checklist?mission=${esc(ctx.deal.id)}">Ouvrir la check-list</a>
      <a class="btn ghost" href="#/btp/amo-rapport?mission=${esc(ctx.deal.id)}">Rapport de suivi</a>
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
  const t = ctx.t, v = ctx.v, obs = ctx.obs;
  const b = bilanVisite(v.id);
  const vigilances = obs.filter(o => o.vigilance);

  const lignesTexte = (s) => String(s || '').split('\n').filter(l => l.trim())
    .map(l => `<p>${esc(l)}</p>`).join('');

  const info = (label, valeur, large) => `
    <div${large ? ' class="rp-doc-large"' : ''}><dt>${esc(label)}</dt>
      <dd>${valeur ? esc(valeur) : '<span class="rp-doc-vide">—</span>'}</dd></div>`;
  const siInfo = (label, valeur, large) => valeur ? info(label, valeur, large) : '';

  const titreSec = (n, t2) => `<h2 class="rp-doc-sec"><span>${n}</span>${esc(t2)}</h2>`;

  const cases = [
    [b.observations, b.observations > 1 ? 'Observations' : 'Observation', null],
    [b.vigilances, b.vigilances > 1 ? 'Points de vigilance' : 'Point de vigilance',
      b.vigilances ? 'rouge' : null],
    [b.photos, b.photos > 1 ? 'Clichés' : 'Cliché', null],
  ].filter(([n]) => n > 0);

  // ⚠ UNE FICHE PAR OBSERVATION, ET SA PHOTO AVEC ELLE : le constat, ce qu'il
  // y a à faire et le cliché se lisent d'un seul tenant. Même gabarit que les
  // désordres du rapport d'expertise, et pour la même raison — une planche
  // photo en fin de document oblige à faire l'aller-retour.
  const fiche = (o) => {
    // ⚠ PAS DE LIGNE VIDE SUR UN DOCUMENT REMIS AU CLIENT : un champ non
    // rempli ne devient pas « Constat : — ». Et si les TROIS sont vides, le
    // corps de la fiche ne s'ouvre pas du tout — sinon le document porte un
    // bandeau gris sans rien dedans, ce qui se lit comme un défaut
    // d'affichage (vu sur le PDF du brouillon le 09/12/2026).
    const constat = String(o.constat || '').trim();
    const preco = String(o.preconisation || '').trim();
    const photos = o.photos || [];
    const corps = constat || preco || photos.length;
    return `
    <section class="rp-doc-f">
      <div class="rp-doc-f-h">
        <span class="rp-doc-f-n">${num(o.rang)}</span>
        <span class="rp-doc-f-t">${esc(String(o.libelle || '').trim() || 'Observation')}
          ${o.lot ? `<em>${esc(o.lot)}</em>` : ''}</span>
        ${o.vigilance ? '<span class="rp-doc-code rp-doc-code-rouge">Vigilance</span>' : ''}
      </div>
      ${corps ? `<div class="rp-doc-f-c">
        <dl class="rp-doc-f-txt">
          ${constat ? `<dt>Constat</dt><dd>${esc(constat)}</dd>` : ''}
          ${preco ? `<dt>Préconisation</dt><dd>${esc(preco)}</dd>` : ''}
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
      <div class="rp-doc-ident"><b>Compte rendu de visite</b>Visite du ${esc(jour(v.date_visite))}</div>
    </header>
    <div class="rp-doc-filet"></div>

    <div class="rp-doc-titre">
      <p class="rp-doc-sur">Compte rendu de visite — mission AMO</p>
      <h1>${esc(t.maitreOuvrage || 'Compte rendu de visite')}</h1>
      <p class="rp-doc-lieu">${esc([t.bien, `visite du ${jour(v.date_visite)}`, t.intervenant]
        .filter(x => x && x !== '—').join(' · '))}</p>
    </div>

    ${cases.length ? `
      <div class="rp-doc-retenir">
        <h3>Ce qu'il faut retenir</h3>
        <p>${b.observations > 1
          ? `${b.observations} observations ont été relevées au cours de la visite.`
          : 'Une observation a été relevée au cours de la visite.'}</p>
        <div class="rp-doc-cases">
          ${cases.map(([n, mot, couleur]) => `
            <div class="rp-doc-case${couleur ? ` rp-doc-case-${couleur}` : ''}">
              <b>${n}</b><span>${esc(mot)}</span></div>`).join('')}
        </div>
      </div>` : ''}

    ${titreSec(1, 'La visite')}
    <dl class="rp-doc-infos">
      ${info('Chantier / adresse', t.bien, true)}
      ${info('Maître d’ouvrage', t.maitreOuvrage)}
      ${info('Intervenant', t.intervenant)}
      ${info('Date de la visite', jour(v.date_visite))}
      ${siInfo('Mission', t.niveau)}
      ${info('Présents sur place', v.participants, true)}
    </dl>

    ${titreSec(2, 'Objet de la visite')}
    <div class="rp-doc-texte">${lignesTexte(v.objet)
      || '<p class="rp-doc-vide">Objet non renseigné.</p>'}</div>

    ${titreSec(3, 'Observations')}
    ${obs.length
      ? obs.map(fiche).join('')
      : '<p class="rp-doc-rien">Aucune observation relevée au cours de la visite.</p>'}

    ${titreSec(4, 'Points de vigilance')}
    ${vigilances.length ? `
      <table class="rp-doc-ordre">
        <thead><tr><th>N°</th><th>Observation</th><th class="rp-doc-fi">Lot</th></tr></thead>
        <tbody>
          ${vigilances.map(o => `<tr>
            <td>${num(o.rang)}</td>
            <td><b>${esc(String(o.libelle || '').trim() || 'Observation')}</b>${String(o.preconisation || '').trim()
              ? esc(o.preconisation)
              : '<span class="rp-doc-vide">Préconisation à écrire.</span>'}</td>
            <td class="rp-doc-fi">${o.lot ? esc(o.lot) : '—'}</td>
          </tr>`).join('')}
        </tbody>
      </table>`
      : '<p class="rp-doc-rien">Aucun point de vigilance à signaler à l\'issue de cette visite.</p>'}

    ${titreSec(5, 'Conclusions et suite')}
    <div class="rp-doc-texte">${lignesTexte(v.conclusions)
      || '<p class="rp-doc-vide">Conclusions non renseignées.</p>'}</div>
    ${String(v.suite || '').trim() || v.prochaine_visite ? `
      <div class="rp-doc-limites"><b>Ce qui vient ensuite</b>
        ${lignesTexte(v.suite)}
        ${v.prochaine_visite
          ? `<p>Prochaine visite prévue le ${esc(jour(v.prochaine_visite))}.</p>` : ''}</div>` : ''}

    <div class="rp-doc-signature">
      <div><span>Lieu et date</span><b>${esc([v.lieu_signature, jour(v.date_signature)]
        .filter(x => x && x !== '—').join(', ') || '—')}</b></div>
      <div><span>L'intervenant</span><b>${esc(t.intervenant || '—')}</b></div>
    </div>

    <div class="rp-doc-pied"><i></i>
      <span>${esc(CABINET_PIED.ligne1)}</span>
      <span>${esc(CABINET_PIED.ligne2)}</span></div>
  </article>`;
}

// ⚠ LES PHOTOS SE CHARGENT APRÈS LE RENDU : leur adresse est signée et se
// demande au serveur, alors que le rendu est synchrone. C'est aussi pourquoi
// l'impression part de l'aperçu — un document imprimé avec des cadres vides
// est un document à refaire.
async function chargerPhotos(root, selecteurVignette) {
  const figures = [...root.querySelectorAll('figure[data-photo]')];
  await Promise.all(figures.map(async (f) => {
    const zone = f.querySelector(selecteurVignette);
    if (!zone || f.dataset.chargee) return;
    f.dataset.chargee = '1';
    const brut = f.dataset.photo;
    try {
      const url = /^(data:|https?:)/.test(brut)
        ? brut : await db.fileUrl(brut, { bucket: SEAU_VISITES_AMO });
      zone.innerHTML = `<img src="${esc(url)}" alt="Photo de visite">`;
    } catch (e) {
      zone.innerHTML = `<span class="cl-vignette-ko" title="${esc(e.message || '')}">introuvable</span>`;
    }
  }));
}

function apercu(ctx) {
  const m = openModal('Aperçu du compte rendu', `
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

    // ⚠ LES MARGES DE LA FEUILLE SE POSENT ICI, ET PAS DANS LA FEUILLE DE
    // STYLE : le CRM déclare déjà `@page { size: A4; margin: 0 }` pour les
    // fiches DTU, et `@page` ne sait lire ni une classe ni un parent.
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

export const btpVisiteAmoPage = {
  title: () => 'BTP Expertise — Comptes rendus de visite',

  render(root) {
    if (guard(root)) return {};
    const coquille = poserEspace(root);
    Object.assign(etat, lireAdresse());

    const contexte = (v) => {
      const deal = db.byId('deals', v.deal_id) || {};
      return { v, deal, t: informationsAmo(deal), obs: observationsDe(v.id) };
    };

    const q = (s) => [...root.querySelectorAll(s)];

    function dessine() {
      ecrireAdresse(etat);

      // ⚠ ARRIVÉE PAR LE MENU DES LIVRABLES : on ouvre un compte rendu neuf
      // au lieu de la liste vide. Le marqueur ne vient QUE de ce menu — par le
      // menu de gauche, la liste s'affiche comme avant.
      //
      // ⚠ LE DRAPEAU TOMBE AVANT L'ATTENTE, jamais après : `dessine` repasse
      // pendant l'aller-retour vers la base, et un garde posé au retour
      // créerait un second compte rendu. `ecrireAdresse`, juste au-dessus, a
      // déjà retiré le marqueur de l'adresse : un rechargement n'en crée pas
      // un de plus.
      if (etat.neuf) {
        etat.neuf = false;
        const cible = etat.mission ? db.byId('deals', etat.mission) : null;
        if (cible) {
          creerVisiteAmo(cible.id)
            .then((v) => { etat.ouvert = v.id; })
            .catch((err) => toast(messageVisiteAmo(err), 'err'))
            .finally(() => dessine());
          root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Comptes rendus de visite',
            vueOuvertureVisite(cible));
          return;
        }
      }

      if (etat.ouvert) {
        const v = visiteAmo(etat.ouvert);
        if (!v) {
          etat.ouvert = null;
          toast('Cette visite n’existe pas ou ne vous est pas accessible', 'warn');
          return dessine();
        }
        const ctx = contexte(v);
        root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Compte rendu de visite', `
          ${bandeau(ctx)}
          <div class="rp-corps">
            <div class="rp-plan">
              ${rail(ctx)}
              <div class="rp-secs">
                ${secInfos(ctx)}
                ${secObjet(ctx)}
                ${secObs(ctx)}
                ${secSuite(ctx)}
              </div>
            </div>
            ${barreBasse(ctx)}
          </div>`);
        brancherVisite(ctx);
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
        root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Comptes rendus de visite', vueMission(deal));
        brancherMission(deal);
        return;
      }

      root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Comptes rendus de visite', vueListe());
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
      q('[data-visite]').forEach(c => {
        const aller = () => { etat.ouvert = c.dataset.visite; dessine(); };
        c.onclick = aller;
        c.onkeydown = (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); aller(); }
        };
      });
      q('[data-nouvelle]').forEach(b => b.onclick = async () => {
        b.disabled = true;
        try {
          const v = await creerVisiteAmo(deal.id);
          etat.ouvert = v.id; toast('Visite ouverte'); dessine();
        } catch (e) {
          b.disabled = false;
          toast(messageVisiteAmo(e), 'err');
        }
      });
    }

    // ⚠ LES CHAMPS S'ENREGISTRENT AU `change`, JAMAIS À LA FRAPPE, et le
    // redessin qui suit est PARTIEL : réécrire l'écran entier à chaque
    // caractère ferait perdre le curseur au milieu d'une phrase.
    function brancherVisite(ctx) {
      const v = ctx.v;

      const enregistrer = async (champs) => {
        try { await majVisiteAmo(v.id, champs); rafraichirTete(); }
        catch (e) { toast(e.message, 'err'); }
      };

      const rafraichirTete = () => {
        const frais = contexte(visiteAmo(v.id) || v);
        const tete = root.querySelector('.rp-tete');
        if (!tete) return;
        tete.outerHTML = bandeau(frais);
        const r = root.querySelector('.rp-rail');
        if (r) r.outerHTML = rail(frais);
        brancherTete(frais);
        apresRendu(root);
      };

      const brancherTete = (c) => {
        q('[data-apercu]').forEach(b => b.onclick = () => apercu(contexte(visiteAmo(c.v.id) || c.v)));
        q('[data-retour]').forEach(b => b.onclick = () => {
          etat.mission = c.deal.id; etat.ouvert = null; dessine();
        });
        q('[data-repli]').forEach(b => b.onclick = () => {
          etat.railOuvert = !etat.railOuvert; rafraichirTete();
        });
        // ⚠ LA SECTION VISÉE S'ALLUME UNE SECONDE : un défilement de huit cents
        // pixels ne dit pas, à l'arrivée, où l'on a atterri.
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
          const frais = visiteAmo(c.v.id);
          if (!frais) return;
          const vers = frais.statut === 'finalise' ? 'brouillon' : 'finalise';
          if (vers === 'finalise') {
            const bil = bilanVisite(frais.id);
            const manque = [
              bil.observations ? '' : 'aucune observation',
              bil.sansConstat ? `${bil.sansConstat} observation(s) sans constat` : '',
              String(frais.conclusions || '').trim() ? '' : 'pas de conclusions',
            ].filter(Boolean);
            // ⚠ ON PRÉVIENT, ON N'INTERDIT PAS : une visite peut se conclure
            // « rien à signaler », et bloquer forcerait à écrire n'importe quoi
            // pour passer.
            if (manque.length && !await confirmer(
              `Il reste : ${manque.join(', ')}. Marquer quand même comme finalisé ?`)) return;
          }
          await majVisiteAmo(frais.id, { statut: vers });
          toast(vers === 'finalise' ? 'Compte rendu finalisé' : 'Repassé en brouillon', 'ok');
          dessine();
        });
      };
      brancherTete(ctx);

      q('[data-champ]').forEach(ch => {
        ch.onchange = () => enregistrer({ [ch.dataset.champ]: ch.value.trim() || null });
      });

      q('[data-fiche-projet]').forEach(b => b.onclick = () => {
        import('./btp-projet.js').then(({ ficheProjet }) =>
          ficheProjet(ctx.deal, {}, () => dessine()));
      });

      q('[data-ajouter-obs]').forEach(b => b.onclick = async () => {
        b.disabled = true;
        try { await ajouterObservation(v.id); dessine(); }
        catch (e) { b.disabled = false; toast(e.message, 'err'); }
      });

      // Les champs d'une observation. ⚠ LE REDESSIN COMPLET N'EST PAS APPELÉ
      // ICI : on écrit trois champs d'affilée dans la même carte, et redessiner
      // à chaque sortie de champ ferait perdre la place.
      q('.ov').forEach(carte => {
        const id = carte.dataset.obs;
        carte.querySelectorAll('[data-obs-champ]').forEach(ch => {
          ch.onchange = async () => {
            try { await majObservation(id, { [ch.dataset.obsChamp]: ch.value.trim() || null }); }
            catch (e) { toast(e.message, 'err'); }
            rafraichirTete();
          };
        });
        const bascule = carte.querySelector('[data-obs-vigilance]');
        if (bascule) bascule.onchange = async () => {
          try { await majObservation(id, { vigilance: bascule.checked }); dessine(); }
          catch (e) { toast(e.message, 'err'); }
        };
        const bouton = (sel) => carte.querySelector(sel);
        if (bouton('[data-monter]')) bouton('[data-monter]').onclick = async () => {
          await deplacerObservation(v.id, id, 'haut'); dessine();
        };
        if (bouton('[data-descendre]')) bouton('[data-descendre]').onclick = async () => {
          await deplacerObservation(v.id, id, 'bas'); dessine();
        };
        if (bouton('[data-supprimer]')) bouton('[data-supprimer]').onclick = async () => {
          const o = ctx.obs.find(x => x.id === id);
          // ⚠ ON DEMANDE : une observation porte des photos prises sur place,
          // et son numéro est peut-être déjà cité dans un mail au client.
          if (!await confirmer(`Retirer l'observation n° ${num(o?.rang || 0)} ?`)) return;
          try { await supprimerObservation(id); dessine(); }
          catch (e) { toast(e.message, 'err'); }
        };
        const ajout = carte.querySelector('[data-ajout]');
        if (ajout) ajout.onchange = async () => {
          const fichiers = [...(ajout.files || [])];
          if (!fichiers.length) return;
          await ajouterPhotos(v.id, id, fichiers, dessine);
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

async function ajouterPhotos(visiteId, obsId, fichiers, dessine) {
  const o = db.byId('btp_amo_observations', obsId);
  const deja = o?.photos || [];
  const neufs = [];
  for (const f of fichiers) {
    try { neufs.push(await deposerPhotoVisite(visiteId, f)); }
    catch (e) { toast(`${f.name} : ${e.message}`, 'warn'); }
  }
  if (!neufs.length) return;
  try {
    await majObservation(obsId, { photos: [...deja, ...neufs] });
    toast(`${neufs.length} photo${neufs.length > 1 ? 's' : ''} ajoutée${neufs.length > 1 ? 's' : ''}`, 'ok');
    dessine();
  } catch (e) { toast('Photos non rattachées : ' + e.message, 'warn'); }
}

async function retirerPhoto(obsId, rang, dessine) {
  const o = db.byId('btp_amo_observations', obsId);
  if (!o?.photos?.length) return;
  // ⚠ UNE PHOTO RETIRÉE EST UNE PREUVE QUI PART : on demande, et le fichier
  // RESTE dans le stockage — le compte rendu cesse seulement de le désigner.
  if (!await confirmer('Retirer cette photo du compte rendu ?')) return;
  try {
    await majObservation(obsId, { photos: o.photos.filter((_, i) => i !== rang) });
    dessine();
  } catch (e) { toast('Photo non retirée : ' + e.message, 'warn'); }
}
