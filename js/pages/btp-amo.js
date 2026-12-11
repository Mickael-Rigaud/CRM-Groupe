// La fiche découverte AMO du manuel opérationnel V5 (§40), et son impression.
//
// POURQUOI UN FORMULAIRE À PART
// Une expertise se saisit en quelques champs : un désordre, un bien, une date. Une
// AMO se découvre en rendez-vous — le projet, son budget, son avancement, ce que le
// client attend, ce qui va coincer. Le manuel en a fait une fiche de cinq rubriques
// parce que ces réponses commandent la suite : le §41 en tire le taux d'honoraires,
// le §42 le niveau de mission et donc les points de charge.
//
// Ce qui est coché ici n'est donc pas de la documentation : c'est le calcul du devis.
// D'où la dernière étape, qui montre le score se former et le taux en découler.
//
// L'IMPRESSION
// Pas de bibliothèque PDF : la fiche est une page HTML mise en page pour l'A4, rendue
// dans un cadre invisible et confiée à l'impression du navigateur. « Enregistrer au
// format PDF » y est une destination comme une autre. Un cadre plutôt qu'une fenêtre
// séparée : une fenêtre s'ouvre au bon vouloir du bloqueur de publicités, un cadre
// non.
import { db } from '../data/db.js';
import { scope } from '../data/scope.js';
import { esc, eur, fmtDate, toast, openModal, closeModal, contactName } from '../ui.js';
import {
  CHANNELS, NIVEAUX_BTP, HONORAIRES_AMO, honorairesAmo, TVA_TAUX, couleurMission, stagesDe, tauxSuggere,
  FICHE_AMO, MATRICE_AMO, CRITERES_V5, coteBudget, coteDuree, coteLots, niveauSuggere, controleTaux,
} from '../data/schema.js';
import {
  enteteFiche, rappelFiche, pave, bloc, valeurs, pastilles, signatures, piedFiche, pageFiche,
} from './btp-fiche.js';

const KEY = 'btp';
const C = couleurMission('amo');
const teinte = `--m:${C.couleur};--m-clair:${C.clair};--m-encre:${C.encre}`;
const CANAUX_COURANTS = ['Recommandation client', 'Ancien client', 'Téléphone / autre', 'Site internet direct', 'Prospection directe'];

const TYPES_BIEN = ['Maison', 'Appartement', 'Immeuble', 'Local pro', 'Autre'];

// ------------------------------------------- Les cinq questions de la complexité
// Elles sont nées dans l'écran du référentiel le 08/12/2026 (Élodie : « alléger
// cette matrice et faciliter au maximum la compréhension de ce tableau qui est
// censé être un outil d'aide »). Le 11/12/2026 : « pour la partie complexité et
// honoraires je veux ce tableau » — la fiche projet les reprend.
//
// ⚠ ELLES SONT RENDUES ICI, UNE SEULE FOIS, ET PAS RECOPIÉES DANS LA FICHE. Deux
// jeux de questions sur le même barème auraient fini par diverger, et c'est tout
// le contraire du but que l'outil annonce lui-même : « deux chargés d'affaires
// doivent arriver au même résultat sur le même dossier ».
//
// ⚠ LES LIBELLÉS COURTS NE REMPLACENT PAS LE BARÈME. Les critères, leurs valeurs
// et leurs aides restent ceux de `CRITERES_V5` / `MATRICE_AMO` : le texte complet
// de la réponse choisie s'affiche sous la question quand il diffère du libellé
// court, et l'aide du critère reste dans la bulle du « ? ». Un critère ajouté au
// barème sans libellé court ici s'affiche avec ses textes complets — il ne
// disparaît pas.
export const QUESTIONS_COURTES_AMO = {
  budget: ['Quel budget de travaux ?', ['Moins de 40 k€', '40 à 120 k€', 'Plus de 120 k€']],
  lots: ['Combien de corps d’état ?', ['1 à 3', '4 à 6', '7 et plus']],
  duree: ['Combien de temps de chantier ?', ['Moins de 3 mois', '3 à 6 mois', 'Plus de 6 mois']],
  intensite: ['Quelle présence attend le client ?', ['Aux étapes clés', 'Chaque semaine', 'Très fréquente']],
  contraintes: ['Le contexte est-il compliqué ?', ['Simple', 'Avec des tiers', 'Très contraint']],
};

