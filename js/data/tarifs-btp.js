// La grille tarifaire de BTP Expertise, modifiable depuis l'écran
// « Chargés d'affaires » (08/12/2026, demande d'Élodie : « avoir la main pour
// modifier les tarifs directement depuis cet écran et que ça mette
// automatiquement à jour la fiche projet »).
//
// ⚠ LES TARIFS NE SONT PAS RECOPIÉS, ILS SONT RÉÉCRITS SUR PLACE. La fiche
// projet, le calculateur AMO et les barèmes lisent `TARIFS_EXPERTISE`,
// `NIVEAUX_BTP`, `HONORAIRES_AMO` et `MATRICE_AMO` au moment du calcul : en
// changeant les nombres DANS ces objets, chaque écran suit sans qu'on y touche.
// Une copie à part aurait obligé à modifier chaque lecteur, et le premier oublié
// aurait affiché l'ancien prix.
//
// La grille enregistrée vit dans `settings`, clé `btp_tarifs` (JSON), lisible par
// tous, modifiable par la direction seule (migration 20261208100204). Sans
// ligne, ce sont les valeurs écrites dans `schema.js` qui valent.
//
// ⚠ SEULS LES MONTANTS ET LES TAUX SE MODIFIENT, PAS LES TRANCHES. Les bornes
// (100 m², 30 km, 50 000 €…) portent des libellés écrits en toutes lettres ;
// les déplacer sans les réécrire afficherait « 101 à 150 m² » sur une tranche
// qui n'est plus la bonne.
import { db } from './db.js';
import { TARIFS_EXPERTISE, NIVEAUX_BTP, HONORAIRES_AMO, MATRICE_AMO, ACTIVITIES, REMUNERATION_BTP } from './schema.js';

export const CLE_TARIFS_BTP = 'btp_tarifs';

const T = TARIFS_EXPERTISE;
const chiffres = (seuils) => seuils.filter(s => !s.devis).map(s => s.sup);

// La grille telle que `schema.js` l'écrit, relevée AVANT toute réécriture.
function grilleCourante() {
  const sp = T.specifique;
  return {
    base: { ...T.base },
    surface: chiffres(T.surface),
    deplacement: chiffres(T.deplacement),
    analyse: T.analyseDocumentaire,
    bien: Object.fromEntries(sp.exp_preachat.valeurs.filter(v => !v.devis).map(v => [v.est, v.sup])),
    travaux: chiffres(sp.exp_reception.seuils),
    desordres: chiffres(sp.exp_desordres.seuils),
    amo: { taux: MATRICE_AMO.paliers.map(p => p.taux), minimum: HONORAIRES_AMO.minimum },
    capacite: { ...CAPACITE_DEFAUT },
    // ⚠ LE PARTAGE DES HONORAIRES VOYAGE AVEC LA GRILLE (22/12/2026, curseur
    // de l'écran Chargés d'affaires). Il vit dans la même ligne parce que
    // c'est la seule de `settings` que les chargés d'affaires peuvent LIRE :
    // leur part prévisionnelle se calcule avec. Un seul taux, puisque les
    // deux clés de schema.js portent le même ; le cabinet est le reste.
    remuneration: { independant: Number(REMUNERATION_BTP.origines[0]?.independant) || 0 },
  };
}

// Les hypothèses qui changent des points en euros (08/12/2026, Élodie : relier la
// capacité d'un chargé d'affaires à son objectif de CA). Une par cabinet, pas
// par chargé : elles vivent dans la même ligne que les tarifs.
// ⚠ CE SONT DES HYPOTHÈSES, PAS DES MESURES. Les 5 mois d'une AMO sont l'exemple
// du manuel V5 (fiche mission AMO) ; les 2 semaines d'une expertise, une
// estimation : le manuel n'en donne pas et demande de mesurer le délai de remise
// des rapports. Les remplacer dès les premiers dossiers clôturés.
const CAPACITE_DEFAUT = Object.freeze({
  exp_semaines: 2, exp_points: 2, exp_panier: 700,
  amo_mois: 5, amo_points: 5, amo_honoraires: 3500,
  remplissage: 70,
});
export const GRILLE_DEFAUT = Object.freeze(JSON.parse(JSON.stringify(grilleCourante())));
// Les hypothèses de capacité ne sont réécrites dans aucun objet de schema.js :
// elles se relisent dans la ligne enregistrée.
export const grilleTarifsBtp = () => ({ ...grilleCourante(), capacite: hypothesesCapacite() });

