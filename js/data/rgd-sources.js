// D'où viennent les chantiers de RGD Renova (03/12/2026).
//
// Élodie voulait savoir ce que rapporte chaque source de clients — Meta, le
// site, les apporteurs. Mesuré le 03/12/2026 avant de construire quoi que ce
// soit : aucun chantier n'avait de source enregistrée. Elle a choisi de
// compléter les sources d'abord : cet écran sert à ça.
//
// ⚠ LA LISTE EST CELLE DES CHANTIERS DU BILAN COMMERCIAL, « DEPUIS LA
// CRÉATION » (03/12/2026, Élodie : « tous les devis signés n'ont pas forcément
// abouti à un chantier terminé, je voudrais que tu prennes en compte tous les
// chantiers terminés du bilan commercial depuis le début »). La première
// version partait des devis signés du CRM : 25 clients, sans les exercices
// 2023 à 2025 que le CRM n'a pas. On lit donc `justifier('total', 'chantiers')`
// — exactement la liste que la case « Chantiers · Depuis la création » ouvre :
// mêmes chantiers, mêmes montants, aucun second calcul qui pourrait dériver.
//
// ⚠ OÙ S'ÉCRIT LA SOURCE. Une source se dit d'une PERSONNE, et la personne a
// une fiche : on écrit le « Connu via » (`comment_connu`) de la fiche, le même
// champ que la fiche projet — pas une seconde vérité. Mais les chantiers de
// 2023 à 2025 viennent des listes saisies par Élodie (`bilan_details`), en
// texte libre, et dix d'entre eux (des SCI surtout) n'ont aucune fiche dans le
// CRM. Pour ceux-là seulement, la source va dans le réglage `sources_chantiers`
// (`{ CLE_DU_CHANTIER: source }`). La fiche gagne toujours sur le réglage.
//
// ⚠ LE RAPPROCHEMENT CHANTIER → FICHE, du plus sûr au plus vague :
//   1. un numéro de devis du chantier connu du CRM (`rgd_devis`) : son client,
//      ⚠ SEULEMENT SI LA FICHE PORTE LE NOM DU CHANTIER. Les numéros des
//      listes 2023-2025 ne désignent pas toujours le même devis dans le CRM :
//      essayé le 03/12/2026, « SCI Dawei Immo » tombait sur Chambrin, « SCI
//      Les Alizés » sur Dejean de la Bâtie, « Le Campion » sur Holgado ;
//   2. le nom : fiche dont le nom de famille (ou l'organisation) est la clé du
//      chantier (« DELONG », « BARDOCK-AVESNES » → BARDOCK) ; s'il y en a
//      plusieurs, on garde celles dont le prénom figure dans le nom saisi
//      (« SBARDELLA Pierre » ≠ « SBARDELLA Bernard »). Plusieurs fiches au même
//      nom complet = la même personne en double : on écrit sur toutes.
//   Ambigu après ça → aucune fiche, la source va dans le réglage.
//
// ⚠ DEPUIS LE 03/12/2026 (soir), UN CHANTIER D'AUJOURD'HUI ENTRE PAR LE
// PLANNING, PAS PAR LA SIGNATURE (Élodie : « pas quand un devis est signé mais
// plutôt quand il passe dans chantier en cours grâce au planning chantier »).
// La liste est donc faite de deux morceaux :
//   1. les exercices SAISIS du bilan (`bilan_details`, 2023 à 2025) : des
//      chantiers faits, tels qu'Élodie les a listés — inchangé ;
//   2. les chantiers du planning COMMENCÉS (« Chantier en cours » ou
//      « Chantier terminé », `etapeDuPlanning`), rattachés à une fiche ou à
//      une demande. Montant : ses devis signés absents des listes saisies ; à
//      défaut, son devis envoyé, et la ligne le dit (`nonSigne`).
// ⚠ UN DEVIS SIGNÉ DE L'EXERCICE EN COURS SANS CHANTIER COMMENCÉ N'Y EST PLUS :
// il y entrera le jour où son chantier démarre au planning. L'écran ne compte
// donc plus forcément les mêmes chantiers que le bilan pour l'exercice en
// cours — c'est la demande, pas une dérive.
import { db } from './db.js';
import { scope } from './scope.js';
import { justifier, bilanSaisi, bilanDetails } from './rgd-bilan.js';
import { etapeDuPlanning, aujourdhui } from './rgd-etapes.js';
import { creerApport, majApport } from './rgd-partenaires.js';

