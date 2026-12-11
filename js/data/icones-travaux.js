// Les icônes de l'étape « Travaux et besoin » de la fiche projet AMO.
//
// 11/12/2026, demande d'Élodie : « je voudrais des icônes pour ramener un peu
// de dynamisme ». Maquette validée avant codage.
//
// ⚠ LES CLÉS SONT LES LIBELLÉS EXACTS DE `FICHE_AMO`, dans `schema.js`. Un
// libellé qu'on y renommerait sans le renommer ici retombe sur `defaut` — une
// pastille sans sa vignette, pas une page cassée. C'est le compromis voulu :
// une liste de référence doit pouvoir bouger sans faire tomber l'écran.
//
// ⚠ AUCUNE BIBLIOTHÈQUE EXTÉRIEURE, AUCUN EMOJI. Le CRM ne charge rien d'un
// CDN tiers (une panne en octobre venait de là), et un emoji n'a pas le même
// dessin sur un téléphone Android et sur le PC du bureau.
//
// ⚠ LA GRILLE EST DE 24, PAS DE 20 COMME `icons.js`. Les dessins sont ceux de
// la maquette validée, repris au trait près ; les redessiner sur 20 aurait
// livré autre chose que ce qui a été montré. Le trait et la taille rendue sont
// en revanche les mêmes qu'ailleurs : 1,7 et 16 px.

