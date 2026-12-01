// Espace RGD Renova — la grille des tarifs (29/10/2026)
//
// Demandé par Élodie : « fais l'écran pour que Mickael modifie les prix ». La
// grille vit dans `rgd_tarifs` (migration 20261029140345) et sert à faire les
// devis du CRM, depuis la fiche d'un client.
//
// ⚠ DEUX MÉTIERS DEPUIS LE 01/12/2026 : l'électricité (15 prestations) et la
// plomberie (44, référencées PLO-01 à PLO-44). La table portait déjà la colonne
// `metier` ; il manquait les lignes, le nom du métier dans `METIERS` et un
// écran qui tienne à 44 prestations.
//
// ⚠ L'ÉCRAN EST UN CATALOGUE, PAS UN TABLEAU (01/12/2026). Élodie, devant trois
// maquettes cliquables : « le c ». Les catégories à gauche, les prestations de
// celle qu'on choisit à droite, et la modification dans une fenêtre. Le tableau
// d'avant montrait toutes les prestations à la suite, chacune avec ses six
// champs de saisie ouverts : à quinze lignes c'était dense, à cinquante-neuf
// c'était illisible, et on ne pouvait plus lire un prix sans le risquer.
//
// ⚠ RÉSERVÉ À LA DIRECTION, ET LA BASE LE DIT AVANT L'ÉCRAN : les policies
// d'écriture de `rgd_tarifs` sont en `my_role() = 'direction'`. Franck lit la
// grille (il en a besoin pour chiffrer) mais ne la change pas.
//
// ⚠ CHANGER UN PRIX NE TOUCHE PAS AUX DEVIS DÉJÀ FAITS. Chaque ligne de devis
// porte sa propre copie du libellé et du prix : un devis remis au client dit
// ce qu'il disait. Seuls les devis faits ensuite prennent le nouveau prix.
//
// ⚠ ON RETIRE UNE PRESTATION, ON NE LA SUPPRIME PAS. « Retirer » la cache des
// nouveaux devis (`actif = false`) et la garde dans la liste, prête à revenir.
// Rien ne casse si on la supprimait — les devis ont leur copie —, mais une
// prestation effacée par erreur se retaperait de mémoire, prix compris.
//
// ⚠ LE « DÈS » EST UN PLANCHER : l'écran de devis refuse de descendre en
// dessous. Sans lui, le prix est un prix proposé que Franck peut baisser.
import { scope } from '../data/scope.js';
import { db } from '../data/db.js';
import { esc, eur, toast, openModal, closeModal } from '../ui.js';
import { poserEspace } from './espace.js';
import { cadre, guard } from './rgd-espace.js';
import { METIERS, nomMetier, PAR_UNITE, parCategorie, AUTRES, couleurMetier } from '../data/rgd-devis-crm.js';

