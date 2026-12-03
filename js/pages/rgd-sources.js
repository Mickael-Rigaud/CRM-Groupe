// « Sources à compléter » — les clients signés dont on ne sait pas d'où ils
// viennent (03/12/2026). Voir l'en-tête de `js/data/rgd-sources.js` pour le
// pourquoi : le tableau « ce que rapporte chaque source » n'a de sens qu'une
// fois cette liste vidée.
//
// ⚠ LA SOURCE SE CHOISIT SUR LA LIGNE, SANS OUVRIR LA FICHE : trente-trois
// clients à renseigner, c'est trente-trois menus, pas trente-trois fiches à
// ouvrir et refermer (même règle que la date de relance dans Clients &
// prospects, 01/10/2026).
//
// ⚠ UNE LIGNE RENSEIGNÉE RESTE À L'ÉCRAN JUSQU'AU PROCHAIN PASSAGE, en vert :
// la faire disparaître sous le doigt ferait perdre la trace d'un mauvais
// choix, qu'on corrige dans le même menu.
import { scope } from '../data/scope.js';
import { esc, eur, fmtDate, toast } from '../ui.js';
import { poserEspace } from './espace.js';
import { cadre, guard } from './rgd-espace.js';
import { CONNU } from '../data/rgd-formulaire.js';
import { clientsSignes, enregistrerSource } from '../data/rgd-sources.js';
import { ouvrirFicheDuClient } from './rgd-clients.js';

export const rgdSourcesPage = {
  title: () => 'RGD Renova — Sources à compléter',
  render(root) {
    if (guard(root)) return {};
    const coquille = poserEspace(root);
    // Les clés des clients sans source À L'OUVERTURE : ce sont elles qu'on
    // travaille, même une fois renseignées.
    const state = { aFaire: null };

    const draw = () => {
      const tous = clientsSignes();
      if (!state.aFaire) state.aFaire = new Set(tous.filter(l => !l.source).map(l => l.cle));
      const lignes = tous.filter(l => state.aFaire.has(l.cle));
      const restants = lignes.filter(l => !l.source);
      const connus = tous.filter(l => l.source && !state.aFaire.has(l.cle));
      const options = (val) => {
        const liste = val && !CONNU.includes(val) ? [...CONNU, val] : CONNU;
        return `<option value="">— Choisir —</option>${liste.map(o =>
          `<option value="${esc(o)}"${o === val ? ' selected' : ''}>${esc(o)}</option>`).join('')}`;
      };
      const corps = `
        ${/* Le chemin du retour (03/12/2026, Élodie) : l'écran n'est pas dans le
              menu, on y arrive depuis Clients & prospects et il faut pouvoir y
              revenir sans la flèche du navigateur. */ ''}
        <p style="margin:0 0 12px"><a href="#/rgd/clients" class="btn ghost sm">‹ Retour à Clients &amp; prospects</a></p>
        <section class="card">
          <div class="card-head"><h2>Clients signés sans source</h2>
            <span class="muted small">${restants.length
              ? `${restants.length} à compléter sur ${tous.length} client${tous.length > 1 ? 's' : ''} signé${tous.length > 1 ? 's' : ''}`
              : `tout est complété · ${tous.length} client${tous.length > 1 ? 's' : ''} signé${tous.length > 1 ? 's' : ''}`}</span></div>
          <p class="small muted" style="margin:0 0 10px">Choisissez comment chaque client vous a connus.
            C’est le même champ « Connu via » que dans la fiche projet. Une fois les sources complétées,
            on pourra mesurer ce que rapporte chaque source : Meta, le site, les apporteurs, les recommandations.</p>
          ${lignes.length ? `<table class="tbl-fiches" style="width:100%">
            <thead><tr><th>Client</th><th>Dernière signature</th><th>Devis signés</th>
              <th style="text-align:right">Montant HT</th><th>Connu via</th></tr></thead>
            <tbody>${lignes.map((l, i) => `<tr${l.source ? ' style="background:rgba(34,197,94,.08)"' : ''}>
              <td class="tbl-titre">${l.fiche ? `<button type="button" class="lien" data-ouvrir="${i}" title="Ouvrir la fiche"><b>${esc(l.client)}</b></button>`
                : `<b>${esc(l.client)}</b>`}</td>
              <td><span>${esc(fmtDate(l.signeLe))}</span></td>
              <td><span>${l.nbDevis}</span></td>
              <td style="text-align:right;white-space:nowrap"><b>${esc(eur(l.montant))}</b></td>
              <td><select data-source="${i}" aria-label="Connu via" style="max-width:240px">${options(l.source)}</select>
                ${l.source ? '<span class="small" style="color:#16A34A;margin-left:6px">✓ enregistré</span>' : ''}</td>
            </tr>`).join('')}</tbody>
          </table>` : '<div class="empty">Tous les clients signés ont une source.</div>'}
          ${connus.length ? `<p class="small muted" style="margin:10px 0 0">${connus.length} autre${connus.length > 1 ? 's' : ''}
            client${connus.length > 1 ? 's' : ''} signé${connus.length > 1 ? 's' : ''} avai${connus.length > 1 ? 'ent' : 't'} déjà sa source.</p>` : ''}
        </section>`;
      root.innerHTML = cadre('#/rgd/clients', 'Sources à compléter', corps);
      root.querySelectorAll('[data-ouvrir]').forEach(b => b.onclick = () => {
        const l = lignes[Number(b.dataset.ouvrir)];
        if (l?.fiche) ouvrirFicheDuClient(l.fiche, draw);
      });
      root.querySelectorAll('[data-source]').forEach(sel => sel.onchange = async () => {
        const l = lignes[Number(sel.dataset.source)];
        if (!l) return;
        sel.disabled = true;
        const r = await enregistrerSource(l, sel.value);
        if (!r.ok) { sel.disabled = false; toast(`Source non enregistrée — ${r.motif}`, 'err'); return; }
        toast(sel.value ? `${l.client} : « ${sel.value} »` : `${l.client} : source effacée`);
        draw();
      });
    };

    draw();
    return { refresh: draw, destroy() { coquille.retirer(); } };
  },
};
