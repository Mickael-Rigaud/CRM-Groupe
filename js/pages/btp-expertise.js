// La fiche découverte Expertise du manuel opérationnel V5 (§36), et son impression.
//
// CE QUI LA DISTINGUE DE LA FICHE AMO
// Une AMO se chiffre : cinq critères notés de 0 à 2, un score sur 10, un taux. Une
// expertise se qualifie : la grille du §36 G ne s'additionne pas, chaque critère
// désigne directement un niveau — « Livrable : rapport structuré » dit à lui seul
// « expertise avec rapport ». Le manuel s'arrête là et écrit « Niveau retenu » sans
// donner de règle d'arbitrage ; `niveauExpertise` explique ce que le CRM en fait.
//
// L'autre différence tient au métier : l'AMO regarde devant (un projet, un budget, un
// calendrier), l'expertise regarde derrière (un désordre, son apparition, son
// évolution, ce qui a déjà été engagé). D'où la rubrique E, qui n'a pas d'équivalent
// côté AMO et qui décide souvent de l'urgence.
import { db } from '../data/db.js';
import { scope } from '../data/scope.js';
import { esc, eur, fmtDate, toast, openModal, closeModal, contactName } from '../ui.js';
import {
  CHANNELS, NIVEAUX_BTP, niveauxExpertiseParCharge, couleurMission, stagesDe,
  FICHE_EXPERTISE, QUALIF_EXPERTISE, QUALIF_EXPERTISE_REGLE, niveauExpertise,
} from '../data/schema.js';
import {
  enteteFiche, rappelFiche, pave, bloc, valeurs, pastilles, signatures, piedFiche, pageFiche,
} from './btp-fiche.js';

const KEY = 'btp';
const C = couleurMission('expertise');
const teinte = `--m:${C.couleur};--m-clair:${C.clair};--m-encre:${C.encre}`;
const CANAUX_COURANTS = ['Recommandation client', 'Ancien client', 'Téléphone / autre', 'Site internet direct', 'Prospection directe'];
const TYPES_BIEN = ['Maison', 'Appartement', 'Immeuble', 'Local pro', 'Autre'];
// ⚠ PAR CHARGE, du plus léger au plus lourd : c'est l'ordre des colonnes de la
// grille de qualification, et il n'est pas celui de la grille tarifaire.
const NIVEAUX = niveauxExpertiseParCharge();
// « Expertise pré-achat » devient « Pré-achat » en tête de colonne : le mot
// « Expertise » est déjà dans le titre du tableau, et la majuscule ne se perd
// pas au passage.
const courtNiveau = (n) => { const t = n.label.replace(/^Expertise /, ''); return t.charAt(0).toUpperCase() + t.slice(1); };

// ⚠ UN DÉSORDRE = UN MOTIF DANS UN ESPACE (07/12/2026, demande d'Élodie sur
// la fiche projet). Jusque-là cette fiche imprimait la rubrique E — date
// d'apparition, sinistre, procédure, date butoir — une seule fois pour toute
// la mission. Chaque désordre porte maintenant la sienne, et une seule ligne
// de mission ne pouvait plus les dire toutes.
//
// ⚠ LES CHAMPS DE MISSION RESTENT IMPRIMÉS QUAND IL N'Y A PAS DE DÉTAIL : une
// fiche enregistrée avant ce découpage n'a pas de `desordres_detail`, et la
// rubrique E partirait vide. C'est le même rattrapage que partout ailleurs
// dans ce dossier : on montre ce qui a été saisi, on ne l'efface pas.
const tableauDesordres = (f) => {
  const D = f.desordres_detail || [];
  if (!D.length) return '';
  const col = (x) => (x ? esc(x) : '<i>—</i>');
  return `
  <table style="margin-top:4mm">
    <thead><tr>
      <th>Espace</th><th>Désordre</th><th>Gravité</th><th>Apparu en</th>
      <th>À traiter avant</th><th>Sinistre</th><th>Procédure</th>
    </tr></thead>
    <tbody>${D.map(d => `<tr>
      <td>${col(d.espace)}</td>
      <td><b>${esc(d.desordre)}</b>${d.note ? `<br><i>${esc(d.note)}</i>` : ''}</td>
      <td>${col(d.gravite)}</td>
      <td>${col(d.apparition)}</td>
      <td>${d.butoir ? esc(fmtDate(d.butoir)) : '<i>—</i>'}</td>
      <td>${d.sinistre === 'Oui'
        ? esc(['Oui', d.sinistre_aupres].filter(Boolean).join(' — ')) : col(d.sinistre)}</td>
      <td>${col((d.procedure || []).join(', '))}</td>
    </tr>`).join('')}</tbody>
  </table>`;
};