const CLE_REGLAGE = 'sources_chantiers';
// Les sources écrites à la main derrière « Autre » (03/12/2026, Élodie : « quand
// on sélectionne autre je voudrais avoir la possibilité d'écrire et d'ajouter
// une nouvelle ligne à la liste déroulante »). Une liste partagée : ce qu'une
// personne ajoute, toutes la retrouvent dans la liste, dans l'ordre d'ajout.
const CLE_AJOUTS = 'sources_ajoutees';
// L'apporteur d'un chantier SANS FICHE (03/12/2026, détail par apporteur) :
// `{ CLE_DU_CHANTIER: id_apporteur }`. Avec une fiche, c'est son `apporteur_id`.
const CLE_APPORTEURS = 'apporteurs_chantiers';
// Les devis signés que rien ne compte et qu'Élodie a tranchés (03/12/2026) :
// `{ ID_DU_DEVIS: 'oui' | 'non' }`. Voir `devisHorsBilan`.
const CLE_HORS_BILAN = 'chantiers_hors_bilan';

/**
 * Les apporteurs de RGD, pour la liste de choix : `[{ id, nom, actif }]`.
 * ⚠ `rgd_apporteurs` PORTE AUSSI LES FOURNISSEURS (13 sur 19 au 03/12/2026).
 * MÊME RÈGLE QUE L'ÉCRAN APPORTEURS D'AFFAIRES (`estApporteur`) : tout ce qui
 * n'est pas fournisseur, fiches sans type comprises — sinon une fiche visible
 * là-bas manquerait ici.
 */
export function apporteursRgd() {
  return scope.rgd('rgd_apporteurs').filter(a => (a.type_partenaire || 'apporteur') !== 'fournisseur')
    .map(a => ({ id: a.id, actif: a.actif !== false,
      nom: a.societe || a.raison_sociale || [a.prenom, a.nom].filter(Boolean).join(' ') || '(sans nom)' }))
    .sort((a, b) => (b.actif - a.actif) || a.nom.localeCompare(b.nom, 'fr'));
}

// Une couleur fixe par source : la même source garde sa couleur d'une visite à
// l'autre, quel que soit son rang. Gris = inconnue, ce qui reste à remplir.
// ⚠ LES MÊMES QUE LES PASTILLES DE CLIENTS & PROSPECTS (03/12/2026, Élodie :
// « aligne tout ») : changer une couleur ici, c'est la changer aussi dans
// css/app.css (`.prov-*`), et réciproquement. Les sources ajoutées n'ont pas
// de classe : la pastille de Clients & prospects lit `couleurSource`.
const COULEURS = {
  'Meta Ads': '#1456B8', 'Recommandation': '#A96C10', 'Réseau personnel': '#E11D48',
  'Partenaire / apporteur': '#12805C', 'Recherche Google': '#1E3A8A',
  'Réseaux sociaux': '#6D38D6', 'Publicité (flyer, affichage…)': '#0891B2', 'Réseau professionnel': '#9F1239', 'Autre': '#64748B',
};
// Une source écrite à la main (« Autre », préciser) prend une couleur de cette
// palette, tirée de son nom : toujours la même, d'un écran à l'autre.
// ⚠ AUCUNE COULEUR D'UNE SOURCE DE BASE N'Y EST (le bordeaux en est sorti le
// 03/12/2026 quand « Réseau pro » l'a pris).
const PALETTE_AJOUTS = ['#7C2D12', '#4F46E5', '#65A30D', '#C2410C', '#0369A1', '#A21CAF', '#B45309', '#0F766E'];
export const couleurSource = (s) => {
  if (!s) return '#CBD5E1';
  if (COULEURS[s]) return COULEURS[s];
  let h = 0;
  for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return PALETTE_AJOUTS[h % PALETTE_AJOUTS.length];
};

const norm = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toUpperCase().replace(/^SCI\s+/, '').replace(/[^A-Z0-9-]+/g, ' ').trim();

