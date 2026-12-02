// Les objectifs mensuels de RGD Renova, et ce qui les mesure (04/11/2026)
//
// Demandé par Élodie : « un graphique qui synthétise toutes les demandes
// mensuelles ainsi que leurs objectifs et performances », avec le taux de
// transformation à chaque étape, et à part le taux devis envoyés → signés.
//
// ⚠ LES DÉFINITIONS VIVENT ICI, PAS DANS L'ÉCRAN, et c'est la règle posée en
// tête de `pages/rgd-pilotage.js` : deux écrans qui affichent deux vérités sur
// le même chiffre valent moins que pas d'écran du tout. Le jour où ces nombres
// apparaissent ailleurs, ils viennent de ce fichier.
//
// ⚠ CE N'EST PAS UNE COHORTE, pas plus que le pipeline au-dessus. Chaque mois
// compte ce qui S'EST PASSÉ ce mois-là : des demandes reçues, des rendez-vous
// tenus, des devis signés, des factures émises. Un devis signé en novembre a
// pu naître d'une demande de septembre. Les taux rapprochent donc deux volumes
// du MÊME mois, ce qui mesure un rythme, pas un parcours — c'est écrit sous le
// graphique, parce que la nuance décide de ce qu'on peut en conclure.
import { db } from './db.js';
import { scope } from './scope.js';
import { estVisiteTechnique } from './rgd-etapes.js';
// Le planning dit QUAND un chantier a lieu — c'est lui qui porte les dates
// corrigées à la main. `estFormation` vient de là pour qu'une formation ne
// soit jamais comptée comme un chantier, ici comme à l'écran.
import { estFormation, finDe } from './rgd-planning.js';

// Les objectifs, fixés par Élodie le 04/11/2026.
//
// ⚠ ILS SE CHANGENT SANS DÉPLOIEMENT : `rgd_reglages`, clé `objectifs_mensuels`,
// un objet JSON aux mêmes quatre clés. Cette table se LIT avec l'activité RGD
// et ne s'ÉCRIT que par la direction — c'est déjà là que vit le cachet des
// factures. Une valeur absente ou illisible retombe sur celles-ci.
// ⚠ `envoyes` EST ARRIVÉ LE 10/11/2026, et `data/rgd-bilan.js` l'ATTENDAIT :
// il écrivait « `envoyes` n'existe pas encore dans `objectifsMensuels` : d'ici
// là, le 10 du document d'Élodie ». Le repli vaut donc 10, exactement ce qu'il
// prenait tout seul — « sur 120 cette année » ne bouge pas d'un chiffre.
export const OBJECTIFS_DEFAUT = { demandes: 20, rdv: 10, envoyes: 10, devis: 5, ca: 35000 };

export function objectifsMensuels() {
  const brut = db.t('rgd_reglages').find(r => r.cle === 'objectifs_mensuels')?.valeur;
  if (!brut) return { ...OBJECTIFS_DEFAUT };
  try {
    const v = typeof brut === 'string' ? JSON.parse(brut) : brut;
    const nombre = (x, repli) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Number(x) : repli);
    return {
      demandes: nombre(v.demandes, OBJECTIFS_DEFAUT.demandes),
      rdv: nombre(v.rdv, OBJECTIFS_DEFAUT.rdv),
      envoyes: nombre(v.envoyes, OBJECTIFS_DEFAUT.envoyes),
      devis: nombre(v.devis, OBJECTIFS_DEFAUT.devis),
      ca: nombre(v.ca, OBJECTIFS_DEFAUT.ca),
    };
  } catch {
    // Un réglage illisible ne doit pas emporter l'écran : on reprend les
    // objectifs d'origine, comme si rien n'avait été saisi.
    return { ...OBJECTIFS_DEFAUT };
  }
}

const mois7 = (v) => String(v || '').slice(0, 7);

// ⚠ UN CLIENT QUI A DEUX DEVIS COMPTE POUR UN (04/11/2026, Élodie : « deux
// devis pour un client doivent compter pour un, sinon les données ne seront
// pas du tout réelles »). Costructor produit une seconde version d'un devis
// plutôt que de corriger la première : relevé en base, `D202600192` et
// `D202600196` portent le même montant, la même date d'envoi et le MÊME
// `contact_id`. Comptés séparément, un seul client qui hésite ressemblait à
// deux affaires. L'effet n'est pas marginal — juin 2026 tombe de 3 devis
// signés à 1 client.
//
// ⚠ LE REPLI SUR L'IDENTIFIANT DU DEVIS EST VOLONTAIRE ET IMPORTANT : sans
// contact ni organisation, deux devis SANS client se seraient fondus en un
// seul « client inconnu », et toute une campagne de devis anonymes aurait
// compté pour une affaire. Faute de savoir qui c'est, on ne fusionne rien.
const cleClient = (d) => d.contact_id || d.organisation_id || d.id;
const uniques = (liste) => [...new Set(liste.map(cleClient).filter(Boolean))];

