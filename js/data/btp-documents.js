// Les livrables d'un projet BTP, les deux métiers réunis.
//
// ⚠ CE MODULE EXISTE POUR QU'UN SEUL ENDROIT SACHE QUELS DOCUMENTS UN PROJET
// PEUT PORTER (09/12/2026, Élodie : « pour expertise et amo tout document
// pdf/livrable que l'on crée je voudrais pouvoir retrouver ce document dans la
// fiche projet »). La liste était jusqu'ici implicite : chaque écran savait
// fabriquer SON document et personne ne savait les énumérer. Le quatrième
// livrable ajouté ailleurs se serait ajouté ici seulement, et aurait manqué
// dans la fiche projet.
//
// ⚠ UN LIVRABLE N'EST PAS UNE PIÈCE JOINTE. Les photos, devis et factures
// déposés sur l'affaire vivent dans `documentsSection` ; ici ne sont que les
// documents que LE CABINET produit et signe — ceux qui s'impriment.
//
// ⚠ L'EXPERTISE TRAVAILLE PAR VISITE, L'AMO PAR MISSION. Côté expertise le
// rapport est accroché au relevé, pas à l'affaire : il faut passer par
// `releveDeLAffaire`. Côté AMO tout pend directement de l'affaire. Un seul
// chemin pour les deux aurait rendu zéro d'un côté.
import { db } from './db.js';
import { missionDe } from './schema.js';
import { releveDeLAffaire } from './btp-releve.js';
import { rapportDe } from './btp-rapport.js';
import { rapportAmoDe } from './btp-amo-rapport.js';
import { visitesAmo } from './btp-amo-visite.js';
import { receptionsAmo, AVIS_RECEPTION } from './btp-amo-reception.js';

const enc = encodeURIComponent;

// ⚠ LES TROIS LIVRABLES DE L'AMO, NOMMÉS UNE FOIS. Ils servent au menu de la
// check-list AMO et à la fiche projet ; deux listes auraient fini par ne plus
// dire la même chose, comme les deux check-lists la semaine dernière.
// ⚠ `neuf=1` SUR LES DEUX DERNIERS LIVRABLES, PAS SUR LE RAPPORT. Une
// mission n'a qu'UN rapport de suivi : l'ouvrir, c'est l'ouvrir. Elle peut en
// revanche compter plusieurs comptes rendus de visite et plusieurs receptions,
// et ces deux ecrans montrent donc une liste — utile quand on vient les
// consulter depuis le menu de gauche, pas quand on vient d'en choisir un ici.
//
// Le marqueur dit D'OU L'ON ARRIVE : avec lui, l'ecran ouvre un document neuf ;
// sans lui, il montre la liste comme avant. Il ne survit pas au premier dessin
// (`ecrireAdresse` reconstruit l'adresse sans lui dans les deux pages), donc un
// rechargement n'en cree pas un second. Il le faut, parce qu'une visite nait
// datee du jour et signee de son auteur : on n'en cree pas en passant voir.
export const LIVRABLES_AMO = [
  { cle: 'rapport', icone: '📄', titre: 'Rapport de suivi de mission',
    aide: 'Où en est la mission, phase par phase.',
    hash: (dealId) => `#/btp/amo-rapport?mission=${enc(dealId)}` },
  { cle: 'visite', icone: '🧭', titre: 'Compte rendu de visite',
    aide: 'Ce qui a été observé un jour donné sur le chantier.',
    hash: (dealId) => `#/btp/amo-visite?mission=${enc(dealId)}&neuf=1` },
  { cle: 'reception', icone: '🔑', titre: 'Assistance à la réception',
    aide: 'L’avis du cabinet et les réserves à lever.',
    hash: (dealId) => `#/btp/amo-reception?mission=${enc(dealId)}&neuf=1` },
];

export const LIVRABLES_EXPERTISE = [
  { cle: 'rapport', icone: '📄', titre: 'Rapport d’expertise',
    aide: 'Les désordres constatés et leur interprétation.',
    hash: (dealId) => `#/btp/expertise-rapport?affaire=${enc(dealId)}` },
];

export const livrablesDuMetier = (deal) =>
  (missionDe(deal) === 'amo' ? LIVRABLES_AMO : LIVRABLES_EXPERTISE);

// ⚠ « finalise » EST LE SEUL ÉTAT QUI VAUT ENVOI. Tout le reste est un
// brouillon, y compris un statut absent : un document né sans statut ne doit
// pas se présenter comme signé.
export const estFinalise = (doc) => String(doc?.statut || '') === 'finalise';

// Les documents qui EXISTENT pour ce projet, le plus récent d'abord.
export function livrablesDuProjet(dealId) {
  const deal = dealId ? db.byId('deals', dealId) : null;
  if (!deal) return [];
  const out = [];

  if (missionDe(deal) === 'amo') {
    const r = rapportAmoDe(dealId);
    if (r) out.push({
      id: r.id, sorte: 'rapport', icone: '📄', titre: 'Rapport de suivi de mission',
      date: r.date_signature, statut: r.statut,
      hash: `#/btp/amo-rapport?mission=${enc(dealId)}`,
    });

    visitesAmo(dealId).forEach(v => out.push({
      id: v.id, sorte: 'visite', icone: '🧭', titre: 'Compte rendu de visite',
      date: v.date_visite || v.date_signature, statut: v.statut,
      hash: `#/btp/amo-visite?mission=${enc(dealId)}&visite=${enc(v.id)}`,
    }));

    receptionsAmo(dealId).forEach(r => out.push({
      id: r.id, sorte: 'reception', icone: '🔑',
      titre: 'Assistance à la réception',
      // ⚠ L'AVIS EST DANS LE SOUS-TITRE, et c'est tout l'intérêt de la ligne :
      // « avec réserves » ou « ajournement » se lit sans ouvrir le document.
      detail: AVIS_RECEPTION[r.avis]?.court || null,
      date: r.date_reception || r.date_signature, statut: r.statut,
      hash: `#/btp/amo-reception?mission=${enc(dealId)}&reception=${enc(r.id)}`,
    }));
  } else {
    const rel = releveDeLAffaire(dealId);
    const rap = rel ? rapportDe(rel.id) : null;
    if (rap) out.push({
      id: rap.id, sorte: 'rapport', icone: '📄', titre: 'Rapport d’expertise',
      date: rap.date_signature || rel.date_visite, statut: rap.statut,
      hash: `#/btp/expertise-rapport?visite=${enc(rel.id)}`,
    });
  }

  // Le plus récent d'abord ; un document sans date passe en tête, c'est qu'il
  // vient d'être ouvert.
  return out.sort((a, b) => String(b.date || '9999').localeCompare(String(a.date || '9999')));
}
