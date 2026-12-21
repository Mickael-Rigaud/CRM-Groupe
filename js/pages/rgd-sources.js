// « Sources à compléter » — les clients signés dont on ne sait pas d'où ils
// viennent (03/12/2026). Voir l'en-tête de `js/data/rgd-sources.js` pour le
// pourquoi : le tableau « ce que rapporte chaque source » n'a de sens qu'une
// fois cette liste vidée.
//
// ⚠ LA SOURCE SE CHOISIT SUR LA LIGNE, SANS OUVRIR LA FICHE : trente-trois
// clients à renseigner, c'est trente-trois menus, pas trente-trois fiches à
// ouvrir et refermer (même règle que la date de relance dans Clients &
// prospects, 01/10/2026).
//
// ⚠ UNE LIGNE RENSEIGNÉE RESTE À L'ÉCRAN JUSQU'AU PROCHAIN PASSAGE, en vert :
// la faire disparaître sous le doigt ferait perdre la trace d'un mauvais
// choix, qu'on corrige en choisissant une autre source.
//
// ⚠ UNE LISTE DÉROULANTE, MAIS EN COULEUR. Le 03/12/2026 Élodie trouvait la
// liste « assez fade » : elle a été remplacée par des pastilles, une par
// source. Avec « Projet locatif » (retiré depuis), neuf pastilles par ligne : « ça fait trop
// chargé », la liste revient le jour même. Elle garde ce que les pastilles
// avaient apporté : la couleur de la source choisie (celle de la barre et de
// la toile), en fond et en point devant le nom. Choisir « — Choisir — » efface.
//
// ⚠ ET UN RÉCAPITULATIF PAR SOURCE sous la liste (même jour : « si jamais on
// s'est trompé et que l'on veut changer la source d'un chantier ») : tous les
// chantiers qui ont une source, rangés par source, chacun avec « Changer »
// qui déplie la même liste.
// ⚠ LE RÉCAPITULATIF A DISPARU LE SOIR MÊME : chaque barre de « Chiffre signé
// par source » se déplie sur ses chantiers, avec le même « Changer ».
import { scope } from '../data/scope.js';
import { esc, eur, fmtDate, toast } from '../ui.js';
import { poserEspace } from './espace.js';
import { cadre, guard } from './rgd-espace.js';
import { clientsSignes, enregistrerSource, sourcesAjoutees, ajouterSource, couleurSource,
  apporteursRgd, enregistrerApporteur, devisHorsBilan, trancherHorsBilan } from '../data/rgd-sources.js';
import { CONNU, CONNU_APPORTEUR as APPORTEUR } from '../data/rgd-formulaire.js';
import { ouvrirFicheDuClient } from './rgd-clients.js';

// Les couleurs des sources vivent dans js/data/rgd-sources.js (`couleurSource`).

/**
 * La carte « Chiffre signé par source » : sur l'écran Sources, et sur la Vue
 * d'ensemble RGD (03/12/2026, Élodie : « le graphique je le trouve caché dans
 * le CRM »), où `lien` ajoute le bouton qui mène à l'écran pour compléter.
 * ⚠ CLIENTS SIGNÉS SEULEMENT, ceux qui ont un devis signé dans le CRM : les 49
 * fiches « client » importées le 21/09 sans aucun devis n'y sont pas, c'est
 * voulu (Élodie : « les clients signés qui ont généré un chiffre d'affaires »).
 * ⚠ DEPUIS LE 03/12/2026 (après-midi), CE SONT LES CHANTIERS DU BILAN
 * COMMERCIAL DEPUIS LA CRÉATION : voir l'en-tête de js/data/rgd-sources.js.
 */
export function carteSources({ lien = false } = {}) {
  const tous = clientsSignes();
  // ⚠ LA RÉPARTITION SE LIT SUR TOUS LES CLIENTS SIGNÉS, PAS SUR LA LISTE À
  // COMPLÉTER (03/12/2026, Élodie : « ce tableau une fois complété ça peut
  // donner lieu à un graphique sympa ? »). La part grise « source
  // inconnue » est celle qui reste à remplir : elle rétrécit à chaque menu
  // choisi plus bas, le graphique se redessine avec la ligne.
  const parSource = new Map();
  for (const l of tous) {
    const k = l.source || '';
    const g = parSource.get(k) || { source: k, chantiers: 0, montant: 0 };
    g.chantiers += 1; g.montant += l.montant;
    parSource.set(k, g);
  }
  const total = tous.reduce((t, l) => t + l.montant, 0);
  const groupes = [...parSource.values()].sort((a, b) =>
    (a.source ? 0 : 1) - (b.source ? 0 : 1) || b.montant - a.montant);
  const pct = (m) => total ? Math.round(m / total * 100) : 0;
  return tous.length ? `
    <section class="card"${lien ? '' : ' style="margin-bottom:14px"'}>
      <div class="card-head"><h2>Chiffre signé par source</h2>
        <span class="grow"></span>
        <span class="muted small">${esc(eur(total))} HT · ${tous.length} chantier${tous.length > 1 ? 's' : ''}</span>
        ${lien ? `<a class="btn ghost sm" href="#/rgd/sources" style="margin-left:10px">${parSource.has('') ? 'Compléter les sources' : 'Voir le détail'} →</a>` : ''}</div>
      <div role="img" aria-label="Répartition du chiffre signé par source"
        style="display:flex;height:22px;border-radius:6px;overflow:hidden;background:var(--line);gap:2px">
        ${groupes.filter(g => g.montant > 0).map(g => `<i title="${esc(g.source || 'Source inconnue')} · ${esc(eur(g.montant))}"
          style="display:block;flex:${g.montant} 1 0;min-width:4px;background:${couleurSource(g.source)}"></i>`).join('')}
      </div>
      <ul style="list-style:none;margin:12px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(310px,100%),1fr));gap:6px 18px">
        ${groupes.map(g => `<li style="display:flex;align-items:baseline;gap:8px;font-size:13px">
          <span style="flex:none;width:10px;height:10px;border-radius:3px;background:${couleurSource(g.source)};align-self:center"></span>
          <span style="flex:1;min-width:0">${g.source ? esc(g.source) : '<span class="muted">Source inconnue</span>'}
            <span class="muted"> · ${g.chantiers} chantier${g.chantiers > 1 ? 's' : ''}</span></span>
          <b style="white-space:nowrap">${esc(eur(g.montant))}</b>
          <span class="muted" style="width:36px;text-align:right">${pct(g.montant)} %</span></li>`).join('')}
      </ul>
      ${parSource.has('') ? `<p class="small muted" style="margin:10px 0 0">Provisoire : la part grise se réduit
        à mesure que les sources sont complétées${lien ? ' dans l’écran Sources' : ' ci-dessous'}.</p>` : ''}
    </section>` : '';
}

// La toile d'araignée des sources (03/12/2026, Élodie : « un graphique en mode
// toile d'araignée à côté de objectifs du mois », les deux mesures superposées).
//
// ⚠ UNE BRANCHE PAR SOURCE CONNUE, TOUJOURS LES MÊMES ET DANS LE MÊME ORDRE :
// une branche qui apparaîtrait avec son premier client déformerait la toile
// d'un jour à l'autre. « Source inconnue » n'est PAS une branche : elle
// écraserait toutes les autres tant que la liste n'est pas remplie ; elle est
// dite en clair sous la toile.
// ⚠ LES DEUX FORMES SONT EN % DE LEUR PROPRE TOTAL (chiffre signé d'un côté,
// clients de l'autre), sur les seuls clients dont la source est connue : c'est
// ce qui les rend superposables. L'échelle va jusqu'à la plus grande part, pas
// à 100 % — à huit branches, une toile graduée à 100 % resterait au centre.
// ⚠ LES BRANCHES SONT LA LISTE « Connu via » DE LA FICHE PROJET (`CONNU`,
// js/data/rgd-formulaire.js), dans son ordre : une seule liste pour les deux
// écrans. Ici on ne pose que les noms courts. « Autre » n'est plus une
// branche : on y écrit la vraie source, qui devient sa propre branche dès
// qu'un chantier la porte (voir `choixSources`).
const COURT = { 'Meta Ads': 'Meta', 'Recherche Google': 'Google', 'Publicité (flyer, affichage…)': 'Publicité',
  'Réseau personnel': 'Réseau perso', 'Réseau professionnel': 'Réseau pro', 'Partenaire / apporteur': 'Apporteur' };
