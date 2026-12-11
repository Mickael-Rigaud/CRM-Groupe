// L'impression des fiches du cabinet : le mécanisme, et l'habillage commun.
//
// PAS DE BIBLIOTHÈQUE PDF
// Une fiche est une page HTML mise en page pour l'A4, rendue dans un cadre invisible
// et confiée à l'impression du navigateur : « Enregistrer au format PDF » y est une
// destination comme une autre. Un cadre plutôt qu'une fenêtre séparée — une fenêtre
// s'ouvre au bon vouloir du bloqueur de publicités, un cadre non.
//
// LA MARGE DE PAGE EST NULLE, ET C'EST VOULU
// Tant que `@page` a une marge, le navigateur s'en sert pour écrire son propre
// en-tête (le titre, l'adresse) et son pied de page (la date, le numéro de page) —
// sur une fiche remise au client, ça n'a rien à y faire. À marge nulle, il n'a plus
// où les poser et les abandonne. Les vraies marges sont alors portées par `.page`,
// qui porte aussi la coupure plutôt que de la subir.
//
// ⚠ LA MISE EN PAGE A ÉTÉ REFAITE LE 08/12/2026 (Élodie : « je veux que l'on
// modifie la mise en page et le visuel de la fiche de mission », puis, sur une
// première planche reprenant le bon d'attachement RGD : « non je veux un tout
// autre style »). Quatre mises en page proposées, la **C** retenue — celle qui
// reprend la fiche projet de l'écran : un pavé de mission en couleur pleine,
// puis des rubriques numérotées en pastille. Ce qui a été ÉCARTÉ avec elle, et
// qu'il ne faut pas réintroduire par petites touches :
//   - les traits à remplir sous les valeurs (un document rempli n'est pas un
//     formulaire vierge) ;
//   - les en-têtes de tableau en aplat noir ;
//   - les cases carrées à cocher, et les murs de cases non cochées : seul ce
//     qui a été retenu s'imprime, en pastilles ;
//   - les cadres de signature.
//
// ⚠ LA FEUILLE PORTE LA COULEUR DU MÉTIER (demandé dans la foulée) : cyan pour
// l'expertise, orange pour l'AMO. Elle vient de `couleurMission` dans chaque
// module de mise en page — la même source que les pastilles de l'écran Missions
// et que la fiche projet. Aucune couleur de métier n'est écrite ici.
//
// ⚠ DEUX PAGES, DEUX PUBLICS (décidé le 08/12) : la page 1 est remise au client
// et signée ; la page 2 est interne — qualification, points de charge, contrôles
// avant attribution. Elle le DIT en haut, sinon elle se remet par mégarde.
import { esc } from '../ui.js';

export const LOGO = new URL('../../assets/logos/btp-complet.png', import.meta.url).href;

export const CABINET_PIED = {
  ligne1: 'BTP Expertise — Expertise technique du bâtiment & Assistance à Maîtrise d’Ouvrage',
  ligne2: '18 rue Masséna, 06000 Nice · 06 81 65 15 91 · btpexpertise.fr',
};

// ⚠ SUR TÉLÉPHONE, LA PAGE N'A PAS DE HAUTEUR IMPOSÉE (11/12/2026, Élodie :
// « sur le téléphone quand je veux enregistrer ou imprimer la fiche de la
// mission il y a une page blanche vierge entre chaque page »). `.page` mesure
// exactement une feuille A4 (210 × 296 mm) parce que `@page` a une marge
// nulle : l'ordinateur la respecte. L'iPhone non — il garde ses propres
// marges, la page déborde de quelques millimètres, et ce débord part seul sur
// une feuille blanche, une fois par page. Sur téléphone, la page prend donc la
// hauteur de son contenu ; la coupure entre les
// deux pages reste (`break-before`). Le pied suit le contenu au lieu d'être
// calé en bas de feuille : c'est le seul changement visible.
// ⚠ LA LARGEUR, ELLE, RESTE 210 mm (corrigé le jour même). La première
// version la passait en `auto` : la fiche s'imprime depuis un cadre invisible
// de largeur NULLE, la page n'avait donc plus aucune largeur, et l'iPhone
// sortait une seule feuille vierge.
// ⚠ PAS REPRODUCTIBLE D'ICI : Chrome réduit la page pour la faire tenir quand
// on lui impose des marges, Safari iOS non. Lu au moment où la fiche est
// produite, dans la fenêtre du CRM (pas dans le cadre d'impression).
const surTelephone = () => !!globalThis.matchMedia?.('(pointer: coarse)')?.matches;

