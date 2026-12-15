// BTP Expertise — la base des apporteurs d'affaires (15/12/2026, Élodie).
//
// ⚠ CE N'EST PAS UNE TABLE NEUVE. Un apporteur est une ORGANISATION de type
// « Partenaire » rangée dans l'activité `btp` : la Base de données (onglet
// Partenaires) et la fiche projet lisent déjà ce modèle, et une affaire porte
// déjà son apporteur dans `referrer_org_id`. Une seconde liste aurait fini par
// ne plus dire la même chose que la première.
//
// ⚠ LA COMMISSION SE RÈGLE FICHE PAR FICHE (« ça dépend de l'apporteur ») :
// `commission_mode` (aucune / pourcentage / forfait) et `commission_valeur`,
// sur l'organisation. Elle se calcule sur le montant HT de la mission, et elle
// n'est DUE qu'une fois la mission payée par le client (`fields.paiement_date`,
// la date que tient l'écran Facturation) : avant, elle est seulement prévue.
// Le versement se coche mission par mission (`fields.commission_versee_le`).
//
// Le module est rendu dans la coquille du cabinet par `btp.js`, qui lui passe
// ses feuilles de style et ses définitions (missions visibles, facturables,
// ouverture d'une affaire, fiche projet) : les importer d'ici bouclerait.
import { db } from '../data/db.js';
import { scope } from '../data/scope.js';
import { esc, openModal, closeModal, renderForm, readForm, toast, fmtDate, terms, hit, searchInput, bindSearch, restoreFocus, norm } from '../ui.js';

const CANAL = 'Partenaire / apporteur';
export const METIERS_APPORTEUR = ['Diagnostiqueur immobilier', 'Agent immobilier', 'Agence immobilière', 'Notaire', 'Courtier', 'Banque', 'Artisan', 'Architecte', 'Autre'];
// Un partenaire saisi ailleurs peut porter un autre métier (« Avocat ») : il
// garde le sien, il n'est pas rangé de force dans « Autre ».
const metierDe = (o) => o.partner_job || 'Autre';
const COULEUR_METIER = {
  'Diagnostiqueur immobilier': '#0BBBF6', 'Agent immobilier': '#F59E0B', 'Agence immobilière': '#F59E0B', Notaire: '#8B5CF6', Courtier: '#10B981',
  Banque: '#0EA5E9', Artisan: '#EF7D32', Architecte: '#EC4899', Autre: '#94A3B8',
};
const MODES = [['aucune', 'Aucune commission'], ['pourcentage', 'Pourcentage du montant HT'], ['forfait', 'Forfait par mission']];

export const apporteursBtp = () => db.t('organisations')
  .filter(o => o.type === 'Partenaire' && (o.activities || []).includes('btp') && !o.archived_at)
  .sort((a, b) => String(a.name).localeCompare(String(b.name), 'fr'));