// ⚠ LE RENDEZ-VOUS NE SE COMPTE PAS DANS L'AGENDA, ET C'EST LE PIÈGE DE CET
// ÉCRAN. `agenda_events` n'est PAS un historique : `relever-agenda` tient une
// fenêtre glissante de J-7 à J+30 et VIDE chaque jour les journées J-8 et J-9
// (constantes PASSE et OUBLI de la fonction). Une frise bâtie dessus aurait
// donné des mois qui se vident tout seuls en vieillissant — octobre encore
// honnête en novembre, à zéro en janvier, sans que rien ne le signale. Le
// défaut a été signalé par la session qui travaille sur le tableau de bord du
// groupe, puis vérifié dans le code de la fonction et dans les données :
// l'agenda ne portait plus qu'UN rendez-vous d'octobre, contre NEUF visites
// techniques réellement tenues.
//
// ⚠ LA SOURCE DURABLE EST `rgd_chantiers`, et la définition existe déjà :
// `estVisiteTechnique` (`statut_d1 === 'visite_technique'`, js/data/rgd-etapes.js),
// celle-là même que le pipeline emploie pour sa colonne « RDV ». On ne l'écrit
// donc pas une seconde fois ici — deux écrans, deux vérités sur le même
// chiffre, c'est la règle que l'en-tête de `pages/rgd-pilotage.js` interdit.
// La date du rendez-vous est `date_debut_prevue` : les onze visites connues
// en portent une, aucune n'est vide.

/**
 * Les douze derniers mois, avec ce qui s'y est passé. Le dernier est le mois
 * en cours, forcément incomplet — l'écran le dit.
 *
 * ⚠ DOUZE MOIS GLISSANTS, ET NON L'EXERCICE COMPTABLE de la courbe juste en
 * dessous, alors que la tentation était de les aligner. Deux raisons, et la
 * première a été mesurée : au 04/11/2026 l'exercice 2026-2027 a DEUX mois, donc
 * la frise aurait eu deux colonnes et n'aurait rien montré — et elle serait
 * retombée à une seule chaque 1er octobre. La seconde est de fond : un objectif
 * mensuel n'est pas une donnée comptable. Le chiffre d'affaires se lit par
 * exercice parce qu'il se déclare par exercice ; un rythme de prospection se
 * lit sur les douze derniers mois, qu'un changement d'exercice ne remet pas à
 * zéro.
 */
/**
 * Écrit les objectifs mensuels de RGD Renova.
 *
 * ⚠ UN SEUL ÉCRIVAIN POUR CETTE CLÉ, et c'est la raison d'être de cette
 * fonction (17/11/2026). L'écran Réglages RGD écrivait `rgd_reglages` en
 * direct ; le formulaire du tableau de bord allait en faire autant. Deux
 * écritures de la même clé à deux endroits finissent toujours par diverger —
 * l'une oublie une valeur par défaut, l'autre n'écrase pas le même champ. Les
 * deux écrans passent désormais par ici.
 *
 * ⚠ ON ÉCRIT L'OBJET COMPLET, PAS UN CHAMP : la clé porte un JSON unique.
 * Fusionner avec l'existant évite qu'un formulaire qui ne connaît que trois
 * des cinq valeurs n'efface les deux autres.
 */
export async function enregistrerObjectifsMensuels(valeurs) {
  const neuf = { ...OBJECTIFS_DEFAUT, ...objectifsMensuels(), ...valeurs };
  const valeur = JSON.stringify(neuf);
  const ligne = db.t('rgd_reglages').find(x => x.cle === 'objectifs_mensuels');
  if (ligne) {
    const maj = await db.update('rgd_reglages', 'objectifs_mensuels', { valeur });
    ligne.valeur = maj?.valeur ?? valeur;
  } else {
    db.t('rgd_reglages').push(await db.insert('rgd_reglages', { cle: 'objectifs_mensuels', valeur }));
  }
  return neuf;
}

