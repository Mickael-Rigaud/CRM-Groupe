// Le rapport de suivi d'une mission AMO — BTP Expertise.
//
// ⚠ IL SE LIT DU SUIVI, IL NE LE RECOPIE PAS. Trois des six sections ne se
// saisissent pas ici : l'avancement des phases, les vigilances et ce qui reste
// à faire viennent de `btp_amo_suivi`, rempli point par point dans la
// check-list AMO. Une deuxième case où les retaper serait une deuxième vérité —
// et c'est le document remis au client qui finirait par mentir. Elles portent
// l'étiquette « repris du suivi » et un bouton vers la check-list.
//
// ⚠ ET CE N'EST PAS LE RAPPORT D'EXPERTISE SOUS UN AUTRE NOM. Celui-là rend
// compte d'une VISITE : une date, des désordres, des photos, un relevé. Celui-ci
// rend compte d'une MISSION qui dure six phases sur plusieurs mois : il se
// rattache à l'affaire, il n'a pas de relevé, et il se RÉÉDITE à chaque jalon
// au lieu de se dupliquer. D'où un seul rapport par mission (contrainte
// d'unicité en base, lot 15).
//
// ⚠ LA MISE EN PAGE DU DOCUMENT EST CELLE DU RAPPORT D'EXPERTISE, aux classes
// près : `.rp-doc-*` (css/app.css), validée par Élodie le 09/12/2026. Deux
// documents du même cabinet qui ne montent pas de la même encre se lisent comme
// deux cabinets. Seule la couleur d'accent change — orange, la couleur du
// métier AMO (`MISSIONS_BTP.amo`), comme la fiche de mission : c'est ce qui
// distingue les deux documents sur un bureau sans rien réinventer.
import { db } from '../data/db.js';
import { scope } from '../data/scope.js';
import { esc, toast, openModal, confirm as confirmer } from '../ui.js';
import { poserEspace } from './espace.js';
import { cadreDocBtp as cadre, HASH_MISSIONS as HASH_MISSIONS_BTP } from './btp.js';
// ⚠ LE LOGO ET LE PIED DE PAGE DU CABINET NE SE RÉÉCRIVENT PAS ICI : la fiche
// de mission les publie déjà (adresse, téléphone, site). Le jour où le cabinet
// déménage, un seul fichier change.
import { LOGO, CABINET_PIED } from './btp-fiche.js';
import { missionsAmo } from '../data/btp-amo-suivi.js';
import {
  rapportAmoDe, creerRapportAmo, majRapportAmo, enTeteAmo, informationsAmo,
  vigilancesAmo, sansObjetAmo, resteAmo, etatRapportAmo,
  phasesAvecPoints, frontiereDe, OBJET_AMO_PROPOSE, PERIMETRE_AMO_PROPOSE,
} from '../data/btp-amo-rapport.js';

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

const euros = (n) => Number(n)
  ? Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 0 }) + ' €'
  : '';

// ⚠ L'ÉTAT VIT DANS L'ADRESSE, comme sur les trois autres écrans BTP : une
// mission en cours s'envoie par lien, et le bouton « précédent » du navigateur
// fait ce qu'on attend de lui. Le paramètre est `mission` — l'identifiant de
// l'AFFAIRE, le même que la check-list AMO. Pas `affaire` comme côté
// expertise : là-bas il désigne l'affaire dont il faut remonter la visite,
// ici il n'y a pas de visite à remonter.
const lireAdresse = () => {
  const p = new URLSearchParams(location.hash.split('?')[1] || '');
  return { ouvert: p.get('mission') || null, railOuvert: false };
};

function ecrireAdresse(etat) {
  const p = new URLSearchParams();
  if (etat.ouvert) p.set('mission', etat.ouvert);
  const q = p.toString();
  const neuve = '#/btp/amo-rapport' + (q ? '?' + q : '');
  if (location.hash !== neuve) history.replaceState(null, '', neuve);
}

const etat = { ...lireAdresse() };

// ⚠ LES TROIS ETATS DE LA CREATION VIVENT HORS DE `etat` : `ecrireAdresse`
// recopie `etat` dans l'URL, et ces drapeaux n'ont rien a y faire.
//
// ⚠ `creationEnCours` EST POSE AVANT L'ATTENTE, et jamais deduit d'une
// lecture de la table : `dessine` peut repasser pendant l'aller-retour, et un
// garde qui relirait le cache (pas encore ecrit) lancerait une SECONDE
// insertion. Un rapport par mission, ce serait deux.
//
// `creationFaite` retient qu'une insertion a reussi. Si malgre cela la ligne
// ne remonte pas, on ne recommence pas : on relit la table. Rien ne supprime
// un rapport depuis cet ecran, donc ce drapeau n'a pas a etre leve.
const creationEnCours = new Set();
const creationFaite = new Set();
const creationEchouee = new Map();

// ⚠ « relation "public.btp_amo_rapports" does not exist » NE DIT RIEN A QUI
// OUVRE L'ECRAN. La table s'installe par une migration, et tant qu'elle n'est
// pas passee le reste du CRM fonctionne (une table absente est chargee vide) :
// seule la creation du rapport echoue. Elle doit donc nommer la cause au lieu
// de renvoyer le message de la base.
const messageCreation = (err) => {
  const brut = String((err && err.message) || '');
  return /does not exist|schema cache/i.test(brut)
    ? "Les rapports AMO ne sont pas encore installés sur cet espace. Prévenez Mickael : la mise à jour de la base n'est pas passée."
    : (brut || "Le rapport n'a pas pu être ouvert.");
};

// ------------------------------------------------------ la liste des missions