const cleDe = (x) => (x.contact_id ? 'c:' + x.contact_id : x.organisation_id ? 'o:' + x.organisation_id : null);

export const sourceDite = (x) => String(x?.comment_connu || '').trim()
  || (x?.apporteur_id ? 'Partenaire / apporteur' : '')
  || (x?.source === 'meta_ads' ? 'Meta Ads' : '');

function lireReglage(cle, defaut) {
  const brut = db.t('rgd_reglages').find(r => r.cle === cle)?.valeur;
  if (!brut) return defaut;
  try { return (typeof brut === 'string' ? JSON.parse(brut) : brut) || defaut; } catch { return defaut; }
}
const reglage = () => lireReglage(CLE_REGLAGE, {});

async function ecrireReglage(cle, valeur) {
  const valeurJson = JSON.stringify(valeur);
  const existe = db.t('rgd_reglages').some(r => r.cle === cle);
  if (existe) await db.update('rgd_reglages', cle, { valeur: valeurJson });
  else await db.insert('rgd_reglages', { cle, valeur: valeurJson });
  await db.recharger('rgd_reglages');
}

/** Les sources ajoutées à la main, dans l'ordre où elles l'ont été. */
export function sourcesAjoutees() {
  const l = lireReglage(CLE_AJOUTS, []);
  return Array.isArray(l) ? l.filter(x => typeof x === 'string' && x.trim()) : [];
}

/**
 * Ajoute une source à la liste partagée et rend le nom à enregistrer.
 * ⚠ UNE SOURCE QUI EXISTE DÉJÀ N'EST PAS AJOUTÉE UNE SECONDE FOIS : « bouche à
 * oreille » et « Bouche à oreille » feraient deux branches sur la toile. On
 * compare sans casse ni accents à `existantes` (la liste de base) et aux
 * ajouts, et on rend le nom déjà connu.
 */
export async function ajouterSource(nom, existantes = []) {
  const v = String(nom || '').trim().replace(/\s+/g, ' ');
  if (!v) return { ok: false, motif: 'nom vide' };
  const cmp = (x) => norm(x).replace(/ /g, '');
  try {
    // ⚠ RELIRE AVANT D'ÉCRIRE : une seule ligne pour toute l'équipe.
    await db.recharger('rgd_reglages');
    const l = sourcesAjoutees();
    const deja = [...existantes, ...l].find(x => cmp(x) === cmp(v));
    if (deja) return { ok: true, nom: deja };
    await ecrireReglage(CLE_AJOUTS, [...l, v]);
    return { ok: true, nom: v };
  } catch (e) { return { ok: false, motif: String(e?.message || e) }; }
}

/** Les fiches (et la demande) d'un chantier du bilan. */
function rattacher(g, fiches, demandes, devisParNumero, identite) {
  const cle = norm(g.cle);
  const base = cle.split('-')[0];
  const client = norm(g.client);
  // Le nom de la fiche se retrouve-t-il dans le chantier ? Premier mot du nom
  // de famille (« BOTTINO » de « BOTTINO VIZZOTTO STEFANI ») dans la clé ou le
  // nom saisi.
  // ⚠ N'IMPORTE QUEL MOT DE TROIS LETTRES OU PLUS, prénom compris : la fiche
  // « SCI Drama » est saisie prénom « Drama », nom « SCI ».
  const dans = ` ${cle} ${client} `.replace(/-/g, ' ');
  const nomPorte = (nom) => String(nom || '').split(' ')
    .some(m => m.length >= 3 && m !== 'SCI' && dans.includes(` ${m} `));
  const porteLeNom = (f) => nomPorte(`${identite.get(f.id)?.prenom || ''} ${identite.get(f.id)?.nom || ''}`);
  // Une demande n'est pas dans `identite` : son nom se lit sur son contact.
  const demandePorteLeNom = (d) => {
    const c = d.contact_id && db.byId('contacts', d.contact_id);
    const o = d.organisation_id && db.byId('organisations', d.organisation_id);
    return nomPorte(norm(c?.last_name || o?.name || o?.raison_sociale));
  };
  // 1. par un numéro de devis que le CRM connaît
  for (const n of g.devis) {
    const d = devisParNumero.get(n);
    const k = d && cleDe(d);
    if (!k) continue;
    const f = fiches.filter(x => cleDe(x) === k && porteLeNom(x));
    const dm = demandes.find(x => cleDe(x) === k && demandePorteLeNom(x)) || null;
    if (f.length || dm) return { fiches: f, demande: f.length ? null : dm };
  }
  // 2. par le nom
  let cands = fiches.filter(f => {
    const nom = identite.get(f.id)?.nom;
    // « LE VAN » saisi « LEVAN » dans la liste : on compare aussi sans espaces.
    return nom && (nom === cle || nom === base || cle.startsWith(nom + ' ')
      || nom.replace(/ /g, '') === base.replace(/ /g, ''));
  });
  if (cands.length > 1) {
    const avecPrenom = cands.filter(f => {
      const p = identite.get(f.id)?.prenom;
      return p && (' ' + client + ' ').includes(' ' + p + ' ');
    });
    if (avecPrenom.length) cands = avecPrenom;
    const complets = new Set(cands.map(f => identite.get(f.id)?.complet));
    if (complets.size > 1) cands = [];
  }
  return { fiches: cands, demande: null };
}

