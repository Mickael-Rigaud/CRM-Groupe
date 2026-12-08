// Espace La Référence Courtage : le cabinet de courtage pilote son activité ici.
// Même présentation que RGD Renova et BTP Expertise — menu vertical à gauche, contenu à
// droite, aux couleurs de la structure. Trois écrans : la vue d'ensemble, la base de
// données du cabinet, et le vivier courtiers — le recrutement de la structure, qui vit
// désormais dans son espace.
import { db } from '../data/db.js';
import { scope } from '../data/scope.js';
import { ACTIVITIES, CHANNELS, weightedAmount } from '../data/schema.js';
import {
  esc, eur, daysSince, fmtDate, contactName, dealParty,
  terms, hit, searchInput, bindSearch, restoreFocus, csvDownload,
} from '../ui.js';
import { openDeal, moveStage } from './deal.js';
import { contactForm, openContact } from './contacts.js';
import { orgForm, openOrg } from './organisations.js';
import { activityRowHtml, bindActivityRows, nextActivity } from './activity.js';
import { coquilleEspace, poserEspace, kpiEspace, archiverFiche, supprimerDefinitivement, estActive, DATE_DU_JOUR } from './espace.js';
import { vivierPage } from './vivier.js';
import { estSimulation, feuDe, feuDossier, estNouvelle, chiffresDe, depuis } from './courtage-simulateur.js';
import { nouveauProspectCourtage } from './courtage-nouveau.js';

const KEY = 'courtage';
const act = () => ACTIVITIES[KEY];
const deals = () => scope.deals().filter(d => d.activity === KEY);
const activities = () => {
  const ids = new Set(deals().map(d => d.id));
  return scope.activities().filter(a => a.deal_id && ids.has(a.deal_id));
};
const brokers = () => db.t('broker_profiles').filter(r => !r.archive);

const ONGLETS = [
  { hash: '#/courtage', label: "Vue d'ensemble" },
  { hash: '#/courtage/base', label: 'Base de données' },
  // « Agenda » (19/11/2026, Élodie : « on peut rajouter l'agenda google sur le
  // crm de la référence courtage ? […] je veux l'agenda de la référence
  // courtage SEULEMENT pour le crm de la référence courtage »). L'agenda
  // lareferencecourtage@gmail.com est raccordé le même jour ; ses rendez-vous
  // portent `activity: 'courtage'` et ne paraissent nulle part chez RGD.
  { hash: '#/courtage/agenda', label: 'Agenda' },
  { hash: '#/courtage/vivier', label: 'Vivier courtiers' },
  // « Mentoring » (30/11/2026, Mickael : « rajouter un écran "Mentoring" pour y
  // mettre toutes les demandes de candidatures directes ou qui viennent du site
  // internet […] un classement des membres du réseau par rapport au pourcentage
  // du niveau de rémunération »). ⚠ IL SUIT LE VIVIER SANS LE REMPLACER : le
  // vivier est le sortant (742 profils froids, personne encore appelé), le
  // mentoring est l'entrant plus l'organisation déjà constituée. Direction
  // seule, comme la communication — l'écran dit ce que chaque membre rapporte.
  { hash: '#/courtage/mentoring', label: 'Mentoring' },
  // « Communication » (12/10/2026, Élodie) : pour l'instant la seule analyse du
  // site lareferencecourtage.fr, les réseaux viendront plus tard. Réservé à la
  // direction, comme chez RGD Renova et BTP Expertise.
  // « Calendrier réseaux sociaux » le 18/11/2026 (Mickael : « générer du contenu
  // et programmer les contenus pour les publier ») : le même écran que RGD et BTP.
  { label: 'Communication', pliable: true, sous: [
    { hash: '#/courtage/communication', label: 'Calendrier réseaux sociaux' },
    { hash: '#/courtage/analyse', label: 'Analyse' },
  ] },
];
const RESERVES_DIRECTION_COURTAGE = ['#/courtage/mentoring', '#/courtage/communication', '#/courtage/analyse'];
const sansDirection = (liste) => liste
  .filter(o => !RESERVES_DIRECTION_COURTAGE.includes(o.hash))
  .map(o => (o.sous ? { ...o, sous: sansDirection(o.sous) } : o))
  .filter(o => !o.sous || o.sous.length);

export const cadreCourtage = (actif, titre, corps) => coquilleEspace({
  actif, titre, corps,
  cle: KEY, marque: act().label, baseline: 'Courtage en crédit immobilier',
  onglets: scope.isDirection ? ONGLETS : sansDirection(ONGLETS),
});
const cadre = cadreCourtage;

// ⚠ EXPORTÉ POUR L'ÉCRAN AGENDA (19/11/2026) : il vit dans un autre fichier et
// doit poser le MÊME contrôle d'accès. Le recopier aurait fait deux règles pour
// une seule question — et c'est celle qui décide qui voit l'agenda de l'agence.
export const guardCourtage = (root) => {
  if (scope.activityKeys.includes(KEY)) return false;
  root.innerHTML = '<div class="card"><div class="empty">Vous n&rsquo;avez pas accès à l&rsquo;activité La Référence Courtage.</div></div>';
  return true;
};
const guard = guardCourtage;