function vueListe() {
  const liste = missionsAmo();
  if (!liste.length) {
    return `<div class="card"><div class="card-head"><h2>Rapports AMO</h2></div>
      <div class="empty">Aucune mission AMO pour l'instant.<br>
        <span class="small muted">Une mission apparaît ici dès que sa fiche projet
        est enregistrée en AMO.</span></div></div>`;
  }

  const carte = (d) => {
    const e = etatRapportAmo(d.id);
    const rap = rapportAmoDe(d.id);
    const i = informationsAmo(d);
    const nom = i.maitreOuvrage || d.title || 'Sans nom';
    const lieu = i.bien && i.bien !== nom ? i.bien : '';
    return `
      <article class="am-carte" data-ouvrir="${esc(d.id)}" tabindex="0" role="button">
        <div class="am-carte-h">
          <div>
            <b>${esc(nom)}</b>
            ${lieu ? `<span>${esc(lieu)}</span>` : ''}
          </div>
          <span class="am-part">${e.pourcent}<em>%</em></span>
        </div>
        <div class="am-jauge"><span style="width:${e.pourcent}%"></span></div>
        <div class="am-carte-c">
          <span><em>Phases</em>${e.phasesCompletes}/${e.phases}</span>
          ${e.vigilances ? `<span class="est-alerte"><em>Vigilance</em>${e.vigilances}</span>` : ''}
          ${/* ⚠ L'ÉTAT DU RAPPORT, PAS CELUI DE LA MISSION : on vient ici pour
                savoir s'il y a un document à rééditer, et la carte doit le dire
                avant qu'on l'ouvre. */ ''}
          <span class="${rap ? '' : 'est-terne'}"><em>Rapport</em>${rap
            ? (rap.statut === 'finalise' ? 'finalisé' : 'brouillon') : 'à ouvrir'}</span>
        </div>
      </article>`;
  };

  return `
    <div class="card">
      <div class="card-head"><h2>Rapports AMO</h2>
        <span class="muted small">${liste.length} mission${liste.length > 1 ? 's' : ''}</span></div>
      <p class="am-intro">Un rapport par mission, réédité à chaque jalon. Il se
        lit du <b>suivi</b> : l'avancement, les vigilances et ce qui reste à
        faire viennent de la check-list AMO, pas d'une seconde saisie.</p>
      <div class="am-liste">${liste.map(carte).join('')}</div>
    </div>`;
}

// ⚠ IL N'Y A PLUS D'ANTICHAMBRE DEVANT LE RAPPORT (11/12/2026, demande reçue en session :
// « quand je choisis un livrable j'ai cette page qui s'ouvre, tu peux enlever
// ca, je veux que ce soit le plus direct et simple possible »). L'ecran
// demandait « voulez-vous ouvrir le rapport ? » alors qu'il n'y a qu'UN
// rapport par mission et qu'on arrive du menu des livrables de la check-list,
// ou le choix vient d'etre fait : ce n'etait pas une question, c'etait un clic
// de plus entre le suivi et le document. Le rapport se cree en arrivant.
//
// Le temps de l'aller-retour, cet ecran-ci. Sans lui la page reste blanche une
// demi-seconde, et un ecran vide se lit comme une panne.
function vueOuverture(deal) {
  const i = informationsAmo(deal);
  return `
    <div class="card">
      <div class="card-head"><h2>Rapport de suivi</h2></div>
      <div class="empty" style="padding:26px 4px">Ouverture du rapport de
        <b>${esc(i.maitreOuvrage || deal.title || 'la mission')}</b>…</div>
    </div>`;
}

// L'ancien ecran de depart, garde POUR LE SEUL CAS OU IL SERVAIT VRAIMENT : la
// creation a echoue, et il faut nommer la cause plutot que laisser une page
// vide. Les liens vers les deux autres livrables restent, ils sont le seul
// chemin de sortie utile depuis ici.
function vueEchecRapport(deal, message, dejaCree) {
  const i = informationsAmo(deal);
  return `
    <div class="card">
      <div class="card-head"><h2>Rapport de suivi</h2></div>
      <div class="empty" style="text-align:left;max-width:620px;margin:0 auto;padding:22px 4px">
        <p style="margin:0 0 10px"><b>${esc(i.maitreOuvrage || deal.title || 'Cette mission')}</b>
          ${i.bien ? `<span class="muted"> — ${esc(i.bien)}</span>` : ''}</p>
        <p style="margin:0 0 14px">${esc(message)}</p>
        <button type="button" class="btn primary" data-reouvrir>${dejaCree ? 'Relire' : 'Réessayer'}</button>
        <a class="btn ghost" href="#/btp/amo-visite?mission=${esc(deal.id)}">Comptes rendus de visite</a>
        <a class="btn ghost" href="#/btp/amo-reception?mission=${esc(deal.id)}">Assistance à la réception</a>
        <button type="button" class="btn ghost" data-liste>Toutes les missions</button>
      </div>
    </div>`;
}

// ------------------------------------------------------------ les sections

// ⚠ TROIS SECTIONS SUR SIX NE S'ÉCRIVENT PAS, et c'est ce que dit `ecrit:
// null`. Elles sont complètes dès que le suivi l'est — le rail les montre
// donc pleines, et leur étiquette dit « repris du suivi » plutôt que
// « complète » : afficher « à compléter » sur une section qu'on ne peut pas
// remplir d'ici enverrait chercher un champ qui n'existe pas.
const SECTIONS_AMO = [
  { cle: 'infos', titre: 'Informations générales',
    ecrit: (c) => !!(c.t.bien && c.t.maitreOuvrage && c.t.intervenant) },
  { cle: 'objet', titre: 'Objet et périmètre',
    ecrit: (c) => !!String(c.rap.objet || '').trim() },
  { cle: 'avancement', titre: 'Où en est la mission', ecrit: null },
  { cle: 'vigilance', titre: 'Points de vigilance', ecrit: null },
  { cle: 'reste', titre: 'Ce qui reste à faire', ecrit: null },
  { cle: 'conclusions', titre: 'Conclusions et signature',
    ecrit: (c) => !!(String(c.rap.conclusions || '').trim() && c.rap.date_signature) },
];