// `cote(c, i)` rend la note du critère ou `null` ; `deduit(c, i)` dit si elle
// vient de l'étape précédente plutôt que d'un clic ; `ref(c, i)` est ce qu'on
// écrit dans `data-crit` — l'INDEX pour le référentiel, la CLÉ pour la fiche
// projet, parce que leurs deux gestionnaires de clic lisent l'un ou l'autre.
//
// ⚠ `?? null` RAMÈNE `undefined` À `null`. La fiche garde ses cotations dans un
// objet où un critère jamais touché est absent : sans ce repli, `undefined === k`
// étant faux partout, la question se serait affichée non répondue même cochée.
export function questionsComplexite({ criteres, cote, deduit = () => false, ref = (c, i) => i }) {
  return `<ol class="mx-questions">${criteres.map((c, i) => {
    const q = QUESTIONS_COURTES_AMO[c.key];
    const n = cote(c, i) ?? null;
    return `<li class="mx-q${n === null ? '' : ' fait'}">
      <div class="mx-q-tete"><span class="mx-num">${n === null ? i + 1 : '✓'}</span>
        <b>${esc(q ? q[0] : c.label)}</b>
        ${deduit(c, i) ? '<em class="mx-deduit">déduit</em>' : ''}
        ${c.aide ? `<span class="mx-aide bulle-aide" tabindex="0" role="button" aria-label="${esc(c.aide)}" data-aide="${esc(c.aide)}">?</span>` : ''}</div>
      <div class="mx-choix" role="radiogroup" aria-label="${esc(c.label)}">${c.valeurs.map((val, k) =>
        `<button type="button" class="${n === k ? 'on' : ''}" data-crit="${esc(ref(c, i))}" data-score="${k}"
          role="radio" aria-checked="${n === k}" title="${esc(val)}">
          <span>${esc(q ? q[1][k] : val)}</span><i>${k} pt${k > 1 ? 's' : ''}</i></button>`).join('')}</div>
      ${n !== null && q && c.valeurs[n] !== q[1][n] ? `<p class="mx-detail">${esc(c.valeurs[n])}</p>` : ''}
    </li>`;
  }).join('')}</ol>`;
}

// ------------------------------------------------------- Le calculateur d'honoraires
// Deux saisies libres — le montant des travaux TTC et le taux — et trois résultats :
// honoraires HT, TVA, honoraires TTC. Le taux n'est pas enfermé dans les quatre
// valeurs de la matrice : elle en suggère un, le manuel prévoit lui-même d'en retenir
// un autre, et un devis peut se négocier à 6,5 %.
//
// Les champs et les résultats sont rendus séparément, exprès : la frappe ne redessine
// que les résultats, sinon le curseur sauterait du champ à chaque chiffre saisi.