const nb = (v, defaut) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : defaut;
};
const eurTexte = (n) => Math.round(n).toLocaleString('fr-FR').replace(/ | /g, ' ');

// Fusionne une grille enregistrée (éventuellement partielle ou ancienne) avec les
// valeurs d'origine : une case absente ou illisible garde le tarif de schema.js.
export function grilleComplete(g = {}) {
  const D = GRILLE_DEFAUT;
  const liste = (src, def) => def.map((d, i) => nb(src?.[i], d));
  return {
    base: Object.fromEntries(Object.entries(D.base).map(([k, d]) => [k, nb(g.base?.[k], d)])),
    surface: liste(g.surface, D.surface),
    deplacement: liste(g.deplacement, D.deplacement),
    analyse: nb(g.analyse, D.analyse),
    bien: Object.fromEntries(Object.entries(D.bien).map(([k, d]) => [k, nb(g.bien?.[k], d)])),
    travaux: liste(g.travaux, D.travaux),
    desordres: liste(g.desordres, D.desordres),
    amo: { taux: liste(g.amo?.taux, D.amo.taux), minimum: nb(g.amo?.minimum, D.amo.minimum) },
    // Une durée ou un nombre de points à zéro diviserait par zéro : il garde la
    // valeur d'origine.
    capacite: Object.fromEntries(Object.entries(D.capacite).map(([k, d]) => {
      const n = nb(g.capacite?.[k], d);
      return [k, n > 0 || k === 'exp_panier' || k === 'amo_honoraires' ? n : d];
    })),
    remuneration: { independant: Math.min(100, Math.round(nb(g.remuneration?.independant, D.remuneration.independant))) },
  };
}

function poser(seuils, valeurs) {
  let i = 0;
  for (const s of seuils) if (!s.devis) s.sup = valeurs[i++];
}

// Réécrit les objets de schema.js avec la grille donnée.
export function appliquerTarifsBtp(brute) {
  const g = grilleComplete(brute || {});
  Object.assign(T.base, g.base);
  poser(T.surface, g.surface);
  poser(T.deplacement, g.deplacement);
  T.analyseDocumentaire = g.analyse;
  for (const v of T.specifique.exp_preachat.valeurs) if (!v.devis && v.est in g.bien) v.sup = g.bien[v.est];
  poser(T.specifique.exp_reception.seuils, g.travaux);
  poser(T.specifique.exp_desordres.seuils, g.desordres);

  // Le partage des honoraires : la même part pour les deux clés d'origine.
  for (const o of REMUNERATION_BTP.origines) {
    o.independant = g.remuneration.independant;
    o.cabinet = 100 - g.remuneration.independant;
  }

  // AMO : les quatre paliers de la matrice, et la fourchette qui s'en déduit.
  MATRICE_AMO.paliers.forEach((p, i) => { p.taux = g.amo.taux[i]; });
  const mini = Math.min(...g.amo.taux), maxi = Math.max(...g.amo.taux);
  const fourchette = mini === maxi ? `${mini}` : `${mini} à ${maxi}`;
  HONORAIRES_AMO.taux = `${fourchette} % du montant TTC des travaux`;
  HONORAIRES_AMO.minimum = g.amo.minimum;
  MATRICE_AMO.paliers[0].regle = `Sous réserve du minimum de ${eurTexte(g.amo.minimum)} € HT`;
  MATRICE_AMO.reserve = MATRICE_AMO.reserve.replace(/sous \d+(?:[.,]\d+)? %/, `sous ${mini} %`);

  for (const n of NIVEAUX_BTP) {
    if (n.mission === 'expertise' && n.key in g.base) n.tarif = `À partir de ${eurTexte(g.base[n.key])} € TTC`;
    if (n.mission === 'amo') n.tarif = `${fourchette} % des travaux TTC`;
  }
  // ⚠ LA LISTE « NIVEAU DE MISSION » ÉCRIT LE TARIF DANS SES LIBELLÉS, et
  // schema.js les compose UNE FOIS, au chargement, avant que la grille
  // enregistrée soit relue : le récapitulatif de l'affaire affichait donc
  // encore « À partir de 990 € TTC » alors que la grille disait 650
  // (22/12/2026). On les recompose ici, à chaque application de la grille.
  const niveau = ACTIVITIES.btp?.fields?.find(f => f.key === 'niveau');
  for (const groupe of niveau?.options || []) {
    for (const o of groupe.options || []) {
      const n = NIVEAUX_BTP.find(x => x.key === o[0]);
      if (n) o[1] = `${n.label} — ${n.points} pt${n.points > 1 ? 's' : ''} · ${n.tarif}`;
    }
  }
  return g;
}