const faite = (s, ctx) => (s.ecrit ? s.ecrit(ctx) : true);

const CIRC_MINI = 2 * Math.PI * 11;

function rail(ctx) {
  const aEcrire = SECTIONS_AMO.filter(s => s.ecrit);
  const reste = aEcrire.filter(s => !s.ecrit(ctx)).length;
  const fini = ctx.rap.statut === 'finalise';
  return `
    <nav class="rp-rail${etat.railOuvert ? '' : ' est-ferme'}">
      <h3>Les six sections</h3>
      <button type="button" class="rp-repli" data-repli="1"
              aria-expanded="${etat.railOuvert ? 'true' : 'false'}">
        <span class="rp-repli-t">Aller à une section</span>
        <span class="rp-repli-v">${etat.railOuvert ? 'replier ▴' : 'tout voir ▾'}</span>
      </button>
      <div class="rp-etapes">
        ${SECTIONS_AMO.map((s, i) => {
          const ok = faite(s, ctx);
          return `
          <button type="button" class="rp-etape ${ok ? 'est-faite' : ''}"
                  data-aller="rp-s-${s.cle}">
            <span class="rp-etape-n">
              <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
                <circle class="piste" cx="13" cy="13" r="11"></circle>
                <circle class="trait" cx="13" cy="13" r="11"
                  style="stroke-dasharray:${CIRC_MINI};stroke-dashoffset:${ok ? 0 : CIRC_MINI}"></circle>
              </svg><em>${ok ? '✓' : i + 1}</em></span>
            <span class="rp-etape-t">${esc(s.titre)}</span>
          </button>`;
        }).join('')}
      </div>
      <div class="rp-reste ${reste ? '' : 'est-complet'}">
        <b>${reste}</b> ${reste
          ? `section${reste > 1 ? 's' : ''} à écrire avant de remettre le rapport`
          : 'section à écrire : le rapport peut être remis'}
      </div>
      <button type="button" class="btn ${fini ? 'ghost' : 'green'}" data-statut>${fini
        ? 'Repasser en brouillon' : 'Marquer comme finalisé'}</button>
    </nav>`;
}

const CIRC_ANNEAU = 2 * Math.PI * 45;
const offsetAnneau = (part) => CIRC_ANNEAU * (1 - Math.min(1, Math.max(0, part)));
let partVue = 0;

// ⚠ L'ANNEAU MONTRE L'AVANCEMENT DE LA MISSION, pas celui de la rédaction. Le
// rapport d'expertise compte ses six sections parce qu'un rapport de visite se
// remet une fois ; une mission AMO s'édite à chaque jalon, et ce qu'on vient
// chercher en rouvrant son rapport est « où en est le chantier ».
function bandeau(deal, rap, ctx) {
  const e = etatRapportAmo(deal.id);
  const part = e.pourcent / 100;
  return `
    <div class="rp-tete" data-rapport="${esc(rap.id)}">
      <span class="rp-halo rp-halo-1"></span><span class="rp-halo rp-halo-2"></span>
      <div class="rp-tete-corps">
        <div class="rp-tete-t">
          <button type="button" class="rp-retour" data-liste>Toutes les missions</button>
          <p class="rp-sur">Rapport de suivi AMO · ${rap.statut === 'finalise' ? 'finalisé' : 'brouillon'}</p>
          <h2>${esc(ctx.t.maitreOuvrage || 'Rapport de suivi')}</h2>
          <p class="rp-tete-lieu">${esc(ctx.t.bien || 'Adresse non renseignée')}
            ${ctx.t.niveau ? `<span>·</span> ${esc(ctx.t.niveau)}` : ''}</p>
        </div>
        <div class="rp-anneau">
          <svg width="104" height="104" viewBox="0 0 104 104" aria-hidden="true">
            <circle class="piste" cx="52" cy="52" r="45"></circle>
            <circle class="trait" cx="52" cy="52" r="45" data-anneau="${offsetAnneau(part)}"
              data-part="${part}"
              style="stroke-dasharray:${CIRC_ANNEAU};stroke-dashoffset:${offsetAnneau(partVue)}"></circle>
          </svg>
          <b>${e.pourcent}<span>% de la mission</span></b>
        </div>
      </div>
      <div class="rp-tete-c">
        <span class="rp-cpt"><b>${e.phasesCompletes}/${e.phases}</b> phase${e.phases > 1 ? 's' : ''} complète${e.phases > 1 ? 's' : ''}</span>
        <span class="rp-cpt"><b>${e.traites}</b> point${e.traites > 1 ? 's' : ''} traité${e.traites > 1 ? 's' : ''}</span>
        ${e.vigilances ? `<span class="rp-cpt est-alerte"><b>${e.vigilances}</b> vigilance${e.vigilances > 1 ? 's' : ''}</span>` : ''}
        ${rap.statut === 'finalise' ? '<span class="rp-etat rp-etat-finalise">Finalisé</span>' : ''}
      </div>
    </div>`;
}

const section = (i, cle, titre, aide, corps, ctx) => {
  const s = SECTIONS_AMO[i - 1];
  const ok = ctx ? faite(s, ctx) : false;
  const etiq = s.ecrit ? (ok ? 'complète' : 'à compléter') : 'repris du suivi';
  return `
  <section class="rp-sec" id="rp-s-${cle}">
    <div class="rp-sec-h">
      <span class="rp-sec-n">${i}</span>
      <h3>${esc(titre)}</h3>
      <span class="rp-sec-etiq ${ok ? 'est-faite' : ''}">${esc(etiq)}</span>
    </div>
    ${aide ? `<p class="rp-sec-aide">${esc(aide)}</p>` : ''}
    ${corps}
  </section>`;
};

