// Le secteur d'intervention d'un chargé d'affaires BTP (08/12/2026, Élodie :
// « d'abord pouvoir sélectionner un ou plusieurs départements et si jamais on
// veut être plus précis des villes dans ce département ou un rayon de x km
// autour d'une ville »).
//
// Une zone = un département, pris de trois façons :
//   { dep, nom, mode: 'tout' }                          — le département entier
//   { dep, nom, mode: 'villes', villes: [{nom, code}] } — certaines communes
//   { dep, nom, mode: 'rayon', rayon: {nom, code, lat, lon, km} }
// et pour une région (l'Île-de-France), en plus :
//   { dep: 'IDF', nom, mode: 'deps', deps: ['75', '92'] } — certains de ses départements
// La liste vit dans `btp_charges_affaires.zones` (jsonb, migration
// 20261208105142). `secteur` (text[]) en garde le résumé lisible, recalculé à
// chaque enregistrement : c'est lui que les cartes et les recherches affichent.
//
// ⚠ LES COMMUNES VIENNENT DE geo.api.gouv.fr (API publique de l'État, sans
// clé, ouverte au domaine du CRM). On n'y envoie qu'un numéro de département.
// Si elle ne répond pas, la saisie reste possible en texte libre : une panne
// d'un service tiers ne doit pas empêcher d'enregistrer une fiche.

export const DEPARTEMENTS = [
  ['01', 'Ain'], ['02', 'Aisne'], ['03', 'Allier'], ['04', 'Alpes-de-Haute-Provence'],
  ['05', 'Hautes-Alpes'], ['06', 'Alpes-Maritimes'], ['07', 'Ardèche'], ['08', 'Ardennes'],
  ['09', 'Ariège'], ['10', 'Aube'], ['11', 'Aude'], ['12', 'Aveyron'],
  ['13', 'Bouches-du-Rhône'], ['14', 'Calvados'], ['15', 'Cantal'], ['16', 'Charente'],
  ['17', 'Charente-Maritime'], ['18', 'Cher'], ['19', 'Corrèze'], ['21', 'Côte-d’Or'],
  ['22', 'Côtes-d’Armor'], ['23', 'Creuse'], ['24', 'Dordogne'], ['25', 'Doubs'],
  ['26', 'Drôme'], ['27', 'Eure'], ['28', 'Eure-et-Loir'], ['29', 'Finistère'],
  ['2A', 'Corse-du-Sud'], ['2B', 'Haute-Corse'], ['30', 'Gard'], ['31', 'Haute-Garonne'],
  ['32', 'Gers'], ['33', 'Gironde'], ['34', 'Hérault'], ['35', 'Ille-et-Vilaine'],
  ['36', 'Indre'], ['37', 'Indre-et-Loire'], ['38', 'Isère'], ['39', 'Jura'],
  ['40', 'Landes'], ['41', 'Loir-et-Cher'], ['42', 'Loire'], ['43', 'Haute-Loire'],
  ['44', 'Loire-Atlantique'], ['45', 'Loiret'], ['46', 'Lot'], ['47', 'Lot-et-Garonne'],
  ['48', 'Lozère'], ['49', 'Maine-et-Loire'], ['50', 'Manche'], ['51', 'Marne'],
  ['52', 'Haute-Marne'], ['53', 'Mayenne'], ['54', 'Meurthe-et-Moselle'], ['55', 'Meuse'],
  ['56', 'Morbihan'], ['57', 'Moselle'], ['58', 'Nièvre'], ['59', 'Nord'],
  ['60', 'Oise'], ['61', 'Orne'], ['62', 'Pas-de-Calais'], ['63', 'Puy-de-Dôme'],
  ['64', 'Pyrénées-Atlantiques'], ['65', 'Hautes-Pyrénées'], ['66', 'Pyrénées-Orientales'], ['67', 'Bas-Rhin'],
  ['68', 'Haut-Rhin'], ['69', 'Rhône'], ['70', 'Haute-Saône'], ['71', 'Saône-et-Loire'],
  ['72', 'Sarthe'], ['73', 'Savoie'], ['74', 'Haute-Savoie'], ['75', 'Paris'],
  ['76', 'Seine-Maritime'], ['77', 'Seine-et-Marne'], ['78', 'Yvelines'], ['79', 'Deux-Sèvres'],
  ['80', 'Somme'], ['81', 'Tarn'], ['82', 'Tarn-et-Garonne'], ['83', 'Var'],
  ['84', 'Vaucluse'], ['85', 'Vendée'], ['86', 'Vienne'], ['87', 'Haute-Vienne'],
  ['88', 'Vosges'], ['89', 'Yonne'], ['90', 'Territoire de Belfort'], ['91', 'Essonne'],
  ['92', 'Hauts-de-Seine'], ['93', 'Seine-Saint-Denis'], ['94', 'Val-de-Marne'], ['95', 'Val-d’Oise'],
  ['971', 'Guadeloupe'], ['972', 'Martinique'], ['973', 'Guyane'], ['974', 'La Réunion'],
  ['976', 'Mayotte'],
  ['IDF', 'Île-de-France'],
];
// Ceux qu'on propose d'un clic, et dans la liste quand le champ est vide : la
// Côte d'Azur, l'Île-de-France et l'Oise. (Monaco retiré le 08/12 à sa demande.)
export const DEPS_FREQUENTS = ['06', '83', 'IDF', '60'];

