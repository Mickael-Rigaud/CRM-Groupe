// Vivier Experts & AMO — recrutement de l'équipe terrain de BTP Expertise.
// Même mécanique que le vivier courtiers de La Référence Courtage : cartes en
// haut, recherche, filtres rapides et avancés, tableau, fiche au clic, statut
// changeable dans la liste, journal, relances, export CSV.
//
// Ce n'est PAS la base des apporteurs d'affaires (module distinct à venir).
// Direction uniquement, côté serveur (RLS) comme ici.
import { db } from '../data/db.js';
import { scope } from '../data/scope.js';
import {
  esc, openModal, closeModal, renderForm, readForm, toast, fmtDate, fmtDateTime, isoDay, daysSince, confirm,
  csvDownload, userName, terms, hit, searchInput, bindSearch, restoreFocus, pickState, pickInit, multiPick, bindMultiPick, norm,
} from '../ui.js';
import {
  CIBLES, badgeCible, FAMILLES, FONCTIONS, FONCTION_PAR_FAMILLE, STATUTS_PRO, DEPS, DEPS_IDF, CERTS, SOURCES, STATUTS, PIPELINE, ORDRE_STATUT,
  CONTACTES, TYPES_EVENEMENT, EVENEMENTS_CONTACT, NIVEAUX, COMPETENCES, COMPETENCE_LABELS, EXPERIENCES, CRITERES,
  calculerScores, cibleSuggeree, qualifDe, TRANCHES_SCORE, TRANCHES_EXP, trancheExp, trancheScore, estimerSousScores, scorer, lotSemaine,
} from '../data/vivier-btp.js';
import { nomDep, zonesPropres, secteurDepuisZones } from '../data/zones-btp.js';
import { CARTE_DEPS } from '../data/carte-departements.js';

const T = 'btp_vivier';
const TE = 'btp_vivier_evenements';
const canSee = () => scope.isDirection;
const denied = (root) => { root.innerHTML = '<div class="card"><div class="empty">Le vivier est réservé à la direction.</div></div>'; return {}; };
const fiches = () => db.t(T);
const evenements = (id) => db.t(TE).filter(e => e.vivier_id === id).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
const nomComplet = (r) => `${r.prenom || ''} ${r.nom || ''}`.trim();
const statutPill = (k) => { const s = STATUTS[k] || STATUTS.detecte; return `<span class="pill ${s.cls}">${esc(s.label)}</span>`; };
const qualifChip = (score) => { const q = qualifDe(score); return `<span class="chip ${q.cls}" style="font-size:11px;padding:2px 7px">${esc(q.label)}</span>`; };
const scoreHtml = (v, cls = '') => `<b class="vb-score ${cls}">${v ?? '—'}</b>`;
const selectStatut = (id, actuel, small = false) => `<select class="filter-input" ${small ? 'style="padding:4px 8px;min-width:130px;font-size:12px"' : ''} data-statut="${id}" onclick="event.stopPropagation()">
  <optgroup label="Pipeline">${PIPELINE.map(k => `<option value="${k}" ${actuel === k ? 'selected' : ''}>${STATUTS[k].label}</option>`).join('')}</optgroup>
  <optgroup label="Sortie">${Object.keys(STATUTS).filter(k => STATUTS[k].fin).map(k => `<option value="${k}" ${actuel === k ? 'selected' : ''}>${STATUTS[k].label}</option>`).join('')}</optgroup></select>`;

// ---------------------------------------------------------------- Journal
async function journaliser(vivierId, type, contenu, extra = {}) {
  return db.insert(TE, { vivier_id: vivierId, type, contenu: contenu || null, auteur_id: scope.user?.id || null, ...extra });
}

// Changer le statut d'une fiche : la date, l'auteur, l'ancien et le nouveau statut
// restent dans le journal. « Recruté » propose la fiche Chargé d'affaires.
export async function changerStatut(id, nouveau, commentaire = '') {
  const r = db.byId(T, id); if (!r || r.statut === nouveau) return;
  const patch = { statut: nouveau };
  if (CONTACTES.has(nouveau) && !r.dernier_contact) patch.dernier_contact = new Date().toISOString();
  await db.update(T, id, patch);
  await journaliser(id, 'statut', commentaire, { ancien_statut: r.statut, nouveau_statut: nouveau });
  toast(`Statut : ${STATUTS[nouveau].label}`);
  if (nouveau === 'recrute' && !r.charge_affaires_id) await proposerChargeAffaires(id);
}

// Le département du vivier devient la première zone du secteur d'intervention
// (le département entier) ; « autre » ne désigne aucun lieu et ne donne rien.
function zonesDuVivier(dep) {
  if (!dep || !nomDep(dep) || dep === 'autre' || nomDep(dep) === String(dep)) return { zones: [], secteur: [] };
  const zones = zonesPropres([{ dep, mode: 'tout' }]);
  return { zones, secteur: secteurDepuisZones(zones) };
}

async function proposerChargeAffaires(id) {
  const r = db.byId(T, id);
  if (!await confirm(`Créer ${nomComplet(r)} dans Chargés d'affaires ? La fiche vivier reste, avec son historique, et garde le lien.`)) return;
  // Deux statuts seulement depuis le 08/12/2026 (Indépendant, Autre) : voir
  // `STATUTS_CHARGE` dans btp.js. La ville et le département du vivier
  // remplissent directement l'adresse et le secteur de la nouvelle fiche.
  const statut = ['independant', 'micro', 'ei', 'consultant', 'dirigeant', 'societe'].includes(r.statut_pro) ? 'Indépendant' : 'Autre';
  const notes = [r.ville ? `Secteur : ${r.ville} (${r.dep})` : '', r.metier_actuel ? `Métier : ${r.metier_actuel}` : '',
    `Profil cible : ${CIBLES[r.profil_cible]?.label} · score ${r.score_global}/100 (Expertise ${r.score_expertise}, AMO ${r.score_amo})`,
    (r.specialites || []).length ? `Spécialités : ${r.specialites.join(', ')}` : '', 'Issu du vivier Experts & AMO.'].filter(Boolean).join('\n');
  try {
    const ca = await db.insert('btp_charges_affaires', { nom: nomComplet(r), email: r.email || null, telephone: r.telephone || null, statut, notes, actif: true,
      ville: r.ville || null, ...zonesDuVivier(r.dep) });
    await db.update(T, id, { charge_affaires_id: ca.id });
    await journaliser(id, 'autre', "Fiche créée dans Chargés d'affaires.");
    toast("Chargé d'affaires créé");
  } catch (e) { toast(e.message, 'err'); }
}

// ---------------------------------------------------------------- Doublons
export function doublonsDe(v, saufId = null) {
  const tel = (s) => String(s || '').replace(/\D/g, '');
  const li = (s) => String(s || '').toLowerCase().replace(/\/+$/, '');
  return fiches().filter(x => x.id !== saufId && (
    (v.nom && norm(x.nom) === norm(v.nom) && norm(x.prenom) === norm(v.prenom))
    || (v.email && x.email && x.email.toLowerCase() === v.email.toLowerCase())
    || (tel(v.telephone) && tel(x.telephone) === tel(v.telephone))
    || (v.linkedin_url && li(x.linkedin_url) === li(v.linkedin_url))
    || (v.entreprise && v.ville && x.entreprise && norm(x.entreprise) === norm(v.entreprise) && norm(x.ville_key) === norm(v.ville_key) && norm(x.nom) === norm(v.nom))));
}
// Doublon potentiel : fusionner (ouvrir l'existant et y reporter), ignorer, ou créer quand même.
function demanderDoublon(dups) {
  return new Promise(res => {
    const m = openModal('Doublon potentiel', `<p class="muted">Une ou plusieurs fiches ressemblent à celle-ci :</p>
      <ul style="margin:8px 0 14px;padding-left:18px">${dups.map(d => `<li><b>${esc(nomComplet(d))}</b> — ${esc(d.ville || '')} · ${esc(d.metier_actuel || FAMILLES[d.famille] || '')} · ${statutPill(d.statut)}</li>`).join('')}</ul>
      <div class="form-actions"><button class="btn ghost left" data-close id="dd-ign">Ignorer</button><button class="btn ghost" id="dd-fus">Fusionner (ouvrir l'existante)</button><button class="btn" id="dd-crea">Créer quand même</button></div>`);
    m.querySelector('#dd-ign').onclick = () => res('ignorer');
    m.querySelector('#dd-fus').onclick = () => { closeModal(true); res('fusionner'); };
    m.querySelector('#dd-crea').onclick = () => { closeModal(true); res('creer'); };
  });
}

