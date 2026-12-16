// Affaires : fiche détaillée (modale), création / édition, changement d'étape, gagné / perdu.
import { CONFIG } from '../config.js';
import { db } from '../data/db.js';
import { scope } from '../data/scope.js';
import { ACTIVITIES, CHANNELS, LOST_REASONS, stageOf, stageIndex, stagesDe, missionDe, couleurMission, estNouveauLead, etapeEquivalente, estEtapeFinale, etapeFinale, estEngagee } from '../data/schema.js';
import { esc, eur, openModal, closeModal, renderForm, readForm, refField, bindRefFields, toast, fmtDate, fmtDateTime, userName, marqueResponsable, contactName, dealParty, actBadge, daysSince, confirm } from '../ui.js';
import { livrablesDuProjet, livrablesDuMetier, estFinalise } from '../data/btp-documents.js';
import { documentsSection, bindDocuments, docsOf } from '../documents.js';
import { estAmoHenrri, blocHenrri, lierHenrri, etatHenrri } from '../henrri.js';
import { blocFacturesBtp, lierFacturesBtp } from './btp-factures.js';
// ⚠ LA PRÉSENTATION EST CELLE DE LA FICHE CLIENT RGD, empruntée et non
// recopiée (25/09/2026, demandé par Mickael : « je veux la même présentation
// que les fiches client de RGD Renova »). `initiales`, `tuile` et `info`
// vivent dans `rgd-fiche.js` et servent aux trois fiches du CRM : trois
// présentations qui se ressemblent s'apprennent une fois.
import { initiales, tuile, info } from './rgd-fiche.js';
import { blocSimulateurFiche, feuDossier, FEUX } from './courtage-simulateur.js';
import { activityRowHtml, bindActivityRows, activityForm } from './activity.js';
// Ce que la fiche projet enregistre en plus des champs structurés, et où le
// ranger. Voir l'en-tête du module : la copie porte la plus grande partie de
// ce qui a été saisi, et rien ne l'affichait.
import { lignesDecouverte } from '../data/btp-decouverte.js';
import { jeterAffaireBtp } from '../data/btp-corbeille.js';
import { communeDuBien, candidatsDuSecteur } from '../data/btp-secteur.js';

// ⚠ TROIS RUBRIQUES, ET LA FACTURATION À PART (25/09/2026 : « sépare bien les
// informations du prospect et du projet et de la mission », « la facturation à
// part dans un onglet pour ne pas trop surcharger la fiche »).
//
// `act.fields` est une liste PLATE : elle dit quoi saisir, pas où le ranger.
// Cette table dit où. ⚠ Un champ qu'elle ne connaît pas tombe dans « Le
// projet » — c'est le repli qui fait que les autres activités (courtage,
// propulsion) gagnent la nouvelle présentation sans qu'il faille les classer
// une à une, et qu'un champ ajouté demain s'affiche au lieu de disparaître.
const RUBRIQUE = {
  // Ce que le prospect nous a dit de lui et d'où il vient.
  urgence: 'prospect',
  // ⚠ `contexte` EST LE PROFIL DU DEMANDEUR chez BTP Expertise : la fiche
  // projet y écrit le profil coché à la première étape. Il appartient donc au
  // prospect et non au projet, et la copie ne le redit pas (voir `dejaDits`) —
  // les deux lignes affichaient la même valeur sous deux intitulés.
  contexte: 'prospect',
  // Ce sur quoi on travaille.
  type_bien: 'projet', adresse: 'projet', adresse_chantier: 'projet',
  type_travaux: 'projet',
  code_postal: 'projet', ville: 'projet',
  montant_travaux: 'projet', budget_annonce: 'projet', delai_souhaite: 'projet',
  // Ce qu'on a vendu et comment on l'exécute.
  type_mission: 'mission', niveau: 'mission', taux_amo: 'mission',
  date_visite: 'mission', date_rapport: 'mission',
  // Et ce qui part dans l'onglet.
  facture_num: 'facture', facture_date: 'facture', paiement_date: 'facture',
  num_devis: 'facture', commission_reelle: 'facture',
};
const rubriqueDe = (cle) => RUBRIQUE[cle] || 'projet';

// ⚠ CHEZ BTP, « LE PROJET » SE LIT EN DEUX RUBRIQUES : le bien d'un cote, ce
// qu'on vient y traiter de l'autre (08/12/2026, la presentation demandee par
// Elodie les separe). Cette liste ne dit que le BIEN ; tout le reste de la
// rubrique « projet » tombe dans la seconde, qui est donc le repli — un champ
// ajoute demain s'affiche au lieu de disparaitre.
const BIEN_BTP = ['type_bien', 'adresse', 'annee', 'surface', 'pieces', 'occupation'];