/**
 * Les chantiers du bilan commercial depuis la création, un par ligne :
 * `[{ cle, client, chantier, signeLe, montant, nbDevis, fiches, fiche,
 * demande, source }]`, du plus récent au plus ancien. `source` vaut '' quand
 * rien ne la dit.
 */
// Les chantiers des exercices SAISIS du bilan, regroupés par chantier comme
// « Depuis la création » (un client sur deux exercices = une ligne).
function groupesSaisis() {
  const saisi = bilanSaisi(), details = bilanDetails();
  const m = new Map();
  for (const an of Object.keys(saisi)) {
    if (!details[an]?.signes?.length) continue;
    for (const g of justifier(an, 'chantiers')?.groupes || []) {
      const x = m.get(g.cle);
      if (!x) { m.set(g.cle, { ...g, devis: [...g.devis] }); continue; }
      x.devis.push(...g.devis); x.montant += g.montant;
      if (g.derniere > x.derniere) x.derniere = g.derniere;
      if (!x.chantier && g.chantier) x.chantier = g.chantier;
    }
  }
  const numeros = new Set(Object.keys(saisi).flatMap(an => (details[an]?.signes || []).map(x => x.numero).filter(Boolean)));
  return { groupes: [...m.values()], numeros };
}

// Les chantiers COMMENCÉS du planning, un par fiche (ou demande).
function chantiersDuPlanning(fiches, demandes, numerosSaisis, dejaCompte = () => false) {
  const planning = db.t('rgd_planning').filter(p => p.genre !== 'formation');
  const devis = scope.rgd('rgd_devis');
  const devisCrm = scope.rgd('rgd_devis_crm').filter(d => d.genre === 'devis' && d.numero);
  const sien = (d, x) => (!!d.contact_id && d.contact_id === x.contact_id)
    || (!!d.organisation_id && d.organisation_id === x.organisation_id);
  const out = [];
  const vus = new Set();
  for (const [x, estDemande] of [...fiches.map(f => [f, false]), ...demandes.map(d => [d, true])]) {
    const lignes = planning.filter(p => (estDemande ? p.demande_id : p.fiche_id) === x.id)
      .sort((a, b) => String(a.date_debut).localeCompare(String(b.date_debut)));
    if (!lignes.length) continue;
    const etape = etapeDuPlanning(x, planning);
    if (etape !== 'chantier_encours' && etape !== 'chantier_termine') continue;
    // Une demande et la fiche de la même personne : une seule ligne.
    const qui = x.contact_id ? 'c:' + x.contact_id : x.organisation_id ? 'o:' + x.organisation_id : x.id;
    if (vus.has(qui)) continue;
    vus.add(qui);
    // ⚠ UN DEVIS DU CRM EST « DÉJÀ COMPTÉ » PAR SON IDENTITÉ, PAS PAR SON SEUL
    // NUMÉRO : D202400014 est « SCI Les Alizés » dans la liste d'Élodie et
    // Dejean de la Bâtie dans `rgd_devis` (voir `devisCouverts`).
    const neufs = (l) => l.filter(d => sien(d, x) && !dejaCompte(d));
    const neufsCrm = (l) => l.filter(d => sien(d, x) && !numerosSaisis.has(d.numero));
    let ds = [...neufs(devis).filter(d => d.statut === 'signe'), ...neufsCrm(devisCrm).filter(d => d.statut === 'signe')];
    const nonSigne = !ds.length;
    if (nonSigne) ds = neufs(devis).filter(d => d.statut === 'envoye');
    const c = x.contact_id && db.byId('contacts', x.contact_id);
    const o = x.organisation_id && db.byId('organisations', x.organisation_id);
    const client = (c ? [c.first_name, c.last_name].filter(Boolean).join(' ') : o?.name || o?.raison_sociale) || lignes[0].titre || '—';
    out.push({ cle: 'planning:' + lignes[0].id, client, chantier: lignes[0].adresse || lignes[0].titre || '',
      signeLe: String(lignes[0].date_debut || '').slice(0, 10),
      montant: ds.reduce((t, d) => t + (Number(d.montant_ht) || 0), 0), nbDevis: ds.length,
      fiches: estDemande ? [] : [x], fiche: estDemande ? null : x, demande: estDemande ? x : null,
      source: sourceDite(x), apporteurId: x.apporteur_id || '', enCours: etape === 'chantier_encours', nonSigne, planning: true });
  }
  return out;
}