const BRANCHES = CONNU.map(k => [k, COURT[k] || k]);
const C_CA = '#EA580C', C_CLI = '#2563EB';

// Les choix « Connu via » de l'écran Sources : les branches de la toile,
// dans le même ordre, plus une valeur ancienne hors liste si la ligne en porte
// une (elle reste visible et sélectionnée, rien ne l'efface en silence).
// ⚠ « Meta Ads » Y EST, alors que la fiche projet ne le propose pas (Meta s'y
// déduit de la source technique `meta_ads`) : un chantier de 2024 venu d'une
// pub Meta n'a aucune autre façon de le dire.
// ⚠ « AUTRE » OUVRE UNE SAISIE (03/12/2026, Élodie : « quand on sélectionne
// autre je voudrais avoir la possibilité d'écrire et d'ajouter une nouvelle
// ligne à la liste déroulante »). Ce qui est écrit devient la source du
// chantier ET une ligne de la liste pour tout le monde (réglage
// `sources_ajoutees`, voir js/data/rgd-sources.js), après les sources de base.
// Une ancienne valeur « Autre » reste visible et sélectionnée sur sa ligne.
const AUTRE = '__autre';
const INCONNUE = '__inconnue';
const choixSources = (val) => {
  const l = [...BRANCHES, ...sourcesAjoutees().filter(a => !BRANCHES.some(([k]) => k === a)).map(a => [a, a])];
  return val && !l.some(([k]) => k === val) ? [...l, [val, val]] : l;
};