// Une région prise comme une seule zone : ses communes sont celles de tous ses
// départements, pour qu'un rayon autour de Paris ne s'arrête pas au périphérique.
// ⚠ L'ÎLE-DE-FRANCE N'EN COMPTE QUE QUATRE DEPUIS LE 22/12/2026, comme le site du
// cabinet depuis le 11/12 et comme le vivier (DEPS_IDF de vivier-btp.js) : deux
// listes du même secteur qui divergent finissent par se contredire. Conséquence
// assumée : « Île-de-France entière » (mode « tout ») veut dire quatre
// départements, pas huit — la ligne enregistrée ne change pas, c'est la
// définition qu'elle lit qui se resserre.
export const REGIONS = { IDF: ['75', '92', '93', '95'] };
// Les départements dont une zone est faite (elle-même, ou ceux de la région).
export const propresDe = (dep) => new Set(REGIONS[dep] || [dep]);

// Un rayon ne s'arrête pas à une frontière : la carte compte aussi les communes
// des voisins. Seulement là où le cabinet travaille ; ailleurs, le département seul.
const VOISINS = {
  '06': ['83', '04'], '83': ['06', '13', '04', '84'], '04': ['06', '83', '84', '05', '13'],
  '13': ['83', '84', '30', '04'],
  '60': ['95', '77', '02', '80', '76', '27'],
  // Le 77, le 78, le 91 et le 94 ont quitté la région le 22/12 : ils la BORDENT
  // désormais, et doivent rester ici pour qu'un rayon autour de Paris continue de
  // compter leurs communes — sinon il s'arrêterait net à la limite des quatre.
  IDF: ['77', '78', '91', '94', '60', '27', '28', '45', '89', '10', '51', '02'],
  '75': ['92', '93', '94'], '92': ['75', '78', '95', '93', '94', '91'], '93': ['75', '92', '94', '95', '77'],
  '94': ['75', '92', '93', '91', '77'], '77': ['93', '94', '91', '95', '60', '02', '51', '10', '89', '45'],
  '78': ['92', '95', '91', '27', '28'], '91': ['92', '94', '77', '78', '28', '45'], '95': ['92', '93', '77', '78', '60', '27'],
};
export const departementsDuRayon = (dep) => [dep, ...(VOISINS[dep] || [])];

const PAR_CODE = new Map(DEPARTEMENTS);
export const nomDep = (code) => PAR_CODE.get(String(code)) || String(code);
export const codeAffiche = (code) => code;
// « Île-de-France », « 06 Alpes-Maritimes ».
export const libelleDep = (c) => (REGIONS[c] ? nomDep(c) : `${c} ${nomDep(c)}`);

// Pour comparer sans se soucier des accents, des tirets ni des majuscules :
// « st raphael » doit trouver « Saint-Raphaël ».
export const normal = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[-'’]/g, ' ').replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte').replace(/\s+/g, ' ').trim();

export function chercherDepartements(q, exclus = []) {
  const n = normal(q);
  const libres = DEPARTEMENTS.filter(([c]) => !exclus.includes(c));
  // Champ vide : les habituels, pas les premiers de l'alphabet (Ain, Aisne…).
  if (!n) return DEPS_FREQUENTS.filter(c => !exclus.includes(c)).map(c => [c, nomDep(c)]);
  return libres
    .map(([c, nom]) => {
      const nn = normal(nom), nc = c.toLowerCase();
      const rang = nc === n ? 0 : nc.startsWith(n) ? 1 : nn.startsWith(n) ? 2 : nn.includes(n) ? 3 : 9;
      return { c, nom, rang };
    })
    .filter(x => x.rang < 9).sort((a, b) => a.rang - b.rang).slice(0, 8)
    .map(x => [x.c, x.nom]);
}

const cache = new Map();
export function communesDe(dep) {
  if (REGIONS[dep]) return Promise.all(REGIONS[dep].map(communesDe)).then(l => l.flat());
  if (!cache.has(dep)) {
    const p = fetch(`https://geo.api.gouv.fr/departements/${encodeURIComponent(dep)}/communes?fields=nom,code,codesPostaux,centre,population`)
      .then(r => { if (!r.ok) throw new Error(`geo.api.gouv.fr ${r.status}`); return r.json(); })
      .then(liste => liste.map(c => ({
        nom: c.nom, code: c.code, dep, cp: (c.codesPostaux || [])[0] || '',
        lon: c.centre?.coordinates?.[0] ?? null, lat: c.centre?.coordinates?.[1] ?? null,
        population: c.population || 0,
      })))
      .catch(e => { cache.delete(dep); throw e; });
    cache.set(dep, p);
  }
  return cache.get(dep);
}

