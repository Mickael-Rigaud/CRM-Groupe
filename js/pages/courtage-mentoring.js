// Mentoring — La Référence Courtage (30/11/2026).
//
// Mickael : « je voudrais rajouter un écran "Mentoring" pour y mettre toutes les
// demandes de candidatures directes ou qui viennent du site internet. je voudrais
// retrouver un classement des membres du réseau par rapport au pourcentage du
// niveau de rémunération ».
//
// L'écran porte DEUX choses, et elles ne se mélangent pas :
//
//   1. LES CANDIDATURES — les courtiers qui demandent à rejoindre. Entrant.
//   2. LE RÉSEAU — ceux qui y sont déjà, classés par le pourcentage qu'ils
//      rapportent. C'est le barème de parrainage de Pretto Galaxie.
//
// ⚠ CE N'EST PAS LE VIVIER COURTIERS, ET L'ONGLET D'À CÔTÉ LE RESTE. Le vivier
// porte 742 profils trouvés au Sirene et à l'ORIAS, que personne n'a encore
// appelés (vérifié le 30/11/2026 : les 742 sont en « À contacter »). C'est de la
// prospection SORTANTE. Une candidature est le contraire : quelqu'un se présente.
// Verser les trois demandes dans les sept cents noms les aurait noyées. Le pont
// existe quand même, dans le seul sens utile : « ○ Candidature » sur une fiche du
// vivier crée la candidature et retient d'où elle vient.
//
// ⚠ LE BARÈME EST ÉCRIT ICI ET NULLE PART AILLEURS. Il est publié par Pretto
// Galaxie et repris sur lareferencecourtage.fr/nous-rejoindre ; il ne se saisit
// pas, il ne se discute pas dossier par dossier, et le mettre en base aurait
// donné deux versions du même chiffre. S'il change, il change à cet endroit —
// avec la date de la vérification, comme ci-dessous.
import { db } from '../data/db.js';
import { scope } from '../data/scope.js';
import {
  esc, eur, fmtDate, fmtDateTime, isoDay, openModal, closeModal, renderForm, readForm,
  toast, confirm, csvDownload, terms, hit, searchInput, bindSearch, restoreFocus,
} from '../ui.js';
import { poserEspace } from './espace.js';
import { cadreCourtage, guardCourtage } from './courtage.js';

// ---------------------------------------------------------------- Le barème
// Relevé le 30/11/2026 sur lareferencecourtage.fr/nous-rejoindre, qui reprend
// les conditions publiées par Pretto Galaxie (pretto.fr/galaxie).
export const BAREME = [
  { niveau: 1, taux: 5, quoi: 'Vos filleuls directs' },
  { niveau: 2, taux: 4, quoi: 'Leurs filleuls' },
  { niveau: 3, taux: 2, quoi: 'Le niveau suivant' },
  { niveau: 4, taux: 1, quoi: 'Le niveau suivant' },
  { niveau: 5, taux: 0.5, quoi: 'Le niveau suivant' },
];
// « + 1 % à vie en plus, seulement pour les courtiers que vous avez fait venir
// vous-même ». Ceux-là sont forcément des filleuls DIRECTS : au-delà du niveau 1,
// ce 1 % revient au mentor du membre et non à Mickael.
const BONUS_PARRAINAGE = 1;
const PROFOND_MAX = BAREME.length;
const tauxNiveau = (n) => BAREME.find(b => b.niveau === n)?.taux ?? 0;

// Le taux qui s'applique à un membre, bonus de parrainage compris.
export const tauxDe = (m, niveau) => tauxNiveau(niveau)
  + (niveau === 1 && m.parrainage_direct ? BONUS_PARRAINAGE : 0);

// ⚠ LE PROFIL PEUT ÊTRE INCONNU, ET C'EST LE CAS LE PLUS COURANT. Une
// candidature venue du site arrive par le formulaire de rendez-vous, qui demande
// un créneau, un nom et un message — jamais le parcours professionnel. Un défaut
// à « Courtier confirmé » l'aurait affirmé à la place du candidat, dans la liste
// comme sur sa fiche. Vide se dit, et se dit à part.
const PROFILS = {
  confirme: { label: 'Courtier confirmé', c: '#0A6F86' },
  reconversion: { label: 'En reconversion', c: '#C4640F' },
  autre: { label: 'Autre profil', c: '#8CA2B3' },
};
const PROFIL_INCONNU = { label: 'Profil à qualifier', c: '#B8C4CE' };
const profilDe = (c) => PROFILS[c.profil] || PROFIL_INCONNU;
const SOURCES = {
  site: { label: 'Site internet', aide: 'formulaire ou rendez-vous pris sur lareferencecourtage.fr' },
  direct: { label: 'Candidature directe', aide: 'appel, message, rencontre' },
  recommandation: { label: 'Recommandation', aide: 'présenté par quelqu’un' },
  vivier: { label: 'Vivier courtiers', aide: 'profil que nous avions repéré' },
  reseau: { label: 'Réseau Pretto Galaxie', aide: 'adressé par le réseau' },
};
// Les quatre étapes de la page « Nous rejoindre », l'arrivée devant et la sortie
// derrière. Reprises mot pour mot : le candidat a lu celles-là.
const ETAPES = {
  recue: { label: 'Demande reçue', aide: 'à rappeler', cls: 'warn' },
  echange: { label: 'Premier échange', aide: '30 min en visio', cls: 'info' },
  situation: { label: 'Mise en situation', aide: 'un dossier réel, regardé ensemble', cls: 'info' },
  proposition: { label: 'Proposition', aide: 'conditions et calendrier, écrits', cls: 'info' },
  demarrage: { label: 'Démarrage', aide: 'accès ouverts, premiers dossiers', cls: 'ok' },
  ecartee: { label: 'Écartée', aide: 'sans suite', cls: 'bad' },
};
const ORDRE_ETAPES = ['recue', 'echange', 'situation', 'proposition', 'demarrage', 'ecartee'];
const EN_COURS = ['recue', 'echange', 'situation', 'proposition'];