// ⚠ UNE TOILE « MODERNE ET DYNAMIQUE » (03/12/2026, Élodie, sur la Vue
// d'ensemble : « c'est bien la toile mais je voudrais qu'elle soit plus moderne
// et dynamique »). Même langue que l'écran Sources et le tableau de bord :
// formes en dégradé (orange → rose pour le chiffre, indigo → cyan pour les
// chantiers) avec un halo, anneaux en bandes douces, points cerclés de blanc,
// la source n°1 qui pulse, sa part sous chaque nom de branche, et la toile qui
// s'ouvre depuis le centre.
// ⚠ L'OUVERTURE EST UNE ANIMATION SANS `fill-mode: forwards` : si elle ne
// part pas, la toile est simplement là (règle du tableau de bord). Elle ne
// joue QUE sur la Vue d'ensemble (`lien`) : l'écran Sources redessine la carte
// à chaque source choisie et a sa propre entrée, une fois, à l'ouverture.
// ⚠ `classe` POSE LA LARGEUR DANS LA GRILLE DE L'ÉCRAN SOURCES (`tb-x5`). Elle
// s'y ajoutait par un remplacement de texte sur `class="card rgd-toile"` : le
// jour où la carte a pris une classe de plus, le remplacement n'a plus rien
// trouvé, et la toile s'est retrouvée dans une colonne de 120 px (03/12/2026).
export function carteToileSources({ lien = true, classe = '' } = {}) {
  const tous = clientsSignes();
  if (!tous.length) return '';
  const connus = tous.filter(l => l.source);
  const inconnus = tous.filter(l => !l.source);
  const branches = [...BRANCHES];
  for (const l of connus) if (!branches.some(([k]) => k === l.source)) branches.push([l.source, l.source]);
  const caTot = connus.reduce((t, l) => t + l.montant, 0);
  const parB = branches.map(([k, court]) => {
    const ls = connus.filter(l => l.source === k);
    const ca = ls.reduce((t, l) => t + l.montant, 0);
    return { k, court, ca, n: ls.length,
      pCa: caTot ? ca / caTot * 100 : 0, pCli: connus.length ? ls.length / connus.length * 100 : 0 };
  });
  const premier = [...parB].sort((a, b) => b.ca - a.ca)[0];
  const premierCli = [...parB].sort((a, b) => b.n - a.n || b.ca - a.ca)[0];
  // ⚠ DEUX ONGLETS, UNE FORME À LA FOIS (21/12/2026, Élodie : « deux onglets
  // où l'on peut voir soit le chiffre signé soit les chantiers pour que ce
  // soit plus clair visuellement »). Les deux formes restent dessinées : un
  // bouton radio + `:has()` cache l'autre, sans redessiner. Le choix est
  // retenu dans la page (`__toileVue`) : l'écran Sources redessine la carte à
  // chaque source choisie, et l'onglet ne doit pas revenir à « Chiffre ».
  // ⚠ L'ÉCHELLE RESTE COMMUNE aux deux onglets : passer de l'un à l'autre
  // compare les deux formes à la même mesure.
  const vue = globalThis.__toileVue === 'cli' ? 'cli' : 'ca';
  const nomOnglet = 'toileVue' + Math.random().toString(36).slice(2, 8);
  const max = Math.max(10, Math.ceil(Math.max(...parB.map(b => Math.max(b.pCa, b.pCli))) / 10) * 10);
  const W = 420, H = 310, cx = W / 2, cy = H / 2 + 2, R = 102;
  const ang = (i) => -Math.PI / 2 + i * 2 * Math.PI / branches.length;
  const pt = (i, v) => [cx + Math.cos(ang(i)) * R * v / max, cy + Math.sin(ang(i)) * R * v / max];
  const f = (n) => n.toFixed(1);
  const anneau = (fr) => branches.map((_, i) => pt(i, max * fr).map(f).join(',')).join(' ');
  const forme = (cle, deg, coul, nom) => connus.length ? `
    <g class="toile-forme${cle === 'pCa' ? ' t-ca v-ca' : ' t-cli v-cli'}"><polygon points="${parB.map((b, i) => pt(i, b[cle]).map(f).join(',')).join(' ')}"
      fill="url(#${deg})" fill-opacity="${cle === 'pCa' ? '.34' : '.24'}" stroke="url(#${deg})" stroke-width="2.6"
      stroke-linejoin="round" filter="url(#tlHalo)"/>
    ${parB.map((b, i) => b[cle] > 0 ? `<circle class="toile-point" cx="${f(pt(i, b[cle])[0])}" cy="${f(pt(i, b[cle])[1])}" r="4.6"
      fill="${coul}" stroke="#fff" stroke-width="2">
      <title>${esc(b.court)} · ${nom} : ${Math.round(b[cle])} %${cle === 'pCa' ? ` (${esc(eur(b.ca))})` : ` (${b.n} chantier${b.n > 1 ? 's' : ''})`}</title></circle>` : '').join('')}</g>` : '';
  const iPremier = premier?.ca ? parB.indexOf(premier) : -1;
  const pouls = iPremier >= 0 ? (() => { const [x, y] = pt(iPremier, premier.pCa);
    return `<circle class="toile-pouls v-ca" cx="${f(x)}" cy="${f(y)}" r="5" fill="none" stroke="${C_CA}" stroke-width="2"/>`; })() : '';
  const iPremierCli = premierCli?.n ? parB.indexOf(premierCli) : -1;
  const poulsCli = iPremierCli >= 0 ? (() => { const [x, y] = pt(iPremierCli, premierCli.pCli);
    return `<circle class="toile-pouls v-cli" cx="${f(x)}" cy="${f(y)}" r="5" fill="none" stroke="#5B52F0" stroke-width="2"/>`; })() : '';
  const etiquette = (b, i) => {
    const [x, y] = pt(i, max * 1.2);
    const c = Math.cos(ang(i));
    const ancre = Math.abs(c) < .2 ? 'middle' : c > 0 ? 'start' : 'end';
    const dy = b.n ? -6 : 0;
    return `<text x="${f(x)}" y="${f(y + dy)}" text-anchor="${ancre}" dominant-baseline="middle"
      style="font-size:11px;fill:${b.n ? 'var(--text)' : 'var(--muted-2, #9AA0B4)'};font-weight:${b.n ? 700 : 500}">${esc(b.court)}</text>
      ${b.n ? `<text class="v-ca" x="${f(x)}" y="${f(y + 8)}" text-anchor="${ancre}" dominant-baseline="middle"
        style="font-size:10.5px;font-weight:800;fill:${C_CA}">${Math.round(b.pCa)} %</text>
        <text class="v-cli" x="${f(x)}" y="${f(y + 8)}" text-anchor="${ancre}" dominant-baseline="middle"
        style="font-size:10.5px;font-weight:800;fill:#5B52F0">${b.n} · ${Math.round(b.pCli)} %</text>` : ''}`;
  };
  return `
    <section class="card rgd-toile toile-vive${lien ? ' toile-anime' : ''}${classe ? ' ' + classe : ''}">
      <div class="card-head"><h2>D’où viennent les chantiers</h2>
        <span class="grow"></span>
        ${lien ? `<a class="btn ghost sm" href="#/rgd/sources">${inconnus.length ? 'Compléter' : 'Détail'} →</a>` : ''}</div>
      ${/* ⚠ LA PÉRIODE EST DITE (07/12/2026, Élodie : « rajoute une mention
            depuis 2023 ou depuis sa création ») : la toile compte TOUS les
            chantiers signés, du premier devis (novembre 2023) à aujourd'hui,
            alors qu'elle voisine avec des objectifs du mois. */ ''}
      <p class="toile-depuis">Depuis la création de RGD Renova, en 2023</p>
      <div class="toile-onglets" role="radiogroup" aria-label="Mesure affichée">
        <label><input type="radio" name="${nomOnglet}" value="ca"${vue === 'ca' ? ' checked' : ''}
          onchange="globalThis.__toileVue=this.value"><span>Chiffre signé</span></label>
        <label><input type="radio" name="${nomOnglet}" value="cli"${vue === 'cli' ? ' checked' : ''}
          onchange="globalThis.__toileVue=this.value"><span>Chantiers</span></label>
      </div>
      ${premier?.ca ? `<div class="toile-un v-ca"><span class="toile-un-lb">N°1</span><b>${esc(premier.court)}</b>
        <span>${Math.round(premier.pCa)} % du chiffre signé · ${esc(eur(premier.ca))}</span></div>` : ''}
      ${premierCli?.n ? `<div class="toile-un v-cli"><span class="toile-un-lb t-lb-cli">N°1</span><b>${esc(premierCli.court)}</b>
        <span>${Math.round(premierCli.pCli)} % des chantiers · ${premierCli.n} chantier${premierCli.n > 1 ? 's' : ''}</span></div>` : ''}
      <svg viewBox="0 0 ${W} ${H}" role="img" style="width:100%;max-width:440px;height:auto;display:block;margin:0 auto;overflow:visible"
        aria-label="Part du chiffre signé et des chantiers par source">
        <defs>
          <linearGradient id="tlCa" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF7A2D"/><stop offset="1" stop-color="#FF4D8D"/></linearGradient>
          <linearGradient id="tlCli" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#5B52F0"/><stop offset="1" stop-color="#22B8E0"/></linearGradient>
          <radialGradient id="tlFond"><stop offset="0" stop-color="#8B7BFF" stop-opacity=".16"/><stop offset="1" stop-color="#8B7BFF" stop-opacity="0"/></radialGradient>
          <filter id="tlHalo" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur in="SourceAlpha" stdDeviation="5"/><feOffset dy="3"/>
            <feComponentTransfer><feFuncA type="linear" slope=".22"/></feComponentTransfer>
            <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
        </defs>
        <circle cx="${cx}" cy="${cy}" r="${R * 1.12}" fill="url(#tlFond)"/>
        ${[1, .75, .5, .25].map((fr, k) => `<polygon points="${anneau(fr)}" fill="${k % 2 ? '#fff' : '#F4F3FE'}" fill-opacity="${k % 2 ? .55 : .9}"
          stroke="#E3E1F7" stroke-width="1"/>`).join('')}
        ${branches.map((_, i) => { const [x, y] = pt(i, max); return `<line x1="${cx}" y1="${cy}" x2="${f(x)}" y2="${f(y)}" stroke="#E3E1F7" stroke-width="1" stroke-dasharray="2 3"/>`; }).join('')}
        ${/* Plus d'étiquette d'échelle (« 90 % ») : retirée le 03/12/2026 à la
              demande d'Élodie. La part de chaque branche est écrite sous son nom. */ ''}
        ${forme('pCli', 'tlCli', '#5B52F0', 'chantiers')}
        ${forme('pCa', 'tlCa', C_CA, 'chiffre signé')}
        ${pouls}${poulsCli}
        ${parB.map(etiquette).join('')}
        ${connus.length ? '' : `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="middle"
          style="font-size:12px;fill:var(--muted)">Aucune source renseignée</text>`}
      </svg>
      <div class="toile-legende">
        <span class="v-ca"><i style="background:linear-gradient(90deg,#FF7A2D,#FF4D8D)"></i>Chiffre signé <b>${esc(eur(caTot))}</b></span>
        <span class="v-cli"><i style="background:linear-gradient(90deg,#5B52F0,#22B8E0)"></i>Chantiers <b>${connus.length}</b></span>
      </div>
      ${inconnus.length ? `<p class="small muted" style="margin:10px 0 0;text-align:center">
        ${inconnus.length} chantier${inconnus.length > 1 ? 's' : ''} sur ${tous.length}
        (${esc(eur(inconnus.reduce((t, l) => t + l.montant, 0)))}) sans source : hors toile tant qu’elle n’est pas renseignée.</p>` : ''}
      <style>
        .toile-vive { position: relative; overflow: hidden;
          background: radial-gradient(120% 80% at 100% 0%, rgba(255,122,45,.07), transparent 55%),
                      radial-gradient(120% 90% at 0% 100%, rgba(91,82,240,.08), transparent 55%), var(--surface, #fff); }
        .toile-depuis { margin: -4px 0 6px; font-size: 12px; color: var(--muted); }
        .toile-un { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; margin: 2px 0 2px; font-size: 12.5px; color: var(--muted); }
        .toile-un-lb { font-size: 10px; font-weight: 800; letter-spacing: .08em; color: #fff; border-radius: 999px; padding: 2px 8px;
          background: linear-gradient(100deg, #FF7A2D, #FF4D8D); align-self: center; }
        .toile-un b { font-family: var(--font-display); font-size: 17px; font-weight: 800; letter-spacing: -.03em;
          background: linear-gradient(100deg, #5B52F0, #FF4D8D 60%, #FF7A2D); -webkit-background-clip: text; background-clip: text; color: transparent; }
        .toile-onglets { display: inline-flex; gap: 4px; padding: 4px; margin: 4px 0 8px; border-radius: 999px;
          background: rgba(91,82,240,.07); border: 1px solid var(--line); }
        .toile-onglets label { cursor: pointer; }
        .toile-onglets input { position: absolute; opacity: 0; pointer-events: none; }
        .toile-onglets span { display: block; padding: 6px 14px; border-radius: 999px; font-size: 12.5px; font-weight: 700;
          color: var(--muted); transition: background .2s, color .2s; }
        .toile-onglets input:focus-visible + span { outline: 2px solid #5B52F0; outline-offset: 1px; }
        .toile-onglets input[value="ca"]:checked + span { color: #fff; background: linear-gradient(100deg, #FF7A2D, #FF4D8D); }
        .toile-onglets input[value="cli"]:checked + span { color: #fff; background: linear-gradient(100deg, #5B52F0, #22B8E0); }
        .toile-vive:has(.toile-onglets input[value="ca"]:checked) .v-cli,
        .toile-vive:has(.toile-onglets input[value="cli"]:checked) .v-ca { display: none; }
        .toile-un-lb.t-lb-cli { background: linear-gradient(100deg, #5B52F0, #22B8E0); }
        .toile-legende { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-top: 4px; }
        .toile-legende span { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; color: var(--muted);
          background: rgba(255,255,255,.8); border: 1px solid var(--line); border-radius: 999px; padding: 4px 11px; }
        .toile-legende i { width: 16px; height: 6px; border-radius: 3px; display: inline-block; }
        .toile-legende b { color: var(--text); font-weight: 800; }
        .toile-vive .toile-forme { transform-box: view-box; transform-origin: ${cx}px ${cy}px; }
        .toile-anime .toile-forme { animation: toileOuvre 1.2s cubic-bezier(.2,.8,.2,1) backwards; }
        .toile-anime .toile-forme.t-ca { animation-delay: .18s; }
        @keyframes toileOuvre { from { transform: scale(.05) rotate(-25deg); opacity: 0; } }
        .toile-point { transition: r .2s; cursor: default; }
        .toile-point:hover { r: 7; }
        .toile-pouls { transform-box: fill-box; transform-origin: center; animation: toilePouls 2.4s ease-out infinite; }
        @keyframes toilePouls { 0% { transform: scale(1); opacity: .9; } 100% { transform: scale(3.2); opacity: 0; } }
        @media (prefers-reduced-motion: reduce) { .toile-anime .toile-forme, .toile-pouls { animation: none !important; } }
      </style>
    </section>`;
}