export function moisObjectifs(aujourdhui = new Date()) {
  const demandes = scope.rgd('rgd_demandes');
  const clients = scope.rgd('rgd_clients');
  const devis = scope.rgd('rgd_devis');
  const devisCrm = scope.rgd('rgd_devis_crm');
  const paiements = scope.rgd('rgd_paiements');
  const visites = scope.rgd('rgd_chantiers').filter(estVisiteTechnique);
  const planning = scope.rgd('rgd_planning').filter(c => !estFormation(c));

  // ⚠ LES FACTURES FAITES DANS LE CRM NE COMPTAIENT DANS AUCUN CHIFFRE
  // D'AFFAIRES jusqu'au 11/11/2026, et personne ne pouvait le voir : les deux
  // lignes d'argent lisent `rgd_paiements`, qui est le reflet de Costructor.
  // Les dépannages électriques, eux, naissent ici et ne passent jamais par
  // Costructor — leur argent était donc invisible. Trouvé en branchant
  // l'encaissement, qui n'aurait rien fait bouger à l'écran.
  //
  // ⚠ DEUX POPULATIONS DISJOINTES, PAS UN DOUBLON : une facture Costructor
  // n'existe pas dans `rgd_devis_crm`, et l'inverse est vrai. On additionne
  // deux tables qui ne se recouvrent pas.
  //
  // ⚠ SAUF LES IMPORTÉES, et c'est le seul cas douteux : une facture
  // importée est un PDF fait AILLEURS, déposé dans le CRM. Si ce « ailleurs »
  // est Costructor, elle est déjà dans `rgd_paiements` et la compter ici la
  // compterait deux fois. On préfère un euro manquant à un euro doublé : le
  // premier se cherche, le second se croit.
  //
  // ⚠ NI LES BROUILLONS NI LES ANNULÉES : un brouillon n'a pas de numéro et
  // n'est parti chez personne ; une annulée est de l'argent qui ne viendra
  // pas. Même exclusion que pour les paiements Costructor.
  const facturesDuCrm = devisCrm.filter(d => d.genre !== 'devis' && !d.importe
    && ['envoye', 'signe'].includes(d.statut));

  // ⚠ LES VISITES NE REMONTENT PAS LOIN, et un zéro mentirait. `statut_d1`
  // n'est transmis par le relevé Costructor que depuis le 22/09/2026 : avant
  // la première visite connue, le CRM ne sait pas s'il y en a eu, il sait
  // qu'il n'en a aucune trace. Les mois antérieurs rendent donc `null`, que
  // l'écran affiche « — » et non « 0 ». Même règle que le bas de cet écran
  // pour les relances et les formations.
  const premiereVisite = visites
    .map(c => mois7(c.date_debut_prevue)).filter(Boolean).sort()[0] || null;

  // ⚠ ET LA MÊME RÈGLE POUR LES DEMANDES, pour la même raison, mesurée sur la
  // base le 04/11/2026 : la première demande enregistrée date de mars 2026 et
  // le premier lead Meta de juillet. Décembre, janvier et février auraient donc
  // affiché « 0 demande » sur des mois à 29 000, 15 000 et 36 000 € de chiffre
  // d'affaires — il y a bien eu des affaires, elles ne sont simplement pas
  // entrées par le CRM. Un zéro s'y serait lu comme un effondrement de la
  // prospection ; c'est la mémoire du CRM qui commence là, pas l'activité.
  //
  // ⚠ CE N'EST QUE LE DÉBUT DE L'HISTORIQUE, PAS LES TROUS : un mois à zéro
  // ENTRE deux mois connus reste un vrai zéro et s'affiche comme tel. On ne
  // masque que ce qui précède la première trace.
  const premiereDemande = [
    ...scope.rgd('rgd_demandes').map(d => mois7(d.date_demande || d.created_at)),
    ...scope.rgd('rgd_clients').map(c => mois7(c.meta_received_at)),
  ].filter(Boolean).sort()[0] || null;

  const liste = [];
  for (let i = 11; i >= 0; i--) {
    const m = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth() - i, 1);
    const cle = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;

    // ⚠ LES DEUX PORTES D'ENTRÉE D'UNE DEMANDE, « tous canaux confondus » :
    // le formulaire du site atterrit dans `rgd_demandes`, les leads Meta Ads
    // dans `rgd_clients` (voir la fonction `leads-meta`). Ils ne se recoupent
    // pas — un lead Meta ne crée aucune ligne de demande — donc on additionne
    // sans risque de compter deux fois.
    const parFormulaire = demandes.filter(d => mois7(d.date_demande || d.created_at) === cle).length;
    const parMeta = clients.filter(c => mois7(c.meta_received_at) === cle).length;

    // ⚠ LES DEUX ORIGINES D'UN DEVIS : Costructor (`rgd_devis`, relevé toutes
    // les 30 minutes) et ceux faits dans le CRM depuis la grille des tarifs
    // (`rgd_devis_crm`, genre `devis` — les factures n'en sont pas). Ne lire
    // que Costructor ferait disparaître le travail de Franck du tableau.
    const listeSignes = [
      ...devis.filter(d => mois7(d.date_signature) === cle),
      ...devisCrm.filter(d => d.genre === 'devis' && d.statut === 'signe'
        && mois7(d.date_signature || d.date_devis) === cle),
    ];
    const signes = uniques(listeSignes);

    // ⚠ « ENVOYÉ » SE LIT SUR LA DATE, PAS SUR LE STATUT : un devis signé est
    // forcément parti, et son statut ne dit plus « envoyé ». Côté CRM, un devis
    // est parti dès qu'il porte un numéro — c'est ce que l'émission lui donne.
    // ⚠ UN DEVIS SIGNÉ A FORCÉMENT ÉTÉ ENVOYÉ, MÊME SANS DATE D'ENVOI, et sans
    // cette ligne le taux de transformation dépassait 100 % — constaté à
    // l'écran (« 143 % des devis envoyés sont signés »). Mesuré en base le
    // 05/11/2026 : sur 25 devis des douze derniers mois, 16 portent une date
    // d'envoi et 21 sont signés, dont HUIT sans aucune date d'envoi. Costructor
    // ne la remplit pas toujours. Compter les seuls `date_envoi` revenait donc
    // à diviser par un dénominateur amputé d'un tiers.
    //
    // ⚠ ET ON LE DATE DE SA SIGNATURE FAUTE DE MIEUX : le ranger au mois de la
    // signature est le seul choix défendable quand la date d'envoi n'existe
    // pas — l'inventer en reculant d'un mois serait pire.
    //
    // ⚠ UN BROUILLON N'EST JAMAIS ENVOYÉ, MÊME DATÉ, et cette ligne manquait ici
    // (ajoutée le 10/11/2026). Le bilan l'écarte depuis le 05/11 : Costructor a
    // laissé D202600196, brouillon identique à D202600192 — même client, même
    // montant — avec une date d'envoi. Compté, il faisait 5 devis envoyés au lieu
    // de 4 et Élodie ne retrouvait pas le cinquième. Les deux cartes se lisent
    // maintenant sur le même écran : elles ne peuvent pas compter autrement.
    const listeEnvoyes = [
      ...devis.filter(d => d.statut !== 'brouillon'
        && (mois7(d.date_envoi) === cle
          || (!d.date_envoi && mois7(d.date_signature) === cle))),
      ...devisCrm.filter(d => d.genre === 'devis' && d.numero && mois7(d.date_devis) === cle),
    ];
    const envoyes = uniques(listeEnvoyes);

    liste.push({
      cle,
      label: m.toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' }),
      demandes: premiereDemande && cle < premiereDemande ? null : parFormulaire + parMeta,
      rdv: premiereVisite && cle < premiereVisite
        ? null
        : visites.filter(c => mois7(c.date_debut_prevue) === cle).length,
      // ⚠ LES CLÉS SONT EXPOSÉES, PAS SEULEMENT LEUR NOMBRE. Le tableau de
      // bord du groupe dédoublonne sur un trimestre ou un exercice : le même
      // client qui signe en octobre puis en novembre doit compter une fois sur
      // la période. Additionner douze nombres mensuels le compterait deux fois
      // — seule l'union des clés donne le bon total.
      clientsSignes: signes,
      clientsEnvoyes: envoyes,
      devisSignes: signes.length,
      devisEnvoyes: envoyes.length,
      // ⚠ DEUX COMPTES POUR LES DEVIS, ET C'EST VOULU (10/11/2026) : la vue
      // d'ensemble montre désormais « Devis signés » ET « Chantiers » côte à
      // côte, au-dessus du bilan commercial qui compte, lui, PAR DEVIS. Les
      // deux mots désignaient le même nombre tant qu'une seule tuile existait ;
      // ils ne le peuvent plus. `nbDevis*` compte les devis, `chantiers` les
      // clients distincts — c'est la règle d'Élodie (« généralement un client
      // représente un chantier »), la même que `chantiersCrm` dans rgd-bilan.js.
      // Les anciens champs ne bougent pas : le tableau de bord du groupe
      // (data/chiffres.js) les lit.
      nbDevisSignes: listeSignes.length,
      nbDevisEnvoyes: listeEnvoyes.length,
      // ⚠ LE MONTANT SIGNÉ EST LE PREMIER BARREAU DU « CHEMIN DE L'ARGENT »
      // (12/11/2026, tableau de bord du groupe : signé → facturé → encaissé).
      // Il se calcule ICI et pas dans l'écran, pour la même raison que tout le
      // reste de ce fichier : `rgd-bilan.js` a déjà son `montantSigne` (somme
      // HT des devis signés de l'exercice, sans dédoublonner par client), et
      // deux écrans qui montrent « signé » ne peuvent pas compter autrement.
      //
      // ⚠ ON SOMME `listeSignes`, PAS `signes` : `signes` est dédoublonné par
      // CLIENT pour compter des chantiers. Un client qui signe deux devis a
      // bien signé les deux montants — dédoublonner ici effacerait de l'argent.
      montantSigne: listeSignes.reduce((t, d) => t + (Number(d.montant_ht) || 0), 0),
      // ⚠ UN CHANTIER SE COMPTE SUR LE PLANNING, PAS SUR LES SIGNATURES
      // (17/11/2026, Élodie : « un devis signé ne veut pas forcément dire
      // chantier, le chantier peut avoir lieu plus tard »). Il comptait les
      // CLIENTS distincts ayant signé dans le mois — novembre affichait 2 pour
      // deux devis signés dont l'un démarre en janvier.
      //
      // ⚠ C'EST LA DATE DE DÉBUT QUI RANGE LE CHANTIER DANS SON MOIS, et c'est
      // la seule lecture compatible avec un objectif mensuel : « cinq chantiers
      // par mois » veut dire cinq chantiers LANCÉS. Compter ceux qui tournent
      // ferait compter cinq fois un chantier de cinq mois.
      //
      // ⚠ ET LE PLANNING EST LA VÉRITÉ SUR LES DATES : il corrige Costructor,
      // qui garde la date d'origine. En contrepartie il ne contient que ce
      // qu'on y pose — un chantier absent du planning ne compte nulle part.
      // C'est le choix d'Élodie, assumé : « le planning, et je le remplis ».
      chantiers: planning.filter(c => mois7(c.date_debut) === cle).length,
      // ⚠ `clientsSignes` (plus bas) PORTE DÉJÀ LES CLIENTS QUI ONT SIGNÉ :
      // l'entonnoir, le panier et le taux de transformation le lisent, et ils
      // parlent bien de SIGNATURES — ils ne suivent pas ce changement.
      // ⚠ LE CA NE DÉDUIT PAS LES AVOIRS, et c'est ce qui le réconcilie avec
      // le bilan comptable d'Élodie (05/11/2026). Il les déduisait : sur
      // l'exercice 2024/2025, 16 remboursements à −144 653 € ramenaient
      // 613 569 € de factures émises à 468 916 €. On en avait conclu — et
      // écrit dans `rgd-bilan.js` — que « la reprise Costructor ne remonte pas
      // à tout l'historique ». C'était FAUX : pas un euro ne manquait, ils
      // étaient soustraits. Son bilan dit 613 568 € pour cet exercice et
      // 393 893 € pour le suivant, soit 1 007 461 € depuis la création ; le
      // brut en donne 613 569 € et 389 760 €, soit 1 007 463 €. L'écart
      // restant, 4 133 €, est celui de DEUX factures que nous datons en
      // 2026/2027 — une coupure d'exercice, pas une donnée absente.
      //
      // ⚠ UN AVOIR RESTE UNE LIGNE DE `rgd_paiements`, visible sur la
      // facturation : il n'est pas effacé, il ne compte simplement pas dans le
      // chiffre d'affaires émis. Le jour où il faudra un CA net, c'est une
      // SECONDE mesure à côté, pas celle-ci qu'il faut changer — sinon l'écran
      // recommence à s'écarter du bilan sans que personne ne sache pourquoi.
      ca: paiements.filter(p => p.statut !== 'annule' && p.type !== 'remboursement'
          && mois7(p.date_facturation) === cle)
        .reduce((t, p) => t + (Number(p.montant_ht) || 0), 0)
        // ⚠ ET LES FACTURES DU CRM, datées de LEUR date de facture : c'est le
        // même repère que `date_facturation` côté Costructor.
        + facturesDuCrm.filter(d => mois7(d.date_devis) === cle)
          .reduce((t, d) => t + (Number(d.montant_ht) || 0), 0),
      // ⚠ FACTURÉ ET ENCAISSÉ NE SE DATENT PAS PAREIL (10/11/2026, Élodie :
      // « CA encaissé HT »). Le facturé se range à `date_facturation`, l'encaissé
      // à `date_reception` : une facture de juillet encaissée en septembre compte
      // en juillet d'un côté et en septembre de l'autre. Les deux courbes ne se
      // suivent donc pas, et c'est précisément ce qu'on veut voir.
      //
      // ⚠ MÊME EXCLUSION QUE LE CA FACTURÉ — ni annulées, ni remboursements —
      // sans quoi le rapport encaissé / facturé comparerait deux populations.
      // `statut = 'recu'` est ce qui dit qu'une facture est payée ; relevé en
      // base le 10/11/2026, les 128 lignes reçues portent TOUTES une date de
      // réception, et la première (06/11/2024) est contemporaine de la première
      // facture : aucun mois de la fenêtre n'est un trou d'historique.
      encaisse: paiements.filter(p => p.statut === 'recu' && p.type !== 'remboursement'
          && mois7(p.date_reception) === cle)
        .reduce((t, p) => t + (Number(p.montant_ht) || 0), 0)
        // ⚠ CÔTÉ CRM, C'EST `regle_le` QUI DIT « reçu », et il est posé par
        // l'encaissement. Une facture émise non encaissée compte au facturé et
        // pas ici, exactement comme une facture Costructor non réglée.
        + facturesDuCrm.filter(d => d.regle_le && mois7(d.regle_le) === cle)
          .reduce((t, d) => t + (Number(d.montant_ht) || 0), 0),
    });
  }
  return liste;
}

