// Le rapport de suivi d'une mission AMO : ce qu'on remet au client.
//
// ⚠ IL SE LIT DU SUIVI, IL NE LE RECOPIE PAS. L'avancement des six phases, les
// vigilances et leur date, les points de frontière vivent dans `btp_amo_suivi`
// (`btp-amo-suivi.js`), remplis au fil des mois par celui qui fait la mission.
// Le rapport n'ajoute que ce qui demande un jugement : l'objet, le périmètre,
// les conclusions, la signature. Recopier le reste donnerait deux vérités sur
// le même geste, et c'est le document remis au client qui finirait par mentir.
//
// ⚠ ET IL NE RESSEMBLE PAS AU RAPPORT D'EXPERTISE, pour une raison de fond : un
// rapport d'expertise rend compte d'une VISITE, datée, avec ses désordres et
// ses photos ; celui-ci rend compte d'une MISSION qui dure. Il n'a pas de
// relevé, il se rattache à l'affaire, et il se réédite à chaque jalon — d'où un
// seul rapport par mission, et non un par passage.
import { db } from './db.js';
import { scope } from './scope.js';
import { niveauDe } from './schema.js';
import { suiviDe, bilanAmo, phasesAvecPoints, frontiereDe } from './btp-amo-suivi.js';
import { tousLesPointsAmo, PHASES_AMO } from './btp-amo-checklist.js';

// ------------------------------------------------------------- la ligne

export const rapportAmoDe = (dealId) => scope.canBtp
  ? db.t('btp_amo_rapports').find(r => r.deal_id === dealId) || null
  : null;

export const creerRapportAmo = (dealId, champs = {}) =>
  db.insert('btp_amo_rapports', { deal_id: dealId, statut: 'brouillon', ...champs });

export const majRapportAmo = (id, champs) =>
  db.update('btp_amo_rapports', id, { ...champs, updated_at: new Date().toISOString() });

// --------------------------------------------------------- l'en-tête

// ⚠ LE MAÎTRE D'OUVRAGE PEUT ÊTRE UNE PERSONNE MORALE : une mission AMO est
// souvent portée par une SCI, une SARL ou une copropriété, et l'affaire porte
// alors `organisation_id` et pas `contact_id`. Ne chercher que le contact
// laissait le nom vide sur exactement les dossiers les plus gros. Même règle
// que la check-list AMO (`btp-amo-checklist.js`), et c'est ce qui la distingue
// du rapport d'expertise, où le client est toujours une personne.
export function informationsAmo(deal) {
  const d = deal || {};
  const f = d.fields || {};
  const contact = d.contact_id ? db.byId('contacts', d.contact_id) : null;
  const orga = d.organisation_id ? db.byId('organisations', d.organisation_id) : null;
  const proprio = d.owner_id ? db.byId('profiles', d.owner_id) : null;

  const nomContact = contact
    ? [contact.first_name, contact.last_name].filter(Boolean).join(' ').trim() : '';

  return {
    dealId: d.id, titre: d.title || '',
    bien: [f.adresse, [f.code_postal, f.ville].filter(Boolean).join(' ')]
      .filter(Boolean).join(', '),
    ville: f.ville || '',
    maitreOuvrage: nomContact || orga?.name || '',
    // ⚠ LE SIGNATAIRE N'EST PAS LE MAÎTRE D'OUVRAGE quand celui-ci est une
    // société : le document nomme la société, et dit avec qui on traite.
    representant: orga && nomContact ? nomContact : '',
    telephone: contact?.phone || orga?.phone || '',
    email: contact?.email || orga?.email || '',
    adresseClient: f.adresse_client
      || [contact?.address, contact?.postal_code, contact?.city].filter(Boolean).join(', '),
    intervenant: proprio?.full_name || '',
    niveau: niveauDe(d)?.label || f.niveau || '',
    travaux: f.travaux_montant ?? '',
    taux: f.taux_amo ?? null,
  };
}

// Vider le champ reprend la fiche projet : taire une information sur le
// document se fait en écrivant un tiret, pas en laissant blanc. Même règle que
// le rapport d'expertise, et pour la même raison — la règle inverse laisse un
// en-tête vide le jour où on a effacé pour retaper.
const retenu = (surcharge, deduit) =>
  String(surcharge ?? '').trim() ? surcharge : deduit;