// ⚠ LA PRÉSENTATION EST CELLE DU TABLEAU DE BORD (03/12/2026, Élodie : « je
// voudrais une présentation moderne et dynamique »). Le tableau de bord en
// bento animé est le seul écran qu'elle ait validé sur ce critère (12/11/2026,
// après dix propositions figées refusées : « on dirait un vieux CRM ») : on en
// reprend la langue — `.ecran-tb`, halos qui dérivent, tuiles de tailles
// inégales, grands chiffres qui comptent, barres qui poussent, entrée en
// cascade — plutôt que d'en inventer une seconde.
// ⚠ L'ENTRÉE NE SE JOUE QU'À L'OUVERTURE : chaque source choisie redessine
// l'écran, et rejouer la cascade à chaque clic sur trente chantiers serait un
// spectacle imposé. Les redessins posent directement l'état final.
const SANS_MOUVEMENT = () => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

function compter(el) {
  const fin = Number(el.dataset.n);
  if (!isFinite(fin)) return;
  const ecrire = (v) => { el.textContent = el.dataset.eur ? eur(v) : Math.round(v).toLocaleString('fr-FR') + (el.dataset.suffixe || ''); };
  let i = 0; const total = 34;
  const pas = () => { i++; ecrire(fin * (1 - Math.pow(1 - i / total, 3))); if (i < total) setTimeout(pas, 28); else ecrire(fin); };
  pas();
}

// ⚠ VISIBLE PAR DÉFAUT : c'est ce script qui cache les cartes (`.anime`) avant
// de les révéler. S'il ne part pas, tout est simplement là.
function animerEntree(root) {
  const bento = root.querySelector('.tb-bento');
  if (!bento) return;
  const cartes = [...bento.children];
  const poserFinal = (c) => {
    c.classList.add('tb-vu');
    c.querySelectorAll('[data-large]').forEach(b => { b.style.width = b.dataset.large + '%'; });
    c.querySelectorAll('[data-arc]').forEach(a => { a.style.strokeDashoffset = a.dataset.arc; });
  };
  if (SANS_MOUVEMENT()) return;
  cartes.forEach(c => {
    c.querySelectorAll('[data-large]').forEach(b => { b.style.width = '0%'; });
    c.querySelectorAll('[data-arc]').forEach(a => { a.style.strokeDashoffset = a.dataset.circ; });
  });
  bento.classList.add('anime');
  const animer = (c) => {
    if (c.dataset.vu) return;
    c.dataset.vu = '1';
    c.classList.add('tb-vu');
    setTimeout(() => poserFinal(c), 200);
    c.querySelectorAll('.tb-nb').forEach(compter);
  };
  const obs = new IntersectionObserver((lot) => lot.forEach(e => {
    if (!e.isIntersecting) return;
    setTimeout(() => animer(e.target), (cartes.indexOf(e.target) % 4) * 90);
    obs.unobserve(e.target);
  }), { threshold: 0.08 });
  cartes.forEach(c => obs.observe(c));
  // Filet : une carte jamais vue par l'observateur ne doit pas rester cachée.
  setTimeout(() => cartes.forEach(animer), 1600);
}

const initiales = (s) => String(s || '').replace(/^SCI\s+/i, '').split(/[\s-]+/).filter(Boolean)
  .slice(0, 2).map(m => m[0]).join('').toUpperCase() || '?';
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