// ⚠ L'ÉCRAN APPORTEURS D'AFFAIRES TIENT SON PROPRE REGISTRE (03/12/2026, Élodie :
// « on peut retrouver quelques apporteurs dans l'écran apporteurs d'affaires,
// j'aimerais que ce soit connecté ») : `rgd_apports`, une ligne par affaire
// présentée, le client écrit en texte libre (« Mme Delong », « Meunier »). Une
// fiche « Partenaire / apporteur » sans `apporteur_id` y prend son apporteur
// quand un NOM de famille y correspond.
// ⚠ PRUDENT, PAS DEVIN : un apport « perdu » est écarté (pas de chantier, donc
// sans doute une autre personne) ; une seule lettre d'écart est tolérée à
// partir de six lettres (« Valette » contre « VALLETTE ») ; deux apporteurs
// différents pour un même nom = on ne choisit pas. Rien n'est écrit : c'est
// une lecture, et le choix fait dans la liste l'emporte toujours.
const CIVILITES = new Set(['M', 'MR', 'MME', 'MLLE', 'MONSIEUR', 'MADAME', 'MADEMOISELLE', 'ET', 'DE', 'DU', 'LA', 'LE', 'LES']);
const motsNom = (v) => norm(v).split(/[\s-]+/).filter(m => m.length >= 3 && !CIVILITES.has(m));
const unEcart = (a, b) => {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, ecarts = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++ecarts > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return ecarts + (a.length - i) + (b.length - j) <= 1;
};
const apportsDuNom = (noms) => {
  const mots = new Set(noms.flatMap(motsNom));
  if (!mots.size) return [];
  return scope.rgd('rgd_apports')
    .filter(a => a.issue !== 'perdu' && a.apporteur_id)
    .filter(a => motsNom(a.client).some(m => [...mots].some(n => unEcart(m, n))));
};
function apporteurDesApports(noms) {
  const ids = new Set(apportsDuNom(noms).map(a => a.apporteur_id));
  return ids.size === 1 ? [...ids][0] : '';
}
// Les noms d'un chantier pour le rapprochement : ceux de ses fiches, sinon
// le nom écrit dans la liste.
const nomsDe = (l) => {
  const n = (l.fiches || []).map(f => {
    const c = f.contact_id && db.byId('contacts', f.contact_id);
    const o = f.organisation_id && db.byId('organisations', f.organisation_id);
    return c?.last_name || o?.name || o?.raison_sociale || '';
  }).filter(Boolean);
  return n.length ? n : [l.client];
};
// La marque des lignes d'apport posées par l'écran Sources : c'est elle qui
// permet de DÉPLACER la ligne quand on change d'apporteur, sans jamais toucher
// une ligne saisie à la main sur l'écran Apporteurs d'affaires.
const MARQUE_SOURCES = 'Ajouté depuis l’écran Sources';

