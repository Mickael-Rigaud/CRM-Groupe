// L'assistance à la réception : la réception, ses réserves, et leur levée.
//
// ⚠ CE N'EST PAS LE PROCÈS-VERBAL DE RÉCEPTION. Le PV se signe entre le maître
// d'ouvrage et l'entreprise, et c'est le maître d'ouvrage qui PRONONCE la
// réception. Le cabinet, lui, l'assiste : il relève, il conseille, il dit ce
// qu'il faudra surveiller. Tout le vocabulaire de ce module s'y tient — `avis`
// et non « décision », « le cabinet conseille » et non « le cabinet prononce ».
// C'est la frontière que protège `FRONTIERE_AMO` (`schema.js`) : la franchir
// ferait basculer la mission dans la responsabilité décennale du constructeur.
//
// ⚠ UNE RÉSERVE VIT APRÈS LE DOCUMENT, et c'est ce qui sépare ce livrable du
// compte rendu de visite (`btp-amo-visite.js`), dont la forme est pourtant
// presque la même. Une observation de visite ne bouge plus une fois écrite ;
// une réserve se lève des semaines plus tard, et ce suivi est la phase 6 du
// référentiel — « Levée des réserves suivie jusqu'au bout ».
import { db } from './db.js';
import { scope } from './scope.js';

export const SEAU_RECEPTIONS_AMO = 'btp-amo-receptions';

// ⚠ TROIS AVIS, ET AUCUN NE SE FORMULE À LA PREMIÈRE PERSONNE DU CABINET. Le
// mot « prononcer » n'apparaît nulle part : il appartient au maître d'ouvrage.
export const AVIS_RECEPTION = {
  sans_reserve: {
    mot: 'Réception conseillée sans réserve',
    court: 'Sans réserve',
    aide: 'Rien ne s’oppose à la réception, et aucune réserve n’est à inscrire.',
    ton: 'vert',
  },
  avec_reserves: {
    mot: 'Réception conseillée avec réserves',
    court: 'Avec réserves',
    aide: 'La réception peut être prononcée, les réserves ci-dessous étant inscrites au procès-verbal.',
    ton: 'orange',
  },
  ajournement: {
    mot: 'Ajournement conseillé',
    court: 'Ajournement',
    aide: 'L’ouvrage n’est pas en état d’être reçu : le cabinet conseille de différer la réception.',
    ton: 'rouge',
  },
};
export const ORDRE_AVIS = ['sans_reserve', 'avec_reserves', 'ajournement'];

export const NATURES_RESERVE = {
  reserve: {
    mot: 'Réserve',
    aide: 'Inscrite au procès-verbal, elle doit être levée dans le délai.',
  },
  surveiller: {
    mot: 'À surveiller',
    aide: 'Ne bloque pas la réception ; accompagne l’année de parfait achèvement.',
  },
};

const aujourdhui = () => new Date().toISOString().slice(0, 10);

// ---------------------------------------------------------- les réceptions

// ⚠ PLUSIEURS PAR MISSION : la réception peut être prononcée lot par lot, et
// une contrainte d'unicité aurait bloqué le premier chantier à tranches.
export const receptionsAmo = (dealId) => scope.canBtp
  ? db.t('btp_amo_receptions').filter(r => r.deal_id === dealId)
      .sort((a, b) => String(b.date_reception || '').localeCompare(String(a.date_reception || ''))
        || String(b.created_at || '').localeCompare(String(a.created_at || '')))
  : [];

export const receptionAmo = (id) => (scope.canBtp ? db.byId('btp_amo_receptions', id) : null) || null;

export const creerReceptionAmo = (dealId, champs = {}) =>
  db.insert('btp_amo_receptions', {
    deal_id: dealId,
    date_reception: aujourdhui(),
    avis: 'avec_reserves',
    auteur_id: scope.user?.id || null,
    statut: 'brouillon',
    ...champs,
  });

export const majReceptionAmo = (id, champs) =>
  db.update('btp_amo_receptions', id, { ...champs, updated_at: new Date().toISOString() });

export const supprimerReceptionAmo = (id) => db.remove('btp_amo_receptions', id);

// ------------------------------------------------------------ les réserves

export const reservesDe = (receptionId) => scope.canBtp
  ? db.t('btp_amo_reserves').filter(r => r.reception_id === receptionId)
      .sort((a, b) => (a.rang || 0) - (b.rang || 0)
        || String(a.created_at || '').localeCompare(String(b.created_at || '')))
  : [];

