// =====================================================================
//  Factures de BTP Expertise — émises par le CRM, imprimées en PDF
// ---------------------------------------------------------------------
//  Demande d'Élodie (15/12/2026) : « fais la facture PDF », pour les
//  expertises ET les AMO. Henrri ne sert plus (aucune facture n'y a jamais
//  été faite) ; son code reste dans `henrri.js`, la fiche ne l'affiche plus.
//
//  ⚠ LE NUMÉRO N'EST PAS DONNÉ ICI. Il est tiré par la base, sous verrou,
//  au moment où la facture s'écrit (`btp_emettre_facture`, lot 22) : 2026-001,
//  puis 002…, à 001 chaque année. Le navigateur ne peut ni le choisir ni en
//  sauter un. Une facture émise ne se modifie ni ne s'efface : aucune policy
//  d'écriture sur `btp_factures`. Seule la date de paiement se pose ensuite.
//
//  ⚠ LA FEUILLE S'IMPRIME DEPUIS LA LIGNE, JAMAIS DEPUIS L'AFFAIRE. Émetteur
//  et client y sont figés à l'émission : réimprimer dans un an redonne la
//  même facture, même si l'adresse du client a changé entre-temps.
//
//  ⚠ PAS DE MODALE PAR-DESSUS LA FICHE : `openModal` REMPLACE la fenêtre
//  courante, et la fiche projet disparaîtrait avec ce qu'on y regardait.
//  L'émission et le paiement se font donc en place, dans le bloc.
// =====================================================================
import { db } from '../data/db.js';
import { CONFIG } from '../config.js';
import { scope } from '../data/scope.js';
import { echeancesDe, missionDe, couleurMission } from '../data/schema.js';
import { esc, fmtDate, isoDay, toast } from '../ui.js';
import { LOGO, imprimerPage } from './btp-fiche.js';

// Les euros d'une facture se lisent au centime : `eur()` du CRM arrondit à
// l'euro, ce qui ferait mentir le total d'une tranche à 1 333,33 €.
const euros = (n) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR',
  minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n) || 0);

// ---------------------------------------------------------------- réglage
// L'émetteur, rangé dans `settings` (lu et écrit par la direction seule).
// Valeurs de départ tirées des mentions légales du site du cabinet
// (`contenu.py`, rubrique « Mentions légales ») : rien n'est inventé.
// ⚠ LE CAPITAL ET LE RCS Y SONT VIDES (« à compléter », « en cours ») : ils
// sont obligatoires sur la facture d'une SAS, et le réglage le dit.
// ⚠ LES COORDONNÉES BANCAIRES SONT À SAISIR PAR LE CABINET, jamais pré-remplies.
export const CLE_EMETTEUR = 'btp_facture_emetteur';
export const EMETTEUR_DEFAUT = {
  raison_sociale: 'BTP Expertise',
  forme: 'SAS',
  capital: '',
  siren: '954 043 295',
  rcs: '',
  tva_intra: 'FR76954043295',
  adresse: '18 Place Masséna',
  code_postal: '06000',
  ville: 'Nice',
  telephone: '06 81 65 15 91',
  email: 'contact@btpexpertise.fr',
  site: 'btpexpertise.fr',
  taux_tva: '20',
  conditions: 'Payable à réception',
  mentions: 'En cas de retard de paiement, des pénalités sont exigibles au taux de trois fois le taux d’intérêt légal. '
    + 'Pour les clients professionnels, une indemnité forfaitaire de 40 € pour frais de recouvrement est due (art. L441-10 et D441-5 du Code de commerce). '
    + 'Pas d’escompte pour paiement anticipé.',
  titulaire: '',
  iban: '',
  bic: '',
};

export const emetteurDuReglage = () => {
  let lu = {};
  try { lu = JSON.parse(db.setting(CLE_EMETTEUR) || '{}') || {}; } catch { lu = {}; }
  return { ...EMETTEUR_DEFAUT, ...lu };
};