export const rgdSourcesPage = {
  title: () => 'RGD Renova — Sources',
  render(root) {
    if (guard(root)) return {};
    const coquille = poserEspace(root);
    root.classList.add('ecran-tb');
    // Les clés des chantiers sans source À L'OUVERTURE : ce sont elles qu'on
    // travaille, même une fois renseignées.
    // `saisie` : la ligne dont la liste a laissé place au champ « Autre ».
    // `ouverte` : la barre de « Chiffre signé par source » dépliée (la source,
    // ou INCONNUE pour la part grise).
    const state = { aFaire: null, edite: null, premier: true, saisie: null, ouverte: null };

    const draw = () => {
      const tous = clientsSignes();
      if (!state.aFaire) state.aFaire = new Set(tous.filter(l => !l.source).map(l => l.cle));
      const lignes = tous.filter(l => state.aFaire.has(l.cle));
      const horsBilan = devisHorsBilan();
      const restants = tous.filter(l => !l.source);
      const recap = tous.filter(l => l.source);
      const total = tous.reduce((t, l) => t + l.montant, 0);
      const caConnu = recap.reduce((t, l) => t + l.montant, 0);
      const caRestant = restants.reduce((t, l) => t + l.montant, 0);
      const pctFait = tous.length ? Math.round(recap.length / tous.length * 100) : 0;

      // Une ligne = `[liste, index]` : `data-src="a:3"` pour la liste à
      // compléter, `data-src="r:3"` pour le récapitulatif.
      const pastilles = (l, ref) => state.saisie === ref.split(':')[0] + ':' + l.cle
        ? `<form class="src-autre" data-autre="${ref}" style="--c:${couleurSource(l.source)}">
            <input type="text" maxlength="60" placeholder="Préciser la source…" aria-label="Autre source — ${esc(l.client)}" required>
            <button type="submit" class="src-ok">Ajouter</button>
            <button type="button" class="src-annule" data-annule title="Annuler" aria-label="Annuler">×</button>
          </form>`
        : `<select class="src-select${l.source ? ' on' : ''}" data-src="${ref}"
          style="--c:${couleurSource(l.source)}" aria-label="Connu via — ${esc(l.client)}">
          <option value="">— Choisir —</option>
          ${choixSources(l.source).map(([o]) => `<option value="${esc(o)}"${o === l.source ? ' selected' : ''}>${esc(o)}</option>`).join('')}
          <option value="${AUTRE}">Autre (préciser)…</option>
        </select>`;
      const groupesRecap = choixSources('').map(([o, court]) => ({ o, court }))
        .concat([...new Set(recap.map(l => l.source))].filter(v => !choixSources('').some(([o]) => o === v)).map(o => ({ o, court: o })))
        .map(g => ({ ...g, lignes: recap.filter(l => l.source === g.o) }))
        .map(g => ({ ...g, montant: g.lignes.reduce((t, l) => t + l.montant, 0) }))
        .filter(g => g.lignes.length)
        .sort((a, b) => b.montant - a.montant);
      // Les barres : toutes les sources connues, puis la part grise inconnue.
      const barres = [...groupesRecap, ...(restants.length ? [{ o: '', court: 'Source inconnue', lignes: restants, montant: caRestant }] : [])];
      const maxBarre = Math.max(1, ...barres.map(b => b.montant));
      const top = groupesRecap.slice(0, 3);
      const p = state.premier && !SANS_MOUVEMENT();
      // Au premier passage les barres partent de zéro ; ensuite elles sont posées.
      const larg = (v) => `data-large="${v.toFixed(1)}" style="width:${v.toFixed(1)}%`;
      // Une ligne de chantier sous une barre dépliée.
      const ligneDetail = (l, b) => {
        const liste = b.o ? 'r' : 'u';
        const i = (b.o ? recap : restants).indexOf(l);
        const edit = state.edite === l.cle || !b.o;
        return `<div class="src-ligne${state.edite === l.cle ? ' ouvert' : ''}">
          <div class="src-qui">${l.fiche ? `<button type="button" class="lien" data-fiche="${liste}:${i}" title="Ouvrir la fiche"><b>${esc(l.client)}</b></button>` : `<b>${esc(l.client)}</b>`}
            <span>${esc([l.chantier, fmtDate(l.signeLe)].filter(Boolean).join(' · '))}${l.enCours ? ' <span class="src-etat">en cours</span>' : ''}${l.nonSigne ? ' <span class="src-etat gris">devis non signé</span>' : ''}${b.o === APPORTEUR && l.apporteurLu ? ' <span class="src-etat gris" title="Apporteur retrouvé dans le tableau des apports de l’écran Apporteurs d’affaires">repris des apports</span>' : ''}</span></div>
          ${b.o === APPORTEUR ? choixApporteur(l, liste + ':' + i) : ''}
          <span class="src-montant">${esc(eur(l.montant))}</span>
          ${l.horsBilan ? `<button type="button" class="src-changer" data-hb="${esc(l.horsBilan)}" data-choix="" title="Retirer ce chantier des chiffres : il repart dans « Devis signés absents du bilan »">Ne plus compter</button>` : ''}
          ${b.o ? `<button type="button" class="src-changer" data-changer="${esc(l.cle)}">${state.edite === l.cle ? 'Fermer' : 'Changer'}</button>` : ''}
        </div>${edit ? `<div class="src-ligne-choix">${pastilles(l, liste + ':' + i)}</div>` : ''}`;
      };
      const apporteurs = apporteursRgd();
      const nomApporteur = (id) => apporteurs.find(a => a.id === id)?.nom || '';
      const choixApporteur = (l, ref) => `<select class="src-app-select" data-app="${ref}" aria-label="Apporteur de ${esc(l.client)}">
          <option value="">— Quel apporteur ? —</option>
          ${apporteurs.map(a => `<option value="${esc(a.id)}"${a.id === l.apporteurId ? ' selected' : ''}>${esc(a.nom)}${a.actif ? '' : ' (inactif)'}</option>`).join('')}
          ${l.apporteurId && !nomApporteur(l.apporteurId) ? `<option value="${esc(l.apporteurId)}" selected>(apporteur retiré)</option>` : ''}
        </select>`;
      // Les chantiers de « Partenaire / apporteur », rangés par apporteur :
      // le plus gros chiffre en haut, « non précisé » toujours en dernier.
      const detailApporteurs = (lignesB) => {
        const g = new Map();
        for (const l of lignesB) {
          const k = l.apporteurId && nomApporteur(l.apporteurId) ? l.apporteurId : '';
          if (!g.has(k)) g.set(k, []);
          g.get(k).push(l);
        }
        const somme = (ls) => ls.reduce((t, l) => t + (l.montant || 0), 0);
        return [...g.entries()]
          .sort(([ka, a], [kb, b]) => (!ka - !kb) || (somme(b) - somme(a)) || (b.length - a.length))
          .map(([k, ls]) => `<div class="src-app-tete"><b${k ? '' : ' class="gris"'}>${esc(k ? nomApporteur(k) : 'Apporteur non précisé')}</b>
              <span>${pluriel(ls.length, 'chantier')}</span><em>${esc(eur(somme(ls)))}</em></div>
            ${[...ls].sort((p, q) => q.montant - p.montant).map(l => ligneDetail(l, { o: APPORTEUR })).join('')}`).join('');
      };
      const CIRC = 326.7;
      const arc = (CIRC * (1 - pctFait / 100)).toFixed(1);

      const corps = `
        <div class="tb-fond" aria-hidden="true"><span class="tb-tache t1"></span><span class="tb-tache t2"></span><span class="tb-tache t3"></span></div>
        <div class="tb-hero src-hero">
          <div>
            ${/* Le chemin du retour (03/12/2026) : l'écran n'est pas dans le
                  menu, on y arrive depuis Clients & prospects. */ ''}
            <a href="#/rgd/clients" class="src-retour">‹ Clients &amp; prospects</a>
            <h1>D’où viennent vos <span>chantiers</span></h1>
            <p><span class="tb-vivant"></span>${pluriel(tous.length, 'chantier')} du bilan commercial depuis la création
              · ${esc(eur(total))} HT signés</p>
          </div>
        </div>
        <div class="tb-bento src-bento">
          <section class="card tb-x5 tb-argent">
            <h2>Chiffre signé dont on connaît la source</h2>
            <div class="tb-gros"><span class="tb-nb" data-n="${caConnu}" data-eur="1">${esc(eur(caConnu))}</span></div>
            <span class="tb-sous">sur ${esc(eur(total))} HT · ${recap.length} chantier${recap.length > 1 ? 's' : ''} sur ${tous.length}</span>
            ${top.length ? `<div class="tb-flux">${top.map(g => `<div class="tb-fx">
              <span class="lb">${esc(g.court)}</span><b>${esc(eur(g.montant))}</b>
              <span class="ss">${pluriel(g.lignes.length, 'chantier')} · ${caConnu ? Math.round(g.montant / caConnu * 100) : 0} %</span>
              <div class="tb-piste"><i ${larg(caConnu ? g.montant / caConnu * 100 : 0)}"></i></div></div>`).join('')}</div>`
              : '<p class="tb-sous" style="margin-top:16px">Aucune source renseignée pour l’instant.</p>'}
          </section>
          <section class="card tb-x3 ${restants.length ? 'tb-chaud' : 'src-fini'}">
            <h2>${restants.length ? 'Reste à compléter' : 'Tout est complété'}</h2>
            <div class="tb-gros"><span class="tb-nb" data-n="${restants.length}">${restants.length}</span></div>
            <span class="tb-sous">${restants.length ? `chantier${restants.length > 1 ? 's' : ''} sans source · ${esc(eur(caRestant))}` : 'chaque chantier a sa source'}</span>
            <p>${restants.length ? 'Choisissez la source sur chaque ligne, plus bas : la toile et les barres se redessinent aussitôt.'
              : 'Les chiffres ci-contre sont définitifs. Une erreur se corrige dans le récapitulatif.'}</p>
          </section>
          <section class="card tb-x4 src-jauge">
            <h2>Avancement</h2>
            <div class="src-anneau">
              <svg viewBox="0 0 128 128" aria-hidden="true">
                <defs><linearGradient id="srcDeg" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stop-color="#5B52F0"/><stop offset=".6" stop-color="#FF4D8D"/><stop offset="1" stop-color="#FF7A2D"/></linearGradient></defs>
                <circle cx="64" cy="64" r="52" fill="none" stroke="#F0F0F8" stroke-width="12"/>
                <circle cx="64" cy="64" r="52" fill="none" stroke="url(#srcDeg)" stroke-width="12" stroke-linecap="round"
                  stroke-dasharray="${CIRC}" data-circ="${CIRC}" data-arc="${arc}" style="stroke-dashoffset:${arc}"
                  transform="rotate(-90 64 64)" class="src-arc"/>
              </svg>
              <div><b><span class="tb-nb" data-n="${pctFait}" data-suffixe=" %">${pctFait} %</span></b><span>sourcés</span></div>
            </div>
            <span class="tb-sous" style="text-align:center">${recap.length} sur ${pluriel(tous.length, 'chantier')}</span>
          </section>

          ${/* ⚠ CHAQUE BARRE SE DÉPLIE SUR SES CHANTIERS (03/12/2026, Élodie : « je
                voudrais pouvoir cliquer sur chaque source pour avoir le détail de
                chaque chantier et donc supprimer le récapitulatif par source »).
                Le récapitulatif est parti ; son « Changer » vit ici, sous la barre.
                Une seule barre ouverte à la fois. */ ''}
          ${/* ⚠ « PARTENAIRE / APPORTEUR » SE DÉPLIE PAR APPORTEUR (03/12/2026,
                option 2 choisie par Élodie) : qui apporte combien de chantiers et
                de chiffre. Chaque ligne porte une liste pour nommer son apporteur ;
                le choix écrit `apporteur_id` sur la fiche (le même que la fiche
                projet), sinon la demande, sinon le réglage `apporteurs_chantiers`. */ ''}
          <section class="card tb-x7 src-calme">
            <div class="card-head"><h2>Chiffre signé par source</h2>
              <span class="grow"></span><span class="muted small">Cliquer une source pour voir ses chantiers</span></div>
            <div class="tb-etapes">${barres.map(b => {
              const cle = b.o || INCONNUE;
              const ouvert = state.ouverte === cle;
              return `<div class="tb-et src-barre${ouvert ? ' ouvert' : ''}" style="--c:${couleurSource(b.o)}">
              <button type="button" class="src-barre-bouton" data-barre="${esc(cle)}" aria-expanded="${ouvert}">
              <div class="h"><b><i class="src-point" style="--c:${couleurSource(b.o)}"></i>${esc(b.o ? b.o : b.court)}</b>
                <span>${pluriel(b.lignes.length, 'chantier')}</span><em>${esc(eur(b.montant))}</em><i class="src-chevron"></i></div>
              <div class="tb-piste"><i ${larg(b.montant / maxBarre * 100)};background:${b.o ? `linear-gradient(90deg, ${couleurSource(b.o)}, color-mix(in srgb, ${couleurSource(b.o)} 55%, #fff))` : 'repeating-linear-gradient(135deg,#CBD5E1 0 6px,#E2E8F0 6px 12px)'}"></i></div>
              </button>
              ${ouvert ? `<div class="src-detail">${b.o === APPORTEUR ? detailApporteurs(b.lignes) : [...b.lignes].sort((p, q) => q.montant - p.montant).map(l => ligneDetail(l, b)).join('')}</div>` : ''}
            </div>`;
            }).join('')}</div>
          </section>
          ${carteToileSources({ lien: false, classe: 'tb-x5' })}

          ${/* ⚠ UNE LIGNE PAR CHANTIER, PAS UNE CARTE (03/12/2026, Élodie : « la liste
                à compléter prend beaucoup de place pour rien »). Nom, chantier et
                date sur une seule ligne ; et la carte disparaît quand il n'y a
                rien à compléter.
                ⚠ EN TABLEAU À COLONNES ALIGNÉES (même jour, choix d'Élodie après
                trois essais refusés : pleine largeur = « un grand vide », deux
                colonnes = « trop chargé », colonne centrée = « je n'aime pas du
                tout »). Client | Chantier | Signé le | Montant | Connu via : la
                largeur est occupée par de l'information, pas par du blanc. */ ''}
          ${/* ⚠ LES DEVIS SIGNÉS QUE RIEN NE COMPTE (03/12/2026, Élodie : « pourquoi
                je ne retrouve pas le chantier Dejean de la Bâtie ? » — 229 470 €
                signés, absents de ses listes, et rien dans le CRM ne dit que le
                chantier a eu lieu : ni facture, ni dates). C'est elle qui sait :
                « Compter ce chantier » le fait entrer dans les chiffres ci-dessus,
                « Ne pas compter » le retire de cette liste. Un chantier compté se
                retire par « Ne plus compter », sous sa barre ; un devis écarté se
                rétablit en effaçant sa clé du réglage `chantiers_hors_bilan`. */ ''}
          ${horsBilan.length ? `<section class="card tb-x12 src-calme src-hb">
            <div class="card-head"><h2>Devis signés absents du bilan</h2>
              <span class="muted small" style="margin-left:10px">ni dans vos listes, ni au planning chantier</span>
              <span class="grow"></span><span class="muted small">${pluriel(horsBilan.length, 'devis')}</span></div>
            <div class="src-hb-lignes">${horsBilan.map(d => `<div class="src-hb-ligne">
              <div class="src-qui"><b>${esc(d.client)}</b>
                <span>${esc([d.numero, d.signeLe ? 'signé le ' + fmtDate(d.signeLe) : '', d.debut ? 'travaux le ' + fmtDate(d.debut) : 'sans date de travaux'].filter(Boolean).join(' · '))}</span></div>
              <span class="src-montant">${esc(eur(d.montant))}</span>
              <button type="button" class="src-hb-oui" data-hb="${esc(d.id)}" data-choix="oui">Compter ce chantier</button>
              <button type="button" class="src-hb-non" data-hb="${esc(d.id)}" data-choix="non">Ne pas compter</button>
            </div>`).join('')}</div>
          </section>` : ''}
          ${lignes.length ? `<section class="card tb-x12 src-calme">
            <div class="card-head"><h2>À compléter</h2>
              <span class="muted small" style="margin-left:10px">même champ « Connu via » que la fiche projet</span>
              <span class="grow"></span>
              <span class="muted small">${lignes.length - lignes.filter(l => !l.source).length} sur ${lignes.length} faits</span></div>
            <div class="src-lignes">
              <div class="src-tete"><span></span><span>Client</span><span>Chantier</span><span>Date</span>
                <span style="text-align:right">Montant HT</span><span>Connu via</span></div>
              ${lignes.map((l, i) => `
              <div class="src-carte${l.source ? ' fait' : ''}" style="--c:${couleurSource(l.source)}">
                <span class="src-avatar">${l.source ? '✓' : esc(initiales(l.client))}</span>
                <div class="src-qui">
                  ${l.fiche ? `<button type="button" class="lien" data-ouvrir="${i}" title="Ouvrir la fiche"><b>${esc(l.client)}</b></button>`
                    : `<b>${esc(l.client)}</b><span class="src-badge">sans fiche</span>`}
                </div>
                <span class="src-ch" title="${esc(l.chantier || '')}">${l.chantier ? esc(l.chantier) : '<span class="muted">—</span>'}${l.nbDevis > 1 ? `<span class="muted"> · ${l.nbDevis} devis</span>` : ''}${l.enCours ? '<span class="src-etat">en cours</span>' : ''}${l.nonSigne ? '<span class="src-etat gris">devis non signé</span>' : ''}</span>
                <span class="src-date">${esc(fmtDate(l.signeLe))}</span>
                <b class="src-montant">${esc(eur(l.montant))}</b>
                ${pastilles(l, 'a:' + i)}
              </div>`).join('')}</div>
          </section>` : ''}

        </div>
        <style>
          .src-hero { margin-bottom: 18px; }
          .src-retour { display: inline-block; font-size: 12.5px; font-weight: 650; color: var(--muted); text-decoration: none;
            padding: 4px 11px; border-radius: 999px; background: rgba(255,255,255,.7); border: 1px solid var(--line); margin-bottom: 12px; }
          .src-retour:hover { color: var(--text); background: #fff; }
          .tb-bento > .src-calme:hover { transform: none; }
          /* Les cartes d'une même rangée ont la même hauteur : la toile, plus haute,
             laissait un vide sous les barres. */
          .src-bento { align-items: stretch; }
          .src-fini { color: #fff; border: 0 !important; background: linear-gradient(130deg, #12805C, #3CC48F) !important; }
          .src-fini h2 { color: rgba(255,255,255,.76) !important; } .src-fini .tb-sous { color: rgba(255,255,255,.86); }
          .src-fini p { font-size: 12.5px; line-height: 1.55; margin-top: 11px; }
          .src-jauge { display: flex; flex-direction: column; }
          .src-anneau { position: relative; width: 150px; height: 150px; margin: 6px auto 8px; }
          .src-anneau svg { width: 100%; height: 100%; display: block; }
          .src-arc { transition: stroke-dashoffset 1.5s cubic-bezier(.2,.8,.2,1); }
          .src-anneau > div { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
          .src-anneau b { font-family: var(--font-display); font-size: 32px; font-weight: 800; letter-spacing: -.05em; line-height: 1; }
          .src-anneau span:last-child { font-size: 11.5px; color: var(--muted); margin-top: 3px; }
          .src-point { display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: var(--c); margin-right: 8px; vertical-align: 1px; }
          .ecran-tb .rgd-toile .toile-forme { transform-box: view-box; transform-origin: 210px 157px;
            transition: transform 1.2s cubic-bezier(.2,.8,.2,1) .25s, opacity .6s ease .25s; }
          .tb-bento.anime > .rgd-toile:not(.tb-vu) .toile-forme { transform: scale(.05); opacity: 0; }

          /* Le tableau : mêmes colonnes pour l'en-tête et chaque ligne. */
          .src-lignes { display: grid; }
          .src-tete, .src-carte { display: grid; align-items: center; gap: 14px;
            grid-template-columns: 26px minmax(150px, 1.1fr) minmax(0, 1.6fr) 110px 100px 200px; }
          .src-tete { padding: 0 10px 8px; border-bottom: 1px solid var(--line); font-size: 10.5px; font-weight: 800;
            letter-spacing: .09em; text-transform: uppercase; color: var(--muted-2); }
          .src-ch { min-width: 0; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
          .src-date { font-size: 12.5px; color: var(--muted); white-space: nowrap; }
          .src-carte .src-montant { text-align: right; }
          .src-carte {
            padding: 6px 10px; border-radius: 12px; border-bottom: 1px solid var(--line);
            transition: background .35s; }
          .src-carte:hover { background: #F7F7FC; }
          .src-carte.fait { background: color-mix(in srgb, var(--c) 7%, #fff); }
          .src-avatar { width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; font-weight: 800; font-size: 10px;
            color: #fff; background: linear-gradient(135deg, #8B7BFF, #5B52F0); letter-spacing: .02em; }
          .src-carte.fait .src-avatar { background: var(--c); font-size: 13px; animation: srcPop .45s cubic-bezier(.2,.8,.2,1); }
          @keyframes srcPop { 0% { transform: scale(.6) } 60% { transform: scale(1.15) } 100% { transform: scale(1) } }
          .src-qui { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
          .src-qui b { font-size: 13.5px; } .src-qui .lien { text-align: left; padding: 0; }
          .src-qui > span { font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
          /* Dans le tableau : le nom et « sans fiche » sur une ligne. */
          .src-carte .src-qui { flex-direction: row; align-items: baseline; gap: 8px; white-space: nowrap; overflow: hidden; }
          .src-badge { display: inline-block; flex: none; font-size: 10.5px; font-weight: 700; color: var(--muted); background: #EBEBF5;
            border-radius: 999px; padding: 1px 7px; }
          /* Un chantier entré par le planning (03/12/2026) le dit. */
          .src-etat { display: inline-block; margin-left: 6px; font-size: 10.5px; font-weight: 700; color: #C2410C;
            background: #FFEDD5; border-radius: 999px; padding: 1px 7px; }
          .src-etat.gris { color: var(--muted); background: #EBEBF5; }
          .src-montant { font-family: var(--font-display); font-weight: 800; font-size: 15px; letter-spacing: -.03em; white-space: nowrap;
            font-variant-numeric: tabular-nums; }

          /* La liste : une pilule, point de couleur à gauche, chevron à droite.
             Vide, elle reste discrète ; choisie, elle prend la couleur de la source. */
          .src-select { -webkit-appearance: none; appearance: none; justify-self: end; width: 240px; max-width: 100%;
            font: inherit; font-size: 12.5px; font-weight: 650; color: var(--muted); cursor: pointer;
            border-radius: 999px; padding: 8px 32px 8px 30px;
            border: 1px dashed color-mix(in srgb, var(--c) 80%, #94A3B8);
            background:
              radial-gradient(circle, var(--c) 0 4px, transparent 4.5px) 12px 50% / 10px 10px no-repeat,
              url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%2364748B' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E") right 13px center / 10px 6px no-repeat,
              #fff;
            transition: border-color .2s, box-shadow .2s, transform .2s cubic-bezier(.2,.8,.2,1); }
          .src-select:hover { transform: translateY(-1px); box-shadow: 0 8px 18px -12px rgba(21,22,42,.5); }
          .src-select:focus-visible { outline: 2px solid var(--c); outline-offset: 2px; }
          .src-select.on { color: var(--text); border-style: solid; border-color: color-mix(in srgb, var(--c) 45%, transparent);
            background-color: color-mix(in srgb, var(--c) 10%, #fff); box-shadow: 0 8px 18px -14px var(--c); }
          .src-select:disabled { opacity: .5; cursor: wait; }
          .src-carte .src-select { width: 200px; padding: 6px 30px 6px 28px; }
          /* « Autre » : la liste laisse place à un champ et à « Ajouter ». */
          .src-autre { justify-self: end; display: flex; align-items: center; gap: 4px; width: 240px; max-width: 100%;
            border: 1px solid color-mix(in srgb, var(--c) 55%, #94A3B8); border-radius: 999px; background: #fff;
            padding: 2px 3px 2px 12px; box-shadow: 0 8px 18px -14px var(--c); animation: srcDeplie .25s ease; }
          .src-carte .src-autre { width: 200px; }
          .src-autre input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; font: inherit; font-size: 12.5px; padding: 4px 0; }
          .src-ok { border: 0; border-radius: 999px; background: var(--c); color: #fff; font-size: 11.5px; font-weight: 700;
            padding: 4px 10px; cursor: pointer; }
          .src-ok:disabled { opacity: .5; cursor: wait; }
          .src-annule { border: 0; background: none; color: var(--muted); font-size: 16px; line-height: 1; padding: 2px 6px; cursor: pointer; }

          /* Une barre cliquable, qui se déplie sur ses chantiers. */
          .src-barre-bouton { all: unset; display: block; width: 100%; box-sizing: border-box; cursor: pointer; border-radius: 12px;
            padding: 6px 8px; margin: -6px -8px; width: calc(100% + 16px); transition: background .2s; }
          .src-barre-bouton:hover { background: color-mix(in srgb, var(--c) 7%, transparent); }
          .src-barre-bouton:focus-visible { outline: 2px solid var(--c); outline-offset: 2px; }
          .src-chevron { flex: none; width: 8px; height: 8px; margin-left: 10px; border-right: 2px solid var(--muted-2);
            border-bottom: 2px solid var(--muted-2); transform: rotate(45deg) translateY(-3px); transition: transform .25s; }
          .src-barre.ouvert .src-chevron { transform: rotate(225deg) translate(-2px, -1px); }
          .src-detail { margin: 10px 0 6px; border: 1px solid var(--line); border-radius: 16px; background: #fff; overflow: hidden;
            animation: srcDeplie .3s ease; border-left: 3px solid var(--c); }
          .src-ligne .src-qui > span { display: block; font-size: 11.5px; color: var(--muted); }
          .src-recap { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr)); gap: 14px; align-items: start; }
          .src-groupe { border-radius: 20px; overflow: hidden; background: #fff; border: 1px solid var(--line);
            box-shadow: 0 16px 34px -30px rgba(21,22,42,.6); }
          .src-groupe-tete { position: relative; overflow: hidden; color: #fff; padding: 14px 16px 13px;
            background: linear-gradient(130deg, var(--c), color-mix(in srgb, var(--c) 60%, #FF7A2D)); }
          .src-groupe-tete::after { content: ''; position: absolute; width: 180px; height: 180px; border-radius: 50%; right: -60px; top: -90px;
            background: radial-gradient(circle, rgba(255,255,255,.32), transparent 66%); }
          .src-groupe-tete .lb { display: block; font-size: 10.5px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; opacity: .85; }
          .src-groupe-tete b { display: block; font-family: var(--font-display); font-size: 24px; font-weight: 800; letter-spacing: -.045em; margin: 3px 0 1px; }
          .src-groupe-tete span:last-child { font-size: 11.5px; opacity: .88; }
          .src-ligne { display: flex; align-items: center; gap: 10px; padding: 9px 16px; border-top: 1px solid var(--line); font-size: 13px; }
          .src-ligne:first-of-type { border-top: 0; }
          .src-ligne .src-qui { flex: 1; } .src-ligne .src-qui b { font-size: 13px; font-weight: 650; }
          .src-ligne .src-montant { font-size: 13.5px; }
          .src-changer { border: 1px solid var(--line); background: #fff; border-radius: 999px; padding: 4px 11px; font-size: 11.5px;
            font-weight: 650; color: var(--muted); cursor: pointer; transition: .2s; }
          .src-changer:hover, .src-ligne.ouvert .src-changer { color: #fff; background: var(--c); border-color: var(--c); }
          .src-ligne-choix { padding: 2px 16px 12px; animation: srcDeplie .3s ease; }
          .src-hb-ligne { display: flex; align-items: center; gap: 10px; padding: 10px 4px; border-top: 1px solid var(--line); font-size: 13px; }
          .src-hb-ligne:first-child { border-top: 0; }
          .src-hb-ligne .src-qui { flex: 1; min-width: 0; } .src-hb-ligne .src-qui b { font-weight: 650; }
          .src-hb-ligne .src-qui span { display: block; font-size: 11.5px; color: var(--muted); }
          .src-hb-ligne .src-montant { font-weight: 700; margin-right: 6px; }
          .src-hb-oui, .src-hb-non { border-radius: 999px; padding: 5px 12px; font-size: 12px; font-weight: 650; cursor: pointer; transition: .2s; }
          .src-hb-oui { border: 1px solid #12805C; background: #12805C; color: #fff; }
          .src-hb-oui:hover { background: #0E6B4C; }
          .src-hb-non { border: 1px solid var(--line); background: #fff; color: var(--muted); }
          .src-hb-non:hover { color: var(--ink, #15162A); border-color: var(--muted-2); }
          @media (max-width: 720px) { .src-hb-ligne { flex-wrap: wrap; } .src-hb-ligne .src-qui { flex-basis: 100%; } }
          .src-app-tete { display: flex; align-items: baseline; gap: 10px; padding: 10px 16px 8px; border-top: 1px solid var(--line);
            background: color-mix(in srgb, var(--c) 6%, #fff); font-size: 12.5px; }
          .src-app-tete:first-child { border-top: 0; }
          .src-app-tete b { flex: 1; font-weight: 750; color: var(--c); }
          .src-app-tete b.gris { color: var(--muted); font-weight: 650; }
          .src-app-tete span { color: var(--muted); font-size: 11.5px; } .src-app-tete em { font-style: normal; font-weight: 750; }
          .src-app-select { border: 1px solid var(--line); border-radius: 999px; padding: 4px 10px; font-size: 11.5px; background: #fff;
            color: var(--ink, #15162A); max-width: 190px; cursor: pointer; }
          .src-app-select:focus-visible { outline: 2px solid var(--c); outline-offset: 1px; }
          @keyframes srcDeplie { from { opacity: 0; transform: translateY(-4px) } }

          @media (max-width: 1100px) {
            /* Trop étroit pour cinq colonnes : la ligne se replie, sans en-tête. */
            .src-tete { display: none; }
            .src-carte { grid-template-columns: 26px minmax(0, 1fr) auto; row-gap: 4px; }
            .src-carte .src-ch { grid-column: 2 / 3; grid-row: 2; color: var(--muted); font-size: 12px; }
            .src-carte .src-date { grid-column: 3; grid-row: 2; font-size: 12px; text-align: right; }
            .src-carte .src-select, .src-carte .src-autre { grid-column: 2 / -1; justify-self: start; }
          }
          @media (prefers-reduced-motion: reduce) {
            .src-arc, .ecran-tb .rgd-toile .toile-forme { transition: none !important; }
            .src-carte.fait .src-avatar, .src-ligne-choix { animation: none !important; }
          }
        </style>`;
      root.innerHTML = cadre('#/rgd/clients', 'Sources', corps);
      if (p) animerEntree(root);
      state.premier = false;
      root.querySelectorAll('[data-ouvrir]').forEach(b => b.onclick = () => {
        const l = lignes[Number(b.dataset.ouvrir)];
        if (l?.fiche) ouvrirFicheDuClient(l.fiche, draw);
      });
      root.querySelectorAll('[data-barre]').forEach(b => b.onclick = () => {
        state.ouverte = state.ouverte === b.dataset.barre ? null : b.dataset.barre;
        state.edite = null; state.saisie = null;
        draw();
      });
      root.querySelectorAll('[data-fiche]').forEach(b => b.onclick = () => {
        const [liste, i] = b.dataset.fiche.split(':');
        const l = ({ r: recap, u: restants })[liste]?.[Number(i)];
        if (l?.fiche) ouvrirFicheDuClient(l.fiche, draw);
      });
      root.querySelectorAll('[data-hb]').forEach(b => b.onclick = async () => {
        const choix = b.dataset.choix;
        root.querySelectorAll('[data-hb]').forEach(x => { x.disabled = true; });
        const r = await trancherHorsBilan(b.dataset.hb, choix);
        if (!r.ok) { toast(`Non enregistré — ${r.motif}`, 'err'); draw(); return; }
        // Un chantier compté sans source rejoint « À compléter ».
        if (choix === 'oui') state.aFaire.add('devis:' + b.dataset.hb);
        toast(choix === 'oui' ? 'Chantier compté dans les sources'
          : choix === 'non' ? 'Devis retiré de la liste' : 'Chantier retiré des chiffres');
        draw();
      });
      root.querySelectorAll('select[data-app]').forEach(b => b.onchange = async () => {
        const [liste, i] = b.dataset.app.split(':');
        const l = ({ r: recap, u: restants })[liste]?.[Number(i)];
        if (!l) return;
        const id = b.value;
        b.disabled = true;
        const r = await enregistrerApporteur(l, id);
        if (!r.ok) { toast(`Apporteur non enregistré — ${r.motif}`, 'err'); draw(); return; }
        const nom = apporteursRgd().find(a => a.id === id)?.nom;
        const suite = { cree: ' — ligne ajoutée aux apports', deplace: ' — ligne des apports déplacée' }[r.apport] || '';
        toast(nom ? `${l.client} : apporté par ${nom}${suite}` : `${l.client} : apporteur effacé (la ligne des apports reste, à retirer sur l’écran Apporteurs si besoin)`);
        draw();
      });
      root.querySelectorAll('[data-changer]').forEach(b => b.onclick = () => {
        state.edite = state.edite === b.dataset.changer ? null : b.dataset.changer;
        draw();
      });
      root.querySelectorAll('select[data-src]').forEach(b => b.onchange = async () => {
        const [liste, i] = b.dataset.src.split(':');
        const l = ({ a: lignes, r: recap, u: restants })[liste]?.[Number(i)];
        if (!l) return;
        if (b.value === AUTRE) { state.saisie = liste + ':' + l.cle; draw(); return; }
        // « — Choisir — » efface la source.
        const valeur = b.value;
        b.disabled = true;
        const r = await enregistrerSource(l, valeur);
        if (!r.ok) { toast(`Source non enregistrée — ${r.motif}`, 'err'); draw(); return; }
        toast(valeur ? `${l.client} : « ${valeur} »` : `${l.client} : source effacée`);
        if (liste === 'r' && valeur) state.edite = null;
        draw();
      });
      root.querySelectorAll('form[data-autre]').forEach(fm => {
        const champ = fm.querySelector('input');
        champ.focus();
        const fermer = () => { state.saisie = null; draw(); };
        fm.querySelector('[data-annule]').onclick = fermer;
        champ.onkeydown = (e) => { if (e.key === 'Escape') fermer(); };
        fm.onsubmit = async (e) => {
          e.preventDefault();
          const [liste, i] = fm.dataset.autre.split(':');
          const l = ({ a: lignes, r: recap, u: restants })[liste]?.[Number(i)];
          if (!l || !champ.value.trim()) return;
          fm.querySelectorAll('input, button').forEach(x => { x.disabled = true; });
          const a = await ajouterSource(champ.value, BRANCHES.map(([k]) => k));
          if (!a.ok) { toast(`Source non ajoutée — ${a.motif}`, 'err'); draw(); return; }
          const r = await enregistrerSource(l, a.nom);
          state.saisie = null;
          if (!r.ok) { toast(`Source non enregistrée — ${r.motif}`, 'err'); draw(); return; }
          toast(`${l.client} : « ${a.nom} » — ajouté à la liste`);
          if (liste === 'r') state.edite = null;
          draw();
        };
      });
    };

    draw();
    return { refresh: draw, destroy() { root.classList.remove('ecran-tb'); coquille.retirer(); } };
  },
};