// ⚠ LE RANG SE CALCULE SUR LE MAXIMUM, PAS SUR LE NOMBRE DE LIGNES : après une
// suppression, compter les lignes redonnerait un numéro déjà pris. Et ce
// numéro-là est recopié au procès-verbal — deux réserves au même numéro, c'est
// une levée qu'on ne saura pas rattacher.
export const ajouterReserve = (receptionId, champs = {}) => {
  const rangs = reservesDe(receptionId).map(r => Number(r.rang) || 0);
  return db.insert('btp_amo_reserves', {
    reception_id: receptionId,
    rang: (rangs.length ? Math.max(...rangs) : 0) + 1,
    nature: 'reserve',
    levee: false,
    photos: [],
    ...champs,
  });
};

export const majReserve = (id, champs) =>
  db.update('btp_amo_reserves', id, { ...champs, updated_at: new Date().toISOString() });

export const supprimerReserve = (id) => db.remove('btp_amo_reserves', id);

export async function deplacerReserve(receptionId, id, sens) {
  const l = reservesDe(receptionId);
  const i = l.findIndex(r => r.id === id);
  const j = i + (sens === 'haut' ? -1 : 1);
  if (i < 0 || j < 0 || j >= l.length) return;
  const a = l[i], b = l[j];
  await majReserve(a.id, { rang: b.rang });
  await majReserve(b.id, { rang: a.rang });
}

// Lever une réserve, ou revenir en arrière. ⚠ LA DATE SUIT L'ÉTAT : une réserve
// qu'on rouvre ne garde pas la date du jour où on l'avait crue levée, sinon le
// document porte une levée qui n'a pas eu lieu.
export const leverReserve = (id, levee) =>
  majReserve(id, { levee, date_levee: levee ? aujourdhui() : null });

// ---------------------------------------------------------------- les photos

// ⚠ LE CHEMIN PORTE LE DROIT : `<reception_id>/<horodatage>-<nom>`. La policy
// du seau remonte à la réception par le premier segment — ce n'est pas une
// convention de nommage, c'est le contrôle d'accès lui-même (lot 17).
export async function deposerPhotoReception(receptionId, fichier) {
  const propre = fichier.name.replace(/[^\w.\-]+/g, '-').slice(-60);
  const chemin = `${receptionId}/${Date.now()}-${propre}`;
  await db.uploadFile(chemin, fichier, { bucket: SEAU_RECEPTIONS_AMO });
  return chemin;
}

// -------------------------------------------------------------- les comptes

// ⚠ « EN RETARD » SE CALCULE SUR DEUX DÉLAIS, PAS UN : celui de la réserve
// quand elle en a un, et à défaut celui de la réception. Ne regarder que le
// délai général aurait laissé passer une réserve à échéance plus courte, qui
// est précisément celle qu'on voulait surveiller.
export const echeanceDe = (reserve, reception) =>
  reserve.delai || reception?.delai_levee || null;

export function bilanReception(receptionId) {
  const rec = receptionAmo(receptionId);
  const l = reservesDe(receptionId);
  const reserves = l.filter(r => r.nature === 'reserve');
  const jour = aujourdhui();
  const enRetard = reserves.filter(r => {
    if (r.levee) return false;
    const e = echeanceDe(r, rec);
    return e && e < jour;
  });
  return {
    reserves: reserves.length,
    surveiller: l.filter(r => r.nature === 'surveiller').length,
    levees: reserves.filter(r => r.levee).length,
    restantes: reserves.filter(r => !r.levee).length,
    enRetard: enRetard.length,
    photos: l.reduce((n, r) => n + (r.photos?.length || 0), 0),
    sansLibelle: l.filter(r => !String(r.libelle || '').trim()).length,
  };
}

// Ce que la liste des missions affiche.
export function etatReceptionsAmo(dealId) {
  const l = receptionsAmo(dealId);
  const derniere = l[0] || null;
  let restantes = 0, enRetard = 0;
  l.forEach((r) => {
    const b = bilanReception(r.id);
    restantes += b.restantes;
    enRetard += b.enRetard;
  });
  return {
    receptions: l.length,
    derniere,
    brouillons: l.filter(r => r.statut !== 'finalise').length,
    restantes,
    enRetard,
  };
}
