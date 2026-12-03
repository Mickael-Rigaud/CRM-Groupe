// D'où viennent les clients qui ont signé (03/12/2026).
//
// Élodie voulait savoir ce que rapporte chaque source de clients — Meta, le
// site, les apporteurs. Mesuré le 03/12/2026 avant de construire quoi que ce
// soit : les 33 devis signés de RGD Renova (702 077 € HT) n'avaient AUCUNE
// source enregistrée. Un tableau par source aurait tout rangé en « inconnue ».
// Elle a choisi de compléter les sources d'abord : cet écran sert à ça, le
// tableau par source viendra ensuite, sur des chiffres qui veulent dire
// quelque chose.
//
// ⚠ LA SOURCE SE LIT SUR LA FICHE ET SUR LA DEMANDE, PAS SUR LE DEVIS : c'est
// la personne qui vient de quelque part. Une personne a une source connue dès
// que l'une de ses lignes (fiche client ou demande du site) porte un « Connu
// via » (`comment_connu`), un apporteur, ou vient de Meta (`source =
// 'meta_ads'`). C'est le même champ que l'étape « Le suivi » de la fiche
// projet : on écrit au même endroit, on ne crée pas une seconde vérité.
//
// ⚠ LES DEVIS COMPTÉS SONT CEUX DU RESTE À FACTURER : signés, ni refusés ni
// déclarés annulés (`rgd_reglages.chantiers_annules`).
import { db } from './db.js';
import { scope } from './scope.js';
import { nomPersonne } from './rgd-objectifs.js';

const annules = () => {
  const r = db.t('rgd_reglages').find(x => x.cle === 'chantiers_annules');
  try { return new Set((JSON.parse(r?.valeur || '[]') || []).map(String)); } catch { return new Set(); }
};

const cleDe = (x) => (x.contact_id ? 'c:' + x.contact_id : x.organisation_id ? 'o:' + x.organisation_id : null);
const memeCle = (x, cle) => cleDe(x) === cle;

export const sourceDite = (x) => String(x?.comment_connu || '').trim()
  || (x?.apporteur_id ? 'Partenaire / apporteur' : '')
  || (x?.source === 'meta_ads' ? 'Meta Ads' : '');

/**
 * Les clients signés, un par personne : `[{ cle, client, fiche, demande,
 * source, signeLe, montant, nbDevis }]`, du plus récent au plus ancien.
 * `source` vaut '' quand rien ne la dit.
 */
export function clientsSignes() {
  if (!scope.canRgd) return [];
  const off = annules();
  const fiches = scope.rgd('rgd_clients');
  const demandes = scope.rgd('rgd_demandes');
  const parCle = new Map();
  for (const d of scope.rgd('rgd_devis').filter(d => d.date_signature && d.statut !== 'refuse'
    && !off.has(String(d.numero)))) {
    const cle = cleDe(d);
    if (!cle) continue;
    const l = parCle.get(cle) || { cle, client: nomPersonne(d), signeLe: '', montant: 0, nbDevis: 0 };
    l.montant += Number(d.montant_ht) || 0;
    l.nbDevis += 1;
    const s = String(d.date_signature).slice(0, 10);
    if (s > l.signeLe) l.signeLe = s;
    parCle.set(cle, l);
  }
  return [...parCle.values()].map(l => {
    const fiche = fiches.find(f => memeCle(f, l.cle)) || null;
    const demande = demandes.find(d => memeCle(d, l.cle)) || null;
    return { ...l, fiche, demande, source: sourceDite(fiche) || sourceDite(demande) };
  }).sort((a, b) => b.signeLe.localeCompare(a.signeLe));
}

/**
 * Écrit le « Connu via » d'un client signé : sur sa fiche s'il en a une, sinon
 * sur sa demande. Rend `{ ok, motif? }`.
 */
export async function enregistrerSource(l, valeur) {
  const v = String(valeur || '').trim() || null;
  try {
    if (l.fiche) await db.update('rgd_clients', l.fiche.id, { comment_connu: v });
    else if (l.demande) await db.update('rgd_demandes', l.demande.id, { comment_connu: v });
    else return { ok: false, motif: 'ce client n’a ni fiche ni demande dans le CRM' };
    return { ok: true };
  } catch (e) { return { ok: false, motif: String(e?.message || e) }; }
}