export const styleFiche = (c) => `
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  /* ⚠ LES FONDS DOIVENT S'IMPRIMER, ET LE NAVIGATEUR NE LES IMPRIME PAS PAR
     DÉFAUT. Le pavé de mission est du blanc sur couleur pleine : sans ceci, il
     sortirait blanc sur blanc, c'est-à-dire vide. */
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font-family: "Segoe UI", Arial, Helvetica, sans-serif;
    font-size: 10pt; line-height: 1.38; color: #253341;
    --m: ${c.couleur}; --mi: ${c.encre}; --mc: ${c.clair};
    /* L'aplat plein du pave a sa propre couleur dans MISSIONS_BTP : l'encre du
       metier sortait BRUNE en AMO. Repli sur l'encre si elle manque. */
    --mp: ${c.pave || c.encre}; }
  .page { width: 210mm; min-height: 296mm; padding: 11mm 14mm 8mm;
    display: flex; flex-direction: column; }
  .page + .page { break-before: page; page-break-before: always; }
  ${surTelephone() ? '.page { min-height: 0; } .blanc { flex: none; height: 6mm; }' : ''}

  /* L'en-tête de la page 1 */
  .tete { display: flex; align-items: flex-start; gap: 8mm;
    padding-bottom: 3.2mm; border-bottom: .5pt solid #DDE4EB; }
  .tete img { height: 14mm; width: auto; display: block; }
  .tete .t { flex: 1; min-width: 0; }
  .tete h1 { margin: 0; font-size: 19pt; font-weight: 200; letter-spacing: -.02em; }
  .tete h1 b { font-weight: 600; }
  .tete .sous { font-size: 9.6pt; color: var(--mi); font-weight: 600; margin-top: 1.4mm; }
  .tete .ref { text-align: right; font-size: 8.4pt; color: #8695A5; line-height: 1.6; white-space: nowrap; }
  .tete .ref b { color: #253341; font-weight: 600; }

  /* Le rappel en tête de la page interne */
  .rappel { display: flex; align-items: center; gap: 6mm; padding-bottom: 3mm;
    border-bottom: .5pt solid #DDE4EB; }
  .rappel img { height: 9mm; width: auto; display: block; }
  .rappel .q { flex: 1; min-width: 0; font-size: 9.4pt; }
  .rappel .q b { font-weight: 600; }
  .rappel .q span { display: block; font-size: 8.2pt; color: #8695A5; }
  .rappel .mention { font-size: 8pt; font-weight: 700; letter-spacing: .7pt;
    text-transform: uppercase; color: #B4232A; border: .9pt solid #B4232A;
    border-radius: 1.4mm; padding: 1.2mm 2.6mm; white-space: nowrap; }

  /* Le pavé de mission, en couleur pleine */
  .pave { background: var(--mp); color: #fff; border-radius: 2.4mm;
    padding: 3.2mm 4.4mm; margin-top: 2.6mm; }
  .pave .v span { color: rgba(255,255,255,.62); }
  .pave .v b { color: #fff; font-size: 11.5pt; }
  .pave .v { margin: 0; }

  /* Les rubriques */
  .bloc { background: #F7FAFC; border-radius: 2.4mm; padding: 3.2mm 4.4mm; margin-top: 2.2mm; }
  .bloc.clair { background: #fff; border: .5pt solid #DDE4EB; }
  .bloc > h2 { margin: 0 0 2.2mm; font-size: 10.5pt; font-weight: 600; letter-spacing: -.01em;
    display: flex; align-items: center; gap: 3mm; }
  .bloc > h2 i { font-style: normal; width: 6.4mm; height: 6.4mm; border-radius: 50%; flex: none;
    background: var(--mc); color: var(--mi); font-size: 8.6pt; font-weight: 700;
    display: grid; place-items: center; }
  .bloc > h2 em { margin-left: auto; font-style: normal; font-size: 8.4pt; color: #8695A5;
    font-weight: 400; }

  /* Un couple intitulé / valeur : l'intitulé petit et gris, la valeur en gras.
     ⚠ PAS DE TRAIT SOUS LA VALEUR : c'est ce qui distingue un document rempli
     d'un formulaire à remplir. */
  .v { margin-bottom: 2mm; min-width: 0; }
  /* ⚠ L'INTERLIGNE DES VALEURS EST SERRE EXPRES. Une valeur, c'est un intitule
     en capitales et une ligne de reponse : a l'interligne du corps de texte
     (1.38), chaque rangee coutait 1,6 mm de trop, et la page 1 de l'expertise
     mesurait 295 mm pour 296 disponibles - un desordre releve en plus la
     faisait deborder. Serre, elle tombe a 285 et encaisse deux lignes de plus. */
  .v span { display: block; font-size: 7.6pt; line-height: 1.2; letter-spacing: .7pt; text-transform: uppercase;
    color: #8695A5; margin-bottom: .5mm; }
  .v b { font-weight: 600; font-size: 10pt; line-height: 1.28; overflow-wrap: anywhere; }
  .v b.rien { color: #A9B4C0; font-weight: 400; }
  .deux { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 0 9mm; }
  .trois { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 0 8mm; }
  .quatre { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 0 7mm; }

  .tag { display: inline-block; background: var(--mc); color: var(--mi); border-radius: 2px;
    padding: .9mm 2.6mm; font-size: 9pt; font-weight: 600; margin: 0 1.6mm 1.6mm 0; }
  .tag.gris { background: #EFF3F7; color: #51616F; font-weight: 400; }
  .rien-tag { font-size: 9pt; color: #A9B4C0; }
  /* Le sous-intitule d'un groupe de pastilles, quand une rubrique en porte
     plusieurs : meme graisse que l'intitule d'une valeur, sans sa marge. */
  .sv { font-size: 7.6pt; letter-spacing: .7pt; text-transform: uppercase; color: #8695A5;
    margin: 0 0 1.4mm; }
  .sv + div { margin-bottom: 2.6mm; }

  /* Un tableau de cabinet : filets fins, en-tête discret, pas de quadrillage. */
  table { width: 100%; border-collapse: collapse; font-size: 9pt; }
  thead th { text-align: left; font-weight: 700; font-size: 7.6pt; letter-spacing: .7pt;
    text-transform: uppercase; color: #8695A5; padding: 0 2.5mm 1.6mm 0;
    border-bottom: .9pt solid #253341; vertical-align: bottom; }
  tbody th { text-align: left; font-weight: 600; padding: 1.6mm 2.5mm 1.6mm 0; vertical-align: top; }
  tbody td { padding: 1.6mm 2.5mm 1.6mm 0; vertical-align: top; border-bottom: .5pt solid #DDE4EB; }
  tbody th { border-bottom: .5pt solid #DDE4EB; }
  tbody tr:last-child td, tbody tr:last-child th { border-bottom: 0; }
  tbody b { font-weight: 600; }
  tbody i { font-style: normal; color: #7A8794; }
  /* La case retenue d'une grille de cotation. */
  td.on { background: var(--mc); color: var(--mi); font-weight: 600; }

  .cit { margin: 0; padding: 0 0 0 4mm; border-left: 1.6pt solid var(--m);
    font-size: 9.6pt; color: #3A4856; }
  .note { margin: 3mm 0 0; font-size: 8.6pt; color: #8A6D3B; }
  .blanc { flex: 1; }

  /* Signature : deux traits et un nom, rien de plus. */
  .sig { display: grid; grid-template-columns: 1fr 1fr; gap: 14mm; margin-top: 5mm; }
  .sig div { display: flex; flex-direction: column; }
  .sig b { display: block; font-size: 9.4pt; }
  .sig p { margin: .6mm 0 0; color: #8695A5; font-size: 8.2pt; }
  .sig u { display: block; margin-top: 11mm; border-top: .9pt solid #253341; text-decoration: none; }
  footer { margin-top: 4mm; font-size: 7.4pt; color: #8695A5;
    display: flex; justify-content: space-between; gap: 6mm; }

  @media print { .bloc, .pave, table, .sig, .tete, .rappel { break-inside: avoid; } }
`;