// ---------------------------------------------------------------- Formulaire
export function profilForm(existing = null, onSaved, onClose = null, defauts = {}) {
  const users = scope.users();
  const spec = [
    { key: 'prenom', label: 'Prénom', type: 'text', half: true },
    { key: 'nom', label: 'Nom', type: 'text', required: true, half: true },
    { key: 'ville', label: 'Ville / secteur', type: 'text', required: true, half: true, placeholder: 'Nice / Sophia Antipolis' },
    { key: 'dep', label: 'Département', type: 'select', options: DEPS, required: true, half: true, value: defauts.dep || '06' },
    { key: 'entreprise', label: 'Entreprise actuelle', type: 'text', half: true },
    { key: 'statut_pro', label: 'Statut professionnel', type: 'select', options: Object.entries(STATUTS_PRO), required: true, half: true, value: 'a_verifier' },
    { key: 'metier_actuel', label: 'Métier actuel (tel qu\'affiché)', type: 'text', half: true, placeholder: 'Maître d\'œuvre d\'exécution' },
    { key: 'metier_origine', label: "Métier d'origine", type: 'text', half: true, placeholder: 'Maçon, conducteur de travaux…' },
    { key: 'famille', label: 'Famille métier', type: 'select', options: Object.entries(FAMILLES), required: true, half: true, value: 'autres' },
    { key: 'fonction', label: 'Fonction dominante', type: 'select', options: Object.entries(FONCTIONS), required: true, half: true, value: 'autre' },
    { key: 'profil_cible', label: 'Profil cible BTP Expertise', type: 'select', options: Object.entries(CIBLES).map(([k, v]) => [k, v.label]), required: true, half: true, value: 'mixte', hint: 'Suggestion recalculée avec le score ; vous tranchez.' },
    { key: 'exp_years', label: "Années d'expérience bâtiment", type: 'number', half: true },
    { key: 'specialites', label: 'Spécialités (séparées par des virgules)', type: 'text', placeholder: 'fissures, humidité, rénovation lourde' },
    { key: 'parcours', label: 'Parcours (résumé)', type: 'textarea', rows: 2 },
    { key: 'email', label: 'Email', type: 'email', half: true },
    { key: 'telephone', label: 'Téléphone', type: 'tel', half: true },
    { key: 'linkedin_url', label: 'LinkedIn', type: 'url', half: true, placeholder: 'https://www.linkedin.com/in/…' },
    { key: 'site_web', label: 'Site', type: 'url', half: true },
    { key: 'source_principale', label: 'Source principale', type: 'select', options: Object.entries(SOURCES), half: true, value: 'linkedin' },
    { key: 'cert', label: 'Certitude globale', type: 'select', options: Object.entries(CERTS), required: true, half: true, value: 'a_verifier' },
    { key: 'sources', label: 'Sources (une URL par ligne)', type: 'textarea', rows: 2 },
    { key: 'responsable_id', label: 'Responsable du suivi', type: 'select', options: users.map(u => [u.id, u.full_name]), half: true, value: scope.user?.id || '' },
    { key: 'statut', label: 'Statut de suivi', type: 'select', options: Object.entries(STATUTS).map(([k, v]) => [k, v.label]), required: true, half: true, value: 'verifier' },
  ];
  const vals = existing ? { ...existing, sources: (existing.sources || []).join('\n'), specialites: (existing.specialites || []).join(', ') } : {};
  const comp = { ...(existing?.competences || {}) };
  const certd = { ...(existing?.cert_details || {}) };
  const expHtml = `<div class="field"><label>Expériences</label><div class="checks">${Object.entries(EXPERIENCES).map(([k, l]) => `<label class="check"><input type="checkbox" name="${k}" ${existing?.[k] ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</div></div>`;
  const certHtml = `<div class="field"><label>Certitude par donnée</label><div class="vb-certs">${[['metier', 'Métier'], ['statut_pro', 'Statut pro'], ['telephone', 'Téléphone'], ['email', 'Email'], ['experience', 'Expérience']].map(([k, l]) => `<label>${esc(l)} <select data-cert="${k}">${['', ...Object.keys(CERTS)].map(c => `<option value="${c}" ${(certd[k] || '') === c ? 'selected' : ''}>${c ? CERTS[c] : '—'}</option>`).join('')}</select></label>`).join('')}</div></div>`;
  const compHtml = `<div class="field"><label>Compétences techniques <span class="muted small">(— · notions · maîtrise · expert)</span></label>
    ${COMPETENCES.map(g => `<div class="vb-comp-groupe"><div class="vb-comp-titre">${esc(g.groupe)}</div><div class="vb-comp-grille">${Object.entries(g.items).map(([k, l]) => `<div class="vb-comp"><span>${esc(l)}</span><div class="vb-niv" data-comp="${k}">${NIVEAUX.map((n, i) => `<button type="button" data-n="${i}" class="${(comp[k] || 0) === i ? 'on' : ''}" title="${esc(n)}">${i || '—'}</button>`).join('')}</div></div>`).join('')}</div></div>`).join('')}</div>`;

  const m = openModal(existing ? 'Modifier la fiche' : 'Ajouter un profil', `<form class="form" id="vbf">${renderForm(spec, vals)}${expHtml}${certHtml}${compHtml}
    <div class="form-actions">${existing ? '<button type="button" class="btn ghost left" id="vb-del">Supprimer</button>' : ''}<button type="button" class="btn ghost" data-close>Annuler</button><button class="btn" type="submit">Enregistrer</button></div></form>`, { wide: true, onClose });
  const form = m.querySelector('#vbf');
  // La famille propose sa fonction dominante quand rien n'est encore choisi.
  form.querySelector('[name="famille"]').addEventListener('change', e => { const f = form.querySelector('[name="fonction"]'); if (!existing || f.value === 'autre') f.value = FONCTION_PAR_FAMILLE[e.target.value] || 'autre'; });
  form.querySelectorAll('.vb-niv').forEach(g => g.querySelectorAll('button').forEach(b => b.onclick = () => { comp[g.dataset.comp] = Number(b.dataset.n); g.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); }));
  form.onsubmit = async e => {
    e.preventDefault(); const v = readForm(form, spec);
    v.nom = v.nom.toUpperCase().trim();
    v.sources = v.sources.split(/\n+/).map(s => s.trim()).filter(Boolean);
    v.specialites = v.specialites.split(/[,;]+/).map(s => s.trim()).filter(Boolean);
    v.ville_key = v.ville.split(/\s*[\/(]/)[0].trim() || '—';
    v.responsable_id = v.responsable_id || null; v.exp_years = v.exp_years ?? null;
    for (const k of Object.keys(EXPERIENCES)) v[k] = !!form.querySelector(`input[name="${k}"]`)?.checked;
    v.competences = Object.fromEntries(Object.entries(comp).filter(([, n]) => n > 0));
    form.querySelectorAll('[data-cert]').forEach(s => { if (s.value) certd[s.dataset.cert] = s.value; else delete certd[s.dataset.cert]; });
    v.cert_details = certd;
    // Les scores suivent la fiche, sauf s'ils ont été fixés à la main.
    const scored = scorer({ ...(existing || {}), ...v });
    Object.assign(v, { scores: scored.scores, score_global: scored.score_global, score_expertise: scored.score_expertise, score_amo: scored.score_amo });
    if (!existing) {
      const dups = doublonsDe(v);
      if (dups.length) {
        const choix = await demanderDoublon(dups);
        if (choix === 'ignorer') return;
        if (choix === 'fusionner') { closeModal(true); openProfil(dups[0].id, () => onSaved?.(null)); return; }
      }
    }
    try {
      let id = existing?.id;
      if (existing) { await db.update(T, id, v); if (v.statut !== existing.statut) await journaliser(id, 'statut', 'Modifié depuis la fiche', { ancien_statut: existing.statut, nouveau_statut: v.statut }); }
      else { id = (await db.insert(T, { ...v, date_detection: isoDay(), veille_lot: lotSemaine(), scores_manuels: false })).id; await journaliser(id, 'note', 'Fiche créée à la main.'); }
      closeModal(true); toast(existing ? 'Fiche mise à jour' : 'Profil ajouté'); onSaved?.(id);
    } catch (err) { toast(err.message, 'err'); }
  };
  m.querySelector('#vb-del')?.addEventListener('click', async () => { if (!await confirm('Supprimer définitivement cette fiche et son journal ? (préférez le statut « Archivé »)')) return; await db.remove(T, existing.id); closeModal(true); toast('Fiche supprimée'); onSaved?.(null); });
}

// ---------------------------------------------------------------- Fiche
export function openProfil(id, onChange) {
  const render = () => {
    const r = db.byId(T, id); if (!r) return closeModal();
    const users = scope.users();
    const s = r.scores || {};
    const sugg = cibleSuggeree(r);
    const evts = evenements(id);
    const ca = r.charge_affaires_id ? db.byId('btp_charges_affaires', r.charge_affaires_id) : null;
    const lien = (u) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48))}${u.length > 56 ? '…' : ''}</a>` : '—';
    const cd = r.cert_details || {};
    const certOf = (k) => cd[k] ? ` <span class="pill ${cd[k] === 'certain' ? 'ok' : cd[k] === 'probable' ? 'info' : 'warn'}" style="font-size:10px">${CERTS[cd[k]]}</span>` : '';
    const retard = r.prochaine_relance && daysSince(r.prochaine_relance) > 0;
    const html = `
      <div class="vb-tete">
        <div>
          ${badgeCible(r.profil_cible)} ${qualifChip(r.score_global)} ${statutPill(r.statut)} <span class="pill">${esc(CERTS[r.cert] || '')}</span>
          ${ca ? `<span class="pill ok">Chargé d'affaires : ${esc(ca.nom)}</span>` : ''}
          <div class="muted small" style="margin-top:6px">${esc(r.metier_actuel || FAMILLES[r.famille] || '')}${r.entreprise ? ' · ' + esc(r.entreprise) : ''} · ${esc(r.ville || '')} (${esc(r.dep || '')})${r.exp_years != null ? ` · ${r.exp_years} ans` : ''}</div>
        </div>
        <div class="vb-scores3">
          <div><span>Expertise</span>${scoreHtml(r.score_expertise, 'exp')}</div>
          <div><span>AMO</span>${scoreHtml(r.score_amo, 'amo')}</div>
          <div><span>Global</span>${scoreHtml(r.score_global, 'glo')}</div>
        </div>
        <div class="toolbar"><button class="btn ghost sm" id="vb-edit">✎ Modifier</button></div>
      </div>
      <div class="detail">
        <div>
          <div class="section"><h3>Identité & contact</h3><dl>
            <dt>Email</dt><dd>${r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : '—'}${certOf('email')}</dd>
            <dt>Téléphone</dt><dd>${r.telephone ? `<a href="tel:${esc(r.telephone)}">${esc(r.telephone)}</a>` : '—'}${certOf('telephone')}</dd>
            <dt>LinkedIn</dt><dd>${lien(r.linkedin_url)}</dd>
            <dt>Site</dt><dd>${lien(r.site_web)}</dd>
            <dt>Entreprise</dt><dd>${esc(r.entreprise || '—')}</dd>
            <dt>Statut pro</dt><dd>${esc(STATUTS_PRO[r.statut_pro] || '—')}${certOf('statut_pro')}</dd>
            <dt>Source</dt><dd>${esc(SOURCES[r.source_principale] || '—')} <span class="muted small">· détecté le ${fmtDate(r.date_detection)}${r.veille_lot ? ' · ' + esc(r.veille_lot) : ''}</span></dd>
            <dt>Liens</dt><dd style="font-weight:400">${(r.sources || []).map(u => lien(u)).join('<br>') || '—'}</dd>
          </dl></div>
          <div class="section"><h3>Profil BTP</h3><dl>
            <dt>Famille</dt><dd>${esc(FAMILLES[r.famille] || '')}</dd>
            <dt>Fonction dominante</dt><dd>${esc(FONCTIONS[r.fonction] || '')}</dd>
            <dt>Métier actuel</dt><dd>${esc(r.metier_actuel || '—')}${certOf('metier')}</dd>
            <dt>Métier d'origine</dt><dd>${esc(r.metier_origine || '—')}</dd>
            <dt>Expérience</dt><dd>${r.exp_years != null ? r.exp_years + ' ans' : '—'}${certOf('experience')}</dd>
            <dt>Spécialités</dt><dd>${(r.specialites || []).map(x => `<span class="pill">${esc(x)}</span>`).join(' ') || '—'}</dd>
            <dt>Parcours</dt><dd style="font-weight:400">${esc(r.parcours || '—')}</dd>
            <dt>Expériences</dt><dd>${Object.entries(EXPERIENCES).filter(([k]) => r[k]).map(([, l]) => `<span class="pill ok">${esc(l)}</span>`).join(' ') || '—'}</dd>
          </dl></div>
          <div class="section"><h3>Compétences</h3>
            <div class="vb-comp-lecture">${Object.entries(r.competences || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<span class="pill ${n === 3 ? 'ok' : n === 2 ? 'info' : ''}">${esc(COMPETENCE_LABELS[k] || k)} <b>${n}</b></span>`).join(' ') || '<span class="muted">Aucune compétence renseignée.</span>'}</div>
          </div>
          <div class="section"><h3>Scoring <span class="muted small">${r.scores_manuels ? '· fixé à la main' : '· estimé automatiquement'}</span></h3>
            <div class="vb-crit">${CRITERES.map(c => `<label><span>${esc(c.label)}</span><input type="number" min="0" max="${c.max}" step="1" data-crit="${c.key}" value="${s[c.key] ?? 0}"><em>/${c.max}</em></label>`).join('')}</div>
            <div class="toolbar" style="margin-top:8px"><span class="muted small">Cible suggérée : ${badgeCible(sugg)}${sugg !== r.profil_cible ? ' <span class="pill warn">différente du choix</span>' : ''}</span><span class="grow"></span>
              <button class="btn ghost sm" id="vb-auto">↺ Ré-estimer</button><button class="btn sm" id="vb-score-save">Enregistrer les scores</button></div>
          </div>
        </div>
        <div>
          <div class="section"><h3>Suivi du recrutement</h3>
            <div class="field"><label>Statut</label>${selectStatut(r.id, r.statut)}</div>
            <div class="form">
              <div class="field half"><label>Prochaine action</label><input id="vb-pa" value="${esc(r.prochaine_action || '')}" placeholder="Appeler, envoyer la présentation…"></div>
              <div class="field half"><label>Date de relance ${retard ? '<span class="pill bad">en retard</span>' : ''}</label><input id="vb-rel" type="date" value="${esc(r.prochaine_relance || '')}"></div>
            </div>
            <div class="form" style="margin-top:12px">
              <div class="field half"><label>Responsable du suivi</label><select id="vb-resp"><option value="">—</option>${users.map(u => `<option value="${u.id}" ${u.id === r.responsable_id ? 'selected' : ''}>${esc(u.full_name)}</option>`).join('')}</select></div>
              <div class="field half"><label>Dernier contact</label><div class="muted" style="padding-top:8px">${r.dernier_contact ? fmtDateTime(r.dernier_contact) : '—'}</div></div>
            </div>
            <div class="field"><label>Disponibilité</label><input id="vb-dispo" value="${esc(r.disponibilite || '')}"></div>
            <div class="field"><label>Attentes</label><input id="vb-att" value="${esc(r.attentes || '')}"></div>
            <div class="field"><label>Objections</label><input id="vb-obj" value="${esc(r.objections || '')}"></div>
            <div class="field"><label>Notes</label><textarea id="vb-notes" rows="3">${esc(r.notes || '')}</textarea></div>
            <div class="form-actions"><button class="btn sm" id="vb-suivi-save">Enregistrer le suivi</button></div>
          </div>
          <div class="section"><h3>Journal</h3>
            <div class="toolbar"><select id="vb-ev-type">${Object.entries(TYPES_EVENEMENT).filter(([k]) => !['statut', 'veille'].includes(k)).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
              <input id="vb-ev-txt" class="grow" placeholder="Appel : pas de réponse, rappeler jeudi…"><button class="btn sm" id="vb-ev-add">Ajouter</button></div>
            <div class="vb-journal">${evts.map(e => `<div class="vb-ev"><div class="small muted">${fmtDateTime(e.created_at)} · ${esc(TYPES_EVENEMENT[e.type] || e.type)}${e.auteur_id ? ' · ' + esc(userName(e.auteur_id)) : ''}</div>
              <div>${e.type === 'statut' ? `${statutPill(e.ancien_statut)} → ${statutPill(e.nouveau_statut)} ` : ''}${esc(e.contenu || '')}</div></div>`).join('') || '<div class="muted small">Aucun événement.</div>'}</div>
          </div>
        </div>
      </div>`;
    const m = openModal(nomComplet(r) || 'Fiche', html, { wide: true, onClose: () => onChange?.() });
    m.querySelector('#vb-edit').onclick = () => profilForm(r, (nid) => nid ? render() : onChange?.(), render);
    m.querySelector('[data-statut]').onchange = async e => { await changerStatut(id, e.target.value); render(); };
    m.querySelector('#vb-suivi-save').onclick = async () => {
      await db.update(T, id, { prochaine_action: m.querySelector('#vb-pa').value || null, prochaine_relance: m.querySelector('#vb-rel').value || null, responsable_id: m.querySelector('#vb-resp').value || null,
        disponibilite: m.querySelector('#vb-dispo').value || null, attentes: m.querySelector('#vb-att').value || null, objections: m.querySelector('#vb-obj').value || null, notes: m.querySelector('#vb-notes').value || null });
      toast('Suivi enregistré'); render();
    };
    m.querySelector('#vb-ev-add').onclick = async () => {
      const type = m.querySelector('#vb-ev-type').value, txt = m.querySelector('#vb-ev-txt').value.trim();
      if (!txt) return toast('Décrivez l\'échange', 'err');
      await journaliser(id, type, txt);
      const patch = {}; if (EVENEMENTS_CONTACT.has(type)) { patch.dernier_contact = new Date().toISOString(); if (r.statut === 'contacter' || r.statut === 'valide') patch.statut = 'contacte'; }
      if (Object.keys(patch).length) { await db.update(T, id, patch); if (patch.statut) await journaliser(id, 'statut', 'Premier contact journalisé', { ancien_statut: r.statut, nouveau_statut: 'contacte' }); }
      render();
    };
    m.querySelector('#vb-score-save').onclick = async () => {
      const sc = {}; m.querySelectorAll('[data-crit]').forEach(i => sc[i.dataset.crit] = Number(i.value) || 0);
      const tot = calculerScores(sc);
      await db.update(T, id, { scores: sc, scores_manuels: true, ...tot }); toast(`Score global ${tot.score_global}/100`); render();
    };
    m.querySelector('#vb-auto').onclick = async () => {
      const sc = estimerSousScores(r); const tot = calculerScores(sc);
      await db.update(T, id, { scores: sc, scores_manuels: false, ...tot }); toast('Scores ré-estimés'); render();
    };
  };
  render();
}

// ---------------------------------------------------------------- Page
// ⚠ GABARIT DES AUTRES ÉCRANS BTP DEPUIS LE 08/12/2026 (« Vivier Experts & AMO »
// après la Base de données) : bandeau compact, étapes du recrutement posées DANS
// le bandeau en tuiles chiffrées, carte blanche qui le chevauche, liste en lignes.
// Le bandeau, les tuiles et les lignes reprennent les classes bd-/ca-/bb- de
// btp.js : la page `btpVivierPage` y injecte STYLE_ACCUEIL_BTP, STYLE_CHARGES_BTP
// et STYLE_BASE_BTP. Ne restent ici que les styles propres au vivier (vv-).
// Ce qui a changé : 16 compteurs, une bande de performance et trois rangées de
// filtres sont devenus 8 tuiles d'étape, une barre de recherche et un panneau de
// filtres replié ; le tableau de 14 colonnes, des lignes de 8. Les données, la
// fiche, le formulaire, le journal et l'export ne changent pas.
const ETAPES = [
  { key: 'actifs', label: 'Pipeline actif', puce: '#0BBBF6', test: r => !STATUTS[r.statut]?.fin },
  { key: 'verifier', label: 'À vérifier', puce: '#C9D6E3', test: r => ['detecte', 'verifier'].includes(r.statut) },
  { key: 'contacter', label: 'À contacter', puce: '#7FE0FF', test: r => ['valide', 'contacter'].includes(r.statut) },
  { key: 'echange', label: 'En échange', puce: '#FF8A00', test: r => ['contacte', 'rdv', 'interesse', 'qualification'].includes(r.statut) },
  { key: 'recrute', label: 'Recrutés', puce: '#34D399', test: r => r.statut === 'recrute' },
  { key: 'relance', label: 'Relances dues', puce: '#E5484D', test: r => !STATUTS[r.statut]?.fin && r.prochaine_relance && daysSince(r.prochaine_relance) >= 0 },
  { key: 'sortis', label: 'Sortis', puce: '#9AA3B2', test: r => STATUTS[r.statut]?.fin && r.statut !== 'archive' },
  { key: 'archives', label: 'Archivés', puce: '#5A6B7A', test: r => r.statut === 'archive' },
];
const SVG_TEL = '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 2.5h2.6l1.3 3.4-1.7 1.1a9.5 9.5 0 0 0 4.8 4.8l1.1-1.7 3.4 1.3V14a2 2 0 0 1-2.2 2A13 13 0 0 1 3 4.7 2 2 0 0 1 5 2.5Z"/></svg>';
const SVG_MAIL = '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="4.5" width="15" height="11" rx="2"/><path d="m3.5 6 6.5 4.8L16.5 6"/></svg>';
const initiales = (r) => `${(r.prenom || '')[0] || ''}${(r.nom || '')[0] || ''}`.toUpperCase() || '?';
const STYLE_VIVIER = `<style>
.vv .bd-bandeau { padding: 20px 28px 64px; }
.vv .bd-corps { margin-top: -40px; }
.vv-filtres { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.vv-chip { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; padding: 6px 11px; border-radius: 99px;
  font-size: 12.5px; font-weight: 700; color: #4A5868; background: #F4F6F9; transition: background .2s, color .2s, box-shadow .2s; }
.vv-chip:hover { box-shadow: inset 0 0 0 1.5px #0BBBF6; }
.vv-chip:focus-visible { outline: 2px solid #0BBBF6; outline-offset: 2px; }
.vv-chip i { font-style: normal; font-weight: 800; opacity: .7; }
.vv-chip.on { background: var(--c, #262C42); color: #fff; }
.vv-chip.on i { opacity: .85; }
.vv-plus.on { background: #262C42; color: #fff; }
.vv-panneau { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 12px 14px; padding: 14px 18px 16px; background: #F7F8FA; border-bottom: 1px solid #EEF1F5;
  animation: bd-monte .35s cubic-bezier(.2,.8,.2,1) both; }
.vv-panneau label, .vv-panneau .vv-champ { display: flex; flex-direction: column; gap: 4px; font-size: 10.5px; font-weight: 800; letter-spacing: .07em; text-transform: uppercase; color: #9AA3B2; min-width: 0; }
.vv-panneau select { width: 100%; padding: 7px 10px; border-radius: 10px; border: 1px solid var(--line-strong); background: #fff; font-size: 13px; text-transform: none; letter-spacing: 0; font-weight: 600; color: #262C42; }
.vv-panneau .vv-large { grid-column: 1 / -1; flex-direction: row; align-items: center; flex-wrap: wrap; gap: 6px; }
.vv-panneau .vv-large > span { margin-right: 4px; }
.vv-panneau .vv-chip { background: #fff; box-shadow: inset 0 0 0 1px var(--line-strong); }
.vv-panneau .vv-chip.on { background: #262C42; box-shadow: none; }
.vv-av { color: #fff; }
.vv-av.expertise { background: #0BBBF6; } .vv-av.amo { background: #FF8A00; } .vv-av.mixte { background: linear-gradient(135deg, #0BBBF6 50%, #FF8A00 50%); }
.vv-sc { display: flex; align-items: center; gap: 8px; }
.vv-sc b { min-width: 40px; height: 34px; padding: 0 8px; box-sizing: border-box; border-radius: 99px; display: inline-grid; place-items: center;
  font-family: var(--font-display); font-size: 16px; background: #EEF1F5; color: #262C42; }
.vv-sc b.haut { background: #E3F6EE; color: #0E7A55; } .vv-sc b.moyen { background: #E3F4FC; color: #00729F; } .vv-sc b.bas { background: #F4F6F9; color: #9AA3B2; }
.vv-sc span { display: flex; flex-direction: column; font-size: 11px; font-weight: 700; line-height: 1.35; color: #9AA3B2; white-space: nowrap; }
.vv-sc span em { font-style: normal; } .vv-sc .e { color: #00729F; } .vv-sc .a { color: #C2410C; }
.vv-rel { font-size: 12.5px; font-weight: 600; color: #4A5868; }
.vv-rel span { display: block; font-size: 11.5px; font-weight: 500; color: #9AA3B2; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vv-rel.retard { color: var(--red); }
.vv-perf { border-top: 1px solid #EEF1F5; }
.vv-perf summary { cursor: pointer; list-style: none; display: flex; align-items: center; gap: 10px; padding: 12px 18px; font-size: 12.5px; font-weight: 700; color: #4A5868; }
.vv-perf summary::-webkit-details-marker { display: none; }
.vv-perf summary::before { content: '▸'; color: #9AA3B2; transition: transform .2s; }
.vv-perf[open] summary::before { transform: rotate(90deg); }
.vv-perf summary em { font-style: normal; font-weight: 600; color: #9AA3B2; }
.vv-entonnoir { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 6px; padding: 0 18px 10px; }
.vv-entonnoir div { display: flex; flex-direction: column; gap: 4px; font-size: 11px; font-weight: 700; color: #9AA3B2; }
.vv-entonnoir i { display: block; height: 8px; border-radius: 99px; background: #0BBBF6; transform-origin: left; animation: ph-seg .6s cubic-bezier(.2,.8,.2,1) both; }
.vv-entonnoir b { font-family: var(--font-display); font-size: 18px; color: #262C42; }
.vv-taux { display: flex; flex-wrap: wrap; gap: 6px 18px; padding: 0 18px 16px; font-size: 12px; color: var(--muted); }
.vv-taux b { color: #262C42; }
@keyframes ph-seg { from { transform: scaleX(0); } }
.vv-carte { padding: 20px 22px 22px; }
.vv-carte-tete { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 8px; }
.vv-carte-tete h2 { margin: 0; font-family: var(--font-display); font-size: 19px; color: #262C42; }
.vv-carte-tete p { margin: 3px 0 0; font-size: 12.5px; color: #9AA3B2; }
.vv-tous { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 99px;
  font-size: 12.5px; font-weight: 700; color: #262C42; background: #F4F6F9; white-space: nowrap; transition: background .2s, color .2s; }
.vv-tous b { font-family: var(--font-display); }
.vv-tous:hover, .vv-tous:focus-visible { background: #262C42; color: #fff; }
.vv-cartes { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr) 224px; gap: 10px 22px; align-items: start; }
.vv-cartes figure { margin: 0; min-width: 0; }
.vv-idf { background: #F7F8FA; border-radius: 18px; padding: 10px 12px 6px; }
.vv-idf figcaption { font-size: 10.5px; font-weight: 800; letter-spacing: .07em; text-transform: uppercase; color: #9AA3B2; }
.vv-idf figcaption em { font-style: normal; font-weight: 600; text-transform: none; letter-spacing: 0; margin-left: 4px; }
.vv-svg { display: block; width: 100%; height: auto; overflow: visible; }
.vv-svg path { fill: #EDF0F4; stroke: #fff; stroke-width: .8; stroke-linejoin: round; cursor: pointer;
  transition: fill .25s, filter .25s; animation: vv-dep .55s cubic-bezier(.2,.8,.2,1) both; animation-delay: var(--i); }
.vv-svg path.s { fill: #CDEFFC; } .vv-svg path.n1 { fill: #8FDDFB; } .vv-svg path.n2 { fill: #3FC8F8; } .vv-svg path.n3 { fill: #0A9FD4; }
.vv-svg path:hover, .vv-svg path.vise { fill: #FF8A00; filter: drop-shadow(0 3px 6px rgba(255,138,0,.45)); }
.vv-svg path:focus { outline: none; }
.vv-bulle { pointer-events: none; animation: vv-pop .45s cubic-bezier(.3,1.6,.5,1) both; animation-delay: var(--i); }
.vv-bulle circle { fill: #262C42; stroke: #fff; stroke-width: 2; }
.vv-bulle text { fill: #fff; font: 800 11px var(--font-display, sans-serif); text-anchor: middle; }
.vv-bulle text.vv-code { fill: #262C42; font-size: 10px; paint-order: stroke; stroke: rgba(255,255,255,.9); stroke-width: 3px; }
.vv-secteurs { display: flex; flex-direction: column; gap: 12px; }
.vv-groupe { display: flex; flex-direction: column; gap: 3px; }
.vv-groupe > span { font-size: 10.5px; font-weight: 800; letter-spacing: .07em; text-transform: uppercase; color: #9AA3B2; margin: 0 0 2px 10px; }
.vv-sect { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6px 8px 6px 10px; border-radius: 10px;
  font-size: 13px; font-weight: 600; color: #4A5868; transition: background .2s, color .2s, transform .2s; animation: bd-monte .4s cubic-bezier(.2,.8,.2,1) both; animation-delay: var(--i); }
.vv-sect em { font-style: normal; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vv-sect.tete { font-weight: 800; color: #262C42; }
.vv-sect b { min-width: 26px; padding: 2px 8px; box-sizing: border-box; border-radius: 99px; text-align: center; font-family: var(--font-display); font-size: 12.5px; background: #E3F4FC; color: #00729F; }
.vv-sect b.zero { background: #F4F6F9; color: #B5BDC8; }
.vv-sect:hover, .vv-sect.vise, .vv-sect:focus-visible { background: #FFF3E5; color: #C2410C; transform: translateX(3px); }
.vv-sect:hover b, .vv-sect.vise b { background: #FF8A00; color: #fff; }
.vv-zone { display: flex; align-items: center; gap: 14px; padding: 14px 18px 4px; }
.vv-zone b { display: block; font-family: var(--font-display); font-size: 18px; color: #262C42; }
.vv-zone span { font-size: 12px; color: #9AA3B2; font-weight: 600; }
.vv-retour { all: unset; box-sizing: border-box; cursor: pointer; padding: 7px 13px; border-radius: 99px; font-size: 12.5px; font-weight: 700; color: #00729F; background: #E3F4FC; transition: background .2s, color .2s; }
.vv-retour:hover, .vv-retour:focus-visible { background: #0BBBF6; color: #fff; }
@keyframes vv-dep { from { opacity: .35; transform: translateY(6px); } }
@keyframes vv-pop { from { opacity: .35; transform: scale(.3); } }
.vv-bulle { transform-box: fill-box; transform-origin: center; }
@media screen and (max-width: 1100px) {
  .vv-cartes { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .vv-secteurs { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); }
}
@media screen and (max-width: 640px) {
  .vv-cartes { grid-template-columns: minmax(0, 1fr); }
  .vv-carte { padding: 16px 14px 18px; }
  .vv-carte-tete { flex-direction: column; }
}
@media (prefers-reduced-motion: reduce) { .vv-svg path, .vv-bulle, .vv-sect { animation: none; } }
.vv-meta { display: contents; }
@media screen and (max-width: 1100px) {
  .vv .bb-ligne { align-items: start; }
  .vv .bb-ligne > .bb-acts { grid-column: 3; grid-row: 1; flex-wrap: nowrap; }
  .vv-meta { grid-column: 2 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
  .vv-meta > .bb-txt b { display: inline; }
  .vv-meta > .bb-txt span { display: inline; margin-left: 6px; }
  .vv-meta select { max-width: 190px; }
  .vv-rel span { display: inline; margin-left: 6px; }
}
@media screen and (max-width: 640px) {
  .vv .bb-ligne > .bb-acts { grid-column: 2 / -1; grid-row: auto; justify-content: flex-start; }
  .vv .bd-bandeau { padding: 16px 16px 50px; }
  .vv .bd-corps { margin-top: -34px; }
  .vv-entonnoir { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
</style>`;

// ---------------------------------------------------------------- Carte des secteurs
// 08/12/2026 (Élodie : « je vois bien une carte de la France […] on clique sur
// une zone et ça nous ouvre une base de données avec les experts du secteur »).
// La page s'ouvre sur la carte ; un clic sur un département, ou sur une ligne de
// la colonne des secteurs, ouvre la liste réduite à ce secteur. Les chiffres
// suivent la tuile d'étape choisie dans le bandeau (pipeline actif par défaut).
// Une zone : un code de département, 'IDF' (ses quatre), 'autre' (hors secteurs du
// cabinet) ou 'tous'.
const CONNUS = new Set(DEPS.map(([d]) => d).filter(d => d !== 'autre'));
const dansZone = (z) => (r) => z === 'tous' ? true : z === 'IDF' ? DEPS_IDF.includes(r.dep) : z === 'autre' ? !CONNUS.has(r.dep) : r.dep === z;
const nomZone = (z) => z === 'tous' ? 'Tous les départements' : z === 'IDF' ? 'Île-de-France' : z === 'autre' ? 'Autres départements' : `${z} · ${nomDep(z)}`;
const SECTEURS = [
  ['Côte d’Azur', ['06', '83']],
  ['Île-de-France', ['IDF', ...DEPS_IDF]],
  ['Hauts-de-France', ['60']],
  ['Ailleurs', ['autre']],
];
const teinte = (n, sect) => n >= 6 ? 'n3' : n >= 3 ? 'n2' : n >= 1 ? 'n1' : sect ? 's' : 'n0';
function carteSvg(jeu, compte, opts = {}) {
  const { w, h, d, c } = CARTE_DEPS[jeu];
  const codes = Object.keys(d);
  const liste = opts.etiquettes || codes.filter(k => compte(k) > 0).map(k => ({ k, n: compte(k), x: c[k][0], y: c[k][1] }));
  return `<svg class="vv-svg" viewBox="-6 -6 ${w + 12} ${h + 12}" role="img" aria-label="${esc(opts.titre || 'Carte des départements')}">
    ${codes.map((k, i) => { const n = compte(k); return `<path d="${d[k]}" class="${teinte(n, CONNUS.has(k))}" data-zone="${k}" style="--i:${(i % 24) * 0.018}s"><title>${esc(`${k} · ${nomDep(k)} — ${n} profil${n > 1 ? 's' : ''}`)}</title></path>`; }).join('')}
    ${liste.map((e, i) => `<g transform="translate(${e.x} ${e.y})"><g class="vv-bulle" style="--i:${0.35 + i * 0.05}s">${e.code ? `<text class="vv-code" y="${e.n ? -15 : 4}">${esc(e.code)}</text>` : ''}${e.n ? `<circle r="${e.n > 9 ? 12 : 10.5}"/><text y="4">${e.n}</text>` : ''}</g></g>`).join('')}
  </svg>`;
}

export const vivierBtpPage = {
  title: () => 'Vivier Experts & AMO — BTP Expertise',
  // opts.styles : les feuilles bd-/ca-/bb- que btp.js fournit. Elles sont réécrites
  // à chaque dessin AVEC le bandeau, pour que .bd reste enfant direct de .esp-body :
  // c'est ce qui masque l'en-tête générique de la coquille (règle :has de btp.js).
  render(root, opts = {}) {
    if (!canSee()) return denied(root);
    const vide = () => ({ q: '', zone: null, cible: new Set(), famille: new Set(), statut: '', statutPro: '', exp: '', score: '', cert: '', resp: '', etape: 'actifs', semaine: false, plus: false, sort: 'score_global', dir: -1, focus: null });
    const state = vide();
    const pVille = pickState();
    const ORD_CIBLE = { expertise: 0, amo: 1, mixte: 2 };
    const semaine = () => { const d = new Date(); d.setDate(d.getDate() - 6); return d.toISOString(); };
    let premierDessin = true;
    const draw = () => {
      const all = fiches();
      const live = all.filter(r => r.statut !== 'archive');
      const villes = [...new Set(all.map(r => r.ville_key).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
      const villeItems = villes.map(v => ({ id: v, name: v, sub: live.filter(r => r.ville_key === v).length + ' profils' }));
      pickInit(pVille, villeItems);
      const etape = ETAPES.find(e => e.key === state.etape) || ETAPES[0];
      const qt = terms(state.q);
      // Tous les filtres sauf la cible : les compteurs des puces de cible en dépendent.
      const horsCible = all.filter(r => etape.test(r)
        && (!state.zone || dansZone(state.zone)(r)) && (!r.ville_key || pVille.sel.has(r.ville_key))
        && (!state.famille.size || state.famille.has(r.famille))
        && (!state.statut || r.statut === state.statut) && (!state.statutPro || r.statut_pro === state.statutPro)
        && (!state.exp || trancheExp(r.exp_years) === state.exp) && (!state.score || trancheScore(r.score_global) === state.score)
        && (!state.cert || r.cert === state.cert) && (!state.resp || r.responsable_id === state.resp)
        && (!state.semaine || (r.created_at || '') >= semaine())
        && hit([r.prenom, r.nom, r.ville, r.entreprise, r.metier_actuel, r.metier_origine, ...(r.specialites || []), r.telephone, r.email, r.notes, FAMILLES[r.famille]], qt));
      const rows = horsCible.filter(r => !state.cible.size || state.cible.has(r.profil_cible));
      const val = r => ({ nom: (r.nom || '') + ' ' + (r.prenom || ''), ville: r.ville || '', score_global: r.score_global ?? -1,
        ajout: r.created_at || '', statut: ORDRE_STATUT[r.statut] ?? 99, relance: r.prochaine_relance || '9999', cible: ORD_CIBLE[r.profil_cible] ?? 9 })[state.sort];
      rows.sort((a, b) => { const x = val(a), y = val(b); let c = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'fr'); if (!c) c = (b.score_global ?? 0) - (a.score_global ?? 0); return c * state.dir; });

      // Performance. Les « atteints » se lisent dans le journal : un profil recruté
      // a bien été contacté un jour, même si son statut courant ne le dit plus.
      const evs = db.t(TE);
      const aAtteint = (id, k) => { const r = db.byId(T, id); if (!r) return false; if (ORDRE_STATUT[r.statut] >= ORDRE_STATUT[k] && !STATUTS[r.statut].fin) return true; return evs.some(e => e.vivier_id === id && e.nouveau_statut === k); };
      const nbAtteint = (k) => live.filter(r => aAtteint(r.id, k)).length;
      const contactes = live.filter(r => CONTACTES.has(r.statut) || evs.some(e => e.vivier_id === r.id && (EVENEMENTS_CONTACT.has(e.type) || e.nouveau_statut === 'contacte'))).length;
      const reponses = live.filter(r => ['rdv', 'interesse', 'qualification', 'recrute', 'refuse'].includes(r.statut) || evs.some(e => e.vivier_id === r.id && ['rdv', 'interesse', 'refuse'].includes(e.nouveau_statut))).length;
      const rdv = nbAtteint('rdv'), interesses = nbAtteint('interesse'), recrutes = live.filter(r => r.statut === 'recrute').length;
      const taux = (a, b) => b ? Math.round(100 * a / b) + ' %' : '—';
      const entonnoir = [['Détectés', live.length], ['Validés', nbAtteint('valide')], ['Contactés', contactes], ['Réponses', reponses], ['RDV', rdv], ['Intéressés', interesses], ['Qualification', nbAtteint('qualification')], ['Recrutés', recrutes]];
      const maxE = Math.max(1, live.length);

      // Carte : les comptes suivent la tuile d'étape seule.
      const base = all.filter(etape.test);
      const nDep = (k) => base.filter(r => r.dep === k).length;
      const nZone = (z) => base.filter(dansZone(z)).length;
      const { c: cFr } = CARTE_DEPS.france, { c: cIdf } = CARTE_DEPS.idf;
      const etiqFr = [
        ...['06', '83', '60'].map(k => ({ code: k, n: nDep(k), x: cFr[k][0], y: cFr[k][1] })),
        { code: 'IDF', n: nZone('IDF'), x: cFr['75'][0], y: cFr['75'][1] - 4 },
        ...Object.keys(cFr).filter(k => !CONNUS.has(k) && nDep(k) > 0).map(k => ({ code: k, n: nDep(k), x: cFr[k][0], y: cFr[k][1] })),
      ];
      const etiqIdf = Object.keys(cIdf).map(k => ({ code: k, n: nDep(k), x: cIdf[k][0], y: cIdf[k][1] }));
      const carteBloc = `<div class="vv-carte">
        <div class="vv-carte-tete"><div><h2>Experts par secteur</h2><p>${esc(etape.label)} &middot; cliquez sur un département pour ouvrir sa base.</p></div>
          <button type="button" class="vv-tous" data-zone="tous">Tous les profils <b>${base.length}</b></button></div>
        <div class="vv-cartes">
          <figure class="vv-fr">${carteSvg('france', nDep, { titre: 'Carte de France des départements', etiquettes: etiqFr })}</figure>
          <figure class="vv-idf"><figcaption>Île-de-France et Oise <em>gros plan</em></figcaption>${carteSvg('idf', nDep, { titre: 'Île-de-France et Oise', etiquettes: etiqIdf })}</figure>
          <div class="vv-secteurs">${SECTEURS.map(([g, zs]) => `<div class="vv-groupe"><span>${esc(g)}</span>${zs.map((z, i) => { const n = nZone(z); return `<button type="button" class="vv-sect${z === 'IDF' ? ' tete' : ''}" data-zone="${z}" style="--i:${0.2 + i * 0.04}s"><em>${esc(z === 'IDF' ? 'Toute l’Île-de-France' : nomZone(z))}</em><b class="${n ? '' : 'zero'}">${n}</b></button>`; }).join('')}</div>`).join('')}</div>
        </div>
      </div>`;

      const opt = (arr, cur) => arr.map(([k, l]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${esc(l)}</option>`).join('');
      const chip = (f, v, label, on, extra = '') => `<button type="button" class="vv-chip${on ? ' on' : ''}" data-chip="${f}" data-v="${v}" ${extra}>${label}</button>`;
      const nbFiltres = state.famille.size + (pVille.sel.size < villeItems.length ? 1 : 0)
        + ['statut', 'statutPro', 'exp', 'score', 'cert', 'resp'].filter(k => state[k]).length + (state.semaine ? 1 : 0);
      const actifFiltre = nbFiltres || state.cible.size || state.q;
      const tete = (k, label, cls = '') => k ? `<span data-sort="${k}" class="${cls}" style="cursor:pointer">${label}${state.sort === k ? (state.dir > 0 ? ' ▲' : ' ▼') : ''}</span>` : `<span class="${cls}">${label}</span>`;
      // Dernière colonne à largeur fixe : en `auto`, une ligne à un seul bouton de contact
      // élargissait les autres colonnes et la cible ne tombait plus sous son en-tête.
      const cols = '46px minmax(0, 2.2fr) minmax(0, 1.1fr) 92px 128px 168px minmax(0, 1fr) 122px';
      const qualCls = (n) => n == null ? 'bas' : n >= 80 ? 'haut' : n >= 65 ? 'moyen' : 'bas';

      const lignes = rows.map((r, i) => {
        const retard = r.prochaine_relance && daysSince(r.prochaine_relance) > 0;
        const sous = [r.metier_actuel || FAMILLES[r.famille] || '', r.entreprise || ''].filter(Boolean).map(esc).join('<i>·</i>');
        return `<div class="bb-ligne" data-fiche="${r.id}" tabindex="0" role="button" style="animation-delay:${Math.min(i, 12) * 0.03}s">
          <span class="bb-av vv-av ${esc(r.profil_cible || 'mixte')}">${esc(initiales(r))}</span>
          <div class="bb-txt"><b>${esc(nomComplet(r))}</b><span>${sous || '<em>Métier non renseigné</em>'}</span></div>
          <div class="vv-meta">
          <div class="bb-cell bb-txt"><b>${esc(r.ville || '—')}</b><span>${esc(r.dep === 'autre' ? 'Autre' : r.dep || '')}${r.exp_years != null ? `<i>·</i>${r.exp_years} ans` : ''}</span></div>
          <div class="bb-cell">${badgeCible(r.profil_cible)}</div>
          <div class="bb-cell vv-sc" title="Score global, puis Expertise et AMO"><b class="${qualCls(r.score_global)}">${r.score_global ?? '—'}</b><span><em class="e">Exp ${r.score_expertise ?? '—'}</em><em class="a">AMO ${r.score_amo ?? '—'}</em></span></div>
          ${selectStatut(r.id, r.statut, true)}
          <div class="bb-cell vv-rel${retard ? ' retard' : ''}">${r.prochaine_relance ? esc(fmtDate(r.prochaine_relance)) : '<span>Pas de relance</span>'}${r.prochaine_action ? `<span>${esc(r.prochaine_action)}</span>` : ''}</div>
          </div>
          <div class="bb-acts">${r.telephone ? `<a class="bb-rond" href="tel:${esc(r.telephone)}" title="Appeler ${esc(r.telephone)}">${SVG_TEL}</a>` : ''}${r.email ? `<a class="bb-rond" href="mailto:${esc(r.email)}" title="Écrire à ${esc(r.email)}">${SVG_MAIL}</a>` : ''}${r.linkedin_url ? `<a class="bb-rond" href="${esc(r.linkedin_url)}" target="_blank" rel="noopener" title="Profil LinkedIn" style="font-weight:800;font-size:12.5px">in</a>` : ''}${!r.telephone && !r.email && !r.linkedin_url ? '<span class="bb-rond mort" title="Aucun moyen de contact">—</span>' : ''}</div>
        </div>`;
      }).join('') || `<div class="bb-vide">${state.zone && !horsCible.length && !state.q ? `Aucun profil dans ce secteur pour l’instant.${CONNUS.has(state.zone) ? ' « + Profil » l’y range directement.' : ''}` : 'Aucun profil ne correspond à ces filtres.'}</div>`;

      root.innerHTML = `${opts.styles || ''}${STYLE_VIVIER}
        <div class="bd ca bb vv${premierDessin ? ' bd-anim' : ''}">
          <section class="bd-bandeau">
            <i class="bd-halo bd-halo-1" aria-hidden="true"></i><i class="bd-halo bd-halo-2" aria-hidden="true"></i>
            <div class="bd-entete">
              <div>
                <p class="bd-sur">BTP Expertise &middot; recrutement</p>
                <h1>Vivier Experts &amp; AMO</h1>
              </div>
              <div class="bd-cmd"><span class="bd-date">${esc(new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</span>
                <button type="button" class="ca-nouveau" id="vb-new">+ Profil</button></div>
            </div>
            <div class="bb-onglets">${ETAPES.map(e => `<button type="button" class="bb-onglet${state.etape === e.key ? ' on' : ''}" data-etape="${e.key}"
              aria-pressed="${state.etape === e.key}" style="--p:${e.puce}">
              <span class="bb-onglet-nom"><i></i>${esc(e.label)}</span><b>${all.filter(e.test).length}</b>
            </button>`).join('')}</div>
          </section>

          <div class="bd-corps">
            <div class="card bd-carte bb-carte">
              ${!state.zone ? carteBloc : `<div class="vv-zone">
                <button type="button" class="vv-retour" data-zone="">&larr; Carte</button>
                <div><b>${esc(nomZone(state.zone))}</b><span>${rows.length} profil${rows.length > 1 ? 's' : ''} &middot; ${esc(etape.label)}</span></div>
              </div>
              <div class="bb-barre">
                ${searchInput('vbq', state, 'Nom, ville, métier, spécialité, téléphone…')}
                <div class="vv-filtres">${Object.entries(CIBLES).map(([k, c]) => chip('cible', k, `${esc(c.label)} <i>${horsCible.filter(r => r.profil_cible === k).length}</i>`, state.cible.has(k), `style="--c:${k === 'mixte' ? '#3F4A56' : c.couleur}"`)).join('')}
                  <button type="button" class="vv-chip vv-plus${state.plus ? ' on' : ''}" id="vb-plus" aria-expanded="${state.plus}">Filtres${nbFiltres ? ` <i>${nbFiltres}</i>` : ''}</button></div>
                <span class="grow"></span>
                <span class="bb-cpt">${rows.length} profil${rows.length > 1 ? 's' : ''}</span>
                ${actifFiltre ? '<button class="btn ghost sm" id="vb-reset">Réinitialiser</button>' : ''}
                <button class="btn ghost sm" id="vb-export">Export CSV</button>
              </div>
              ${state.plus ? `<div class="vv-panneau">
                <div class="vv-large"><span class="vv-lbl">Métier</span>${[['moe', 'MOE'], ['moex', 'MOEX'], ['inspecteurs', 'Inspecteurs'], ['experts', 'Experts'], ['artisans', 'Artisans'], ['conduite', 'Conducteurs']].map(([k, l]) => chip('famille', k, l, state.famille.has(k))).join('')}
                  ${[...state.famille].filter(k => !['moe', 'moex', 'inspecteurs', 'experts', 'artisans', 'conduite'].includes(k)).map(k => chip('famille', k, esc(FAMILLES[k] || k), true)).join('')}
                  <select id="vb-famille" style="max-width:200px"><option value="">Autre famille…</option>${opt(Object.entries(FAMILLES), '')}</select></div>
                <div class="vv-champ">Villes${multiPick('vb-ville', villeItems, pVille, { noun: 'ville', nounPlural: 'villes', allLabel: 'Toutes les villes' })}</div>
                <label>Statut précis<select id="vb-statut"><option value="">Tous</option>${opt(Object.entries(STATUTS).map(([k, v]) => [k, v.label]), state.statut)}</select></label>
                <label>Statut professionnel<select id="vb-statutpro"><option value="">Tous</option>${opt(Object.entries(STATUTS_PRO), state.statutPro)}</select></label>
                <label>Expérience<select id="vb-exp"><option value="">Toute</option>${opt(TRANCHES_EXP, state.exp)}</select></label>
                <label>Score global<select id="vb-scoref"><option value="">Tous</option>${opt(TRANCHES_SCORE, state.score)}</select></label>
                <label>Certitude<select id="vb-cert"><option value="">Toute</option>${opt(Object.entries(CERTS), state.cert)}</select></label>
                <label>Responsable<select id="vb-resp"><option value="">Tous</option>${opt(scope.users().map(u => [u.id, u.full_name]), state.resp)}</select></label>
                <div class="vv-large">${chip('semaine', '1', 'Ajoutés cette semaine', state.semaine)}</div>
              </div>` : ''}
              <div class="bb-liste" style="--cols:${cols}">
                <div class="bb-entetes" aria-hidden="true">${tete(null, '')}${tete('nom', 'Profil')}${tete('ville', 'Secteur')}${tete('cible', 'Cible')}${tete('score_global', 'Score')}${tete('statut', 'Suivi')}${tete('relance', 'Relance')}${tete(null, 'Contact', 'a-d')}</div>
                ${lignes}
              </div>`}
              <details class="vv-perf"${state.perf ? ' open' : ''}>
                <summary>Performance du recrutement <em>Détecté → recruté ${taux(recrutes, live.length)}</em></summary>
                <div class="vv-entonnoir">${entonnoir.map(([l, n]) => `<div><b>${n}</b><i style="width:${Math.max(4, Math.round(100 * n / maxE))}%"></i>${esc(l)}</div>`).join('')}</div>
                <div class="vv-taux"><span>Contact → réponse <b>${taux(reponses, contactes)}</b></span><span>Contact → RDV <b>${taux(rdv, contactes)}</b></span><span>RDV → intéressé <b>${taux(interesses, rdv)}</b></span><span>Intéressé → recruté <b>${taux(recrutes, interesses)}</b></span></div>
              </details>
            </div>
          </div>
        </div>`;
      premierDessin = false;

      if (state.zone) bindSearch(root, 'vbq', state, draw);
      if (state.plus) bindMultiPick(root, 'vb-ville', villeItems, pVille, draw, state);
      restoreFocus(root, state);
      const sel = (id, key) => { const el = root.querySelector(id); if (el) el.onchange = e => { state[key] = e.target.value; draw(); }; };
      sel('#vb-statut', 'statut'); sel('#vb-statutpro', 'statutPro'); sel('#vb-exp', 'exp'); sel('#vb-scoref', 'score'); sel('#vb-cert', 'cert'); sel('#vb-resp', 'resp');
      root.querySelector('#vb-famille')?.addEventListener('change', e => { if (e.target.value) state.famille.add(e.target.value); draw(); });
      root.querySelectorAll('[data-etape]').forEach(b => b.onclick = () => { state.etape = b.dataset.etape; draw(); });
      root.querySelectorAll('[data-zone]').forEach(b => b.addEventListener('click', () => { state.zone = b.dataset.zone || null; draw(); root.querySelector('.bb-carte')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }));
      // Survol croisé : une ligne de secteur allume ses départements, un département sa ligne.
      const allumer = (z, on) => {
        root.querySelectorAll('.vv-svg path').forEach(p => p.classList.toggle('vise', !!(on && dansZone(z)({ dep: p.dataset.zone }))));
        root.querySelectorAll('.vv-sect').forEach(b => b.classList.toggle('vise', !!(on && (b.dataset.zone === z || (b.dataset.zone === 'IDF' && DEPS_IDF.includes(z))))));
      };
      root.querySelectorAll('.vv-sect, .vv-svg path').forEach(el => { el.addEventListener('mouseenter', () => allumer(el.dataset.zone, true)); el.addEventListener('mouseleave', () => allumer(el.dataset.zone, false)); });
      root.querySelector('#vb-plus')?.addEventListener('click', () => { state.plus = !state.plus; draw(); });
      const perf = root.querySelector('.vv-perf'); if (perf) perf.ontoggle = (e) => { state.perf = e.target.open; };
      root.querySelectorAll('[data-chip]').forEach(b => b.onclick = () => {
        const f = b.dataset.chip, v = b.dataset.v;
        if (state[f] instanceof Set) { state[f].has(v) ? state[f].delete(v) : state[f].add(v); }
        else if (f === 'semaine') { state.semaine = !state.semaine; if (state.semaine) { state.sort = 'ajout'; state.dir = -1; } }
        draw();
      });
      root.querySelectorAll('[data-sort]').forEach(t => t.onclick = () => { if (state.sort === t.dataset.sort) state.dir *= -1; else { state.sort = t.dataset.sort; state.dir = ['nom', 'ville', 'statut', 'relance', 'cible'].includes(t.dataset.sort) ? 1 : -1; } draw(); });
      root.querySelector('#vb-reset')?.addEventListener('click', () => { const garde = { etape: state.etape, plus: state.plus, zone: state.zone }; Object.assign(state, vide(), garde); pVille.sel = null; pVille.q = ''; draw(); });
      root.querySelector('#vb-new').onclick = () => profilForm(null, (id) => { draw(); if (id) openProfil(id, draw); }, null, { dep: CONNUS.has(state.zone) ? state.zone : undefined });
      const exp = root.querySelector('#vb-export'); if (exp) exp.onclick = () => csvDownload('vivier-experts-amo.csv', rows.map(r => ({
        nom: r.nom, prenom: r.prenom, ville: r.ville, departement: r.dep, metier: r.metier_actuel, famille: FAMILLES[r.famille], fonction_dominante: FONCTIONS[r.fonction], entreprise: r.entreprise,
        profil_cible: CIBLES[r.profil_cible]?.label, specialites: (r.specialites || []).join(' ; '), experience_ans: r.exp_years, statut_professionnel: STATUTS_PRO[r.statut_pro], email: r.email, telephone: r.telephone,
        linkedin: r.linkedin_url, site: r.site_web, score_expertise: r.score_expertise, score_amo: r.score_amo, score_global: r.score_global, qualification: qualifDe(r.score_global)?.label, certitude: CERTS[r.cert], statut_suivi: STATUTS[r.statut]?.label,
        source: SOURCES[r.source_principale], sources: (r.sources || []).join(' ; '), date_ajout: r.date_detection, dernier_contact: r.dernier_contact, prochaine_action: r.prochaine_action, prochaine_relance: r.prochaine_relance, responsable: r.responsable_id ? userName(r.responsable_id) : '',
      })));
      // La ligne ouvre la fiche, sauf si l'on vise le sélecteur de suivi ou un lien de contact.
      root.querySelectorAll('[data-fiche]').forEach(l => {
        l.onclick = (e) => { if (e.target.closest('select, a')) return; openProfil(l.dataset.fiche, draw); };
        l.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === l) { e.preventDefault(); openProfil(l.dataset.fiche, draw); } };
      });
      root.querySelectorAll('[data-statut]').forEach(s => { s.onclick = (e) => e.stopPropagation(); s.onchange = async () => { await changerStatut(s.dataset.statut, s.value); draw(); }; });
    };
    draw();
    return { refresh: draw };
  },
};
