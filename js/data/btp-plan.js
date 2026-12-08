// Le schema dessine du bien, pour l'etape « Le desordre » de la fiche projet.
//
// ⚠ C'EST UNE COUPE SCHEMATIQUE, PAS UN PLAN. Le CRM connait le type de bien,
// la surface et le nombre de pieces ; il ne connait NI la forme des murs, NI
// leur disposition. Le dessin respecte les trois groupes du modele
// (principales / service / annexes) et ne pretend a aucune disposition reelle
// — c'est ce qui le rend juste quel que soit le logement.
//
// ⚠ CE MODULE NE PORTE AUCUN ETAT : il recoit la liste des espaces et rend du
// SVG. Les clics sont branches par `btp-projet.js` sur `[data-espace]`, le meme
// attribut que les cartes, pour qu'il n'y ait qu'un seul gestionnaire.
//
// ⚠ UNE COUPE QUI CONTREDIT LA REALITE PHYSIQUE SE LIT PLUS MAL QU'UNE LISTE :
// premiere version, la cave flottait AU-DESSUS du trait de terre et
// l'exterieur etait un rectangle pose a cote, qui se lisait comme une piece de
// plus. Constate en fabriquant une planche des quatre types et en la regardant,
// pas en relisant le code.

const W = 900, H = 520;

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const pastille = (n, cx, cy) => (n
  ? `<circle class="pl-pt" cx="${cx}" cy="${cy}" r="9"/><text class="pl-ptn" x="${cx}" y="${cy + 3.5}">${n}</text>`
  : '');

// Une zone cliquable rectangulaire : le cas courant.
// ⚠ `opt.attr` REMPLACE `data-espace` QUAND LA CASE DESIGNE AUTRE CHOSE : sur
// le plan d'un immeuble, une case est un APPARTEMENT (`data-lot`), pas un
// espace. Dupliquer la fonction aurait fait diverger deux dessins de case.
function zone(e, x, y, w, h, opt = {}) {
  // ⚠ `opt.n` EST LE COMPTE D'UNE CASE QUI N'EST PAS UN ESPACE : un
  // appartement d'immeuble totalise les désordres de SES pièces, et il n'a pas
  // de liste `desordres` à lui -- lui en fabriquer une ferait un second
  // décompte à côté de `compteEspaces()`, qui finirait par le contredire.
  const n = opt.n ?? (e.desordres?.length || 0);
  const petit = w < 124 || h < 46;
  const cls = ['pl-z', n ? 'a-desordre' : '', e.ouvert ? 'ouvert' : '', opt.cls || ''].filter(Boolean).join(' ');
  const attr = opt.attr || `data-espace="${e.i}"`;
  const sous = opt.sous || (n ? `${n} désordre${n > 1 ? 's' : ''}` : '');
  return `<g class="${cls}" ${attr} tabindex="0" role="button" aria-label="${esc(e.nom)}">
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${opt.rx ?? 5}"/>
    <text class="pl-nom ${petit ? 'pl-nom-p' : ''}" x="${x + w / 2}" y="${y + (sous && !petit ? h / 2 - 3 : h / 2 + 4)}">${esc(e.nom)}</text>
    ${sous && !petit ? `<text class="pl-sub" x="${x + w / 2}" y="${y + h / 2 + 14}">${esc(sous)}</text>` : ''}
    ${pastille(n, x + w - 12, y + 12)}
  </g>`;
}

// Une zone dessinee (toit, montants de facade, sol) : la forme est fournie.
function forme(e, d, tx, ty, opt = {}) {
  const n = e.desordres?.length || 0;
  const cls = ['pl-z', opt.cls || '', n ? 'a-desordre' : '', e.ouvert ? 'ouvert' : ''].filter(Boolean).join(' ');
  return `<g class="${cls}" data-espace="${e.i}" tabindex="0" role="button" aria-label="${esc(e.nom)}">
    ${d}
    <text class="pl-nom ${opt.petit ? 'pl-nom-p' : ''}" x="${tx}" y="${ty}"
      ${opt.rotation ? `transform="rotate(-90 ${tx} ${ty})"` : ''}>${esc(e.nom)}</text>
    ${pastille(n, opt.px ?? tx, opt.py ?? ty - 20)}
  </g>`;
}