export const enteteFiche = ({ sous, reperes }) => `
<div class="tete">
  <img src="${LOGO}" alt="BTP Expertise">
  <div class="t"><h1>Fiche de <b>mission</b></h1><div class="sous">${esc(sous)}</div></div>
  <div class="ref">${reperes.map(([k, v]) => `${esc(k)} <b>${esc(v)}</b>`).join('<br>')}</div>
</div>`;

// L'en-tête de la page interne : de quoi savoir de quelle affaire il s'agit si
// la feuille se détache, et la mention qui empêche de la remettre au client.
export const rappelFiche = ({ client, quoi }) => `
<div class="rappel">
  <img src="${LOGO}" alt="BTP Expertise">
  <div class="q"><b>${esc(client)}</b><span>${esc(quoi)}</span></div>
  <span class="mention">Page interne — ne pas remettre au client</span>
</div>`;

export const pave = (cellules) => `
<div class="pave"><div class="quatre">${valeurs(cellules)}</div></div>`;

export const bloc = ({ n, titre, note, clair, dedans }) => `
<div class="bloc${clair ? ' clair' : ''}">
  <h2><i>${esc(n)}</i>${esc(titre)}${note ? `<em>${esc(note)}</em>` : ''}</h2>
  ${dedans}
</div>`;