const eur = (n) => (Number(n) || 0).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const champ = (d, k) => String((d.fields || {})[k] || '').trim();
const auj = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
const initiales = (nom) => String(nom || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase() || '?';

export function regleCommission(o) {
  const v = Number(o.commission_valeur) || 0;
  if (o.commission_mode === 'pourcentage' && v) return `${String(v).replace('.', ',')} % du HT`;
  if (o.commission_mode === 'forfait' && v) return `${eur(v)} par mission`;
  if (o.commission_mode === 'aucune') return 'Sans commission';
  return 'Commission non définie';
}
export function commissionDe(o, d) {
  const v = Number(o.commission_valeur) || 0;
  if (o.commission_mode === 'pourcentage') return Math.round((Number(d.amount) || 0) * v) / 100;
  if (o.commission_mode === 'forfait') return v;
  return 0;
}

// Le bilan d'un apporteur : ses missions, ce qu'elles ont rapporté, et la
// commission à chaque étape — prévue (mission engagée, pas encore payée),
// à verser (payée, pas versée), versée.
function bilan(o, ctx) {
  const missions = ctx.deals().filter(d => d.referrer_org_id === o.id)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const engagees = new Set(ctx.facturables().map(d => d.id));
  const lignes = missions.map(d => {
    const payee = !!champ(d, 'paiement_date');
    const versee = champ(d, 'commission_versee_le');
    const etat = d.status === 'lost' ? 'perdue' : versee ? 'versee' : payee ? 'a_verser' : engagees.has(d.id) ? 'prevue' : 'en_cours';
    return { d, etat, payee, versee, com: commissionDe(o, d) };
  });
  const somme = (f) => lignes.filter(f).reduce((t, l) => t + l.com, 0);
  return {
    lignes,
    nb: missions.length,
    annee: missions.filter(d => String(d.created_at || '').startsWith(String(new Date().getFullYear()))).length,
    ca: lignes.filter(l => l.payee).reduce((t, l) => t + (Number(l.d.amount) || 0), 0),
    aVerser: somme(l => l.etat === 'a_verser'),
    prevue: somme(l => l.etat === 'prevue'),
    versee: somme(l => l.etat === 'versee'),
  };
}

const ETATS = {
  en_cours: ['En cours', '#94A3B8'], prevue: ['Commission prévue', '#0BBBF6'], a_verser: ['À verser', '#F59E0B'],
  versee: ['Versée', '#10B981'], perdue: ['Perdue', '#CBD5E1'],
};

const SVG_TEL = '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 2.5h2.6l1.3 3.4-1.7 1.1a9.5 9.5 0 0 0 4.8 4.8l1.1-1.7 3.4 1.3V14a2 2 0 0 1-2.2 2A13 13 0 0 1 3 4.7 2 2 0 0 1 5 2.5Z"/></svg>';
const SVG_MAIL = '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="4.5" width="15" height="11" rx="2"/><path d="m3.5 6 6.5 4.8L16.5 6"/></svg>';
const telDe = (o) => String(o.phone || '').replace(/[^\d+]/g, '');

const FORM = [
  { key: 'name', label: 'Nom (cabinet, agence ou personne)', required: true },
  { key: 'partner_job', label: 'Métier', type: 'select', options: METIERS_APPORTEUR, required: true, half: true },
  { key: 'city', label: 'Ville', half: true },
  { key: 'phone', label: 'Téléphone', type: 'tel', half: true },
  { key: 'email', label: 'E-mail', type: 'email', half: true },
  { key: 'commission_mode', label: 'Commission', type: 'select', options: MODES, half: true },
  { key: 'commission_valeur', label: 'Valeur (% ou €)', type: 'number', step: '0.1', half: true,
    hint: 'Un pourcentage s’applique au montant HT de la mission ; un forfait est versé par mission.' },
  { key: 'notes', label: 'Notes', type: 'textarea', rows: 3 },
];

function formulaire(existant, apres) {
  const m = openModal(existant ? `Modifier — ${existant.name}` : 'Nouvel apporteur',
    `<form class="form" id="ap-form">${renderForm(FORM, existant || { commission_mode: '' })}
      <div class="form-actions"><button type="button" class="btn ghost" data-close>Annuler</button><button class="btn" type="submit">Enregistrer</button></div>
    </form>`);
  m.querySelector('#ap-form').onsubmit = async (e) => {
    e.preventDefault();
    const v = readForm(e.target, FORM);
    v.name = v.name.trim();
    if (!v.name) return toast('Le nom est obligatoire', 'warn');
    // ⚠ LE DOUBLON SE CHERCHE DANS BTP SEULEMENT : chaque structure a sa base.
    const double = apporteursBtp().find(o => o.id !== existant?.id && norm(o.name) === norm(v.name));
    if (double) return toast(`« ${double.name} » existe déjà dans les apporteurs`, 'warn');
    const ligne = {
      name: v.name, partner_job: v.partner_job || null, city: v.city || null, phone: v.phone || null, email: v.email || null,
      commission_mode: v.commission_mode || null,
      commission_valeur: v.commission_mode === 'aucune' ? null : v.commission_valeur,
      notes: v.notes || null,
    };
    try {
      if (existant) await db.update('organisations', existant.id, ligne);
      else await db.insert('organisations', { ...ligne, type: 'Partenaire', activities: ['btp'], owner_id: scope.user?.id || null });
      closeModal(true); toast(existant ? 'Apporteur enregistré' : 'Apporteur ajouté');
      apres?.();
    } catch (err) { toast(err.message, 'err'); }
  };
}

function fiche(id, ctx, apres) {
  const o = db.byId('organisations', id);
  if (!o) return;
  const b = bilan(o, ctx);
  const tel = telDe(o);
  const m = openModal(o.name, `
    <div class="ap-fiche">
      <div class="ap-fiche-tete">
        <span class="bb-av" style="background:${COULEUR_METIER[o.partner_job] || '#262C42'}">${esc(initiales(o.name))}</span>
        <div><b>${esc(o.partner_job || 'Apporteur')}</b><span>${esc([o.city, o.email].filter(Boolean).join(' · ') || 'Coordonnées non renseignées')}</span></div>
      </div>
      <div class="ap-joindre">
        ${tel ? `<a class="ca-mini" href="tel:${esc(tel)}">☎ Appeler · ${esc(o.phone)}</a>` : ''}
        ${o.email ? `<a class="ca-mini" href="mailto:${esc(o.email)}">✉ Mail</a>` : ''}
        <button type="button" class="ca-mini" id="ap-modifier">✎ Modifier</button>
        <button type="button" class="ca-mini ap-plus" id="ap-mission">+ Mission apportée</button>
      </div>
      <div class="ap-chiffres">
        <div><span>Missions</span><b>${b.nb}</b></div>
        <div><span>CA encaissé</span><b>${eur(b.ca)}</b></div>
        <div class="a-verser"><span>À verser</span><b>${eur(b.aVerser)}</b></div>
        <div><span>Déjà versé</span><b>${eur(b.versee)}</b></div>
      </div>
      <p class="ap-regle">Règle : <b>${esc(regleCommission(o))}</b>${b.prevue ? ` · ${eur(b.prevue)} prévus sur les missions pas encore payées` : ''}</p>
      ${o.notes ? `<p class="ap-notes">${esc(o.notes)}</p>` : ''}
      <h4 class="ap-h">Missions apportées</h4>
      ${b.lignes.length ? `<div class="ap-missions">${b.lignes.map(l => `
        <div class="ap-mission">
          <button type="button" class="ap-mission-nom" data-deal="${l.d.id}"><b>${esc(l.d.title)}</b>
            <span>${l.d.amount ? eur(l.d.amount) + ' HT' : 'Montant non renseigné'}${l.com ? ` · commission ${eur(l.com)}` : ''}</span></button>
          <span class="ap-etat" style="--e:${ETATS[l.etat][1]}">${esc(ETATS[l.etat][0])}${l.versee ? ` le ${esc(fmtDate(l.versee))}` : ''}</span>
          ${l.etat === 'a_verser' ? `<button type="button" class="ca-mini" data-verser="${l.d.id}">Marquer versée</button>` : ''}
          ${l.etat === 'versee' ? `<button type="button" class="ap-annuler" data-annuler="${l.d.id}" title="Annuler le versement">Annuler</button>` : ''}
        </div>`).join('')}</div>`
        : `<p class="muted small">Aucune mission rattachée pour l’instant. Sur la fiche projet, choisissez l’origine « ${esc(CANAL)} » puis cet apporteur — ou utilisez « + Mission apportée ».</p>`}
    </div>`, { wide: true });
  const rouvrir = () => { closeModal(true); apres?.(); fiche(id, ctx, apres); };
  m.querySelector('#ap-modifier').onclick = () => { closeModal(true); formulaire(o, () => { apres?.(); fiche(id, ctx, apres); }); };
  m.querySelector('#ap-mission').onclick = () => { closeModal(true); ctx.nouvelleMission({ channel: CANAL, referrer_org_id: o.id }, apres); };
  m.querySelectorAll('[data-deal]').forEach(el => el.onclick = () => { closeModal(true); ctx.ouvrirAffaire(el.dataset.deal, apres); });
  const marquer = async (dealId, date) => {
    const d = db.byId('deals', dealId); if (!d) return;
    const fields = { ...(d.fields || {}) };
    if (date) fields.commission_versee_le = date; else delete fields.commission_versee_le;
    try { await db.update('deals', dealId, { fields }); toast(date ? 'Commission marquée versée' : 'Versement annulé'); rouvrir(); }
    catch (err) { toast(err.message, 'err'); }
  };
  m.querySelectorAll('[data-verser]').forEach(el => el.onclick = () => marquer(el.dataset.verser, auj()));
  m.querySelectorAll('[data-annuler]').forEach(el => el.onclick = () => marquer(el.dataset.annuler, null));
}

const STYLE_APPORTEURS = `<style>
.ap .ap-metiers { display: flex; flex-wrap: wrap; gap: 6px; }
.ap .ap-chip { padding: 6px 11px; border-radius: 99px; border: 1px solid var(--line-strong); background: #fff; font-size: 12.5px; font-weight: 600; color: #4A5868; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
.ap .ap-chip i { width: 8px; height: 8px; border-radius: 50%; background: var(--c, #94A3B8); }
.ap .ap-chip em { font-style: normal; color: #9AA3B2; }
.ap .ap-chip.on { background: #262C42; border-color: #262C42; color: #fff; }
.ap .ap-chip.on em { color: rgba(255,255,255,.7); }
.ap .bb-mt.orange { color: #B45309; }
.ap .ap-regle-l { font-size: 12.5px; color: var(--muted); }
.ap-fiche { display: flex; flex-direction: column; gap: 14px; }
.ap-fiche-tete { display: flex; align-items: center; gap: 12px; }
.ap-fiche-tete b { display: block; font-size: 15px; } .ap-fiche-tete span { font-size: 13px; color: var(--muted); }
.ap-joindre { display: flex; flex-wrap: wrap; gap: 8px; }
.ap-joindre a { text-decoration: none; }
.ap-plus { background: #262C42; border-color: #262C42; color: #fff !important; }
.ap-chiffres { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.ap-chiffres div { padding: 10px 12px; border-radius: 12px; background: #F3F7FB; min-width: 0; }
.ap-chiffres span { display: block; font-size: 11.5px; font-weight: 700; color: var(--muted); }
.ap-chiffres b { font-family: var(--font-display); font-size: 18px; white-space: nowrap; }
.ap-chiffres .a-verser { background: #FEF1E2; } .ap-chiffres .a-verser b { color: #B45309; }
.ap-regle, .ap-notes { margin: 0; font-size: 13px; color: var(--muted); } .ap-regle b { color: var(--text); }
.ap-notes { white-space: pre-wrap; padding: 10px 12px; border-left: 3px solid #E2E8F0; }
.ap-h { margin: 4px 0 0; font-size: 12px; letter-spacing: .05em; text-transform: uppercase; color: var(--muted); }
.ap-missions { display: flex; flex-direction: column; }
.ap-mission { display: flex; align-items: center; gap: 10px; padding: 9px 4px; border-top: 1px solid #EEF1F5; flex-wrap: wrap; }
.ap-mission-nom { flex: 1 1 220px; min-width: 0; border: 0; background: none; padding: 0; text-align: left; cursor: pointer; }
.ap-mission-nom b { display: block; font-size: 13.5px; color: #262C42; }
.ap-mission-nom span { font-size: 12px; color: var(--muted); }
.ap-mission-nom:hover b { text-decoration: underline; }
.ap-etat { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: #4A5868; white-space: nowrap; }
.ap-etat::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: var(--e); }
.ap-annuler { border: 0; background: none; color: var(--muted); font-size: 12px; text-decoration: underline; cursor: pointer; }
/* Sur écran étroit la ligne perd ses colonnes : les quatre chiffres tiennent
   en une phrase, au lieu de quatre valeurs empilées sans leur intitulé. */
.ap .ap-resume { display: none; }
@media screen and (max-width: 1100px) {
  .ap .bb-ligne > .ap-regle-l, .ap .bb-ligne > .bb-nb, .ap .bb-ligne > .bb-mt { display: none; }
  .ap .bb-ligne > .ap-resume { display: block; font-size: 12.5px; font-weight: 600; color: #4A5868; }
  .ap .bb-ligne > .bb-acts { grid-column: 3; grid-row: 1; }
}
@media screen and (max-width: 640px) { .ap-chiffres { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>`;

export const apporteursBtpPage = {
  render(root, ctx) {
    if (!scope.isDirection) {
      root.innerHTML = '<div class="card"><div class="empty">La base des apporteurs est réservée à la direction.</div></div>';
      return {};
    }
    const state = { q: '', metier: '', focus: null };
    let premierDessin = true;
    const draw = () => {
      const tous = apporteursBtp();
      const bilans = new Map(tous.map(o => [o.id, bilan(o, ctx)]));
      const visibles = tous
        .filter(o => !state.metier || metierDe(o) === state.metier)
        .filter(o => hit([o.name, o.partner_job, o.city, o.email, o.phone], terms(state.q)))
        .sort((a, b) => bilans.get(b.id).nb - bilans.get(a.id).nb || String(a.name).localeCompare(String(b.name), 'fr'));
      const total = (k) => tous.reduce((t, o) => t + bilans.get(o.id)[k], 0);
      const rang = (mt) => { const i = METIERS_APPORTEUR.indexOf(mt); return i < 0 ? METIERS_APPORTEUR.length - 1.5 : i; };
      const presents = [...new Set(tous.map(metierDe))].sort((a, b) => rang(a) - rang(b) || a.localeCompare(b, 'fr'));
      const tuile = (label, valeur, sous, puce) => `<div class="bd-tuile">
          <span class="bd-tuile-lbl"><i style="background:${puce}"></i>${esc(label)}</span><b>${esc(String(valeur))}</b>
          <span class="bd-tuile-sous">${esc(sous)}</span></div>`;
      const cols = '46px minmax(0, 2fr) minmax(0, 1.2fr) 70px 120px 120px 84px';
      const lignes = visibles.map((o, i) => {
        const b = bilans.get(o.id); const tel = telDe(o);
        return `<div class="bb-ligne" data-fiche="${o.id}" tabindex="0" role="button" style="animation-delay:${Math.min(i, 12) * 0.03}s">
          <span class="bb-av" style="background:${COULEUR_METIER[o.partner_job] || '#262C42'}">${esc(initiales(o.name))}</span>
          <div class="bb-txt"><b>${esc(o.name)}</b><span>${esc(o.partner_job || 'Métier non renseigné')}${o.city ? `<i>·</i>${esc(o.city)}` : ''}</span></div>
          <div class="bb-cell ap-regle-l">${esc(regleCommission(o))}</div>
          <span class="bb-nb${b.nb ? ' plein' : ''}" title="Missions apportées">${b.nb}</span>
          <span class="bb-mt${b.ca ? '' : ' vide'}" title="CA encaissé sur ses missions">${b.ca ? esc(eur(b.ca)) : '—'}</span>
          <span class="bb-mt${b.aVerser ? ' orange' : ' vide'}" title="Commission à verser">${b.aVerser ? esc(eur(b.aVerser)) : '—'}</span>
          <div class="bb-cell ap-resume">${esc([`${b.nb} mission${b.nb > 1 ? 's' : ''}`, b.ca ? `${eur(b.ca)} encaissés` : '', b.aVerser ? `${eur(b.aVerser)} à verser` : '', regleCommission(o)].filter(Boolean).join(' · '))}</div>
          <div class="bb-acts">${tel ? `<a class="bb-rond" href="tel:${esc(tel)}" title="Appeler ${esc(o.phone)}">${SVG_TEL}</a>` : ''}${o.email ? `<a class="bb-rond" href="mailto:${esc(o.email)}" title="Écrire à ${esc(o.email)}">${SVG_MAIL}</a>` : ''}</div>
        </div>`;
      }).join('') || `<div class="bb-vide">${tous.length ? 'Aucun apporteur ne correspond à ces filtres.' : 'Aucun apporteur pour l’instant : « + Apporteur » crée la première fiche.'}</div>`;

      root.innerHTML = `${ctx.styles || ''}${STYLE_APPORTEURS}
        <div class="bd ca bb ap${premierDessin ? ' bd-anim' : ''}">
          <section class="bd-bandeau">
            <i class="bd-halo bd-halo-1" aria-hidden="true"></i><i class="bd-halo bd-halo-2" aria-hidden="true"></i>
            <div class="bd-entete">
              <div><p class="bd-sur">BTP Expertise &middot; prospection</p><h1>Apporteurs d’affaires</h1></div>
              <div class="bd-cmd"><button type="button" class="ca-nouveau" id="ap-new">+ Apporteur</button></div>
            </div>
            <div class="bd-tuiles">
              ${tuile('Apporteurs', tous.length, `${tous.filter(o => bilans.get(o.id).nb).length} ont déjà envoyé un client`, '#7FE0FF')}
              ${tuile('Missions apportées', total('nb'), `dont ${total('annee')} cette année`, '#34D399')}
              ${tuile('CA encaissé', eur(total('ca')), 'sur les missions apportées', '#FFFFFF')}
              ${tuile('Commissions à verser', eur(total('aVerser')), total('prevue') ? `${eur(total('prevue'))} prévus en plus` : 'missions payées, pas encore versées', '#FFB86B')}
            </div>
          </section>
          <div class="bd-corps"><div class="card bd-carte bb-carte">
            <div class="bb-barre">
              ${searchInput('apq', state, 'Nom, métier, ville…')}
              ${presents.length > 1 ? `<div class="ap-metiers">
                <button type="button" class="ap-chip${!state.metier ? ' on' : ''}" data-metier="">Tous <em>${tous.length}</em></button>
                ${presents.map(mt => `<button type="button" class="ap-chip${state.metier === mt ? ' on' : ''}" data-metier="${esc(mt)}" style="--c:${COULEUR_METIER[mt] || '#94A3B8'}"><i></i>${esc(mt)} <em>${tous.filter(o => metierDe(o) === mt).length}</em></button>`).join('')}
              </div>` : ''}
              <span class="grow"></span>
              <span class="bb-cpt">${visibles.length} apporteur${visibles.length > 1 ? 's' : ''}</span>
            </div>
            <p class="bb-note">La commission est <b>due quand le client a payé</b> la mission (date de paiement saisie dans Facturation) ; avant, elle est seulement prévue. Elle se calcule sur le montant HT, selon la règle de chaque apporteur.</p>
            <div class="bb-liste" style="--cols:${cols}">
              <div class="bb-entetes" aria-hidden="true"><span></span><span>Apporteur</span><span>Commission</span><span class="a-c">Missions</span><span class="a-d">CA encaissé</span><span class="a-d">À verser</span><span class="a-d">Contact</span></div>
              ${lignes}
            </div>
          </div></div>
        </div>`;
      premierDessin = false;
      bindSearch(root, 'apq', state, draw);
      restoreFocus(root, state);
      root.querySelector('#ap-new').onclick = () => formulaire(null, draw);
      root.querySelectorAll('[data-metier]').forEach(b => b.onclick = () => { state.metier = b.dataset.metier; draw(); });
      root.querySelectorAll('.bb-ligne[data-fiche]').forEach(el => {
        el.onclick = (e) => { if (e.target.closest('a')) return; fiche(el.dataset.fiche, ctx, draw); };
        el.onkeydown = (e) => { if (e.key === 'Enter') fiche(el.dataset.fiche, ctx, draw); };
      });
    };
    draw();
    return { refresh: draw };
  },
};
