// Les réponses possibles du formulaire RGD, déclarées UNE SEULE FOIS
//
// Ces listes viennent du formulaire de rgdrenova.fr, mot pour mot. Les
// reformuler donnerait deux vocabulaires pour une même question, et le jour où
// on comparera les réponses, personne ne saura si « Maison » et « Une maison »
// sont la même chose.
//
// ⚠ ELLES ÉTAIENT DANS `rgd-demande-saisie.js`, ET LA FICHE EN A BESOIN AUSSI
// depuis le 24/09/2026 — « pour les informations du projet tu peux reprendre
// les éléments de ce formulaire ». Les recopier dans le second écran aurait
// fabriqué le défaut que le commentaire ci-dessus annonce : deux listes qui se
// ressemblent le premier jour et divergent au premier ajout.

// ⚠ « Je me renseigne » A ÉTÉ RETIRÉ LE 01/10/2026, demandé par Mickael :
// « Type de demandeur : Propriétaire, futur acquéreur ». Les deux valeurs
// restantes disent quelque chose d'actionnable — on parle au propriétaire du
// bien, ou à quelqu'un qui ne l'a pas encore acheté ; la troisième ne disait
// que « cette personne n'a rien décidé », ce que l'étape du suivi dit déjà.
// ⚠ UNE DEMANDE QUI LA PORTE DÉJÀ NE LA PERD PAS : le formulaire ajoute en
// bout de liste, cochée et en trait discontinu, toute valeur présente en base
// qu'il ne propose plus. C'est la règle de `avecLesPresentes`.
// ⚠ « FUTUR ACQUÉREUR » SE PRÉCISE EN DEUX ÉTAPES (02/10/2026, demandé par
// Élodie : « type de demandeur (propriétaire, offre d'achat, compromis
// signé) »). Ce n'est pas un détail de vocabulaire : on ne lance pas des
// travaux au même moment selon qu'une offre vient d'être acceptée ou qu'un
// compromis est signé, et la question « qui me parle » devenait inutile dès
// que la réponse était « quelqu'un qui n'a pas encore le bien ».
//
// ⚠ L'ANCIENNE VALEUR N'EST PAS PERDUE : deux fiches la portent (mesuré avant
// de la retirer), et `avecLesPresentes` la rajoute en bout de liste, cochée,
// en trait discontinu — comme « Particulier » (5 demandes du site) et « Je me
// renseigne » (1). Une valeur retirée d'une liste sans ce filet cesse de
// s'afficher, et le premier enregistrement l'efface.
export const DEMANDEUR = ['Propriétaire', 'Offre d’achat', 'Compromis signé'];
export const BIEN = ['Un appartement', 'Une maison', 'Un immeuble'];
export const RESIDENCE = ['Une résidence principale', 'Une résidence secondaire',
  'Un investissement locatif'];

// ⚠ DEUX NATURES DANS UNE SEULE QUESTION, ET C'EST DEMANDÉ (01/10/2026,
// Mickael : « rajoute rénovation complète, rénovation salle de bain, rénovation
// cuisine... »). Un CHANTIER (« rénovation cuisine ») et un CORPS DE MÉTIER
// (« plomberie ») ne répondent pas à la même question — le premier dit ce qu'on
// refait, le second qui intervient —, mais au téléphone la personne donne l'un
// ou l'autre indifféremment, et lui imposer deux champs la ferait hésiter.
//
// ⚠ LES CHANTIERS PASSENT DEVANT, et ce n'est pas un détail de rangement :
// c'est ce qu'on coche en premier neuf fois sur dix, et une liste qui commence
// par « Électricité » fait parcourir sept puces avant d'arriver à la bonne.
//
// ⚠ LES SEPT CORPS DE MÉTIER VIENNENT DU SITE, MOT POUR MOT, et ne se
// retouchent pas : une demande arrivée de rgdrenova.fr écrit ces libellés-là.
// « Menuiseries » d'un côté et « Menuiserie PVC » de l'autre feraient deux
// populations qu'aucun décompte ne réunit. Les cinq premiers, eux, n'existent
// que dans le CRM — le site ne les propose pas.
//
// ⚠ ET C'ÉTAIT FAUX SUR UN DES SEPT, corrigé le 12/10/2026 : la case du site
// s'appelle « Menuiserie », pas « Menuiserie PVC ». Mesuré dans le HTML de
// /demandez-un-devis/. La liste prétendait recopier le site et ne le faisait
// pas — la première demande cochant cette case serait arrivée hors liste, et
// « mot pour mot » n'était vrai que de six valeurs sur sept.
//
// ⚠ UNE FICHE PORTE ENCORE « Menuiserie PVC » (saisie dans le CRM, mesurée
// avant de changer) : elle s'affichera cochée, en trait discontinu. C'est le
// mécanisme prévu pour le vocabulaire qui bouge, et c'est préférable à une
// liste qui ment sur sa source.
export const CHANTIERS = ['Rénovation complète', 'Rénovation salle de bain',
  'Rénovation cuisine', 'Aménagement intérieur', 'Extension / surélévation'];