/** Un pourcentage entier, ou `null` quand le dénominateur ne permet rien. */
export const taux = (num, den) => (den > 0 ? Math.round((num / den) * 100) : null);

/**
 * Les taux de l'ensemble de la période affichée.
 *
 * ⚠ ON LES CALCULE SUR LES TOTAUX, PAS EN MOYENNANT DES TAUX MENSUELS. Un mois
 * à une demande et un rendez-vous vaudrait 100 % et pèserait autant qu'un mois
 * à vingt demandes : la moyenne des pourcentages donne le poids aux mois vides.
 *
 * ⚠ ET LE TAUX ENVOYÉS → SIGNÉS RAPPROCHE DEUX MOIS QUI PEUVENT DIFFÉRER : un
 * devis parti en octobre se signe en novembre. Sur douze mois l'écart se dilue,
 * c'est pourquoi Élodie l'a demandé « à part » et qu'on le donne en global.
 */
export function tauxPeriode(mois) {
  const somme = (champ) => mois.reduce((t, m) => t + (Number(m[champ]) || 0), 0);
  const demandes = somme('demandes');
  // ⚠ UN TAUX NE SE CALCULE QUE SUR LES MOIS OÙ LES DEUX TERMES EXISTENT.
  // Diviser des rendez-vous d'octobre par douze mois de demandes donnerait un
  // pourcentage minuscule qui ne dirait rien de la réalité du mois d'octobre.
  const rdvConnus = mois.filter(m => m.rdv !== null && m.demandes !== null);
  const rdv = rdvConnus.reduce((t, m) => t + m.rdv, 0);
  // ⚠ SUR LA PÉRIODE ON FAIT L'UNION DES CLIENTS, PAS LA SOMME DES MOIS : un
  // client qui signe en octobre puis en novembre est UN client sur l'année, et
  // l'additionner deux fois gonflerait le taux de transformation.
  const union = (champ) => new Set(mois.flatMap(m => m[champ] || [])).size;
  const signes = union('clientsSignes');
  const envoyes = union('clientsEnvoyes');
  const ca = somme('ca');
  return {
    demandes, rdv, signes, envoyes, ca,
    // Le rendez-vous ne se compare qu'aux demandes des mois où l'agenda existe,
    // sans quoi on diviserait des rendez-vous d'octobre par un an de demandes.
    demandesVersRdv: taux(rdv, rdvConnus.reduce((t, m) => t + m.demandes, 0)),
    rdvVersSignes: rdvConnus.length ? taux(
      new Set(rdvConnus.flatMap(m => m.clientsSignes || [])).size, rdv) : null,
    envoyesVersSignes: taux(signes, envoyes),
    // Pas un taux : deux unités différentes. Ce qui relie un devis signé au
    // chiffre d'affaires, c'est le montant moyen qu'il rapporte.
    panier: signes > 0 ? Math.round(ca / signes) : null,
  };
}