// ---------------------------------------------------------------- Vue d'ensemble
export const courtageHomePage = {
  title: () => 'La Référence Courtage',
  render(root) {
    if (guard(root)) return {};
    const coquille = poserEspace(root);

    const draw = () => {
      const a = act();
      const all = deals();
      const open = all.filter(d => d.status === 'open');
      const ca = chiffreAffaires(a, all);
      const pondere = ca.probable;
      const nouveaux = open.filter(d => ['lead', 'qualifie'].includes(d.stage));
      // À partir de « Transmis banque », le financement est engagé : c'est ce qui se suit de près.
      const banque = open.filter(d => ['banque', 'offre'].includes(d.stage));
      const sansSuite = open.filter(d => !nextActivity(d.id));

      // La pipeline, colonne par colonne, avec les affaires dedans
      const colonnes = a.stages.map(s => {
        const cartes = open.filter(d => d.stage === s.key)
          .sort((x, y) => String(y.created_at || '').localeCompare(String(x.created_at || '')));
        return { s, cartes, somme: cartes.reduce((t, d) => t + commissionDe(d), 0) };
      });

      // Le recrutement, résumé ici et détaillé dans l'onglet Vivier courtiers
      const viv = brokers();
      const parSuivi = (k) => viv.filter(r => (r.suivi || 'new') === k).length;
      const aContacter = parSuivi('new');
      const enCours = viv.filter(r => ['contact', 'rdv'].includes(r.suivi || 'new')).length;
      const recrutes = parSuivi('ok');

      // ⚠ L'ACCUEIL A PRIS LA LIGNE DU TABLEAU DE BORD (17/11/2026, Élodie : « quelque
      // chose de plus moderne et dynamique, et que les demandes du simulateur arrivent
      // directement dans le CRM »). Mêmes ingrédients que la To do : fond qui dérive,
      // cartes en verre, compteurs qui comptent, entrée en cascade — tout sous
      // `.ct-accueil`, rien ne bouge dans les espaces RGD et BTP qui partagent la coquille.
      // Les demandes du simulateur passent EN TÊTE : ce sont elles qu'on rappelle le jour même.
      const prenom = String(scope.user?.full_name || '').trim().split(/\s+/)[0];
      const simus = all.filter(estSimulation)
        .sort((x, y) => String(y.created_at || '').localeCompare(String(x.created_at || '')));
      const neuves = simus.filter(estNouvelle);
      const parFeuOuverts = (f) => open.filter(d => feuDossier(d) === f).length;
      const semaine = simus.filter(d => (Date.now() - Date.parse(d.created_at || 0)) < 7 * 86400000).length;
      const phrase = neuves.length
        ? `${neuves.length} demande${neuves.length > 1 ? 's' : ''} à rappeler.`
        : nouveaux.length ? `${nouveaux.length} lead${nouveaux.length > 1 ? 's' : ''} à qualifier.` : 'tout est à jour.';
      // ⚠ PLUS DE PAGE PIPELINE COMPLÈTE DEPUIS L'ESPACE (18/11/2026, Mickael : « juste
      // la pipeline dans la vue d'ensemble me suffit »). Les tuiles qui y menaient
      // descendent au bloc pipeline ; « nouveaux leads » ouvre les prospects.
      const tuile = (cle, n, libelle, sous, href) => href
        ? `<a class="ct-tuile ${cle}" href="${href}"><b data-compte="${n}">${n}</b><span>${libelle}</span><em>${sous}</em></a>`
        : `<button type="button" class="ct-tuile ${cle}" data-defiler="ct-pipe"><b data-compte="${n}">${n}</b><span>${libelle}</span><em>${sous}</em></button>`;
      const contactDe = (d) => (d.contact_id ? db.byId('contacts', d.contact_id) : null);
      const plusGrosse = Math.max(1, ...colonnes.map(c => c.cartes.length));

      root.innerHTML = cadre('#/courtage', "Vue d'ensemble", `
        <div class="ct-accueil">
        <div class="tb-fond" aria-hidden="true"><span class="tb-tache t1"></span><span class="tb-tache t2"></span><span class="tb-tache t3"></span></div>
        <!-- ⚠ LE CIEL DU SITE (17/11/2026, Élodie : « retrouver sur le CRM toute la
             charte graphique de lareferencecourtage.fr ») : même dégradé de ciel, même
             soleil, et le panorama de la Baie des Anges du haut de la page d'accueil,
             repris tel quel du site (assets/courtage/baie.svg). -->
        <header class="ct-hero">
          <span class="ct-soleil" aria-hidden="true"></span>
          <img class="ct-baie" src="assets/courtage/baie.svg" alt="" aria-hidden="true">
          <!-- ⚠ LA DATE EST REPRISE ICI PARCE QUE L'EN-TÊTE DISPARAÎT (08/12/2026,
               Mickael : « je voudrais que ce bandeau monte jusqu'en haut »). La
               coquille pose normalement titre + date au-dessus du corps ; sur cet
               écran seul, le CSS masque cet en-tête pour que le ciel aille d'un
               bord à l'autre. Sans cette pastille, la date s'en irait avec lui —
               une perte que personne n'a demandée. -->
          <div class="datepill ct-hero-date"><span>Aujourd&rsquo;hui</span>${DATE_DU_JOUR()}</div>
          <div class="ct-hero-txt">
            <span class="ct-sourcil"><i></i>Agence de courtage indépendante</span>
            <h1>${prenom ? `Bonjour ${esc(prenom)}, ` : ''}<span>${esc(phrase)}</span></h1>
            <p><i class="tb-vivant"></i>${semaine
              ? `${semaine} simulation${semaine > 1 ? 's' : ''} reçue${semaine > 1 ? 's' : ''} cette semaine`
              : 'Les simulations du site arrivent ici en direct'}</p>
          </div>
          <div class="ct-tuiles">
            ${tuile('leads', nouveaux.length, 'nouveaux leads', 'à qualifier et à appeler', '#/courtage/base')}
            ${tuile('ouverts', open.length, 'dossiers ouverts', `${eur(pondere)} pondérés`)}
            ${tuile('banque', banque.length, 'en banque', 'transmis et offres')}
            ${tuile('relance', sansSuite.length, 'sans action', 'à relancer')}
          </div>
        </header>

        <!-- ⚠ LA PIPELINE EST CELLE DES DEMANDES (18/11/2026, Mickael : « que la
             pipeline dossiers devienne une pipeline des demandes du simulateur […]
             conserve l'encadré des prospects »). Le panneau « Demandes du
             simulateur » est fondu dedans : chaque dossier y est sa carte — feu,
             chiffres, « Appeler » — et se glisse d'une étape à l'autre. Les
             dossiers saisis par « + Prospect » y sont aussi, avec la même carte :
             cette pipeline est la seule de l'espace, on n'en perd aucun. -->
        <section class="ct-panneau ct-pipe" id="ct-pipe">
          <div class="ct-panneau-tete"><h2>Pipeline des demandes</h2>
            <span class="ct-compte">${open.length} dossier${open.length > 1 ? 's' : ''} · ${eur(ca.possible)} de commissions possibles</span>
            <button type="button" class="ct-nouveau" id="ct-nouveau">+ Prospect</button>
            <div class="ct-feux">
              <span class="est-vert" title="Feu vert : projet faisable"><i></i>${parFeuOuverts('vert')}</span>
              <span class="est-orange" title="Feu orange : projet à optimiser"><i></i>${parFeuOuverts('orange')}</span>
              <span class="est-rouge" title="Feu rouge : projet à étudier"><i></i>${parFeuOuverts('rouge')}</span>
            </div>
          </div>
          ${open.length ? '' : `<div class="ct-vide"><b>Aucune demande pour l’instant.</b>
            <span>Chaque simulation faite sur lareferencecourtage.fr arrive ici, dans « Nouveau lead », avec son verdict, ses chiffres et une tâche de rappel.</span></div>`}
          <div class="ct-etapes ct-etapes-cartes">${colonnes.map(({ s, cartes, somme }, n) => `
            <div class="ct-etape ${GRANDES.includes(s.key) ? 'est-grande' : 'est-etroite'}" style="--n:${n}" data-col="${esc(s.key)}">
              <div class="ct-etape-tete"><b>${esc(s.label)}</b><span>${cartes.length}</span></div>
              <div class="ct-jauge"><i style="width:${Math.round((cartes.length / plusGrosse) * 100)}%"></i></div>
              <div class="ct-etape-somme">${somme ? eur(somme) : '—'}</div>
              <div class="ct-etape-corps">${cartes.map(d => carteDemande(d, contactDe(d), { compacte: !GRANDES.includes(s.key) })).join('') || '<div class="ct-etape-vide">—</div>'}</div>
            </div>`).join('')}</div>
        </section>

        <div class="ct-duo-ca">
        ${blocRdvDuJour()}
        ${blocChiffreAffaires(ca)}
        </div>

        <section class="ct-panneau ct-recrut">
          <div class="ct-panneau-tete"><h2>Recrutement</h2>
            <span class="ct-compte">${viv.length} profil${viv.length > 1 ? 's' : ''} au vivier</span>
            <a class="ct-lien" href="#/courtage/vivier">Ouvrir le vivier →</a>
          </div>
          <div class="ct-mini-tuiles">
            ${tuile('leads', aContacter, 'à contacter', 'jamais approchés', '#/courtage/vivier')}
            ${tuile('banque', enCours, 'en cours', 'contactés, RDV pris', '#/courtage/vivier')}
            ${tuile('ouverts', recrutes, 'recrutés', 'entrés dans la structure', '#/courtage/vivier')}
            ${tuile('cible', viv.filter(r => ['1', '3'].includes(r.prio)).length, 'mandataires & indép.', `cible directe · ${viv.filter(r => r.prio === '3').length} à vérifier`, '#/courtage/vivier')}
          </div>
        </section>
        </div>`);

      root.querySelectorAll('[data-deal]').forEach(el => {
        el.onclick = (e) => { if (e.target.closest('[data-tel]')) return; openDeal(el.dataset.deal, draw); };
        if (el.tagName !== 'BUTTON') el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDeal(el.dataset.deal, draw); } };
      });
      bindActivityRows(root, draw);
      root.querySelectorAll('[data-rdv-ev]').forEach(el => {
        const ouvrir = () => {
          if (el.dataset.rdvDeal) { openDeal(el.dataset.rdvDeal, draw); return; }
          if (el.dataset.rdvLien) window.open(el.dataset.rdvLien, '_blank', 'noopener');
        };
        el.onclick = ouvrir;
        el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ouvrir(); } };
      });
      if (premiere) releverAujourdhui(draw);
      root.querySelector('#ct-nouveau')?.addEventListener('click', () => nouveauProspectCourtage(draw));
      root.querySelectorAll('[data-defiler]').forEach(b => b.onclick = () =>
        root.querySelector('#' + b.dataset.defiler)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      // ⚠ LE PIPELINE DE L'ACCUEIL SE MANIPULE AU GLISSER (18/11/2026, Mickael :
      // « pouvoir glisser les dossiers d'une case à une autre »). Même geste et
      // même `moveStage` que la page Pipeline : l'historique d'étapes, la règle
      // Client/Prospect et les relances suivent de la même façon.
      let enMain = null;
      root.querySelectorAll('.ct-etape [data-deal][draggable]').forEach(c => {
        c.addEventListener('dragstart', e => { enMain = c.dataset.deal; c.classList.add('en-main'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', enMain); });
        c.addEventListener('dragend', () => { c.classList.remove('en-main'); root.querySelectorAll('.ct-etape.survol').forEach(x => x.classList.remove('survol')); });
      });
      root.querySelectorAll('.ct-etape[data-col]').forEach(col => {
        col.addEventListener('dragover', e => { if (!enMain) return; e.preventDefault(); col.classList.add('survol'); });
        col.addEventListener('dragleave', e => { if (!col.contains(e.relatedTarget)) col.classList.remove('survol'); });
        col.addEventListener('drop', async e => {
          e.preventDefault(); col.classList.remove('survol');
          const d = enMain && db.byId('deals', enMain); enMain = null;
          if (!d || d.stage === col.dataset.col) return;
          await moveStage(d, col.dataset.col);
          draw();
        });
      });
      if (premiere) { premiere = false; animerAccueil(root); animerCA(root); }
    };

    let premiere = true;
    draw();
    return { refresh: draw, destroy: coquille.retirer };
  },
};

// ---------------------------------------------------------------- la carte de la pipeline
// La carte des « Demandes du simulateur », reprise trait pour trait (mêmes
// classes `.cts-*`), avec trois différences : elle se glisse, son feu est celui
// de TOUT dossier (`feuDossier` : verdict du simulateur, sinon endettement), et
// un dossier saisi à la main sans budget montre ce qu'il a — le montant à financer.
const PHRASE_FEU = { vert: 'Projet faisable', orange: 'Projet à optimiser', rouge: 'Projet à étudier' };
const LIB_FEU = { vert: 'Feu vert', orange: 'Feu orange', rouge: 'Feu rouge' };
// ⚠ DEUX TAILLES DE CARTE (18/11/2026, Mickael, piste 3 retenue : la pipeline
// doit tenir sur la largeur de l'écran). La carte entière dans « Nouveau lead »
// et « Qualifié », là où l'on rappelle et où l'on juge la faisabilité ; une
// carte compacte ensuite — feu, nom, projet, le prêt en gros, téléphone —,
// le détail restant dans la fiche, à un clic.
const GRANDES = ['lead', 'qualifie'];
const TEL_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/></svg>';
function carteDemande(d, contact, { compacte = false } = {}) {
  const f = d.fields || {};
  const feu = feuDossier(d);
  const nom = contact ? [contact.first_name, contact.last_name].filter(Boolean).join(' ') : '';
  const titre = nom || String(d.title || '').split(' — ').pop();
  const ou = [f.projet || f.objectif, f.ville || contact?.city || f.region].filter(Boolean).join(' · ');
  let chiffres = chiffresDe(d);
  const aFinancer = Number(f.montant_financement) || 0;
  if (aFinancer && !chiffres.some(c => c.k === 'Prêt')) chiffres = [...chiffres, { k: 'À financer', v: eur(aFinancer) }];
  const tel = contact?.phone;
  const avis = feu ? PHRASE_FEU[feu] : (estSimulation(d) ? 'Simulation reçue' : 'Saisi dans le CRM');
  const titreFeu = feu ? `${LIB_FEU[feu]} — ${PHRASE_FEU[feu]}` : 'Sans feu : revenus à compléter';
  const attributs = `data-deal="${esc(d.id)}" draggable="true" tabindex="0" role="button"
      title="Glisser vers une autre étape, ou cliquer pour ouvrir"`;
  if (compacte) {
    const pret = chiffres.find(c => c.k === 'Prêt' || c.k === 'À financer');
    return `
    <article class="cts-carte ct-carte-pipe est-compacte ${feu ? 'est-' + feu : ''}" ${attributs}>
      <span class="cts-feu" title="${esc(titreFeu)}"></span>
      <div class="cts-carte-tete"><b>${esc(titre)}</b></div>
      ${ou ? `<p class="cts-ou" title="${esc(ou)}">${esc(ou)}</p>` : ''}
      ${pret ? `<div class="ct-pret"><em>${esc(pret.k)}</em><b>${esc(pret.v)}</b></div>` : ''}
      <div class="cts-carte-pied">
        <span class="cts-avis">${esc(avis)}</span>
        ${tel ? `<a class="cts-appel est-rond" href="tel:${esc(tel)}" data-tel draggable="false" title="Appeler ${esc(tel)}" aria-label="Appeler">${TEL_SVG}</a>` : ''}
      </div>
    </article>`;
  }
  return `
    <article class="cts-carte ct-carte-pipe ${feu ? 'est-' + feu : ''}" ${attributs}>
      <span class="cts-feu" title="${esc(titreFeu)}"></span>
      <div class="cts-carte-tete">
        <b>${esc(titre)}</b>
        ${estNouvelle(d) ? '<span class="cts-neuf">Nouveau</span>' : ''}
        <time>${esc(depuis(d.created_at))}</time>
      </div>
      ${ou ? `<p class="cts-ou">${esc(ou)}</p>` : ''}
      ${chiffres.length ? `<div class="cts-mini">${chiffres.slice(0, 3).map(c => `<span><em>${esc(c.k)}</em>${esc(c.v)}</span>`).join('')}</div>` : ''}
      <div class="cts-carte-pied">
        <span class="cts-avis">${esc(avis)}</span>
        ${tel ? `<a class="cts-appel" href="tel:${esc(tel)}" data-tel draggable="false">Appeler</a>` : ''}
      </div>
    </article>`;
}

// ---------------------------------------------------------------- les rendez-vous du jour
// ⚠ ILS REMPLACENT « À FAIRE » (19/11/2026, Élodie : « remplacer à faire de la vue
// d'ensemble de la référence courtage par les rendez-vous du jour »). Ils sont lus
// dans l'AGENDA GOOGLE de l'agence (`agenda_events`, activité `courtage`, réglage
// `courtage_calendar_id`), pas dans les actions du CRM : c'est là qu'arrivent les
// réservations du site ET les rendez-vous que Mickael pose lui-même dans Google.
// Mêmes droits de lecture que l'écran Agenda de l'espace (`scope.voitAgenda`).
//
// Un rendez-vous dont le titre porte le nom d'un prospect ouvre son dossier ; les
// autres ouvrent l'événement dans Google. Le rapprochement se fait par le nom,
// comme sur la fiche dossier : l'agenda ne porte aucun identifiant d'affaire.
const FUSEAU = 'Europe/Paris';
const jourParis = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSEAU }).format(d);
const heureParis = (iso) => new Intl.DateTimeFormat('fr-FR', { timeZone: FUSEAU, hour: '2-digit', minute: '2-digit' })
  .format(new Date(iso)).replace(':', ' h ');
