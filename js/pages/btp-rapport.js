// Le rapport de visite — BTP Expertise.
//
// À quoi sert cet écran : on rentre de visite avec une check-list remplie, et
// il faut en faire le document qu'on remet au client. Ce n'est pas un
// formulaire vierge : tout ce qui pouvait être su l'est déjà — l'adresse du
// bien est dans la fiche projet, le maître d'ouvrage est son contact, les
// désordres sont dans le relevé, leur gravité est dans l'atlas. L'écran ne
// demande donc que ce qui demande un jugement : l'objet, les limites, les
// hypothèses, les préconisations, les conclusions.
//
// ⚠ AUCUN DÉSORDRE N'EST RECOPIÉ DEPUIS LA CHECK-LIST, ILS SONT LUS. Corriger
// un constat le soir de la visite met le rapport à jour tout seul. La copie
// aurait donné deux vérités, et c'est le document signé qui aurait fini par
// mentir.
//
// ⚠ CE QUI N'A PAS PU ÊTRE VÉRIFIÉ REMONTE DANS LES LIMITES. C'est la pièce la
// plus utile du raccordement : sur place on note « pas pu monter sur le toit »,
// et trois jours plus tard c'est exactement ce qu'on oublie d'écrire. Or dire
// « conforme » de ce qu'on n'a pas regardé est la faute qui engage le cabinet.
//
// ⚠ LA TRAME SUIT LE MODÈLE DU CABINET, dans son ordre et avec ses six
// sections. La numérotation n'est pas décorative : un rapport qu'on relit à
// six mois se cite par section.
import { db } from '../data/db.js';
import { scope } from '../data/scope.js';
import { esc, toast, confirm as confirmer, openModal, closeModal } from '../ui.js';
import { poserEspace } from './espace.js';
import { cadreDocBtp as cadre, HASH_MISSIONS as HASH_MISSIONS_BTP, garderRetour } from './btp.js';
import { ALERTE } from './btp-atlas.js';
// ⚠ EMPRUNTÉES À LA CHECK-LIST, PAS RECOPIÉES : une planche de l'atlas doit
// s'ouvrir de la même façon dans les deux écrans, et deux copies auraient cessé
// de se ressembler au premier réglage. Aucun cycle : le rapport descend de la
// check-list, jamais l'inverse.
import { ouvrirPlanche } from './btp-checklist.js';
// ⚠ LE LOGO ET LE PIED DE PAGE DU CABINET NE SE REÉCRIVENT PAS ICI : la
// fiche de mission les publie déjà (adresse, téléphone, site). Deux copies
// auraient fini par ne plus donner la même adresse sur deux documents du
// même cabinet. Aucun cycle : btp-fiche.js n'importe que `esc`.
import { LOGO, CABINET_PIED } from './btp-fiche.js';
import { SEAU_RELEVES, bilan, releveDeLAffaire } from '../data/btp-releve.js';
import {
  PRIORITES, ORDRE_PRIORITES, OBJET_PROPOSE,
  rapportDe, creerRapport, majRapport, ecrireLigne, ajouterLigneLibre,
  retirerLigne, enTete, desordres, parPriorite, limitesProposees,
  etatRapport, visites,
} from '../data/btp-rapport.js';

const KEY = 'btp';

const guard = (root) => {
  if (scope.activityKeys.includes(KEY)) return false;
  root.innerHTML = '<div class="card"><div class="empty">Vous n&rsquo;avez pas accès à l&rsquo;activité BTP Expertise.</div></div>';
  return true;
};

const num = (n) => String(n).padStart(2, '0');

const jour = (d) => {
  if (!d) return '—';
  const [a, m, j] = String(d).slice(0, 10).split('-');
  return `${j}/${m}/${a}`;
};

// ⚠ L'ÉTAT VIT DANS L'ADRESSE, comme sur la check-list : un rapport en cours de
// rédaction s'envoie par lien, et le bouton « précédent » du navigateur fait ce
// qu'on attend de lui.
const lireAdresse = () => {
  const p = new URLSearchParams(location.hash.split('?')[1] || '');
  // ⚠ `affaire` EST UN POINT D'ENTREE, comme sur la check-list (08/12/2026) :
  // l'en-tete de la fiche projet sait de quel dossier elle parle, pas quelle
  // visite le porte. On remonte de l'affaire a sa visite une fois, puis
  // l'adresse reprend sa forme normale - `ecrireAdresse` ne recopie pas
  // `affaire`.
  // ⚠ `railOuvert` N'EST PAS DANS L'ADRESSE : sur telephone le sommaire des
  // six sections se replie derriere sa ligne, et ce pli est une preference de
  // l'instant, pas un etat a partager par lien.
  // ⚠ `rediger` AUSSI EST UN POINT D'ENTREE (11/12/2026) : posé par le bouton
  // « Rédiger le rapport » de la check-list, lu une fois, jamais réécrit.
  return { ouvert: p.get('visite') || null, affaire: p.get('affaire') || null,
    deplie: p.get('d') || null, railOuvert: false, rediger: p.get('rediger') === '1' };
};

// `replaceState`, jamais `pushState` : sinon chaque ouverture de section
// empilerait une entrée d'historique.
function ecrireAdresse(etat) {
  const p = new URLSearchParams();
  if (etat.ouvert) p.set('visite', etat.ouvert);
  // ⚠ LE DESORDRE DEPLIE EST DANS L'ADRESSE, comme le point de la check-list :
  // on ouvre la planche de l'atlas par-dessus, on la ferme, et la ligne qu'on
  // renseignait est toujours ouverte. Une variable locale aurait aussi rendu
  // l'etat inatteignable au controle, qui pose l'etat PAR l'adresse.
  if (etat.ouvert && etat.deplie) p.set('d', etat.deplie);
  // Le retour vers la fiche projet survit au redessin (voir `btp.js`).
  garderRetour(p);
  const q = p.toString();
  const neuve = '#/btp/expertise-rapport' + (q ? '?' + q : '');
  if (location.hash !== neuve) history.replaceState(null, '', neuve);
}

const etat = { ...lireAdresse() };

// --------------------------------------------------------------- les pièces

const jeton = (n, code) =>
  `<span class="rp-jeton rp-jeton-${code || 'neutre'}">${n === null ? '·' : num(n)}</span>`;

const pastilleCode = (code) => code
  ? `<span class="rp-code rp-code-${code}">${esc(ALERTE[code]?.mot || code)}</span>`
  : '<span class="rp-code rp-code-vide" title="Aucune fiche identifiée">—</span>';

const pastillePriorite = (p) => p
  ? `<span class="rp-prio rp-prio-${p}">${esc(PRIORITES[p].mot)}</span>`
  : '<span class="rp-prio rp-prio-vide">à définir</span>';

// ------------------------------------------------------- la liste des visites

function vueListe() {
  const liste = visites();
  // Le renvoi vers la check-list emporte l'affaire quand on vient d'une fiche
  // projet : sinon on arrive sur la liste des visites et il faut retaper le nom
  // du client dont on sort.
  const versCheck = '#/btp/expertise-checklist'
    + (etat.affaire ? '?affaire=' + encodeURIComponent(etat.affaire) : '');
  // ⚠ VENU D'UNE FICHE PROJET SANS VISITE : on le DIT, on ne deverse pas la
  // liste des visites des autres dossiers (08/12/2026). On cliquait « Rapport »
  // sur la fiche de M. Faure et on arrivait sur les visites de Garnier et de
  // Petit, sans un mot pour expliquer pourquoi : l'ecran avait l'air de
  // repondre, et c'est le pire des cas.
  if (etat.affaire) {
    const dd = db.t('deals').find(x => x.id === etat.affaire);
    const ct = dd?.contact_id && db.t('contacts').find(x => x.id === dd.contact_id);
    const qui = ct ? [ct.first_name, ct.last_name].filter(Boolean).join(' ').trim() : '';
    const nom = qui || dd?.title || 'ce dossier';
    return `<div class="card"><div class="card-head"><h2>Rapport de visite</h2></div>
      <div class="empty">Aucune visite relevée sur&nbsp;: <b>${esc(nom)}</b><br>
        <span class="small muted">Un rapport part toujours d'une check-list d’expertise.
        Remplissez-en une sur ce dossier, et le rapport reprendra tout seul ce
        qu'elle a relevé.</span>
        <div class="form-actions" style="justify-content:center">
          <a class="btn primary" href="${versCheck}">Ouvrir sa check-list</a>
          <button type="button" class="btn ghost" data-liste>Toutes les visites</button>
        </div></div></div>`;
  }

  if (!liste.length) {
    return `<div class="card"><div class="card-head"><h2>Rapports de visite</h2></div>
      <div class="empty">Aucune visite relevée pour l'instant.<br>
        <span class="small muted">Un rapport part toujours d'une check-list d’expertise&nbsp;:
        remplissez-en une, elle apparaîtra ici.</span>
        <div class="form-actions" style="justify-content:center">
          <a class="btn primary" href="${versCheck}">Ouvrir la check-list</a>
        </div></div></div>`;
  }

  const carte = (r) => {
    const t = enTete(r, rapportDe(r.id));
    const e = etatRapport(r.id);
    const b = bilan(r.id);
    const reste = e.existe ? (e.sansPreconisation + e.sansPriorite) : 0;
    return `
      <article class="rp-carte" data-ouvrir="${esc(r.id)}" tabindex="0" role="button">
        <div class="rp-carte-h">
          <div>
            <b>${esc(t.maitreOuvrage || t.titre || 'Sans nom')}</b>
            <span class="rp-carte-lieu">${esc(t.bien || 'Adresse non renseignée')}</span>
          </div>
          ${e.existe
            ? `<span class="rp-etat rp-etat-${e.statut}">${e.statut === 'finalise' ? 'Finalisé' : 'Brouillon'}</span>`
            : '<span class="rp-etat rp-etat-absent">À rédiger</span>'}
        </div>
        <div class="rp-carte-c">
          <span><em>Visite</em>${esc(jour(r.date_visite))}</span>
          <span><em>Désordres</em>${e.existe ? e.desordres : b.anomalies}</span>
          <span><em>Photos</em>${b.photos}</span>
          ${b.nv ? `<span><em>Non vérifiés</em>${b.nv}</span>` : ''}
        </div>
        ${e.existe && reste
          ? `<p class="rp-carte-reste">${reste} élément${reste > 1 ? 's' : ''} à compléter
               avant de remettre le rapport</p>`
          : ''}
      </article>`;
  };

  return `
    <div class="card">
      <div class="card-head"><h2>Rapports de visite</h2>
        <span class="muted small">${liste.length} visite${liste.length > 1 ? 's' : ''}</span></div>
      <p class="rp-intro">Chaque rapport reprend tout seul ce que la check-list a relevé&nbsp;:
        les désordres, leurs photos, et ce qui n'a pas pu être vérifié.
        Il ne reste qu'à rédiger.</p>
      <div class="rp-liste">${liste.map(carte).join('')}</div>
    </div>`;
}