const euros = (n) => eur(n, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const LIBELLE_UNITE = { forfait: 'Forfait', heure: 'À l’heure', m2: 'Au m²', ml: 'Au mètre linéaire' };
const TITRE = 'Cotation dépannage';

// La couleur d'un métier : elle tient l'onglet, la référence et le prix. Deux
// grilles qui se ressemblent beaucoup se distinguent ainsi d'un coup d'œil.
// ⚠ ELLE VIT DANS `data/rgd-devis-crm.js` DEPUIS LE 01/12/2026 : le formulaire
// de devis s'en sert aussi, et deux définitions auraient divergé.
const couleurDe = couleurMetier;

// Un code stable pour une prestation créée ici : il ne sert qu'à relier les
// lignes de la grille entre elles (« ajoute aussi »), jamais à l'affichage.
const codeDepuis = (libelle, pris) => {
  const base = String(libelle).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'prestation';
  let c = base; let n = 2;
  while (pris.has(c)) c = `${base}_${n++}`;
  return c;
};

export const rgdTarifsPage = {
  title: () => `RGD Renova — ${TITRE}`,
  render(root) {
    if (guard(root)) return {};
    const coquille = poserEspace(root);
    const state = { metier: 'electricite', categorie: null, q: '' };

    const toutes = (m) => db.t('rgd_tarifs').filter(t => t.metier === m)
      .sort((a, b) => (a.ordre || 0) - (b.ordre || 0));

    /**
     * La référence d'une prestation neuve (01/12/2026, Élodie : « je veux que
     * ça me génère automatiquement la référence de la prestation comme les
     * prestations que tu as ajoutées »). Elle restait vide : la grille
     * affichait « — », et la recherche par référence ne la trouvait jamais.
     *
     * ⚠ LE PRÉFIXE SE LIT DANS LA GRILLE, IL N'EST PAS ÉCRIT ICI. L'électricité
     * porte `ELEC-`, la plomberie `PLO-` : ce sont les références de SES
     * documents, reprises à l'import. Une table `{ electricite: 'ELEC' }` dans
     * ce fichier aurait fini par contredire la grille — et c'est la grille qui
     * s'imprime sur le devis. On prend donc le préfixe LE PLUS PORTÉ par la
     * grille, et le nom du métier ne sert que si elle est vide.
     *
     * ⚠ LE RANG EST LE PLUS GRAND + 1, PAS LE NOMBRE DE LIGNES : une prestation
     * retirée laisse son numéro derrière elle, et compter les lignes aurait
     * redonné une référence déjà imprimée sur un devis parti.
     *
     * ⚠ ELLE NE GARANTIT PAS L'UNICITÉ À DEUX. Si deux personnes ouvrent la
     * fenêtre en même temps, elles verront le même numéro ; la base ne l'interdit
     * pas (l'unique porte sur `metier + code`). C'est assumé : une référence est
     * un repère de lecture, pas une clé, et une seule personne tient la grille.
     */
    const prefixeDuMetier = (m) => ((nomMetier(m) || m).normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4) || 'REF');

    const referenceNeuve = (m) => {
      const morceaux = toutes(m)
        .map(x => String(x.reference || '').trim().match(/^([A-Za-z]+)-?(\d+)$/))
        .filter(Boolean);
      const compte = new Map();
      morceaux.forEach(([, p]) => compte.set(p.toUpperCase(), (compte.get(p.toUpperCase()) || 0) + 1));
      const prefixe = [...compte.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || prefixeDuMetier(m);
      const rangs = morceaux.filter(([, p]) => p.toUpperCase() === prefixe).map(([, , n]) => Number(n));
      return `${prefixe}-${String((rangs.length ? Math.max(...rangs) : 0) + 1).padStart(2, '0')}`;
    };

    // Les métiers connus, plus ceux que la base porte sans qu'on les ait
    // nommés : une grille importée ne doit pas rester invisible.
    const metiers = () => [...new Set([...Object.keys(METIERS), ...db.t('rgd_tarifs').map(t => t.metier)])];

    /** La recherche porte sur le libellé ET la référence : « PLO-12 » doit tomber juste. */
    const retenues = () => {
      const q = state.q.trim().toLowerCase();
      if (!q) return toutes(state.metier);
      return toutes(state.metier).filter(t =>
        String(t.libelle || '').toLowerCase().includes(q)
        || String(t.reference || '').toLowerCase().includes(q)
        || String(t.categorie || '').toLowerCase().includes(q));
    };

    const groupes = () => parCategorie(retenues(), t => t.categorie);

    const fourchette = (items) => {
      const p = items.map(({ item }) => Number(item.prix_ht)).filter(n => n >= 0);
      if (!p.length) return '';
      const lo = Math.min(...p), hi = Math.max(...p);
      return lo === hi ? euros(lo) : `${euros(lo)} à ${euros(hi)}`;
    };

    const prixHtml = (t) => {
      const variantes = t.variantes || [];
      const bas = variantes.length ? Math.min(...variantes.map(v => Number(v.prix_ht))) : Number(t.prix_ht);
      return `${t.a_partir_de || variantes.length > 1 ? '<span class="rtf-des">dès</span>' : ''}
        <span class="rtf-montant">${esc(euros(bas))}</span>
        <span class="rtf-unite">HT${PAR_UNITE[t.unite] || ''}</span>`;
    };

    const prestationHtml = (t) => `<button type="button" class="rtf-pr${t.actif === false ? ' est-retire' : ''}"
        data-tarif="${esc(t.id)}">
      <span class="rtf-ref">${t.reference ? esc(t.reference) : '—'}</span>
      <span class="rtf-lib">${esc(t.libelle)}
        ${t.precision ? `<small>${esc(t.precision)}</small>` : ''}
        ${t.actif === false ? '<small class="rtf-retire">Retirée des nouveaux devis</small>' : ''}</span>
      <span class="rtf-prix">${prixHtml(t)}</span>
    </button>`;

    const draw = () => {
      if (!scope.isDirection) {
        root.innerHTML = cadre('#/rgd/tarifs', TITRE,
          '<section class="card"><div class="empty">La grille des tarifs se modifie par la direction.</div></section>');
        return;
      }
      const gs = groupes();
      // La catégorie ouverte doit exister dans ce que l'on montre : changer de
      // métier ou chercher un mot la remplace par la première qui répond.
      if (!gs.some(g => g.categorie === state.categorie)) state.categorie = gs[0]?.categorie || null;
      const g = gs.find(x => x.categorie === state.categorie);
      const actives = toutes(state.metier).filter(t => t.actif !== false).length;

      root.innerHTML = cadre('#/rgd/tarifs', TITRE, `
        <div class="alert rgd-source"><b>i</b><div>Ces prix servent aux <b>devis faits dans le CRM</b>
          (bouton « + Faire un devis » sur la fiche d’un client). Tous les prix sont <b>HT</b>.
          Changer un prix ne modifie <b>pas</b> les devis déjà faits : seuls les suivants le prennent.</div></div>
        <section class="card rtf-cat-page" style="--m:${couleurDe(state.metier)}">
          <div class="rtf-barre">
            <div class="rtf-metiers" role="tablist" aria-label="Métier">
              ${metiers().map(m => `<button type="button" role="tab" aria-selected="${m === state.metier}"
                class="rtf-metier${m === state.metier ? ' on' : ''}" data-metier="${esc(m)}"
                style="--m:${couleurDe(m)}">${esc(nomMetier(m))}
                <i>${toutes(m).filter(t => t.actif !== false).length}</i></button>`).join('')}
            </div>
            <label class="rtf-cherche"><input id="rtf-q" type="search" value="${esc(state.q)}"
              placeholder="Chercher une prestation, une référence…" aria-label="Chercher une prestation"></label>
            <button type="button" class="btn sm" id="rtf-ajout">+ Ajouter</button>
          </div>

          ${gs.length ? `<div class="rtf-colonnes">
            <nav class="rtf-sommaire" aria-label="Catégories">
              ${gs.map(x => `<button type="button" class="rtf-som${x.categorie === state.categorie ? ' on' : ''}"
                data-cat="${esc(x.categorie)}">${esc(x.categorie)}<b>${x.items.length}</b></button>`).join('')}
            </nav>
            <div class="rtf-liste">
              <div class="rtf-liste-tete">
                <h2>${esc(g.categorie)}</h2>
                <span class="muted small">${g.items.length} prestation${g.items.length > 1 ? 's' : ''}${
                  fourchette(g.items) ? ` · ${esc(fourchette(g.items))}` : ''}</span>
              </div>
              ${g.items.map(({ item }) => prestationHtml(item)).join('')}
            </div>
          </div>` : `<div class="empty">${state.q
            ? 'Aucune prestation ne correspond à cette recherche.'
            : 'Cette grille est vide. « + Ajouter » pose la première prestation.'}</div>`}

          <p class="muted small rtf-pied">${actives} prestation${actives > 1 ? 's' : ''} dans la grille
            ${esc(nomMetier(state.metier))}. Une prestation se modifie en cliquant dessus.</p>
        </section>`);
      lier();
    };

    const verifier = (t) => {
      if (!String(t.libelle || '').trim()) return 'Une prestation doit avoir un nom';
      const prix = (t.variantes || []).length ? t.variantes.map(v => Number(v.prix_ht)) : [Number(t.prix_ht)];
      if (prix.some(p => !(p >= 0))) return 'Un prix est vide ou n’est pas un nombre';
      if ((t.variantes || []).some(v => !String(v.libelle || '').trim())) return 'Une variante n’a pas de nom';
      return null;
    };

    /**
     * La fenêtre d'une prestation — la même pour en créer une et pour en
     * modifier une, comme la fiche d'un compte.
     *
     * ⚠ LA SAISIE VIT DANS `t`, PAS DANS LE DOM : les variantes se redessinent
     * à chaque ajout ou retrait, et relire les champs après coup perdrait ce
     * qui vient d'être tapé.
     */
    const ouvrir = (tarif) => {
      const creation = !tarif;
      const t = creation
        ? { libelle: '', precision: '', categorie: state.categorie === AUTRES ? '' : (state.categorie || ''),
            // ⚠ LA GRILLE VIT DANS `t`, PAS DANS `state` (01/12/2026, Élodie :
            // « d'abord je veux choisir le type de dépannage et après la
            // catégorie »). Elle était prise à l'onglet ouvert et ne se
            // changeait pas : pour poser un prix de plomberie, il fallait
            // d'abord refermer la fenêtre et changer d'onglet.
            metier: state.metier,
            unite: 'forfait', prix_ht: '', a_partir_de: false, variantes: [] }
        : structuredClone(tarif);
      const lies = (t.ajoute_aussi || [])
        .map(c => db.t('rgd_tarifs').find(x => x.metier === t.metier && x.code === c)?.libelle || c);
      // ⚠ DES FONCTIONS, PLUS DES CONSTANTES : les catégories ne sont plus les
      // mêmes d'une grille à l'autre, et `t.metier` change maintenant en cours
      // de saisie. Figées à l'ouverture, elles auraient proposé « Tableau et
      // protections » sur une prestation de plomberie.
      const cats = () => [...new Set(toutes(t.metier).map(x => x.categorie).filter(Boolean))];
      const combien = (c) => toutes(t.metier).filter(x => (x.categorie || '') === c).length;
      // ⚠ « + Nouvelle » EST UN ÉTAT, PAS UN CHAMP VIDE : la fenêtre se redessine
      // entièrement à chaque ajout de variante, et un drapeau dans le DOM
      // disparaîtrait avec elle — on reviendrait à la catégorie d'avant sans
      // rien dire.
      let catNeuve = creation && !t.categorie && !cats().length;

      /**
       * La rangée telle qu'elle paraîtra dans la grille.
       *
       * ⚠ C'EST LE MÊME GABARIT QUE `prestationHtml`, pas une imitation : même
       * référence à gauche, même « dès », même « HT / heure ». Un aperçu qui
       * ne ressemble qu'à peu près au résultat est pire que pas d'aperçu : on
       * croit avoir vérifié.
       */
      const apercu = () => {
        const v = t.variantes || [];
        const nums = (v.length ? v.map(x => Number(x.prix_ht)) : [Number(t.prix_ht)])
          .filter(n => Number.isFinite(n));
        const bas = nums.length ? Math.min(...nums) : 0;
        const des = t.a_partir_de || v.length > 1;
        // ⚠ LA RÉFÉRENCE À VENIR SE VOIT AVANT D'ENREGISTRER, et elle suit la
        // grille choisie juste au-dessus : changer de type de dépannage change
        // le préfixe sous les yeux.
        return `<span class="rtf-ref">${esc(creation ? referenceNeuve(t.metier) : (tarif?.reference || '—'))}</span>
          <span class="rtf-lib">${esc(String(t.libelle).trim() || 'Nom de la prestation')}
            ${t.precision ? `<small>${esc(t.precision)}</small>` : ''}</span>
          <span class="rtf-prix">${des ? '<span class="rtf-des">dès</span>' : ''}
            <span class="rtf-montant">${esc(euros(bas))}</span>
            <span class="rtf-unite">HT${PAR_UNITE[t.unite] || ''}</span></span>`;
      };

      // ⚠ LA FENÊTRE PREND LA COULEUR DE SA GRILLE, comme le devis et comme les
      // onglets de cet écran : on ajoute une prestation À une grille, et
      // confondre les deux coûte un prix rangé au mauvais endroit.
      const corps = () => `<div class="rtf-neuf" style="--m:${couleurDe(t.metier)}">
        <div class="rtf-n-grille">
        ${/* ⚠ LE TYPE DE DÉPANNAGE EN PREMIER, PUIS LA CATÉGORIE (01/12/2026,
              Élodie, mot pour mot). L'ordre est celui de la décision : on dit
              OÙ va la prestation avant de dire CE QU'ELLE EST. Le nom et le prix
              suivent. C'est aussi l'ordre des deux listes à l'écran d'à côté —
              onglet de métier, puis colonne des catégories.

              ⚠ SEULEMENT À LA CRÉATION : déplacer une prestation DÉJÀ POSÉE
              d'une grille à l'autre changerait la grille des devis qui la
              citent. Le titre de la fenêtre dit déjà de laquelle elle vient. */ ''}
        ${creation && metiers().length > 1 ? `<div class="rtf-n-champ rtf-n-plein"><span>Type de dépannage</span>
          <div class="rtf-metiers rtf-n-cats">${metiers().map(k => `<button type="button"
            class="rtf-metier${k === t.metier ? ' on' : ''}" style="--m:${couleurDe(k)}"
            data-f-metier="${esc(k)}">${esc(nomMetier(k))}<i>${toutes(k).filter(x => x.actif !== false).length}</i></button>`).join('')}</div></div>` : ''}
        ${/* ⚠ LES CATÉGORIES SE TOUCHENT, ELLES NE SE RETAPENT PAS (01/12/2026,
              Élodie : « tout en reprenant les catégories »). C'était un champ
              libre avec une `datalist` : il fallait connaître le nom exact, et
              « Robineterie » créait une huitième catégorie à côté des sept. Ce
              sont les pastilles des onglets de métier, avec leur compte. */ ''}
        <div class="rtf-n-champ rtf-n-plein"><span>Catégorie</span>
          <div class="rtf-metiers rtf-n-cats">
            ${cats().map(c => `<button type="button" class="rtf-metier${
              !catNeuve && c === t.categorie ? ' on' : ''}" data-f-cat="${esc(c)}">${esc(c)}<i>${combien(c)}</i></button>`).join('')}
            <button type="button" class="rtf-metier${!catNeuve && !t.categorie ? ' on' : ''}"
              data-f-cat="">${esc(AUTRES)}<i>${combien('')}</i></button>
            <button type="button" class="rtf-metier rtf-n-plus${catNeuve ? ' on' : ''}" data-f-cat-neuve>+ Nouvelle</button>
          </div>
          <input id="f-cat-neuve" class="rtf-n-neuve" ${catNeuve ? '' : 'hidden'}
            value="${catNeuve ? esc(t.categorie || '') : ''}" placeholder="Nom de la nouvelle catégorie…">
        </div>
        <label class="rtf-n-champ rtf-n-plein"><span>Prestation *</span>
          <input id="f-lib" value="${esc(t.libelle)}" placeholder="Remplacement d’un mitigeur de lavabo…"></label>
        <label class="rtf-n-champ rtf-n-plein"><span>Précision <small>facultatif</small></span>
          <input id="f-prec" value="${esc(t.precision || '')}" placeholder="Forfait de base, plus la main-d’œuvre…"></label>
        ${/* ⚠ L'UNITÉ PREND TOUTE LA LARGEUR : à mi-largeur, « Au mètre linéaire »
              se coupait à « Au mètre linéa… ». Vu à l'écran, pas deviné. */ ''}
        <div class="rtf-n-champ rtf-n-plein"><span>Unité</span>
          <div class="rdc-seg">${Object.entries(LIBELLE_UNITE).map(([k, l]) =>
            `<button type="button" class="${k === t.unite ? 'on' : ''}" data-f-unite="${k}">${esc(l)}</button>`).join('')}</div></div>
        ${(t.variantes || []).length ? '' : `<div class="rtf-n-champ"><span>Prix HT *</span>
          <div class="rtf-n-prix">
            <span class="rtf-n-euro"><input id="f-prix" type="number" inputmode="decimal" min="0" step="1"
              value="${esc(t.prix_ht)}" placeholder="0"><i>€</i></span>
            ${/* ⚠ « DÈS » EST UNE PASTILLE, PLUS UNE CASE À COCHER : c'est la
                  même décision que l'unité (quel genre de prix), et une case
                  perdue sous le champ ne se voyait pas. */ ''}
            <button type="button" class="rtf-metier rtf-n-des${t.a_partir_de ? ' on' : ''}"
              data-f-des title="Le prix affiché est un minimum : « dès 149 € »">dès</button>
          </div></div>`}
        </div>
        ${(t.variantes || []).length ? `<div class="rtf-n-champ rtf-n-plein"><span>Variantes</span>
          <div class="rtf-variantes">${t.variantes.map((v, i) => `<div class="rtf-variante">
            <input data-v="${i}" data-vc="libelle" value="${esc(v.libelle)}" placeholder="Standard" aria-label="Nom de la variante">
            <span class="rtf-euro"><input type="number" inputmode="decimal" min="0" step="1" data-v="${i}" data-vc="prix_ht"
              value="${esc(v.prix_ht)}" aria-label="Prix HT de la variante"> €</span>
            <button type="button" class="icon-btn" data-v-retirer="${i}" aria-label="Retirer la variante">✕</button>
          </div>`).join('')}</div></div>` : ''}
        <div class="rtf-n-pied">
          <button type="button" class="lien" id="f-v-ajout">+ Ajouter une variante</button>
          ${lies.length ? `<span class="muted small">Ajoute aussi sur le devis : ${esc(lies.join(', '))}</span>` : ''}
        </div>
        ${/* ⚠ L'APERÇU EST LA PIÈCE QUI REND LA FENÊTRE « DYNAMIQUE » : il se
              réécrit à chaque frappe. Dix propositions figées n'auraient pas
              répondu à la demande (elle l'a déjà dit le 20/11) ; ce qui se voit
              bouger, si. Et il sert : « dès », l'unité et la précision ne se
              lisent nulle part ailleurs avant d'enregistrer. */ ''}
        <div class="rtf-n-apercu">
          <span class="rtf-n-apercu-dit">Dans la grille, elle apparaîtra ainsi</span>
          <div class="rtf-pr" id="f-apercu">${apercu()}</div>
        </div>
        ${/* ⚠ LES BOUTONS SONT DANS LE CADRE TEINTÉ, pas à côté : « Ajouter »
              restait orange au milieu d'une fenêtre bleue, puisque `--m` ne vit
              que sur `.rtf-neuf`. Vu sur une capture, pas deviné. */ ''}
      <div class="form-actions rtf-f-actions">
        ${creation ? '' : `<button type="button" class="btn ghost" id="f-actif">${
          tarif.actif === false ? 'Remettre dans la grille' : 'Retirer de la grille'}</button>`}
        <span class="grow"></span>
        <button type="button" class="btn ghost" id="f-annuler">Annuler</button>
        <button type="button" class="btn" id="f-ok">${creation ? 'Ajouter' : 'Enregistrer'}</button>
      </div></div>`;

      const monter = () => {
        openModal(creation ? `Nouvelle prestation — ${nomMetier(state.metier)}`
          : `${tarif.reference ? tarif.reference + ' — ' : ''}${tarif.libelle}`, corps(), { onOpen: brancher });
      };

      // Ce qui est tapé est recopié dans `t` avant tout redessin de la fenêtre.
      const relever = (m) => {
        const v = (id) => m.querySelector('#' + id);
        if (v('f-lib')) t.libelle = v('f-lib').value;
        if (v('f-prec')) t.precision = v('f-prec').value;
        // ⚠ CATÉGORIE, UNITÉ ET « DÈS » S'ÉCRIVENT DÉJÀ DANS `t` AU CLIC : ce
        // sont des pastilles, plus des champs. Seule la catégorie neuve se
        // tape, donc elle seule se relève.
        if (catNeuve && v('f-cat-neuve')) t.categorie = v('f-cat-neuve').value;
        if (v('f-prix')) t.prix_ht = v('f-prix').value;
        m.querySelectorAll('[data-vc]').forEach(c => {
          t.variantes[Number(c.dataset.v)][c.dataset.vc] = c.value;
        });
      };

      function brancher(m) {
        m.querySelector('#f-annuler').onclick = () => closeModal();

        // ⚠ ON NE REDESSINE PAS LA FENÊTRE À CHAQUE CLIC : `openModal` la
        // remplace, et le curseur du nom partirait avec. Les pastilles
        // basculent leur classe sur place, et l'aperçu se réécrit seul.
        const voir = () => { relever(m); const a = m.querySelector('#f-apercu'); if (a) a.innerHTML = apercu(); };
        const seul = (sel, cible) => m.querySelectorAll(sel).forEach(b => b.classList.toggle('on', b === cible));

        m.querySelectorAll('#f-lib, #f-prec, #f-prix, [data-vc]').forEach(c => c.oninput = voir);

        // ⚠ CHANGER DE GRILLE REDESSINE LA FENÊTRE, et il le faut : les
        // catégories proposées ne sont plus les mêmes. `relever` d'abord, sinon
        // le nom et le prix déjà tapés partiraient avec l'ancien dessin.
        m.querySelectorAll('[data-f-metier]').forEach(b => b.onclick = () => {
          if (b.dataset.fMetier === t.metier) return;
          relever(m);
          t.metier = b.dataset.fMetier;
          // Une catégorie de l'autre grille n'existe pas ici : la garder
          // poserait la prestation dans une catégorie à une seule ligne, sans
          // que rien ne le dise.
          if (t.categorie && !cats().includes(t.categorie)) { t.categorie = ''; catNeuve = false; }
          monter();
        });

        const neuf = m.querySelector('#f-cat-neuve');
        m.querySelectorAll('[data-f-cat]').forEach(b => b.onclick = () => {
          catNeuve = false;
          t.categorie = b.dataset.fCat;
          if (neuf) { neuf.hidden = true; neuf.value = ''; }
          seul('[data-f-cat], [data-f-cat-neuve]', b);
        });
        m.querySelector('[data-f-cat-neuve]').onclick = (e) => {
          catNeuve = true;
          t.categorie = '';
          seul('[data-f-cat], [data-f-cat-neuve]', e.currentTarget);
          if (neuf) { neuf.hidden = false; neuf.focus(); }
        };
        if (neuf) neuf.oninput = () => { t.categorie = neuf.value; };

        m.querySelectorAll('[data-f-unite]').forEach(b => b.onclick = () => {
          t.unite = b.dataset.fUnite; seul('[data-f-unite]', b); voir();
        });
        const des = m.querySelector('[data-f-des]');
        if (des) des.onclick = () => {
          t.a_partir_de = !t.a_partir_de;
          des.classList.toggle('on', t.a_partir_de);
          voir();
        };
        m.querySelector('#f-v-ajout').onclick = () => {
          relever(m);
          t.variantes = t.variantes || [];
          // La première variante reprend le prix de la ligne : sinon il
          // disparaîtrait de l'écran au moment même où on le découpe.
          if (!t.variantes.length) t.variantes.push({ libelle: 'Standard', prix_ht: Number(t.prix_ht) || 0 });
          t.variantes.push({ libelle: '', prix_ht: '' });
          monter();
        };
        m.querySelectorAll('[data-v-retirer]').forEach(b => b.onclick = () => {
          relever(m);
          const [v] = t.variantes.splice(Number(b.dataset.vRetirer), 1);
          // La dernière variante retirée rend son prix à la ligne.
          if (!t.variantes.length && v) t.prix_ht = Number(v.prix_ht);
          monter();
        });
        m.querySelector('#f-actif')?.addEventListener('click', async () => {
          try {
            await db.update('rgd_tarifs', tarif.id, { actif: tarif.actif === false });
            closeModal();
            toast(tarif.actif === false ? `« ${tarif.libelle} » remise dans la grille`
              : `« ${tarif.libelle} » retirée des nouveaux devis`);
            draw();
          } catch (e) { toast(`Non enregistré — ${String(e.message).slice(0, 120)}`, 'error'); }
        });
        m.querySelector('#f-ok').onclick = async () => {
          relever(m);
          const motif = verifier(t);
          if (motif) { toast(motif, 'error'); return; }
          const variantes = (t.variantes || []).map(v => ({ libelle: String(v.libelle).trim(), prix_ht: Number(v.prix_ht) }));
          const champs = {
            libelle: String(t.libelle).trim(),
            precision: String(t.precision || '').trim() || null,
            categorie: String(t.categorie || '').trim() || null,
            unite: t.unite,
            // Avec des variantes, le prix de la ligne est la moins chère : c'est
            // celui qu'affiche la grille du devis (« dès 1 090 € »).
            prix_ht: variantes.length ? Math.min(...variantes.map(v => v.prix_ht)) : Number(t.prix_ht),
            variantes,
            a_partir_de: !!t.a_partir_de,
          };
          try {
            if (creation) {
              // ⚠ LA GRILLE EST CELLE DE LA FENÊTRE, PAS CELLE DE L'ONGLET : le
              // code doit être unique DANS SA GRILLE, et l'ordre se compte dans
              // la même. Les lire sur `state.metier` aurait posé la prestation
              // en plomberie avec un code calculé sur l'électricité.
              const liste = toutes(t.metier);
              await db.insert('rgd_tarifs', {
                ...champs, metier: t.metier,
                reference: referenceNeuve(t.metier),
                code: codeDepuis(champs.libelle, new Set(liste.map(x => x.code))),
                ordre: Math.max(0, ...liste.map(x => x.ordre || 0)) + 10,
                ajoute_aussi: [], actif: true,
              });
            } else {
              await db.update('rgd_tarifs', tarif.id, champs);
            }
            // On ouvre l'écran sur ce qu'on vient de poser, grille comprise :
            // sinon la prestation ajoutée à l'autre grille semblerait perdue.
            if (creation && t.metier !== state.metier) { state.metier = t.metier; state.categorie = null; }
            if (champs.categorie) state.categorie = champs.categorie;
            closeModal();
            toast(`« ${champs.libelle} » ${creation ? 'ajoutée à la grille' : 'enregistrée'}`);
            draw();
          } catch (e) { toast(`Non enregistré — ${String(e.message).slice(0, 120)}`, 'error'); }
        };
      }

      monter();
    };

    function lier() {
      root.querySelectorAll('[data-metier]').forEach(b => b.onclick = () => {
        state.metier = b.dataset.metier; state.categorie = null; draw();
      });
      root.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => {
        state.categorie = b.dataset.cat; draw();
      });
      root.querySelectorAll('[data-tarif]').forEach(b => b.onclick = () => {
        ouvrir(db.byId('rgd_tarifs', b.dataset.tarif));
      });
      root.querySelector('#rtf-ajout')?.addEventListener('click', () => ouvrir(null));
      const q = root.querySelector('#rtf-q');
      if (q) {
        // ⚠ LE CURSEUR SE REPOSE APRÈS LE REDESSIN : chaque touche refait
        // l'écran, et sans cela on ne pourrait taper qu'une lettre.
        q.oninput = () => {
          state.q = q.value;
          const pos = q.selectionStart;
          draw();
          const neuf = root.querySelector('#rtf-q');
          if (neuf) { neuf.focus(); neuf.setSelectionRange(pos, pos); }
        };
      }
    }

    draw();
    return { refresh: draw, destroy() { coquille.retirer(); } };
  },
};
