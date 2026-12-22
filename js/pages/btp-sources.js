// D'où viennent les missions de BTP Expertise (22/12/2026, Élodie : « pour le
// graphique d'où viennent les chantiers » du RGD, le même pour BTP ; et, quand
// je lui ai dit que la base ne portait encore aucune mission signée : « non
// vas-y fais le maintenant »). Deux cartes côte à côte sur le tableau de bord :
//   - la toile des MISSIONS SIGNÉES, la même que celle du RGD
//     (js/pages/toile-sources.js), avec ses deux onglets Chiffre signé /
//     Missions ;
//   - les DEMANDES par source, signées ou non : c'est ce qui se remplit en
//     premier, et ce qui dit quelle porte transforme.
//
// ⚠ UNE MISSION SIGNÉE EST UNE MISSION ENGAGÉE (`estEngagee`, schema.js) :
// « Lettre de mission » en expertise, « Mission AMO » en AMO, et les étapes
// qui suivent. C'est le même seuil que le CA prévisionnel du tableau de bord ;
// une perdue n'en est pas.
//
// ⚠ LA SOURCE EST CELLE DE LA COLONNE « Origine » de la Base de données
// (`origineDe`, btp.js), réduite à sa catégorie : l'apporteur nommé d'abord
// (Courtier ou Partenaire), puis le formulaire du site, puis le canal saisi,
// lu par `ORIGINE_PAR_CANAL` (un canal hors table tombe dans « En direct »).
// ⚠ UNE AFFAIRE SANS CANAL N'EST PAS « EN DIRECT » : elle est « source non
// renseignée », hors toile, et se dit sous la toile — ne rien inventer.
import { db } from '../data/db.js';
import { ORIGINE_PAR_CANAL, estEngagee } from '../data/schema.js';
import { esc, eur } from '../ui.js';
import { toileSources } from './toile-sources.js';

// Toujours les mêmes branches, dans le même ordre : une branche qui apparaîtrait
// avec sa première mission déformerait la toile d'un jour à l'autre.
export const BRANCHES_BTP = [
  ['Site internet', 'Site internet'], ['Meta Ads', 'Meta'], ['Recommandation client', 'Recommandation'],
  ['Partenaire', 'Partenaire'], ['Courtier', 'Courtier'], ['En direct', 'En direct'],
];
const COURT = Object.fromEntries(BRANCHES_BTP);

export function sourceBtp(d) {
  const org = d.referrer_org_id && db.byId('organisations', d.referrer_org_id);
  if (org) return org.partner_job === 'Courtier' ? 'Courtier' : 'Partenaire';
  if (d.referrer_contact_id || d.channel === 'Partenaire / apporteur') return 'Partenaire';
  if (/formulaire/i.test(d.fields?.origine || '')) return 'Site internet';
  if (!d.channel) return '';
  return ORIGINE_PAR_CANAL[d.channel] || 'En direct';
}

export function cartesSourcesBtp(deals) {
  const signees = deals.filter(estEngagee);
  const toile = toileSources({
    lignes: signees.map(d => ({ source: sourceBtp(d), montant: Number(d.amount) || 0 })),
    branchesFixes: BRANCHES_BTP, titre: 'D’où viennent les missions', unite: 'mission', onglet: 'Missions',
    vide: 'Aucune mission signée pour l’instant', anime: true, classe: 'bd-carte',
  });

  // Les demandes : toutes les affaires, quelle que soit leur étape.
  const parSource = new Map(BRANCHES_BTP.map(([k]) => [k, { n: 0, signees: 0 }]));
  for (const d of deals) {
    const k = sourceBtp(d);
    if (!parSource.has(k)) parSource.set(k, { n: 0, signees: 0 });
    const g = parSource.get(k);
    g.n += 1;
    if (estEngagee(d)) g.signees += 1;
  }
  const maxN = Math.max(1, ...[...parSource.values()].map(g => g.n));
  const lignes = [...parSource.entries()]
    .filter(([k, g]) => k || g.n)
    .sort(([ka, a], [kb, b]) => (!ka - !kb) || b.n - a.n || BRANCHES_BTP.findIndex(([x]) => x === ka) - BRANCHES_BTP.findIndex(([x]) => x === kb));
  const demandes = `
    <section class="card bd-carte bs-dem">
      <div class="bd-tete"><h2>Les demandes par source</h2></div>
      <p class="bs-sous">${deals.length} demande${deals.length > 1 ? 's' : ''} reçue${deals.length > 1 ? 's' : ''}
        · ${signees.length} signée${signees.length > 1 ? 's' : ''}</p>
      <ul class="bs-liste">
        ${lignes.map(([k, g]) => `<li class="${g.n ? '' : 'bs-zero'}">
          <span class="bs-nom">${k ? esc(COURT[k] || k) : '<span class="muted">Source non renseignée</span>'}</span>
          <span class="bs-piste"><i style="width:${g.n / maxN * 100}%"></i></span>
          <b>${g.n}</b>
          <span class="bs-taux">${g.n ? `${g.signees} signée${g.signees > 1 ? 's' : ''} · ${Math.round(g.signees / g.n * 100)} %` : '—'}</span>
        </li>`).join('')}
      </ul>
      ${deals.length ? '' : '<p class="muted small" style="margin:10px 0 0">Aucune demande pour l’instant.</p>'}
      <p class="bs-note">La source se lit sur l’affaire : l’apporteur s’il est nommé, sinon le canal choisi à la saisie.</p>
      <style>
        .bs-sous { margin: -6px 0 12px; font-size: 12.5px; color: var(--muted); }
        .bs-liste { list-style: none; margin: 0; padding: 0; display: grid; gap: 9px; }
        .bs-liste li { display: grid; grid-template-columns: minmax(96px, 130px) minmax(0, 1fr) 28px minmax(92px, auto); align-items: center; gap: 10px; font-size: 13px; }
        .bs-liste li.bs-zero { color: var(--muted); }
        .bs-nom { font-weight: 700; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .bs-zero .bs-nom { font-weight: 500; }
        .bs-piste { height: 8px; border-radius: 99px; background: rgba(91,82,240,.09); overflow: hidden; }
        .bs-piste i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #5B52F0, #22B8E0); }
        .bs-liste b { text-align: right; }
        .bs-taux { font-size: 12px; color: var(--muted); white-space: nowrap; }
        .bs-note { margin: 14px 0 0; font-size: 12px; color: var(--muted); }
        @media (max-width: 560px) {
          .bs-liste li { grid-template-columns: minmax(0, 1fr) auto auto; row-gap: 5px; }
          .bs-piste { grid-column: 1 / -1; grid-row: 2; }
        }
      </style>
    </section>`;
  return toile + demandes;
}