// ------------------------------------------------------------- le rapport

// Les six sections du modèle, et ce qui décide qu'une section est faite. ⚠ LA
// FRISE N'EST PAS UNE DÉCORATION : un rapport se remet quand ses six sections
// tiennent, et l'écran doit dire laquelle manque sans qu'on ait à tout relire.
const SECTIONS = [
  { cle: 'infos',   titre: 'Informations générales',
    fait: (c) => !!(c.t.bien && c.t.maitreOuvrage && c.t.intervenant && c.t.dateVisite) },
  { cle: 'objet',   titre: 'Objet et limites',
    fait: (c) => !!String(c.rap.objet || '').trim() },
  { cle: 'desordres', titre: 'Désordres constatés',
    fait: (c) => c.d.filter(x => x.retenu).every(x => x.constat.trim() && x.priorite) },
  { cle: 'hypotheses', titre: 'Hypothèses sur les causes',
    fait: (c) => !!String(c.rap.hypotheses || '').trim() },
  { cle: 'precos',  titre: 'Préconisations',
    fait: (c) => c.d.filter(x => x.retenu).every(x => x.preconisation.trim()) },
  { cle: 'conclusions', titre: 'Conclusions et signature',
    fait: (c) => !!(String(c.rap.conclusions || '').trim() && c.rap.date_signature) },
];

// Ce qu'une section a d'ECRIT, en part : « trois desordres sur quatre » est
// l'etat reel d'un rapport en cours, la que « pas faite » ne disait rien.
function partSection(s, ctx) {
  const retenus = ctx.d.filter(x => x.retenu);
  if (s.cle === 'desordres') {
    if (!retenus.length) return 1;
    return retenus.filter(x => x.constat.trim() && x.priorite).length / retenus.length;
  }
  if (s.cle === 'precos') {
    if (!retenus.length) return 1;
    return retenus.filter(x => x.preconisation.trim()).length / retenus.length;
  }
  return s.fait(ctx) ? 1 : 0;
}

// ⚠ UNE COLONNE, PLUS UNE FRISE (08/12/2026, sur maquette validee). La frise
// se lisait d'un coup mais ne disait QUE fait / pas fait, et ses six intitules
// disparaissaient sous 760 px. Chaque entree porte desormais un anneau qui
// montre ou en est sa section, et mene a elle.
const CIRC_MINI = 2 * Math.PI * 11;
function rail(ctx) {
  const e = etatRapport(ctx.rel.id);
  const reste = e.sansPriorite + e.sansPreconisation
    + SECTIONS.filter(s => !s.fait(ctx)).length;
  const fini = ctx.rap.statut === 'finalise';
  return `
    <nav class="rp-rail${etat.railOuvert ? '' : ' est-ferme'}">
      <h3>Les six sections</h3>
      ${/* La ligne de repli n'existe que sur telephone (css/app.css). */ ''}
      <button type="button" class="rp-repli" data-repli="1"
              aria-expanded="${etat.railOuvert ? 'true' : 'false'}">
        <span class="rp-repli-t">Aller à une section</span>
        <span class="rp-repli-v">${etat.railOuvert ? 'replier ▴' : 'tout voir ▾'}</span>
      </button>
      <div class="rp-etapes">
        ${SECTIONS.map((s, i) => {
          const part = partSection(s, ctx);
          return `
          <button type="button" class="rp-etape ${part === 1 ? 'est-faite' : ''}"
                  data-aller="rp-s-${s.cle}">
            <span class="rp-etape-n">
              <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
                <circle class="piste" cx="13" cy="13" r="11"></circle>
                <circle class="trait" cx="13" cy="13" r="11"
                  style="stroke-dasharray:${CIRC_MINI};stroke-dashoffset:${CIRC_MINI * (1 - part)}"></circle>
              </svg><em>${part === 1 ? '\u2713' : i + 1}</em></span>
            <span class="rp-etape-t">${esc(s.titre)}</span>
          </button>`;
        }).join('')}
      </div>
      <div class="rp-reste ${reste ? '' : 'est-complet'}">
        <b>${reste}</b> ${reste
          ? `élément${reste > 1 ? 's' : ''} à compléter avant de remettre le rapport`
          : 'élément manquant : le rapport peut être remis'}
      </div>
      <button type="button" class="btn ${fini ? 'ghost' : 'green'}" data-statut>${fini
        ? 'Repasser en brouillon' : 'Marquer comme finalisé'}</button>
    </nav>`;
}

// ⚠ LE BANDEAU PORTE CE QU'ON VIENT CHERCHER EN ROUVRANT UN RAPPORT : de qui
// il est, de quelle visite, et combien de ses six sections tiennent. Le
// degrade et les deux halos sont ceux de la fiche projet et de la check-list
// (`.fpb-apercu`, js/pages/deal.js) : deux en-tetes de la meme structure qui
// ne montent pas de la meme encre se lisent comme deux applications.
const CIRC_ANNEAU = 2 * Math.PI * 45;
const offsetAnneau = (part) => CIRC_ANNEAU * (1 - Math.min(1, Math.max(0, part)));

function bandeau(rel, rap, ctx) {
  const e = etatRapport(rel.id);
  const faites = SECTIONS.filter(s => partSection(s, ctx) === 1).length;
  const part = faites / SECTIONS.length;
  return `
    <div class="rp-tete" data-rapport="${esc(rap.id)}">
      <span class="rp-halo rp-halo-1"></span><span class="rp-halo rp-halo-2"></span>
      <div class="rp-tete-corps">
        <div class="rp-tete-t">
          <button type="button" class="rp-retour" data-liste>Toutes les visites</button>
          <p class="rp-sur">Rapport de visite · ${rap.statut === 'finalise' ? 'finalisé' : 'brouillon'}</p>
          <h2>${esc(ctx.t.maitreOuvrage || 'Rapport de visite')}</h2>
          <p class="rp-tete-lieu">${esc(ctx.t.bien || 'Adresse non renseignée')}
            <span>·</span> visite du ${esc(jour(rel.date_visite))}</p>
        </div>
        <div class="rp-anneau">
          <svg width="104" height="104" viewBox="0 0 104 104" aria-hidden="true">
            <circle class="piste" cx="52" cy="52" r="45"></circle>
            <circle class="trait" cx="52" cy="52" r="45" data-anneau="${offsetAnneau(part)}"
              data-part="${part}"
              style="stroke-dasharray:${CIRC_ANNEAU};stroke-dashoffset:${offsetAnneau(partVue)}"></circle>
          </svg>
          <b>${faites}/${SECTIONS.length}<span>sections</span></b>
        </div>
      </div>
      <!-- ⚠ PLUS DE BOUTON « Aperçu » ICI : il n'est pas supprimé, il est
           descendu dans la barre basse, qui reste sous l'oeil pendant toute
           la relecture. Dans cette rangée de compteurs il prenait la forme
           d'un compteur, et portait une pastille vide pour s'en distinguer. -->
      <div class="rp-tete-c">
        <span class="rp-cpt"><b>${e.desordres}</b> désordre${e.desordres > 1 ? 's' : ''} retenu${e.desordres > 1 ? 's' : ''}</span>
        ${e.ecartes ? `<span class="rp-cpt est-terne"><b>${e.ecartes}</b> écarté${e.ecartes > 1 ? 's' : ''}</span>` : ''}
        <span class="rp-cpt"><b>${e.photos}</b> photo${e.photos > 1 ? 's' : ''}</span>
        ${rap.statut === 'finalise' ? '<span class="rp-etat rp-etat-finalise">Finalisé</span>' : ''}
      </div>
    </div>`;
}