// La valeur du choix « filleul direct » dans le formulaire d'un membre. Voir le
// commentaire de `choixParrain` : elle existe parce que `renderForm` réserve la
// valeur vide à son option « — ».
const MOI = '__moi';

const candidatures = () => db.t('courtage_candidatures');
const membres = () => db.t('courtage_membres');
const nomDe = (r) => `${r.prenom || ''} ${r.nom || ''}`.trim() || '—';

// ---------------------------------------------------------------- Les niveaux
// Le niveau d'un membre est sa PROFONDEUR depuis Mickael, calculée en descendant
// l'arbre des parrains — jamais lue dans une colonne, qui aurait menti dès qu'un
// maillon change.
//
// ⚠ ET LA DESCENTE EST BORNÉE. Une chaîne de parrains peut boucler (A parrain de
// B, B parrain de A) : la base refuse qu'un membre soit son propre parrain, mais
// pas une boucle de deux maillons. Ce qui n'est atteint depuis aucune racine
// reçoit `niveau: null`, et l'écran le dit au lieu de tourner sans fin.
export function niveauxDe(liste) {
  const parNiveau = new Map();
  const enfants = new Map();
  liste.forEach(m => {
    const p = m.parrain_id || '';
    if (!enfants.has(p)) enfants.set(p, []);
    enfants.get(p).push(m);
  });
  let rang = (enfants.get('') || []).slice();
  let niveau = 1;
  const vus = new Set();
  while (rang.length && niveau <= PROFOND_MAX + 3) {
    const suivant = [];
    rang.forEach(m => {
      if (vus.has(m.id)) return;
      vus.add(m.id);
      parNiveau.set(m.id, niveau);
      (enfants.get(m.id) || []).forEach(e => suivant.push(e));
    });
    rang = suivant;
    niveau += 1;
  }
  return liste.map(m => ({
    ...m,
    niveau: parNiveau.get(m.id) ?? null,
    taux: parNiveau.has(m.id) ? tauxDe(m, parNiveau.get(m.id)) : 0,
  }));
}

// Ce qu'un membre rapporte sur l'année. `null` quand sa production est inconnue :
// zéro aurait fait baisser un total sans rien dire.
const rapporteDe = (m) => (m.production_annuelle == null || m.production_annuelle === ''
  ? null
  : Number(m.production_annuelle) * m.taux / 100);

// Tous les descendants d'un membre, pour interdire de le rattacher à l'un d'eux.
const descendantsDe = (id, liste) => {
  const out = new Set();
  let rang = liste.filter(m => m.parrain_id === id).map(m => m.id);
  let garde = 0;
  while (rang.length && garde++ < 50) {
    rang.forEach(x => out.add(x));
    rang = liste.filter(m => rang.includes(m.parrain_id)).map(m => m.id).filter(x => !out.has(x));
  }
  return out;
};