// Les communes qui répondent à la saisie : d'abord celles dont le nom COMMENCE
// par ce qui est tapé, puis les plus peuplées — on cherche Nice, pas Nieul.
export function chercherCommunes(liste, q, exclus = [], n = 8) {
  const t = normal(q);
  const pris = new Set(exclus);
  return liste
    .filter(c => !pris.has(c.code))
    .map(c => {
      const nn = normal(c.nom);
      const rang = !t ? 2 : nn === t ? 0 : nn.startsWith(t) ? 1 : nn.includes(t) || c.cp.startsWith(t) ? 2 : 9;
      return { c, rang };
    })
    .filter(x => x.rang < 9)
    .sort((a, b) => a.rang - b.rang || b.c.population - a.c.population)
    .slice(0, n).map(x => x.c);
}

// « de Nice », « d'Antibes » (élision), « du Cannet », « des Arcs ».
const de = (nom) => (/^Le /.test(nom) ? `du ${nom.slice(3)}`
  : /^Les /.test(nom) ? `des ${nom.slice(4)}`
  : /^[aeiouyhàâäéèêëîïôöûüAEIOUYHÀÂÄÉÈÊËÎÏÔÖÛÜ]/.test(nom) ? `d’${nom}` : `de ${nom}`);

// Le résumé d'une zone, tel qu'il s'affiche sur la carte et dans `secteur`.
export function libelleZone(z) {
  const court = REGIONS[z.dep] ? nomDep(z.dep) : z.dep;
  if (z.mode === 'deps' && z.deps?.length) return `${court} : ${z.deps.map(d => `${d} ${nomDep(d)}`).join(', ')}`;
  if (z.mode === 'villes' && z.villes?.length) return `${court} : ${z.villes.map(v => v.nom).join(', ')}`;
  if (z.mode === 'rayon' && z.rayon?.nom) return `${court} : ${z.rayon.km} km autour ${de(z.rayon.nom)}`;
  if (REGIONS[z.dep]) return `${nomDep(z.dep)} (entière)`;
  return `${z.dep} ${z.nom || nomDep(z.dep)} (entier)`;
}
export const secteurDepuisZones = (zones) => (zones || []).map(libelleZone);

// Une zone « certaines villes » sans ville, ou « rayon » sans ville, vaut le
// département entier : l'enregistrer telle quelle ferait lire une zone vide.
export function zonesPropres(zones) {
  return (zones || []).map(z => {
    const base = { dep: z.dep, nom: z.nom || nomDep(z.dep) };
    // Une région dont on garde certains départements ; tous cochés = la région entière.
    if (z.mode === 'deps' && z.deps?.length && z.deps.length < (REGIONS[z.dep] || []).length) {
      return { ...base, mode: 'deps', deps: REGIONS[z.dep].filter(d => z.deps.includes(d)) };
    }
    if (z.mode === 'villes' && z.villes?.length) return { ...base, mode: 'villes', villes: z.villes.map(v => ({ nom: v.nom, code: v.code || null })) };
    if (z.mode === 'rayon' && z.rayon?.nom) {
      const r = z.rayon;
      return { ...base, mode: 'rayon', rayon: { nom: r.nom, code: r.code || null, lat: r.lat ?? null, lon: r.lon ?? null, km: Number(r.km) || 20 } };
    }
    return { ...base, mode: 'tout' };
  });
}

// Les anciennes fiches (et celles nées du vivier avant ce module) ne portent que
// `secteur`, une liste de textes. Un texte qui est un numéro de département
// devient la zone entière ; les autres restent tels quels, à côté.
export function zonesDepuisSecteur(secteur) {
  const zones = [], libres = [];
  for (const s of secteur || []) {
    const t = String(s).trim();
    // « 06 », ou « Alpes-Maritimes (06) » tel que l'ancien champ l'écrivait.
    const entre = t.match(/\((\d{2,3}|2A|2B)\)\s*$/i)?.[1]?.toUpperCase();
    const code = PAR_CODE.has(t) ? t : PAR_CODE.has(t.toUpperCase()) ? t.toUpperCase()
      : entre && PAR_CODE.has(entre) ? entre
      : /^[îi]le[- ]de[- ]france( \(enti[èe]re\))?$/i.test(t) ? 'IDF' : null;
    if (code && !zones.some(z => z.dep === code)) zones.push({ dep: code, nom: nomDep(code), mode: 'tout' });
    else if (!code) libres.push(t);
  }
  return { zones, libres };
}