// ⚠ UNE VALEUR VIDE S'IMPRIME QUAND MÊME, en gris et dite « non renseigné ».
// Le papier ne montre pas qu'il manque quelque chose : une case blanche se lit
// comme une réponse, et personne ne va vérifier dans le CRM ce qu'elle voulait
// dire. Passer `null` comme intitulé saute la cellule — c'est ce qui permet de
// laisser une colonne libre dans une grille.
export const valeurs = (liste) => liste.filter(Boolean).map(([k, v]) => `
  <div class="v"><span>${esc(k)}</span>${v || v === 0
    ? `<b>${esc(v)}</b>` : '<b class="rien">non renseigné</b>'}</div>`).join('');

/**
 * Les pastilles d'une rubrique à choix multiples.
 *
 * ⚠ SEUL CE QUI A ÉTÉ RETENU S'IMPRIME. Les murs de cases non cochées ont été
 * écartés le 08/12/2026 avec la maquette C : sur une feuille remise au client,
 * trente cases vides sont du bruit, et la feuille n'est plus un questionnaire
 * qu'on remplit en rendez-vous — elle est éditée après coup depuis le CRM.
 *
 * ⚠ CONSÉQUENCE HEUREUSE, ET IL FAUT LA GARDER : une valeur retenue qui n'est
 * PLUS dans la liste des options s'imprime quand même, puisqu'on imprime les
 * réponses et non la liste. C'est ce que l'ancienne fonction `cases` obtenait
 * à grand-peine en rajoutant les intrus en bout de liste. Le cas arrive dès
 * qu'une liste est découpée ou qu'une ancienne saisie porte un libellé
 * abandonné.
 *
 * `tous` n'est donné QUE sur la page interne, où la liste complète a un sens :
 * le reste s'imprime alors en gris, pour qu'on voie ce qui a été écarté.
 */
export const pastilles = (retenus, { tous = null, vide = 'aucun' } = {}) => {
  const pris = (retenus || []).filter(Boolean);
  if (!pris.length && !tous) return `<span class="rien-tag">${esc(vide)}</span>`;
  const autres = tous ? tous.filter(x => !pris.includes(x)) : [];
  return pris.map(x => `<span class="tag">${esc(x)}</span>`).join('')
    + autres.map(x => `<span class="tag gris">${esc(x)}</span>`).join('');
};