// Ce que la fiche projet ne porte pas encore.
const manqueFiche = (i) => [
  !i.bien && 'l’adresse du chantier',
  !i.maitreOuvrage && 'le maître d’ouvrage',
  !i.telephone && !i.email && 'ses coordonnées',
].filter(Boolean);

function coordonnees(i) {
  const l = [
    i.representant ? ['Interlocuteur', i.representant] : null,
    i.telephone ? ['Téléphone', i.telephone] : null,
    i.email ? ['E-mail', i.email] : null,
    i.adresseClient && i.adresseClient !== i.bien ? ['Adresse du client', i.adresseClient] : null,
  ].filter(Boolean);
  if (!l.length) return '';
  return `<div class="rp-coord">${l.map(([k, v]) =>
    `<span><em>${esc(k)}</em>${esc(v)}</span>`).join('')}</div>`;
}

// 1. Les informations. Déduites de la fiche projet ; taper dedans ne fait que
// corriger, vider reprend la fiche.
function secInfos(ctx) {
  const l = (cle, label, valeur, filigrane, large) => `
    <label class="rp-champ ${large ? 'est-large' : ''}">
      <span>${esc(label)}</span>
      <input type="text" data-champ="${cle}" value="${esc(valeur || '')}"
             placeholder="${esc(filigrane || '')}">
    </label>`;
  const i = ctx.info;
  return section(1, 'infos', 'Informations générales',
    "Reprises de la fiche projet. Corrigez ce qui doit l'être pour le document.", `
    <div class="rp-grille">
      ${l('bien', 'Chantier / adresse', ctx.rap.bien, i.bien, true)}
      ${l('maitre_ouvrage', 'Maître d’ouvrage', ctx.rap.maitre_ouvrage, i.maitreOuvrage)}
      ${l('intervenant', 'Intervenant', ctx.rap.intervenant, i.intervenant)}
      <label class="rp-champ">
        <span>Mission</span>
        <input type="text" value="${esc(i.niveau)}" readonly
               title="La prestation retenue vient de la fiche projet">
      </label>
      ${i.travaux ? `<label class="rp-champ">
        <span>Montant des travaux</span>
        <input type="text" value="${esc(euros(i.travaux))}" readonly
               title="Le montant vient de la fiche projet">
      </label>` : ''}
    </div>
    ${coordonnees(i)}
    <p class="rp-source">${manqueFiche(i).length
      ? `La fiche projet ne porte pas encore ${manqueFiche(i).join(', ')}.`
      : 'Tout vient de la fiche projet.'}
      <button type="button" class="rp-lien" data-fiche-projet>${manqueFiche(i).length
        ? 'Compléter la fiche projet' : 'Ouvrir la fiche projet'}</button></p>`, ctx);
}

// Les points écartés de la mission, posés sous les yeux au moment d'écrire le
// périmètre — avec un bouton pour les y verser. ⚠ RIEN NE SE RECOPIE TOUT
// SEUL : « sans objet » est une décision de l'intervenant, sa formulation
// pour le client en est une autre.
function ecartes(ctx) {
  const l = sansObjetAmo(ctx.deal.id);
  if (!l.length) return '';
  const txt = texteEcartes(ctx.deal.id);
  const deja = String(ctx.rap.perimetre || '').includes(txt.split('\n')[1] || txt);
  return `
    <div class="rp-notes-v">
      <p class="rp-notes-v-t">${l.length} point${l.length > 1 ? 's' : ''} marqué${l.length > 1 ? 's' : ''}
        « sans objet » dans le suivi
        <button type="button" class="rp-lien" data-reprendre-ecartes ${deja ? 'disabled' : ''}>
          Reprendre dans le périmètre</button></p>
      ${l.map(p => `<p>${esc(p.libelle)}</p>`).join('')}
    </div>`;
}

const texteEcartes = (dealId) => {
  const l = sansObjetAmo(dealId);
  if (!l.length) return '';
  return 'Ne sont pas entrés dans la mission :\n'
    + l.map(p => '— ' + p.libelle).join('\n');
};

// 2. Objet et périmètre. ⚠ C'EST LA SECTION QUI PROTÈGE LE CABINET : le
// périmètre dit où s'arrête l'assistance, et la lettre de mission est ce qu'on
// relira en cas de litige.
function secObjet(ctx) {
  const dejaObjet = String(ctx.rap.objet || '').trim() === OBJET_AMO_PROPOSE.trim();
  const dejaPeri = String(ctx.rap.perimetre || '').trim() === PERIMETRE_AMO_PROPOSE.trim();
  return section(2, 'objet', 'Objet et périmètre de la mission',
    "Ce que le cabinet a fait, et ce qu'il n'a pas fait. Les deux textes proposés sont des brouillons : relisez-les.", `
    <label class="rp-bloc">
      <span>Objet de la mission
        <button type="button" class="rp-lien" data-proposer="objet"
                ${dejaObjet ? 'disabled' : ''}>Reprendre le texte proposé</button></span>
      <textarea data-champ="objet" rows="5"
        placeholder="${esc(OBJET_AMO_PROPOSE.slice(0, 90))}…">${esc(ctx.rap.objet || '')}</textarea>
    </label>
    ${ecartes(ctx)}
    <label class="rp-bloc">
      <span>Périmètre et limites
        <button type="button" class="rp-lien" data-proposer="perimetre"
                ${dejaPeri ? 'disabled' : ''}>Reprendre le texte proposé</button></span>
      <textarea data-champ="perimetre" rows="5"
        placeholder="Où s&rsquo;arrête l&rsquo;assistance, et ce que la lettre de mission exclut">${esc(ctx.rap.perimetre || '')}</textarea>
    </label>
    ${String(ctx.rap.perimetre || '').trim() ? '' : `
      <p class="rp-avert">Le périmètre n'est pas écrit. C'est lui qui dit que le
        cabinet assiste et ne conçoit pas&nbsp;: sur un document remis au
        client, son absence se retourne contre le cabinet.</p>`}`, ctx);
}