// ---------------------------------------------------------------- Candidatures
export function candidatureForm(existing = null, onSaved, prefill = {}) {
  const spec = [
    { key: 'prenom', label: 'Prénom', type: 'text', half: true },
    { key: 'nom', label: 'Nom', type: 'text', required: true, half: true },
    { key: 'ville', label: 'Ville / secteur', type: 'text', half: true, placeholder: 'Nice / Antibes' },
    { key: 'dep', label: 'Département', type: 'text', half: true, placeholder: '06' },
    { key: 'telephone', label: 'Téléphone', type: 'tel', half: true },
    { key: 'email', label: 'Email', type: 'email', half: true },
    { key: 'profil', label: 'Profil', type: 'select', options: Object.entries(PROFILS).map(([k, v]) => [k, v.label]), half: true, hint: 'Laisser vide tant qu’on ne le sait pas' },
    { key: 'source', label: "D'où vient la demande", type: 'select', options: Object.entries(SOURCES).map(([k, v]) => [k, v.label]), half: true, value: 'direct' },
    { key: 'source_detail', label: 'Précision sur la provenance', type: 'text', placeholder: 'Qui l’a présenté, quelle page, quel message…' },
    { key: 'reseau_actuel', label: 'Réseau / entreprise actuelle', type: 'text', half: true, placeholder: 'Meilleurtaux, en banque, indépendant…' },
    { key: 'exp_years', label: 'Ancienneté dans le financement (années)', type: 'number', half: true },
    { key: 'orias', label: 'N° ORIAS', type: 'text', half: true },
    { key: 'production_actuelle', label: 'Production annuelle déclarée (€ HT)', type: 'number', half: true, hint: 'Ce qu’il dit produire aujourd’hui — déclaratif' },
    { key: 'rdv_at', label: 'Premier échange prévu le', type: 'datetime-local', half: true },
    { key: 'etape', label: 'Où en est la candidature', type: 'select', options: ORDRE_ETAPES.map(k => [k, ETAPES[k].label]), half: true, value: 'recue' },
    { key: 'message', label: 'Son message', type: 'textarea', rows: 3, hint: 'Ce qu’il a écrit ou dit en se présentant' },
    { key: 'notes', label: 'Notes internes', type: 'textarea', rows: 2 },
  ];
  const vals = existing
    ? { ...existing, rdv_at: existing.rdv_at ? String(existing.rdv_at).slice(0, 16) : '' }
    : { source: 'direct', etape: 'recue', ...prefill };
  const m = openModal(existing ? 'Modifier la candidature' : 'Nouvelle candidature', `
    <form class="form" id="mtgf">${renderForm(spec, vals)}
      <div class="form-actions">
        ${existing ? '<button type="button" class="btn ghost left" id="mtg-del">Supprimer</button>' : ''}
        <button type="button" class="btn ghost" data-close>Annuler</button>
        <button class="btn" type="submit">Enregistrer</button>
      </div></form>`, { wide: true });
  const form = m.querySelector('#mtgf');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = readForm(form, spec);
    v.nom = (v.nom || '').toUpperCase();
    // ⚠ VIDE DOIT REPARTIR EN `null` ET NON EN CHAÎNE VIDE : la contrainte de
    // la base n'accepte que les trois profils connus ou l'absence de profil.
    v.profil = v.profil || null;
    v.rdv_at = v.rdv_at ? new Date(v.rdv_at).toISOString() : null;
    if (v.production_actuelle === '' || v.production_actuelle == null) v.production_actuelle = null;
    if (v.exp_years === '' || v.exp_years == null) v.exp_years = null;
    try {
      let id = existing?.id;
      if (existing) {
        // ⚠ LA DATE DE CHANGEMENT D'ÉTAPE NE BOUGE QUE SI L'ÉTAPE BOUGE : la
        // remettre à chaque enregistrement aurait fait passer pour fraîche une
        // candidature dont on vient seulement de corriger le téléphone.
        if (v.etape !== existing.etape) v.etape_changee_le = new Date().toISOString();
        await db.update('courtage_candidatures', id, v);
      } else {
        id = (await db.insert('courtage_candidatures', {
          ...v, ...(prefill.broker_id ? { broker_id: prefill.broker_id } : {}),
          recue_le: new Date().toISOString(), etape_changee_le: new Date().toISOString(), archive: false,
        })).id;
      }
      closeModal(true);
      toast(existing ? 'Candidature mise à jour' : 'Candidature enregistrée');
      onSaved?.(id);
    } catch (err) { toast(err.message, 'err'); }
  };
  m.querySelector('#mtg-del')?.addEventListener('click', async () => {
    if (!await confirm('Supprimer définitivement cette candidature ?')) return;
    await db.remove('courtage_candidatures', existing.id);
    closeModal(true); toast('Candidature supprimée'); onSaved?.(null);
  });
}

export function openCandidature(id, onChange) {
  const render = () => {
    const r = db.byId('courtage_candidatures', id);
    if (!r) return closeModal();
    const p = profilDe(r);
    const e = ETAPES[r.etape] || ETAPES.recue;
    const s = SOURCES[r.source] || SOURCES.direct;
    const lie = membres().find(x => x.candidature_id === r.id);
    const brok = r.broker_id ? db.byId('broker_profiles', r.broker_id) : null;
    const m = openModal(nomDe(r), `
      <div class="mtg-fiche-tete">
        <div>
          <span class="badge" style="--c:${p.c}">${esc(p.label)}</span>
          <span class="pill ${e.cls}">${esc(e.label)}</span>
          ${r.archive ? '<span class="pill bad">Archivée</span>' : ''}
          <div class="muted small" style="margin-top:4px">
            ${esc(s.label)}${r.source_detail ? ' · ' + esc(r.source_detail) : ''}
            ${brok ? ` · <span title="Profil du vivier courtiers">repéré dans le vivier</span>` : ''}
          </div>
        </div>
        <div class="toolbar">
          <button class="btn ghost sm" id="mtg-edit">✎ Modifier</button>
          ${lie ? '' : '<button class="btn sm" id="mtg-recrute">✓ Devient membre</button>'}
          <button class="btn ghost sm" id="mtg-arch">${r.archive ? '↺ Restaurer' : '⌫ Archiver'}</button>
        </div>
      </div>
      ${r.message ? `<div class="cts-message"><h4>Son message</h4><p>${esc(r.message)}</p></div>` : ''}
      <div class="detail"><div>
      <div class="section"><h3>La personne</h3><dl>
        <dt>Téléphone</dt><dd>${r.telephone ? `<a href="tel:${esc(r.telephone)}">${esc(r.telephone)}</a>` : '—'}</dd>
        <dt>Email</dt><dd>${r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : '—'}</dd>
        <dt>Où il exerce</dt><dd>${esc(r.ville || '—')}${r.dep ? ` (${esc(r.dep)})` : ''}</dd>
        <dt>Réseau actuel</dt><dd>${esc(r.reseau_actuel || '—')}</dd>
        <dt>Ancienneté</dt><dd>${r.exp_years != null ? `${r.exp_years} an${r.exp_years > 1 ? 's' : ''}` : '—'}</dd>
        <dt>ORIAS</dt><dd>${esc(r.orias || '—')}</dd>
        <dt>Production déclarée</dt><dd>${r.production_actuelle != null
          ? `${eur(r.production_actuelle)} HT par an <span class="muted small">(déclaratif)</span>` : '—'}</dd>
      </dl></div>
      </div><div>
      <div class="section"><h3>Le suivi</h3><dl>
        <dt>Demande reçue le</dt><dd>${fmtDate(r.recue_le)}</dd>
        <dt>Étape depuis</dt><dd>${fmtDate(r.etape_changee_le)} <span class="muted small">— ${esc(e.aide)}</span></dd>
        <dt>Premier échange</dt><dd>${r.rdv_at ? fmtDateTime(r.rdv_at) : '—'}</dd>
        <dt>Membre du réseau</dt><dd>${lie
          ? `${esc(nomDe(lie))} <span class="muted small">— dans le classement</span>`
          : '<span class="muted">pas encore</span>'}</dd>
      </dl></div>
      ${r.notes ? `<div class="section"><h3>Notes</h3><p style="white-space:pre-wrap;font-size:13px">${esc(r.notes)}</p></div>` : ''}
      </div></div>
      <div class="form-actions"><button type="button" class="btn ghost" data-close>Fermer</button></div>`, { wide: true });
    m.querySelector('#mtg-edit').onclick = () => candidatureForm(r, () => { onChange?.(); render(); });
    m.querySelector('#mtg-arch').onclick = async () => {
      await db.update('courtage_candidatures', id, { archive: !r.archive });
      toast(r.archive ? 'Candidature restaurée' : 'Candidature archivée');
      onChange?.(); render();
    };
    m.querySelector('#mtg-recrute')?.addEventListener('click', () => {
      // ⚠ L'ÉTAPE SUIT, ET DANS LE MÊME GESTE. Sans cela la candidature restait
      // « Demande reçue » alors que la personne était déjà dans le réseau : le
      // compteur « À rappeler » de l'en-tête comptait un courtier à rappeler
      // qui venait de démarrer. Deux écrans du même écran qui se contredisent.
      membreForm(null, async (idMembre) => {
        if (idMembre && r.etape !== 'demarrage') {
          await db.update('courtage_candidatures', r.id, {
            etape: 'demarrage', etape_changee_le: new Date().toISOString(),
          });
        }
        onChange?.(); render();
      }, {
        prenom: r.prenom, nom: r.nom, ville: r.ville, dep: r.dep,
        email: r.email, telephone: r.telephone,
        production_annuelle: r.production_actuelle,
        entre_le: isoDay(), candidature_id: r.id,
        // Une candidature venue d'ailleurs que du vivier, c'est quelqu'un que
        // Mickael a fait venir : le « + 1 % » s'applique. Repérée dans le
        // vivier, elle vient de lui aussi. Adressée par le réseau, non.
        parrainage_direct: r.source !== 'reseau',
      });
    });
  };
  render();
}