// La fiche projet de BTP Expertise (prefixe fpb-).
//
// ⚠ LE BLOC VIT ICI ET NON DANS app.css : la fenetre s'ouvre hors de tout
// scope metier, et app.css est partage avec les autres sessions. C'est le
// meme choix que `STYLE_FICHE_CA` dans btp.js, d'ou ces valeurs sont reprises
// — meme degrade, memes halos a la derive, meme avatar a coins arrondis, meme
// pastille dont le point bat, memes pastilles de section.
//
// ⚠ LA TEINTE EST ECRITE EN DUR, PAS PRISE SUR `--accent-ink` : hors du scope
// BTP cette variable vaut le violet du groupe, et la colonne serait violette.
const STYLE_FICHE_BTP = `<style>
.modal.fpb { width: min(1180px, calc(100% - 32px)); border: 0; border-radius: 24px; overflow: clip; box-shadow: 0 40px 90px -40px rgba(0,20,40,.7); animation: fpb-monte .45s cubic-bezier(.2,.8,.2,1) both; }
.modal.fpb > .modal-head { display: none; }
.modal.fpb > .modal-body { padding: 0; }
@keyframes fpb-monte { from { transform: translateY(18px); } to { transform: none; } }
@keyframes fpb-derive { 0%, 100% { transform: translate(0, 0); } 50% { transform: translate(40px, 24px); } }
@keyframes fpb-pouls { 0%, 100% { box-shadow: 0 0 0 0 rgba(52,211,153,.55); } 50% { box-shadow: 0 0 0 6px rgba(52,211,153,0); } }
/* ⚠ LES COULEURS DU METIER (08/12/2026, Elodie : « si c'est un projet qui fait
   partie de l'AMO, je voudrais que ce soit aux couleurs de l'AMO »). Les trois
   officielles - vif, clair, encre - sont posees EN LIGNE sur la grille depuis
   MISSIONS_BTP (schema.js), comme le fait teinteMission dans tout l'espace
   BTP : elles ne peuvent donc pas diverger de l'ecran Missions. Seules les
   trois marches du degrade et le ton clair du texte sont ici, derivees des
   memes : il n'en existe pas d'autre source. */
.fpb-grille { display: grid; grid-template-columns: 310px minmax(0, 1fr);
  --fpb-a: #004B62; --fpb-b: #006B88; --fpb-c: #0092B8; --fpb-clair: #7FE0FF;
  --fpb-h1: rgba(0,187,246,.6); --fpb-h2: rgba(247,147,30,.5); }
/* L'AMO : UN APLAT, PAS UN DEGRADE (08/12/2026, Elodie : « je n'aime juste pas
   le degrade orange, il fait tres ancien et tres vieillot »). Huit colonnes
   essayees cote a cote sur la vraie fiche ; la retenue est celle dont les trois
   marches tiennent dans huit points de luminosite - l'orange est une couleur
   posee, pas une montee du brun vers le jaune. Les valeurs sont celles de la
   capture validee : ne pas les « harmoniser » avec la rampe de l'expertise.
   Le halo froid passe en second pour garder du relief - un halo orange sur un
   fond orange ne se voit pas. */
/* 11/12/2026, « enleve le brun qui reste partout dans l AMO » : les trois
   arrets du panneau etaient a 25,5 / 27,0 / 29,2 degres de teinte, en pleine
   bande brune (le brun retire etait a 33,5, le nouvel orange a 17,5). Ils
   passent a 17,7 / 19,0 / 20,5 A CLARTE EGALE (35,3 / 38,0 / 42,2 %) : le
   degrade garde exactement son relief, il n est que moins brun. */
.fpb-grille.est-amo { --fpb-a: #A83A0C; --fpb-b: #B8410A; --fpb-c: #CC4D0B; --fpb-clair: #FFD9A0;
  /* LES DEUX HALOS SONT CHAUDS ICI (08/12/2026, « passe les halos en chaud ») :
     sur un aplat, le halo froid de l'expertise se lisait comme une tache en bas
     de la colonne, la ou il se fondait dans un degrade. Le relief vient donc
     d'une lueur claire et d'un creux plus profond, tous deux dans l'orange. */
  --fpb-h1: rgba(255,196,120,.5); --fpb-h2: rgba(138,44,6,.5);
  /* Et l'accent de la fenetre, d'ou les onglets, « Ajouter » et les boutons
     communs tirent leur couleur. Formule reprise telle quelle de
     #rdc-hote[style*="--m"] (css/app.css) : une fenetre qui porte un metier se
     teinte deja comme ca dans l'application.
     ⚠ RIEN DE TEL SUR LA FICHE EXPERTISE : elle garde le cyan de l'espace BTP,
     celui qu'applyBrand pose. Elle a ete validee ainsi le 08/12 et la demande
     ne portait que sur l'AMO.
     ⚠ L'ENCRE NE SE RECALCULE PLUS (11/12/2026, « enleve le brun qui reste
     partout dans l'AMO ») : color-mix(orange 58%, #000) rend un BRUN, et
     c'est cette formule-la qui peignait le bandeau brun de la fiche de
     saisie. On lit l'encre du metier, posee sur le meme element.
     ⚠ PAS D'ACCENT GRAVE ICI : ce bloc de style est dans une chaine de
     gabarit, un seul la refermerait. */
  --accent: var(--m);
  --accent-2: color-mix(in srgb, var(--m) 82%, #000);
  --accent-soft: color-mix(in srgb, var(--m) 12%, #fff);
  --accent-ink: var(--m-encre);
  --on-accent: #fff; }
.fpb-apercu { position: relative; overflow: clip; color: #fff; background: linear-gradient(160deg, var(--fpb-a) 0%, var(--fpb-b) 55%, var(--fpb-c) 100%); }
.fpb-halo { position: absolute; border-radius: 50%; pointer-events: none; }
.fpb-halo-1 { width: 320px; height: 320px; top: -140px; right: -120px; background: radial-gradient(circle, var(--fpb-h1), transparent 65%); animation: fpb-derive 16s ease-in-out infinite; }
.fpb-halo-2 { width: 300px; height: 300px; bottom: -150px; left: -90px; background: radial-gradient(circle, var(--fpb-h2), transparent 65%); animation: fpb-derive 22s ease-in-out infinite reverse; }
.fpb-corps { position: relative; padding: 30px 26px; }
.fpb-sur { margin: 0; font-size: 11px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: var(--fpb-clair); }
.fpb-av { width: 88px; height: 88px; margin: 20px 0 14px; border-radius: 26px; display: grid; place-items: center; background: rgba(255,255,255,.16); border: 2px solid rgba(255,255,255,.4); font-family: var(--font-display); font-size: 32px; font-weight: 700; }
.fpb-apercu h2 { margin: 0; font-family: var(--font-display); font-size: 24px; font-weight: 700; letter-spacing: -.02em; color: #fff; overflow-wrap: anywhere; line-height: 1.2; }
.fpb-sous { margin: 4px 0 12px; color: rgba(255,255,255,.85); font-size: 14px; }
.fpb-etat { display: inline-flex; align-items: center; gap: 6px; padding: 4px 11px; border-radius: 999px; font-size: 12px; font-weight: 700; background: rgba(255,255,255,.92); color: #0E7A55; }
.fpb-etat i { width: 7px; height: 7px; border-radius: 50%; background: #12B886; animation: fpb-pouls 2s infinite; }
/* Une affaire close ne bat plus : le point se fige, et sa couleur dit l'issue. */
.fpb-etat.est-gagne i { animation: none; }
.fpb-etat.est-perdu { color: #B4232A; }
.fpb-etat.est-perdu i { background: #D64550; animation: none; }
.fpb-coord { list-style: none; margin: 20px 0 0; padding: 0; display: grid; gap: 9px; font-size: 13.5px; }
.fpb-coord li { display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: 6px; overflow-wrap: anywhere; }
.fpb-coord li > span:first-child { opacity: .8; }
/* Appeler ou écrire d’un clic depuis la colonne, sans le soulignement :
   la maquette ne portait que du texte, le geste est en plus. */
.fpb-coord a { color: #fff; text-decoration: none; }
.fpb-coord a:hover { text-decoration: underline; }
.fpb-jauge { margin-top: 22px; padding: 14px; border-radius: 16px; background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.24); display: grid; gap: 4px; }
.fpb-jauge-lbl { font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--fpb-clair); }
.fpb-jauge > b { font-family: var(--font-display); font-size: 26px; font-weight: 700; }
.fpb-jauge small { font-size: 12px; color: rgba(255,255,255,.85); }
/* ⚠ LE MONTANT EST CELUI DE L'AUTRE PRESENTATION, a la ligne pres : c'est lui
   qui sait qu'avant l'engagement on montre le budget annonce et apres ce qu'on
   a facture. Ses pastilles doivent donc se lire sur l'encre. */
/* Le nombre tient sa ligne : la pastille « Pas encore facturée » venait se
   serrer contre lui et se coupait en deux. */
.fpb-argent { display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 7px; }
.fpb-argent b { flex: 0 0 100%; font-family: var(--font-display); font-size: 26px; font-weight: 700; line-height: 1.15; }
.fpb-argent > span { font-size: 12px; color: rgba(255,255,255,.85); }
.fpb-argent .rgdf-tag { background: rgba(255,255,255,.16); border-color: rgba(255,255,255,.34); color: #fff; }
.fpb-argent .muted { color: rgba(255,255,255,.8); }
.fpb-barre { display: flex; height: 8px; border-radius: 99px; background: rgba(255,255,255,.2); overflow: hidden; margin: 4px 0 2px; }
.fpb-barre i { transition: width .5s cubic-bezier(.2,.8,.2,1); background: var(--fpb-clair); }
/* La frise des etapes, dans la colonne : chaque etape reste le levier qui la
   change, comme sur la frise horizontale des autres fiches. */
.fpb-etapes { list-style: none; margin: 20px 0 0; padding: 0; position: relative; }
.fpb-etapes:before { content: ""; position: absolute; left: 9px; top: 11px; bottom: 11px; width: 2px; background: rgba(255,255,255,.22); }
.fpb-etapes li { position: relative; padding-left: 28px; }
.fpb-etapes i { position: absolute; left: 3px; top: 10px; width: 13px; height: 13px; border-radius: 50%; z-index: 1; background: var(--fpb-a); border: 2px solid rgba(255,255,255,.45); }
.fpb-etapes li.fait i, .fpb-etapes li.cur i { background: #fff; border-color: #fff; }
.fpb-etapes li.cur i { box-shadow: 0 0 0 4px rgba(255,255,255,.25); }
.fpb-etapes button { all: unset; cursor: pointer; display: block; box-sizing: border-box; width: 100%; padding: 5px 10px; border-radius: 8px; font-size: 12.5px; color: rgba(255,255,255,.76); transition: .13s; }
.fpb-etapes button:hover { background: rgba(255,255,255,.14); color: #fff; }
.fpb-etapes li.cur button { background: rgba(255,255,255,.95); color: var(--fpb-b); font-weight: 700; }
.fpb-rdv { margin-top: 22px; padding: 14px; border-radius: 16px; background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.24); }
.fpb-rdv-titre { font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--fpb-clair); }
.fpb-rdv ul { list-style: none; margin: 6px 0 0; padding: 0; display: grid; gap: 4px; font-size: 13.5px; }
.fpb-rdv li.est-passe { opacity: .6; }

.fpb-form { padding: 22px 32px 24px; min-width: 0; }
.fpb-tete { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.fpb-tete h2 { margin: 0; font-family: var(--font-display); font-size: 22px; font-weight: 700; letter-spacing: -.02em; color: var(--text); }
.fpb-tete .pill-tabs { margin: 0 0 0 auto; }
/* ⚠ LES DEUX OUTILS SONT COLLES AU TITRE, PAS POUSSES A DROITE (08/12/2026,
   Elodie : « en haut entre fiche projet et le dossier et facturation »). Ce
   sont les onglets qui portent la marge automatique : poser la meme ici
   enverrait les deux groupes se toucher au milieu. */
.fpb-outils { display: flex; gap: 8px; flex-wrap: wrap; }
/* ⚠ DES BOUTONS PLEINS, À LA COULEUR DU MÉTIER (09/12/2026, Élodie : « je
   voudrais que ces boutons soient plus punchy, je les trouve un peu fade »).
   C'étaient des boutons fantômes gris ; ce sont les trois gestes qu'on fait
   le plus depuis une fiche, ils se voient d'abord. */
.fpb-outil { display: inline-flex; align-items: center; gap: 7px; padding: 8px 15px; border: 0; border-radius: 11px; cursor: pointer;
  font: inherit; font-size: 13px; font-weight: 700; color: #fff; text-decoration: none; white-space: nowrap;
  background: linear-gradient(135deg, var(--m, #0BBBF6), var(--m-encre, #00729F));
  box-shadow: 0 6px 14px -6px var(--m-encre, #00729F); transition: transform .12s, box-shadow .12s, filter .12s; }
.fpb-outil i { font-style: normal; font-size: 14px; line-height: 1; }
/* L'AMO en orange franc : son encre est un brun, et le dégradé vers elle
   donnait des boutons ternes (09/12/2026, Élodie : « plus orange que brun »). */
.est-amo .fpb-outil { background: linear-gradient(135deg, #FFB443, #F27A00); box-shadow: 0 6px 14px -6px #F27A00; }
.est-amo .fpb-outil:hover { box-shadow: 0 9px 18px -7px #F27A00; }
.fpb-outil:hover { transform: translateY(-1px); filter: brightness(1.06); box-shadow: 0 9px 18px -7px var(--m-encre, #00729F); color: #fff; }
.fpb-outil:active { transform: none; }
/* ⚠ GRISÉ SANS DISPARAÎTRE : le bouton reste à sa place, donc on sait qu'il
   existe, mais il ne se donne plus l'air d'un geste disponible — ni l'ombre
   portée, ni le soulèvement au survol, et le curseur le dit. */
.fpb-outil[disabled] {
  background: var(--card-2); color: var(--muted-2); box-shadow: none;
  cursor: not-allowed; opacity: 1;
}
.fpb-outil[disabled]:hover {
  transform: none; filter: none; box-shadow: none; color: var(--muted-2);
}
.est-amo .fpb-outil[disabled], .est-amo .fpb-outil[disabled]:hover {
  background: var(--card-2); box-shadow: none;
}
/* « Modifier » en haut, d'une autre couleur que les outils (09/12/2026,
   Élodie) : un vert franc, qui se distingue du bleu de l'expertise comme de
   l'orange de l'AMO. Placé après la règle AMO pour la battre. */
.fpb-outils .fpb-modifier, .est-amo .fpb-outils .fpb-modifier { background: linear-gradient(135deg, #2FC88A, #0E8F5C); box-shadow: 0 6px 14px -6px #0E8F5C; }
.fpb-outils .fpb-modifier:hover, .est-amo .fpb-outils .fpb-modifier:hover { box-shadow: 0 9px 18px -7px #0E8F5C; }
/* Le responsable se choisit sur place : la liste a l'air d'une valeur tant
   qu'on ne la touche pas, et « À attribuer » garde sa couleur d'alerte. */
.fpb-val .fpb-resp { width: 100%; border: 0; background: transparent; font: inherit; font-weight: 600; color: var(--text); cursor: pointer; padding: 0; }
.fpb-val .fpb-resp.est-libre { width: auto; padding: 3px 10px; border-radius: 999px; background: #FDF1DC; color: #9A5B00; font-size: 13px; font-weight: 700; }
.fpb-val .fpb-resp:focus { outline: 2px solid var(--m, #0BBBF6); outline-offset: 3px; border-radius: 6px; }
.fpb-fermer { border: 0; background: transparent; font-size: 18px; line-height: 1; color: var(--muted); cursor: pointer; padding: 6px 8px; border-radius: 8px; }
.fpb-fermer:hover { background: #EEF2F8; }
/* ⚠ LA CROIX EST AU COIN DE LA FENÊTRE, ORDINATEUR COMME TÉLÉPHONE (11/12/2026,
   Élodie : « la croix en haut à droite sur le téléphone et l'ordinateur »).
   Rangée dans l'en-tête, elle passait sur une deuxième ligne, après les
   onglets, petite et grise. L'en-tête lui laisse sa place à droite. */
.modal.fpb { position: relative; }
.modal.fpb .fpb-fermer { position: absolute; top: 14px; right: 14px; z-index: 5; width: 36px; height: 36px; padding: 0;
  display: grid; place-items: center; border-radius: 50%; background: #EEF2F8; color: var(--text); font-size: 16px; }
.modal.fpb .fpb-fermer:hover { background: #DDE5F0; }
.modal.fpb .fpb-tete { padding-right: 46px; }
/* ⚠ PAS DE CAPITALES : le CRM pose un h3 en majuscules et en lettres
   espacees pour tout le monde, et la maquette retenue le 08/12 porte des
   titres en casse normale. Sans ces deux annulations, « Le client »
   s’afficherait « L E   C L I E N T ». */
.fpb-sec { display: flex; align-items: center; gap: 10px; margin: 22px 0 12px; font-family: var(--font-display); font-size: 15px; font-weight: 700; color: var(--text); text-transform: none; letter-spacing: normal; }
.fpb-sec b { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 9px; background: var(--m-clair, #E3F4FC); color: var(--m-encre, #00729F); font-size: 14px; flex: 0 0 auto; }
.fpb-sec em { margin-left: auto; font-style: normal; font-size: 12px; font-weight: 600; color: var(--muted-2); }
.fpb-g { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; margin-top: 12px; align-content: start; }
.fpb-lbl { display: block; margin-bottom: 5px; font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
/* ⚠ UN ECRAN DE CONSULTATION, PAS LE FORMULAIRE : les cadres de saisie
   deviennent des valeurs posees sur un fond clair, qu'on lit sans cliquer. La
   saisie reste derriere « Modifier », qui ouvre la fiche projet. */
.fpb-val { padding: 10px 13px; border-radius: 12px; background: #F5F8FC; border: 1px solid #E7EDF5; font-size: 14.5px; font-weight: 600; min-height: 42px; display: flex; align-items: center; overflow-wrap: anywhere; }
/* ⚠ LE NOM DU CLIENT N’EST PAS UN LIEN (08/12/2026, Élodie : « le contact
   ne doit pas être souligné et ne doit pas renvoyer vers la base de
   données »). Il menait vers #/contacts/<id>, qui est l’annuaire GLOBAL du
   groupe : cliquer le nom faisait SORTIR de l’espace BTP, vers un écran qui
   liste les quatre structures. Le téléphone et le mail restent cliquables
   (appeler, écrire) mais ne sont plus soulignés au repos. */
.fpb-val a { color: var(--m-encre, #00729F); text-decoration: none; }
.fpb-val a:hover { text-decoration: underline; }
.fpb-val.est-vide { color: var(--muted-2); font-weight: 500; font-style: italic; }
.fpb-ch.est-large { grid-column: 1 / -1; }
.fpb-histo { display: flex; flex-direction: column; gap: 6px; }
.fpb-histo-l { display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px 12px; border: 1px solid #E6ECF3; border-radius: 12px; background: #fff; text-align: left; cursor: pointer; }
.fpb-histo-l:hover { border-color: var(--m); background: #F8FBFE; }
.fpb-histo-l > i { flex: none; width: 9px; height: 9px; border-radius: 50%; background: var(--m); }
.fpb-histo-l.perdue { opacity: .6; }
.fpb-histo-t { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.fpb-histo-t b { font-size: 13.5px; color: #262C42; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fpb-histo-t em, .fpb-histo-d em { font-style: normal; font-size: 12px; color: var(--muted); }
.fpb-histo-d { flex: none; display: flex; flex-direction: column; align-items: flex-end; }
.fpb-histo-d b { font-size: 13.5px; color: #262C42; }
.fpb-rien { margin: 12px 0 0; padding: 10px 13px; border-radius: 12px; font-size: 13px; background: #F5F8FC; color: var(--muted); }
.fpb-vue { min-width: 0; }
/* ⚠ UN ATTRIBUT hidden EST UN display:none DE SPECIFICITE NULLE — septieme occurrence
   du piege dans ce depot. Sans cette ligne, le jour ou une regle posera un
   display sur .fpb-vue, les deux volets s'afficheraient ensemble. */
.fpb-vue[hidden] { display: none; }
/* L'historique et les documents reprennent les blocs du CRM sans leur carte :
   la rubrique numerotee tient deja le titre. */
.fpb-bloc { margin-top: 12px; }
.fpb-bloc .timeline { margin-top: 10px; }
.fpb-docs .section.docs { margin: 0; }
/* ⚠ LE TITRE DU BLOC DOCUMENTS EST MASQUE, PAS SES COMMANDES : la rubrique
   numerotee le porte deja, mais le menu de categorie et « + Ajouter » vivent
   dans ce titre-la. D'ou la taille nulle sur le titre seul, rendue a ce qu'il
   contient. */
.fpb-docs .section.docs > h3 { margin: 0; font-size: 0; }
.fpb-docs .section.docs > h3 > span { font-size: 13px; }
.fpb-docs .section.docs > h3 select { font-size: 12.5px; }
.fpb-pied { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; margin-top: 24px; padding-top: 16px; border-top: 1px solid #E7EDF5; }
.fpb-pied .fpb-espace { flex: 1; }
/* ⚠ LES DEUX ISSUES NE SE SEPARENT PAS : sans ce groupe, la rangee
   s’enroulait entre « Perdue » et « Gagnee », qui se retrouvaient a deux
   hauteurs differentes alors qu’elles sont les deux faces du meme choix. */
.fpb-issues { display: flex; gap: 9px; flex: 0 0 auto; margin-left: auto; }
/* ⚠ GAGNEE ET PERDUE FORMENT UNE PAIRE, comme sur l'autre presentation : meme
   forme, deux teintes, les deux issues du meme choix. */
.btn.fpb-perdue { color: var(--red); border-color: #F3D4D4; }
.btn.fpb-perdue:hover { background: var(--red-soft); border-color: var(--red); }
.btn.fpb-ok { background: var(--m, #039BE5); border-color: var(--m, #039BE5); color: #fff; }
.btn.fpb-ok:hover { background: var(--m-encre, #00729F); border-color: var(--m-encre, #00729F); }
@media (max-width: 980px) { .fpb-grille { grid-template-columns: minmax(0, 1fr); } }
/* ⚠ SUR TÉLÉPHONE, LA CROIX RESTE EN HAUT À DROITE (11/12/2026, Élodie : « je
   voudrais une croix en haut à droite de la fiche projet pour fermer »). La
   croix existe, mais dans l'en-tête de la colonne principale : une fois les
   deux colonnes empilées, elle tombait sous « L'affaire en bref », à plus d'un
   écran du haut. Elle est donc posée au coin de la fenêtre, par-dessus la
   fiche ; c'est le corps qui défile, pas la fenêtre, donc elle y reste. */
@media screen and (max-width: 980px) {
  /* Elle passe alors par-dessus le bandeau bleu de « L'affaire en bref ». */
  .modal.fpb .fpb-fermer { width: 38px; height: 38px; font-size: 17px;
    background: rgba(0, 32, 56, .55); color: #fff; box-shadow: 0 4px 14px -4px rgba(0,0,0,.45); }
  .modal.fpb .fpb-tete { padding-right: 0; }
  .modal.fpb .fpb-fermer:hover { background: rgba(0, 32, 56, .75); }
}
</style>`;

/**
 * La fiche découverte, remise à jour avant impression.
 *
 * ⚠ `fields.decouverte` EST UNE COPIE FIGÉE DU PREMIER JOUR. La fiche
 * découverte crée trois choses d'un coup — un contact, une affaire, et cette
 * copie du formulaire — et la copie ne bouge plus jamais. Corriger ensuite
 * l'adresse du chantier ou le budget sur l'affaire laissait donc la feuille
 * imprimée sur l'ancienne valeur : la même information à trois endroits, dont
 * deux qui se taisent. C'est ce que Mickael a signalé le 25/09/2026 comme un
 * défaut de synchronisation.
 *
 * ⚠ LA COPIE N'EST PAS SUPPRIMÉE, ET CE N'EST PAS UN OUBLI : elle porte les
 * réponses du questionnaire (occupation, cotations, score, avancement) qui
 * n'ont pas d'autre maison. On repose simplement par-dessus ce dont une source
 * vivante existe — le contact pour la personne, l'affaire pour le projet et
 * l'argent. Ce qui reste vient de la copie, et n'a pas bougé depuis.
 */
export function ficheAJour(deal) {
  const copie = deal?.fields?.decouverte;
  if (!copie) return copie;
  const c = deal.contact_id && db.byId('contacts', deal.contact_id);
  const f = deal.fields || {};
  const garde = (vivant, fige) => (vivant === undefined || vivant === null || vivant === '') ? fige : vivant;
  return {
    ...copie,
    client: garde(c && contactName(c), copie.client),
    telephone: garde(c?.phone, copie.telephone),
    adresse: garde(f.adresse, copie.adresse),
    budget_ht: garde(f.montant_travaux, copie.budget_ht),
    date_debut: garde(f.date_visite, copie.date_debut),
    niveau: garde(f.niveau, copie.niveau),
    honoraires_ht: garde(deal.amount, copie.honoraires_ht),
    // ⚠ LE TAUX RETENU EST DANS `fields`, PAS DANS LA COPIE : la fiche projet
    // l'enregistre en `fields.taux_amo` (c'est une donnée qui sert à calculer),
    // et `copie()` ne l'écrit nulle part. Sans cette ligne, la feuille de
    // mission AMO n'a aucun taux à imprimer et se rabat sur le taux suggéré.
    taux_final: garde(f.taux_amo, copie.taux_final),
    etape: garde(stageOf(deal.activity, deal.stage)?.label, copie.etape),
  };
}