// ---------------------------------------------------------------- Le détail d'un mois
// ⚠ CE QUI FAIT CHAQUE CHIFFRE D'UN MOIS, LIGNE À LIGNE (05/11/2026, Élodie :
// « dans les objectifs du mois je voudrais des infos pour détailler les
// résultats quand on survole ou qu'on clique dessus »). Les filtres sont ceux
// de `moisObjectifs`, recopiés à l'identique : si l'un change là-haut, il change
// ici aussi, sinon la fenêtre ne retombe plus sur le chiffre de la rangée.

// ⚠ EXPORTÉ DEPUIS LE 17/11/2026 pour `cheminDesSignes` (data/chiffres.js).
// Écrire un second nommage là-bas aurait donné deux écrans qui n'appellent pas
// le même client pareil — l'un par son contact, l'autre par son organisation.
export const nomPersonne = (r) => {
  const c = r?.contact_id && db.byId('contacts', r.contact_id);
  if (c) return [c.first_name, c.last_name].filter(Boolean).join(' ').trim() || '—';
  const o = r?.organisation_id && db.byId('organisations', r.organisation_id);
  return o?.name || '—';
};
const lieu = (...v) => v.filter(Boolean).join(' ').trim();
const jourFr = (iso) => (iso ? new Date(String(iso).slice(0, 10) + 'T00:00:00')
  .toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace('.', '') : '');