const CHAMPS_EMETTEUR = [
  ['Le cabinet', [
    ['raison_sociale', 'Raison sociale'], ['forme', 'Forme juridique'], ['capital', 'Capital social', 'ex. 5 000 €'],
    ['siren', 'SIREN'], ['rcs', 'RCS', 'ex. RCS Nice 954 043 295'], ['tva_intra', 'N° de TVA intracommunautaire'],
    ['adresse', 'Adresse'], ['code_postal', 'Code postal'], ['ville', 'Ville'],
    ['telephone', 'Téléphone'], ['email', 'Email'], ['site', 'Site'],
  ]],
  ['La facture', [
    ['taux_tva', 'Taux de TVA (%)'], ['conditions', 'Conditions de paiement', 'ex. Payable à réception, 30 jours…'],
    ['mentions', 'Mentions de bas de facture', '', 'long'],
  ]],
  ['Règlement par virement', [
    ['titulaire', 'Titulaire du compte'], ['iban', 'IBAN'], ['bic', 'BIC'],
  ]],
];

// Ce qui manque pour qu'une facture soit en règle : dit avant d'émettre.
export const manquesEmetteur = (e) => [
  !e.capital && 'le capital social',
  !e.rcs && 'le RCS',
  !e.iban && 'les coordonnées bancaires',
].filter(Boolean);

/** Le formulaire des réglages, à poser dans une modale de l'écran Facturation. */
export const formulaireEmetteur = () => {
  const e = emetteurDuReglage();
  return `<form class="form bf-reglages" id="bf-reglages">
    ${CHAMPS_EMETTEUR.map(([titre, champs]) => `
      <h3 class="bf-r-titre">${esc(titre)}</h3>
      <div class="bf-r-grille">${champs.map(([k, l, ph, long]) => `
        <label class="bf-r-champ${long ? ' long' : ''}"><span>${esc(l)}</span>${long
          ? `<textarea name="${k}" rows="3" placeholder="${esc(ph || '')}">${esc(e[k])}</textarea>`
          : `<input name="${k}" value="${esc(e[k])}" placeholder="${esc(ph || '')}" autocomplete="off">`}</label>`).join('')}
      </div>`).join('')}
    <p class="small muted">Ces informations sont recopiées sur chaque facture au moment où elle est émise : les changer ici ne modifie pas les factures déjà faites.</p>
    <div class="form-actions"><button type="button" class="btn ghost" data-close>Annuler</button><button class="btn" type="submit">Enregistrer</button></div>
  </form>
  <style>
  .bf-r-titre { margin: 14px 0 6px; font-size: 13px; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); }
  .bf-r-grille { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 12px; }
  .bf-r-champ { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; font-weight: 600; color: var(--text); min-width: 0; }
  .bf-r-champ.long { grid-column: 1 / -1; }
  .bf-r-champ input, .bf-r-champ textarea { font: inherit; font-weight: 400; padding: 8px 10px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--card); min-width: 0; }
  @media screen and (max-width: 640px) { .bf-r-grille { grid-template-columns: minmax(0, 1fr); } }
  </style>`;
};

export const enregistrerEmetteur = async (form) => {
  const lu = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()]));
  const valeur = JSON.stringify({ ...emetteurDuReglage(), ...lu });
  if (db.setting(CLE_EMETTEUR) !== undefined) await db.update('settings', CLE_EMETTEUR, { value: valeur });
  else await db.insert('settings', { key: CLE_EMETTEUR, value: valeur });
};

// ---------------------------------------------------------------- tranches
// Ce que la mission doit facturer. Une expertise : une facture, tout le
// montant. Une AMO : les trois appels de l'échéancier (40 / 40 / 20 %), dont le
// dernier est le RESTE (`echeancesDe`), pour retomber au centime.
export const tranchesDe = (d) => {
  if (missionDe(d) === 'expertise') {
    const m = Math.round((Number(d.amount) || 0) * 100) / 100;
    return [{ cle: 'mission', label: 'Mission d’expertise', part: 100, montant: m, atteinte: true }];
  }
  return echeancesDe(d).map(e => ({ cle: e.cle, label: e.label, part: e.part, montant: e.montant,
    atteinte: e.atteinte, etape: e.etape }));
};