// ------------------------------------------------------------------ L'impression
// La fiche decouverte Expertise a ete RETIREE le 25/09/2026, remplacee par la
// fiche projet (`btp-projet.js`). Ce fichier ne garde que la mise en page
// imprimee, appelee par `imprimerFicheDeal`.
//
// ⚠ DEUX PAGES, DEUX PUBLICS (08/12/2026). La page 1 est remise au client et
// signee : son bien, ses desordres, la mission retenue et son tarif. La page 2
// est interne — la grille de qualification du §36, les points de charge, les
// controles avant attribution — et elle le dit en toutes lettres. Avant, les
// deux se suivaient sans rien pour les distinguer, et la feuille entiere
// partait chez le client.
export function ficheHtml(f) {
  const leDate = (d) => (d ? fmtDate(d) : '');
  const corps = `
<div class="page">
  ${enteteFiche({
    sous: 'Expertise technique du bâtiment',
    reperes: [['Établie le', leDate(f.etablie_le)], ['Étape', f.etape],
      ["Chargé d'affaires", f.charge]],
  })}

  ${pave([
    ['Prestation retenue', f.niveau],
    ['Tarif proposé HT', f.tarif ? eur(f.tarif) : ''],
    ['Visite proposée', leDate(f.date_visite)],
    ['Charge', f.points ? `${f.points} point${f.points > 1 ? 's' : ''}` : ''],
  ])}

  ${bloc({
    n: 1, titre: 'Le client',
    dedans: `<div class="trois">${valeurs([
      ['Nom / société', f.client], ['Téléphone', f.telephone], ['E-mail', f.email],
      ['Profil du demandeur', f.profil], ['Origine du lead', f.canal],
      ['Adresse de facturation', f.adresse_facturation],
    ])}</div>`,
  })}

  ${bloc({
    n: 2, titre: 'Le bien concerné', clair: true,
    dedans: `
      <div class="trois">${valeurs([['Type de bien', f.type_bien],
    ['Année de construction', f.annee], ['Surface approximative', f.surface]])}</div>
      <div class="deux">${valeurs([['Adresse du bien', f.adresse],
    ['Occupation actuelle', f.occupation]])}</div>
      <div class="deux">${valeurs([['Travaux récents et dates', f.travaux_recents],
    ['Entreprises intervenues', f.entreprises]])}</div>`,
  })}

  ${bloc({
    n: 3, titre: 'Les désordres constatés',
    note: (f.desordres_detail || []).length
      ? `${f.desordres_detail.length} relevé${f.desordres_detail.length > 1 ? 's' : ''}` : '',
    dedans: `
      <div>${pastilles(f.motifs, { vide: 'aucun motif renseigné' })}</div>
      ${f.description ? `<p class="cit" style="margin-top:2mm">${esc(f.description)}</p>` : ''}
      ${tableauDesordres(f)}
      <div class="deux" style="margin-top:2.4mm">${valeurs([
    ['Évolution observée', f.evolution], ['Risque sécurité immédiat', f.securite]])}</div>
      ${(f.desordres_detail || []).length ? '' : `
        <div class="deux">${valeurs([["Date d'apparition", f.apparition],
    ['Sinistre déclaré', f.sinistre]])}</div>
        <div class="deux">${valeurs([
    ['Procédure déjà engagée', Array.isArray(f.procedure) ? f.procedure.join(', ') : f.procedure],
    ['Date butoir', leDate(f.butoir)]])}</div>`}
      <p class="sv" style="margin-top:2.4mm">Documents remis par le client</p>
      <div>${pastilles(f.documents, { vide: 'aucun document remis' })}</div>`,
  })}

  <div class="blanc"></div>
  ${signatures("Le chargé d'affaires", 'Le client', {
    sousGauche: [f.charge, leDate(f.etablie_le) && `le ${leDate(f.etablie_le)}`].filter(Boolean).join(' — '),
    sousDroite: 'Lu et approuvé, précédé de la date',
  })}
  ${piedFiche()}
</div>

<div class="page">
  ${rappelFiche({
    client: f.client || '—',
    quoi: [f.niveau, leDate(f.etablie_le) && `établie le ${leDate(f.etablie_le)}`].filter(Boolean).join(' · '),
  })}

  ${bloc({
    n: 4, titre: 'Qualification interne', note: 'manuel opérationnel V5 (§36)',
    dedans: `
      <table>
        <thead><tr><th>Critère</th>${NIVEAUX.map(n =>
    `<th>${esc(courtNiveau(n))}<br>${n.points} pt${n.points > 1 ? 's' : ''}</th>`).join('')}</tr></thead>
        <tbody>${(f.cotes || []).map(c => `<tr><th>${esc(c.label)}</th>${c.valeurs.map((lbl, n) =>
    `<td class="${c.cote === n ? 'on' : ''}">${esc(lbl)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
      <p class="note">${esc(QUALIF_EXPERTISE_REGLE)}</p>`,
  })}

  ${pave([
    ['Niveau retenu', f.niveau],
    ['Points de charge', f.points],
    ['Tarif proposé HT', f.tarif ? eur(f.tarif) : ''],
    ['Visite proposée', leDate(f.date_visite)],
  ])}

  ${bloc({
    n: 5, titre: 'Contrôles avant attribution', clair: true,
    dedans: `<div>${pastilles(f.controles, { tous: FICHE_EXPERTISE.controles })}</div>`,
  })}

  ${bloc({
    n: 6, titre: 'Documents disponibles au dossier',
    dedans: `<div>${pastilles(f.documents, { tous: FICHE_EXPERTISE.documents })}</div>`,
  })}

  <div class="blanc"></div>
  ${piedFiche()}
</div>`;
  return pageFiche({ titre: `Fiche de mission Expertise — ${f.client}`, couleurs: C, corps });
}