/**
 * Les rendez-vous de l'affaire, lus dans l'agenda relevé de Google.
 *
 * ⚠ LE RAPPROCHEMENT SE FAIT PAR LE NOM, faute de mieux : `agenda_events` est
 * un reflet de Google et ne porte aucun identifiant d'affaire. On se limite
 * donc aux événements de la MÊME activité — le calendrier de BTP Expertise
 * pour une mission BTP — et on exige un nom d'au moins trois lettres, sinon
 * une initiale accrocherait toute la semaine.
 *
 * ⚠ CE N'EST PAS LA MÊME CHOSE QUE `fields.date_visite`, qui est une date
 * SAISIE à la main. Les deux s'affichent : l'agenda dit ce qui est posé, le
 * champ dit ce qui était prévu, et leur écart est une information.
 */
function rendezVousDeLAffaire(deal, contact) {
  const nom = contact ? contactName(contact) : '';
  const cherche = String(nom).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
  if (cherche.length < 3) return [];
  return db.t('agenda_events')
    .filter(e => e.activity === deal.activity && e.title
      && String(e.title).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().includes(cherche))
    .sort((a, b) => String(b.day || '').localeCompare(String(a.day || '')));
}

const contactLabel = c => `${contactName(c)}${c.city ? ' (' + c.city + ')' : ''}`;
const orgLabel = o => o.name;

async function logEvent(deal, kind, body) {
  await db.insert('events', { deal_id: deal.id, contact_id: deal.contact_id || null, organisation_id: deal.organisation_id || null, kind, body, author_id: scope.user.id });
}

// ---------- Attribuer une affaire a un charge d'affaires ----------
// Un lead venu d'un formulaire du site arrive SANS responsable : la regle
// d'acces le rend alors invisible a tout charge d'affaires, seule la direction
// le voit. C'est elle qui distribue, et c'est ici qu'elle le fait — sans passer
// par le formulaire complet de l'affaire.
//
// L'attribution s'inscrit dans l'historique : sans cela, personne ne peut dire
// plus tard qui a confie quoi, ni quand. C'est tout l'interet de la manoeuvre.
//
// Le coeur de l'attribution, partage par la fiche d'affaire et par l'onglet
// « Nouveaux leads » : les deux doivent produire exactement le meme resultat,
// trace comprise. Renvoie l'affaire mise a jour.
export async function assignerResponsable(deal, ownerId) {
  if (!ownerId || ownerId === deal.owner_id) return deal;
  const avant = deal.owner_id && db.byId('profiles', deal.owner_id);
  const u = await db.update('deals', deal.id, { owner_id: ownerId });
  // Les taches que personne ne porte suivent l'affaire : une tache sans
  // destinataire est invisible elle aussi. Celles deja confiees a quelqu'un ne
  // bougent pas — on ne reprend pas le travail d'un tiers au passage.
  for (const a of db.t('activities').filter(a => a.deal_id === deal.id && !a.done && !a.assignee_id)) {
    await db.update('activities', a.id, { assignee_id: ownerId });
  }
  await logEvent(u, 'system', avant
    ? `Responsable : ${avant.full_name} → ${userName(ownerId)}`
    : `Affaire attribuée à ${userName(ownerId)}`);
  return u;
}

// Qui peut porter une affaire : la direction, et les personnes dont le profil
// porte l'activite concernee.
export const candidatsResponsable = (activity) => scope.users().filter(u =>
  u.role === 'direction' || (u.activities || []).includes(activity));

export function attribuerDeal(deal, onDone, onClose = null) {
  const candidats = candidatsResponsable(deal.activity);
  const actuel = deal.owner_id && db.byId('profiles', deal.owner_id);
  const orphelines = db.t('activities').filter(a => a.deal_id === deal.id && !a.done && !a.assignee_id).length;

  const m = openModal(actuel ? 'Changer de responsable' : 'Attribuer cette affaire', `<form class="form" id="attr-form">
    ${renderForm([{ key: 'owner_id', label: "Chargé d'affaires", type: 'select',
      options: candidats.map(u => [u.id, `${u.full_name}${u.role === 'direction' ? ' (direction)' : ''}`]),
      required: true, value: deal.owner_id || '' }])}
    <p class="muted small">${actuel
      ? `Actuellement : <b>${esc(actuel.full_name)}</b>. Le changement est inscrit dans l'historique de l'affaire.`
      : `Personne n'en est responsable : elle n'apparaît aujourd'hui que pour la direction.${orphelines ? ` Les ${orphelines} tâche${orphelines > 1 ? 's' : ''} sans destinataire suivront.` : ''}`}</p>
    <div class="form-actions"><button type="button" class="btn ghost" data-close>Annuler</button><button class="btn" type="submit">${actuel ? 'Changer' : 'Attribuer'}</button></div>
  </form>`, { onClose });

  m.querySelector('#attr-form').onsubmit = async e => {
    e.preventDefault();
    const id = new FormData(e.target).get('owner_id');
    if (!id || id === deal.owner_id) { closeModal(true); return onDone?.(); }
    await assignerResponsable(deal, id);
    closeModal(true);
    toast(`Attribuée à ${userName(id)}`);
    onDone?.();
  };
}

// Un lead qui passe le premier entretien n'est plus un prospect : son contact
// devient client. Ce n'est pas cosmetique — l'onglet « Prospects » de la base BTP
// a disparu, donc un contact qui quitte la pile des nouveaux leads sans devenir
// client ne se retrouve plus que dans « Tous les contacts ». Il disparaitrait
// du parcours.
//
// On ne redescend jamais : reculer une affaire d'une etape ne « declasse » pas
// un client en prospect, ce serait absurde vu du client.
async function promouvoirClient(avant, apres) {
  if (!apres?.contact_id) return;
  // ⚠ PAS POUR LE COURTAGE (18/11/2026) : La Référence Courtage a sa règle —
  // Client à « Offre éditée », de retour Prospect si le dossier recule —, tenue
  // en base par le déclencheur `courtage_offre_rend_client`. Celle-ci faisait
  // d'un prospect un client dès « Qualifié », et c'est elle qui avait laissé
  // Élodie Carré en Client avec un dossier revenu à « RDV réalisé ».
  if (apres.activity === 'courtage') return;
  if (!estNouveauLead(avant) || estNouveauLead(apres)) return;
  const c = db.byId('contacts', apres.contact_id);
  if (c && c.type !== 'Client') await db.update('contacts', c.id, { type: 'Client' });
}

export async function moveStage(deal, stageKey, { silent = false } = {}) {
  const act = ACTIVITIES[deal.activity]; const st = stageOf(deal.activity, stageKey);
  if (!st || deal.stage === stageKey) return;
  const patch = { stage: stageKey, stage_changed_at: new Date().toISOString(), stage_history: [...(deal.stage_history || []), { stage: stageKey, at: new Date().toISOString() }] };
  // ARRIVER À LA DERNIÈRE ÉTAPE NE FAIT PAS GAGNER. Une mission posée sur « Réception
  // chantiers » est encore en cours tant que la réception n'est pas faite : aucune
  // étape ne déclenche donc le gain chez BTP Expertise, il se déclare par `setWon`
  // quand le travail est réellement fini. Une activité qui ne déclare pas d'étape
  // finale (`gain`) garde l'ancienne règle — toute étape de réalisation gagne —, ce
  // qui laisse Propulsion intacte.
  // Le RECUL, lui, reste automatique : une affaire gagnée qu'on ramène avant sa
  // dernière étape se rouvre, sans quoi le CA compterait une victoire qui n'a plus
  // lieu. Gagner est une décision, ne plus l'être est une conséquence.
  const finale = estEtapeFinale(deal.activity, stageKey);
  const gainAutomatique = !ACTIVITIES[deal.activity]?.gain;
  if (finale && gainAutomatique && deal.status !== 'won') Object.assign(patch, { status: 'won', won_at: new Date().toISOString(), closed_at: new Date().toISOString(), lost_reason: null });
  else if (!finale && deal.status === 'won') Object.assign(patch, { status: 'open', won_at: null, closed_at: null });
  const updated = await db.update('deals', deal.id, patch);
  await promouvoirClient(deal, updated);
  const mention = patch.status === 'won' ? ' (affaire gagnée)' : patch.status === 'open' ? ' (affaire remise en cours)' : '';
  await logEvent(updated, 'stage', `Étape → ${st.label}${mention}`);
  if (!silent) toast(`Étape : ${st.label}`);
  return updated;
}

export async function setWon(deal) {
  const act = ACTIVITIES[deal.activity];
  // « Marquer gagnée » est LE geste qui gagne une affaire chez BTP Expertise : il dit
  // que la dernière étape est terminée — réception faite en AMO, dossier clôturé et
  // facturé en expertise. Il emmène l'affaire à cette étape si elle n'y est pas encore.
  const gain = etapeFinale(deal.activity, missionDe(deal));
  const patch = { status: 'won', won_at: new Date().toISOString(), closed_at: new Date().toISOString(), lost_reason: null };
  if (gain && stageIndex(deal.activity, deal.stage) < stageIndex(deal.activity, gain)) {
    Object.assign(patch, { stage: gain, stage_changed_at: new Date().toISOString(), stage_history: [...(deal.stage_history || []), { stage: gain, at: new Date().toISOString() }] });
  }
  const u = await db.update('deals', deal.id, patch);
  await promouvoirClient(deal, u);
  await logEvent(u, 'stage', '🎉 Affaire gagnée');
  // Tâche de suite automatique selon l'activité
  const follow = { rgd: 'Créer le client et le chantier dans Costructor', btp: 'Planifier la mission', courtage: 'Suivre le déblocage et facturer la commission', propulsion: 'Lancer l\'onboarding et renseigner l\'abonnement sur l\'organisation' }[deal.activity];
  if (follow) await db.insert('activities', { deal_id: deal.id, contact_id: deal.contact_id || null, organisation_id: deal.organisation_id || null, type: 'appel', title: follow, due_date: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10), assignee_id: deal.owner_id || scope.user.id, done: false });
  toast('Affaire gagnée 🎉');
  return u;
}

export function setLost(deal, onDone, onClose = null) {
  const m = openModal('Affaire perdue', `<form class="form" id="lost-form">
    ${renderForm([{ key: 'lost_reason', label: 'Motif de perte', type: 'select', options: LOST_REASONS, required: true }, { key: 'note', label: 'Commentaire', type: 'textarea', rows: 2 }])}
    <div class="form-actions"><button type="button" class="btn ghost" data-close>Annuler</button><button class="btn danger" type="submit">Marquer perdue</button></div></form>`, { onClose });
  m.querySelector('#lost-form').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const u = await db.update('deals', deal.id, { status: 'lost', lost_reason: f.get('lost_reason'), lost_at: new Date().toISOString(), closed_at: new Date().toISOString() });
    await logEvent(u, 'stage', `Affaire perdue — ${f.get('lost_reason')}${f.get('note') ? ' : ' + f.get('note') : ''}`);
    // Les tâches ouvertes n'ont plus de sens
    for (const a of db.t('activities').filter(a => a.deal_id === deal.id && !a.done)) await db.update('activities', a.id, { done: true, done_at: new Date().toISOString() });
    closeModal(true); toast('Affaire marquée perdue'); onDone?.();
  };
}

export async function reopen(deal) {
  const u = await db.update('deals', deal.id, { status: 'open', won_at: null, lost_at: null, closed_at: null, lost_reason: null });
  await logEvent(u, 'stage', 'Affaire réouverte'); toast('Affaire réouverte');
}

// ---------- Formulaire création / édition ----------
export function dealForm(activityKey, existing = null, presets = {}, onSaved, onClose = null) {
  // ⚠ BTP EXPERTISE A SON PROPRE FORMULAIRE : la fiche projet, en quatre
  // étapes, avec la grille de qualification de l'expertise ou la matrice de
  // complexité de l'AMO selon le métier choisi (demande du 25/09/2026 :
  // « remplace les fiches découverte par les fiches projet, comme ça c'est le
  // même formulaire pour tout le tableau de bord BTP Expertise »). Toutes les
  // portes d'entrée passent par ici — « Modifier », « + Nouveau lead », une
  // affaire créée depuis un contact — donc il suffit de dévier ici pour que
  // les trois ouvrent la même fiche.
  // Le chargement est PARESSEUX : la fiche projet importe les matrices et le
  // calculateur d'honoraires, qui n'ont rien à faire dans le poids de départ
  // d'un écran de courtage.
  if (activityKey === 'btp') {
    import('./btp-projet.js').then(({ ficheProjet }) => ficheProjet(existing, presets, onSaved, onClose));
    return;
  }
  const act = ACTIVITIES[activityKey];
  // ⚠ SEULS LES MEMBRES DE LA STRUCTURE PEUVENT PORTER L'AFFAIRE (25/09/2026).
  // `profiles.activities` dit de quelles structures quelqu'un fait partie, et la
  // direction est dans les quatre. La liste entière proposait Stéphanie et Élodie,
  // qui sont chez Propulsion, sur une mission BTP : une erreur de frappe suffisait
  // à sortir l'affaire des totaux de sa structure, sans que rien ne le signale.
  // ⚠ Le porteur ACTUEL est rajouté s'il n'est plus de la structure. Sans ça, la
  // liste ne le contient pas, le `select` retombe sur « — », et enregistrer une
  // correction d'adresse lui retirerait l'affaire au passage.
  const users = scope.users().filter(u => (u.activities || []).includes(activityKey));
  if (existing?.owner_id && !users.some(u => u.id === existing.owner_id)) {
    const porteur = db.byId('profiles', existing.owner_id);
    if (porteur) users.push(porteur);
  }
  const contacts = scope.contacts(); const orgs = scope.orgs();

  // ⚠ LES COORDONNEES DU CLIENT SONT CELLES DE SA FICHE CONTACT, pas des copies
  // rangées dans l'affaire (25/09/2026 : « je voudrais plus de détails dans cet
  // encadré »). Les saisir ici évite d'ouvrir une deuxième fenêtre pour un numéro
  // de téléphone ; ce qui est écrit part dans `contacts`, d'où tout le CRM le lit.
  // ⚠ CE SONT LES CLES DE `contacts`, volontairement différentes de `adresse`,
  // `code_postal` et `ville` du bloc BTP : l'adresse du CLIENT et l'adresse du
  // BIEN ne sont pas la même, et les confondre enverrait l'expert au mauvais
  // endroit.
  const CLIENT = [
    { key: 'last_name', label: 'Nom', type: 'text', half: true },
    { key: 'first_name', label: 'Prénom', type: 'text', half: true },
    { key: 'phone', label: 'Téléphone', type: 'tel', half: true },
    { key: 'email', label: 'E-mail', type: 'email', half: true },
    { key: 'address', label: 'Adresse', type: 'text', half: true },
    { key: 'postal_code', label: 'Code postal', type: 'text', half: true },
    { key: 'city', label: 'Ville', type: 'text', half: true },
  ];
  const coordonneesDe = (id) => {
    const c = id && db.byId('contacts', id);
    const out = {};
    for (const f of CLIENT) out[f.key] = c?.[f.key] ?? '';
    return out;
  };

  const base = [
    { key: 'title', label: "Intitulé de l'affaire", type: 'text', required: true, placeholder: 'Ex. Rénovation appartement — Dupont' },
    { key: 'owner_id', label: 'Responsable', type: 'select', options: users.map(u => [u.id, u.full_name]), required: true, half: true, value: scope.user.id },
    { key: 'amount', label: act.amountLabel, type: 'number', half: true, step: '1' },
    { key: 'channel', label: "Canal d'origine", type: 'select', options: CHANNELS, required: true, half: true },
    // ⚠ « Campagne (nom exact Meta / Google) » A ETE RETIRE le 25/09/2026 : il
    // demandait de recopier à la main un libellé de régie que personne ne
    // vérifiait. La valeur déjà saisie n'est PAS effacée : `readForm` ne lit que
    // les champs déclarés ici, et `db.update` fusionne — ce qui n'est pas envoyé
    // reste en base. Les contacts venus des régies gardent donc leur `campaign`.
  ];
  // ⚠ Les champs marqués `ongletFacture` ne sont PAS dans ce formulaire : ils se
  // saisissent dans l'onglet « Facturation » de la fiche, là où on les lit.
  const specific = act.fields.filter(f => !f.ongletFacture)
    .map(f => ({ ...f, half: f.type === 'textarea' ? false : f.half !== false }));
  const vals = existing ? { ...existing, ...(existing.fields || {}) } : { ...presets, ...(presets.fields || {}) };

  // ⚠ LA DATE DE VISITE EST REPRISE DE GOOGLE AGENDA (demande du 25/09/2026).
  // L'agenda est la source : c'est là qu'on pose le rendez-vous. Le champ reste
  // saisissable — l'agenda peut n'avoir rien à dire — mais il n'est plus à
  // ressaisir. On ne remplace jamais une date déjà saisie : si les deux
  // divergent, c'est une information, pas une erreur à corriger en silence.
  let venuDeLAgenda = null;
  if (existing && !vals.date_visite) {
    const c = existing.contact_id ? db.byId('contacts', existing.contact_id) : null;
    const rdv = rendezVousDeLAffaire(existing, c)[0];
    if (rdv?.day) { vals.date_visite = rdv.day; venuDeLAgenda = rdv; }
  }
  const specs = specific.map(f => f.key === 'date_visite' && venuDeLAgenda
    ? { ...f, hint: `Repris de Google Agenda : ${venuDeLAgenda.title}` } : f);
  // ⚠ LE FORMULAIRE EST EN BLOCS COLORÉS depuis le 25/09/2026 (« modernise
  // aussi le formulaire avec des couleurs pour un peu plus de dynamisme »).
  // C'était une pile de quinze champs à plat, sans respiration ni ordre de
  // lecture. Trois blocs, dans l'ordre où l'on remplit : l'affaire, qui elle
  // concerne, ce qu'il y a à en dire.
  //
  // ⚠ LE LISERÉ PREND LA COULEUR DE LA STRUCTURE (`--dlg-teinte`), pas une
  // couleur en dur : le même formulaire sert à BTP, au courtage et à
  // Propulsion, et trois formulaires bleus ne diraient plus dans lequel on est.
  const bloc = (titre, dedans) => `
    <section class="dlg-bloc"><h4>${esc(titre)}</h4>${dedans}</section>`;

  const html = `<form class="form dlg" id="deal-form" style="--dlg-teinte:${esc(act.color || act.accent)}">
    ${bloc("L’affaire", renderForm(base, vals))}
    ${bloc('Informations client', `
      ${refField('contact_id', 'Fiche contact existante', contacts, contactLabel, vals.contact_id)}
      ${refField('organisation_id', 'Entreprise / structure', orgs, orgLabel, vals.organisation_id)}
      <div class="dlg-sep">Coordonnées</div>
      ${renderForm(CLIENT, coordonneesDe(vals.contact_id))}
      <div class="dlg-sep">Qui a apporté l’affaire</div>
      ${refField('referrer_org_id', 'Apporteur (organisation)', orgs, orgLabel, vals.referrer_org_id)}
      ${refField('referrer_contact_id', 'Apporteur (contact)', contacts, contactLabel, vals.referrer_contact_id)}`)}
    ${bloc(`Informations ${act.label}`, renderForm(specs, vals))}
    <div class="form-actions">${existing ? '<button type="button" class="btn ghost left danger" id="deal-del">Supprimer</button>' : ''}<button type="button" class="btn ghost" data-close>Annuler</button><button class="btn primary" type="submit">Enregistrer</button></div>
  </form>`;
  const m = openModal(existing ? "Modifier l'affaire" : `Nouvelle affaire — ${act.label}`, html, { wide: true, onClose });
  const form = m.querySelector('#deal-form');
  bindRefFields(form, { contact_id: { rows: contacts, labelFn: contactLabel }, organisation_id: { rows: orgs, labelFn: orgLabel }, referrer_org_id: { rows: orgs, labelFn: orgLabel }, referrer_contact_id: { rows: contacts, labelFn: contactLabel } });
  // Choisir une fiche contact remplit les coordonnées. ⚠ Un champ DEJA REMPLI
  // n'est pas écrasé : on peut avoir tapé le numéro avant de retrouver la fiche,
  // et ce numéro-là est le plus frais des deux.
  form.querySelector('[name="contact_id__label"]')?.addEventListener('input', () => {
    const coord = coordonneesDe(form.querySelector('[name="contact_id"]').value);
    for (const f of CLIENT) {
      const el = form.querySelector(`[name="${f.key}"]`);
      if (el && !el.value) el.value = coord[f.key] || '';
    }
  });
  form.onsubmit = async e => {
    e.preventDefault();
    const b = readForm(form, base); const s = readForm(form, specs);
    const refs = {};
    for (const k of ['contact_id', 'organisation_id', 'referrer_org_id', 'referrer_contact_id']) refs[k] = form.querySelector(`[name="${k}"]`).value || null;

    // ⚠ LES COORDONNEES PARTENT DANS `contacts`, ET SEULEMENT CE QUI A CHANGE.
    // Envoyer les sept champs à chaque enregistrement effacerait en silence ce
    // qu'une autre fiche a rempli entre-temps : un e-mail saisi ailleurs
    // disparaîtrait parce qu'ici la case était vide. On compare, et on n'écrit
    // que l'écart.
    const cli = readForm(form, CLIENT);
    if (refs.contact_id) {
      const avant = db.byId('contacts', refs.contact_id) || {};
      const ecart = {};
      for (const f of CLIENT) if ((cli[f.key] || '') !== (avant[f.key] || '')) ecart[f.key] = cli[f.key] || null;
      if (Object.keys(ecart).length) await db.update('contacts', refs.contact_id, ecart);
    } else if (cli.last_name || cli.first_name) {
      // Aucune fiche choisie mais un nom saisi : on la crée plutôt que de perdre
      // ce qui vient d'être tapé.
      const neuf = await db.insert('contacts', { ...cli, type: 'Prospect', activities: [activityKey],
        owner_id: b.owner_id || scope.user.id, channel: b.channel || null });
      refs.contact_id = neuf.id;
      toast(`Fiche contact créée : ${contactName(neuf)}`);
    }

    if (!refs.contact_id && !refs.organisation_id) return toast('Indiquez au moins un contact ou une organisation', 'warn');
    if (activityKey === 'propulsion' && !b.amount && s.montant_mensuel && s.duree_mois) b.amount = s.montant_mensuel * s.duree_mois;
    if (b.channel === 'Partenaire / apporteur' && !refs.referrer_org_id && !refs.referrer_contact_id) return toast("Canal « Partenaire / apporteur » : indiquez l'apporteur", 'warn');
    try {
      if (existing) {
        const patch = { ...b, ...refs, fields: s };
        // CHANGER DE MÉTIER, C'EST CHANGER DE PIPELINE. Chez BTP Expertise, chaque étape
        // appartient à l'expertise OU à l'AMO. Basculer `type_mission` sans toucher à
        // l'étape laissait l'affaire à une étape de l'autre métier : elle disparaissait
        // de son pipeline — aucune colonne ne l'accueillait — tout en restant comptée
        // dans le pied de page. Silencieux, et constaté en production le 19/09/2026.
        // On replace donc l'affaire au même rang dans le déroulé du nouveau métier, et
        // on le dit : à l'écran, et dans l'historique.
        const apres = { ...existing, fields: s };
        const equivalente = etapeEquivalente(existing.activity, existing.stage, missionDe(apres));
        if (equivalente) {
          const quand = new Date().toISOString();
          Object.assign(patch, { stage: equivalente, stage_changed_at: quand,
            stage_history: [...(existing.stage_history || []), { stage: equivalente, at: quand }] });
        }
        const maj = await db.update('deals', existing.id, patch);
        if (equivalente) {
          // Les deux métiers ont des étapes de même nom (« Qualifié » des deux côtés) :
          // sans nommer le métier, l'historique dirait « Qualifié » remplacé par
          // « Qualifié » et ne voudrait rien dire.
          const nom = (m) => couleurMission(m).label;
          const avant = stageOf(existing.activity, existing.stage)?.label || existing.stage;
          const vers = stageOf(existing.activity, equivalente)?.label || equivalente;
          await logEvent(maj, 'stage', `Métier : ${nom(missionDe(existing))} → ${nom(missionDe(apres))}. `
            + `Étape « ${avant} » replacée au même rang : « ${vers} ».`);
          toast(`Métier changé : l'affaire rejoint le pipeline ${nom(missionDe(apres))}, étape « ${vers} »`);
        } else toast('Affaire mise à jour');
        closeModal(true); onSaved?.(existing.id);
      }
      else {
        const stage = act.stages[0].key;
        const d = await db.insert('deals', { ...b, ...refs, activity: activityKey, stage, status: 'open', fields: s, stage_history: [{ stage, at: new Date().toISOString() }], stage_changed_at: new Date().toISOString() });
        // Activité concernée ajoutée sur le contact / l'organisation
        for (const [t, id] of [['contacts', refs.contact_id], ['organisations', refs.organisation_id]]) {
          if (!id) continue; const r = db.byId(t, id); if (r && !(r.activities || []).includes(activityKey)) await db.update(t, id, { activities: [...(r.activities || []), activityKey] });
        }
        await db.insert('activities', { deal_id: d.id, contact_id: refs.contact_id, organisation_id: refs.organisation_id, type: 'appel', title: 'Contacter le prospect', due_date: new Date(Date.now() + 86400000).toISOString().slice(0, 10), assignee_id: b.owner_id, done: false });
        toast('Affaire créée avec une première action « Contacter le prospect »'); closeModal(true); onSaved?.(d.id);
      }
    } catch (err) { toast(err.message, 'err'); }
  };
  m.querySelector('#deal-del')?.addEventListener('click', async () => {
    if (!await confirm('Supprimer définitivement cette affaire et ses activités ?')) return;
    for (const a of db.t('activities').filter(a => a.deal_id === existing.id)) await db.remove('activities', a.id);
    for (const ev of db.t('events').filter(a => a.deal_id === existing.id)) await db.remove('events', ev.id);
    await db.remove('deals', existing.id); closeModal(true); toast('Affaire supprimée'); onSaved?.(null);
  });
}