export const signatures = (gauche, droite, { sousGauche = '', sousDroite = '' } = {}) => `
<div class="sig">
  <div><b>${esc(gauche)}</b><p>${esc(sousGauche)}</p><u></u></div>
  <div><b>${esc(droite)}</b><p>${esc(sousDroite)}</p><u></u></div>
</div>`;

export const piedFiche = () => `
<footer><span>${esc(CABINET_PIED.ligne1)}</span><span>${esc(CABINET_PIED.ligne2)}</span></footer>`;

export const pageFiche = ({ titre, couleurs, corps }) => `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>${esc(titre)}</title>
<style>${styleFiche(couleurs)}</style></head><body>${corps}</body></html>`;

// Le seul point d'entrée pour imprimer la fiche d'une affaire. La mise en page est
// choisie par le métier écrit dans la fiche — les fiches d'avant, qui ne le disent
// pas, sont des AMO. Le module de mise en page n'est chargé qu'ici, au moment du
// clic : les espaces qui n'impriment jamais de fiche n'ont pas à le télécharger.
export async function imprimerFicheDeal(fiche) {
  const mod = await import(fiche?.metier === 'expertise' ? './btp-expertise.js' : './btp-amo.js');
  imprimerPage(mod.ficheHtml(fiche));
}

// On attend le chargement avant d'imprimer : sans cela le logo manque à la feuille.
/**
 * ⚠ LE SECOND ARGUMENT EST LE NOM DU FICHIER PROPOSE (14/10/2026) : « Enregistrer
 * au format PDF » nomme le fichier d'apres le titre du document imprime.
 * ⚠ ON POSE LE TITRE DES DEUX COTES, ET C'EST ASSUME : le document de l'iframe
 * porte deja le sien, mais selon le navigateur c'est celui de la PAGE qui
 * imprime qui est retenu. Lequel exactement n'a pas pu etre mesure d'ici — la
 * boite d'impression n'est pas observable —, donc on couvre les deux plutot que
 * de parier. Sans titre passe, rien ne bouge : les appelants d'avant gardent
 * exactement leur comportement.
 * ⚠ ET IL SE REMET SUR `afterprint`, JAMAIS JUSTE APRES `print()` — DEFAUT
 * CONSTATE : la premiere version restaurait dans le `finally`, et la boite
 * d'impression proposait encore « CRM Groupe — … ». Le navigateur lit le titre
 * APRES l'appel, donc une restauration immediate lui redonne celui du CRM avant
 * qu'il ait regarde. ⚠ ET LE PREMIER CONTROLE N'A PAS VU CE DEFAUT parce qu'il
 * lisait `document.title` AVANT que `print()` soit appele : il prouvait que le
 * titre etait pose, pas qu'il l'etait encore au bon moment. Celui qui le
 * trouve espionne `print` et lit le titre DEPUIS l'appel.
 * ⚠ UN FILET LONG RESTE : si aucun `afterprint` n'arrive — rien ne le garantit
 * — le titre revient au bout d'une minute. Un onglet qui garderait le nom d'un
 * client en titre serait un defaut visible par-dessus le marche.
 */
export function imprimerPage(html, titre = null) {
  const titreAvant = document.title;
  if (titre) document.title = titre;
  // Une seule remise : trois chemins y mènent, et la seconde reposerait un
  // titre que l'écran aurait pu changer entre-temps.
  let rendu = false;
  const rendreLeTitre = () => {
    if (!titre || rendu) return;
    rendu = true;
    document.title = titreAvant;
  };
  const cadre = document.createElement('iframe');
  cadre.setAttribute('aria-hidden', 'true');
  cadre.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(cadre);
  cadre.onload = () => {
    const f = cadre.contentWindow;
    const lancer = () => {
      f.addEventListener('afterprint', rendreLeTitre, { once: true });
      window.addEventListener('afterprint', rendreLeTitre, { once: true });
      try { f.focus(); f.print(); }
      finally {
        setTimeout(() => cadre.remove(), 1000);
        setTimeout(rendreLeTitre, 60000);
      }
    };
    if (f.document.readyState === 'complete') lancer();
    else f.addEventListener('load', lancer, { once: true });
  };
  cadre.srcdoc = html;
}