const libelleParDefaut = (d, t) => missionDe(d) === 'expertise'
  ? `Mission d’expertise — ${d.title}`
  : `${t.label} (${t.part} %) — Mission d’assistance à maîtrise d’ouvrage — ${d.title}`;

// ---------------------------------------------------------------- lecture
const lire = async (dealId) => {
  if (CONFIG.DEMO) throw new Error('Mode démo : les factures ne s’émettent qu’en production.');
  return (await db.rpc('btp_factures_du_projet', { p_deal: dealId })) || [];
};

// ---------------------------------------------------------------- la feuille
const adresseClient = (c) => [c.adresse, [c.code_postal, c.ville].filter(Boolean).join(' ')].filter(Boolean);

export const factureHtml = (f, mission = 'expertise') => {
  const e = f.emetteur || {};
  const c = f.client || {};
  const coul = couleurMission(mission);
  const identite = [
    [e.raison_sociale, e.forme].filter(Boolean).join(' — '),
    e.capital && `au capital de ${e.capital}`,
  ].filter(Boolean).join(' ');
  const legal = [
    e.siren && `SIREN ${e.siren}`,
    e.rcs,
    e.tva_intra && `TVA intracommunautaire ${e.tva_intra}`,
  ].filter(Boolean).join(' · ');
  const banque = e.iban
    ? `<div class="banque"><b>Règlement par virement</b>
        ${e.titulaire ? `<span>Titulaire : ${esc(e.titulaire)}</span>` : ''}
        <span>IBAN : ${esc(e.iban)}</span>${e.bic ? `<span>BIC : ${esc(e.bic)}</span>` : ''}
        <span>Référence à rappeler : ${esc(f.numero)}</span></div>`
    : '';
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>Facture ${esc(f.numero)} — ${esc(c.nom || '')}</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font-family: "Segoe UI", Arial, Helvetica, sans-serif; font-size: 10pt; line-height: 1.4; color: #253341; }
  /* ⚠ 210 mm DE LARGE, TOUJOURS, et pas de hauteur imposée : une page à la
     hauteur exacte de l'A4 déborde sur iPhone et sort une feuille blanche
     derrière elle (fiche de mission, 11/12/2026). */
  .page { width: 210mm; padding: 14mm 16mm 12mm; }
  .tete { display: flex; justify-content: space-between; align-items: flex-start; gap: 10mm; }
  .tete img { height: 16mm; width: auto; display: block; }
  .em { font-size: 8.6pt; color: #51616F; margin-top: 3mm; line-height: 1.5; }
  .em b { color: #253341; font-size: 9.4pt; }
  .titre { text-align: right; }
  .titre h1 { margin: 0; font-size: 24pt; font-weight: 200; letter-spacing: -.02em; }
  .titre h1 b { font-weight: 600; color: ${coul.encre}; }
  .titre .r { font-size: 9pt; color: #8695A5; margin-top: 2mm; line-height: 1.7; }
  .titre .r b { color: #253341; }
  .client { margin: 12mm 0 0 auto; width: 82mm; padding: 4mm 5mm; border-radius: 2.4mm; background: #F7FAFC; border-left: 1.6pt solid ${coul.couleur}; }
  .client span { display: block; font-size: 7.6pt; letter-spacing: .7pt; text-transform: uppercase; color: #8695A5; margin-bottom: 1mm; }
  .client b { font-size: 11pt; display: block; }
  .client p { margin: .6mm 0 0; font-size: 9.4pt; }
  table { width: 100%; border-collapse: collapse; margin-top: 12mm; font-size: 9.6pt; }
  thead th { text-align: left; font-size: 7.6pt; letter-spacing: .7pt; text-transform: uppercase; color: #8695A5;
    font-weight: 700; padding: 0 0 2mm; border-bottom: .9pt solid #253341; }
  thead th.n, td.n { text-align: right; white-space: nowrap; }
  tbody td { padding: 3.2mm 0; border-bottom: .5pt solid #DDE4EB; vertical-align: top; }
  .totaux { margin: 5mm 0 0 auto; width: 78mm; font-size: 9.8pt; }
  .totaux div { display: flex; justify-content: space-between; padding: 1.4mm 0; }
  .totaux .ttc { margin-top: 1.6mm; padding: 3mm 4mm; border-radius: 2.4mm; background: ${coul.pave || coul.encre}; color: #fff; font-weight: 600; font-size: 11.5pt; }
  .regl { margin-top: 10mm; display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; font-size: 9pt; }
  .regl b { display: block; margin-bottom: 1mm; font-size: 9.4pt; }
  .banque span { display: block; }
  .ment { margin-top: 10mm; font-size: 7.8pt; color: #8695A5; line-height: 1.5; }
  footer { margin-top: 8mm; padding-top: 3mm; border-top: .5pt solid #DDE4EB; font-size: 7.6pt; color: #8695A5; text-align: center; line-height: 1.6; }
  @media print { table, .totaux, .regl, .client { break-inside: avoid; } }
</style></head><body><div class="page">
  <div class="tete">
    <div><img src="${LOGO}" alt="${esc(e.raison_sociale || 'BTP Expertise')}">
      <div class="em"><b>${esc(e.raison_sociale || '')}</b><br>${esc(e.adresse || '')}<br>${esc([e.code_postal, e.ville].filter(Boolean).join(' '))}
        ${e.telephone ? `<br>${esc(e.telephone)}` : ''}${e.email ? ` · ${esc(e.email)}` : ''}</div></div>
    <div class="titre"><h1><b>Facture</b></h1>
      <div class="r">N° <b>${esc(f.numero)}</b><br>Date <b>${esc(fmtDate(f.date_facture))}</b></div></div>
  </div>
  <div class="client"><span>Facturé à</span><b>${esc(c.nom || '')}</b>
    ${c.contact ? `<p>${esc(c.contact)}</p>` : ''}
    ${adresseClient(c).map(l => `<p>${esc(l)}</p>`).join('')}
    ${c.siren ? `<p>SIREN ${esc(c.siren)}</p>` : ''}</div>
  <table><thead><tr><th>Désignation</th><th class="n">Montant HT</th></tr></thead>
    <tbody><tr><td>${esc(f.libelle)}</td><td class="n">${esc(euros(f.montant_ht))}</td></tr></tbody></table>
  <div class="totaux">
    <div><span>Total HT</span><span>${esc(euros(f.montant_ht))}</span></div>
    <div><span>TVA ${esc(String(Number(f.taux_tva)).replace('.', ','))} %</span><span>${esc(euros(f.montant_tva))}</span></div>
    <div class="ttc"><span>Total TTC</span><span>${esc(euros(f.montant_ttc))}</span></div>
  </div>
  <div class="regl">
    <div><b>Conditions de paiement</b>${esc(e.conditions || 'Payable à réception')}${f.paye_le ? `<br><b style="margin-top:2mm">Acquittée le ${esc(fmtDate(f.paye_le))}</b>` : ''}</div>
    ${banque}
  </div>
  ${e.mentions ? `<p class="ment">${esc(e.mentions)}</p>` : ''}
  <footer>${esc(identite)}${legal ? `<br>${esc(legal)}` : ''}</footer>
</div></body></html>`;
};

export const imprimerFacture = (f, mission) =>
  imprimerPage(factureHtml(f, mission), `Facture ${f.numero} — ${f.client?.nom || ''}`);

// ---------------------------------------------------------------- le bloc
export const blocFacturesBtp = () => `<section class="bf" id="bf-zone"><p class="bf-attente">Lecture des factures…</p></section>
<style>
.bf { margin-top: 14px; display: flex; flex-direction: column; gap: 10px; }
.bf-attente { margin: 0; font-size: 13px; color: var(--muted); }
.bf-attente.est-echec { color: var(--red, #B4232A); }
.bf-l { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px 12px; align-items: center; padding: 11px 13px; border-radius: 14px; background: var(--card); border: 1px solid var(--line); }
.bf-l b { font-size: 14px; }
.bf-l small { display: block; font-size: 12px; color: var(--muted); margin-top: 2px; }
.bf-l .bf-mt { text-align: right; font-weight: 800; font-size: 14px; }
.bf-l .bf-mt small { font-weight: 600; }
.bf-act { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.bf-paye { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 99px; font-size: 12px; font-weight: 700; background: #E7F8EF; color: #137A47; }
.bf-due { display: inline-flex; padding: 4px 10px; border-radius: 99px; font-size: 12px; font-weight: 700; background: #FFF4E5; color: #A35A00; }
.bf-a-faire { border-style: dashed; background: transparent; }
.bf-form { grid-column: 1 / -1; display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 8px 10px; padding-top: 6px; }
.bf-form label { display: flex; flex-direction: column; gap: 3px; font-size: 12px; font-weight: 600; min-width: 0; }
.bf-form input { font: inherit; font-weight: 400; padding: 7px 9px; border: 1px solid var(--line-strong); border-radius: 9px; background: var(--card); min-width: 0; }
.bf-calc { grid-column: 1 / -1; font-size: 13px; color: var(--text); }
.bf-avis { grid-column: 1 / -1; margin: 0; font-size: 12px; color: #8A6D3B; }
.bf-form .bf-go { grid-column: 1 / -1; display: flex; gap: 8px; justify-content: flex-end; }
@media screen and (max-width: 640px) { .bf-form { grid-template-columns: minmax(0, 1fr); } }
</style>`;

export function lierFacturesBtp(m, d) {
  const zone = m.querySelector('#bf-zone');
  if (!zone) return;
  const mission = missionDe(d);
  let factures = null;
  let ouvert = null;   // la tranche dont le formulaire d'émission est déplié

  const dessine = () => {
    if (!zone.isConnected) return;
    const tranches = tranchesDe(d);
    const parTranche = new Map((factures || []).map(f => [f.tranche, f]));
    const lignes = tranches.map(t => {
      const f = parTranche.get(t.cle);
      if (f) {
        return `<div class="bf-l">
          <div><b>Facture ${esc(f.numero)}</b><small>${esc(t.label)} · émise le ${esc(fmtDate(f.date_facture))}</small></div>
          <div class="bf-mt">${esc(euros(f.montant_ttc))}<small>${esc(euros(f.montant_ht))} HT</small></div>
          <div class="bf-act">
            <button type="button" class="btn sm" data-bf-pdf="${esc(f.id)}">Facture PDF</button>
            ${f.paye_le
              ? `<span class="bf-paye">✓ Payée le ${esc(fmtDate(f.paye_le))}</span>`
              : `<span class="bf-due">En attente de paiement</span>
                 <input type="date" class="bf-date-paye" data-bf-date="${esc(f.id)}" value="${isoDay()}" aria-label="Date du paiement">
                 <button type="button" class="btn ghost sm" data-bf-payee="${esc(f.id)}">Marquer payée</button>`}
          </div>
        </div>`;
      }
      const seule = ouvert === t.cle;
      return `<div class="bf-l bf-a-faire">
        <div><b>${esc(t.label)}${t.part < 100 ? ` · ${t.part} %` : ''}</b><small>${t.etape ? `Appelée à l’étape « ${esc(t.etape)} »` : 'Pas encore facturée'}</small></div>
        <div class="bf-mt">${esc(euros(t.montant))}<small>HT</small></div>
        ${seule ? formulaire(t) : `<div class="bf-act"><button type="button" class="btn ghost sm" data-bf-ouvrir="${esc(t.cle)}" ${t.montant > 0 ? '' : 'disabled'}>Émettre la facture</button>
          ${t.montant > 0 ? '' : '<span class="small muted">Renseignez d’abord le montant de la mission.</span>'}</div>`}
      </div>`;
    }).join('');
    zone.innerHTML = lignes || '<p class="bf-attente">Aucune facture prévue pour cette mission.</p>';
    lier();
  };

  const formulaire = (t) => {
    const e = emetteurDuReglage();
    const taux = Number(String(e.taux_tva).replace(',', '.')) || 20;
    const tva = Math.round(t.montant * taux) / 100;
    // Seule la direction lit le réglage : chez un chargé, on ne dit pas ce qui
    // manque (il ne le voit pas), et la base refuse l'émission si l'essentiel n'y est pas.
    const manque = scope.isDirection ? manquesEmetteur(e) : [];
    return `<div class="bf-form">
      <label>Date de facture<input type="date" id="bf-date" value="${isoDay()}"></label>
      <label>Désignation<input id="bf-libelle" value="${esc(libelleParDefaut(d, t))}" maxlength="300"></label>
      <p class="bf-calc">${esc(euros(t.montant))} HT + TVA ${esc(String(taux))} % ${esc(euros(tva))} = <b>${esc(euros(t.montant + tva))} TTC</b></p>
      ${!t.atteinte && t.etape ? `<p class="bf-avis">La mission n’a pas encore atteint l’étape « ${esc(t.etape)} ».</p>` : ''}
      ${manque.length ? `<p class="bf-avis">Il manque ${esc(manque.length > 1 ? manque.slice(0, -1).join(', ') + ' et ' + manque.at(-1) : manque[0])} dans les réglages de facturation : la facture serait incomplète.</p>` : ''}
      <p class="bf-avis">Une facture émise prend le numéro suivant et ne se modifie plus.</p>
      <div class="bf-go"><button type="button" class="btn ghost sm" data-bf-annuler>Annuler</button>
        <button type="button" class="btn sm" data-bf-emettre="${esc(t.cle)}">Émettre et ouvrir le PDF</button></div>
    </div>`;
  };


  const lier = () => {
    zone.querySelectorAll('[data-bf-ouvrir]').forEach(b => b.onclick = () => { ouvert = b.dataset.bfOuvrir; dessine(); });
    zone.querySelector('[data-bf-annuler]')?.addEventListener('click', () => { ouvert = null; dessine(); });
    zone.querySelectorAll('[data-bf-pdf]').forEach(b => b.onclick = () => {
      const f = factures.find(x => x.id === b.dataset.bfPdf);
      if (f) imprimerFacture(f, mission);
    });
    zone.querySelector('[data-bf-emettre]')?.addEventListener('click', async (ev) => {
      const b = ev.currentTarget;
      const t = tranchesDe(d).find(x => x.cle === b.dataset.bfEmettre);
      if (!t) return;
      b.disabled = true; b.textContent = 'Émission…';
      try {
        const f = await db.rpc('btp_emettre_facture', {
          p_deal: d.id, p_tranche: t.cle,
          p_libelle: zone.querySelector('#bf-libelle').value,
          p_date: zone.querySelector('#bf-date').value || isoDay(),
          p_ht: t.montant,
        });
        const ligne = Array.isArray(f) ? f[0] : f;
        factures = [...(factures || []), ligne];
        ouvert = null;
        toast(`Facture ${ligne.numero} émise`);
        dessine();
        imprimerFacture(ligne, mission);
        db.recharger('deals').catch(() => {});
      } catch (err) {
        b.disabled = false; b.textContent = 'Émettre et ouvrir le PDF';
        toast(err.message, 'err');
      }
    });
    zone.querySelectorAll('[data-bf-payee]').forEach(b => b.onclick = async () => {
      const id = b.dataset.bfPayee;
      const date = zone.querySelector(`[data-bf-date="${id}"]`)?.value || isoDay();
      b.disabled = true;
      try {
        const f = await db.rpc('btp_facture_payee', { p_facture: id, p_date: date });
        const ligne = Array.isArray(f) ? f[0] : f;
        factures = factures.map(x => x.id === id ? ligne : x);
        toast(`Facture ${ligne.numero} payée`);
        dessine();
        db.recharger('deals').catch(() => {});
      } catch (err) { b.disabled = false; toast(err.message, 'err'); }
    });
  };

  lire(d.id)
    .then(l => { factures = l; dessine(); })
    .catch(err => {
      if (!zone.isConnected) return;
      zone.innerHTML = `<p class="bf-attente est-echec">Factures illisibles : ${esc(err.message)}</p>`;
    });
}