export function enTeteAmo(deal, rapport) {
  const i = informationsAmo(deal);
  return {
    ...i,
    bien: retenu(rapport?.bien, i.bien),
    maitreOuvrage: retenu(rapport?.maitre_ouvrage, i.maitreOuvrage),
    intervenant: retenu(rapport?.intervenant, i.intervenant),
  };
}

// --------------------------------------------------- ce que le suivi dit

const rang = (a, b) => (a.phase - b.phase) || (a.rang - b.rang);

// Les points signalés par écrit au client. ⚠ C'EST LE CŒUR DU DOCUMENT : une
// vigilance est une alerte émise, à une date, par quelqu'un. Le jour où ça
// tourne mal, c'est ce qu'on vient chercher, et c'est pour ça que la note et la
// date voyagent avec le point plutôt que résumées en bas de page.
export function vigilancesAmo(dealId) {
  const lignes = suiviDe(dealId);
  return tousLesPointsAmo()
    .map(p => ({ ...p, ligne: lignes.find(l => l.point_id === p.id) || null }))
    .filter(p => p.ligne?.etat === 'alerte')
    .sort(rang)
    .map(p => ({
      id: p.id, phase: p.phase, libelle: p.libelle, frontiere: !!p.frontiere,
      note: p.ligne.note || '', date: p.ligne.fait_le || '',
      auteur: p.ligne.auteur_id ? db.byId('profiles', p.ligne.auteur_id)?.full_name || '' : '',
      phaseLabel: PHASES_AMO.find(f => f.num === p.phase)?.label || '',
    }));
}

// Ce qui ne s'applique pas à cette mission. Sert au périmètre : « ne sont pas
// entrés dans la mission… » se déduit, il ne se retape pas.
export function sansObjetAmo(dealId) {
  const lignes = suiviDe(dealId);
  return tousLesPointsAmo()
    .map(p => ({ ...p, ligne: lignes.find(l => l.point_id === p.id) || null }))
    .filter(p => p.ligne?.etat === 'sans_objet')
    .sort(rang)
    .map(p => ({ id: p.id, phase: p.phase, libelle: p.libelle }));
}

// Ce qui reste à faire, phase par phase. ⚠ UNE PHASE SANS RIEN À FAIRE
// N'APPARAÎT PAS : la liste sert à dire ce qui vient, pas à répéter les six
// titres avec « rien » en face.
export function resteAmo(dealId) {
  return phasesAvecPoints(dealId)
    .map(ph => ({
      num: ph.num, label: ph.label,
      points: ph.points.filter(p => !p.ligne).map(p => p.libelle),
    }))
    .filter(ph => ph.points.length);
}

// Ce que la liste des missions affiche, et ce qui nourrit le bandeau.
export function etatRapportAmo(dealId) {
  const b = bilanAmo(dealId);
  const phases = phasesAvecPoints(dealId);
  return {
    ...b,
    phases: phases.length,
    phasesCompletes: phases.filter(p => p.complete).length,
    vigilances: b.alertes,
    frontiere: frontiereDe(dealId),
  };
}

export { phasesAvecPoints, bilanAmo, frontiereDe, PHASES_AMO };

// ----------------------------------------------------- les textes proposés

// ⚠ CE SONT DES BROUILLONS, PAS LA DOCTRINE DU CABINET. Ils évitent la page
// blanche — un expert relit et corrige plus vite qu'il n'écrit — mais aucune
// phrase n'est insérée toute seule : il faut cliquer « Reprendre ce texte ».
// Le périmètre, lui, reprend mot pour mot la première règle de `FRONTIERE_AMO`
// (`schema.js`), qui est, elle, la doctrine : l'AMO assiste et conseille, elle
// n'est jamais présentée comme une maîtrise d'œuvre.
export const OBJET_AMO_PROPOSE = `Le cabinet est intervenu au titre d'une mission d'assistance à maîtrise d'ouvrage, à la demande du maître d'ouvrage désigné ci-dessus.

Le présent rapport rend compte de l'avancement de cette mission à la date de son établissement : ce qui a été fait phase par phase, les points signalés par écrit, et ce qui reste à conduire.`;

export const PERIMETRE_AMO_PROPOSE = `L'AMO assiste et conseille le maître d'ouvrage ; elle n'est jamais présentée comme une mission de maîtrise d'œuvre. Le cabinet n'intervient pas dans la conception, ne prescrit pas l'exécution et ne dirige pas les entreprises.

Les actes inclus et les exclusions sont ceux de la lettre de mission signée.`;