// Les hypothèses de capacité en vigueur.
export const hypothesesCapacite = () => grilleComplete(lue() || {}).capacite;

// Ce qu'un chargé d'affaires peut produire sur un an, avec `points` de capacité
// et `amo` AMO menées en parallèle. Les AMO se servent d'abord (elles occupent
// des mois) ; les points qui restent tournent en expertises.
export function projectionCapacite(points, amo, h = hypothesesCapacite()) {
  const pts = Math.max(0, Number(points) || 0);
  const nAmo = Math.max(0, Number(amo) || 0);
  const ptsAmo = Math.min(pts, nAmo * h.amo_points);
  const ptsExp = Math.max(0, pts - ptsAmo);
  // Seules les AMO qui tiennent dans les points tournent : 4 AMO de 5 pts
  // dans 12 pts n'en font que 2,4.
  const amoAn = ((ptsAmo / h.amo_points) * 12) / h.amo_mois;
  const expEnMeme = ptsExp / h.exp_points;
  const expAn = (expEnMeme * 52) / h.exp_semaines;
  const caAmo = amoAn * h.amo_honoraires;
  const caExp = expAn * h.exp_panier;
  const total = caAmo + caExp;
  return {
    h, pts, nAmo, ptsAmo, ptsExp, depasse: nAmo * h.amo_points - ptsAmo,
    amoAn, expAn, caAmo, caExp, total,
    conseille: Math.round((total * h.remplissage) / 100 / 50) * 50,
  };
}

// La grille enregistrée, lue dans le cache.
function lue() {
  const brut = db.setting(CLE_TARIFS_BTP);
  if (!brut) return null;
  try { return JSON.parse(brut); } catch { return null; }
}

// Enregistre la grille (direction seule : la base refuse aux autres).
// ⚠ CE QUE `grille` NE PORTE PAS GARDE SA VALEUR ENREGISTRÉE : l'éditeur des
// tarifs ne connaît pas le partage des honoraires, le curseur ne connaît pas
// les tarifs. Sans ce mélange, enregistrer l'un remettait l'autre à zéro.
export async function enregistrerTarifsBtp(grille) {
  const g = grilleComplete({ ...(lue() || {}), ...grille });
  const value = JSON.stringify(g);
  const existe = db.t('settings').some(s => s.key === CLE_TARIFS_BTP);
  if (existe) await db.update('settings', CLE_TARIFS_BTP, { value });
  else await db.insert('settings', { key: CLE_TARIFS_BTP, value });
  appliquerTarifsBtp(g);
  return g;
}

// Le curseur de la rémunération : seule la part de l'indépendant change.
export const enregistrerRemunerationBtp = (independant) =>
  enregistrerTarifsBtp({ remuneration: { independant } });
export const REMUNERATION_DEFAUT = GRILLE_DEFAUT.remuneration.independant;

// Suivre la base : à chaque rechargement, la grille enregistrée est réappliquée
// (et une ligne effacée ramène aux tarifs d'origine).
let derniere;
function suivre() {
  const brut = db.setting(CLE_TARIFS_BTP) ?? null;
  if (brut === derniere) return;
  derniere = brut;
  appliquerTarifsBtp(lue());
}
suivre();
db.onChange(suivre);