const aplatNom = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const rdvCourtage = () => db.t('agenda_events').filter(e => e.activity === KEY && scope.voitAgenda(e));

function dossierDuRdv(ev) {
  const titre = aplatNom(ev.title);
  if (!titre) return null;
  let meilleur = null;
  for (const d of deals()) {
    const c = d.contact_id ? db.byId('contacts', d.contact_id) : null;
    const nom = aplatNom(c ? contactName(c) : '');
    if (nom.length < 3 || !titre.includes(nom)) continue;
    // L'ouvert le plus récent l'emporte, comme `dossierDe` dans la base.
    if (!meilleur || (d.status === 'open') > (meilleur.status === 'open')
      || ((d.status === 'open') === (meilleur.status === 'open') && String(d.created_at) > String(meilleur.created_at))) meilleur = d;
  }
  return meilleur;
}

function blocRdvDuJour() {
  const auj = jourParis();
  const tous = rdvCourtage();
  const duJour = tous.filter(e => (e.day || jourParis(new Date(e.starts_at))) === auj)
    .sort((a, b) => (b.all_day ? 1 : 0) - (a.all_day ? 1 : 0) || String(a.starts_at).localeCompare(String(b.starts_at)));
  const maintenant = Date.now();
  const prochain = tous.filter(e => (e.day || '') > auj)
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)))[0];
  const ligne = (e) => {
    const d = dossierDuRdv(e);
    const fini = !e.all_day && e.ends_at && Date.parse(e.ends_at) < maintenant;
    const enCours = !e.all_day && Date.parse(e.starts_at) <= maintenant && !fini;
    const quand = e.all_day ? 'Journée' : `${heureParis(e.starts_at)}${e.ends_at ? `<small>${heureParis(e.ends_at)}</small>` : ''}`;
    const attrs = `data-rdv-ev="${esc(e.id)}" ${d ? `data-rdv-deal="${esc(d.id)}"` : ''} ${e.link ? `data-rdv-lien="${esc(e.link)}"` : ''}`;
    const cliquable = d || e.link;
    return `<div class="ct-rdv-ligne ${fini ? 'est-fini' : ''} ${enCours ? 'est-encours' : ''}" ${attrs} ${cliquable ? 'role="button" tabindex="0"' : ''}>
        <div class="ct-rdv-heure">${quand}</div>
        <div class="ct-rdv-txt"><b>${esc(e.title || 'Rendez-vous')}</b>
          <span>${enCours ? '<em>en cours</em> · ' : ''}${esc(e.location || (d ? 'Ouvrir le dossier' : e.link ? 'Ouvrir dans Google Agenda' : ''))}</span></div>
      </div>`;
  };
  const restants = duJour.filter(e => e.all_day || !e.ends_at || Date.parse(e.ends_at) >= maintenant).length;
  return `
        <section class="ct-panneau ct-rdvjour">
          <div class="ct-panneau-tete"><h2>Rendez-vous du jour</h2>
            <span class="ct-compte">${duJour.length ? `${duJour.length} aujourd’hui${restants < duJour.length ? ` · ${restants} à venir` : ''}` : 'aucun aujourd’hui'}</span>
            <a class="ct-lien" href="#/courtage/agenda">Agenda →</a></div>
          <div class="ct-rdv-liste">${duJour.map(ligne).join('')
            || `<div class="ct-vide"><b>Aucun rendez-vous aujourd’hui.</b><span>${prochain
              ? `Prochain : ${esc(fmtDate(prochain.day))}${prochain.all_day ? '' : ` à ${heureParis(prochain.starts_at)}`} — ${esc(prochain.title || 'Rendez-vous')}`
              : 'Les rendez-vous pris sur le site et ceux posés dans l’agenda de l’agence s’affichent ici.'}</span></div>`}</div>
        </section>`;
}