/**
 * Les lignes d'un mois pour une mesure : `{ lignes: [{ date, client, detail,
 * montant? }], nb, note? }`. `mesure` vaut demandes, rdv, devisSignes ou ca.
 */
export function detailMoisObjectif(cle, mesure) {
  const L = [];
  if (mesure === 'demandes') {
    for (const d of scope.rgd('rgd_demandes').filter(d => mois7(d.date_demande || d.created_at) === cle)) {
      L.push({ date: d.date_demande || d.created_at,
        client: [d.prenom, d.nom].filter(Boolean).join(' ').trim() || nomPersonne(d),
        detail: lieu('Site', '·', d.type_projet || d.types_travaux || '', d.ville_chantier || d.ville || '') });
    }
    for (const c of scope.rgd('rgd_clients').filter(c => mois7(c.meta_received_at) === cle)) {
      L.push({ date: c.meta_received_at, client: nomPersonne(c),
        detail: lieu('Meta Ads', '·', c.meta_type_projet || c.nature_travaux || '', c.ville_chantier || '') });
    }
    return { lignes: L.sort((a, b) => String(b.date).localeCompare(String(a.date))), nb: L.length };
  }
  if (mesure === 'rdv') {
    for (const v of scope.rgd('rgd_chantiers').filter(estVisiteTechnique)
      .filter(v => mois7(v.date_debut_prevue) === cle)) {
      L.push({ date: v.date_debut_prevue, client: nomPersonne(v), detail: lieu(v.adresse, v.ville) });
    }
    return { lignes: L.sort((a, b) => String(b.date).localeCompare(String(a.date))), nb: L.length };
  }
  // ⚠ « Devis envoyés » OUVRE SA PROPRE LISTE (10/11/2026) : les mêmes filtres
  // que `moisObjectifs` ci-dessus, brouillons écartés compris.
  if (mesure === 'nbDevisEnvoyes') {
    const devis = [
      ...scope.rgd('rgd_devis').filter(d => d.statut !== 'brouillon'
        && (mois7(d.date_envoi) === cle || (!d.date_envoi && mois7(d.date_signature) === cle)))
        .map(d => ({ d, date: d.date_envoi || d.date_signature })),
      ...scope.rgd('rgd_devis_crm').filter(d => d.genre === 'devis' && d.numero
        && mois7(d.date_devis) === cle).map(d => ({ d, date: d.date_devis })),
    ];
    for (const { d, date } of devis) {
      L.push({ date, client: nomPersonne(d), detail: d.numero || '—', montant: Number(d.montant_ht) || 0 });
    }
    return { lignes: L.sort((a, b) => String(b.date).localeCompare(String(a.date))), nb: L.length };
  }
  if (mesure === 'encaisse') {
    const lignes = reglementsRecus(d => mois7(d) === cle);
    return { lignes, nb: lignes.length };
  }
  // ⚠ « CHANTIERS » A SA PROPRE LISTE DEPUIS LE 17/11/2026 : celle du planning,
  // avec le nom de chaque chantier et ses dates. Elle ne partage plus rien avec
  // « Devis signés », qui reste une liste de devis.
  if (mesure === 'chantiers') {
    for (const c of scope.rgd('rgd_planning').filter(c => !estFormation(c))
      .filter(c => mois7(c.date_debut) === cle)) {
      const fin = finDe(c);
      L.push({ date: c.date_debut, client: c.titre || 'Chantier',
        detail: fin && fin !== c.date_debut ? `du ${jourFr(c.date_debut)} au ${jourFr(fin)}` : jourFr(c.date_debut) });
    }
    return { lignes: L.sort((a, b) => String(b.date).localeCompare(String(a.date))), nb: L.length };
  }
  // ⚠ « Devis signés » GARDE SA LISTE DE DEVIS. La note du bas dit combien de
  // clients ils représentent — ce n'est plus le compte des chantiers.
  if (mesure === 'devisSignes' || mesure === 'nbDevisSignes') {
    const devis = [
      ...scope.rgd('rgd_devis').filter(d => mois7(d.date_signature) === cle)
        .map(d => ({ d, date: d.date_signature })),
      ...scope.rgd('rgd_devis_crm').filter(d => d.genre === 'devis' && d.statut === 'signe'
        && mois7(d.date_signature || d.date_devis) === cle).map(d => ({ d, date: d.date_signature || d.date_devis })),
    ];
    for (const { d, date } of devis) {
      L.push({ date, client: nomPersonne(d), detail: d.numero || '—', montant: Number(d.montant_ht) || 0, cle: cleClient(d) });
    }
    const clients = new Set(L.map(l => l.cle)).size;
    return { lignes: L.sort((a, b) => String(b.date).localeCompare(String(a.date))),
      nb: mesure === 'nbDevisSignes' ? L.length : clients,
      // ⚠ CETTE NOTE DISAIT « un client qui signe deux devis fait UN chantier ».
      // C’était vrai tant que les chantiers se comptaient sur les signatures ;
      // ils se comptent sur le PLANNING depuis le 17/11/2026, et le nombre de
      // devis d’un client ne dit plus rien du nombre de chantiers.
      note: L.length !== clients ? `${L.length} devis signés pour ${clients} client${clients > 1 ? 's' : ''} : un même client peut en signer plusieurs.` : null };
  }
  if (mesure === 'ca') {
    const lignes = facturesEmises(d => mois7(d) === cle);
    return { lignes, nb: lignes.length };
  }
  return { lignes: [], nb: 0 };
}