// Les centimes ne s'affichent que lorsqu'il y en a : « 6 000 € » plutôt que
// « 6 000,00 € », mais « 6 787,50 € » quand le taux tombe juste.
const euro = (n) => (Number.isInteger(n)
  ? eur(n)
  : eur(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

export function champsHonoraires({ travaux, taux, idTravaux = 'hono-travaux', idTaux = 'hono-taux' }) {
  return `<div class="hono-saisie">
    <label class="mail-champ"><span>Montant des travaux TTC</span>
      <!-- ⚠ PAS DE MONTANT D'EXEMPLE ICI (25/09/2026, demandé par Mickael :
           « on a l'impression que c'est déjà rempli »). Dans un champ de nombre,
           un texte d'exemple grisé se lit comme une valeur saisie — et celui-ci
           ouvre un simulateur d'honoraires, où croire qu'un montant est posé
           fait lire un résultat qui n'existe pas. -->
      <input type="number" id="${idTravaux}" min="0" step="1000" inputmode="decimal"
        value="${esc(travaux ?? '')}"></label>
    <label class="mail-champ"><span>Taux d'honoraires</span>
      <span class="hono-pct">
        <input type="number" id="${idTaux}" min="0" max="100" step="0.1" inputmode="decimal"
          value="${esc(taux ?? '')}" placeholder="5"><b>%</b>
      </span></label>
  </div>`;
}

export function resultatsHonoraires(travaux, taux, suggere) {
  const montant = Number(travaux) || 0;
  const t = Number(taux) || 0;
  const h = honorairesAmo(montant, t);
  const pret = montant > 0 && t > 0;
  return `
    ${suggere && Number(suggere) !== t
      ? `<p class="hono-note">La cotation suggère <button type="button" class="hono-sug" data-taux="${suggere}">${suggere} %</button>.</p>`
      : ''}
    <table class="hono-tab"><tbody>
      <tr><th>Honoraires HT</th><td>${pret ? euro(h.ht) : '—'}</td></tr>
      <tr><th>TVA ${TVA_TAUX} %</th><td>${pret ? euro(h.tva) : '—'}</td></tr>
      <tr class="ttc"><th>Honoraires TTC</th><td>${pret ? euro(h.ttc) : '—'}</td></tr>
    </tbody></table>
    ${!pret ? '<p class="hono-note">Renseignez le montant des travaux et le taux.</p>' : ''}
    ${h.sousMinimum
      ? `<p class="hono-note alerte">${euro(h.ht)} HT : sous le minimum d'honoraires du cabinet, ${eur(HONORAIRES_AMO.minimum)} HT.</p>`
      : ''}`;
}
// ------------------------------------------------------------------ L'impression
// La fiche decouverte AMO a ete RETIREE le 25/09/2026 : elle est remplacee par la
// fiche projet (`btp-projet.js`), qui porte les deux metiers en un seul parcours.
// Ce fichier garde le calculateur d'honoraires et la mise en page imprimee, tous
// deux appeles depuis la fiche projet et l'ecran AMO.
//
// ⚠ LA FEUILLE AMO IMPRIMAIT LA GRILLE DE L'EXPERTISE, ET AUCUN CHIFFRE
// (constate le 08/12/2026, repare le meme jour). La copie enregistree par la
// fiche projet (`copie()`, btp-projet.js) garde les cotations AMO BRUTES
// (`cotesAmo`) mais n'ecrit ni le score, ni les taux, ni les honoraires ; son
// champ `cotes` est toujours la grille EXPERTISE, pour le formulaire. La feuille
// lisait `f.cotes`, `f.score`, `f.taux_suggere`, `f.taux_final`, `f.tva` et
// `f.honoraires_ttc` : elle sortait donc avec les cinq criteres de l'expertise,
// « undefined / 10 » et deux tirets.
//
// ⚠ ELLE RECALCULE DONC, ELLE NE LIT PLUS DES CHIFFRES FIGES. Les cotations
// suffisent : le score en decoule, le taux suggere aussi, et les honoraires se
// deduisent du montant des travaux. Tout passe par les fonctions du schema
// (`tauxSuggere`, `honorairesAmo`, `niveauSuggere`, `controleTaux`), celles-la
// memes que l'ecran : un second calcul ici aurait fini par diverger de ce que
// le charge d'affaires a vu.
//
// ⚠ LA COTATION AUTOMATIQUE EST REPRODUITE A L'IDENTIQUE (`autoAmo`,
// btp-projet.js) : budget, lots et duree se deduisent quand la case n'a pas ete
// cochee a la main. Les deux autres criteres ne se deduisent de rien, et une
// cotation incomplete est DITE sous la grille plutot que comptee comme des
// zeros — un score de 4 sur une grille a moitie vide se lirait comme un score.
export function ficheHtml(f) {
  const leDate = (d) => (d ? fmtDate(d) : '');

  const auto = (cle) => (cle === 'budget' ? coteBudget(f.budget_ht)
    : cle === 'lots' ? coteLots((f.travaux || []).length)
      : cle === 'duree' ? coteDuree(f.date_debut, f.date_fin) : null);
  const cotation = CRITERES_V5.map((c) => {
    const pose = f.cotesAmo?.[c.key];
    const main = pose === 0 || pose === 1 || pose === 2;
    const n = main ? pose : auto(c.key);
    return { ...c, n, deduit: !main && n !== null };
  });
  const cotees = cotation.filter(c => c.n !== null);
  const score = cotees.reduce((t, c) => t + c.n, 0);
  const sug = tauxSuggere(score);
  // Le taux retenu vient de l'affaire (`fields.taux_amo`, repris par
  // `ficheAJour`). Sans lui — fiche d'avant —, on imprime le taux suggere et on
  // le dit : annoncer un taux retenu qui n'a jamais ete arbitre serait pire que
  // de ne rien annoncer.
  const retenu = f.taux_final === 0 || Number(f.taux_final) ? Number(f.taux_final) : null;
  const taux = retenu ?? sug.taux;
  const hono = Number(f.budget_ht) > 0 && taux > 0
    ? honorairesAmo(f.budget_ht, taux)
    // Fiche d'avant le calcul : seul le montant de l'affaire est connu. Il
    // passe par la MEME fonction (100 % de lui-meme) pour que la TVA et
    // l'arrondi soient ceux du devis, et non un second calcul.
    : honorairesAmo(Number(f.honoraires_ht ?? f.honoraires) || 0, 100);
  const ctrl = controleTaux(sug.taux, taux, f.motif);
  const niveau = f.niveau || niveauSuggere(score)?.label || '';
  const points = f.points || niveauSuggere(score)?.points || '';

  const corps = `
<div class="page">
  ${enteteFiche({
    sous: "Assistance à Maîtrise d'Ouvrage",
    reperes: [['Établie le', leDate(f.etablie_le)], ['Étape', f.etape],
      ["Chargé d'affaires", f.charge]],
  })}

  ${pave([
    ['Mission retenue', niveau],
    ['Honoraires HT', hono.ht ? eur(hono.ht) : ''],
    [retenu === null ? "Taux suggéré" : "Taux d'honoraires", `${taux} %`],
    ['Démarrage souhaité', leDate(f.date_debut)],
  ])}

  ${bloc({
    n: 1, titre: 'Le client',
    dedans: `<div class="trois">${valeurs([
      ['Nom / société', f.client], ['Téléphone', f.telephone], ['E-mail', f.email],
      ['Origine du lead', f.canal], ['Adresse du projet', f.adresse],
      ['Occupation pendant travaux', f.occupation],
    ])}</div>`,
  })}

  ${bloc({
    n: 2, titre: 'Le projet', clair: true,
    dedans: `
      <div class="trois">${valeurs([['Type de bien', f.type_bien],
    ['Surface', f.surface], ['Année de construction', f.annee]])}</div>
      <div style="margin-top:1mm">${pastilles(f.travaux, { vide: 'travaux non renseignés' })}</div>
      ${f.description ? `<p class="cit" style="margin-top:2mm">${esc(f.description)}</p>` : ''}`,
  })}

  ${bloc({
    n: 3, titre: 'Budget et calendrier',
    dedans: `<div class="quatre">${valeurs([
      ['Budget travaux TTC estimé', f.budget_ht ? eur(f.budget_ht) : ''],
      ['Budget maximum client', f.budget_max ? eur(f.budget_max) : ''],
      ['Démarrage souhaité', leDate(f.date_debut)],
      ['Fin souhaitée', leDate(f.date_fin)],
    ])}</div>`,
  })}

  ${bloc({
    n: 4, titre: "L'accompagnement attendu", clair: true,
    dedans: `
      <div class="v"><span>État d'avancement du projet</span></div>
      <div style="margin-bottom:3mm">${pastilles(f.avancement, { vide: 'non renseigné' })}</div>
      <div class="v"><span>Besoin d'accompagnement</span></div>
      <div style="margin-bottom:3mm">${pastilles(f.besoins, { vide: 'non renseigné' })}</div>
      <div class="v"><span>Risques et contraintes</span></div>
      <div>${pastilles(f.risques, { vide: 'aucun signalé' })}</div>`,
  })}

  <div class="blanc"></div>
  ${signatures("Le chargé d'affaires", "Le maître d'ouvrage", {
    sousGauche: [f.charge, leDate(f.etablie_le) && `le ${leDate(f.etablie_le)}`].filter(Boolean).join(' — '),
    sousDroite: 'Lu et approuvé, précédé de la date',
  })}
  ${piedFiche()}
</div>

<div class="page">
  ${rappelFiche({
    client: f.client || '—',
    quoi: [niveau, leDate(f.etablie_le) && `établie le ${leDate(f.etablie_le)}`].filter(Boolean).join(' · '),
  })}

  ${bloc({
    n: 5, titre: 'Score de complexité', note: 'manuel opérationnel V5 (§41)',
    dedans: `
      <table>
        <thead><tr><th>Critère</th><th>0 point</th><th>1 point</th><th>2 points</th></tr></thead>
        <tbody>${cotation.map(c => `<tr><th>${esc(c.label)}${c.deduit
    ? '<br><i style="font-weight:400">déduit de la saisie</i>' : ''}</th>${c.valeurs.map((lbl, n) =>
      `<td class="${c.n === n ? 'on' : ''}">${esc(lbl)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
      ${cotees.length < CRITERES_V5.length
    ? `<p class="note">Cotation incomplète : ${cotees.length} critère${cotees.length > 1 ? 's' : ''} sur ${CRITERES_V5.length}. Le score ci-dessous ne compte que ceux-là.</p>`
    : ''}
      <p class="note">${esc(MATRICE_AMO.reserve)}</p>`,
  })}

  ${pave([
    ['Score', `${score} / 10`],
    ['Taux suggéré', `${sug.taux} %`],
    ['Taux retenu', retenu === null ? '' : `${retenu} %`],
    ['Niveau de mission', niveau],
  ])}

  ${bloc({
    n: 6, titre: 'Honoraires', clair: true,
    dedans: `
      <div class="quatre">${valeurs([
      ['Montant des travaux TTC', f.budget_ht ? eur(f.budget_ht) : ''],
      ['Honoraires HT', hono.ht ? eur(hono.ht) : ''],
      [`TVA ${TVA_TAUX} %`, hono.tva ? eur(hono.tva) : ''],
      ['Honoraires TTC', hono.ttc ? eur(hono.ttc) : ''],
    ])}</div>
      <div class="deux">${valeurs([
      ['Points de charge', points],
      ['Dérogation au taux suggéré', ctrl.ecart ? (f.motif || 'motif non renseigné') : null],
    ])}</div>
      ${hono.sousMinimum
    ? `<p class="note">Honoraires inférieurs au minimum du cabinet (${eur(HONORAIRES_AMO.minimum)} HT).</p>` : ''}
      ${ctrl.validationDirection
    ? `<p class="note">Taux inférieur à ${ctrl.plancher} % : validation de la direction obligatoire.</p>` : ''}
      ${ctrl.ecart && ctrl.motifManquant
    ? '<p class="note">Le taux retenu s’écarte du taux suggéré sans motif écrit.</p>' : ''}
      ${retenu === null
    ? '<p class="note">Aucun taux retenu enregistré : les honoraires ci-dessus sont calculés au taux suggéré.</p>' : ''}`,
  })}

  <div class="blanc"></div>
  ${piedFiche()}
</div>`;
  return pageFiche({ titre: `Fiche de mission AMO — ${f.client}`, couleurs: C, corps });
}