// ⚠ LES DEVIS SIGNÉS QUE LES LISTES DU BILAN COUVRENT VRAIMENT (03/12/2026,
// Élodie : « pourquoi je ne retrouve pas le chantier Dejean de la Bâtie ? »).
// Un numéro des listes ne suffit pas : D202400014 y désigne SCI Les Alizés
// (45 175 €) et, dans `rgd_devis`, Dejean de la Bâtie (229 470 €) — le
// chantier passait pour compté alors qu'il ne l'était nulle part. Un devis
// est couvert quand la ligne de MÊME NUMÉRO porte AUSSI un mot de son nom.
function nomDuDevis(d) {
  const c = d.contact_id && db.byId('contacts', d.contact_id);
  const o = d.organisation_id && db.byId('organisations', d.organisation_id);
  return c ? [c.last_name, c.first_name].filter(Boolean).join(' ') : (o?.name || o?.raison_sociale || '');
}
function devisCouverts() {
  const details = bilanDetails(), saisi = bilanSaisi();
  const parNumero = new Map();
  for (const an of Object.keys(saisi)) {
    for (const x of details[an]?.signes || []) {
      if (!x.numero) continue;
      if (!parNumero.has(x.numero)) parNumero.set(x.numero, []);
      parNumero.get(x.numero).push(x.client || '');
    }
  }
  const out = new Set();
  for (const d of scope.rgd('rgd_devis')) {
    const clients = parNumero.get(d.numero);
    if (!clients) continue;
    const mots = new Set(motsNom(nomDuDevis(d)));
    // Un devis sans nom lisible garde l'ancien comportement : le numéro suffit.
    if (!mots.size || clients.some(c => motsNom(c).some(m => mots.has(m)))) out.add(d.id);
  }
  return out;
}
const horsBilan = () => lireReglage(CLE_HORS_BILAN, {});

/**
 * Les devis SIGNÉS que rien ne compte : absents des listes du bilan (par
 * numéro ET nom) et pas repris par un chantier du planning. Élodie tranche
 * chacun : « Compter ce chantier » ou « Ne pas compter ». Rend ceux qui
 * attendent sa décision, du plus récent au plus ancien.
 */
export function devisHorsBilan() {
  if (!scope.canRgd) return [];
  const couverts = devisCouverts();
  const tranche = horsBilan();
  const planning = db.t('rgd_planning').filter(p => p.genre !== 'formation');
  const fiches = scope.rgd('rgd_clients');
  const auPlanning = (d) => fiches.some(f => ((f.contact_id && f.contact_id === d.contact_id)
      || (f.organisation_id && f.organisation_id === d.organisation_id))
    && ['chantier_encours', 'chantier_termine'].includes(etapeDuPlanning(f, planning)));
  return scope.rgd('rgd_devis')
    .filter(d => d.statut === 'signe' && !couverts.has(d.id) && !tranche[d.id] && !auPlanning(d))
    .map(d => ({ id: d.id, numero: d.numero || '', client: nomDuDevis(d) || '—', montant: Number(d.montant_ht) || 0,
      signeLe: String(d.date_signature || d.date_creation || '').slice(0, 10),
      debut: String(d.work_start_at || '').slice(0, 10), facture: !!d.facture }))
    .sort((a, b) => String(b.signeLe).localeCompare(String(a.signeLe)));
}

/** « Compter ce chantier » ('oui'), « Ne pas compter » ('non'), ou annuler (''). */
export async function trancherHorsBilan(id, choix) {
  try {
    await db.recharger('rgd_reglages');
    const m = horsBilan();
    if (choix) m[id] = choix; else delete m[id];
    await ecrireReglage(CLE_HORS_BILAN, m);
    return { ok: true };
  } catch (e) { return { ok: false, motif: String(e?.message || e) }; }
}