const lienSuivi = (dealId, mot) =>
  `<a class="rp-lien" href="#/btp/amo-checklist?mission=${encodeURIComponent(dealId)}">${esc(mot)}</a>`;

// 3. L'avancement, phase par phase. Lu du suivi.
function secAvancement(ctx) {
  const phases = phasesAvecPoints(ctx.deal.id);
  const f = frontiereDe(ctx.deal.id);
  return section(3, 'avancement', 'Où en est la mission',
    'Repris du suivi, phase par phase. Pour le faire changer, cochez les points dans la check-list AMO.', `
    <div class="rp-ph">
      ${phases.map(ph => `
        <div class="rp-ph-l ${ph.complete ? 'est-complete' : ''}">
          <span class="rp-ph-n">${ph.num}</span>
          <div class="rp-ph-t"><b>${esc(ph.label)}</b><span>${esc(ph.contenu)}</span></div>
          <div class="rp-ph-j"><span style="width:${ph.pourcent}%"></span></div>
          <span class="rp-ph-c">${ph.traites}/${ph.attendus}</span>
          ${ph.alertes ? `<span class="rp-ph-a">${ph.alertes}</span>` : '<span class="rp-ph-a est-vide"></span>'}
        </div>`).join('')}
    </div>
    <p class="rp-source">
      ${/* ⚠ LES POINTS DE FRONTIÈRE SE COMPTENT À PART, ici comme dans la
            check-list : ce sont ceux sur lesquels une mission bascule dans la
            responsabilité décennale du constructeur. Les noyer dans les
            trente-huit autres reviendrait à ne pas les avoir écrits. */ ''}
      Points de frontière traités&nbsp;: <b>${f.traites}/${f.total}</b>${f.alertes
        ? ` · ${f.alertes} en vigilance` : ''}.
      ${lienSuivi(ctx.deal.id, 'Ouvrir la check-list AMO')}</p>`, ctx);
}

// 4. Les vigilances. Lues du suivi.
function secVigilance(ctx) {
  const v = vigilancesAmo(ctx.deal.id);
  return section(4, 'vigilance', 'Points de vigilance',
    'Les points signalés par écrit au client, avec leur date. Repris du suivi.',
    v.length ? `
    <div class="rp-vig">
      ${v.map(p => `
        <div class="rp-vig-l ${p.frontiere ? 'est-frontiere' : ''}">
          <div class="rp-vig-h">
            <b>${esc(p.libelle)}</b>
            <span>Phase ${p.phase} · ${esc(p.phaseLabel)}${p.date ? ` · signalé le ${esc(jour(p.date))}` : ''}${p.auteur ? ` · ${esc(p.auteur)}` : ''}</span>
          </div>
          ${p.note ? `<p>${esc(p.note)}</p>`
            : `<p class="rp-vig-ko">Aucune note&nbsp;: sur le document, ce point
                 n'aura que son intitulé. ${lienSuivi(ctx.deal.id, 'L’écrire')}</p>`}
        </div>`).join('')}
    </div>
    <p class="rp-source">Une vigilance est une alerte émise, à une date, par
      quelqu'un. ${lienSuivi(ctx.deal.id, 'Ouvrir la check-list AMO')}</p>`
    : `<div class="empty">Aucun point de vigilance dans le suivi.<br>
        <span class="small muted">Un point passé en « Vigilance » dans la
        check-list apparaît ici, avec sa note et sa date.</span></div>
       <p class="rp-source">${lienSuivi(ctx.deal.id, 'Ouvrir la check-list AMO')}</p>`, ctx);
}