// Repartit n zones sur une largeur, en RANGEES de quatre au plus, et rend la
// hauteur qu'elles occupent -- c'est elle qui fait descendre tout ce qui suit.
// ⚠ AU-DELA DE QUATRE, UNE RANGEE UNIQUE DEVIENT ILLISIBLE : six zones sur
// 460 px font 72 px de large, sous le seuil de 124 px ou `zone()` bascule en
// « petit » et ou un nom comme « Buanderie / cellier » ne tient plus.
// ⚠ LES RANGEES SONT EQUILIBREES, PAS REMPLIES : cinq zones donnent 3 + 2,
// pas 4 + 1, pour que deux rangees cote a cote ne se contredisent pas.
const PAR_RANGEE = 4;
function bandes(liste, x, y, w, h, gap = 6) {
  if (!liste.length) return { svg: '', hauteur: 0 };
  const r = Math.max(1, Math.ceil(liste.length / PAR_RANGEE));
  const parRangee = Math.ceil(liste.length / r);
  // ⚠ LA LARGEUR SE CALCULE SUR LA RANGEE PLEINE, pas sur chaque rangee : sinon
  // une derniere rangee incomplete s'etire et ses cases deviennent plus larges
  // que celles du dessus, ce qui se lit comme des pieces plus importantes.
  const lw = (w - gap * (parRangee - 1)) / parRangee;
  let svg = '', k = 0;
  for (let i = 0; i < r; i += 1) {
    const bout = liste.slice(k, k + parRangee);
    k += parRangee;
    svg += bout.map((e, j) => zone(e, x + j * (lw + gap), y + i * (h + gap), lw, h,
      e.lotId ? { attr: `data-lot="${e.lotId}"`, cls: 'pl-lot', sous: e.sous, n: e.n } : {})).join('');
  }
  return { svg, hauteur: r * h + (r - 1) * gap };
}

// ⚠ CE QUE CHAQUE DESSIN SAIT PORTER, declare ici et nulle part ailleurs.
// `btp-projet.js` s'en sert pour savoir quels espaces tombent en cartes sous le
// schema. Deux listes qui divergeraient donneraient soit un espace affiche deux
// fois, soit un espace qui n'apparait nulle part — et le second est pire : on
// perdrait un desordre de vue sans qu'aucun compteur ne le dise.
// Les pieces principales et de service sont toujours dessinees, quel que soit
// leur nombre ; seules les annexes dependent du type de bien.
const ANNEXES_DESSINEES = {
  Appartement: ['Façade', 'Parties communes', 'Balcon / terrasse', 'Cave'],
  Immeuble: ['Façade', 'Toiture', 'Parties communes', 'Sous-sol / cave', 'Extérieur'],
  'Local pro': ['Façade', 'Toiture', 'Réserve / local technique', 'Extérieur'],
  defaut: ['Façade', 'Toiture', 'Combles', 'Sous-sol / cave', 'Extérieur'],
};
export const DESSINES = (type) => ANNEXES_DESSINEES[type] || ANNEXES_DESSINEES.defaut;

// ⚠ PLUS DE TABLE DE HAUTEURS : chaque dessin rend `{ svg, hauteur }` et la
// calcule en descendant. Une constante ne pouvait pas suivre un bien de douze
// pieces, qui prend trois rangees au lieu d'une.
// Reperes, a quatre principales et quatre services : Maison 496, Appartement
// 400, Immeuble 436, Local pro 496 -- exactement les valeurs d'avant.