// Le relevé automatique passe toutes les 30 minutes : un rendez-vous réservé à
// l'instant n'y serait pas encore. On relève donc la journée à l'ouverture de
// l'accueil — une fois par minute au plus, comme l'écran Agenda.
let releveCourtage = 0;
async function releverAujourdhui(apres) {
  if (db.demo || !scope.user || Date.now() - releveCourtage < 60000) return;
  releveCourtage = Date.now();
  const j = jourParis();
  try {
    await db.rpc('declencher_releve_agenda_fenetre', { du: j, au: j });
    for (const attente of [2500, 4000]) {
      await new Promise(r => setTimeout(r, attente));
      if (await db.recharger('agenda_events')) { apres(); break; }
    }
  } catch { releveCourtage = 0; }
}

// ---------------------------------------------------------------- le chiffre d'affaires
// ⚠ LE CA SE CALCULE, IL NE SE LIT PAS DANS `amount` (18/11/2026, Mickael :
// « frais de courtage 1 % et objectif 60 000 € »). Le simulateur range dans
// `amount` le montant du PROJET (183 000 € pour une demande) : sommé, il
// annonçait des « commissions » cent fois trop grosses. La rémunération d'un
// dossier est 1 % du prêt — `emprunt` (simulateur) ou `montant_financement`
// (formulaire « + Prospect ») ; sans l'un ni l'autre, le dossier ne compte pas,
// et le bloc dit combien sont dans ce cas.
// Le CA « probable » pondère chaque dossier par la probabilité de son étape
// (`p` du schéma : 5 % au nouveau lead, 90 % à l'offre éditée) ; l'encaissé est
// celui des dossiers gagnés dans l'année (`won_at`).
const TAUX_COURTAGE = 0.01;
const OBJECTIF_CA = 60000;
const montant = (v) => {
  const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const pretDe = (d) => montant(d?.fields?.emprunt) || montant(d?.fields?.montant_financement);
const commissionDe = (d) => Math.round(pretDe(d) * TAUX_COURTAGE);
const dateGain = (d) => new Date(d.won_at || d.closed_at || d.updated_at || 0);

function chiffreAffaires(a, all) {
  const proba = Object.fromEntries(a.stages.map(s => [s.key, (s.p || 0) / 100]));
  const annee = new Date().getFullYear();
  const ouverts = all.filter(d => d.status === 'open');
  const chiffres = ouverts.filter(d => pretDe(d));
  const somme = (l) => l.reduce((t, d) => t + commissionDe(d), 0);
  const gagnes = all.filter(d => d.status === 'won' && pretDe(d) && dateGain(d).getFullYear() === annee);
  const mois = Array.from({ length: 12 }, () => 0);
  gagnes.forEach(d => { mois[dateGain(d).getMonth()] += commissionDe(d); });
  const securise = somme(chiffres.filter(d => d.stage === 'offre'));
  const banque = somme(chiffres.filter(d => d.stage === 'banque'));
  const pourMoyenne = [...chiffres, ...gagnes];
  return {
    annee, mois, moisCourant: new Date().getMonth(),
    probable: Math.round(chiffres.reduce((t, d) => t + commissionDe(d) * (proba[d.stage] ?? 0), 0)),
    possible: somme(chiffres),
    securise, banque, montage: somme(chiffres) - securise - banque,
    encaisse: somme(gagnes),
    semaine: somme(chiffres.filter(d => Date.now() - Date.parse(d.created_at || 0) < 7 * 86400000)),
    moyenne: pourMoyenne.length ? Math.round(somme(pourMoyenne) / pourMoyenne.length) : 0,
    nbChiffres: chiffres.length, sansPret: ouverts.length - chiffres.length,
  };
}

const RAYON = 50, TOUR = 2 * Math.PI * RAYON;
const pct = (x, t) => (t ? Math.max(0, Math.min(100, (x / t) * 100)) : 0);
function blocChiffreAffaires(c) {
  const partEnc = pct(c.encaisse, OBJECTIF_CA);
  const partAvec = pct(c.encaisse + c.probable, OBJECTIF_CA);
  const attendu = c.securise + c.banque;
  const haut = Math.max(1, ...c.mois, attendu);
  const LETTRES = 'JFMAMJJASOND';
  const e = (n) => eur(Math.round(n));
  const hauteur = (v) => (v ? Math.max(5, (v / haut) * 100) : 2);
  const barre = (v, cls, titre) => `<span class="ca-b ${cls}" data-h="${hauteur(v)}" style="height:${hauteur(v)}%"><span class="ca-bulle">${esc(titre)}</span></span>`;
  const s = (n) => (n > 1 ? 's' : '');
  return `
        <section class="ct-panneau ct-ca">
          <div class="ct-panneau-tete"><h2>Chiffre d’affaires</h2>
            <span class="ct-compte">${c.annee} · ${c.nbChiffres} dossier${s(c.nbChiffres)} chiffré${s(c.nbChiffres)}</span>
            <span class="ca-direct"><i></i>en direct</span></div>
          <div class="ca-bento">
            <div class="ca-tuile ca-proba">
              <div class="ca-etiq">CA probable des dossiers ouverts</div>
              <div class="ca-chiffre" data-euros="${c.probable}">${e(c.probable)}</div>
              <div class="ca-sous">sur <b data-euros="${c.possible}">${e(c.possible)}</b> si tout aboutit</div>
              ${c.semaine ? `<div class="ca-puce"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1 9l3.5-3.5 2.5 2.5L11 3M8 3h3v3"/></svg>+${e(c.semaine)} de dossiers cette semaine</div>` : ''}
              <svg class="ca-vague" viewBox="0 0 800 70" preserveAspectRatio="none" aria-hidden="true">
                <path class="v1" d="M0 38 Q50 28 100 38 T200 38 T300 38 T400 38 T500 38 T600 38 T700 38 T800 38 V70 H0Z"/>
                <path class="v2" d="M0 50 Q50 43 100 50 T200 50 T300 50 T400 50 T500 50 T600 50 T700 50 T800 50 V70 H0Z"/></svg>
            </div>
            <div class="ca-tuile ca-objectif">
              <div class="ca-anneau">
                <svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="caDeg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFA43D"/><stop offset="1" stop-color="#F4801C"/></linearGradient></defs>
                  <circle class="fond" cx="60" cy="60" r="${RAYON}"/>
                  <circle class="avec" cx="60" cy="60" r="${RAYON}" style="stroke-dasharray:${(TOUR * partAvec) / 100} ${TOUR}" data-part="${partAvec}"/>
                  <circle class="enc" cx="60" cy="60" r="${RAYON}" style="stroke-dasharray:${(TOUR * partEnc) / 100} ${TOUR}" data-part="${partEnc}"/></svg>
                <div class="ca-centre"><div><b data-pourcent="${Math.round(partEnc)}">${Math.round(partEnc)} %</b><small>de l’objectif</small></div></div>
              </div>
              <div class="ca-lignes">
                <div class="ca-etiq">Objectif ${e(OBJECTIF_CA)}</div>
                <div><i class="enc"></i>Encaissé<b data-euros="${c.encaisse}">${e(c.encaisse)}</b></div>
                <div><i class="avec"></i>Probable<b data-euros="${c.probable}">${e(c.probable)}</b></div>
              </div>
            </div>
            <div class="ca-tuile ca-moyenne">
              <div class="ca-etiq">Commission moyenne</div>
              <div class="ca-moy" data-euros="${c.moyenne}">${e(c.moyenne)}</div>
              <div class="ca-sous">par dossier · 1 % du prêt</div>
            </div>
            <div class="ca-tuile ca-large">
              <div class="ca-etiq">Où en est l’argent</div>
              <div class="ca-flux">
                <i class="sec" data-l="${pct(c.securise, c.possible)}" style="width:${pct(c.securise, c.possible)}%" title="Sécurisé : ${e(c.securise)}"></i>
                <i class="ban" data-l="${pct(c.banque, c.possible)}" style="width:${pct(c.banque, c.possible)}%" title="En banque : ${e(c.banque)}"></i>
                <i class="mon" data-l="${pct(c.montage, c.possible)}" style="width:${pct(c.montage, c.possible)}%" title="En montage : ${e(c.montage)}"></i>
              </div>
              <div class="ca-leg">
                <div><span><i class="sec"></i>Sécurisé</span><b data-euros="${c.securise}">${e(c.securise)}</b>offres éditées</div>
                <div><span><i class="ban"></i>En banque</span><b data-euros="${c.banque}">${e(c.banque)}</b>transmis</div>
                <div><span><i class="mon"></i>En montage</span><b data-euros="${c.montage}">${e(c.montage)}</b>de lead à étude</div>
              </div>
            </div>
            <div class="ca-tuile ca-large">
              <div class="ca-etiq">Mois par mois</div>
              <div class="ca-mois">
                ${c.mois.map((v, i) => `<div>${barre(v, `passe${i === c.moisCourant ? ' maintenant' : ''}`, `${e(v)} encaissés`)}<small>${LETTRES[i]}</small></div>`).join('')}
                <div>${barre(attendu, 'futur', `${e(attendu)} attendus`)}<small>À venir</small></div>
              </div>
              <div class="ca-mois-leg"><span><i class="passe"></i>Encaissé</span><span><i class="futur"></i>À venir : offres éditées et dossiers en banque</span></div>
            </div>
          </div>
          <p class="ca-note">Frais de courtage : 1 % du montant du prêt.${c.sansPret ? ` ${c.sansPret} dossier${s(c.sansPret)} sans montant de prêt ${c.sansPret > 1 ? 'ne sont' : 'n’est'} pas compté${s(c.sansPret)}.` : ''}</p>
        </section>`;
}

// L'entrée du bloc : montants qui défilent, anneau qui se remplit, barres qui montent.
// Comme le reste de l'accueil, tout est d'abord posé à sa valeur finale : si ce
// script ne part pas, les chiffres sont simplement là.
function animerCA(root) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const bloc = root.querySelector('.ct-ca');
  if (!bloc) return;
  const anneaux = [...bloc.querySelectorAll('.ca-anneau circle[data-part]')];
  const flux = [...bloc.querySelectorAll('.ca-flux i')];
  const barres = [...bloc.querySelectorAll('.ca-b')];
  anneaux.forEach(c => { c.style.transition = 'none'; c.style.strokeDasharray = `0 ${TOUR}`; });
  flux.forEach(i => { i.style.transition = 'none'; i.style.width = '0'; });
  barres.forEach(b => { b.style.transition = 'none'; b.style.height = '0'; });
  void bloc.offsetWidth;
  setTimeout(() => {
    anneaux.forEach((c, n) => { c.style.transition = ''; c.style.transitionDelay = `${n ? 250 : 0}ms`; c.style.strokeDasharray = `${(TOUR * Number(c.dataset.part)) / 100} ${TOUR}`; });
    flux.forEach((i, n) => { i.style.transition = ''; i.style.transitionDelay = `${n * 220}ms`; i.style.width = `${i.dataset.l}%`; });
    barres.forEach((b, n) => { b.style.transition = ''; b.style.transitionDelay = `${300 + n * 60}ms`; b.style.height = `${b.dataset.h}%`; });
    const compter = (el, fin, fmt) => {
      const t0 = performance.now();
      const pas = (t) => { const k = Math.min(1, (t - t0) / 1400); el.textContent = fmt(fin * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(pas); };
      requestAnimationFrame(pas);
    };
    bloc.querySelectorAll('[data-euros]').forEach(el => compter(el, Number(el.dataset.euros) || 0, (n) => eur(Math.round(n))));
    bloc.querySelectorAll('[data-pourcent]').forEach(el => compter(el, Number(el.dataset.pourcent) || 0, (n) => `${Math.round(n)} %`));
  }, 350);
}

// L'entrée de l'accueil : cascade des cartes et compteurs qui comptent.
// ⚠ VISIBLE PAR DÉFAUT, comme la To do : ce script pose `.anime` puis la retire.
// S'il ne part pas, tout est simplement là. Et rien pour qui demande moins d'animations.
function animerAccueil(root) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const page = root.querySelector('.ct-accueil');
  if (!page) return;
  const morceaux = [...page.querySelectorAll('.ct-tuile, .ct-panneau, .cts-carte, .ct-etape')];
  morceaux.forEach((el, i) => el.style.setProperty('--i', Math.min(i, 24)));
  page.classList.add('anime');
  requestAnimationFrame(() => requestAnimationFrame(() => page.classList.add('vu')));
  setTimeout(() => { page.classList.remove('anime', 'vu'); morceaux.forEach(el => el.style.removeProperty('--i')); }, 1700);
  page.querySelectorAll('[data-compte]').forEach(b => {
    const finale = Number(b.dataset.compte) || 0;
    if (finale < 2) return;
    const t0 = performance.now();
    const pas = (t) => {
      const k = Math.min(1, (t - t0) / 700);
      b.textContent = Math.round(finale * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(pas);
    };
    requestAnimationFrame(pas);
  });
}

// ---------------------------------------------------------------- Base de données
// Le répertoire du cabinet en trois familles : les particuliers (clients et prospects)
// avec l'état de leur dossier, ceux qui apportent les dossiers, et les banques qui les
// financent. Une ligne ouvre sa fiche — la même que dans Contacts.
const estCourtage = (row) => !!row && (row.activities || []).includes(KEY);

// ⚠ LES PROSPECTS D'ABORD (17/11/2026, Élodie : « mettre d'abord les prospects »).
// C'est là qu'arrivent les demandes du site et du simulateur : l'écran s'ouvre dessus.
const VUES = [
  { key: 'prospects', label: 'Prospects' },
  { key: 'clients', label: 'Clients' },
  { key: 'apporteurs', label: "Apporteurs d'affaires" },
  { key: 'banques', label: 'Banques' },
  { key: 'tous', label: 'Tous les contacts' },
];

// D'où viennent les demandes, chaque origine regroupant des canaux du CRM.
// ⚠ PLUS DE SOUS-ONGLETS PAR ORIGINE (17/11/2026, Élodie : « enlever le sous-menu
// site, partenaire etc., ce sera dans le statut du dossier ») : l'origine se lit
// désormais en pastille dans la colonne « Dossier », à côté de l'étape. Le filtre
// par canal reste disponible dans la liste déroulante.
// Le simulateur du site a sa propre origine : ses demandes portent le canal
// « Simulateur du site », posé par la fonction `simulateur-courtage`.
const ORIGINES = [
  { key: 'simulateur', label: 'Simulateur', canaux: ['Simulateur du site'] },
  { key: 'site', label: 'Site', canaux: ['Site internet direct', 'Google organique / SEO', 'Google Ads'] },
  { key: 'partenaires', label: 'Partenaire', canaux: ['Partenaire / apporteur', 'Recommandation client', 'Réseau professionnel'] },
  { key: 'meta', label: 'Meta Ads', canaux: ['Meta Ads', 'Instagram organique', 'Facebook organique'] },
  // Le reste : prospection directe, téléphone, ancien client, LinkedIn… et les fiches
  // sans canal renseigné. La somme des origines fait donc bien le total des prospects.
  // Mêmes libellés que l'espace BTP Expertise, pour que les deux écrans se lisent pareil.
  { key: 'direct', label: 'Autre', canaux: null },
];
const origineDe = (c) => ORIGINES.find(o => dansOrigine(c, o));
const CANAUX_CLASSES = ORIGINES.flatMap(o => o.canaux || []);
const dansOrigine = (c, o) => (o.canaux ? o.canaux.includes(c.channel) : !CANAUX_CLASSES.includes(c.channel));

// Les métiers qui envoient des dossiers au cabinet ; une organisation marquée
// « Partenaire » compte comme apporteur même sans métier renseigné.
const METIERS_APPORTEURS = ['Agent immobilier', 'Agence immobilière', 'Chasseur immobilier', 'Notaire', 'Syndic', 'Administrateur de biens', 'Investisseur'];
const estBanque = (o) => o.type === 'Banque' || o.partner_job === 'Banque';
const estApporteur = (o) => !estBanque(o) && (o.type === 'Partenaire' || METIERS_APPORTEURS.includes(o.partner_job));

// Le partenaire bancaire est saisi au clavier sur le dossier (champ libre) : le
// rapprochement avec le répertoire se fait sur le nom, accents et casse ignorés.
const cle = (v) => (v || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const dossiersDeLaBanque = (nom) => { const k = cle(nom); return k ? deals().filter(d => cle(d.fields?.partenaire_banque) === k) : []; };

const FINANCEMENTS = () => act().fields.find(f => f.key === 'type_financement')?.options || [];
const etapeDe = (d) => d.status === 'won' ? 'Signé' : d.status === 'lost' ? 'Perdu' : (act().stages.find(s => s.key === d.stage)?.label || '');
const lien = (href, texte) => texte ? `<a href="${href}${esc(texte)}" onclick="event.stopPropagation()">${esc(texte)}</a>` : '—';

// La colonne « Dossier » : le nom du dossier, puis son statut en pastilles —
// l'étape, le feu du simulateur s'il y en a un, et l'origine de la demande.
const statutDossier = (c, d) => {
  const o = origineDe(c);
  const pastilleOrigine = o ? `<span class="ct-orig est-${o.key}" title="${esc(c.channel || 'Canal non renseigné')}">${esc(o.label)}</span>` : '';
  if (!d) return `<div class="ct-statut">${pastilleOrigine || '—'}</div>`;
  const feu = feuDe(d);
  // Le titre du dossier n'est plus redit ici (18/11/2026) : le nom et le projet ont
  // leurs colonnes, la cellule ne porte que le statut.
  return `<div class="ct-statut"><span class="ct-etape-pastille">${feu ? `<i class="cts-feu est-${feu}"></i>` : ''}${esc(etapeDe(d))}</span>${pastilleOrigine}</div>`;
};

// Les cellules d'une ligne Prospects / Clients, tirées du contact et de son dossier.
// Une simulation range ses chiffres sous d'autres noms (`emprunt`, `budget`) :
// on lit l'un ou l'autre, comme la fiche.
const nb = (v) => { const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.').replace(/[^\d.-]/g, '')); return Number.isFinite(n) && n ? n : null; };
const sousLigne = (t) => (t ? `<div class="small muted">${t}</div>` : '');
const ligneDossier = (c, d) => {
  const f = d?.fields || {};
  const lieu = [c.postal_code, c.city].filter(Boolean).join(' ');
  const fin = f.type_financement === 'Crédit professionnel' ? 'Financement professionnel' : f.type_financement;
  const projet = f.objectif || f.projet || '';
  const aFinancer = nb(f.montant_financement) ?? nb(f.emprunt);
  const total = nb(f.montant_projet) ?? nb(f.budget);
  const apport = nb(f.apport);
  const endet = nb(f.endettement);
  // Le feu de TOUS les dossiers (18/11/2026) : celui du simulateur, sinon celui
  // de l'endettement — `feuDossier` dans courtage-simulateur.js.
  const feu = d ? feuDossier(d) : '';
  const ton = feu ? `est-${feu}` : endet === null ? '' : endet <= 35 ? 'est-vert' : endet <= 38 ? 'est-orange' : 'est-rouge';
  // Le prochain rendez-vous ou la prochaine action datée du dossier.
  const prochaine = d ? db.t('activities').filter(a => a.deal_id === d.id && !a.done && a.due_date)
    .sort((x, y) => (x.due_date + (x.due_time || '')).localeCompare(y.due_date + (y.due_time || '')))[0] : null;
  const retard = prochaine && daysSince(prochaine.due_date) > 0;
  return {
    prospect: `<b>${esc(contactName(c))}</b>${sousLigne(lieu ? esc(lieu) : '<span class="ct-manque">Ville à compléter</span>')}`,
    coordonnees: `${c.phone ? lien('tel:', c.phone) : '<span class="ct-manque">Pas de téléphone</span>'}${sousLigne(c.email ? lien('mailto:', c.email) : '')}`,
    projet: fin || projet ? `<b class="ct-fin">${esc(fin || projet)}</b>${sousLigne(fin && projet ? esc(projet) : '')}` : '<span class="ct-manque">À compléter</span>',
    montant: aFinancer ? `<b class="num">${esc(eur(aFinancer))}</b>${sousLigne(total ? `sur ${esc(eur(total))}${apport && total ? ` · apport ${Math.round((apport / total) * 100)} %` : ''}` : '')}` : '—',
    // ⚠ LE FEU PORTE SON MOT, PAS SEULEMENT SA COULEUR : un point coloré seul
    // est illisible pour qui distingue mal le rouge du vert, et ne se cherche pas
    // au clavier. `FEUX_LIB` donne déjà les trois libellés.
    feu: feu ? `<span class="ct-faisa est-${feu}" title="${esc(TITRES_FEU[feu])}"><i></i>${esc(FEUX_LIB[feu])}</span>` : '—',
    // ⚠ LE LIBELLÉ DU FEU A QUITTÉ CETTE CELLULE le jour où il a eu sa colonne :
    // il s'y affichait quand l'endettement manquait, et les deux cellules
    // voisines auraient dit « Feu vert » deux fois de suite. La couleur, elle,
    // reste sur le pourcentage — c'est la même lecture, pas une répétition.
    faisabilite: endet !== null
      ? `<span class="ct-faisa ${ton}"><i></i>${String(endet).replace('.', ',')} %</span>${sousLigne('d’endettement')}`
      // Le montant est là mais pas les revenus : c'est la seule chose qui manque au
      // calcul, on le dit (18/11/2026, Mickael : « Revenus à compléter »).
      : d && aFinancer && !nb(f.revenus_foyer) ? '<span class="ct-manque est-orange">Revenus à compléter</span>' : '—',
    rdv: prochaine
      ? `<span class="ct-rdv ${retard ? 'est-retard' : ''}">${esc(fmtDate(prochaine.due_date))}${prochaine.due_time ? ` · ${esc(prochaine.due_time)}` : ''}</span>${sousLigne(esc(prochaine.title))}`
      : d && d.status === 'open' ? '<span class="ct-manque est-orange">À programmer</span>' : '—',
    csv: {
      nom: contactName(c), type: c.type, adresse: c.address, code_postal: c.postal_code, ville: c.city,
      telephone: c.phone, email: c.email, origine: c.channel,
      financement: fin, projet, montant_projet: total, apport, a_financer: aFinancer,
      feu: FEUX_LIB[feu] || '', endettement: endet, mensualite: nb(f.mensualite), capacite: nb(f.capacite),
      prochain_rdv: prochaine ? `${prochaine.due_date} ${prochaine.due_time || ''}`.trim() : '',
      dossier: d?.title, etape: d ? etapeDe(d) : '',
    },
  };
};
const FEUX_LIB = { vert: 'Feu vert', orange: 'Feu orange', rouge: 'Feu rouge' };
// Ce que chaque couleur veut dire, repris mot pour mot de l'accueil Courtage :
// deux écrans qui nomment différemment le même verdict se lisent comme deux
// verdicts.
const TITRES_FEU = {
  vert: 'Feu vert : projet faisable',
  orange: 'Feu orange : projet à optimiser',
  rouge: 'Feu rouge : projet à étudier',
};

// ⚠ UN PROSPECT DEVIENT CLIENT À L'OFFRE ÉDITÉE (18/11/2026, Mickael). En base,
// c'est le déclencheur `courtage_offre_rend_client` qui passe `contacts.type` à
// « Client » (migration 20261118150000). L'écran applique la même règle sans
// attendre de relire la fiche : la ligne change d'onglet au moment même où le
// dossier passe à « Offre éditée ».
//
// ⚠ DANS LES DEUX SENS DEPUIS LE MÊME JOUR (Mickael : « pouvoir rebasculer le
// client en prospect pour les étapes antérieures de l'offre éditée »). Un dossier
// passé par l'offre puis revenu à une étape antérieure, ouvert, ramène la fiche en
// Prospect — sauf autre dossier à l'offre ou gagné. Le passage par l'offre se lit
// dans `stage_history` : un client saisi « Client » d'emblée, qui ouvre un nouveau
// dossier, reste client (la base ne le déclasse pas non plus : rien n'a reculé).
const aLOffre = (d) => d.stage === 'offre' || d.status === 'won';
const revenuDeLOffre = (d) => d.status === 'open' && d.stage !== 'offre'
  && (d.stage_history || []).some(h => h.stage === 'offre');
const estClient = (c) => {
  const siens = deals().filter(d => d.contact_id === c.id);
  if (siens.some(aLOffre)) return true;
  if (siens.some(revenuDeLOffre)) return false;
  return c.type === 'Client';
};

// Le dossier de courtage d'un contact : l'ouvert le plus récent, sinon le plus récent.
const dossierDe = (contactId) => {
  const l = deals().filter(d => d.contact_id === contactId)
    .sort((x, y) => (x.status === 'open') === (y.status === 'open')
      ? String(y.created_at || '').localeCompare(String(x.created_at || ''))
      : (x.status === 'open' ? -1 : 1));
  return l[0] || null;
};

// La date qui range une ligne de la base : l'ajout du contact dans le CRM.
const recenceDe = ({ c }) => String(c?.created_at || '');

export const courtageBasePage = {
  title: () => 'La Référence Courtage — Base de données',
  render(root) {
    if (guard(root)) return {};
    const coquille = poserEspace(root);
    const state = { vue: 'prospects', q: '', canal: '', fin: '', focus: null };

    // Créer depuis cet écran, c'est créer pour La Référence Courtage : l'activité est
    // cochée d'avance et le type suit la vue ouverte, sinon la fiche n'apparaîtrait pas ici.
    const nouveau = () => {
      // ⚠ UN PROSPECT SE SAISIT PAR LE FORMULAIRE EN ÉTAPES (17/11/2026) : projet,
      // chiffres, prospect, rendez-vous — il crée le contact ET son dossier. Les
      // clients, apporteurs et banques gardent la fiche simple.
      if (state.vue === 'prospects') { nouveauProspectCourtage(draw); return; }
      const surOrg = ['apporteurs', 'banques'].includes(state.vue);
      if (surOrg) orgForm(null, draw, null, state.vue === 'banques' ? 'Banque' : 'Partenaire');
      else contactForm(null, draw);
      const f = document.querySelector(surOrg ? '#o-form' : '#c-form');
      if (!f) return;
      const coche = f.querySelector(`input[name="activities"][value="${KEY}"]`);
      // L'activité est cochée d'office et le champ retiré de la vue : sur l'espace d'une
      // structure, la question ne se pose pas. (.field est en display:flex, d'où le style.)
      if (coche) { coche.checked = true; const champ = coche.closest('.field'); if (champ) champ.style.display = 'none'; }
      if (surOrg && state.vue === 'banques') { const j = f.querySelector('[name="partner_job"]'); if (j) j.value = 'Banque'; }
      if (!surOrg && state.vue !== 'tous') { const t = f.querySelector('[name="type"]'); if (t) t.value = state.vue === 'clients' ? 'Client' : 'Prospect'; }
    };
    const libelleNouveau = () => ({ apporteurs: 'Apporteur', banques: 'Banque', clients: 'Client', prospects: 'Prospect' }[state.vue] || 'Contact');

    const draw = () => {
      const ts = terms(state.q);
      // Les fiches archivées sortent des listes actives. Elles se consultent et se
      // restaurent depuis l'espace BTP, qui porte l'onglet « Archivés ».
      const contacts = scope.contacts().filter(estCourtage).filter(estActive);
      const orgs = scope.orgs().filter(estCourtage).filter(estActive);
      const surOrg = ['apporteurs', 'banques'].includes(state.vue);

      let colonnes = [];
      let lignes = [];

      if (state.vue === 'apporteurs') {
        colonnes = ['Nom', 'Métier', 'Secteur', 'Téléphone', 'Email', 'Dossiers apportés', 'Signés', ''];
        lignes = orgs.filter(estApporteur)
          .filter(o => hit([o.name, o.partner_job, o.city, o.zone, o.email, o.phone], ts))
          .map(o => {
            const apportes = deals().filter(d => d.referrer_org_id === o.id);
            const signes = apportes.filter(d => d.status === 'won');
            const secteur = o.zone || o.city || '';
            return {
              id: o.id, kind: 'org',
              cells: [`<b>${esc(o.name)}</b>`, esc(o.partner_job || o.type || '—'), esc(secteur || '—'),
                lien('tel:', o.phone), lien('mailto:', o.email),
                `<span class="num">${apportes.length}</span>`, `<span class="num">${signes.length}</span>`],
              csv: { nom: o.name, metier: o.partner_job || o.type, secteur, telephone: o.phone, email: o.email, dossiers_apportes: apportes.length, signes: signes.length },
            };
          });
      } else if (state.vue === 'banques') {
        colonnes = ['Nom', 'Secteur', 'Téléphone', 'Email', 'Dossiers en cours', 'Offres éditées', 'Dernier contact', ''];
        lignes = orgs.filter(estBanque)
          .filter(o => hit([o.name, o.city, o.zone, o.email, o.phone], ts))
          .map(o => {
            const tous = dossiersDeLaBanque(o.name);
            const enCours = tous.filter(d => d.status === 'open');
            const offres = tous.filter(d => d.stage === 'offre' || d.status === 'won');
            const secteur = o.zone || o.city || '';
            const lc = o.last_contact_at ? daysSince(o.last_contact_at) : null;
            return {
              id: o.id, kind: 'org',
              cells: [`<b>${esc(o.name)}</b>`, esc(secteur || '—'), lien('tel:', o.phone), lien('mailto:', o.email),
                `<span class="num">${enCours.length}</span>`, `<span class="num">${offres.length}</span>`,
                lc === null ? '<span class="muted">Jamais</span>' : `${fmtDate(o.last_contact_at)} <span class="muted small">(${lc} j)</span>`],
              csv: { nom: o.name, secteur, telephone: o.phone, email: o.email, dossiers_en_cours: enCours.length, offres_editees: offres.length, dernier_contact: fmtDate(o.last_contact_at) },
            };
          });
      } else {
        const filtre = { clients: estClient, prospects: (c) => c.type === 'Prospect' && !estClient(c), tous: () => true }[state.vue];
        // ⚠ LES COLONNES SUIVENT LE FORMULAIRE (18/11/2026, Mickael : « revoir les
        // colonnes du tableau avec les informations remplies »). Une ligne dit ce
        // qu'un courtier regarde avant d'appeler : qui et où, comment le joindre,
        // ce qu'il veut financer, combien, si c'est faisable, quand on le rappelle,
        // où en est le dossier. Le type ne sert que dans « Tous les contacts ».
        // ⚠ LE FEU A SA COLONNE DEPUIS LE 18/11/2026 (Élodie : « rajoute les feux
        // rouge, jaune et vert dans la base de données, colonne du tableau »). Il
        // était déjà là, mais en pastille logée dans « Faisabilité » et dans
        // « Statut » : une couleur qu'on ne peut pas suivre du regard d'une ligne
        // à l'autre ne sert pas à trier un rappel du matin.
        //
        // ⚠ IL EST POSÉ JUSTE AVANT « FAISABILITÉ », pas en tête de ligne : c'est
        // le verdict de ce calcul, l'œil va de la couleur au pourcentage. Le
        // mettre en première colonne décalerait aussi le `splice(1, 0, 'Type')`
        // de la vue « Tous les contacts », qui compte sur la place du nom.
        colonnes = ['Prospect', 'Coordonnées', 'Projet', 'À financer', 'Feu', 'Faisabilité', 'Prochain rendez-vous', 'Statut', ''];
        if (state.vue === 'tous') colonnes.splice(1, 0, 'Type');
        lignes = contacts.filter(filtre)
          .filter(c => !state.canal || c.channel === state.canal)
          .map(c => ({ c, d: dossierDe(c.id) }))
          .filter(({ d }) => !state.fin || d?.fields?.type_financement === state.fin)
          .filter(({ c, d }) => hit([contactName(c), c.email, c.phone, c.city, c.channel, d?.title, d?.fields?.type_financement], ts))
          // ⚠ LE PLUS RÉCENT EN HAUT (19/11/2026, Élodie : « les lignes de contact
          // rangées du plus récent (en haut) au plus ancien »). « Récent » = la DATE
          // D'AJOUT DU CONTACT dans le CRM, et elle seule — précisé par Élodie le même
          // jour (« date d'ajout sur le crm »). Une première version prenait la plus
          // tardive du contact et de son dossier ; ce n'était pas la demande.
          .sort((x, y) => recenceDe(y).localeCompare(recenceDe(x)))
          .map(({ c, d }) => {
            const l = ligneDossier(c, d);
            const cells = [l.prospect, l.coordonnees, l.projet, l.montant, l.feu, l.faisabilite, l.rdv, statutDossier(c, d)];
            if (state.vue === 'tous') cells.splice(1, 0, esc(estClient(c) ? 'Client' : (c.type || '—')));
            return { id: c.id, kind: 'contact', cells, csv: l.csv };
          });
      }

      const compte = (v) => {
        if (v === 'apporteurs') return orgs.filter(estApporteur).length;
        if (v === 'banques') return orgs.filter(estBanque).length;
        if (v === 'tous') return contacts.length;
        return contacts.filter(v === 'clients' ? estClient : (c) => c.type === 'Prospect' && !estClient(c)).length;
      };

      // Banques citées sur un dossier mais absentes du répertoire : sans fiche, leurs
      // compteurs resteraient à zéro sans qu'on sache pourquoi.
      const sansFiche = state.vue !== 'banques' ? [] :
        [...new Set(deals().map(d => d.fields?.partenaire_banque).filter(Boolean))]
          .filter(n => !orgs.some(o => estBanque(o) && cle(o.name) === cle(n)));


      root.innerHTML = cadre('#/courtage/base', 'Base de données', `
        <div class="toolbar">
          <div class="seg">${VUES.map(v => `<button data-vue="${v.key}" class="${state.vue === v.key ? 'active' : ''}">${esc(v.label)} <span class="cnt">${compte(v.key)}</span></button>`).join('')}</div>
          <span class="grow"></span>
          <button class="btn ghost sm" id="c-export">Export CSV</button>
          <button class="btn" id="c-new">+ ${esc(libelleNouveau())}</button>
        </div>
        <div class="toolbar">
          ${searchInput('c-q', state, surOrg ? 'Rechercher un nom, un secteur, un email…' : 'Rechercher un nom, une ville, un email, un dossier…')}
          ${surOrg ? '' : `<select id="c-canal"><option value="">Tous les canaux</option>${CHANNELS.map(c => `<option ${state.canal === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>`}
          ${surOrg ? '' : `<select id="c-fin"><option value="">Tous les financements</option>${FINANCEMENTS().map(f => `<option ${state.fin === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select>`}
          <span class="muted small">${lignes.length} ligne${lignes.length > 1 ? 's' : ''}</span>
        </div>
        <div class="card">
          <div class="table-wrap"><table>
            <thead><tr>${colonnes.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
            <tbody>${lignes.map(r => `<tr class="click" data-row="${r.kind}|${r.id}">${r.cells.map(c => `<td>${c}</td>`).join('')}<td class="num acts"><button type="button" class="btn ghost sm" data-modif="${r.kind}|${r.id}" title="Modifier">&#10000;</button><button type="button" class="btn ghost sm" data-archiver="${r.kind}|${r.id}" title="Archiver : la fiche sort des listes, rien n&rsquo;est supprimé">&#128451;</button>${scope.canSupprimerFiche ? `<button type="button" class="btn ghost sm danger" data-suppr="${r.kind}|${r.id}" title="Supprimer définitivement, avec ses affaires et son historique">&#128465;</button>` : ''}</td></tr>`).join('')
              || `<tr><td colspan="${colonnes.length}"><div class="empty">Aucune fiche dans cette vue. Le bouton « + ${esc(libelleNouveau())} » en crée une, déjà rattachée à La Référence Courtage.</div></td></tr>`}</tbody>
          </table></div>
          ${sansFiche.length ? `<p class="muted small" style="margin-top:12px">Citées sur un dossier mais sans fiche au répertoire : ${sansFiche.map(n => esc(n)).join(', ')}. Créez leur fiche avec « + Banque » pour suivre leurs dossiers ici.</p>` : ''}
        </div>`);

      bindSearch(root, 'c-q', state, draw); restoreFocus(root, state);
      root.querySelectorAll('[data-vue]').forEach(b => b.onclick = () => { state.vue = b.dataset.vue; state.canal = ''; draw(); });
      root.querySelector('#c-canal')?.addEventListener('change', e => { state.canal = e.target.value; draw(); });
      root.querySelector('#c-fin')?.addEventListener('change', e => { state.fin = e.target.value; draw(); });
      // La ligne ouvre la fiche complète ; le crayon va droit au formulaire, d'où l'on
      // peut aussi supprimer (le CRM refuse la suppression d'un contact qui porte des affaires).
      root.querySelectorAll('[data-row]').forEach(tr => tr.onclick = (e) => {
        if (e.target.closest('[data-modif], [data-archiver], [data-suppr]')) return;
        const [kind, id] = tr.dataset.row.split('|');
        // ⚠ UN PROSPECT OU UN CLIENT OUVRE SON DOSSIER (18/11/2026, Mickael : « que
        // la fiche soit la même dans la base de données et la pipeline dossiers ») :
        // la fiche du dossier porte le prospect, le projet et les chiffres, la
        // fiche contact seule n'en montrait que les coordonnées. Sans dossier,
        // c'est la fiche contact.
        if (kind === 'org') openOrg(id, draw);
        else { const d = dossierDe(id); if (d) openDeal(d.id, draw); else openContact(id, draw); }
      });
      root.querySelectorAll('[data-modif]').forEach(b => b.onclick = () => {
        const [kind, id] = b.dataset.modif.split('|');
        // Le crayon d'un prospect qui a un dossier rouvre le formulaire en étapes, rempli.
        const d = kind === 'contact' ? dossierDe(id) : null;
        if (kind === 'org') orgForm(db.byId('organisations', id), draw);
        else if (d) nouveauProspectCourtage(draw, { dealId: d.id });
        else contactForm(db.byId('contacts', id), draw);
      });
      root.querySelectorAll('[data-archiver]').forEach(b => b.onclick = () => {
        const [kind, id] = b.dataset.archiver.split('|');
        archiverFiche(kind === 'org' ? 'organisations' : 'contacts', id, draw);
      });
      root.querySelectorAll('[data-suppr]').forEach(b => b.onclick = () => {
        const [kind, id] = b.dataset.suppr.split('|');
        supprimerDefinitivement(kind === 'org' ? 'organisations' : 'contacts', id, draw);
      });
      root.querySelector('#c-new').onclick = () => nouveau();
      root.querySelector('#c-export').onclick = () => csvDownload(`courtage-${state.vue}.csv`, lignes.map(r => r.csv));
    };

    draw();
    return { refresh: draw, destroy: coquille.retirer };
  },
};

// ---------------------------------------------------------------- Vivier courtiers
// L'écran est celui du module Vivier ; il est simplement rendu dans la coquille de la
// structure. `.esp-body` a la même mise en page que `.content`, le rendu est identique.
export const courtageVivierPage = {
  title: () => 'La Référence Courtage — Vivier courtiers',
  render(root) {
    if (guard(root)) return {};
    const coquille = poserEspace(root);
    root.innerHTML = cadre('#/courtage/vivier', 'Vivier courtiers', '');
    const vue = vivierPage.render(root.querySelector('.esp-body'));
    return {
      refresh: () => vue.refresh?.(),
      destroy: () => { vue.destroy?.(); coquille.retirer(); },
    };
  },
};
