// La visite AMO et ses observations.
//
// ⚠ CE N'EST PAS UNE CHECK-LIST, et c'est ce qui commande toute la forme. La
// visite d'expertise coche 54 points d'un référentiel, dans un ordre décidé
// d'avance (`btp-releve.js`) ; une visite de chantier observe ce qu'il y a à
// observer CE JOUR-LÀ. Les observations sont donc des lignes libres, numérotées
// dans l'ordre où on les écrit.
//
// ⚠ PLUSIEURS VISITES PAR MISSION, à la différence du rapport de suivi (lot 15)
// qui est unique et se réédite à chaque jalon. Une visite est un moment : elle
// a sa date, et on ne la réécrit pas le mois suivant.
//
// ⚠ LE DROIT VIENT DE L'AFFAIRE, imposé par la base (`btp_releve_visible` pour
// la visite, `btp_amo_visite_visible` pour l'observation et pour chaque
// fichier du seau). Ce qui suit n'en est que le miroir : l'écran évite
// seulement d'offrir un bouton qui échouerait.
import { db } from './db.js';
import { scope } from './scope.js';

export const SEAU_VISITES_AMO = 'btp-amo-visites';

// ------------------------------------------------------------- les visites

// Les visites d'une mission, la plus récente d'abord. ⚠ ON TRIE SUR LA DATE
// DE VISITE, pas sur la création : une visite s'enregistre souvent le soir, et
// deux visites saisies le même soir se liraient dans le désordre.
export const visitesAmo = (dealId) => scope.canBtp
  ? db.t('btp_amo_visites').filter(v => v.deal_id === dealId)
      .sort((a, b) => String(b.date_visite || '').localeCompare(String(a.date_visite || ''))
        || String(b.created_at || '').localeCompare(String(a.created_at || '')))
  : [];

export const toutesLesVisitesAmo = () => scope.canBtp ? db.t('btp_amo_visites') : [];

export const visiteAmo = (id) => (scope.canBtp ? db.byId('btp_amo_visites', id) : null) || null;

export const creerVisiteAmo = (dealId, champs = {}) =>
  db.insert('btp_amo_visites', {
    deal_id: dealId,
    date_visite: new Date().toISOString().slice(0, 10),
    auteur_id: scope.user?.id || null,
    statut: 'brouillon',
    ...champs,
  });

export const majVisiteAmo = (id, champs) =>
  db.update('btp_amo_visites', id, { ...champs, updated_at: new Date().toISOString() });

export const supprimerVisiteAmo = (id) => db.remove('btp_amo_visites', id);

// ---------------------------------------------------------- les observations

export const observationsDe = (visiteId) => scope.canBtp
  ? db.t('btp_amo_observations').filter(o => o.visite_id === visiteId)
      .sort((a, b) => (a.rang || 0) - (b.rang || 0)
        || String(a.created_at || '').localeCompare(String(b.created_at || '')))
  : [];

// ⚠ LE RANG SE CALCULE SUR LE MAXIMUM, PAS SUR LE NOMBRE DE LIGNES. Après une
// suppression, compter les lignes redonnerait un rang déjà pris : deux
// observations au même numéro, et un compte rendu qui cite « l'observation
// n° 3 » sans qu'on sache laquelle.
export const ajouterObservation = (visiteId, champs = {}) => {
  const rangs = observationsDe(visiteId).map(o => Number(o.rang) || 0);
  return db.insert('btp_amo_observations', {
    visite_id: visiteId,
    rang: (rangs.length ? Math.max(...rangs) : 0) + 1,
    vigilance: false,
    photos: [],
    ...champs,
  });
};

export const majObservation = (id, champs) =>
  db.update('btp_amo_observations', id, { ...champs, updated_at: new Date().toISOString() });

export const supprimerObservation = (id) => db.remove('btp_amo_observations', id);

// Monter ou descendre une observation. ⚠ ON ÉCHANGE LES DEUX RANGS plutôt que
// de renuméroter toute la liste : une renumérotation complète est une écriture
// par ligne, et une seule qui échoue laisse deux observations au même numéro.
export async function deplacerObservation(visiteId, id, sens) {
  const l = observationsDe(visiteId);
  const i = l.findIndex(o => o.id === id);
  const j = i + (sens === 'haut' ? -1 : 1);
  if (i < 0 || j < 0 || j >= l.length) return;
  const a = l[i], b = l[j];
  await majObservation(a.id, { rang: b.rang });
  await majObservation(b.id, { rang: a.rang });
}

// ---------------------------------------------------------------- les photos

// ⚠ LE CHEMIN PORTE LE DROIT : `<visite_id>/<horodatage>-<nom>`. La policy du
// seau remonte à la visite par le premier segment, donc un fichier rangé
// ailleurs serait refusé — ce n'est pas une convention de nommage, c'est le
// contrôle d'accès lui-même (lot 16).
export async function deposerPhotoVisite(visiteId, fichier) {
  const propre = fichier.name.replace(/[^\w.\-]+/g, '-').slice(-60);
  const chemin = `${visiteId}/${Date.now()}-${propre}`;
  await db.uploadFile(chemin, fichier, { bucket: SEAU_VISITES_AMO });
  return chemin;
}

// ------------------------------------------------------------- les comptes

export function bilanVisite(visiteId) {
  const obs = observationsDe(visiteId);
  return {
    observations: obs.length,
    vigilances: obs.filter(o => o.vigilance).length,
    photos: obs.reduce((n, o) => n + (o.photos?.length || 0), 0),
    sansConstat: obs.filter(o => !String(o.constat || '').trim()).length,
    sansPreco: obs.filter(o => !String(o.preconisation || '').trim()).length,
  };
}

// Ce que la liste des missions affiche : combien de visites, et la dernière.
export function etatVisitesAmo(dealId) {
  const v = visitesAmo(dealId);
  const derniere = v[0] || null;
  return {
    visites: v.length,
    derniere,
    brouillons: v.filter(x => x.statut !== 'finalise').length,
    observations: v.reduce((n, x) => n + bilanVisite(x.id).observations, 0),
  };
}