// ---------- Fiche affaire ----------
export function openDeal(id, onChange) {
  // L'état chez Henrri est distant : on ne peut pas le lire pendant le rendu,
  // qui est synchrone. Il est donc gardé ici, à côté de la fiche, et le bloc
  // se redessine quand la réponse arrive. Seules les missions AMO le lisent —
  // les autres affaires n'appellent jamais Henrri.
  let etatCourant = null;
  const render = () => {
    const d = db.byId('deals', id); if (!d) return closeModal();
    const act = ACTIVITIES[d.activity];
    const events = db.t('events').filter(e => e.deal_id === id).sort((x, y) => y.created_at.localeCompare(x.created_at));
    const contact = d.contact_id && db.byId('contacts', d.contact_id);
    const org = d.organisation_id && db.byId('organisations', d.organisation_id);
    const refOrg = d.referrer_org_id && db.byId('organisations', d.referrer_org_id);
    const refC = d.referrer_contact_id && db.byId('contacts', d.referrer_contact_id);
    // Le fil des etapes, et la position dedans : tous deux sur la liste du metier
    // de l'affaire, sinon l'etape courante serait reperee au mauvais rang.
    const etapes = stagesDe(d.activity, missionDe(d));
    const curIdx = etapes.findIndex(s => s.key === d.stage);
    const status = d.status === 'won' ? `<span class="status-won">GAGNÉE ${fmtDate(d.won_at)}</span>` : d.status === 'lost' ? `<span class="status-lost">PERDUE — ${esc(d.lost_reason || '')}</span>` : `<span class="pill info">En cours · ${daysSince(d.stage_changed_at) ?? 0} j dans l'étape</span>`;
    // ⚠ LE MONTANT SOUS LE NOM CHANGE DE NATURE À L'ENGAGEMENT (25/09/2026 :
    // « rajoute le budget entre les étapes nouveau et lettre de mission, et à
    // partir de lettre de mission je veux les chiffres de la facture »). Le
    // seuil n'est pas recopié ici : c'est `estEngagee`, donc « Lettre de
    // mission » côté expertise et « Mission AMO signée » côté AMO, déclaré une
    // seule fois dans `schema.js`. Avant, on regarde ce que le client a
    // annoncé ; après, ce qu'on lui a facturé — le budget n'a plus d'usage.
    // Les champs de facturation de l'activite, plus le montant de l'affaire qui
    // est une COLONNE et non un champ libre : il s'enregistre a part.
    // ⚠ BTP : LE NUMÉRO, LA DATE ET LE PAIEMENT NE SE SAISISSENT PLUS (15/12/2026).
    // Ils viennent des factures émises par le CRM (`btp-factures.js`), que la base
    // recopie sur l'affaire ; les laisser saisissables ferait deux vérités.
    const sansFactureManuelle = (f) => d.activity !== 'btp'
      || !['facture_num', 'facture_date', 'paiement_date'].includes(f.key);
    const champsFacture = [...act.fields.filter(f => f.ongletFacture && sansFactureManuelle(f)),
      { key: 'amount', label: act.amountLabel, type: 'number', step: '1', half: true }];

    const rdvs = rendezVousDeLAffaire(d, contact);
    const engagee = estEngagee(d);
    const budget = Number(d.fields?.montant_travaux ?? d.fields?.budget_annonce) || 0;
    const factureNum = d.fields?.facture_num;
    const ligneArgent = engagee
      ? `<b>${esc(eur(d.amount))}</b> <span>${esc(act.amountLabel.replace(/\s*\(€\)/, ''))}</span>`
        + (factureNum
            ? ` <span class="rgdf-tag">Facture ${esc(factureNum)}${d.fields?.facture_date ? ' · ' + esc(fmtDate(d.fields.facture_date)) : ''}</span>`
            : ' <span class="rgdf-tag est-perdu">Pas encore facturée</span>')
        + (d.fields?.paiement_date ? ` <span class="rgdf-tag est-etape">Payée le ${esc(fmtDate(d.fields.paiement_date))}</span>` : '')
      : budget
        ? `<b>${esc(eur(budget))}</b> <span>de budget annoncé</span>`
        // ⚠ REPLI SUR LE MONTANT DE LA MISSION, et ce n'est pas revenir sur la
        // règle : avant l'engagement on montre ce que le client annonce, sauf
        // qu'une EXPERTISE n'a pas de budget travaux — la fiche projet y pose
        // directement un tarif. Sans ce repli, une mission chiffrée à 1 250 €
        // affichait « Budget non renseigné » jusqu'à la lettre de mission.
        : Number(d.amount)
          ? `<b>${esc(eur(d.amount))}</b> <span>proposés</span>`
          : '<span class="muted">Montant non renseigné</span>';

    // Les champs de l'activité, rangés par rubrique. Une rubrique vide ne
    // s'affiche pas : un titre suivi de rien fait chercher ce qui manque.
    // ⚠ UNE ADRESSE SE LIT D'UN BLOC (25/09/2026 : « dans la fiche projet je
    // voudrais l'adresse complète »). Elle se SAISIT en trois champs — la rue,
    // le code postal, la ville — pour qu'on puisse trier et regrouper par
    // commune ; la découper aussi à la LECTURE donnait trois lignes
    // « Adresse du bien », « Code postal », « Ville » qu'il fallait recoller de
    // l'oeil pour savoir où aller. Les deux autres sont donc masquées en lecture
    // et recollées à la première, qui les porte.
    // Ce que `act.fields` porte déjà, sous le nom que la copie lui donne :
    // `detail` EST la description, `problematique` EST la liste des motifs (ou
    // des travaux côté AMO), `montant_travaux` EST le budget.
    const dejaDits = [
      ...(d.fields?.detail ? ['description'] : []),
      ...(d.fields?.problematique ? ['motifs', 'travaux'] : []),
      ...(d.fields?.montant_travaux ? ['budget_ht'] : []),
      ...(d.fields?.contexte ? ['profil'] : []),
    ];

    const ADRESSE_RECOLLEE = { adresse: ['code_postal', 'ville'] };
    const MORCEAUX = Object.values(ADRESSE_RECOLLEE).flat();
    const adresseEntiere = (cle) => [d.fields?.[cle], ...ADRESSE_RECOLLEE[cle].map(k => d.fields?.[k])]
      .map(x => String(x || '').trim()).filter(Boolean).join(', ');

    // ⚠ UNE LISTE DEROULANTE STOCKE UNE CLE, PAS UN LIBELLE. Sans cette
    // résolution la fiche affichait « exp_preachat » et « amo » là où le
    // formulaire propose « Expertise pré-achat » et « AMO / accompagnement ».
    // Les options peuvent être groupées ({ groupe, options }) : on aplatit.
    const libelleOption = (fl, v) => {
      const plat = (fl.options || []).flatMap(o => (o && o.groupe) ? (o.options || []) : [o]);
      const trouve = plat.find(o => String(Array.isArray(o) ? o[0] : o) === String(v));
      return trouve ? String(Array.isArray(trouve) ? trouve[1] : trouve) : String(v);
    };

    // ⚠ COURTAGE : le financement, le projet et les montants sont montrés par les
    // blocs « Le projet » / « Les chiffres » (courtage-simulateur.js), rangés
    // comme le formulaire. Les redire ici les afficherait deux fois.
    const DEJA_COURTAGE = d.activity === 'courtage'
      ? ['type_financement', 'objectif', 'montant_projet', 'montant_financement', 'apport'] : [];
    // ⚠ LES LIGNES D'ABORD, LE RENDU ENSUITE (08/12/2026) : la fiche de BTP
    // Expertise les pose en valeurs sur fond clair, les trois autres en lignes
    // à icône. Un seul parcours des champs pour les deux, sinon les deux
    // présentations finiraient par diverger — l'une afficherait un champ que
    // l'autre tairait, sans que rien ne le dise.
    const lignesDe = (rub) => [
      ...act.fields
        .filter(fl => rubriqueDe(fl.key) === rub && !MORCEAUX.includes(fl.key) && !DEJA_COURTAGE.includes(fl.key))
        .map(fl => {
          const v = ADRESSE_RECOLLEE[fl.key] ? adresseEntiere(fl.key) : d.fields?.[fl.key];
          if (v === undefined || v === '' || v === null || v === false) return null;
          const texte = fl.type === 'checkbox' ? 'Oui'
            : fl.type === 'date' ? fmtDate(v)
            : fl.type === 'number' && /€/.test(fl.label) ? eur(v)
            : fl.type === 'select' ? libelleOption(fl, v)
            : String(v);
          return { cle: fl.key, label: fl.label, valeur: esc(texte), long: fl.type === 'textarea' };
        }).filter(Boolean),
      // ⚠ PUIS TOUT CE QUE LA COPIE PORTE EN PLUS (25/09/2026 : « reprendre
      // toutes les informations qui ont été enregistrées dans le formulaire »).
      // `deja` écarte ce que les champs structurés disent déjà sous un autre
      // nom — la description est `detail`, les motifs sont `problematique` —
      // sans quoi la même phrase apparaîtrait deux fois sous deux intitulés.
      ...lignesDecouverte(d, rub, dejaDits).map(c => {
        const texte = c.liste ? c.valeur.join(' · ')
          : c.date ? fmtDate(c.valeur)
          : c.euros ? eur(c.valeur)
          : String(c.valeur);
        return { cle: c.cle, label: c.label, valeur: esc(texte), long: !!c.long };
      }),
    ];
    const champsDe = (rub) => lignesDe(rub).map(l => info('regle', l.label, l.valeur, 'est-gris')).join('');

    // Une ligne de la partie « Le prospect » d'un dossier de courtage : vide, elle
    // reste affichée avec « À compléter » — le code postal et la ville manquants
    // doivent se voir pour être demandés (18/11/2026).
    const infoCourtage = (icone, quoi, valeur, teinte) => valeur
      ? info(icone, quoi, valeur, teinte)
      : info(icone, quoi, '<span class="lrc-vide">À compléter</span>', `${teinte} est-vide`);
    // ⚠ UN SEUL FORMULAIRE DE FACTURATION POUR LES DEUX PRESENTATIONS : un
    // seul `#fact-form`, donc un seul gestionnaire plus bas. Deux copies du
    // même formulaire auraient deux listes de champs à tenir à jour.
    const formFacture = `
            <form class="form" id="fact-form">
              ${renderForm(champsFacture, { ...d.fields, amount: d.amount })}
              <div class="form-actions"><button class="btn primary sm" type="submit">Enregistrer</button></div>
            </form>`;
    // BTP : les factures du CRM (expertise et AMO) remplacent le bloc Henrri,
    // qui n'a jamais émis de facture (choix d'Élodie, 15/12/2026).
    const blocFactureHenrri = d.activity === 'btp' ? blocFacturesBtp()
      : estAmoHenrri(d) ? blocHenrri(d, etatCourant) : '';

    const blocSi = (titre, dedans, vide) => dedans || vide
      ? `<section class="rgdf-bloc"><h3>${esc(titre)}</h3>${dedans || `<p class="rgdf-rien">${esc(vide)}</p>`}</section>`
      : '';

    // ────────────────────── BTP Expertise : la fiche en colonne ─────────────
    // ⚠ BTP EXPERTISE A SA PROPRE PRESENTATION DEPUIS LE 08/12/2026 (Elodie :
    // « je voudrais changer la présentation et le visuel de la fiche projet »,
    // puis « je voyais plus une fiche projet comme celle là » en montrant la
    // fiche d'un chargé d'affaires). A gauche une colonne encre qui porte
    // l'affaire en bref et la frise des étapes, a droite les rubriques
    // numérotées. C'est la maquette L de la planche du 08/12.
    //
    // ⚠ ELLE NE VAUT QUE POUR BTP. Courtage a déjà la sienne (`lrc-fiche`),
    // RGD et propulsion gardent la présentation de la fiche client RGD : la
    // demande portait sur la fiche projet de BTP, et repeindre les quatre
    // métiers d'un coup n'a pas été demandé.
    //
    // ⚠ RIEN N'EST RETIRE DE L'ANCIENNE : les mêmes commandes, les mêmes
    // identifiants (`#d-fiche`, `#d-attr`, `#d-edit`, `#d-del`, `#d-won`,
    // `#d-lost`, `#d-reopen`, `[data-stage]`, `#note-form`, `#fact-form`), le
    // même onglet « Facturation », le même bloc de documents. Les
    // gestionnaires posés plus bas ne savent pas laquelle des deux est à
    // l'écran, et n'ont pas à le savoir.
    const ficheBtp = () => {
      const niveauFl = act.fields.find(fl => fl.key === 'niveau');
      // ⚠ LE NIVEAU DE MISSION PORTE SON TARIF DANS SON INTITULE
      // (« Expertise désordres & malfaçons — 3 pts · À partir de 990 € TTC ») :
      // sous le nom de l’affaire on ne garde que la prestation, le montant a
      // son encart juste en dessous.
      const sous = [
        d.fields?.niveau && niveauFl
          ? String(libelleOption(niveauFl, d.fields.niveau)).split(' — ')[0]
          : missionDe(d) === 'amo' ? 'AMO / accompagnement' : 'Expertise',
        d.fields?.ville || '',
      ].filter(Boolean).join(' · ');
      const etatCls = d.status === 'won' ? 'est-gagne' : d.status === 'lost' ? 'est-perdu' : '';
      const etatTexte = d.status === 'won' ? 'Gagnée le ' + fmtDate(d.won_at)
        : d.status === 'lost' ? 'Perdue' + (d.lost_reason ? ' — ' + d.lost_reason : '')
        : (etapes[curIdx]?.label || d.stage);
      const libelleChamp = (k) => act.fields.find(fl => fl.key === k)?.label || k;

      // ⚠ UNE VALEUR VIDE NE S'AFFICHE PAS — même règle qu'`info()` : un tiret
      // en face de six intitulés donne une fiche qui a l'air pleine et ne dit
      // rien. `vide` est l'exception, pour les deux dates de la mission : là,
      // l'absence EST l'information, et « à fixer » dit ce qui reste à faire.
      const val = (lbl, html, opts = {}) => {
        const corps = html || (opts.vide ? esc(opts.vide) : '');
        if (!corps) return '';
        return `<div class="fpb-ch${opts.large ? ' est-large' : ''}">`
          + `<span class="fpb-lbl">${esc(lbl)}</span>`
          + `<div class="fpb-val${html ? '' : ' est-vide'}">${corps}</div></div>`;
      };
      // ⚠ LES VALEURS COURTES D'ABORD, LES LONGUES ENSUITE : une description
      // pleine largeur posée au milieu de la grille laissait une rangée à
      // moitié vide au-dessus d'elle.
      const valsDe = (lignes) => [...lignes.filter(l => !l.long), ...lignes.filter(l => l.long)]
        .map(l => val(l.label, l.valeur, { large: l.long })).join('');
      const grille = (dedans, vide) => dedans
        ? `<div class="fpb-g">${dedans}</div>`
        : `<p class="fpb-rien">${esc(vide)}</p>`;

      const projet = lignesDe('projet');
      const mission = lignesDe('mission');
      const docs = docsOf('deals', id);
      const livrables = livrablesDuProjet(id);
      // ⚠ C'EST LA FICHE ENREGISTRÉE QUI FIGE LA COPIE IMPRIMÉE : sans elle il
      // n'y a rien à sortir, et le bouton reste gris.
      const aImprimer = !!d.fields?.decouverte;
      const livrablesPossibles = livrablesDuMetier(d);
      const compte = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

      // ⚠ L'HISTORIQUE DU CLIENT (15/12/2026, Élodie) : ses AUTRES missions au
      // cabinet — une expertise puis une AMO, deux biens — avec leurs documents,
      // pour ne plus les chercher à la main. Rapprochées par la FICHE CONTACT
      // (`contact_id`), pas par le nom : deux homonymes ne se mélangent pas.
      // Rien ne s'affiche quand il n'y en a pas : la rubrique serait vide sur
      // presque toutes les fiches.
      const historiqueClient = () => {
        if (!d.contact_id) return '';
        const autres = db.t('deals').filter(x => x.activity === d.activity && x.id !== id && x.contact_id === d.contact_id)
          .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
        if (!autres.length) return '';
        return `<h3 class="fpb-sec"><b>↺</b>Ses autres missions<em>${esc(compte(autres.length, 'mission'))}</em></h3>
          <div class="fpb-bloc fpb-histo">${autres.map(x => {
            const t = couleurMission(missionDe(x));
            const etat = x.status === 'won' ? 'Terminée' : x.status === 'lost' ? 'Perdue' : (stageOf(x.activity, x.stage)?.label || x.stage);
            const nDocs = docsOf('deals', x.id).length + livrablesDuProjet(x.id).length;
            return `<button type="button" class="fpb-histo-l${x.status === 'lost' ? ' perdue' : ''}" data-autre="${esc(x.id)}" style="--m:${t.couleur}">
              <i></i><span class="fpb-histo-t"><b>${esc(x.title)}</b>
                <em>${esc(missionDe(x) === 'amo' ? 'AMO' : 'Expertise')} · ${esc(etat)} · ${esc(fmtDate(x.created_at))}</em></span>
              <span class="fpb-histo-d">${x.amount ? `<b>${esc(eur(x.amount))}</b>` : ''}<em>${esc(compte(nDocs, 'document'))}</em></span>
            </button>`;
          }).join('')}</div>`;
      };

      // Le metier de l'affaire teinte la fiche : `couleurMission` est la seule
      // source de ces trois couleurs, partagee avec l'ecran Missions.
      const teinte = couleurMission(missionDe(d));
      return STYLE_FICHE_BTP + `
      <div class="fpb-grille ${missionDe(d) === 'amo' ? 'est-amo' : ''}"
        style="--m:${teinte.couleur};--m-clair:${teinte.clair};--m-encre:${teinte.encre}">
        <aside class="fpb-apercu">
          <span class="fpb-halo fpb-halo-1"></span><span class="fpb-halo fpb-halo-2"></span>
          <div class="fpb-corps">
            <p class="fpb-sur">L’affaire en bref</p>
            <div class="fpb-av">${esc(initiales(contact ? contactName(contact) : d.title))}</div>
            <h2>${esc(d.title)}</h2>
            ${sous ? `<p class="fpb-sous">${esc(sous)}</p>` : ''}
            <span class="fpb-etat ${etatCls}"><i></i>${esc(etatTexte)}</span>
            <ul class="fpb-coord">
              ${contact?.email ? `<li><span>✉</span><a href="mailto:${esc(contact.email)}">${esc(contact.email)}</a></li>` : ''}
              ${contact?.phone ? `<li><span>☎</span><a href="tel:${esc(contact.phone)}">${esc(contact.phone)}</a></li>` : ''}
              ${adresseEntiere('adresse') ? `<li><span>⌖</span>${esc(adresseEntiere('adresse'))}</li>` : ''}
              <li><span>👤</span><span>${marqueResponsable(d.owner_id) || 'Sans responsable'}</span></li>
              <!-- ⚠ LA DATE A SA LIGNE (09/12/2026) : collée à la pastille « À attribuer »,
                   elle tombait dans une colonne de quelques pixels et s'écrivait
                   une lettre par ligne. -->
              <li><span>🗓</span><span>Ouverte le ${esc(fmtDate(d.created_at))}</span></li>
            </ul>
            <div class="fpb-jauge">
              <span class="fpb-jauge-lbl">${engagee ? 'Facturation' : 'Montant'}</span>
              <div class="fpb-argent">${ligneArgent}</div>
            </div>
            <div class="fpb-jauge">
              <span class="fpb-jauge-lbl">Avancement</span>
              <b>${Math.max(0, curIdx) + 1} / ${etapes.length}</b>
              <div class="fpb-barre"><i style="width:${Math.round((Math.max(0, curIdx) + 1) / Math.max(1, etapes.length) * 100)}%"></i></div>
              <small>${d.status === 'open' ? `${daysSince(d.stage_changed_at) ?? 0} j dans l’étape · ` : ''}${esc(compte(events.length, 'échange'))}</small>
            </div>
            <!-- ⚠ LA FRISE EST LE LEVIER : cliquer une étape la change. Elle
                 passe dans la colonne, à la verticale, mais c'est le même
                 même data-stage et le même gestionnaire. -->
            <ul class="fpb-etapes">
              ${etapes.map((st, i) => `<li class="${i === curIdx ? 'cur' : i < curIdx ? 'fait' : ''}">
                <i></i><button data-stage="${esc(st.key)}" title="${esc(estEtapeFinale(d.activity, st.key)
                  ? 'Derniere etape. Y etre ne suffit pas : l affaire se gagne avec « Gagnee ».'
                  : st.delivery ? 'Etape de realisation — la mission tourne, elle n est pas encore gagnee'
                  : 'Probabilite ' + st.p + ' %')}">${esc(st.label)}</button></li>`).join('')}
            </ul>
            ${rdvs.length ? `<div class="fpb-rdv">
              <span class="fpb-rdv-titre">${rdvs.length > 1 ? `Rendez-vous (${rdvs.length})` : 'Rendez-vous'}</span>
              <ul>${rdvs.slice(0, 4).map(e => {
                const passe = String(e.day || '') < new Date().toISOString().slice(0, 10);
                const quand = e.all_day || !e.starts_at ? fmtDate(e.day) : fmtDateTime(e.starts_at);
                return `<li class="${passe ? 'est-passe' : ''}"><b>${esc(quand)}</b></li>`;
              }).join('')}</ul>
            </div>` : ''}
          </div>
        </aside>

        <div class="fpb-form">
          <div class="fpb-tete">
            <h2>Fiche projet</h2>
            ${/* ⚠ CHECK-LIST ET RAPPORT PORTENT L'AFFAIRE OUVERTE (08/12/2026).
                  Ils vivaient dans l'en-tête du pipeline, où ils ouvraient la
                  LISTE de toutes les visites : il fallait y retrouver son
                  client à la main, alors qu'on venait de sa fiche. D'ici, le
                  lien dit DE QUEL dossier il s'agit, et l'écran ouvre la
                  check-list ou le rapport de ce dossier — ou propose de créer
                  la visite, l'affaire déjà remplie.
                  ⚠ LES DEUX MÉTIERS N'ONT PAS LES MÊMES ÉCRANS : l'expertise
                  travaille par VISITE (`?affaire=`, l'écran remonte au relevé),
                  l'AMO par MISSION (`?mission=`, déjà l'identifiant de
                  l'affaire). Un seul paramètre pour les deux aurait ouvert un
                  écran vide d'un côté. */ ''}
            <div class="fpb-outils">${(missionDe(d) === 'amo' ? [
    ['Check-list', `#/btp/amo-checklist?mission=${encodeURIComponent(id)}&retour=${encodeURIComponent(id)}`],
    ['Rapport', `#/btp/amo-rapport?mission=${encodeURIComponent(id)}&retour=${encodeURIComponent(id)}`],
  ] : [
    ['Check-list', `#/btp/expertise-checklist?affaire=${encodeURIComponent(id)}&retour=${encodeURIComponent(id)}`],
    ['Rapport', `#/btp/expertise-rapport?affaire=${encodeURIComponent(id)}&retour=${encodeURIComponent(id)}`],
  ]).map(([mot, href]) => `<a class="fpb-outil" data-outil href="${href}">${esc(mot)}</a>`).join('')}${
    /* ⚠ LA FICHE DE MISSION EST TOUJOURS LÀ (09/12/2026, Élodie : « sur cette
       fiche je ne retrouve pas le bouton de la fiche de mission »). Elle
       n'apparaissait, en pied de fiche, qu'une fois la fiche projet
       enregistrée — c'est elle qui fige la copie qu'on imprime. Une affaire
       arrivée du site n'en a pas encore : le bouton ouvre alors « Modifier »,
       et le dit, plutôt que de disparaître. ⚠ ELLE EST GRISEE, PLUS UN RACCOURCI VERS " MODIFIER " (11/12/2026,
       Élodie : " les boutons fiche de missions et modifier sont les memes ? ").
       Tant que la fiche projet n’avait pas ete enregistree, ce bouton
       affichait un message puis CLIQUAIT " Modifier " a la place de
       l’utilisateur : deux boutons voisins qui ouvraient le meme ecran. Le
       repli avait un sens quand " Modifier " etait en pied de page ; il est
       monte juste a cote le 09/12. Grise, le bouton dit POURQUOI il n’est pas
       cliquable au lieu d’emmener ailleurs. */ ''}<button type="button" class="fpb-outil" id="d-fiche"${aImprimer ? '' : ' disabled'}
              title="${aImprimer ? 'Imprimer la fiche de mission' : 'Rien à imprimer : complétez la fiche projet avec « Modifier », puis enregistrez.'}">Fiche de mission</button><button type="button" class="fpb-outil fpb-modifier" id="d-edit">Modifier</button></div>
            <!-- ⚠ LA FACTURATION RESTE DERRIERE SON ONGLET (25/09/2026) : six
                 lignes de chiffres et le bloc Henrri au milieu du dossier
                 noyaient le projet. L'onglet n'était pas dans la maquette ;
                 l'enlever aurait enlevé l'écran de facturation avec lui. -->
            <div class="pill-tabs fpb-onglets" role="tablist">
              <button type="button" data-onglet="fiche" class="on">Le dossier</button>
              <button type="button" data-onglet="facture">Facturation</button>
            </div>
            <button class="fpb-fermer" data-close aria-label="Fermer">✕</button>
          </div>

          <div class="fpb-vue" data-vue="fiche">
            <h3 class="fpb-sec"><b>1</b>Le client</h3>
            ${grille(
              val('Contact', contact ? esc(contactName(contact)) : '')
              + val('Téléphone', contact?.phone ? `<a href="tel:${esc(contact.phone)}">${esc(contact.phone)}</a>` : '')
              + val('E-mail', contact?.email ? `<a href="mailto:${esc(contact.email)}">${esc(contact.email)}</a>` : '')
              + val('Adresse du client', esc([contact?.address, contact?.postal_code, contact?.city]
                  .map(x => String(x || '').trim()).filter(Boolean).join(', ')))
              + val('Entreprise', org ? esc(org.name) : '')
              + val('Canal', esc(d.channel || ''))
              + val('Apporteur', refOrg ? esc(refOrg.name) : refC ? esc(contactName(refC)) : '')
              + val('Responsable', scope.isDirection
                  ? `<select class="fpb-resp${d.owner_id ? '' : ' est-libre'}" data-resp aria-label="Responsable de l’affaire">
                      <option value="">${d.owner_id ? '—' : 'À attribuer…'}</option>
                      ${d.owner_id ? `<option value="${esc(d.owner_id)}" selected>${esc(userName(d.owner_id))}</option>` : ''}
                    </select>`
                  : marqueResponsable(d.owner_id))
              + valsDe(lignesDe('prospect')), 'Aucune coordonnée renseignée.')}
            ${historiqueClient()}

            <h3 class="fpb-sec"><b>2</b>Le bien</h3>
            ${grille(valsDe(projet.filter(l => BIEN_BTP.includes(l.cle))), 'Le bien n’a pas encore été décrit.')}

            <h3 class="fpb-sec"><b>3</b>${missionDe(d) === 'amo' ? 'Les travaux' : 'Les désordres'}</h3>
            ${grille(
              val('Motifs de la demande', esc(d.fields?.problematique || ''))
              + valsDe(projet.filter(l => !BIEN_BTP.includes(l.cle)))
              + val('Description', esc(d.fields?.detail || ''), { large: true }),
              'Le projet n’a pas encore été décrit.')}

            <h3 class="fpb-sec"><b>4</b>La mission</h3>
            ${grille(valsDe(mission)
              + (d.fields?.date_visite ? '' : val(libelleChamp('date_visite'), '', { vide: 'à fixer' }))
              + (d.fields?.date_rapport ? '' : val(libelleChamp('date_rapport'), '', { vide: 'à fixer' })),
              'La mission n’a pas encore été cadrée.')}

            <h3 class="fpb-sec"><b>5</b>Échanges<em>${esc(compte(events.length, 'échange'))}</em></h3>
            <div class="fpb-bloc">
              <form id="note-form" class="rgdf-ajout">
                <input name="body" required placeholder="Noter un appel, un échange, une décision…">
                <button class="btn sm" type="submit">Ajouter</button>
              </form>
              <div class="timeline">${events.length
                ? events.map(e => `<div class="tl ${esc(e.kind)}"><div class="meta">${esc(fmtDateTime(e.created_at))} · ${esc(userName(e.author_id))}</div>${esc(e.body)}</div>`).join('')
                : '<p class="fpb-rien">Aucun échange enregistré.</p>'}</div>
            </div>

            ${/* ⚠ LES LIVRABLES NE SONT PAS LES PIÈCES JOINTES (09/12/2026,
                  Élodie : « tout document pdf/livrable que l'on crée je voudrais
                  pouvoir retrouver ce document dans la fiche projet »). En
                  dessous vivent les photos, devis et factures qu'on DÉPOSE ;
                  ici, les documents que le cabinet PRODUIT et signe. Les
                  mélanger dans un seul bloc aurait noyé le rapport au milieu de
                  quarante photos de fissures.
                  ⚠ LA LISTE EST CELLE DE `btp-documents.js`, pas une liste
                  réécrite ici : elle connaît les deux métiers, et un quatrième
                  livrable ajouté là-bas apparaîtra ici sans qu'on y touche. */ ''}
            <h3 class="fpb-sec"><b>6</b>Les livrables<em>${esc(compte(livrables.length, 'document'))}</em></h3>
            <div class="fpb-bloc fpb-livrables">
              ${livrables.length ? `<ul class="fpl-liste">${livrables.map(l => `
                ${/* ⚠ `retour=` SUR CHAQUE LIEN (11/12/2026) : le document saura
                      rouvrir la fiche d'où l'on vient. La fiche est une fenêtre,
                      elle n'a pas d'adresse — sans ce paramètre, Précédent
                      ramène l'écran de départ mais pas la fiche. */ ''}
                <li><a class="fpl" href="${l.hash}&retour=${encodeURIComponent(id)}" data-outil>
                  <i aria-hidden="true">${l.icone}</i>
                  <span class="fpl-t"><b>${esc(l.titre)}</b>${l.detail ? `<em>${esc(l.detail)}</em>` : ''}</span>
                  <span class="fpl-d">${l.date ? esc(fmtDate(l.date)) : 'sans date'}</span>
                  <span class="fpl-e${estFinalise(l) ? ' est-finalise' : ''}">${estFinalise(l) ? 'Finalisé' : 'Brouillon'}</span>
                </a></li>`).join('')}</ul>`
                : `<p class="fpb-rien">Aucun livrable n’a encore été ouvert pour ce projet.
                   ${/* ⚠ `data-outil` SUR CES LIENS AUSSI : sans lui la modale reste
                         ouverte et l'écran s'affiche DERRIÈRE elle, défilement bloqué.
                         Même piège que les trois boutons du bandeau. */ ''}
                   ${livrablesPossibles.map(l => `<a class="fpl-vide" data-outil href="${l.hash(id)}&retour=${encodeURIComponent(id)}">${esc(l.titre)}</a>`).join('')}</p>`}
            </div>

            <h3 class="fpb-sec"><b>7</b>Pièces jointes<em>${esc(compte(docs.length, 'document'))}</em></h3>
            <div class="fpb-bloc fpb-docs">${documentsSection('deals', id, { title: '' })}</div>
          </div>

          <div class="fpb-vue" data-vue="facture" hidden>
            <h3 class="fpb-sec"><b>€</b>Facturation</h3>
            ${formFacture}
            ${blocFactureHenrri}
          </div>

          <!-- ⚠ LE PIED EST HORS DES DEUX VOLETS : passer à la facturation ne
               doit pas faire disparaître « Modifier » ni « Gagnée ». -->
          <div class="fpb-pied">
            ${/* Plus de « Changer de responsable » ici (09/12/2026) : le champ
                 Responsable de la rubrique 1 fait la même chose, sur place. */ ''}
            ${/* « Modifier » est monté en haut, à côté des outils (09/12/2026). */ ''}
            <button class="btn ghost sm danger" id="d-del">🗑 Mettre à la corbeille</button>
            <span class="fpb-espace"></span>
            <span class="fpb-issues">${d.status === 'open'
              ? '<button class="btn ghost sm fpb-perdue" id="d-lost">✕ Perdue</button>'
                + '<button class="btn sm fpb-ok" id="d-won">✓ Gagnée</button>'
              : '<button class="btn ghost sm" id="d-reopen">↺ Réouvrir</button>'}</span>
          </div>
        </div>
      </div>`;
    };

    const html = d.activity === 'btp' ? ficheBtp() : `
      <div class="rgdf-hero">
        <div class="rgdf-hero-haut">
          <div class="rgdf-avatar">${esc(initiales(contact ? contactName(contact) : d.title))}</div>
          <div class="rgdf-identite">
            ${d.activity === 'courtage' ? `<span class="lrc-sourcil"><i></i>Dossier de financement${feuDossier(d)
              ? ` <b class="lrc-feu est-${feuDossier(d)}"><i></i>${esc(FEUX[feuDossier(d)].libelle)}</b>` : ''}</span>` : ''}
            <h2>${esc(d.title)}</h2>
            <div class="rgdf-argent">${ligneArgent}</div>
            <div class="rgdf-meta">
              <span class="rgdf-tag">${esc(act.label)}</span>
              <span class="rgdf-tag ${d.status === 'lost' ? 'est-perdu' : 'est-etape'}">${
                d.status === 'won' ? 'Gagnée le ' + esc(fmtDate(d.won_at))
                : d.status === 'lost' ? 'Perdue' + (d.lost_reason ? ' — ' + esc(d.lost_reason) : '')
                : esc(etapes[curIdx]?.label || d.stage)}</span>
              ${d.status === 'open' ? `<span class="rgdf-tag">${daysSince(d.stage_changed_at) ?? 0} j dans l’étape</span>` : ''}
              <span class="rgdf-tag">Créée le ${esc(fmtDate(d.created_at))}</span>
            </div>
          </div>

          <!-- ⚠ LE COIN HAUT DROIT NE PORTE QUE L ISSUE DE L AFFAIRE, plus
               les rendez-vous. Les commandes ordinaires - fiche de mission,
               responsable, modifier, supprimer - RESTENT dans leur rangee sous
               l en-tete, avec leurs intitules entiers. Les avoir entassees
               dans le coin obligeait a les abreger : un bouton nomme par une
               seule icone se devine, il ne se lit pas.

               ⚠ GAGNEE ET PERDUE FORMENT UNE PAIRE : meme forme, meme poids,
               deux teintes. Ce sont les deux issues du meme choix, pas deux
               commandes de plus. Teintees au repos, pleines au survol, pour
               qu on voie ce qu on declare avant de cliquer - le gros bouton
               rouge plein au milieu de la fiche se cliquait par accident.

               ⚠ GAGNEE RESTE SUR TOUTES LES ETAPES OUVERTES, et ce n est pas
               un oubli : c est une demande retiree par Mickael lui-meme le
               25/09/2026. Une version intermediaire ne l affichait qu a la
               derniere etape ; elle a ete retiree parce que setWon sait aussi
               declarer gagnee une affaire qui n y est pas encore et la
               DEPLACER a l etape finale. Restreindre l affichage fermait donc
               ce chemin-la sans le dire. -->
          <div class="rgdf-coin">
            <div class="rgdf-issues">
              ${d.status === 'open'
                ? '<button class="rgdf-issue est-gagne" id="d-won">✓ Gagnée</button>'
                  + '<button class="rgdf-issue est-perdu" id="d-lost">✕ Perdue</button>'
                : '<button class="rgdf-issue est-rouvre" id="d-reopen">↺ Réouvrir</button>'}
            </div>
            ${rdvs.length ? `<div class="rgdf-rdv">
              <span class="rgdf-rdv-titre">${rdvs.length > 1 ? `Rendez-vous <b>${rdvs.length}</b>` : 'Rendez-vous'}</span>
              <ul>${rdvs.slice(0, 4).map(e => {
                const passe = String(e.day || '') < new Date().toISOString().slice(0, 10);
                const quand = e.all_day || !e.starts_at ? fmtDate(e.day) : fmtDateTime(e.starts_at);
                return `<li class="${passe ? 'est-passe' : ''}"><b>${esc(quand)}</b></li>`;
              }).join('')}</ul>
            </div>` : ''}
          </div>
        </div>

        <div class="rgdf-actions">
          ${d.fields?.decouverte ? '<button class="btn ghost sm" id="d-fiche">🖨 Fiche de mission</button>' : ''}
          ${scope.isDirection ? `<button class="btn ghost sm" id="d-attr">👤 ${d.owner_id ? 'Changer de responsable' : 'Attribuer'}</button>` : ''}
          <button class="btn ghost sm" id="d-edit">✎ Modifier</button>
          <!-- ⚠ BTP JETTE, LES AUTRES DÉTRUISENT ENCORE. Une affaire BTP part
               dans btp_corbeille avec tout ce qui pend ; ailleurs la
               suppression reste immédiate, faute d'une corbeille qui sache
               reprendre les chantiers et les paiements d'une affaire RGD. -->
          <button class="btn ghost sm danger" id="d-del">🗑 ${d.activity === 'btp' ? 'Mettre à la corbeille' : 'Supprimer'}</button>
        </div>
      </div>

      <!-- La frise EST le levier : cliquer une etape la change. Elle etait deja
           la, mais noyee sous la barre de boutons ; elle passe sous l'en-tete,
           a la place qu'elle a sur la fiche client RGD. -->
      <div class="rgdf-piste ${d.status === 'lost' ? 'est-perdu' : ''}">
        <div class="rgdf-jalons">
          <div class="rgdf-rail"><span style="width:${curIdx <= 0 ? 0
            : Math.round((curIdx / Math.max(1, etapes.length - 1)) * 100)}%"></span></div>
          ${etapes.map((st, i) => `
            <button data-stage="${esc(st.key)}" title="${esc(estEtapeFinale(d.activity, st.key)
                ? 'Derniere etape. Y etre ne suffit pas : l affaire se gagne avec « Gagnee ».'
                : st.delivery ? 'Etape de realisation — la mission tourne, elle n est pas encore gagnee'
                : 'Probabilite ' + st.p + ' %')}"
              class="${i === curIdx ? 'cur' : i < curIdx ? 'past' : ''}">
              <i></i><span>${esc(st.label)}</span>
            </button>`).join('')}
        </div>
      </div>

      <!-- ⚠ LA FACTURATION EST DERRIERE UN ONGLET, pas supprimee : six lignes de
           chiffres et le bloc Henrri au milieu du dossier noyaient le projet. -->
      <div class="pill-tabs rgdf-onglets" role="tablist">
        <button type="button" data-onglet="fiche" class="on">Le dossier</button>
        <button type="button" data-onglet="facture">Facturation</button>
      </div>

      ${d.activity === 'courtage' ? `
      <!-- ⚠ LA FICHE D'UN DOSSIER DE COURTAGE EN QUATRE PARTIES (18/11/2026, Mickael :
           « une partie projet, une partie chiffres, une partie prospect et une partie
           rendez-vous ») — les quatre étapes du formulaire « + Prospect », dans le
           même ordre : à gauche ce qu'on finance, à droite qui et quand. Chaque
           partie s'affiche même vide, avec « à compléter » : une partie absente
           faisait croire que l'information n'existait pas dans le CRM. -->
      <div class="rgdf-corps lrc-corps-fiche" data-vue="fiche">
        <div class="rgdf-colonne">
          ${blocSimulateurFiche(d, { toujours: true, contact })}
          <!-- ⚠ L'HISTORIQUE SOUS « LES CHIFFRES » (18/11/2026, Mickael : « pour
               recentrer tous les éléments ») : à gauche le dossier et ce qui s'y
               est dit, à droite la personne, le rendez-vous et les pièces. -->
          <section class="rgdf-bloc rgdf-suivi">
            <h3>Historique <span class="rgdf-compte">${events.length}</span></h3>
            <form id="note-form" class="rgdf-ajout">
              <input name="body" required placeholder="Noter un appel, un échange, une décision…">
              <button class="btn sm" type="submit">Ajouter</button>
            </form>
            <div class="timeline">${events.length
              ? events.map(e => `<div class="tl ${esc(e.kind)}"><div class="meta">${esc(fmtDateTime(e.created_at))} · ${esc(userName(e.author_id))}</div>${esc(e.body)}</div>`).join('')
              : '<p class="rgdf-rien">Aucun échange enregistré.</p>'}</div>
          </section>

          ${blocSi('Le dossier bancaire', champsDe('projet'), '')}
        </div>
        <div class="rgdf-colonne">
          <section class="rgdf-bloc lrc-partie">
            <h3><span class="lrc-num-partie">3</span>Le prospect</h3>
            ${infoCourtage('personne', 'Nom', contact ? `<a href="#/contacts/${esc(contact.id)}" data-close>${esc(contactName(contact))}</a>` : '', 'est-orange')}
            ${infoCourtage('tel', 'Téléphone', contact?.phone ? `<a href="tel:${esc(contact.phone)}">${esc(contact.phone)}</a>` : '', 'est-vert')}
            ${infoCourtage('mail', 'E-mail', contact?.email ? `<a href="mailto:${esc(contact.email)}">${esc(contact.email)}</a>` : '', 'est-bleu')}
            ${infoCourtage('maison', 'Adresse', esc(contact?.address || ''), 'est-orange')}
            <div class="lrc-cp-ville">
              ${infoCourtage('maison', 'Code postal', esc(contact?.postal_code || ''), 'est-orange')}
              ${infoCourtage('maison', 'Ville', esc(contact?.city || ''), 'est-orange')}
            </div>
            ${infoCourtage('source', 'Comment il nous a connus', esc(d.channel || contact?.channel || ''), 'est-violet')}
            ${refOrg || refC ? info('personne', 'Apporteur', refOrg ? esc(refOrg.name) : esc(contactName(refC)), 'est-vert') : ''}
            ${info('personne', 'Responsable', marqueResponsable(d.owner_id), 'est-gris')}
          </section>
          ${(() => {
            // La partie « Le rendez-vous » : le prochain en grand, puis le reste.
            const aVenir = db.t('activities').filter(a => a.deal_id === id && !a.done)
              .sort((x, y) => (String(x.due_date || '9') + (x.due_time || '')).localeCompare(String(y.due_date || '9') + (y.due_time || '')));
            // ⚠ UNE TÂCHE D'APPEL N'EST PAS UN RENDEZ-VOUS (18/11/2026,
            // Christophe : « tu as calé un rendez-vous sur la fiche projet mais
            // aucun rendez-vous n'a été calé, d'où tu sors ça ? »).
            // Le repli `|| aVenir[0]` affichait la PREMIÈRE action à venir en
            // grand, sous le titre « Le rendez-vous ». Or toute demande entrante
            // reçoit automatiquement une tâche « Appeler le prospect (lead
            // entrant) » datée du lendemain (`intake_lead_v2`) : chaque dossier
            // annonçait donc un rendez-vous que personne n'avait pris, à une
            // date qui n'avait été convenue avec personne. Un rendez-vous est
            // un engagement vis-à-vis du prospect ; l'inventer est pire que ne
            // rien afficher. Sans `type === 'rdv'`, le bloc dit qu'il n'y en a
            // pas — et la tâche d'appel reste, plus bas, dans les actions.
            const prochain = aVenir.find(a => a.type === 'rdv');
            const quand = prochain?.due_date
              ? new Date(prochain.due_date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
            return `<section class="rgdf-bloc lrc-partie">
              <h3><span class="lrc-num-partie">4</span>Le rendez-vous
                <button type="button" class="btn ghost sm" id="d-rdv" style="margin-left:auto">+ Rendez-vous</button></h3>
              ${prochain ? `<div class="lrc-prochain">
                  <span class="lrc-prochain-date"><b>${esc(quand || 'Sans date')}</b>${prochain.due_time ? `<em>${esc(prochain.due_time)}</em>` : ''}</span>
                  <span class="lrc-prochain-quoi">${esc(prochain.title)}<em>${esc(userName(prochain.assignee_id))}</em></span>
                  <!-- ⚠ ANNULER FAIT LES DEUX GESTES À LA FOIS (19/11/2026,
                       Mickael : « comment je peux annuler un rendez-vous et
                       libérer un rendez-vous sur le site »). Il fallait
                       supprimer l'événement dans Google Agenda pour rendre le
                       créneau, PUIS retirer la tâche ici — et rien ne reliait
                       les deux : un oubli laissait soit un créneau bloqué pour
                       rien, soit une fiche annonçant un rendez-vous mort. -->
                  <button type="button" class="lrc-rdv-annuler" data-annuler="${esc(prochain.id)}" data-quand="${esc((quand || '') + (prochain.due_time ? ' à ' + prochain.due_time : ''))}"
                    title="Annuler ce rendez-vous et libérer le créneau sur le site">Annuler</button>
                </div>` : '<p class="rgdf-rien">Aucun rendez-vous prévu. « + Rendez-vous » en programme un.</p>'}
              ${aVenir.length ? `<h4 class="lrc-sous-titre">Toutes les actions à venir</h4>
                <div class="lrc-actions-liste">${aVenir.map(a => activityRowHtml(a)).join('')}</div>` : ''}
              <button type="button" class="lrc-lien-action" id="d-action">+ Autre action (appel, relance, pièces…)</button>
            </section>`;
          })()}
          ${documentsSection('deals', id)}
        </div>
      </div>` : `
      <div class="rgdf-corps" data-vue="fiche">
        <div class="rgdf-colonne">
          ${blocSi('Le prospect', `
            ${info('personne', 'Contact', contact ? `<a href="#/contacts/${esc(contact.id)}" data-close>${esc(contactName(contact))}</a>` : '', 'est-orange')}
            ${info('tel', 'Téléphone', contact?.phone ? `<a href="tel:${esc(contact.phone)}">${esc(contact.phone)}</a>` : '', 'est-vert')}
            ${info('mail', 'E-mail', contact?.email ? `<a href="mailto:${esc(contact.email)}">${esc(contact.email)}</a>` : '', 'est-bleu')}
            <!-- ⚠ L'ADRESSE DU CLIENT NE S'AFFICHAIT NULLE PART, alors qu'elle se
                 saisit à la première étape de la fiche projet. Elle est recollée
                 ici comme celle du bien — et ce n'est PAS la même : le client
                 peut habiter à cent kilomètres du chantier. -->
            ${info('maison', 'Adresse', esc([contact?.address, contact?.postal_code, contact?.city]
              .map(x => String(x || '').trim()).filter(Boolean).join(', ')), 'est-orange')}
            ${info('maison', 'Entreprise', org ? `<a href="#/contacts/${esc(org.id)}" data-close>${esc(org.name)}</a>` : '', 'est-bleu')}
            ${info('source', 'Canal', esc(d.channel || ''), 'est-violet')}
            ${info('personne', 'Apporteur', refOrg ? esc(refOrg.name) : refC ? esc(contactName(refC)) : '', 'est-vert')}
            ${info('personne', 'Responsable', marqueResponsable(d.owner_id), 'est-gris')}
            ${champsDe('prospect')}`, 'Aucune coordonnée renseignée.')}

          <!-- ⚠ LE VERDICT DU SIMULATEUR (17/11/2026) : feu, chiffres, blocages et
               leviers d'une demande venue de lareferencecourtage.fr. Rangés dans
               fields sous des clés que act.fields ne déclare pas, ils ne
               s'affichaient nulle part. Rien pour une affaire qui n'en vient pas. -->
          ${blocSimulateurFiche(d, { contact })}

          ${blocSi(d.activity === 'courtage' ? 'Le dossier bancaire' : 'Le projet',
            info('regle', 'Motifs de la demande', esc(d.fields?.problematique || ''), 'est-gris')
            + info('regle', 'Description', esc(d.fields?.detail || ''), 'est-gris')
            + champsDe('projet'), d.activity === 'courtage' ? '' : 'Le projet n’a pas encore été décrit.')}
          ${blocSi('La mission', champsDe('mission'), '')}
        </div>

        <!-- ⚠ L'HISTORIQUE PASSE A DROITE (demande du 25/09), au-dessus des
             actions a venir, qui RESTENT : elles portent les relances. -->
        <div class="rgdf-colonne">
          <section class="rgdf-bloc rgdf-suivi">
            <h3>Historique <span class="rgdf-compte">${events.length}</span></h3>
            <form id="note-form" class="rgdf-ajout">
              <input name="body" required placeholder="Noter un appel, un échange, une décision…">
              <button class="btn sm" type="submit">Ajouter</button>
            </form>
            <div class="timeline">${events.length
              ? events.map(e => `<div class="tl ${esc(e.kind)}"><div class="meta">${esc(fmtDateTime(e.created_at))} · ${esc(userName(e.author_id))}</div>${esc(e.body)}</div>`).join('')
              : '<p class="rgdf-rien">Aucun échange enregistré.</p>'}</div>
          </section>

          ${documentsSection('deals', id)}
        </div>
      </div>
      `}

      <!-- ⚠ LA FACTURATION SE SAISIT ICI, pas dans le formulaire de modification
           (demande du 25/09/2026, deux fois). Elle se lit dans cet onglet : la
           saisir ailleurs obligeait à ouvrir une fenêtre, à descendre sous
           quinze champs de mission, et à revenir pour vérifier.
           ⚠ C'est un formulaire à part, PAS un appel au formulaire de l'affaire :
           openModal remplace la fenêtre courante, donc ouvrir un formulaire
           d'ici fermerait la fiche. -->
      <div class="rgdf-corps" data-vue="facture" hidden>
        <div class="rgdf-colonne rgdf-large">
          <section class="rgdf-bloc">
            <h3>Facturation</h3>
            ${formFacture}
          </section>
          ${blocFactureHenrri}
        </div>
      </div>`;
    // Le titre est dans l'en-tête de la fiche : le repasser à `openModal` le
    // ferait lire deux fois, à deux tailles différentes.
    const m = openModal('', html, { wide: true, onClose: () => onChange?.() });
    m.classList.add('rgdf');
    // La fiche d'un dossier de courtage prend la charte de lareferencecourtage.fr
    // (18/11/2026) : tout est sous `.lrc-fiche` dans app.css, RGD et BTP ne bougent pas.
    m.classList.toggle('lrc-fiche', d.activity === 'courtage');
    // Et BTP Expertise la sienne (08/12/2026) : la colonne encre et les
    // rubriques numérotées, tout en `fpb-` dans `STYLE_FICHE_BTP`.
    m.classList.toggle('fpb', d.activity === 'btp');
    const refresh = () => { render(); onChange?.(); };

    // ⚠ UN OUTIL FERME LA FENÊTRE AVANT DE NAVIGUER. Rien ne ferme la modale
    // sur un changement d'adresse : le lien seul aurait affiché la check-list
    // DERRIÈRE la fiche projet, backdrop compris, et le corps de la page serait
    // resté bloqué au défilement (`no-scroll`).
    m.querySelectorAll('[data-outil]').forEach(a => a.addEventListener('click', (ev) => {
      ev.preventDefault();
      const ou = a.getAttribute('href');
      closeModal();
      location.hash = ou;
    }));

    // ⚠ LES ONGLETS NE RECHARGENT RIEN : ils montrent et cachent deux blocs
    // déjà rendus. Redessiner à chaque clic perdrait la note en cours de
    // frappe dans l'historique, et rouvrirait la modale pour rien.
    m.querySelectorAll('[data-onglet]').forEach(b => b.onclick = () => {
      m.querySelectorAll('[data-onglet]').forEach(x => x.classList.toggle('on', x === b));
      m.querySelectorAll('[data-vue]').forEach(v => { v.hidden = v.dataset.vue !== b.dataset.onglet; });
    });
    const fact = m.querySelector('#fact-form');
    if (fact) fact.onsubmit = async (e) => {
      e.preventDefault();
      const lu = readForm(fact, champsFacture);
      const { amount, ...enFiches } = lu;
      const dd = db.byId('deals', id);
      // ⚠ `fields` est remplace en bloc par Supabase : on repart de l'existant,
      // sinon enregistrer une date de facture effacerait l'adresse du bien.
      await db.update('deals', id, { amount, fields: { ...dd.fields, ...enFiches } });
      toast('Facturation enregistrée');
      refresh();
    };

    m.querySelectorAll('[data-stage]').forEach(b => b.onclick = async () => { const dd = db.byId('deals', id); const st = stageOf(dd.activity, b.dataset.stage); if (dd.status === 'lost') return toast('Réouvrez l\'affaire avant de changer d\'étape', 'warn'); if (dd.status === 'won' && !st.delivery) return toast('Affaire gagnée : réouvrez-la pour revenir à une étape commerciale', 'warn'); await moveStage(dd, b.dataset.stage); refresh(); });
    m.querySelector('#d-won')?.addEventListener('click', async () => { await setWon(db.byId('deals', id)); refresh(); });
    m.querySelector('#d-lost')?.addEventListener('click', () => setLost(db.byId('deals', id), refresh, render));
    if (d.activity === 'courtage') {
      bindActivityRows(m, render, () => openDeal(id, onChange));
      // « + Rendez-vous » rouvre le formulaire du dossier à son étape 4.
      m.querySelector('#d-rdv')?.addEventListener('click', async () => {
        const { nouveauProspectCourtage } = await import('./courtage-nouveau.js');
        nouveauProspectCourtage(() => { onChange?.(); openDeal(id, onChange); },
          // ⚠ LA SECTION SE NOMME, ELLE NE SE NUMÉROTE PLUS (19/11/2026) : le
          // formulaire est passé de quatre à neuf étapes pour suivre l'ordre du
          // simulateur, et ce `3` serait tombé sur « Ses revenus » — sans
          // erreur, et sans que rien ne le dise.
          { dealId: id, etape: 'rdv', retour: () => openDeal(id, onChange) });
      });
      // ⚠ ANNULER EST IRRÉVERSIBLE DES DEUX CÔTÉS : l'événement quitte
      // l'agenda de l'agence et la tâche quitte la fiche. On demande donc
      // confirmation, en disant ce qui va se passer plutôt qu'en demandant
      // « êtes-vous sûr ? ».
      m.querySelector('[data-annuler]')?.addEventListener('click', async (ev) => {
        const bouton = ev.currentTarget;
        // Le créneau est lu sur le bouton : le gestionnaire est posé hors de
        // la portée du rendu, et relire la tâche pour l'afficher serait un
        // aller-retour pour une phrase.
        const ok = await confirm(
          `Annuler le rendez-vous du ${bouton.dataset.quand || 'créneau choisi'} ? `
          + 'Il sera retiré de la fiche et son créneau redeviendra disponible sur '
          + 'le site. Le prospect n’est pas prévenu : à vous de l’appeler.');
        if (!ok) return;
        bouton.disabled = true;
        bouton.textContent = 'Annulation…';
        try {
          const jeton = await db.accessToken();
          const r = await fetch(`${CONFIG.SUPABASE_URL}/functions/v1/annuler-rdv-courtage`, {
            method: 'POST',
            headers: {
              apikey: CONFIG.SUPABASE_ANON_KEY,
              Authorization: `Bearer ${jeton}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ activity_id: bouton.dataset.annuler }),
          });
          const data = await r.json().catch(() => ({}));
          if (!r.ok || !data.ok) throw new Error(data.erreur || `HTTP ${r.status}`);
          // ⚠ ON DIT CE QU'A FAIT L'AGENDA, pas un « c'est fait » global : si le
          // créneau n'a pas pu être libéré, il reste un geste à faire là-bas, et
          // personne ne le devinera tout seul.
          toast(/libéré/.test(String(data.agenda))
            ? 'Rendez-vous annulé, créneau libéré sur le site.'
            : `Rendez-vous annulé. Créneau du site : ${data.agenda}.`);
          await db.rafraichir?.('activities');
          onChange?.(); openDeal(id, onChange);
        } catch (e) {
          bouton.disabled = false;
          bouton.textContent = 'Annuler';
          toast(`L’annulation a échoué : ${String(e.message).slice(0, 120)}`);
        }
      });
      m.querySelector('#d-action')?.addEventListener('click', () => activityForm(
        { deal_id: id, contact_id: d.contact_id, activity: 'courtage' }, null,
        () => openDeal(id, onChange), () => openDeal(id, onChange)));
    }
    m.querySelector('#d-reopen')?.addEventListener('click', async () => { await reopen(db.byId('deals', id)); refresh(); });
    m.querySelector('#d-fiche')?.addEventListener('click', async () => {
      const dd = db.byId('deals', id);
      // ⚠ LE GARDE RESTE, IL N'OUVRE PLUS RIEN (11/12/2026). Le bouton du
      // bandeau est désormais grisé dans ce cas, donc on n'arrive ici que par
      // le pied de la fiche courtage — ou par une affaire dont la fiche a été
      // vidée depuis l'affichage. Un message, et on en reste là : emmener
      // l'utilisateur ailleurs sans qu'il l'ait demandé était le défaut.
      if (dd?.activity === 'btp' && !dd.fields?.decouverte) {
        toast('La fiche de mission se construit depuis la fiche projet : complétez-la avec « Modifier » et enregistrez, puis imprimez.', 'warn');
        return;
      }
      try {
        const { imprimerFicheDeal } = await import('./btp-fiche.js');
        // La feuille imprimee reprend les valeurs COURANTES, pas celles du jour
        // ou la fiche decouverte a ete remplie.
        await imprimerFicheDeal(ficheAJour(db.byId('deals', id)));
      } catch (err) { toast(err.message, 'err'); }
    });
    m.querySelector('#d-attr')?.addEventListener('click', () => attribuerDeal(db.byId('deals', id), refresh, render));
    // La liste du responsable : Mickael, puis les chargés d'affaires dont une
    // zone couvre la commune du bien (voir `btp-secteur.js`). Elle se remplit
    // une fois la commune trouvée ; le choix s'enregistre aussitôt, comme
    // « Attribuer », avec sa ligne dans l'historique.
    const resp = m.querySelector('[data-resp]');
    if (resp) {
      communeDuBien(d.fields || {}).then(lieu => {
        const dd = db.byId('deals', id);
        const liste = candidatsDuSecteur(lieu);
        const actuel = dd?.owner_id;
        const avecActuel = actuel && !liste.some(u => u.id === actuel) && db.byId('profiles', actuel)
          ? [...liste, db.byId('profiles', actuel)] : liste;
        resp.innerHTML = `<option value="">${actuel ? '—' : 'À attribuer…'}</option>`
          + avecActuel.map(u => `<option value="${esc(u.id)}"${u.id === actuel ? ' selected' : ''}>${esc(u.full_name)}${
            /^mick/i.test(u.full_name || '') && u.role === 'direction' ? ' (tous secteurs)' : ''}</option>`).join('');
        resp.title = lieu?.nom ? `Chargés d’affaires du secteur de ${lieu.nom}, et Mickael` : 'Tous les chargés d’affaires, et Mickael';
      });
      resp.addEventListener('change', async () => {
        const choisi = resp.value;
        const dd = db.byId('deals', id);
        if (!choisi || choisi === dd.owner_id) return;
        try {
          await assignerResponsable(dd, choisi);
          toast(`Attribuée à ${userName(choisi)}`);
          refresh();
        } catch (err) { toast(err.message, 'err'); }
      });
    }
    // ⚠ UN DOSSIER DE COURTAGE SE MODIFIE PAR SON FORMULAIRE EN ÉTAPES (18/11/2026) :
    // le même que « + Prospect », rempli, qui réécrit le dossier ET son contact.
    // `dealForm` ignorait l'avancement, la durée, les revenus, l'adresse…
    // Une autre mission du même client s'ouvre à la place de celle-ci.
    m.querySelectorAll('[data-autre]').forEach(b => b.onclick = () => openDeal(b.dataset.autre, onChange));
    m.querySelector('#d-edit').onclick = d.activity === 'courtage'
      ? async () => {
        const { nouveauProspectCourtage } = await import('./courtage-nouveau.js');
        nouveauProspectCourtage(() => { onChange?.(); openDeal(id, onChange); }, { dealId: id, retour: () => openDeal(id, onChange) });
      }
      // ⚠ APRÈS « ENREGISTRER ET FERMER », ON REVIENT SUR LA FICHE (11/12/2026,
      // Élodie). `refresh` la rouvrait bien, PUIS appelait `onChange` — et
      // quand la fiche a été ouverte par un lien (`?fiche=`, la cloche, un
      // mail), `onChange` relance tout l'écran, dont le premier geste est de
      // fermer la fenêtre ouverte. On attend donc la fin de ce rafraîchissement
      // et on rouvre la fiche APRÈS lui.
      : () => dealForm(d.activity, db.byId('deals', id), {}, async (nid) => {
        if (!nid) { onChange?.(); return; }
        try { await onChange?.(); } finally { render(); }
      }, render);
        m.querySelector('#d-del').onclick = async () => {
      const dd = db.byId('deals', id);

      // ⚠ BTP PASSE PAR LA CORBEILLE, ET LA CONFIRMATION LE DIT : rien n'est
      // détruit. La fonction de base copie l'affaire AVEC ses tâches, son
      // historique, son suivi AMO, ses relevés et ses documents avant de
      // l'effacer — sans quoi reprendre rendrait une coquille.
      if (dd.activity === 'btp') {
        if (!await confirm(`Mettre l’affaire « ${dd.title} » à la corbeille ?`
          + ' Elle quitte le pipeline, mais rien n’est détruit : ses tâches, son historique,'
          + ' son suivi AMO, ses relevés et ses documents partent avec elle et reviennent si on la reprend.'
          + ' Le contact est supprimé avec elle s’il ne porte rien d’autre, et revient aussi.')) return;
        const r = await jeterAffaireBtp(id);
        if (!r.ok) return toast(`Suppression impossible : ${r.motif}`, 'err');
        // ⚠ QUATRE TABLES À RECHARGER : une fonction de base écrit sans
        // passer par le cache, donc le pipeline continuerait d'afficher une
        // affaire qui n'existe plus.
        await db.recharger('deals').catch(() => {});
        await db.recharger('activities').catch(() => {});
        await db.recharger('events').catch(() => {});
        await db.recharger('btp_corbeille').catch(() => {});
        // ⚠ LE CONTACT A PU PARTIR AVEC L'AFFAIRE : sans ce rechargement,
        // l'annuaire continuerait d'afficher quelqu'un que la base ne
        // connaît plus.
        if (r.donnees?.contact_supprime) await db.recharger('contacts').catch(() => {});
        closeModal(true);
        toast('Affaire mise à la corbeille');
        onChange?.();
        return;
      }

      // ⚠ AILLEURS LA SUPPRESSION RESTE IMMÉDIATE, ET LA PHRASE NOMME ENFIN
      // CE QU'ELLE EMPORTE : mesuré sur les clés étrangères, supprimer une
      // affaire RGD détruit EN CASCADE ses chantiers et ses PAIEMENTS, et
      // détache ses devis. Le message d'avant ne parlait que des « activités
      // et notes » — il taisait l'argent.
      if (!await confirm(`Supprimer définitivement l’affaire « ${dd.title} » ?`
        + ' Ses tâches, ses notes et son historique sont supprimés avec elle — ainsi que,'
        + ' pour une affaire RGD Renova, ses chantiers et ses paiements. Le contact, lui,'
        + ' est conservé. C’est irréversible.')) return;
      for (const a of db.t('activities').filter(x => x.deal_id === id)) await db.remove('activities', a.id);
      for (const e of db.t('events').filter(x => x.deal_id === id)) await db.remove('events', e.id);
      await db.remove('deals', id);
      closeModal(true);
      toast('Affaire supprimée');
      onChange?.();
    };
    m.querySelector('#note-form').onsubmit = async e => { e.preventDefault(); const body = e.target.body.value.trim(); if (!body) return; await logEvent(d, 'note', body); refresh(); };
    bindDocuments(m, 'deals', id, render);

    // Henrri, pour les seules missions AMO. La lecture est gratuite chez eux,
    // donc on relit à chaque ouverture ; l'écriture, elle, part d'un clic.
    if (d.activity === 'btp') lierFacturesBtp(m, d);
    else if (estAmoHenrri(d)) {
      lierHenrri(m, d, () => { etatCourant = null; render(); });
      if (!etatCourant) {
        etatHenrri(id)
          .then(e => { etatCourant = e; render(); })
          .catch(e => {
            // NE PAS ACCUSER HENRRI D'OFFICE. Cette lecture ne sort même pas
            // chez Henrri — elle interroge la base — donc un échec ici est le
            // plus souvent local (session expirée, plomberie). Dire « Henrri
            // injoignable » envoyait chercher la panne au mauvais endroit.
            const zone = m.querySelector('#henrri-attente');
            if (zone) zone.textContent = `Facturation illisible : ${e.message}`;
          });
      }
    }
  };
  render();
}