// 5. Ce qui reste. Lu du suivi.
function secReste(ctx) {
  const r = resteAmo(ctx.deal.id);
  return section(5, 'reste', 'Ce qui reste à faire',
    'Les points du suivi qui n’ont pas encore été traités. Repris du suivi.',
    r.length ? `
    <div class="rp-reste-l">
      ${r.map(ph => `
        <div class="rp-reste-ph">
          <b>${ph.num}. ${esc(ph.label)} <em>${ph.points.length}</em></b>
          <ul>${ph.points.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        </div>`).join('')}
    </div>
    <p class="rp-source">${lienSuivi(ctx.deal.id, 'Ouvrir la check-list AMO')}</p>`
    : `<div class="empty">Tous les points du suivi sont traités.</div>`, ctx);
}

// 6. Conclusions et signature.
const secConclusions = (ctx) => section(6, 'conclusions', 'Conclusions et signature',
  'Ce que le client doit retenir de cette étape, en quelques lignes.', `
  <label class="rp-bloc">
    <textarea data-champ="conclusions" rows="5"
      placeholder="Ex. : la consultation est terminée, trois offres ont été comparées. Deux points demandent une décision du maître d'ouvrage avant le démarrage…">${esc(ctx.rap.conclusions || '')}</textarea>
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

// ⚠ LA BARRE RAMÈNE À LA CHECK-LIST, PAS À UN AUTRE LIVRABLE (11/12/2026,
// demande reçue en session : « quand je suis sur un livrable, retire le bouton
// visites et pour chaque livrable je voudrais pouvoir retourner sur la
// check-list »). Le suivi est le point de départ de tous les livrables et celui
// où l'on coche : c'est là qu'on revient. Un bouton « Visites » au bas du
// rapport proposait un saut de côté vers un écran qu'on n'avait pas demandé, et
// éloignait du seul retour utile. Les trois barres portent donc le même lien.
function barreBasse(ctx) {
  const rap = ctx.rap;
  return `
    <div class="rp-barre">
      <span class="rp-barre-etat">${rap.statut === 'finalise'
        ? 'Rapport <b>finalisé</b>' : 'Brouillon <b>enregistré</b>'}${rap.date_signature
        ? ` · daté du ${esc(jour(rap.date_signature))}` : ''}</span>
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

// ⚠ IL N'EST PAS UNE SECONDE VERSION DE L'ÉCRAN : il lit exactement les mêmes
// calculs (`phasesAvecPoints`, `vigilancesAmo`, `resteAmo`), donc il ne peut
// pas en dire autre chose. Ce qui change est ce qu'on retire — les boutons, les
// champs vides, les avertissements de rédaction.
function documentHtml(ctx) {
  const t = ctx.t, rap = ctx.rap;
  const phases = phasesAvecPoints(ctx.deal.id);
  const vig = vigilancesAmo(ctx.deal.id);
  const reste = resteAmo(ctx.deal.id);
  const e = etatRapportAmo(ctx.deal.id);
  const f = frontiereDe(ctx.deal.id);

  const lignesTexte = (s) => String(s || '').split('\n').filter(l => l.trim())
    .map(l => `<p>${esc(l)}</p>`).join('');

  const info = (label, valeur, large) => `
    <div${large ? ' class="rp-doc-large"' : ''}><dt>${esc(label)}</dt>
      <dd>${valeur ? esc(valeur) : '<span class="rp-doc-vide">—</span>'}</dd></div>`;
  const siInfo = (label, valeur, large) => valeur ? info(label, valeur, large) : '';

  const titreSec = (n, t2) => `<h2 class="rp-doc-sec"><span>${n}</span>${esc(t2)}</h2>`;

  // Ce qu'il faut retenir : RIEN QUI NE SE COMPTE. Les mots du jugement sont
  // dans les conclusions, que l'intervenant écrit lui-même.
  const cases = [
    [e.pourcent + ' %', 'De la mission', null],
    [`${e.phasesCompletes}/${e.phases}`, 'Phases complètes', null],
    [vig.length, vig.length > 1 ? 'Points de vigilance' : 'Point de vigilance',
      vig.length ? 'rouge' : null],
    [`${f.traites}/${f.total}`, 'Points de frontière', null],
  ];

  // ⚠ UNE FICHE PAR VIGILANCE, comme une fiche par désordre sur le rapport
  // d'expertise : l'intitulé, la phase, la DATE à laquelle l'alerte est partie,
  // et ce qui a été dit. C'est le seul endroit du document qui vaudra quelque
  // chose le jour où ça tourne mal.
  const ficheVigilance = (p, i) => `
    <section class="rp-doc-f">
      <div class="rp-doc-f-h">
        <span class="rp-doc-f-n">${String(i + 1).padStart(2, '0')}</span>
        <span class="rp-doc-f-t">${esc(p.libelle)}
          <em>Phase ${p.phase} · ${esc(p.phaseLabel)}</em></span>
        <span class="rp-doc-code rp-doc-code-rouge">Vigilance</span>
      </div>
      <div class="rp-doc-f-c">
        <dl class="rp-doc-f-txt">
          ${p.date ? `<dt>Signalé le</dt><dd>${esc(jour(p.date))}${p.auteur
            ? ` · ${esc(p.auteur)}` : ''}</dd>` : ''}
          ${/* ⚠ PAS DE LIGNE VIDE SUR UN DOCUMENT REMIS AU CLIENT : une note
                non écrite ne devient pas « Observation : — ». */ ''}
          ${p.note ? `<dt>Observation</dt><dd>${esc(p.note)}</dd>` : ''}
          ${p.frontiere ? `<dt>Nature</dt><dd>Point de frontière entre
            l'assistance et la maîtrise d'œuvre.</dd>` : ''}
        </dl>
      </div>
    </section>`;

  return `
  <article class="rp-doc est-amo">
    <header class="rp-doc-tete">
      <img class="rp-doc-logo" src="${LOGO}" alt="BTP Expertise">
      <div class="rp-doc-ident"><b>Rapport de suivi</b>Mission d'assistance</div>
    </header>
    <div class="rp-doc-filet"></div>

    <div class="rp-doc-titre">
      <p class="rp-doc-sur">Rapport de suivi de mission AMO</p>
      <h1>${esc(t.maitreOuvrage || 'Rapport de suivi')}</h1>
      <p class="rp-doc-lieu">${esc([t.bien, t.niveau, t.intervenant]
        .filter(x => x && x !== '—').join(' · '))}</p>
    </div>

    <div class="rp-doc-retenir">
      <h3>Où en est la mission</h3>
      <p>${e.traites} point${e.traites > 1 ? 's' : ''} du suivi traité${e.traites > 1 ? 's' : ''}
        sur ${e.attendus}${e.horsJeu ? `, ${e.horsJeu} hors mission` : ''}.</p>
      <div class="rp-doc-cases">
        ${cases.map(([n, mot, couleur]) => `
          <div class="rp-doc-case${couleur ? ` rp-doc-case-${couleur}` : ''}">
            <b>${esc(String(n))}</b><span>${esc(mot)}</span></div>`).join('')}
      </div>
    </div>

    ${titreSec(1, 'Informations générales')}
    <dl class="rp-doc-infos">
      ${info('Chantier / adresse', t.bien, true)}
      ${info('Maître d’ouvrage', t.maitreOuvrage)}
      ${siInfo('Interlocuteur', t.representant)}
      ${info('Intervenant', t.intervenant)}
      ${siInfo('Téléphone', t.telephone)}
      ${siInfo('Courriel', t.email)}
      ${t.adresseClient && t.adresseClient !== t.bien
        ? info('Adresse du client', t.adresseClient) : ''}
      ${siInfo('Mission', t.niveau)}
      ${siInfo('Montant des travaux', euros(t.travaux))}
      ${info('Rapport établi le', jour(rap.date_signature) || jour(new Date().toISOString()))}
    </dl>

    ${titreSec(2, 'Objet et périmètre de la mission')}
    <div class="rp-doc-texte">${lignesTexte(rap.objet)
      || '<p class="rp-doc-vide">Objet non renseigné.</p>'}</div>
    ${String(rap.perimetre || '').trim()
      ? `<div class="rp-doc-limites"><b>Périmètre et limites</b>${lignesTexte(rap.perimetre)}</div>` : ''}

    ${titreSec(3, 'L’avancement, phase par phase')}
    <table class="rp-doc-ordre">
      <thead><tr><th>N°</th><th>Phase</th>
        <th class="rp-doc-pr">Traités</th><th class="rp-doc-fi">Vigilance</th></tr></thead>
      <tbody>
        ${phases.map(ph => `<tr>
          <td>${ph.num}</td>
          <td><b>${esc(ph.label)}</b>${esc(ph.contenu)}</td>
          <td class="rp-doc-pr">${ph.traites}/${ph.attendus}</td>
          <td class="rp-doc-fi">${ph.alertes || '—'}</td>
        </tr>`).join('')}
      </tbody>
    </table>
    <p class="rp-doc-note">Points de frontière entre l'assistance et la maîtrise
      d'œuvre&nbsp;: ${f.traites} traité${f.traites > 1 ? 's' : ''} sur ${f.total}.</p>

    ${titreSec(4, 'Points de vigilance')}
    ${vig.length
      ? vig.map(ficheVigilance).join('')
      : '<p class="rp-doc-rien">Aucun point de vigilance signalé à ce stade de la mission.</p>'}

    ${titreSec(5, 'Ce qui reste à conduire')}
    ${reste.length ? `
      <div class="rp-doc-suite">
        ${reste.map(ph => `
          <div><b>${ph.num}. ${esc(ph.label)}</b>
            <ul>${ph.points.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}
      </div>`
      : '<p class="rp-doc-rien">La mission est conduite sur l\'ensemble de ses points.</p>'}

    ${titreSec(6, 'Conclusions')}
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

function apercu(ctx) {
  const m = openModal('Aperçu du rapport de suivi', `
    <div class="rp-apercu">${documentHtml(ctx)}</div>
    <div class="form-actions">
      <button type="button" class="btn ghost" data-close>Fermer</button>
      <button type="button" class="btn primary" id="rp-imprimer">Imprimer / PDF</button>
    </div>`, { wide: true });

  m.querySelector('#rp-imprimer').onclick = () => {
    // ⚠ MÊME MÉCANIQUE D'IMPRESSION QUE LE RESTE DU CRM (`#print-root` +
    // `body.impression`) : une seconde façon d'imprimer aurait fini par ne
    // plus se comporter comme la première.
    const doc = m.querySelector('.rp-doc');
    const zone = document.getElementById('print-root')
      || Object.assign(document.createElement('div'), { id: 'print-root' });
    zone.innerHTML = '';
    zone.appendChild(doc.cloneNode(true));
    if (!zone.parentNode) document.body.appendChild(zone);

    // ⚠ LES MARGES DE LA FEUILLE SE POSENT ICI, ET PAS DANS LA FEUILLE DE
    // STYLE : le CRM déclare déjà `@page { size: A4; margin: 0 }` pour les
    // fiches DTU, et `@page` ne sait lire ni une classe ni un parent. On pose
    // la règle le temps du tirage et on la retire après.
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

export const btpRapportAmoPage = {
  title: () => 'BTP Expertise — Rapport AMO',

  render(root) {
    if (guard(root)) return {};
    const coquille = poserEspace(root);
    Object.assign(etat, lireAdresse());

    const contexte = (deal, rap) => ({
      deal, rap,
      t: enTeteAmo(deal, rap),
      info: informationsAmo(deal),
    });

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

      if (!deal) {
        root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Rapport AMO', vueListe());
        brancherListe();
        return;
      }

      const rap = rapportAmoDe(deal.id);
      if (!rap) {
        const echec = creationEchouee.get(deal.id);
        const dejaCree = creationFaite.has(deal.id);

        // Le cas courant : on arrive, il n'y a pas encore de rapport, on
        // l'ouvre. Aucun toast — entrer dans le document EST la reponse.
        if (!echec && !dejaCree) {
          if (!creationEnCours.has(deal.id)) {
            creationEnCours.add(deal.id);          // avant l'attente, cf. plus haut
            creerRapportAmo(deal.id)
              .then(() => { creationFaite.add(deal.id); })
              .catch((err) => { creationEchouee.set(deal.id, messageCreation(err)); })
              .finally(() => { creationEnCours.delete(deal.id); dessine(); });
          }
          root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Rapport AMO', vueOuverture(deal));
          return;
        }

        // ⚠ `dejaCree` SANS LIGNE : l'insertion a reussi et le rapport ne
        // remonte pourtant pas. Surtout ne pas recommencer — on relit la table.
        root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Rapport AMO', vueEchecRapport(deal,
          echec || "Le rapport a été créé mais il ne remonte pas sur cet écran. Relisez-le ; si rien n'y fait, prévenez Mickael.",
          dejaCree));
        q('[data-reouvrir]').forEach(b => b.onclick = async () => {
          b.disabled = true;
          if (creationFaite.has(deal.id)) {
            try { await db.recharger('btp_amo_rapports'); } catch { /* le dessin le redira */ }
          } else {
            creationEchouee.delete(deal.id);
          }
          dessine();
        });
        q('[data-liste]').forEach(b => b.onclick = () => { etat.ouvert = null; dessine(); });
        return;
      }

      const ctx = contexte(deal, rap);
      root.innerHTML = cadre(HASH_MISSIONS_BTP, 'Rapport AMO', `
        ${bandeau(deal, rap, ctx)}
        <div class="rp-corps">
          <div class="rp-plan">
            ${rail(ctx)}
            <div class="rp-secs">
              ${secInfos(ctx)}
              ${secObjet(ctx)}
              ${secAvancement(ctx)}
              ${secVigilance(ctx)}
              ${secReste(ctx)}
              ${secConclusions(ctx)}
            </div>
          </div>
          ${barreBasse(ctx)}
        </div>`);
      brancher(ctx);
      apresRendu(root);
    }

    function brancherListe() {
      q('[data-ouvrir]').forEach(c => {
        const aller = () => { etat.ouvert = c.dataset.ouvrir; dessine(); };
        c.onclick = aller;
        c.onkeydown = (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); aller(); }
        };
      });
    }

    // ⚠ LES CHAMPS S'ENREGISTRENT AU `change`, JAMAIS À LA FRAPPE, et le
    // redessin qui suit est PARTIEL : réécrire l'écran entier à chaque
    // caractère ferait perdre le curseur au milieu d'une phrase.
    function brancher(ctx) {
      const rap = ctx.rap;

      const enregistrer = async (champs) => {
        try { await majRapportAmo(rap.id, champs); rafraichirTete(); }
        catch (err) { toast(err.message, 'err'); }
      };

      const rafraichirTete = () => {
        const frais = contexte(ctx.deal, rapportAmoDe(ctx.deal.id) || rap);
        const tete = root.querySelector('.rp-tete');
        if (!tete) return;
        tete.outerHTML = bandeau(frais.deal, frais.rap, frais);
        const r = root.querySelector('.rp-rail');
        if (r) r.outerHTML = rail(frais);
        brancherTete(frais);
        apresRendu(root);
      };

      const brancherTete = (c) => {
        q('[data-apercu]').forEach(b => b.onclick = () =>
          apercu(contexte(c.deal, rapportAmoDe(c.deal.id) || c.rap)));
        q('[data-liste]').forEach(b => b.onclick = () => { etat.ouvert = null; dessine(); });
        q('[data-repli]').forEach(b => b.onclick = () => {
          etat.railOuvert = !etat.railOuvert;
          rafraichirTete();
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
          const r = rapportAmoDe(c.deal.id);
          if (!r) return;
          const vers = r.statut === 'finalise' ? 'brouillon' : 'finalise';
          if (vers === 'finalise') {
            const manque = [
              String(r.objet || '').trim() ? '' : "pas d'objet",
              String(r.perimetre || '').trim() ? '' : 'pas de périmètre',
              String(r.conclusions || '').trim() ? '' : 'pas de conclusions',
            ].filter(Boolean);
            // ⚠ ON PRÉVIENT, ON N'INTERDIT PAS : un rapport d'étape peut partir
            // sans conclusions écrites en connaissance de cause, et bloquer
            // forcerait à écrire n'importe quoi pour passer.
            if (manque.length && !await confirmer(
              `Il reste : ${manque.join(', ')}. Marquer quand même comme finalisé ?`)) return;
          }
          await majRapportAmo(r.id, { statut: vers });
          toast(vers === 'finalise' ? 'Rapport finalisé' : 'Repassé en brouillon', 'ok');
          dessine();
        });
      };
      brancherTete(ctx);

      q('[data-champ]').forEach(ch => {
        ch.onchange = () => enregistrer({ [ch.dataset.champ]: ch.value.trim() || null });
      });

      q('[data-fiche-projet]').forEach(b => b.onclick = () => {
        // La vraie fiche, pas une copie : le formulaire en quatre étapes de
        // btp-projet.js. `dessine` au retour, pour que ce qui vient d'être
        // saisi apparaisse dans le rapport sans recharger.
        import('./btp-projet.js').then(({ ficheProjet }) =>
          ficheProjet(ctx.deal, {}, () => dessine()));
      });

      // Les deux textes proposés. ⚠ ON AJOUTE À CE QUI EST ÉCRIT plutôt que de
      // l'écraser : quelqu'un a pu commencer une phrase, et un bouton qui
      // efface se découvre une fois.
      q('[data-proposer]').forEach(b => b.onclick = async () => {
        const quoi = b.dataset.proposer;
        const txt = quoi === 'objet' ? OBJET_AMO_PROPOSE : PERIMETRE_AMO_PROPOSE;
        const zone = root.querySelector(`[data-champ="${quoi}"]`);
        if (!zone) return;
        const deja = String(zone.value || '').trim();
        zone.value = deja ? deja + '\n\n' + txt : txt;
        await enregistrer({ [quoi]: zone.value });
        dessine();
      });

      q('[data-reprendre-ecartes]').forEach(b => b.onclick = async () => {
        const txt = texteEcartes(ctx.deal.id);
        const zone = root.querySelector('[data-champ="perimetre"]');
        if (!zone || !txt) return;
        const deja = String(zone.value || '').trim();
        zone.value = deja ? deja + '\n\n' + txt : txt;
        await enregistrer({ perimetre: zone.value });
        dessine();
      });
    }

    dessine();
    return { destroy: coquille.retirer };
  },
};