const G = {
  // les quatre familles (grande vignette, en tête de question)
  'f-travaux': 'M4 17.5h16M6 17v-3a6 6 0 0 1 12 0v3M10 8.2V5h4v3.2',
  'f-avancement': 'M6 20V9a3 3 0 0 1 6 0v6a3 3 0 0 0 6 0V4.5M18 4.5l-2 2M18 4.5l2 2',
  'f-besoin': 'M3 12h6l1.5 1.5L12 12l1.5 1.5L15 12h6M7 9l-4 3 4 3M17 9l4 3-4 3',
  'f-risques': 'M12 4 2.5 20.5h19zM12 10.5v4M12 17.5h.01',
  'f-chiffres': 'M6 3h12v18H6zM9 7h6M9 11h.01M12 11h.01M15 11h.01M9 15h.01M12 15h.01M15 15h.01',

  // D. les travaux envisagés
  'Rénovation complète': 'M3 11.5 12 4l9 7.5M5.5 10v9h13v-9',
  'Rénovation partielle': 'M3 6h18v12H3zM3 12h18M9 6v6M15 12v6',
  'Extension': 'M3 20V10l6-4v14M11 20v-8h10v8M14.5 12V9',
  'Réaménagement intérieur': 'M4 4h16v16H4zM4 10h16M10 10v10',
  'Salle de bains': 'M4 12h16v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM7 12V6.5A2 2 0 0 1 11 6M6 21l1-2M18 21l-1-2',
  'Cuisine': 'M4 6h16v12H4zM8 10.5h.01M14 10.5h.01M8 14.5h.01M14 14.5h.01',
  'Électricité': 'M13 3 5 14h6l-1 7 8-11h-6z',
  'Plomberie': 'M12 3.5s6 6.5 6 10a6 6 0 0 1-12 0c0-3.5 6-10 6-10z',
  'Chauffage / climatisation': 'M12 3c3 4 5 5.5 5 9a5 5 0 0 1-10 0c0-2 1-3.2 2-4.2.4 2 1.4 2.6 2 1.2.6-2 .6-4 1-6z',
  'Isolation': 'M3 7h18M3 12h18M3 17h18',
  'Menuiseries': 'M4 4h16v16H4zM12 4v16M4 12h16',
  'Façade': 'M5 21V3h14v18M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2',
  'Toiture': 'M2 12 12 4l10 8M5 12v8h14v-8',
  'Structure / maçonnerie': 'M3 6h18v5H3zM3 14h18v5H3zM8 6v5M16 14v5',
  'Extérieurs': 'M12 21v-5M12 16a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM8.5 19.5h7',

  // E. l'état d'avancement
  'Idée / cadrage': 'M9.5 18h5M10.5 21h3M12 3a6 6 0 0 1 3.5 10.8V16h-7v-2.2A6 6 0 0 1 12 3z',
  'Plans disponibles': 'M3 7h18M3 7v10h18V7M8 7v10M16 7v10',
  'Devis déjà reçus': 'M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h4',
  'Entreprises déjà identifiées': 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3 2.7-4.8 6-4.8S15 17 15 20M17 20c0-2-.8-3.4-2.2-4.3',
  'Travaux déjà commencés': 'M4 17.5h16M6 17v-3a6 6 0 0 1 12 0v3M10 8.2V5h4v3.2',
  'Architecte / BET présent': 'M4 20h16L4 4z',
  'Autorisations obtenues': 'M9 12.2l2.2 2.2L16 9.6M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  'Financement validé': 'M17.5 7.2a6 6 0 1 0 0 9.6M4 11h8M4 14h8',

  // F. le besoin d'accompagnement
  'Cadrage du besoin': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  'Analyse budget': 'M6 3h12v18H6zM9 7h6M9 11h.01M12 11h.01M15 11h.01M9 15h.01M12 15h.01M15 15h.01',
  'Définition des lots': 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  'Consultation entreprises': 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4.2-4.2',
  'Analyse / comparaison devis': 'M12 4v16M7 20h10M5 8h14M5 8 2 14h6zM19 8l-3 6h6z',
  'Vérification assurances entreprises': 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
  'Aide à la négociation': 'M3 12h6l1.5 1.5L12 12l1.5 1.5L15 12h6M7 9l-4 3 4 3M17 9l4 3-4 3',
  'Accompagnement pendant travaux': 'M6 20V9a3 3 0 0 1 6 0v6a3 3 0 0 0 6 0V4.5M18 4.5l-2 2M18 4.5l2 2',
  'Analyse situations / avenants': 'M4 20V4M4 20h16M8 16v-4M12 16V9M16 16v-6',
  'Assistance réception': 'M14.5 4a5 5 0 1 0-4.3 7.5L4 17.7V21h3.3l.9-.9v-1.9h1.9v-1.9h1.9l.7-.7A5 5 0 0 0 14.5 4z',
  'Suivi réserves': 'M4 7h9M4 12h9M4 17h6M15 16.5l2 2 4-4',
  'Clôture documentaire': 'M4 5h6l2 2h8v12H4zM4 11h16',

  // G. les risques et contraintes
  'Copropriété': 'M4 21V6h7v15M11 21V10h9v11M7 9.5h1M7 13.5h1M7 17.5h1M15 13.5h1M15 17.5h1',
  'Site occupé': 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3 2.5-4.8 6-4.8M14 21V9h8v12M17 13h.5M20 13h.5M17 17h.5M20 17h.5',
  'Accès difficile': 'M3 8h18M3 16h18M7 4v16M17 4v16',
  'Délais courts': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5.2l3 1.8',
  'Budget contraint': 'M3 7.5h13.5a3 3 0 0 1 3 3v6a2.5 2.5 0 0 1-2.5 2.5H5.5A2.5 2.5 0 0 1 3 16.5zM16 13h2M3 7.5 7 4h7',
  'Nombreux intervenants': 'M12 5.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5 22a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 22a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 5.5v5M12 10.5 6 17M12 10.5l6 6.5',
  'Travaux structurels': 'M3 9h18v3.5H3zM6.5 12.5V20M17.5 12.5V20',
  'Patrimoine / contraintes urbanisme': 'M3 10 12 4.5 21 10M5.5 10v8.5M9.5 10v8.5M14.5 10v8.5M18.5 10v8.5M3 20.5h18',
  'Sinistre / litige existant': 'M12 4 2.5 20.5h19zM12 10.5v4M12 17.5h.01',
  'Travaux en site sensible': 'M4 4h16v16H4zM4 12 12 4M8 20l12-12M16 20l4-4',

  // ⚠ « AUTRE » EST DANS DEUX LISTES, travaux et risques, avec le même dessin.
  'Autre': 'M6 12h.01M12 12h.01M18 12h.01',
  defaut: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
};

export const aUneIcone = (nom) => Object.prototype.hasOwnProperty.call(G, nom);

export const iconeTravaux = (nom, taille = 16) =>
  `<svg viewBox="0 0 24 24" width="${taille}" height="${taille}" fill="none" stroke="currentColor"
    stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
    ><path d="${G[nom] || G.defaut}"/></svg>`;