export function clientsSignes() {
  if (!scope.canRgd) return [];
  const { groupes, numeros } = groupesSaisis();
  const couverts = devisCouverts();
  const comptes = horsBilan();
  const dejaCompte = (d) => couverts.has(d.id) || comptes[d.id] === 'oui';
  const fiches = scope.rgd('rgd_clients');
  const demandes = scope.rgd('rgd_demandes');
  const devisParNumero = new Map(scope.rgd('rgd_devis').filter(d => d.numero).map(d => [d.numero, d]));
  const identite = new Map(fiches.map(f => {
    const c = f.contact_id && db.byId('contacts', f.contact_id);
    const o = f.organisation_id && db.byId('organisations', f.organisation_id);
    const nom = norm(c?.last_name || o?.name || o?.raison_sociale);
    const prenom = norm(c?.first_name);
    return [f.id, { nom, prenom, complet: `${nom}|${prenom}` }];
  }));
  const regl = reglage();
  const reglApp = lireReglage(CLE_APPORTEURS, {});
  const lignes = groupes.map(g => {
    const { fiches: fs, demande } = rattacher(g, fiches, demandes, devisParNumero, identite);
    const source = fs.map(sourceDite).find(Boolean) || sourceDite(demande) || String(regl[g.cle] || '').trim();
    const apporteurId = fs.map(f => f.apporteur_id).find(Boolean) || demande?.apporteur_id || reglApp[g.cle] || '';
    return { cle: g.cle, client: g.client || g.cle, chantier: g.chantier || '', signeLe: g.derniere || '',
      montant: g.montant, nbDevis: g.devis.length, fiches: fs, fiche: fs[0] || null, demande, source, apporteurId };
  });
  // ⚠ UNE PERSONNE DÉJÀ LISTÉE N'A PAS UNE SECONDE LIGNE : Prié (Gouvieux) est
  // dans la liste 2025 d'Élodie ET au planning depuis le 16/11 — le même
  // chantier. Ses devis signés depuis s'ajoutent à sa ligne ; un devis
  // seulement envoyé ne s'ajoute pas à un chiffre déjà signé.
  for (const p of chantiersDuPlanning(fiches, demandes, numeros, dejaCompte)) {
    const r = lignes.find(l => (p.fiche && l.fiches.some(f => f.id === p.fiche.id))
      || (p.demande && l.demande?.id === p.demande.id));
    if (!r) { lignes.push(p); continue; }
    if (!p.nonSigne) { r.montant += p.montant; r.nbDevis += p.nbDevis; }
    r.enCours = p.enCours;
  }
  // Les devis signés hors bilan qu'Élodie a dit de compter : sur la ligne de
  // la personne si elle en a une, sinon une ligne à eux.
  for (const d of scope.rgd('rgd_devis')) {
    if (comptes[d.id] !== 'oui' || d.statut !== 'signe' || couverts.has(d.id)) continue;
    const fs = fiches.filter(f => (f.contact_id && f.contact_id === d.contact_id)
      || (f.organisation_id && f.organisation_id === d.organisation_id));
    const montant = Number(d.montant_ht) || 0;
    const signeLe = String(d.date_signature || d.date_creation || '').slice(0, 10);
    const r = fs.length && lignes.find(l => l.fiches.some(f => fs.some(x => x.id === f.id)));
    if (r) {
      r.montant += montant; r.nbDevis += 1;
      if (signeLe > String(r.signeLe)) r.signeLe = signeLe;
      continue;
    }
    lignes.push({ cle: 'devis:' + d.id, client: nomDuDevis(d) || d.numero || '—', chantier: '', signeLe,
      montant, nbDevis: 1, fiches: fs, fiche: fs[0] || null, demande: null,
      source: fs.map(sourceDite).find(Boolean) || String(regl['devis:' + d.id] || '').trim(),
      apporteurId: fs.map(f => f.apporteur_id).find(Boolean) || reglApp['devis:' + d.id] || '',
      horsBilan: d.id });
  }
  // L'apporteur que la fiche ne nomme pas, lu dans le tableau des apports.
  for (const l of lignes) {
    if (l.apporteurId || l.source !== 'Partenaire / apporteur') continue;
    const noms = l.fiches.map(f => identite.get(f.id)?.nom).filter(Boolean);
    const id = apporteurDesApports(noms.length ? noms : [norm(l.client)]);
    if (id) { l.apporteurId = id; l.apporteurLu = true; }
  }
  return lignes.sort((a, b) => String(b.signeLe).localeCompare(String(a.signeLe)));
}