/**
 * Les factures qui font le CA facturé : `[{ date, client, detail, montant,
 * regle, crm }]`, de la plus récente à la plus ancienne. `garder(date)` choisit
 * la période.
 *
 * ⚠ MÊMES FILTRES QUE LA LIGNE `ca` DE `moisObjectifs`, et c'est le but : la
 * liste doit sommer le chiffre qu'elle détaille. Le détail du mois ne lisait
 * que `rgd_paiements` et oubliait les factures faites dans le CRM, que le
 * chiffre compte depuis le 11/11/2026 — deux écrans, deux totaux.
 *
 * ⚠ LE CLIENT SE CHERCHE PAR L'AFFAIRE, PUIS PAR LE DEVIS : une facture
 * Costructor dont le projet n'est relié à aucune affaire porte quand même le
 * numéro de son devis (01/12/2026, Élodie : « je ne vois pas de quel chantier
 * il s'agit pour le montant facturé »).
 */
export function facturesEmises(garder) {
  const L = [];
  const devis = scope.rgd('rgd_devis');
  for (const p of scope.rgd('rgd_paiements').filter(p => p.statut !== 'annule' && p.type !== 'remboursement'
    && p.date_facturation && garder(p.date_facturation))) {
    const qui = clientDuPaiement(p, devis);
    L.push({ date: p.date_facturation, client: qui.client, cle: qui.cle, detail: p.reference_facture || p.libelle || '—',
      montant: Number(p.montant_ht) || 0, regle: p.statut === 'recu', echeance: p.date_echeance || null, crm: false });
  }
  for (const d of facturesCrmComptees().filter(d => d.date_devis && garder(d.date_devis))) {
    // ⚠ PAS D'ÉCHÉANCE CÔTÉ CRM : `rgd_devis_crm` n'a aucune colonne pour
    // elle. Une facture du CRM non réglée reste « en attente », jamais
    // « échue » — on ne l'inventera pas.
    L.push({ date: d.date_devis, client: nomPersonne(d), cle: d.contact_id || d.organisation_id || null,
      detail: d.numero || '—', montant: Number(d.montant_ht) || 0, regle: !!d.regle_le, echeance: null, crm: true });
  }
  return L.sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.montant - a.montant);
}