// ⚠ `ouvert` EST L'INDEX DE LA ZONE QU'ON REMPLIT, pas une zone qui porte un
// desordre. Les deux marques coexistent : `a-desordre` dit << il y a quelque
// chose ici >>, `ouvert` dit << c'est ici que vous ecrivez >>, et une zone est
// souvent les deux. Demande du 07/12/2026 : le clic ouvrait le panneau sans que
// le dessin dise laquelle des quinze zones etait ouverte.
// ⚠ CE MODULE NE PORTE TOUJOURS AUCUN ETAT : l'index lui est passe par
// `btp-projet.js`, qui le detient deja dans `v.espaceOuvert`.
// ⚠ `ouvert` EST DEVENU UNE LISTE (08/12/2026) : plusieurs espaces se
// remplissent maintenant côte à côte, en liste sous le dessin. Un seul index
// est encore accepté, pour les appels qui n'ont pas bougé.
// ⚠ `opt.lots` SONT LES APPARTEMENTS D'UN IMMEUBLE, et `opt.lotOuvert` dit
// qu'on regarde le plan de l'un d'eux. Le module ne porte toujours aucun etat :
// les deux lui viennent de `btp-projet.js`, qui les detient.
export function planSvg(espaces, type, ouvert = null, opt = {}) {
  // ⚠ Les principales et les services entrent par leur GROUPE, les annexes par
  // leur NOM : c'est pourquoi `DESSINES` ne liste que les secondes.
  const ouverts = Array.isArray(ouvert) ? ouvert : (ouvert == null ? [] : [ouvert]);
  // ⚠ L'INDICE RESTE CELUI DE LA LISTE COMPLETE, et c'est pour ça que le tri
  // se fait ICI et pas chez l'appelant : `data-espace` sert à retrouver
  // `v.espaces[i]` au clic. Filtrer avant l'appel aurait décalé tous les
  // indices dès qu'un appartement est ouvert, et le clic aurait ouvert le
  // panneau d'un autre espace.
  const E = espaces.map((e, i) => ({ ...e, i, ouvert: ouverts.includes(i) }))
    .filter(e => (e.lot || null) === (opt.lotOuvert || null));
  const par = nom => E.find(e => e.nom === nom);
  const principales = E.filter(e => e.groupe === 'principal');
  const service = E.filter(e => e.groupe === 'service');
  // ⚠ UN LOT OUVERT PREND LE PAS SUR LE TYPE DE BIEN : on regarde le plan de
  // l'appartement, pas celui de l'immeuble qui le contient.
  const dessin = opt.lotOuvert ? logement
    : ({ Appartement: appart, Immeuble: immeuble, 'Local pro': local }[type] || maison);
  const { svg, hauteur } = dessin({ par, principales, service, lots: opt.lots || [] });
  return `<svg class="pl-svg" viewBox="0 0 ${W} ${hauteur}" xmlns="http://www.w3.org/2000/svg">
    ${svg}
  </svg>`;
}