// ---------------------------------------------------------------- Membres du réseau
export function membreForm(existing = null, onSaved, prefill = {}) {
  const tous = membres();
  const interdits = existing ? descendantsDe(existing.id, tous) : new Set();
  // ⚠ PAS D'OPTION À VALEUR VIDE ICI : `renderForm` en pose déjà une (« — ») en
  // tête de tout `select`. Une seconde, vide elle aussi, aurait été recouverte
  // par la première — le choix « filleul direct » n'aurait jamais pu s'afficher.
  // `MOI` est donc une valeur à elle, ramenée à `null` à l'enregistrement, où
  // elle rejoint le « — » natif : les deux disent la même chose.
  const choixParrain = [[MOI, 'Vous, Mickael — filleul direct (niveau 1)']].concat(
    tous
      .filter(m => m.id !== existing?.id && !interdits.has(m.id))
      .sort((a, b) => nomDe(a).localeCompare(nomDe(b), 'fr'))
      .map(m => [m.id, nomDe(m)]),
  );
  const spec = [
    { key: 'prenom', label: 'Prénom', type: 'text', half: true },
    { key: 'nom', label: 'Nom', type: 'text', required: true, half: true },
    { key: 'ville', label: 'Ville / secteur', type: 'text', half: true },
    { key: 'dep', label: 'Département', type: 'text', half: true, placeholder: '06' },
    { key: 'telephone', label: 'Téléphone', type: 'tel', half: true },
    { key: 'email', label: 'Email', type: 'email', half: true },
    { key: 'parrain_id', label: 'Filleul de', type: 'select', options: choixParrain, half: true, value: MOI, hint: 'Son mentor direct — c’est lui qui fixe son niveau' },
    { key: 'parrainage_direct', label: 'Je l’ai fait venir moi-même (+ 1 % à vie)', type: 'checkbox', half: true, hint: 'Ne joue qu’au niveau 1' },
    { key: 'production_annuelle', label: 'Production annuelle (€ HT)', type: 'number', half: true, hint: 'Laisser vide si elle n’est pas connue' },
    { key: 'entre_le', label: 'Entré le', type: 'date', half: true },
    { key: 'actif', label: 'Toujours dans le réseau', type: 'checkbox', half: true },
    { key: 'notes', label: 'Notes', type: 'textarea', rows: 2 },
  ];
  const vals = existing
    ? { ...existing, parrain_id: existing.parrain_id || MOI }
    : { parrainage_direct: true, actif: true, entre_le: isoDay(), ...prefill };
  const m = openModal(existing ? 'Modifier le membre' : 'Nouveau membre du réseau', `
    <form class="form" id="mtgm">${renderForm(spec, vals)}
      <div class="form-actions">
        ${existing ? '<button type="button" class="btn ghost left" id="mtgm-del">Supprimer</button>' : ''}
        <button type="button" class="btn ghost" data-close>Annuler</button>
        <button class="btn" type="submit">Enregistrer</button>
      </div></form>`, { wide: true });
  const form = m.querySelector('#mtgm');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = readForm(form, spec);
    v.nom = (v.nom || '').toUpperCase();
    v.parrain_id = (!v.parrain_id || v.parrain_id === MOI) ? null : v.parrain_id;
    if (v.production_annuelle === '' || v.production_annuelle == null) v.production_annuelle = null;
    if (!v.entre_le) v.entre_le = null;
    try {
      let id = existing?.id;
      if (existing) await db.update('courtage_membres', id, v);
      else id = (await db.insert('courtage_membres', { ...v, candidature_id: prefill.candidature_id || null })).id;
      closeModal(true);
      toast(existing ? 'Membre mis à jour' : 'Membre ajouté au réseau');
      onSaved?.(id);
    } catch (err) { toast(err.message, 'err'); }
  };
  m.querySelector('#mtgm-del')?.addEventListener('click', async () => {
    const filleuls = membres().filter(x => x.parrain_id === existing.id).length;
    const avertir = filleuls
      ? `Supprimer ${nomDe(existing)} ? Ses ${filleuls} filleul${filleuls > 1 ? 's' : ''} remonteront d'un niveau.`
      : `Supprimer ${nomDe(existing)} du réseau ?`;
    if (!await confirm(avertir)) return;
    await db.remove('courtage_membres', existing.id);
    closeModal(true); toast('Membre supprimé'); onSaved?.(null);
  });
}