/**
 * Les règlements qui font le CA encaissé : `[{ date, client, detail, montant,
 * crm }]`, datés du jour de RÉCEPTION, du plus récent au plus ancien.
 *
 * ⚠ MÊMES FILTRES QUE LA LIGNE `encaisse` DE `moisObjectifs` — `statut =
 * 'recu'` côté Costructor, `regle_le` côté CRM, jamais les remboursements.
 * Le détail du mois oubliait lui aussi les factures du CRM (02/12/2026,
 * Élodie : la même liste que sous « Facturé », sous « Encaissé »).
 */
export function reglementsRecus(garder) {
  const L = [];
  const devis = scope.rgd('rgd_devis');
  for (const p of scope.rgd('rgd_paiements').filter(p => p.statut === 'recu' && p.type !== 'remboursement'
    && p.date_reception && garder(p.date_reception))) {
    const qui = clientDuPaiement(p, devis);
    L.push({ date: p.date_reception, client: qui.client, cle: qui.cle, detail: p.reference_facture || p.libelle || '—',
      montant: Number(p.montant_ht) || 0, crm: false });
  }
  for (const d of facturesCrmComptees().filter(d => d.regle_le && garder(d.regle_le))) {
    L.push({ date: d.regle_le, client: nomPersonne(d), cle: d.contact_id || d.organisation_id || null,
      detail: d.numero || '—', montant: Number(d.montant_ht) || 0, crm: true });
  }
  return L.sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.montant - a.montant);
}

// Les factures du CRM qui comptent dans le CA : même filtre que
// `facturesDuCrm` dans `moisObjectifs` (ni devis, ni importées, ni brouillons).
const facturesCrmComptees = () => scope.rgd('rgd_devis_crm').filter(d => d.genre !== 'devis' && !d.importe
  && ['envoye', 'signe'].includes(d.statut));

// Le client d'une facture Costructor : par l'affaire, puis par le devis dont
// elle porte le numéro, puis le nom de l'affaire. `cle` est le contact (ou
// l'organisation) qui sert à ouvrir sa fiche : celle de l'affaire d'abord,
// celle du devis sinon.
function clientDuPaiement(p, devis) {
  const deal = p.deal_id && db.byId('deals', p.deal_id);
  let client = nomPersonne(deal);
  let cle = (deal && (deal.contact_id || deal.organisation_id)) || null;
  const d = p.costructor_quote_number ? devis.find(x => x.numero === p.costructor_quote_number) : null;
  if (client === '—' && d) client = nomPersonne(d);
  if (!cle && d) cle = d.contact_id || d.organisation_id || null;
  if (client === '—' && deal?.title) client = deal.title;
  return { client, cle };
}