// ---------------------------------------------------------------- MAISON
// ⚠ C'EST UNE COUPE, DONC LE SOL EST UNE LIGNE ET LA CAVE EST DESSOUS. Premiere
// version : la cave flottait sous les pieces de service mais AU-DESSUS du trait
// de terre, et l'exterieur etait un grand rectangle pose a cote, qui se lisait
// comme une piece de plus. Une coupe qui contredit la realite physique se lit
// plus mal qu'une liste.
function maison({ par, principales, service }) {
  const toit = par('Toiture'), comb = par('Combles'), fac = par('Façade');
  const sol = par('Extérieur'), cave = par('Sous-sol / cave');
  const X = 180, Wm = 540, mur = 32, D = X + Wm, MI = X + Wm / 2;
  const ix = X + mur + 8, iw = Wm - 2 * mur - 16;
  const bp = bandes(principales, ix, 204, iw, 78);
  const yServ = 204 + bp.hauteur + 8;
  const bs = bandes(service, ix, yServ, iw, 60);
  const TERRE = yServ + bs.hauteur + 22;
  const svg = `
  <!-- le terrain : une bande SOUS le trait de sol, dans laquelle la cave est creusee -->
  ${sol ? forme(sol, `<rect x="36" y="${TERRE}" width="${W - 72}" height="100" rx="8"/>`,
    100, TERRE + 26, { cls: 'pl-sol', px: 166, py: TERRE + 22 }) : ''}
  ${toit ? forme(toit, `<path d="M${X - 46} 146 L${MI} 32 L${D + 46} 146 Z"/>`,
    MI, 112, { px: MI + 68, py: 96 }) : ''}
  ${fac ? forme(fac,
    `<rect x="${X}" y="146" width="${mur}" height="${TERRE - 146}"/><rect x="${D - mur}" y="146" width="${mur}" height="${TERRE - 146}"/>`,
    X + mur / 2, (146 + TERRE) / 2, { rotation: true, px: X + mur / 2, py: 168 }) : ''}
  ${comb ? zone(comb, ix, 152, iw, 44) : ''}
  ${bp.svg}
  ${bs.svg}
  <line class="pl-terre" x1="36" y1="${TERRE}" x2="${W - 36}" y2="${TERRE}"/>
  ${cave ? zone(cave, ix, TERRE + 22, iw, 54, { cls: 'pl-creuse' }) : ''}`;
  return { svg, hauteur: TERRE + 124 };
}

// ------------------------------------------------------------ APPARTEMENT
function appart({ par, principales, service }) {
  const fac = par('Façade'), pc = par('Parties communes');
  const balc = par('Balcon / terrasse'), cave = par('Cave');
  const X = 130, Wm = 540;
  const bp = bandes(principales, X, 132, Wm, 86);
  const yServ = 132 + bp.hauteur + 8;
  const bs = bandes(service, X, yServ, Wm, 68);
  const yBalc = yServ + bs.hauteur + 8;
  const basCadre = yBalc + 46 + 26;
  const svg = `
  <rect class="pl-cadre" x="96" y="44" width="716" height="${basCadre - 44}" rx="12"/>
  <text class="pl-etiq" x="114" y="70">L’immeuble</text>
  ${fac ? zone(fac, X, 92, Wm, 30, { rx: 4 }) : ''}
  ${bp.svg}
  ${bs.svg}
  ${balc ? zone(balc, X, yBalc, Wm, 46) : ''}
  ${pc ? zone(pc, 694, 132, 102, yServ + bs.hauteur - 132, { cls: 'pl-annexe' }) : ''}
  ${cave ? zone(cave, 694, yBalc, 102, 46, { cls: 'pl-annexe' }) : ''}`;
  return { svg, hauteur: basCadre + 26 };
}