// ---------------------------------------------------------------- L'écran
const guard = (root) => {
  if (guardCourtage(root)) return true;
  if (scope.isDirection) return false;
  root.innerHTML = '<div class="card"><div class="empty">Le mentoring est réservé à la direction : l’écran dit ce que chaque membre du réseau rapporte.</div></div>';
  return true;
};

export const courtageMentoringPage = {
  title: () => 'La Référence Courtage — Mentoring',
  render(root) {
    if (guard(root)) return {};
    const coquille = poserEspace(root);
    const state = { q: '', etape: '', arch: false, focus: null, triReseau: 'taux', dirReseau: -1 };

    const draw = () => {
      // ---- Les candidatures
      const toutes = candidatures();
      const vives = toutes.filter(c => !c.archive);
      const qt = terms(state.q);
      const lignes = toutes
        .filter(c => !!c.archive === state.arch)
        .filter(c => !state.etape || c.etape === state.etape)
        .filter(c => hit([c.prenom, c.nom, c.ville, c.dep, c.email, c.telephone,
          c.reseau_actuel, c.orias, c.message, c.notes, c.source_detail], qt))
        .sort((a, b) => ORDRE_ETAPES.indexOf(a.etape) - ORDRE_ETAPES.indexOf(b.etape)
          || String(b.recue_le || '').localeCompare(String(a.recue_le || '')));
      const parEtape = (k) => vives.filter(c => c.etape === k).length;
      const aRappeler = parEtape('recue');
      const enCours = vives.filter(c => EN_COURS.includes(c.etape)).length;

      // ---- Le réseau
      const tous = niveauxDe(membres());
      const actifs = tous.filter(m => m.actif);
      const orphelins = tous.filter(m => m.niveau == null);
      const horsBareme = actifs.filter(m => m.niveau != null && m.niveau > PROFOND_MAX);
      // ⚠ LE TOTAL NE COMPTE QUE CE QUI EST CONNU, ET LE DIT. Un membre dont la
      // production n'est pas saisie vaut `null`, pas zéro : additionné à zéro, il
      // aurait baissé le total sans laisser de trace.
      const chiffrables = actifs.filter(m => rapporteDe(m) != null);
      const production = chiffrables.reduce((t, m) => t + Number(m.production_annuelle), 0);
      const rapporte = chiffrables.reduce((t, m) => t + rapporteDe(m), 0);
      const sansProduction = actifs.length - chiffrables.length;

      const valTri = (m) => ({
        taux: m.taux,
        nom: nomDe(m),
        niveau: m.niveau == null ? 99 : m.niveau,
        production: m.production_annuelle == null ? -1 : Number(m.production_annuelle),
        rapporte: rapporteDe(m) == null ? -1 : rapporteDe(m),
      })[state.triReseau];
      const classement = actifs.slice().sort((a, b) => {
        const x = valTri(a), y = valTri(b);
        let c = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'fr');
        if (!c) c = (rapporteDe(b) ?? -1) - (rapporteDe(a) ?? -1) || nomDe(a).localeCompare(nomDe(b), 'fr');
        else c *= state.dirReseau;
        return c;
      });

      const chip = (champ, v, label, on) => `<button class="btn ghost sm" data-chip="${champ}" data-v="${v}"${on ? ' style="background:var(--orange-soft);border-color:var(--orange)"' : ''}>${label}</button>`;
      const th = (k, label, aide = '') => `<th data-tri="${k}" style="cursor:pointer"${aide ? ` title="${esc(aide)}"` : ''}>${label}${state.triReseau === k ? (state.dirReseau > 0 ? ' ▲' : ' ▼') : ''}</th>`;
      const tauxTexte = (t) => (Number.isInteger(t) ? String(t) : String(t).replace('.', ',')) + ' %';

      // Le résumé du barème, niveau par niveau.
      //
      // ⚠ LE GAIN D'UN RANG SE CALCULE AU TAUX DU RANG, SANS LE BONUS, et le
      // « + 1 % » porte le sien à part. Première version : le rang « 5 % »
      // affichait 10 200 €, bonus de parrainage compris — un chiffre qui ne
      // découlait pas du taux écrit juste à côté (10 200 / 5 % = 204 000 €,
      // quand ce niveau produit 180 000 €). Ainsi découpés, les quatre nombres
      // s'additionnent et chacun répond du pourcentage qui le surmonte.
      const rangs = BAREME.map(b => {
        const dedans = actifs.filter(m => m.niveau === b.niveau);
        const connus = dedans.filter(m => m.production_annuelle != null);
        const prod = connus.reduce((t, m) => t + Number(m.production_annuelle), 0);
        return {
          ...b, n: dedans.length, prod, gain: prod * b.taux / 100,
          bonus: b.niveau === 1 ? dedans.filter(m => m.parrainage_direct).length : 0,
        };
      });
      const parraines = actifs.filter(m => m.niveau === 1 && m.parrainage_direct && m.production_annuelle != null);
      const prodParrainee = parraines.reduce((t, m) => t + Number(m.production_annuelle), 0);
      const gainBonus = prodParrainee * BONUS_PARRAINAGE / 100;
      // ⚠ LE GARDE-FOU, PARCE QUE LE MÊME ARGENT EST ÉCRIT DEUX FOIS : une fois
      // membre par membre dans le tableau, une fois rang par rang au-dessus. Un
      // commentaire n'aurait empêché personne de corriger un seul des deux
      // chemins ; cet écart-là s'affiche.
      const ecart = Math.abs((rangs.reduce((t, r) => t + r.gain, 0) + gainBonus) - rapporte);

      root.innerHTML = cadreCourtage('#/courtage/mentoring', 'Mentoring', `
        <div class="grid c4">
          <div class="card tight kpi"><div class="lbl">À rappeler</div><div class="val">${aRappeler}</div>
            <div class="sub">${enCours} candidature${enCours > 1 ? 's' : ''} en cours</div></div>
          <div class="card tight kpi" style="--kpi:#D8F1F8;--kpi-c:#0A6F86"><div class="lbl">Membres du réseau</div>
            <div class="val">${actifs.length}</div>
            <div class="sub">${rangs.filter(r => r.n).map(r => `N${r.niveau} : ${r.n}`).join(' · ') || 'aucun membre saisi'}</div></div>
          <div class="card tight kpi" style="--kpi:#FFEAD1;--kpi-c:#C4640F"><div class="lbl">Production du réseau</div>
            <div class="val">${production ? eur(production) : '—'}</div>
            <div class="sub">${sansProduction
              ? `sur ${chiffrables.length} membre${chiffrables.length > 1 ? 's' : ''} — ${sansProduction} sans production saisie`
              : 'par an, HT'}</div></div>
          <div class="card tight kpi" style="--kpi:#dcfce7;--kpi-c:var(--green)"><div class="lbl">Ce que ça rapporte</div>
            <div class="val">${rapporte ? eur(rapporte) : '—'}</div>
            <div class="sub">rémunération collective, par an</div></div>
        </div>

        <div class="card">
          <div class="card-head">
            <h2>Le réseau, classé par pourcentage</h2>
            <span class="muted small">Le niveau se calcule par la chaîne des parrains ; le taux en découle.</span>
          </div>
          <div class="mtg-bareme">
            ${rangs.map(r => `<div class="mtg-rang${r.n ? ' est-peuple' : ''}">
              <b>${tauxTexte(r.taux)}</b>
              <span>Niveau ${r.niveau}</span>
              <em>${esc(r.quoi)}</em>
              <i>${r.n ? `${r.n} membre${r.n > 1 ? 's' : ''}${r.gain ? ` · ${eur(r.gain)}` : ''}` : 'personne'}</i>
            </div>`).join('')}
            <div class="mtg-rang mtg-rang-bonus${parraines.length ? ' est-peuple' : ''}">
              <b>+ ${BONUS_PARRAINAGE} %</b>
              <span>Parrainage</span>
              <em>Les courtiers que vous avez fait venir vous-même, à vie</em>
              <i>${rangs[0].bonus
                ? `${rangs[0].bonus} membre${rangs[0].bonus > 1 ? 's' : ''}${gainBonus ? ` · ${eur(gainBonus)}` : ''}`
                : 'personne'}</i>
            </div>
          </div>
          <div class="table-wrap" style="margin-top:14px"><table><thead><tr>
            ${th('nom', 'Membre')}${th('niveau', 'Niveau')}${th('taux', 'Taux qui vous revient')}
            <th>Filleul de</th>${th('production', 'Production annuelle')}${th('rapporte', 'Vous rapporte')}<th></th>
          </tr></thead><tbody>
            ${classement.map(m => {
              const gain = rapporteDe(m);
              const parrain = m.parrain_id ? tous.find(x => x.id === m.parrain_id) : null;
              const dehors = m.niveau != null && m.niveau > PROFOND_MAX;
              return `<tr class="click" data-membre="${m.id}">
                <td><b>${esc(nomDe(m))}</b>${m.ville ? `<div class="small muted">${esc(m.ville)}${m.dep ? ` (${esc(m.dep)})` : ''}</div>` : ''}</td>
                <td>${m.niveau == null
                  ? '<span class="pill bad" title="Sa chaîne de parrains boucle : corrigez son parrain.">chaîne rompue</span>'
                  : dehors ? `<span class="pill">niveau ${m.niveau}</span>` : `<span class="pill info">niveau ${m.niveau}</span>`}</td>
                <td><b class="mtg-taux">${dehors || m.niveau == null ? '0 %' : tauxTexte(m.taux)}</b>${m.niveau === 1 && m.parrainage_direct
                  ? `<div class="small muted">${tauxTexte(tauxNiveau(1))} + ${BONUS_PARRAINAGE} % de parrainage</div>` : ''}${dehors
                  ? '<div class="small muted">au-delà du 5<sup>e</sup> niveau, le barème ne verse rien</div>' : ''}</td>
                <td class="small">${parrain ? esc(nomDe(parrain)) : '<span class="muted">vous</span>'}</td>
                <td class="nowrap">${m.production_annuelle != null ? eur(m.production_annuelle) : '<span class="muted">non saisie</span>'}</td>
                <td class="nowrap"><b>${gain == null ? '<span class="muted">—</span>' : eur(gain)}</b></td>
                <td><button class="btn ghost sm" data-modif-membre="${m.id}" onclick="event.stopPropagation()">✎</button></td>
              </tr>`;
            }).join('') || `<tr><td colspan="7" class="empty">Aucun membre dans le réseau. « + Membre » ajoute le premier filleul.</td></tr>`}
          </tbody>${classement.length ? `<tfoot><tr>
            <td colspan="4"><b>Total</b>${sansProduction ? ` <span class="muted small">— ${sansProduction} membre${sansProduction > 1 ? 's' : ''} sans production saisie, hors total</span>` : ''}</td>
            <td class="nowrap"><b>${eur(production)}</b></td>
            <td class="nowrap"><b>${eur(rapporte)}</b></td><td></td>
          </tr></tfoot>` : ''}</table></div>
          <div class="toolbar" style="margin-top:12px">
            ${tous.length > actifs.length ? `<span class="muted small">${tous.length - actifs.length} membre${tous.length - actifs.length > 1 ? 's' : ''} sorti${tous.length - actifs.length > 1 ? 's' : ''} du réseau, hors classement.</span>` : ''}
            <span class="grow"></span>
            ${classement.length ? '<button class="btn ghost sm" id="mtg-export-reseau">Export CSV</button>' : ''}
            <button class="btn sm" id="mtg-new-membre">+ Membre</button>
          </div>
          ${orphelins.length ? `<p class="mtg-alerte">⚠ ${orphelins.length} membre${orphelins.length > 1 ? 's' : ''} ne ${orphelins.length > 1 ? 'remontent' : 'remonte'} pas jusqu’à vous : ${esc(orphelins.map(nomDe).join(', '))}. Leur chaîne de parrains boucle, et aucun taux ne peut être calculé tant qu’elle n’est pas corrigée.</p>` : ''}
          ${ecart > 1 ? `<p class="mtg-alerte">⚠ Les deux façons de compter ne tombent pas d’accord : ${eur(rangs.reduce((t, r) => t + r.gain, 0) + gainBonus)} rang par rang contre ${eur(rapporte)} membre par membre, soit ${eur(ecart)} d’écart. Ne vous fiez à aucun des deux avant correction du calcul.</p>` : ''}
          <p class="muted small" style="margin-top:10px">
            Barème relevé le 30 novembre 2026 sur la page « Nous rejoindre », qui reprend les conditions
            publiées par Pretto Galaxie. La rémunération collective est assurée les douze premiers mois,
            puis suppose une production personnelle d’au moins 20 000 € HT par an — ce que ce tableau
            ne vérifie pas.
          </p>
        </div>

        <div class="card tight">
          <div class="toolbar">
            ${searchInput('mtg-q', state, 'Nom, ville, réseau, message…')}
            <span class="grow"></span>
            ${chip('arch', '1', state.arch ? 'Voir les candidatures vives' : 'Voir les archivées', state.arch)}
            <button class="btn ghost sm" id="mtg-export">Export CSV</button>
            <button class="btn sm" id="mtg-new">+ Candidature</button>
          </div>
          <div class="toolbar" style="margin-top:8px">
            <span class="muted small">Étape</span>
            ${ORDRE_ETAPES.map(k => chip('etape', k, `${ETAPES[k].label}${parEtape(k) ? ` · ${parEtape(k)}` : ''}`, state.etape === k)).join('')}
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h2>${lignes.length} candidature${lignes.length > 1 ? 's' : ''}${state.arch ? ' archivée' + (lignes.length > 1 ? 's' : '') : ''}</h2>
            <span class="muted small">L’étape se change dans la liste ; la ligne ouvre la fiche et son message.</span>
          </div>
          <div class="table-wrap"><table><thead><tr>
            <th>Candidat</th><th>Profil</th><th>Provenance</th><th>Réseau actuel</th>
            <th>Contact</th><th>Reçue</th><th>Premier échange</th><th>Étape</th>
          </tr></thead><tbody>
            ${lignes.map(c => {
              const p = profilDe(c);
              const s = SOURCES[c.source] || SOURCES.direct;
              const membre = membres().find(x => x.candidature_id === c.id);
              return `<tr class="click" data-cand="${c.id}">
                <td><b>${esc(nomDe(c))}</b>
                  <div class="small muted">${esc(c.ville || '')}${c.dep ? ` (${esc(c.dep)})` : ''}</div>
                  ${membre ? '<div class="small"><span class="pill ok">membre du réseau</span></div>' : ''}</td>
                <td><span class="badge" style="--c:${p.c}">${esc(p.label)}</span>
                  ${c.exp_years != null ? `<div class="small muted">${c.exp_years} an${c.exp_years > 1 ? 's' : ''}</div>` : ''}</td>
                <td class="small">${esc(s.label)}${c.source_detail ? `<div class="muted">${esc(c.source_detail)}</div>` : ''}</td>
                <td class="small">${esc(c.reseau_actuel || '—')}
                  ${c.production_actuelle != null ? `<div class="muted">${eur(c.production_actuelle)} déclarés</div>` : ''}</td>
                <td class="small nowrap">${c.telephone ? `<a href="tel:${esc(c.telephone)}" onclick="event.stopPropagation()">${esc(c.telephone)}</a>` : ''}
                  ${c.email ? `<div><a href="mailto:${esc(c.email)}" onclick="event.stopPropagation()">${esc(c.email)}</a></div>` : ''}
                  ${!c.telephone && !c.email ? '—' : ''}</td>
                <td class="small nowrap">${fmtDate(c.recue_le)}</td>
                <td class="small nowrap">${c.rdv_at ? fmtDateTime(c.rdv_at) : '—'}</td>
                <td><select class="filter-input mtg-sel-etape" data-etape="${c.id}" onclick="event.stopPropagation()">
                  ${ORDRE_ETAPES.map(k => `<option value="${k}"${c.etape === k ? ' selected' : ''}>${ETAPES[k].label}</option>`).join('')}
                </select></td>
              </tr>`;
            }).join('') || `<tr><td colspan="8" class="empty">${state.arch
              ? 'Aucune candidature archivée.'
              : 'Aucune candidature. « + Candidature » enregistre celle qui vient d’arriver — par le site, par téléphone ou de la main à la main.'}</td></tr>`}
          </tbody></table></div>
          <p class="muted small" style="margin-top:12px">
            ${Object.entries(SOURCES).map(([, v]) => `<b>${esc(v.label)}</b> — ${esc(v.aide)}`).join(' &nbsp;·&nbsp; ')}
          </p>
        </div>`);

      bindSearch(root, 'mtg-q', state, draw);
      restoreFocus(root, state);
      root.querySelectorAll('[data-chip]').forEach(b => b.onclick = () => {
        const champ = b.dataset.chip;
        if (champ === 'etape') state.etape = state.etape === b.dataset.v ? '' : b.dataset.v;
        else state[champ] = !state[champ];
        draw();
      });
      root.querySelectorAll('[data-tri]').forEach(t => t.onclick = () => {
        if (state.triReseau === t.dataset.tri) state.dirReseau *= -1;
        else { state.triReseau = t.dataset.tri; state.dirReseau = t.dataset.tri === 'nom' ? 1 : -1; }
        draw();
      });
      root.querySelectorAll('[data-cand]').forEach(tr => tr.onclick = () => openCandidature(tr.dataset.cand, draw));
      root.querySelectorAll('[data-membre]').forEach(tr => tr.onclick = () => {
        membreForm(db.byId('courtage_membres', tr.dataset.membre), draw);
      });
      root.querySelectorAll('[data-modif-membre]').forEach(b => b.onclick = () => {
        membreForm(db.byId('courtage_membres', b.dataset.modifMembre), draw);
      });
      root.querySelectorAll('[data-etape]').forEach(sel => sel.onchange = async () => {
        const c = db.byId('courtage_candidatures', sel.dataset.etape);
        if (!c || c.etape === sel.value) return;
        await db.update('courtage_candidatures', c.id, { etape: sel.value, etape_changee_le: new Date().toISOString() });
        toast(`Étape : ${ETAPES[sel.value].label}`);
        draw();
      });
      root.querySelector('#mtg-new').onclick = () => candidatureForm(null, (id) => { draw(); if (id) openCandidature(id, draw); });
      root.querySelector('#mtg-new-membre').onclick = () => membreForm(null, draw);
      root.querySelector('#mtg-export').onclick = () => csvDownload('mentoring-candidatures.csv', lignes.map(c => ({
        prenom: c.prenom, nom: c.nom, ville: c.ville, departement: c.dep,
        telephone: c.telephone, email: c.email,
        profil: PROFILS[c.profil]?.label || '', provenance: SOURCES[c.source]?.label, precision: c.source_detail,
        reseau_actuel: c.reseau_actuel, anciennete_ans: c.exp_years, orias: c.orias,
        production_declaree: c.production_actuelle,
        etape: ETAPES[c.etape]?.label, recue_le: c.recue_le, premier_echange: c.rdv_at,
        message: c.message, notes: c.notes,
      })));
      root.querySelector('#mtg-export-reseau')?.addEventListener('click', () => csvDownload('mentoring-reseau.csv', classement.map(m => ({
        prenom: m.prenom, nom: m.nom, ville: m.ville, departement: m.dep,
        niveau: m.niveau ?? 'chaîne rompue',
        taux_pourcent: m.niveau == null || m.niveau > PROFOND_MAX ? 0 : m.taux,
        parrainage_direct: m.niveau === 1 && m.parrainage_direct ? 'oui' : 'non',
        filleul_de: m.parrain_id ? nomDe(tous.find(x => x.id === m.parrain_id) || {}) : 'Mickael',
        production_annuelle: m.production_annuelle,
        vous_rapporte: rapporteDe(m),
        entre_le: m.entre_le, telephone: m.telephone, email: m.email, notes: m.notes,
      }))));
    };

    draw();
    return { refresh: draw, destroy: coquille.retirer };
  },
};