/**
 * Écrit l'apporteur d'un chantier, au même endroit que sa source : ses fiches,
 * sinon sa demande, sinon le réglage `apporteurs_chantiers`. Rend `{ ok, motif? }`.
 * ⚠ C'EST LE MÊME `apporteur_id` QUE LA FICHE PROJET : la fiche, la colonne
 * Provenance et l'écran Apporteurs le liront aussi.
 */
export async function enregistrerApporteur(l, id) {
  const v = String(id || '').trim() || null;
  try {
    if (l.fiches?.length) {
      for (const f of l.fiches) await db.update('rgd_clients', f.id, { apporteur_id: v });
    } else if (l.demande) {
      await db.update('rgd_demandes', l.demande.id, { apporteur_id: v });
    } else {
      await db.recharger('rgd_reglages');
      const m = lireReglage(CLE_APPORTEURS, {});
      if (v) m[l.cle] = v; else delete m[l.cle];
      await ecrireReglage(CLE_APPORTEURS, m);
    }
    const apport = await poserApport(l, v);
    return { ok: true, apport };
  } catch (e) { return { ok: false, motif: String(e?.message || e) }; }
}

/**
 * ⚠ LA LIGNE DU TABLEAU DES APPORTS (03/12/2026, Élodie : « oui ajoute aussi
 * la ligne ») : choisir un apporteur dans Sources l'inscrit aussi dans
 * `rgd_apports`, pour que l'écran Apporteurs d'affaires le compte.
 *  - une ligne existe déjà pour ce nom chez CET apporteur → rien (pas de doublon) ;
 *  - une ligne posée par Sources existe chez un AUTRE apporteur → elle est
 *    déplacée (on corrige un choix, on n'en ajoute pas un second) ;
 *  - sinon une ligne neuve : date du chantier, « Gagné » si le devis est
 *    signé (vide sinon), montant du devis ; la commission reste à saisir.
 * Effacer l'apporteur NE SUPPRIME PAS la ligne : elle peut avoir reçu une
 * commission entre-temps ; on la retire à la main sur l'écran Apporteurs.
 * Rend 'cree', 'deplace', 'existe' ou '' (rien à faire).
 */
async function poserApport(l, id) {
  if (!id) return '';
  const lies = apportsDuNom(nomsDe(l));
  if (lies.some(a => a.apporteur_id === id)) return 'existe';
  const notreLigne = lies.find(a => String(a.notes || '').includes(MARQUE_SOURCES));
  if (notreLigne) {
    const r = await majApport(notreLigne.id, { apporteur_id: id });
    if (!r.ok) throw new Error(r.motif || 'ligne d’apport non déplacée');
    return 'deplace';
  }
  const montant = l.nonSigne ? null : (Number(l.montant) || null);
  const r = await creerApport({
    apporteur_id: id,
    date_apport: String(l.signeLe || '').slice(0, 10) || aujourdhui(),
    client: l.client,
    issue: l.nonSigne ? null : 'gagne',
    montant_devis: montant,
    notes: MARQUE_SOURCES + (l.chantier ? ` — ${l.chantier}` : ''),
  });
  if (!r.ok) throw new Error(r.motif || 'ligne d’apport non créée');
  return 'cree';
}

/**
 * Écrit la source d'un chantier : sur ses fiches s'il en a, sinon sur sa
 * demande, sinon dans le réglage `sources_chantiers`. Rend `{ ok, motif? }`.
 */
export async function enregistrerSource(l, valeur) {
  const v = String(valeur || '').trim() || null;
  try {
    if (l.fiches?.length) {
      for (const f of l.fiches) await db.update('rgd_clients', f.id, { comment_connu: v });
    } else if (l.demande) {
      await db.update('rgd_demandes', l.demande.id, { comment_connu: v });
    } else {
      // ⚠ RELIRE AVANT D'ÉCRIRE : le réglage est une seule ligne pour tous les
      // chantiers, et deux personnes qui complètent en même temps s'écraseraient
      // si chacune repartait de sa copie en mémoire.
      await db.recharger('rgd_reglages');
      const m = reglage();
      if (v) m[l.cle] = v; else delete m[l.cle];
      await ecrireReglage(CLE_REGLAGE, m);
    }
    return { ok: true };
  } catch (e) { return { ok: false, motif: String(e?.message || e) }; }
}