// --------------------------------------------------------------- IMMEUBLE
function immeuble({ par, principales, service, lots }) {
  const toit = par('Toiture'), fac = par('Façade'), pc = par('Parties communes');
  const ss = par('Sous-sol / cave'), ext = par('Extérieur');
  const X = 190, Wm = 520, mur = 28, D = X + Wm;
  // ⚠ UN IMMEUBLE N'A PLUS DE PIECES A SON NIVEAU (08/12/2026) : a leur place,
  // ses APPARTEMENTS. `principales` et `service` restent pris en compte pour les
  // fiches enregistrées AVANT ce jour, qui en portent encore -- les ignorer
  // aurait fait disparaître leurs désordres du schéma.
  const bl = bandes(lots, X, 88, Wm, 64);
  const yPr = 88 + bl.hauteur + (lots.length ? 8 : 0);
  const bp = bandes(principales, X, yPr, Wm, 82);
  const yServ = yPr + bp.hauteur + (principales.length ? 8 : 0);
  const bs = bandes(service, X, yServ, Wm, 64);
  const yPc = yServ + bs.hauteur + (service.length ? 8 : 0);
  const TERRE = yPc + 48 + 22;
  const svg = `
  ${ext ? forme(ext, `<rect x="36" y="${TERRE}" width="${W - 72}" height="96" rx="8"/>`,
    100, TERRE + 26, { cls: 'pl-sol', px: 166, py: TERRE + 22 }) : ''}
  ${toit ? zone(toit, X - mur, 38, Wm + 2 * mur, 38, { rx: 4 }) : ''}
  ${fac ? forme(fac,
    `<rect x="${X - mur}" y="84" width="${mur}" height="${TERRE - 84}"/><rect x="${D}" y="84" width="${mur}" height="${TERRE - 84}"/>`,
    X - mur / 2, (84 + TERRE) / 2, { rotation: true, px: X - mur / 2, py: 106 }) : ''}
  ${bl.svg}
  ${bp.svg}
  ${bs.svg}
  ${pc ? zone(pc, X, yPc, Wm, 48) : ''}
  <line class="pl-terre" x1="36" y1="${TERRE}" x2="${W - 36}" y2="${TERRE}"/>
  ${ss ? zone(ss, X, TERRE + 20, Wm, 52, { cls: 'pl-creuse' }) : ''}`;
  return { svg, hauteur: TERRE + 116 };
}

// ------------------------------------------------- UN APPARTEMENT D'IMMEUBLE
// ⚠ CE N'EST PAS `appart()` : celui-là dessine un appartement COMME BIEN, avec
// sa façade, les parties communes et la cave de son immeuble. Ici l'immeuble est
// déjà décrit sur son propre plan, et les redessiner ferait saisir deux fois le
// même désordre à deux endroits qui finiraient par se contredire.
function logement({ principales, service }) {
  const X = 130, Wm = 640;
  const bp = bandes(principales, X, 76, Wm, 86);
  const yServ = 76 + bp.hauteur + 8;
  const bs = bandes(service, X, yServ, Wm, 68);
  const bas = yServ + bs.hauteur + 24;
  const svg = `
  <rect class="pl-cadre" x="96" y="28" width="716" height="${bas - 28}" rx="12"/>
  <text class="pl-etiq" x="114" y="54">L’appartement</text>
  ${bp.svg}
  ${bs.svg}`;
  return { svg, hauteur: bas + 18 };
}

// -------------------------------------------------------------- LOCAL PRO
function local({ par, principales, service }) {
  const toit = par('Toiture'), fac = par('Façade');
  const res = par('Réserve / local technique'), ext = par('Extérieur');
  const X = 170, Wm = 560, D = X + Wm;
  const bp = bandes(principales, X, 158, Wm, 86);
  const yServ = 158 + bp.hauteur + 8;
  const bs = bandes(service, X, yServ, Wm, 64);
  const yRes = yServ + bs.hauteur + 8;
  const TERRE = yRes + 50 + 18;
  const svg = `
  ${ext ? forme(ext, `<rect x="36" y="${TERRE}" width="${W - 72}" height="82" rx="8"/>`,
    100, TERRE + 30, { cls: 'pl-sol', px: 166, py: TERRE + 26 }) : ''}
  ${toit ? forme(toit, `<path d="M${X - 38} 104 L${D + 38} 104 L${D} 48 L${X} 48 Z"/>`,
    X + Wm / 2, 84, { px: X + Wm / 2 + 80, py: 76 }) : ''}
  ${fac ? zone(fac, X, 116, Wm, 32, { rx: 4 }) : ''}
  ${bp.svg}
  ${bs.svg}
  ${res ? zone(res, X, yRes, Wm, 50) : ''}
  <line class="pl-terre" x1="36" y1="${TERRE}" x2="${W - 36}" y2="${TERRE}"/>`;
  return { svg, hauteur: TERRE + 104 };
}