// La part d'anneau deja peinte : il repart de la, et non de zero, a chaque
// redessin. Hors de `etat` : elle ne decrit pas le rapport, seulement ce que
// l'ecran montrait il y a un instant.
let partVue = 0;

// Une section du rapport : son numéro, son titre, son corps, et l'etiquette
// qui dit si elle tient. ⚠ L'ETIQUETTE SE LIT SUR LA SECTION ELLE-MEME, pas
// seulement dans le rail : on relit un rapport section par section, et savoir
// « il manque quelque chose ici » au moment ou on y est evite de remonter.
const section = (i, cle, titre, aide, corps, ctx) => {
  const faite = ctx ? partSection(SECTIONS[i - 1], ctx) === 1 : false;
  return `
  <section class="rp-sec" id="rp-s-${cle}">
    <div class="rp-sec-h">
      <span class="rp-sec-n">${i}</span>
      <h3>${esc(titre)}</h3>
      <span class="rp-sec-etiq ${faite ? 'est-faite' : ''}">${faite ? 'complète' : 'à compléter'}</span>
    </div>
    ${aide ? `<p class="rp-sec-aide">${esc(aide)}</p>` : ''}
    ${corps}
  </section>`;
};

// Les coordonnées du maître d'ouvrage. ⚠ ELLES NE SE SAISISSENT PAS ICI
// (09/12/2026) : elles sont déduites de la fiche projet et du contact, et une
// deuxième case où les retaper serait une deuxième vérité — le jour où le
// numéro change, l'un des deux rapports porterait l'ancien. On les corrige à
// la source, par le bouton sous le bloc.
function coordonnees(i) {
  const l = [
    i.telephone ? ['Téléphone', i.telephone] : null,
    i.email ? ['E-mail', i.email] : null,
    i.adresseClient && i.adresseClient !== i.bien ? ['Adresse du client', i.adresseClient] : null,
  ].filter(Boolean);
  if (!l.length) return '';
  return `<div class="rp-coord">${l.map(([k, v]) =>
    `<span><em>${esc(k)}</em>${esc(v)}</span>`).join('')}</div>`;
}

// Ce que la fiche projet ne porte pas encore. ⚠ LE RAPPORT NE LE RÉCLAME PAS
// POUR LUI : on peut le corriger ici en deux secondes, mais la correction ne
// vaudrait que pour ce document. Le bouton ouvre la vraie fiche, et tout le
// CRM en profite — le devis, la facture, le prochain rapport.
function manqueFiche(i) {
  return [
    !i.bien && 'l’adresse du bien',
    !i.maitreOuvrage && 'le maître d’ouvrage',
    !i.telephone && !i.email && 'ses coordonnées',
  ].filter(Boolean);
}

// 1. Les informations. ⚠ TOUT Y EST DÉJÀ REMPLI : les champs portent la valeur
// déduite en filigrane, et taper dedans ne fait que corriger. Vider reprend la
// fiche projet.
function secInfos(ctx) {
  const l = (cle, label, valeur, filigrane, large) => `
    <label class="rp-champ ${large ? 'est-large' : ''}">
      <span>${esc(label)}</span>
      <input type="text" data-champ="${cle}" value="${esc(valeur || '')}"
             placeholder="${esc(filigrane || '')}">
    </label>`;
  const i = ctx.info;
  const bien = [i.typeBien, i.surface ? i.surface + ' m²' : '', i.annee ? 'construit en ' + i.annee : '']
    .filter(Boolean).join(' · ');
  return section(1, 'infos', 'Informations générales',
    "Reprises de la fiche projet et du relevé. Corrigez ce qui doit l'être pour le document.", `
    <div class="rp-grille">
      ${l('bien', 'Bien / adresse', ctx.rap.bien, i.bien, true)}
      ${l('maitre_ouvrage', 'Maître d’ouvrage', ctx.rap.maitre_ouvrage, i.maitreOuvrage)}
      ${l('intervenant', 'Intervenant', ctx.rap.intervenant, i.intervenant)}
      <label class="rp-champ">
        <span>Date de la visite</span>
        <input type="text" value="${esc(jour(ctx.rel.date_visite))}" readonly
               title="La date vient du relevé : elle se change dans la check-list">
      </label>
      ${l('meteo', 'Conditions météo', ctx.rap.meteo,
          i.meteo || 'Notée pendant la visite, dans la check-list')}
    </div>
    ${bien ? `<p class="rp-note">Le bien : ${esc(bien)}.</p>` : ''}
    ${coordonnees(i)}
    <p class="rp-source">${manqueFiche(i).length
      ? `La fiche projet ne porte pas encore ${manqueFiche(i).join(', ')}.`
      : 'Tout vient de la fiche projet et du relevé.'}
      <button type="button" class="rp-lien" data-fiche-projet>${manqueFiche(i).length
        ? 'Compléter la fiche projet' : 'Ouvrir la fiche projet'}</button></p>`, ctx);
}

// Ce qui a été noté pendant la visite. ⚠ CE N'EST PAS RECOPIÉ TOUT SEUL dans
// l'objet (09/12/2026) : ces notes sont prises debout devant un mur, en style
// télégraphique, et le rapport part au client. On les POSE sous les yeux au
// moment de rédiger, avec un bouton pour les verser dans le texte — c'est le
// même geste que les points non vérifiés vers les limites.
function notesVisite(ctx) {
  const n = String(ctx.rel.notes || '').trim();
  if (!n) return '';
  const premiere = n.split('\n')[0].trim();
  const deja = String(ctx.rap.objet || '').includes(premiere);
  return `
    <div class="rp-notes-v">
      <p class="rp-notes-v-t">Notes prises pendant la visite
        <button type="button" class="rp-lien" data-reprendre-notes ${deja ? 'disabled' : ''}>
          Reprendre dans l’objet</button></p>
      ${n.split('\n').filter(x => x.trim()).map(x => `<p>${esc(x)}</p>`).join('')}
    </div>`;
}

// 2. Objet et limites.
function secObjet(ctx) {
  const nv = limitesProposees(ctx.rel.id);
  const memeQueProposees = String(ctx.rap.limites || '').trim() === nv.trim();
  return section(2, 'objet', 'Objet et limites de la visite',
    'Ce que vous avez observé, et ce qui n’était pas vérifiable. C’est la section qui vous protège.', `
    ${notesVisite(ctx)}
    <label class="rp-bloc">
      <span>Objet de la visite</span>
      <textarea data-champ="objet" rows="4"
        placeholder="${esc(OBJET_PROPOSE.slice(0, 90))}…">${esc(ctx.rap.objet || '')}</textarea>
    </label>
    <label class="rp-bloc">
      <span>Limites
        ${nv ? `<button type="button" class="rp-lien" data-reprendre-nv
                  ${memeQueProposees ? 'disabled' : ''}>Reprendre les points non vérifiés du relevé</button>` : ''}
      </span>
      <textarea data-champ="limites" rows="4"
        placeholder="Ce qui n&rsquo;a pas pu être regardé, et pourquoi">${esc(ctx.rap.limites || '')}</textarea>
    </label>
    ${nv && !String(ctx.rap.limites || '').trim()
      ? `<p class="rp-avert">Le relevé compte des points non vérifiés qui ne figurent pas encore
           dans les limites.</p>` : ''}`, ctx);
}

// 3. Le tableau des désordres. Une ligne par pathologie, de la priorité la
// plus haute à la plus basse (voir `desordres`).
// ⚠ PLUS DE NUMÉRO DE FICHE DE L'ATLAS (22/12/2026, Élodie) : ni jetons sur la
// ligne, ni choix de la fiche dans le détail. La priorité que la fiche propose
// continue d'être calculée en coulisse (`prioriteDeCouleur`).
function ligneDesordre(d) {
  const ouvert = etat.deplie === d.cle;
  // ⚠ TOUTE LA LIGNE OUVRE LE DETAIL, plus un bouton « Compléter » a viser au
  // bout : on relit un rapport en ouvrant ses desordres l'un apres l'autre, et
  // la cible etait large de quatre-vingts pixels. La barre de couleur a gauche
  // dit la priorite sans rien lire.
  return `
    <div class="rp-d ${d.retenu ? '' : 'est-ecartee'} ${ouvert ? 'est-ouverte' : ''} ${d.priorite ? 'est-' + d.priorite : ''}"
         data-cle="${esc(d.cle)}">
      <div class="rp-d-l" role="button" tabindex="0"
           data-deplier="${esc(d.cle)}" aria-expanded="${ouvert}">
        ${jeton(d.numero, d.code)}
        <div class="rp-d-corps">
          <div class="rp-d-t">
            <b>${esc(d.libelle)}</b>
            <span class="rp-d-piece">${esc(d.piece)}</span>
            ${d.libre ? '<span class="rp-d-libre">ajouté</span>' : ''}
            ${d.retenu ? '' : '<span class="rp-d-hors">écarté du rapport</span>'}
          </div>
          <p class="rp-d-constat">${d.constat
            ? esc(d.constat)
            : '<em>Aucun constat écrit — le relevé n’en portait pas</em>'}</p>
          <div class="rp-d-meta">
            ${pastilleCode(d.code)}
            ${pastillePriorite(d.priorite)}
            ${d.photos.length ? `<span class="rp-d-ph">${d.photos.length} photo${d.photos.length > 1 ? 's' : ''}
              ${d.numerosPhotos.length ? `<em>n° ${d.numerosPhotos.join(', ')}</em>` : ''}</span>` : ''}
            ${d.preconisation.trim() ? '<span class="rp-d-ok">préconisation écrite</span>'
              : '<span class="rp-d-manque">préconisation à écrire</span>'}
          </div>
        </div>
        <span class="rp-d-fl" aria-hidden="true">\u203a</span>
      </div>
      ${ouvert ? detailDesordre(d) : ''}
    </div>`;
}