export const CORPS_METIER = ['Électricité', 'Maçonnerie', 'Isolation', 'Peinture',
  'Plomberie', 'Terrassement', 'Menuiserie'];
export const TRAVAUX = [...CHANTIERS, ...CORPS_METIER];
export const BUDGETS = ['Moins de 20 000€', '20 000€ - 35 000€', '35 000€ - 50 000€',
  '50 000€ - 80 000€', '80 000€ - 120 000€', 'Plus de 120 000€'];
// ⚠ DEUX DE CES VALEURS COMMANDENT UN CHAMP, d'où les constantes : la liste et
// la condition qui l'écoute ne doivent pas pouvoir diverger sur une virgule.
export const CONNU_RECOMMANDATION = 'Recommandation';
export const CONNU_APPORTEUR = 'Partenaire / apporteur';

// ⚠ REFAITE LE 01/10/2026, demandée mot pour mot. « Partenaire / apporteur »
// entre — c'est la provenance la plus fréquente après le bouche-à-oreille et
// elle n'était nulle part —, « Autre » ferme la liste, et les six tiennent sur
// une seule ligne.
//
// ⚠ « Chantier vu sur place » et « BNI ou réseau professionnel » SORTENT de la
// liste mais pas des données : le formulaire de rgdrenova.fr les propose
// toujours, donc une demande du site peut encore les porter. Elle s'affichera
// alors en bout de liste, cochée, en trait discontinu — la règle de
// `avecLesPresentes`. On ne perd rien, on ne les propose plus à la saisie.
//
// ⚠ « Réseau personnel » ENTRE LE 03/12/2026 (Élodie : « qui pourrait résumer
// le perso, l'entourage perso ou le réseau perso » ; « Entourage perso »
// refusé). Famille, amis, relations de Mickael : ni une recommandation d'un
// client, ni un apporteur.
// ⚠ LE MOT « réseau » Y EST : `VIA` (pages/rgd-clients.js) range tout ce qui
// le contient en « Réseaux sociaux », SAUF « réseau perso… », testé avant.
// « Projet locatif », ajouté le 03/12/2026 au matin, retiré l'après-midi
// (Élodie : « enlève projet locatif finalement ») ; aucune fiche ne le portait.
//
// ⚠ UNE SEULE LISTE POUR LA FICHE PROJET ET L'ÉCRAN SOURCES (03/12/2026,
// Élodie : « dans la fiche projet dans provenance je veux les mêmes
// provenances »). L'écran Sources et sa toile lisent CETTE constante, dans cet
// ordre : ajouter ou retirer une provenance ici le fait partout. « Meta Ads »
// y entre (la fiche ne le proposait pas, il se déduisait de la source
// technique) ; « Autre » en sort : on y écrit la vraie source, qui rejoint la
// liste partagée (`sourcesAjoutees`, js/data/rgd-sources.js).
// Relevé le jour même : toutes les valeurs en base étaient déjà dans la liste.
// ⚠ « Meta Ads » ET « Réseaux sociaux » SONT DEUX CHOSES (Élodie) : la pub
// payante d'un côté, les publications de la page de l'autre.
// ⚠ « Réseau professionnel » (même jour) : les relations PRO de Mickael, hors
// famille et amis (qui sont « Réseau personnel »). Élodie l'appelait
// « Direct » ; le nom a été changé parce que « Direct » est déjà l'étiquette
// automatique de la liste Clients pour une fiche dont personne n'a dit d'où
// elle venait. `VIA` (pages/rgd-clients.js) le range justement en « Direct ».
export const CONNU = ['Meta Ads', 'Recherche Google', 'Réseaux sociaux', 'Publicité (flyer, affichage…)',
  CONNU_RECOMMANDATION, 'Réseau personnel', 'Réseau professionnel', CONNU_APPORTEUR];

/**
 * Les types de travaux d'une ligne, quelle que soit la forme où ils dorment.
 *
 * ⚠ DEUX FORMES COHABITENT DANS LA COLONNE, et ce n'est pas près de changer :
 * un tableau JSON pour les lignes venues de l'application RGD, du texte séparé
 * par des virgules pour celles qu'écrivent l'Edge Function du site et la saisie
 * à la main. Afficher la première telle quelle donnait
 * `["Peinture","Plomberie"]` à l'écran.
 */
export const listeTravaux = (brut) => {
  const t = String(brut || '').trim();
  if (!t) return [];
  if (t.startsWith('[')) { try { return JSON.parse(t); } catch { return [t]; } }
  return t.split(',').map(x => x.trim()).filter(Boolean);
};

/** La forme dans laquelle on ÉCRIT : du texte séparé par des virgules. */
export const texteTravaux = (liste) => (liste || []).join(', ');
