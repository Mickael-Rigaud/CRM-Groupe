// La toile d'araignée des sources, commune à RGD Renova (« D'où viennent les
// chantiers », depuis le 03/12/2026) et à BTP Expertise (« D'où viennent les
// missions », 22/12/2026). Sortie de js/pages/rgd-sources.js le 22/12/2026
// pour que les deux écrans ne divergent pas : RGD l'appelle par
// `carteToileSources`, BTP par `carteSourcesBtp` (btp.js). Les mots qui
// changent (titre, unité, onglet, période) sont des paramètres ; tout le
// reste, et l'historique des demandes d'Élodie, est ici.
//
// `lignes` : [{ source, montant }] — une ligne par chantier ou mission signé,
// `source` vide si on ne la connaît pas. `branchesFixes` : [[clé, nom court]],
// toujours les mêmes et dans le même ordre.
import { esc, eur } from '../ui.js';

const C_CA = '#EA580C';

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
export function toileSources({ lignes, branchesFixes, titre = 'D’où viennent les chantiers', depuis = '',
  unite = 'chantier', onglet = 'Chantiers', lienHref = '', anime = true, classe = '', vide = '' }) {
  const tous = lignes;
  // Sans ligne, RGD ne montre rien (`vide` absent) ; BTP montre la toile et
  // dit pourquoi elle est vide (22/12/2026, Élodie : « fais-le maintenant »).
  if (!tous.length && !vide) return '';
  const pl = (n) => `${n} ${unite}${n > 1 ? 's' : ''}`;
  const connus = tous.filter(l => l.source);
  const inconnus = tous.filter(l => !l.source);
  const branches = [...branchesFixes];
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
      <title>${esc(b.court)} · ${nom} : ${Math.round(b[cle])} %${cle === 'pCa' ? ` (${esc(eur(b.ca))})` : ` (${pl(b.n)})`}</title></circle>` : '').join('')}</g>` : '';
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
    <section class="card rgd-toile toile-vive${anime ? ' toile-anime' : ''}${classe ? ' ' + classe : ''}">
      <div class="card-head"><h2>${esc(titre)}</h2>
        <span class="grow"></span>
        ${lienHref ? `<a class="btn ghost sm" href="${esc(lienHref)}">${inconnus.length ? 'Compléter' : 'Détail'} →</a>` : ''}</div>
      ${/* ⚠ LA PÉRIODE EST DITE (07/12/2026, Élodie : « rajoute une mention
            depuis 2023 ou depuis sa création ») : la toile compte TOUS les
            chantiers signés, du premier devis (novembre 2023) à aujourd'hui,
            alors qu'elle voisine avec des objectifs du mois. */ ''}
      ${depuis ? `<p class="toile-depuis">${esc(depuis)}</p>` : ''}
      <div class="toile-onglets" role="radiogroup" aria-label="Mesure affichée">
        <label><input type="radio" name="${nomOnglet}" value="ca"${vue === 'ca' ? ' checked' : ''}
          onchange="globalThis.__toileVue=this.value"><span>Chiffre signé</span></label>
        <label><input type="radio" name="${nomOnglet}" value="cli"${vue === 'cli' ? ' checked' : ''}
          onchange="globalThis.__toileVue=this.value"><span>${esc(onglet)}</span></label>
      </div>
      ${premier?.ca ? `<div class="toile-un v-ca"><span class="toile-un-lb">N°1</span><b>${esc(premier.court)}</b>
        <span>${Math.round(premier.pCa)} % du chiffre signé · ${esc(eur(premier.ca))}</span></div>` : ''}
      ${premierCli?.n ? `<div class="toile-un v-cli"><span class="toile-un-lb t-lb-cli">N°1</span><b>${esc(premierCli.court)}</b>
        <span>${Math.round(premierCli.pCli)} % des ${unite}s · ${pl(premierCli.n)}</span></div>` : ''}
      <svg viewBox="0 0 ${W} ${H}" role="img" style="width:100%;max-width:440px;height:auto;display:block;margin:0 auto;overflow:visible"
        aria-label="Part du chiffre signé et des ${unite}s par source">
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
        ${forme('pCli', 'tlCli', '#5B52F0', unite + 's')}
        ${forme('pCa', 'tlCa', C_CA, 'chiffre signé')}
        ${pouls}${poulsCli}
        ${parB.map(etiquette).join('')}
        ${connus.length ? '' : `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="middle"
          style="font-size:12px;fill:var(--muted)">${esc(tous.length ? 'Aucune source renseignée' : vide)}</text>`}
      </svg>
      <div class="toile-legende">
        <span class="v-ca"><i style="background:linear-gradient(90deg,#FF7A2D,#FF4D8D)"></i>Chiffre signé <b>${esc(eur(caTot))}</b></span>
        <span class="v-cli"><i style="background:linear-gradient(90deg,#5B52F0,#22B8E0)"></i>${esc(onglet)} <b>${connus.length}</b></span>
      </div>
      ${inconnus.length ? `<p class="small muted" style="margin:10px 0 0;text-align:center">
        ${pl(inconnus.length)} sur ${tous.length}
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