function detailDesordre(d) {
  return `
    <div class="rp-d-detail">
      <label class="rp-bloc">
        <span>Le désordre, tel qu'il figurera dans le rapport</span>
        <textarea data-constat rows="2"
          placeholder="${esc(d.constatReleve || 'Décrivez le désordre')}">${esc(d.ligne?.desordre || '')}</textarea>
        ${d.constatReleve ? `<em class="rp-d-source">Au relevé : « ${esc(d.constatReleve)} »</em>` : ''}
      </label>
      <!-- ⚠ LA PRIORITE SE POSE EN TROIS BOUTONS, plus dans une liste
           deroulante (08/12/2026) : c'est le meme geste que les trois etats de
           la check-list, et on la change en RELISANT le rapport.
           ⚠ RECLIQUER CELLE QUI EST POSEE REND LA MAIN A LA FICHE. L'option
           vide de la liste (« celle de la fiche : urgent ») faisait ce
           chemin-la, et il ne devait pas disparaitre avec elle : une priorite
           deduite de l'atlas vaut mieux qu'une priorite posee a la main et
           oubliee. -->
      <div class="rp-bloc">
        <span>Priorité${d.prioriteForcee ? '' : d.code ? ' <em>proposée</em>' : ''}</span>
        <div class="rp-prios" role="group" aria-label="Priorité">
          ${ORDRE_PRIORITES.map(k => `
            <button type="button" class="est-${k}" data-priorite="${k}"
              aria-pressed="${d.priorite === k}"
              title="${esc(PRIORITES[k].faire)}">${esc(PRIORITES[k].mot)}</button>`).join('')}
        </div>
        ${d.prioriteForcee && d.code
          ? '<span class="rp-prio-source">Posée à la main : recliquez-la pour revenir à la priorité proposée.</span>'
          : ''}
      </div>
      <!-- ⚠ LA CAUSE SE DIT ICI, A COTE DU CONSTAT QU'ELLE EXPLIQUE. La
           section 4 reste ce qui vaut pour TOUT le batiment ; une fissure de
           facade et un plafond qui se bombe n'ont pas la meme cause, et les
           ecrire ensemble trois sections plus loin obligeait a rappeler de quel
           desordre on parle. Facultative : vide, elle ne sort pas du tout. -->
      <label class="rp-bloc">
        <span>Cause probable <em>facultatif</em></span>
        <textarea data-cause rows="2"
          placeholder="Ce qui explique ce désordre-là">${esc(d.cause)}</textarea>
      </label>
      <label class="rp-bloc">
        <span>Préconisation</span>
        <textarea data-preco rows="3"
          placeholder="Ce qu'il faut faire, et dans quel ordre">${esc(d.preconisation)}</textarea>
      </label>
      ${d.photos.length ? `<div class="rp-d-photos">
        ${d.photos.map((c, i) => `<figure data-photo="${esc(c)}">
          <div class="rp-vign"></div>
          <figcaption>n° ${d.numerosPhotos[i] ?? '—'}</figcaption></figure>`).join('')}
      </div>` : ''}
      <div class="rp-d-actions">
        <button type="button" class="rp-lien" data-retenu>${d.retenu
          ? 'Écarter du rapport' : 'Remettre dans le rapport'}</button>
        ${d.libre ? '<button type="button" class="rp-lien est-danger" data-supprimer>Supprimer cette ligne</button>' : ''}
      </div>
      ${d.retenu ? '' : `<p class="rp-note">Écarté du rapport. Le constat reste dans la check-list&nbsp;:
        la visite continue de dire ce qu'elle a vu.</p>`}
    </div>`;
}

function secDesordres(ctx) {
  const retenus = ctx.d.filter(d => d.retenu).length;
  const corps = ctx.d.length
    ? `<div class="rp-ds">${ctx.d.map(ligneDesordre).join('')}</div>`
    : `<div class="empty">Aucune anomalie dans le relevé.<br>
        <span class="small muted">Un rapport peut très bien conclure « rien à signaler ».
        Vous pouvez aussi ajouter un désordre vu hors check-list.</span></div>`;
  return section(3, 'desordres', 'Désordres constatés',
    `${retenus} retenu${retenus > 1 ? 's' : ''} pour le document, de la priorité la plus haute à la plus basse.`,
    corps + `<div class="form-actions">
      <button type="button" class="btn ghost" data-ajouter>Ajouter un désordre</button></div>`, ctx);
}

// 4. Les hypothèses.
const secHypotheses = (ctx) => section(4, 'hypotheses', 'Hypothèses sur les causes',
  'Ce que vous pensez être à l’origine des désordres. Des hypothèses, pas des conclusions.', `
  <label class="rp-bloc">
    <textarea data-champ="hypotheses" rows="6"
      placeholder="Ex. : la fissuration en pied de façade sud est compatible avec un retrait-gonflement des argiles, aggravé par…">${esc(ctx.rap.hypotheses || '')}</textarea>
  </label>`, ctx);

// 5. Les préconisations, regroupées par priorité — les rouges d'abord.
function secPrecos(ctx) {
  const groupes = parPriorite(ctx.d).filter(g => g.lignes.length);
  if (!groupes.length) {
    return section(5, 'precos', 'Préconisations',
      'Par ordre de priorité.', '<div class="empty">Aucun désordre retenu : rien à préconiser.</div>', ctx);
  }
  return section(5, 'precos', 'Préconisations',
    'Par ordre de priorité, les plus graves d’abord. Écrivez ici ou depuis chaque désordre.',
    groupes.map(g => `
      <div class="rp-groupe rp-groupe-${g.couleur || 'vide'}">
        <div class="rp-groupe-h">
          <b>${esc(g.mot)}</b><span>${esc(g.faire)}</span>
          <em>${g.lignes.length}</em>
        </div>
        ${g.lignes.map(d => `
          <div class="rp-p" data-cle="${esc(d.cle)}">
            <div class="rp-p-t">${jeton(d.numero, d.code)}
              <div><b>${esc(d.libelle)}</b>
                <span>${esc(d.piece)}${d.constat ? ' · ' + esc(d.constat.slice(0, 80)) : ''}</span></div></div>
            <textarea data-preco-groupe rows="2"
              placeholder="Ce qu'il faut faire">${esc(d.preconisation)}</textarea>
          </div>`).join('')}
      </div>`).join(''), ctx);
}

// La conclusion proposée, assemblée à partir de ce que le rapport dit déjà
// (22/12/2026, Élodie : « générer automatiquement la conclusion par rapport aux
// informations données juste avant »). ⚠ C'EST UN BROUILLON, PAS UN JUGEMENT :
// il reprend les désordres par priorité et renvoie aux sections qui portent
// les causes, les préconisations et les limites ; l'intervenant le relit et
// l'ajuste. Aucune IA : les mêmes informations donnent toujours le même texte.
const enListe = (a) => a.length < 2 ? (a[0] || '') : `${a.slice(0, -1).join(', ')} et ${a[a.length - 1]}`;
function conclusionProposee(ctx) {
  const retenus = ctx.d.filter(d => d.retenu);
  const date = jour(ctx.rel.date_visite);
  const visite = date === '—' ? 'À l’issue de la visite' : `À l’issue de la visite du ${date}`;
  // Au fil d'une phrase : « fissures en façade (extérieurs) », pas
  // « Fissures en façade (EXTÉRIEURS) ». Un sigle (« VMC ») garde sa casse.
  const doux = (t) => {
    const x = String(t || '').trim();
    if (x === x.toUpperCase()) return x.charAt(0) + x.slice(1).toLowerCase();
    return /^[A-ZÀ-Ý][a-zà-ÿ]/.test(x) ? x.charAt(0).toLowerCase() + x.slice(1) : x;
  };
  const nomme = (d) => `${doux(d.libelle)}${d.piece && d.piece !== '—' ? ` (${doux(d.piece).toLowerCase()})` : ''}`;
  const out = [];
  if (!retenus.length) {
    out.push(`${visite}, aucun désordre n’a été retenu. Dans les limites de la visite, le bien ne présente pas d’anomalie appelant une intervention.`);
  } else {
    const comptes = ORDRE_PRIORITES
      .map(k => [retenus.filter(d => d.priorite === k).length, PRIORITES[k].mot.toLowerCase()])
      .filter(([n]) => n > 0)
      .map(([n, mot]) => `${n} de priorité ${mot}`);
    out.push(`${visite}, ${retenus.length > 1 ? `${retenus.length} désordres ont été retenus` : 'un désordre a été retenu'}`
      + (comptes.length ? ` : ${enListe(comptes)}.` : '.'));
    const PHRASE = {
      haute: 'À traiter en priorité, pour sécuriser sans attendre',
      moyenne: 'Ensuite, dont la cause est à investiguer',
      basse: 'Enfin, à surveiller et entretenir',
    };
    for (const k of ORDRE_PRIORITES) {
      const l = retenus.filter(d => d.priorite === k);
      if (l.length) out.push(`${PHRASE[k]} : ${enListe(l.map(nomme))}.`);
    }
    const sans = retenus.filter(d => !d.priorite);
    if (sans.length) out.push(`Reste${sans.length > 1 ? 'nt' : ''} à hiérarchiser : ${enListe(sans.map(nomme))}.`);
    if (String(ctx.rap.hypotheses || '').trim() || retenus.some(d => d.cause.trim())) {
      out.push('Les causes probables de ces désordres sont développées en section 4.');
    }
    if (retenus.some(d => d.preconisation.trim())) {
      out.push('Les préconisations accompagnent chaque désordre en section 3, dans l’ordre où elles doivent être mises en œuvre.');
    }
  }
  if (String(ctx.rap.limites || '').trim()) {
    out.push('Ces conclusions valent dans les limites de la visite exposées en section 2.');
  }
  return out.join('\n');
}

// 6. Conclusions et signature.
const secConclusions = (ctx) => section(6, 'conclusions', 'Conclusions et signature',
  'Ce que le client doit retenir, en quelques lignes.', `
  <label class="rp-bloc">
    <span>Conclusion
      <button type="button" class="rp-lien" data-proposer-conclusion>Générer à partir du rapport</button>
    </span>
    <textarea data-champ="conclusions" rows="7"
      placeholder="Ex. : le bâtiment ne présente pas de désordre structurel mettant en cause sa stabilité. Deux points demandent une intervention…">${esc(ctx.rap.conclusions || '')}</textarea>
  </label>
  <div class="rp-grille">
    <label class="rp-champ">
      <span>Lieu</span>
      <input type="text" data-champ="lieu_signature" value="${esc(ctx.rap.lieu_signature || '')}"
             placeholder="Ville de signature">
    </label>
    <label class="rp-champ">
      <span>Date</span>
      <input type="date" data-champ="date_signature" value="${esc(ctx.rap.date_signature || '')}">
    </label>
    <label class="rp-champ">
      <span>Signé par</span>
      <input type="text" value="${esc(ctx.t.intervenant || '')}" readonly
             title="L'intervenant se corrige dans la section 1">
    </label>
  </div>`, ctx);

// ⚠ LA BARRE RESTE SOUS L'OEIL (`sticky`, voir css/app.css) : on relit un
// rapport en defilant, et les deux gestes qui suivent - revoir le document,
// retourner au releve - n'ont pas a se chercher en haut de page.
function barreBasse(rel, rap) {
  return `
    <div class="rp-barre">
      <span class="rp-barre-etat">${rap.statut === 'finalise'
        ? 'Rapport <b>finalisé</b>' : 'Brouillon <b>enregistré</b>'} · visite du ${esc(jour(rel.date_visite))}</span>
      <a class="btn ghost" href="#/btp/expertise-checklist?visite=${esc(rel.id)}">Ouvrir la check-list</a>
      <button type="button" class="btn" data-apercu>Aperçu du document</button>
    </div>`;
}

// ⚠ CE QUI NE PEUT SE FAIRE QU'APRES LE RENDU : l'anneau part de sa valeur
// precedente et monte. Une transition CSS ne s'anime pas sur un element qui
// vient de naitre - la valeur cible doit lui etre posee une image plus tard.
function apresRendu(root) {
  const anneau = root.querySelector('[data-anneau]');
  if (!anneau) return;
  const cible = anneau.dataset.anneau;
  requestAnimationFrame(() => { anneau.style.strokeDashoffset = cible; });
  partVue = Number(anneau.dataset.part) || 0;
}

// ------------------------------------------------------------ le document

// Les couleurs de priorité du document. ⚠ ÉCRITES ICI, DANS LE DOCUMENT, ET
// PAS DANS css/app.css : la feuille commune est partagée avec d'autres
// sessions de travail, et le <style> voyage avec l'article jusque dans la zone
// d'impression (`#print-root` en reçoit une copie). `print-color-adjust` y est
// déjà posé pour tout le document imprimé.
const STYLE_PRIORITES = `<style>
  .rp-doc .rp-doc-f { border-left-width: 5px; }
  .rp-doc .rp-doc-f-rouge  { border-color: #f1c9c3; border-left-color: #c8483c; }
  .rp-doc .rp-doc-f-orange { border-color: #eedbb8; border-left-color: #d48a1c; }
  .rp-doc .rp-doc-f-vert   { border-color: #c7e5d5; border-left-color: #12805c; }
  .rp-doc .rp-doc-f-vide   { border-left-color: #b9bccd; }
  .rp-doc .rp-doc-f-rouge  .rp-doc-f-h { background: #fdf1ef; border-bottom-color: #f1c9c3; }
  .rp-doc .rp-doc-f-orange .rp-doc-f-h { background: #fdf6ea; border-bottom-color: #eedbb8; }
  .rp-doc .rp-doc-f-vert   .rp-doc-f-h { background: #eef8f2; border-bottom-color: #c7e5d5; }
  .rp-doc .rp-doc-f-rouge  .rp-doc-f-n { background: #c8483c; }
  .rp-doc .rp-doc-f-orange .rp-doc-f-n { background: #d48a1c; }
  .rp-doc .rp-doc-f-vert   .rp-doc-f-n { background: #12805c; }
  .rp-doc .rp-doc-f-vide   .rp-doc-f-n { background: #8c8fa8; }
  .rp-doc .rp-doc-groupe { display: flex; align-items: baseline; gap: 10px; margin: 16px 0 8px;
    padding-bottom: 5px; border-bottom: 2px solid #b9bccd; font-size: 12px; break-after: avoid; page-break-after: avoid; }
  .rp-doc .rp-doc-groupe b { font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
  .rp-doc .rp-doc-groupe span { color: #5b6075; }
  .rp-doc .rp-doc-groupe em { margin-left: auto; font-style: normal; font-size: 11px; color: #8c8fa8; }
  .rp-doc .rp-doc-groupe-rouge  { border-bottom-color: #c8483c; } .rp-doc .rp-doc-groupe-rouge  b { color: #c8483c; }
  .rp-doc .rp-doc-groupe-orange { border-bottom-color: #d48a1c; } .rp-doc .rp-doc-groupe-orange b { color: #a96c10; }
  .rp-doc .rp-doc-groupe-vert   { border-bottom-color: #12805c; } .rp-doc .rp-doc-groupe-vert   b { color: #12805c; }
  .rp-doc .rp-doc-groupe-vide b { color: #8c8fa8; }
</style>`;

// Le document tel qu'il sort à l'impression. ⚠ IL N'EST PAS UNE SECONDE
// VERSION DE L'ÉCRAN : il lit exactement le même calcul (`desordres`), donc il
// ne peut pas en dire autre chose. Ce qui change est ce qu'on retire — les
// boutons, les champs vides, les avertissements de rédaction.
function documentHtml(ctx) {
  const t = ctx.t, rap = ctx.rap;
  const retenus = ctx.d.filter(d => d.retenu);

  const lignesTexte = (s) => String(s || '').split('\n').filter(l => l.trim())
    .map(l => `<p>${esc(l)}</p>`).join('');

  const info = (label, valeur, large) => `
    <div${large ? ' class="rp-doc-large"' : ''}><dt>${esc(label)}</dt>
      <dd>${valeur ? esc(valeur) : '<span class="rp-doc-vide">—</span>'}</dd></div>`;
  // Les coordonnées ne sortent QUE si elles existent : une ligne
  // « Téléphone — » sur un document remis au client se lit comme un oubli,
  // alors que le rapport n'en a pas besoin pour valoir.
  const siInfo = (label, valeur, large) => valeur ? info(label, valeur, large) : '';

  const titreSec = (n, t2) => `<h2 class="rp-doc-sec"><span>${n}</span>${esc(t2)}</h2>`;

  const pastille = (d) => {
    const pr = d.priorite ? PRIORITES[d.priorite] : null;
    return `<span class="rp-doc-code rp-doc-code-${pr ? pr.couleur : 'vide'}">${pr
      ? esc(pr.mot) : 'À définir'}</span>`;
  };
  const prec = (d) => d.preconisation.trim() ? esc(d.preconisation)
    : '<span class="rp-doc-vide">Préconisation à écrire.</span>';

  // ⚠ UNE FICHE PAR DÉSORDRE, ET SA PHOTO AVEC LUI (mise en page validée le
  // 09/12/2026). Le constat était dans un tableau, sa préconisation dans une
  // liste triée autrement et sa photo dans une planche en fin de document :
  // pour savoir quoi faire du désordre n° 3, il fallait trois allers-retours.
  // ⚠ LA PRIORITÉ SE VOIT AVANT DE SE LIRE (22/12/2026, Élodie) : barre de
  // couleur à gauche, en-tête teinté, numéro dans la couleur. Les désordres
  // arrivant déjà triés (`desordres`), un intertitre ouvre chaque priorité ;
  // c'est ce qui a rendu inutile l'ancienne section « Dans quel ordre
  // traiter », qui redisait la même liste.
  const couleurDe = (d) => (d.priorite ? PRIORITES[d.priorite].couleur : 'vide');
  const ficheDesordre = (d) => `
    <section class="rp-doc-f rp-doc-f-${couleurDe(d)}">
      <div class="rp-doc-f-h">
        <span class="rp-doc-f-n">${num(d.numero)}</span>
        <span class="rp-doc-f-t">${esc(d.libelle)}
          <em>${esc(d.piece)}</em></span>
        ${pastille(d)}
      </div>
      <div class="rp-doc-f-c">
        <dl class="rp-doc-f-txt">
          <dt>Constat</dt><dd>${esc(d.constat || d.libelle)}</dd>
          ${/* ⚠ PAS DE LIGNE VIDE SUR UN DOCUMENT REMIS AU CLIENT : une
                « Cause probable — » se lit comme un oubli, alors que tous les
                désordres n'en appellent pas une. */ ''}
          ${d.cause.trim() ? `<dt>Cause probable</dt><dd>${esc(d.cause)}</dd>` : ''}
          <dt>Préconisation</dt><dd>${prec(d)}</dd>
        </dl>
        ${d.photos.length ? `<div class="rp-doc-f-ph">${d.photos.map((c, i) => `
          <figure data-photo="${esc(c)}"><div class="rp-vign"></div>
            <figcaption>n° ${d.numerosPhotos[i]}</figcaption></figure>`).join('')}</div>` : ''}
      </div>
    </section>`;

  // Ce qu'il faut retenir : RIEN QUI NE SE COMPTE. Les mots du jugement sont
  // dans les conclusions, que l'intervenant écrit lui-même.
  const cliches = retenus.reduce((n, d) => n + d.photos.length, 0);
  const cases = [
    ...ORDRE_PRIORITES.map(k => [retenus.filter(d => d.priorite === k).length,
      `Priorité ${PRIORITES[k].mot.toLowerCase()}`, PRIORITES[k].couleur]),
    [retenus.filter(d => !d.priorite).length, 'À définir', null],
    [cliches, cliches > 1 ? 'Clichés' : 'Cliché', null],
  ].filter(([n]) => n > 0);

  return `
  <article class="rp-doc">
    ${STYLE_PRIORITES}
    <header class="rp-doc-tete">
      <img class="rp-doc-logo" src="${LOGO}" alt="BTP Expertise">
      <div class="rp-doc-ident"><b>Rapport de visite</b>Visite du ${esc(jour(ctx.rel.date_visite))}</div>
    </header>
    <div class="rp-doc-filet"></div>

    <div class="rp-doc-titre">
      <p class="rp-doc-sur">Rapport de visite d'expertise</p>
      <h1>${esc(t.maitreOuvrage || 'Rapport de visite')}</h1>
      <p class="rp-doc-lieu">${esc([t.bien, `visite du ${jour(ctx.rel.date_visite)}`, t.intervenant]
        .filter(x => x && x !== '—').join(' · '))}</p>
    </div>

    ${retenus.length ? `
      <div class="rp-doc-retenir">
        <h3>Ce qu'il faut retenir</h3>
        <p>${retenus.length > 1
          ? `${retenus.length} désordres ont été retenus à l'issue de la visite.`
          : 'Un désordre a été retenu à l\'issue de la visite.'}</p>
        <div class="rp-doc-cases">
          ${cases.map(([n, mot, couleur]) => `
            <div class="rp-doc-case${couleur ? ` rp-doc-case-${couleur}` : ''}">
              <b>${n}</b><span>${esc(mot)}</span></div>`).join('')}
        </div>
      </div>` : ''}

    ${titreSec(1, 'Informations générales')}
    <dl class="rp-doc-infos">
      ${info('Bien / adresse', t.bien, true)}
      ${info('Maître d’ouvrage', t.maitreOuvrage)}
      ${info('Intervenant', t.intervenant)}
      ${siInfo('Téléphone', t.telephone)}
      ${siInfo('Courriel', t.email)}
      ${t.adresseClient && t.adresseClient !== t.bien
        ? info('Adresse du client', t.adresseClient) : ''}
      ${info('Date de la visite', jour(ctx.rel.date_visite))}
      ${siInfo('Conditions météo', t.meteo, true)}
    </dl>

    ${titreSec(2, 'Objet et limites de la visite')}
    <div class="rp-doc-texte">${lignesTexte(rap.objet) || '<p class="rp-doc-vide">Objet non renseigné.</p>'}</div>
    ${String(rap.limites || '').trim()
      ? `<div class="rp-doc-limites"><b>Limites de la visite</b>${lignesTexte(rap.limites)}</div>` : ''}

    ${titreSec(3, 'Désordres constatés')}
    ${retenus.length
      ? retenus.map((d, i) => {
          const avant = retenus[i - 1];
          const neuf = !avant || avant.priorite !== d.priorite;
          const pr = d.priorite ? PRIORITES[d.priorite] : null;
          const n = retenus.filter(x => x.priorite === d.priorite).length;
          return (neuf ? `<p class="rp-doc-groupe rp-doc-groupe-${couleurDe(d)}">
              <b>${pr ? `Priorité ${esc(pr.mot.toLowerCase())}` : 'Priorité à définir'}</b>
              ${pr ? `<span>${esc(pr.faire)}</span>` : ''}<em>${n} désordre${n > 1 ? 's' : ''}</em></p>` : '')
            + ficheDesordre(d);
        }).join('')
      : '<p class="rp-doc-rien">Aucun désordre retenu à l\'issue de la visite.</p>'}

    ${titreSec(4, 'Hypothèses sur les causes')}
    <div class="rp-doc-texte">${lignesTexte(rap.hypotheses)
      || '<p class="rp-doc-vide">Hypothèses non renseignées.</p>'}</div>

    ${titreSec(5, 'Conclusions')}
    <div class="rp-doc-texte">${lignesTexte(rap.conclusions)
      || '<p class="rp-doc-vide">Conclusions non renseignées.</p>'}</div>

    <div class="rp-doc-signature">
      <div><span>Lieu et date</span><b>${esc([rap.lieu_signature, jour(rap.date_signature)]
        .filter(x => x && x !== '—').join(', ') || '—')}</b></div>
      <div><span>L'intervenant</span><b>${esc(t.intervenant || '—')}</b></div>
    </div>

    <div class="rp-doc-pied"><i></i>
      <span>${esc(CABINET_PIED.ligne1)}</span>
      <span>${esc(CABINET_PIED.ligne2)}</span></div>
  </article>`;
}

// ⚠ LES PHOTOS SE CHARGENT APRÈS L'OUVERTURE : leur adresse est signée et se
// demande au serveur, alors que le rendu est synchrone. C'est aussi pourquoi
// l'impression part de l'aperçu — les images y sont déjà résolues, et un
// document imprimé avec des cadres vides est un document à refaire.
async function chargerPhotos(root) {
  const figures = [...root.querySelectorAll('figure[data-photo]')];
  await Promise.all(figures.map(async (f) => {
    const zone = f.querySelector('.rp-vign');
    const brut = f.dataset.photo;
    try {
      const url = /^(data:|https?:)/.test(brut) ? brut : await db.fileUrl(brut, { bucket: SEAU_RELEVES });
      zone.innerHTML = `<img src="${esc(url)}" alt="Photo de visite">`;
    } catch (e) {
      zone.innerHTML = `<span class="rp-vign-ko" title="${esc(e.message || '')}">introuvable</span>`;
    }
  }));
}

function apercu(ctx) {
  const m = openModal('Aperçu du rapport', `
    <div class="rp-apercu">${documentHtml(ctx)}</div>
    <div class="form-actions">
      <button type="button" class="btn ghost" data-close>Fermer</button>
      <button type="button" class="btn primary" id="rp-imprimer">Imprimer / PDF</button>
    </div>`, { wide: true, onOpen: (el) => chargerPhotos(el) });

  m.querySelector('#rp-imprimer').onclick = () => {
    // ⚠ ON RÉUTILISE LA MÉCANIQUE D'IMPRESSION DU CRM (`#print-root` +
    // `body.impression`, déjà en place pour les fiches DTU) : une seconde façon
    // d'imprimer aurait fini par ne plus se comporter comme la première.
    const doc = m.querySelector('.rp-doc');
    const zone = document.getElementById('print-root')
      || Object.assign(document.createElement('div'), { id: 'print-root' });
    zone.innerHTML = '';
    zone.appendChild(doc.cloneNode(true));
    if (!zone.parentNode) document.body.appendChild(zone);

    // ⚠ LES MARGES DE LA FEUILLE SE POSENT ICI, ET PAS DANS LA FEUILLE DE
    // STYLE. Le CRM declare deja `@page { size: A4; margin: 0 }` pour les
    // fiches DTU, qui ont leur propre gabarit pleine page — et `@page` ne sait
    // lire ni une classe ni un parent, donc une seconde regle dans le fichier
    // l'emporterait sur la leur et casserait leur impression. On pose donc la
    // regle le temps du tirage et on la retire apres.
    //
    // Sans elle le rapport sort avec un texte colle aux quatre bords : vu sur
    // le PDF, jamais a l'ecran, et c'est un document qu'on remet a un client.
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

export const btpRapportPage = {
  title: () => 'BTP Expertise — Rapport expertise',

  render(root) {
    if (guard(root)) return {};
    const coquille = poserEspace(root);
    Object.assign(etat, lireAdresse());
    // ⚠ VENU D'UNE FICHE PROJET : on ouvre LE rapport de cette affaire, pas la
    // liste de toutes les visites. Sans visite, la liste s'affiche avec son
    // message - et son bouton renvoie a la check-list DE CETTE AFFAIRE, pour ne
    // pas perdre le dossier en route.
    if (etat.affaire && !etat.ouvert) {
      const r = releveDeLAffaire(etat.affaire);
      if (r) { etat.ouvert = r.id; etat.affaire = null; }
    }

    // Le contexte : tout ce dont les sections ont besoin, calculé une fois.
    const contexte = (rel, rap) => ({
      rel, rap, t: enTete(rel, rap), info: enTete(rel, null),
      d: desordres(rel.id, rap),
    });

    const q = (s) => [...root.querySelectorAll(s)];

    function dessine() {
      ecrireAdresse(etat);

      const rel = etat.ouvert ? db.byId('btp_releves', etat.ouvert) : null;
      if (etat.ouvert && !rel) {
        // Une visite qui n'existe pas ramène à la liste : un écran vide se lit
        // comme une panne.
        etat.ouvert = null;
        toast('Cette visite n’existe pas ou ne vous est pas accessible', 'warn');
        return dessine();
      }

      if (!rel) {
        root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Rapport expertise', vueListe());
        brancherListe();
        return;
      }

      const rap = rapportDe(rel.id);
      if (!rap) {
        root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Rapport expertise', vueDemarrer(rel));
        q('[data-demarrer]').forEach(b => b.onclick = async () => {
          b.disabled = true;
          try { await creerRapport(rel.id); toast('Rapport ouvert'); dessine(); }
          catch (e) {
            b.disabled = false;
            // ⚠ « relation "public.btp_rapports" does not exist » NE DIT RIEN À
            // QUI OUVRE L'ÉCRAN. Les tables du rapport s'installent par une
            // migration, et tant qu'elle n'est pas passée le reste du CRM
            // fonctionne (une table absente est chargée vide, `db.load` le dit
            // en console et continue) : seul CE bouton échoue. Il doit donc
            // nommer la cause au lieu de renvoyer le message de la base.
            const brut = String(e.message || '');
            toast(/does not exist|schema cache/i.test(brut)
              ? "Les rapports ne sont pas encore installés sur cet espace. Prévenez Mickael : la mise à jour de la base n'est pas passée."
              : brut, 'err');
          }
        });
        // ⚠ ET L'AFFAIRE AVEC : `etat.affaire` fixe le rendu sur « aucune visite
        // sur ce dossier ». Sans cette ligne, « Toutes les visites » redessinait
        // le meme ecran et le bouton avait l'air casse.
        q('[data-liste]').forEach(b => b.onclick = () => { etat.ouvert = null; etat.affaire = null; dessine(); });
        // ⚠ VENU DE LA CHECK-LIST, ON NE REDEMANDE PAS (11/12/2026, Élodie :
        // « quand je clique sur rédiger le rapport, je veux que ça ouvre
        // directement la partie pour rédiger le rapport »). Le bouton de la
        // check-list disait déjà « Rédiger le rapport » : cet écran le faisait
        // répéter. On appuie sur le bouton à sa place - même verrou contre la
        // double création, même message si la base refuse. Ouvert autrement
        // (liste des visites, fiche projet), l'écran reste tel quel.
        if (etat.rediger) { etat.rediger = false; q('[data-demarrer]')[0]?.click(); }
        return;
      }

      const ctx = contexte(rel, rap);
      root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Rapport expertise', `
        ${bandeau(rel, rap, ctx)}
        <div class="rp-corps">
          <div class="rp-plan">
            ${rail(ctx)}
            <div class="rp-secs">
              ${secInfos(ctx)}
              ${secObjet(ctx)}
              ${secDesordres(ctx)}
              ${secHypotheses(ctx)}
              ${secPrecos(ctx)}
              ${secConclusions(ctx)}
            </div>
          </div>
          ${barreBasse(rel, rap)}
        </div>`);
      brancherRapport(ctx);
      chargerPhotos(root);
      apresRendu(root);
    }

    // ------------------------------------------------------ les branchements

    function brancherListe() {
      // ⚠ LA LISTE AUSSI PORTE UN `data-liste` DEPUIS LE 08/12/2026 : l'ecran
      // « aucune visite sur ce dossier » offre d'elargir a toutes les visites.
      // Sans cette ligne le bouton existait et ne faisait rien - les deux
      // autres branchements de `data-liste` sont dans les vues de detail.
      q('[data-liste]').forEach(b => b.onclick = () => { etat.affaire = null; dessine(); });
      q('[data-ouvrir]').forEach(c => {
        const aller = () => { etat.ouvert = c.dataset.ouvrir; etat.deplie = null; dessine(); };
        c.onclick = aller;
        c.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aller(); } };
      });
    }

    // ⚠ LES CHAMPS S'ENREGISTRENT AU `change`, JAMAIS À LA FRAPPE, et le redessin
    // qui suit est PARTIEL : réécrire l'écran entier à chaque caractère ferait
    // perdre le curseur au milieu d'une phrase — c'est l'erreur qu'on a déjà
    // payée sur la check-list.
    function brancherRapport(ctx) {
      const rap = ctx.rap;

      const enregistrer = async (champs, quoi) => {
        try { await majRapport(rap.id, champs); rafraichirTete(); }
        catch (e) { toast(e.message, 'err'); return; }
        if (quoi) toast(quoi, 'ok');
      };

      // ⚠ LE RAIL ET LE BANDEAU, LES DEUX : ils disent tous deux ou en est le
      // rapport, et n'en rafraichir qu'un laissait l'autre sur l'etat d'avant
      // la saisie. On ne réécrit qu'eux — réécrire l'écran entier à chaque
      // caractère ferait perdre le curseur au milieu d'une phrase.
      const rafraichirTete = () => {
        const frais = contexte(ctx.rel, rapportDe(ctx.rel.id));
        const tete = root.querySelector('.rp-tete');
        if (!tete) return;
        tete.outerHTML = bandeau(frais.rel, frais.rap, frais);
        const r = root.querySelector('.rp-rail');
        if (r) r.outerHTML = rail(frais);
        brancherTete(frais);
        apresRendu(root);
      };

      const brancherTete = (c) => {
        q('[data-apercu]').forEach(b => b.onclick = () => apercu(contexte(c.rel, rapportDe(c.rel.id))));
        q('[data-liste]').forEach(b => b.onclick = () => { etat.ouvert = null; etat.affaire = null; etat.deplie = null; dessine(); });
        // ⚠ LA SECTION VISEE S'ALLUME UNE SECONDE : un defilement de huit cents
        // pixels ne dit pas, a l'arrivee, ou l'on a atterri.
        q('[data-repli]').forEach(b => b.onclick = () => {
          etat.railOuvert = !etat.railOuvert;
          rafraichirTete();
        });
        q('[data-aller]').forEach(b => b.onclick = () => {
          const cible = root.querySelector('#' + b.dataset.aller);
          if (!cible) return;
          // Choisir une section referme le sommaire deroule sur telephone :
          // on l'a ouvert POUR choisir.
          etat.railOuvert = false;
          q('.rp-etape').forEach(x => x.classList.toggle('on', x === b));
          cible.scrollIntoView({ behavior: 'smooth', block: 'start' });
          cible.classList.add('est-visee');
          setTimeout(() => cible.classList.remove('est-visee'), 1400);
        });
        q('[data-statut]').forEach(b => b.onclick = async () => {
          const r = rapportDe(c.rel.id);
          const vers = r.statut === 'finalise' ? 'brouillon' : 'finalise';
          if (vers === 'finalise') {
            const e = etatRapport(c.rel.id);
            const manque = [
              e.sansPriorite ? `${e.sansPriorite} désordre(s) sans priorité` : '',
              e.sansPreconisation ? `${e.sansPreconisation} désordre(s) sans préconisation` : '',
              String(r.conclusions || '').trim() ? '' : 'pas de conclusions',
            ].filter(Boolean);
            // ⚠ ON PRÉVIENT, ON N'INTERDIT PAS : un rapport peut être finalisé
            // sans préconisation (« rien à signaler »), et bloquer forcerait à
            // écrire n'importe quoi pour passer.
            if (manque.length && !await confirmer(
              `Il reste : ${manque.join(', ')}. Marquer quand même comme finalisé ?`)) return;
          }
          await majRapport(r.id, { statut: vers });
          toast(vers === 'finalise' ? 'Rapport finalisé' : 'Repassé en brouillon', 'ok');
          dessine();
        });
      };
      brancherTete(ctx);

      // Les champs de l'en-tête et des sections de texte.
      q('[data-champ]').forEach(ch => {
        ch.onchange = () => enregistrer({ [ch.dataset.champ]: ch.value.trim() || null });
      });

      q('[data-fiche-projet]').forEach(b => b.onclick = () => {
        const deal = ctx.info.dealId ? db.byId('deals', ctx.info.dealId) : null;
        if (!deal) return toast('Cette visite n’est rattachée à aucune affaire', 'warn');
        // La vraie fiche, pas une copie : le formulaire en quatre étapes de
        // btp-projet.js. `dessine` au retour, pour que ce qui vient d'être
        // saisi apparaisse dans le rapport sans recharger.
        import('./btp-projet.js').then(({ ficheProjet }) => ficheProjet(deal, {}, () => dessine()));
      });

      q('[data-reprendre-notes]').forEach(b => b.onclick = async () => {
        const txt = String(ctx.rel.notes || '').trim();
        const zone = root.querySelector('[data-champ="objet"]');
        if (!zone || !txt) return;
        const deja = String(zone.value || '').trim();
        zone.value = deja ? deja + '\n' + txt : txt;
        await enregistrer({ objet: zone.value }, 'Notes de visite reprises');
        dessine();
      });

      q('[data-proposer-conclusion]').forEach(b => b.onclick = async (e) => {
        e.preventDefault();
        const zone = root.querySelector('[data-champ="conclusions"]');
        if (!zone) return;
        const txt = conclusionProposee(ctx);
        // ⚠ ON N'ÉCRASE PAS EN SILENCE ce que l'intervenant a déjà rédigé.
        if (String(zone.value || '').trim() && zone.value.trim() !== txt
          && !await confirmer('Remplacer la conclusion déjà écrite par celle générée à partir du rapport ?')) return;
        zone.value = txt;
        await enregistrer({ conclusions: txt }, 'Conclusion générée : relisez-la et ajustez-la');
        dessine();
      });

      q('[data-reprendre-nv]').forEach(b => b.onclick = async () => {
        const txt = limitesProposees(ctx.rel.id);
        const zone = root.querySelector('[data-champ="limites"]');
        const deja = String(zone.value || '').trim();
        // On AJOUTE à ce qui est écrit plutôt que de l'écraser : un expert a
        // souvent déjà noté une limite que le relevé ne connaît pas.
        zone.value = deja && !deja.includes(txt.split('\n')[0]) ? deja + '\n' + txt : txt;
        await enregistrer({ limites: zone.value }, 'Points non vérifiés repris');
        dessine();
      });

      // ---- les désordres
      const ecrire = async (d, champs) => {
        try {
          if (d.libre) await db.update('btp_rapport_lignes', d.ligne.id, champs);
          else await ecrireLigne(rap.id, d.cle, champs);
        } catch (e) { toast(e.message, 'err'); return false; }
        return true;
      };
      const parCle = (cle) => ctx.d.find(x => x.cle === cle);

      // ⚠ CETTE LIGNE N'EST PAS UN <button> ET NE PEUT PAS L'ETRE : elle porte
      // les jetons de fiche, qui sont eux-memes des boutons. Un <button> dans
      // un <button> est recoupe par l'analyseur HTML — la moitie de la carte
      // partait alors hors de la colonne, sans la moindre erreur (08/12/2026).
      // D'ou role/tabindex a la main, et un clic qui laisse passer les jetons.
      q('[data-deplier]').forEach(b => {
        const basculer = (e) => {
          if (e.target.closest('[data-planche], a, input, textarea, select')) return;
          etat.deplie = etat.deplie === b.dataset.deplier ? null : b.dataset.deplier;
          dessine();
        };
        b.onclick = basculer;
        b.onkeydown = (e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          basculer(e);
        };
      });

      q('.rp-d.est-ouverte').forEach(bloc => {
        const d = parCle(bloc.dataset.cle);
        if (!d) return;
        const t = (s) => bloc.querySelector(s);

        t('[data-constat]').onchange = (e) =>
          ecrire(d, { desordre: e.target.value.trim() || null }).then(() => dessine());
        t('[data-cause]').onchange = (e) =>
          ecrire(d, { cause: e.target.value.trim() || null }).then(() => dessine());
        t('[data-preco]').onchange = (e) =>
          ecrire(d, { preconisation: e.target.value.trim() || null }).then(() => dessine());
        bloc.querySelectorAll('[data-priorite]').forEach(p => p.onclick = () => {
          // Recliquer celle qui est posee a la main rend la main a la fiche.
          const vers = d.ligne?.priorite === p.dataset.priorite ? null : p.dataset.priorite;
          ecrire(d, { priorite: vers }).then(() => dessine());
        });
        t('[data-fiche]')?.addEventListener('change', (e) =>
          ecrire(d, { fiche_numero: e.target.value ? Number(e.target.value) : null }).then(() => dessine()));
        t('[data-retenu]').onclick = async () => {
          if (await ecrire(d, { retenu: !d.retenu })) dessine();
        };
        t('[data-supprimer]')?.addEventListener('click', async () => {
          if (!await confirmer('Supprimer cette ligne ajoutée au rapport ?')) return;
          try { await retirerLigne(d.ligne.id); etat.deplie = null; dessine(); }
          catch (e) { toast(e.message, 'err'); }
        });
      });

      // La préconisation se saisit aussi depuis la section 5, où on les rédige
      // toutes d'affilée — c'est le geste réel, et il faut deux portes.
      q('[data-preco-groupe]').forEach(z => {
        const d = parCle(z.closest('.rp-p').dataset.cle);
        z.onchange = () => ecrire(d, { preconisation: z.value.trim() || null }).then(() => dessine());
      });

      q('[data-ajouter]').forEach(b => b.onclick = () => ajouterDesordre(rap.id, dessine));

      // Les planches de l'atlas s'ouvrent par-dessus, comme dans la check-list.
      q('[data-planche]').forEach(b => b.onclick = () => ouvrirPlanche(Number(b.dataset.planche)));
    }

    dessine();
    return { destroy: coquille.retirer };
  },
};

// L'écran d'un relevé qui n'a pas encore de rapport : on dit ce que le rapport
// va reprendre AVANT de le créer, pour que le bouton soit une décision et non
// un saut dans le vide.
function vueDemarrer(rel) {
  const t = enTete(rel, null);
  const b = bilan(rel.id);
  const nv = limitesProposees(rel.id);
  return `
    <div class="card">
      <div class="card-head"><h2>Rapport de visite</h2>
        <button type="button" class="rp-retour" data-liste>Toutes les visites</button></div>
      <div class="rp-demarrer">
        <p class="rp-demarrer-t"><b>${esc(t.maitreOuvrage || 'Sans nom')}</b>
          ${esc(t.bien || '')} · visite du ${esc(jour(rel.date_visite))}</p>
        <p>Le rapport reprendra tout seul&nbsp;:</p>
        <ul>
          <li><b>${b.anomalies}</b> désordre${b.anomalies > 1 ? 's' : ''} relevé${b.anomalies > 1 ? 's' : ''},
            avec leur fiche, leur code couleur et leurs photos</li>
          <li><b>${b.photos}</b> photo${b.photos > 1 ? 's' : ''}, numérotée${b.photos > 1 ? 's' : ''} pour le reportage</li>
          <li>l'adresse du bien, le maître d'ouvrage et l'intervenant, depuis la fiche projet</li>
          ${nv ? `<li><b>${b.nv}</b> point${b.nv > 1 ? 's' : ''} non vérifié${b.nv > 1 ? 's' : ''},
            proposé${b.nv > 1 ? 's' : ''} dans les limites de la visite</li>` : ''}
        </ul>
        <div class="form-actions">
          <a class="btn ghost" href="#/btp/expertise-checklist?visite=${esc(rel.id)}">Revoir la check-list</a>
          <button type="button" class="btn primary" data-demarrer>Rédiger le rapport</button>
        </div>
      </div>
    </div>`;
}

// Ajouter un désordre que la check-list ne demandait pas.
function ajouterDesordre(rapportId, apres) {
  const m = openModal('Ajouter un désordre', `
    <div class="rp-grille">
      <label class="rp-champ est-large"><span>Désordre constaté</span>
        <input type="text" id="ad-lib" placeholder="Ex. : linteau de garage fissuré sur toute sa longueur"></label>
      <label class="rp-champ"><span>Pièce / zone</span>
        <input type="text" id="ad-piece" placeholder="Ex. : garage"></label>
      <label class="rp-champ"><span>Fiche de l'atlas (facultatif)</span>
        <input type="number" id="ad-fiche" min="1" max="99" placeholder="N°"></label>
      <label class="rp-champ"><span>Priorité</span>
        <select id="ad-prio">
          <option value="">— à définir</option>
          ${ORDRE_PRIORITES.map(k => `<option value="${k}">${esc(PRIORITES[k].mot)}</option>`).join('')}
        </select></label>
    </div>
    <div class="form-actions">
      <button type="button" class="btn ghost" data-close>Annuler</button>
      <button type="button" class="btn primary" id="ad-ok">Ajouter</button>
    </div>`);

  m.querySelector('#ad-ok').onclick = async () => {
    const lib = m.querySelector('#ad-lib').value.trim();
    if (!lib) return toast('Décrivez le désordre', 'warn');
    const n = Number(m.querySelector('#ad-fiche').value) || null;
    const f = n ? db.t('btp_atlas_fiches').find(x => x.numero === n) : null;
    try {
      await ajouterLigneLibre(rapportId, {
        desordre_libre: lib,
        piece: m.querySelector('#ad-piece').value.trim() || null,
        fiche_numero: n,
        code_couleur: f?.code_couleur || null,
        priorite: m.querySelector('#ad-prio').value || null,
      });
      closeModal(); toast('Désordre ajouté', 'ok'); apres();
    } catch (e) { toast(e.message, 'err'); }
  };
}
