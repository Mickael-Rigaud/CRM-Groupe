// La fiche projet de BTP Expertise — un seul formulaire pour tout l'écran.
//
// ⚠ ELLE REMPLACE LES DEUX FICHES DÉCOUVERTE ET LE FORMULAIRE D'AFFAIRE.
// Avant le 25/09/2026 il y en avait trois : « Fiche découverte — Expertise »,
// « Fiche découverte — AMO », et le formulaire générique d'affaire. Les trois
// écrivaient dans la même table, avec trois présentations, trois vocabulaires
// et trois ensembles de champs — et seul le formulaire générique savait
// MODIFIER. Une mission créée par une fiche découverte se corrigeait donc dans
// un écran qui ne montrait ni sa cotation, ni son taux, ni ses honoraires.
//
// ⚠ LE MÉTIER SE CHOISIT DANS LE FORMULAIRE, à l'étape « Mission », et il
// commande les deux dernières étapes : la grille de qualification de
// l'expertise ou la matrice de complexité de l'AMO. C'est le même parcours,
// avec les outils du métier qu'on a désigné.
//
// ⚠ LES MATRICES SONT CELLES DES ÉCRANS EXPERTISE ET AMO, importées et non
// recopiées : `QUALIF_EXPERTISE`, `CRITERES_V5`, `tauxSuggere`,
// `honorairesAmo`. Une règle du manuel qui bouge doit bouger d'un seul endroit.
import { db } from '../data/db.js';
import { apporteursBtp } from './btp-apporteurs.js';
import { scope } from '../data/scope.js';
import { esc, eur, toast, openModal, closeModal, contactName } from '../ui.js';
import {
  CHANNELS, NIVEAUX_BTP, QUALIF_EXPERTISE,
  FICHE_EXPERTISE, FICHE_AMO, CRITERES_V5, MATRICE_AMO, coteBudget, coteDuree, coteLots,
  tauxSuggere, honorairesAmo, niveauSuggere, controleTaux, cleNiveau,
  tarifExpertise, TVA_TAUX, couleurMission, stagesDe,
  espacesDuBien, espacesDuLot, SANS_PIECES_PROPRES, resumeEspaces, GRAVITES, nombreLu,
  MOIS, anneesApparition, litApparition,
  motifsDeLEspace, DOCUMENTS_MISSION,
} from '../data/schema.js';
import { champsHonoraires, resultatsHonoraires, questionsComplexite } from './btp-amo.js';
import { planSvg, DESSINES } from '../data/btp-plan.js';
import { iconeTravaux } from '../data/icones-travaux.js';
import { DOC_CATEGORIES, docsOf } from '../documents.js';

const KEY = 'btp';
const CANAUX_COURANTS = ['Recommandation client', 'Ancien client', 'Téléphone / autre', 'Site internet direct', 'Prospection directe'];
const TYPES_BIEN = ['Maison', 'Appartement', 'Immeuble', 'Local pro', 'Autre'];
// ⚠ L'ORDRE DE L'OFFRE, PAS CELUI DE LA CHARGE. La prestation se choisit
// maintenant à la première étape, dans la liste telle que le client la voit :
// pré-achat, désordres, réception. `niveauxExpertiseParCharge()` existe pour la
// grille de qualification, qui ne vit plus dans ce formulaire.
const NIVEAUX_EXP = NIVEAUX_BTP.filter(n => n.mission === 'expertise');
const NIVEAUX_AMO = NIVEAUX_BTP.filter(n => n.mission === 'amo');

// L'étape qui DIT que le livrable est parti, par métier. Elle sert à dater le
// rapport sans le ressaisir : si l'affaire est passée par là, la date est celle
// du passage.
const ETAPE_LIVRABLE = { expertise: 'rapport_remis', amo: 'amo_reception' };

// ---- Les pièces nommées dans le message du client (09/12/2026) ----
// Des mots du langage courant vers les espaces du schéma. « Salle à manger »,
// « salon » et « pièce de vie » sont le séjour ; une chambre sans numéro est la
// première. Un mot qui ne désigne aucun espace du bien est ignoré.
const MOTS_DES_ESPACES = [
  [/\bfacade|\bpignon|\bcrepi|\bravalement/, ['Façade']],
  [/\btoit|\btuile|\bcouverture|\bcharpente|\bgouttiere/, ['Toiture']],
  [/\bsalle a manger|\bsalon\b|\bsejour|\bpiece (de vie|a vivre)|\bsalle de sejour/, ['Séjour']],
  [/\bchambre/, ['Chambre 1']],
  [/\bcuisine/, ['Cuisine']],
  [/\bsalle (de bain|d eau)|\bsalles de bain|\bdouche|\bbaignoire/, ['Salle de bains']],
  [/\bwc\b|\btoilettes?\b/, ['WC']],
  [/\bentree|\bcouloir|\bhall\b|\bdegagement/, ['Entrée / couloir']],
  [/\bescalier/, ['Escalier']],
  [/\bbuanderie|\bcellier/, ['Buanderie / cellier']],
  [/\bcombles?\b|\bgrenier/, ['Combles']],
  [/\bsous sol|\bcave\b|\bvide sanitaire/, ['Sous-sol / cave', 'Cave']],
  [/\bbalcon|\bterrasse|\bloggia/, ['Balcon / terrasse']],
  [/\bjardin|\bexterieur|\bmur de cloture|\bcloture|\ballee\b|\bpiscine/, ['Extérieur']],
  [/\bparties? communes?|\bcage d escalier/, ['Parties communes']],
];
const aplatir = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ');

// Les désordres que le message NOMME, dans les mots de la grille du schéma.
// ⚠ PAS DE « sol » : après aplatissement, « sous-sol » devient « sous sol ».
const MOTS_DES_DESORDRES = [
  [/\bfissur|\blezard/, 'Fissures'],
  [/\bhumidit|\bremontee|\bsalpetre/, 'Humidité / remontées capillaires'],
  [/\binfiltr|\bdegat des eaux/, 'Infiltration'],
  [/\bmoisi|\bcondensation|\bchampignon/, 'Condensation / moisissures'],
  [/\betancheit/, 'Étanchéité'],
  [/\bmalfacon|\bnon conformit/, 'Malfaçons / non-conformités'],
  [/\bplomberie|\bcanalisation|\bevacuation|\bfuite/, 'Plomberie / évacuation'],
  [/\belectri/, 'Électricité'],
  [/\bchauffage|\bchaudiere|\bradiateur/, 'Chauffage'],
  [/\bvmc\b|\bventilation/, 'Ventilation / VMC'],
  [/\bisolation/, 'Isolation / thermique'],
  [/\bplafond/, 'Plafonds'],
  [/\bcarrelage|\bparquet/, 'Sol / parquet / carrelage'],
  [/\bmenuiserie|\bfenetre|\bvolet/, 'Menuiseries'],
];
// La « demande » du site, traduite en désordre de la grille.
//
// ⚠ LES CLÉS SONT LES LIBELLÉS EXACTS DES CARTES DU FORMULAIRE, mot pour mot
// (11/12/2026). Elles portaient les anciens libellés — « Électricité »,
// « Plomberie » — et le site envoie « Contrôle installations électriques »,
// « Contrôle plomberie & réseaux » depuis la refonte des cartes : plus une
// seule ne tombait juste. Toute demande non traduite finit dans `inconnus`,
// donc sur « Non localisé » : le test d'Élodie du 11/12 annonçait « 2
// désordres dans 2 espaces » pour un seul désordre réel. **Avant de toucher
// une clé, relire `name="Demande"` dans site/contact/index.html du dépôt
// BTP-Expertise** : c'est la seule liste qui fait foi.
//
// Les anciens libellés restent en dessous : des fiches enregistrées les
// portent, et une reprise doit encore savoir les lire.
const DESORDRE_DE_LA_DEMANDE = {
  'Fissures': 'Fissures',
  'Humidité / infiltration': 'Humidité / remontées capillaires',
  'Malfaçons / non-conformités': 'Malfaçons / non-conformités',
  'Contrôle plomberie & réseaux': 'Plomberie / évacuation',
  'Contrôle installations électriques': 'Électricité',
  // anciens libellés du site
  'Humidité': 'Humidité / remontées capillaires',
  'Malfaçons': 'Malfaçons / non-conformités',
  'Plomberie': 'Plomberie / évacuation',
  'Électricité': 'Électricité',
};
// ⚠ CE QUI N'EST PAS UN DÉSORDRE ET NE DOIT PAS ENTRER DANS LE SCHÉMA DU BIEN
// (11/12/2026, Élodie) : « pré-achat et réception de travaux ne sont pas des
// désordres mais une autre expertise ». Ils commandent la prestation, par
// `niveauDuSite` ; les poser aussi en désordre faisait compter un désordre de
// plus que ce que le client a signalé. « Litige travaux » reste, lui : c'est
// un désordre, et il peut être localisé.
const PAS_UN_DESORDRE = [/\bachat\b/, /\breception\b/];
const HUMIDES = ['Humidité / remontées capillaires', 'Infiltration', 'Condensation / moisissures'];

// ⚠ LA PRESTATION SE DÉDUIT DE LA DEMANDE DU SITE (09/12/2026, Élodie) :
// pré-achat → Expertise pré-achat, réception de travaux → Assistance à
// réception, « Autre » → rien, tout le reste → Expertise désordres &
// malfaçons. Seulement pour une demande venue du site, et seulement tant
// qu'aucune prestation n'a été choisie.
export function niveauDuSite(f = {}) {
  if (!/btpexpertise/i.test(f.origine || '') || f.type_mission === 'amo') return null;
  const t = aplatir(f.problematique);
  if (!t.trim() || /\bautre\b/.test(t)) return null;
  if (/achat/.test(t)) return 'exp_preachat';
  if (/reception/.test(t)) return 'exp_reception';
  return 'exp_desordres';
}

export function placerDepuisLeMessage(message, demandes = [], voulus = []) {
  const texte = ` ${aplatir(message)} `;
  // ⚠ LES MOTS DU MESSAGE PRIMENT SUR LA DEMANDE (09/12/2026) : « Humidité /
  // infiltration » arrive comme « Humidité », qui n'est pas un motif de la
  // grille — il finissait seul dans « Non localisé », alors que le client
  // écrivait « infiltration et moisissures dans ma salle de bain ».
  const nommes = MOTS_DES_DESORDRES.filter(([re]) => re.test(texte)).map(([, m]) => m);
  const traduits = demandes.map(m => DESORDRE_DE_LA_DEMANDE[m] || null);
  const motifs = [...new Set([
    ...nommes,
    ...traduits.filter(m => m && !(HUMIDES.includes(m) && nommes.some(n => HUMIDES.includes(n)))),
  ])];
  // Ce que la grille ne connaît pas et qui reste un désordre (« Litige
  // travaux », « Autre ») garde l'ancienne place, sur « Non localisé ».
  const inconnus = demandes.filter((m, i) => !traduits[i]
    && !PAS_UN_DESORDRE.some(re => re.test(aplatir(m))));
  const noms = new Set(voulus.map(e => e.nom));
  const cibles = [];
  const ajouts = [];
  for (const [motif, candidats] of MOTS_DES_ESPACES) {
    if (!motif.test(texte)) continue;
    const nom = candidats.find(n => noms.has(n)) || null;
    let e = nom ? voulus.find(x => x.nom === nom) : null;
    // Une chambre citée alors que le nombre de pièces n'est pas encore saisi :
    // on la pose, marquée comme ajoutée — elle retrouvera sa place quand le
    // nombre de pièces la fera apparaître d'elle-même.
    if (!e && candidats[0] === 'Chambre 1') {
      e = { nom: 'Chambre 1', groupe: 'principal', ajoute: true, desordres: [], gravite: '', note: '' };
      ajouts.push(e);
    }
    if (e && !cibles.includes(e)) cibles.push(e);
  }
  const places = new Set();
  for (const e of cibles) {
    const possibles = motifsDeLEspace(e.nom);
    const ici = motifs.filter(m => possibles.includes(m));
    if (!ici.length) continue;
    e.desordres = [...new Set([...(e.desordres || []), ...ici])];
    ici.forEach(m => places.add(m));
  }
  return { ajouts, restants: [...motifs.filter(m => !places.has(m)), ...inconnus] };
}

export function ficheProjet(existing = null, presets = {}, apres = null, onClose = null) {
  // ⚠ Seuls les membres de BTP Expertise portent une mission BTP. Le porteur
  // actuel est rajouté s'il n'en est plus : sans ça, corriger une adresse le
  // retirerait de l'affaire au passage.
  const users = scope.users().filter(u => (u.activities || []).includes(KEY));
  if (existing?.owner_id && !users.some(u => u.id === existing.owner_id)) {
    const p = db.byId('profiles', existing.owner_id); if (p) users.push(p);
  }

  const f = { ...(existing?.fields || {}), ...(presets.fields || {}) };
  const d = f.decouverte || {};
  const contact = existing?.contact_id ? db.byId('contacts', existing.contact_id)
    : presets.contact_id ? db.byId('contacts', presets.contact_id) : null;
  const mission0 = f.type_mission === 'amo' ? 'amo' : 'expertise';
  const etapesDe = (m) => stagesDe(KEY, m);

  // ⚠ LA DATE DE VISITE VIENT DE GOOGLE AGENDA. `agenda_events` est le reflet
  // du calendrier ; le rapprochement se fait par le NOM du client, faute
  // d'identifiant d'affaire côté Google. Le champ reste saisissable : l'agenda
  // peut n'avoir rien à dire, et une visite se cale parfois avant d'être posée.
  const rdvAgenda = () => {
    const nom = contact ? contactName(contact) : '';
    const cherche = String(nom).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    if (cherche.length < 3) return null;
    return db.t('agenda_events')
      .filter(e => e.activity === KEY && e.title
        && String(e.title).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(cherche))
      .sort((a, b) => String(b.day || '').localeCompare(String(a.day || '')))[0] || null;
  };
  const agenda = rdvAgenda();

  // La date du livrable, lue dans l'historique des étapes.
  const dateLivrable = (m) => {
    const cle = ETAPE_LIVRABLE[m];
    const passage = (existing?.stage_history || []).find(h => h.stage === cle);
    return passage ? String(passage.at).slice(0, 10) : '';
  };

  const v = {
    pas: 1,
    mission: mission0,
    contact_id: contact?.id || '',
    nom: contact?.last_name || d.client || '',
    prenom: contact?.first_name || '',
    telephone: contact?.phone || d.telephone || '',
    email: contact?.email || d.email || '',
    cl_adresse: contact?.address || '',
    cl_cp: contact?.postal_code || '',
    // La ville du client reprend celle du bien tant que la fiche contact n'a
    // aucune adresse (09/12/2026, Élodie : « je veux la retrouver en double »).
    cl_ville: contact?.city || (!contact?.address ? f.ville || '' : ''),
    profil: d.profil || f.contexte || '',
    canal: existing?.channel || presets.channel || 'Recommandation client',
    // L'apporteur nommé (15/12/2026) : une organisation « Partenaire » de BTP,
    // celle de la base des apporteurs. Il ne se choisit qu'avec l'origine
    // « Partenaire / apporteur ».
    apporteur_id: existing?.referrer_org_id || presets.referrer_org_id || '',

    type_bien: f.type_bien || '',
    annee: d.annee || '', surface: d.surface || '', pieces: d.pieces || '',
    occupation: d.occupation || '',
    adresse: f.adresse || '', code_postal: f.code_postal || '', ville: f.ville || '',
    date_visite: f.date_visite || agenda?.day || '',
    date_rapport: f.date_rapport || dateLivrable(mission0),

    // expertise
    motifs: d.motifs || (f.problematique ? String(f.problematique).split(', ') : []),
    description: d.description || f.detail || '',
    apparition: d.apparition || '', evolution: d.evolution || '',
    // ⚠ « Sinistre déclaré » EST PASSÉ DE TEXTE LIBRE À Oui/Non (30/09/2026),
    // et « procédure » de texte libre à une liste de cases. Les valeurs déjà
    // saisies ne rentrent dans ni l'un ni l'autre : elles restent dans `v` et
    // l'écran les MONTRE sous le champ. Les convertir au jugé réécrirait ce que
    // quelqu'un a constaté au téléphone.
    sinistre: ['Oui', 'Non'].includes(d.sinistre) ? d.sinistre : '',
    sinistre_libre: ['Oui', 'Non'].includes(d.sinistre) ? '' : (d.sinistre || ''),
    sinistre_aupres: d.sinistre_aupres || '',
    procedure: Array.isArray(d.procedure) ? d.procedure
      : (FICHE_EXPERTISE.procedures.includes(d.procedure) ? [d.procedure] : []),
    procedure_libre: Array.isArray(d.procedure) || FICHE_EXPERTISE.procedures.includes(d.procedure)
      ? '' : (d.procedure || ''),
    butoir: d.butoir || '', securite: d.securite || '',
    documents: d.documents || [], controles: d.controles || [],
    // ⚠ LE SCHÉMA REPREND LES MOTIFS DÉJÀ ENREGISTRÉS PLUTÔT QUE DE LES
    // JETER (29/09/2026). Avant lui, les désordres étaient une liste à plat sur
    // l'affaire, sans endroit ; repartir d'un schéma vierge aurait effacé en
    // silence ce qui avait été saisi sur toutes les missions en cours. Ils
    // atterrissent dans un espace « Non localisé », qui DIT que l'information
    // manque au lieu de l'inventer à un endroit plausible.
    espaces: d.espaces || null,
    // ⚠ DEUX NIVEAUX, ET SEULEMENT POUR L'IMMEUBLE (08/12/2026, Élodie :
    // « si l'on sélectionne immeuble je voudrais que l'on puisse sélectionner un
    // appartement et après avoir le plan de l'appartement »). Un immeuble n'a
    // pas de pièces à lui : il a une façade, une toiture, des parties communes,
    // et des LOTS qui en ont chacun les leurs. Ils arrivent UN PAR UN, au fil
    // de la visite, chacun nommé par l'expert (« 3e gauche », « Lot 12 ») :
    // numéroter d'avance aurait demandé un plan de copropriété qu'on n'a pas.
    //
    // ⚠ `v.espaces` RESTE UNE LISTE À PLAT, chaque espace portant `lot` :
    // l'imbriquer aurait cassé d'un coup `compteEspaces`, `motifsDesEspaces`,
    // `resumeEspaces`, le tarif, la fiche imprimée et toutes les fiches
    // enregistrées. Le niveau n'est qu'un FILTRE à l'affichage.
    lots: Array.isArray(d.lots) ? d.lots : [],
    // ⚠ UNE LISTE D'APPARTEMENTS OUVERTS, DANS L'ORDRE DES CLICS, et le plan
    // de l'immeuble RESTE AU-DESSUS (08/12/2026, Élodie : « quand on fait
    // + appartement je veux que ça apparaisse en dessous de l'immeuble »).
    // C'est la même règle que `espacesOuverts` le matin même : ce qu'on ouvre se
    // POSE SOUS, il ne remplace pas ce qu'on regardait.
    lotsOuverts: [],
    // ⚠ UNE LISTE D'ESPACES OUVERTS, PAS UN SEUL (08/12/2026, Élodie :
    // « quand on sélectionne une autre partie de la maison, je veux que ça
    // s'affiche en dessous du désordre juste avant comme une liste »).
    // L'ORDRE EST CELUI DES CLICS : le nouveau panneau se pose EN FIN de liste,
    // pas à la place du précédent.
    espacesOuverts: [],
    // ⚠ LE NOM DU DÉSORDRE OUVERT, PAR ESPACE : les motifs se cochent et se
    // décochent, un indice désignerait le voisin au premier décochage. `null`
    // veut dire « aucun déplié dans cet espace », et c'est un ÉTAT, pas une
    // absence : sans cette distinction, refermer la première fiche la rouvrait.
    desordresOuverts: {},
    // Ce qui est tapé dans le champ libre d'un espace ajouté à la main, par
    // espace : il survit au redessin que provoque le clic sur une autre zone.
    dzLibre: {},
    // ⚠ LES FICHIERS ATTENDENT L'ENREGISTREMENT, TOUJOURS, même sur une affaire
    // qui existe déjà. Les téléverser au dépôt donnerait deux comportements
    // selon qu'on crée ou qu'on modifie, et laisserait des fichiers rattachés à
    // une affaire qu'on finit par annuler. Une affaire neuve n'a de toute façon
    // pas encore d'identifiant auquel les rattacher.
    fichiers: [],
    cotes: d.cotesBrutes || {},
    niveau: cleNiveau(f.niveau) || (existing && !d.niveau ? niveauDuSite(f) : null) || null,
    tarif: existing?.amount ?? '',
    // ⚠ LES CRITÈRES DE LA GRILLE TARIFAIRE V2 (02/10/2026). Trois d'entre eux
    // n'existaient pas : la distance, l'analyse documentaire et le montant des
    // travaux à réceptionner. Le quatrième — le nombre de désordres — se DÉDUIT
    // du schéma de repérage, et ne se saisit que pour s'en écarter.
    distance_km: f.distance_km ?? d.distance_km ?? '',
    analyse_doc: f.analyse_doc ?? d.analyse_doc ?? false,
    travaux_montant: f.travaux_montant ?? d.travaux_montant ?? '',
    nb_desordres: f.nb_desordres ?? d.nb_desordres ?? '',

    // AMO
    travaux: d.travaux || [], budget_ht: f.montant_travaux ?? d.budget_ht ?? '',
    budget_max: d.budget_max || '', date_debut: d.date_debut || '', date_fin: d.date_fin || '',
    avancement: d.avancement || [], besoins: d.besoins || [], risques: d.risques || [],
    cotesAmo: d.cotesAmo || { budget: null, lots: null, duree: null, intensite: null, contraintes: null },
    taux_final: f.taux_amo ?? null, motif: d.motif || '',

    stage: existing?.stage || etapesDe(mission0)[0].key,
    owner_id: existing?.owner_id || presets.owner_id || scope.user.id,
  };

  // Les deux dernieres ne sont emises que si le metier les porte : une
  // variable posee a vide serait INVALIDE et emporterait le repli de la regle.
  const teinte = () => {
    const C = couleurMission(v.mission);
    return `--m:${C.couleur};--m-clair:${C.clair};--m-encre:${C.encre}`
      + (C.fondHaut ? `;--m-fond-haut:${C.fondHaut};--m-fond-bas:${C.fondBas}` : '');
  };

  const m = openModal(existing ? 'Fiche projet' : 'Nouvelle fiche projet', '<div id="fp-corps"></div>', { wide: true, onClose });
  // ⚠ LA FENÊTRE PERD SON EN-TÊTE, le titre passe DANS le bandeau (08/12/2026,
  // maquette E validée par Élodie). `openModal` est partagé par une quarantaine
  // d'écrans : on ne lui enlève pas sa barre de titre, on la masque pour cette
  // fiche-là. La croix de fermeture est reposée dans le bandeau — `[data-close]`
  // est écouté sur le fond, elle marche d'où qu'elle vienne.
  m.classList.add('fp-modale');
  const corps = m.querySelector('#fp-corps');

  // ---------------------------------------------------------------- le calcul
  // ⚠ PLUS DE NIVEAU DEVINÉ : la prestation est CHOISIE à l'étape Mission
  // (29/09/2026). La grille de qualification proposait un niveau à partir de
  // six critères de complexité ; elle répondait à « quelle lourdeur » quand la
  // vraie question est « quelle prestation ». Elle reste consultable sur
  // l'écran Expertise, où elle est à sa place.
  const niveauExp = () => NIVEAUX_EXP.find(n => n.key === cleNiveau(v.niveau)) || null;

  const autoAmo = {
    budget: () => coteBudget(v.budget_ht),
    lots: () => coteLots(v.travaux.length),
    duree: () => coteDuree(v.date_debut, v.date_fin),
    intensite: () => null, contraintes: () => null,
  };
  const coteAmo = (cle) => (v.cotesAmo[cle] ?? autoAmo[cle]());
  const scoreAmo = () => CRITERES_V5.reduce((t, c) => t + (coteAmo(c.key) ?? 0), 0);
  const cotesFaitesAmo = () => CRITERES_V5.filter(c => coteAmo(c.key) !== null).length;
  const tauxSug = () => tauxSuggere(scoreAmo()).taux;
  const tauxRetenu = () => (v.taux_final ?? tauxSug());
  // ⚠ PAS DE NIVEAU PAR DEFAUT SUR UN FORMULAIRE VIERGE : sans cotation, le
  // niveau suggere serait le plus leger, affiche comme retenu et ENREGISTRE
  // comme tel. Un niveau que personne n'a choisi vaut moins que pas de niveau.
  const niveauAmo = () => NIVEAUX_AMO.find(n => n.key === v.niveau)
    || (cotesFaitesAmo() ? niveauSuggere(scoreAmo()) : null);
  const niveauRetenu = () => (v.mission === 'amo' ? niveauAmo() : niveauExp());
  // ⚠ `honorairesAmo` rend { ht, tva, ttc } : c'est `ht` qu'on garde, parce que
  // `amount` d'une affaire BTP est un montant HT (voir `amountLabel`). Ecrire
  // `.honoraires` — qui n'existe pas — posait `undefined` sans rien casser :
  // l'affaire s'enregistrait, simplement sans montant.
  // ⚠ LE MONTANT SAISI L'EMPORTE SUR LA GRILLE, jamais l'inverse : la grille
  // propose, l'humain tranche. Laissé vide, on retient le HT qui découle du
  // tarif de la prestation — sinon une expertise partirait sans montant alors
  // que son prix est affiché juste au-dessus.
  // ⚠ LE NOMBRE DE DÉSORDRES SE DÉDUIT DU SCHÉMA DE REPÉRAGE, il ne se
  // redemande pas : les désordres sont déjà pointés espace par espace à
  // l'étape D, et les ressaisir ouvrirait deux comptes qui divergeraient. Une
  // valeur tapée à la main l'emporte quand même — on peut vouloir ne retenir
  // que les désordres à expertiser, et non tout ce qui a été évoqué au
  // téléphone.
  const nbDesordres = () => {
    const saisi = nombreLu(v.nb_desordres);
    if (saisi != null) return saisi;
    const n = compteEspaces().desordres;
    return n > 0 ? n : null;
  };

  const argsTarif = () => ({
    prestation: v.niveau, surface: v.surface,
    distanceKm: v.distance_km, analyseDoc: v.analyse_doc,
    typeBien: v.type_bien, travaux: v.travaux_montant, desordres: nbDesordres(),
  });

  // L'apporteur n'est gardé qu'avec l'origine « Partenaire / apporteur » :
  // changer d'origine le retire, sinon l'affaire compterait chez lui en silence.
  const apporteurRetenu = () => (v.canal === 'Partenaire / apporteur' && v.apporteur_id) ? v.apporteur_id : null;
  const montant = () => {
    if (v.mission === 'amo') return honorairesAmo(v.budget_ht, tauxRetenu()).ht || null;
    const saisi = Number(v.tarif);
    if (saisi) return saisi;
    // ⚠ « SUR DEVIS » N'EST PAS UN PRIX, ET UN TOTAL INCOMPLET NON PLUS. Dans
    // les deux cas `ht` est nul et l'affaire part SANS montant plutôt qu'avec
    // un chiffre inventé — c'est le champ de saisie, rouvert par le bloc
    // tarif, qui tranche alors.
    return tarifExpertise(argsTarif())?.ht || null;
  };

  const nomComplet = () => [v.prenom, v.nom].filter(Boolean).join(' ').trim();

  // ------------------------------------------------------------- les briques
  // ⚠ L'ORDRE A CHANGÉ LE 29/09/2026, demandé pour l'expertise :
  // Mission → Le désordre & tarif → Identification. On qualifie d'abord, on
  // prend les coordonnées à la fin.
  //
  // ⚠ MISSION EST FORCÉMENT LA PREMIÈRE ÉTAPE, ET CE N'EST PAS UN CHOIX DE
  // PRÉSENTATION : c'est là qu'on choisit le métier, et le métier commande la
  // suite du parcours. Mettre l'identification devant obligerait à afficher un
  // premier écran avant de savoir lequel des deux déroulés on suit.
  //
  // ⚠ L'AMO SUIT LE MÊME MOUVEMENT, par conséquence : son identification passe
  // en dernier elle aussi. Mickael n'a parlé que de l'expertise, mais laisser
  // l'identification en tête côté AMO aurait demandé deux premiers écrans
  // différents pour un choix qui n'est pas encore fait.
  //
  // ⚠ ON RAISONNE EN NOMS D'ÉCRAN, PLUS EN NUMÉROS : le numéro 3 désigne
  // l'identification en expertise et la cotation en AMO. Un `v.pas === 3` dans
  // `lier()` aurait branché les champs du mauvais écran.
  const ECRANS = () => (v.mission === 'amo'
    ? ['mission', 'amo-fond', 'amo-cote', 'identification']
    : ['mission', 'desordre', 'identification']);
  const TITRES = () => ({
    mission: 'Mission',
    // ⚠ L'ÉTAPE CHANGE DE NOM AVEC LA PRESTATION : annoncer « le désordre » sur
    // un pré-achat promet une rubrique qui ne s'affiche plus.
    //
    // ⚠ ELLE SUIT LA PRESTATION, PAS L'AFFICHAGE DU SCHÉMA : un pré-achat dont
    // le repérage a été rouvert aurait annoncé « Le désordre & tarif » au-dessus
    // d'une rubrique intitulée « La demande du client » — deux noms pour le
    // même écran.
    desordre: sansSchema() ? 'Le bien & tarif' : 'Le désordre & tarif',
    'amo-fond': 'Travaux et besoin',
    'amo-cote': 'Complexité et honoraires',
    identification: 'Identification',
  });
  const nomEcran = () => ECRANS()[v.pas - 1] || 'mission';
  const PAS = () => ECRANS().map((n, i) => [TITRES()[n], i + 1]);

  // ⚠ LA PRESTATION SE RELIT, ELLE NE SE RECOPIE PAS. Le même couple
  // libellé/tarif est affiché à deux endroits qui ne défilent pas ensemble — le
  // bandeau en haut, la barre en bas — et deux lectures séparées de `v.niveau`
  // auraient fini par se contredire.
  //
  // ⚠ `NIVEAUX_BTP` ET NON `NIVEAUX_EXP` : côté AMO le niveau se choisit à
  // l'étape « Complexité et honoraires », donc il est souvent vide ICI mais
  // rempli quand on revient sur l'étape Mission. Chercher dans la seule liste
  // des expertises aurait rendu `null` sur une AMO déjà cotée.
  const laPrestation = () => NIVEAUX_BTP.find(n => n.key === cleNiveau(v.niveau)) || null;
  // Les honoraires d'AMO ne sont pas un plancher en euros : c'est un pourcentage
  // des travaux, le même pour les trois niveaux. Il est lu dans la grille.
  const tarifAffiche = () => {
    const p = laPrestation();
    if (p) return p.tarif;
    return v.mission === 'amo' ? NIVEAUX_AMO[0].tarif : '—';
  };

  // ---- le bandeau : titre, étapes, et ce qui est déjà choisi ----
  // 08/12/2026, Élodie : « quelque chose de plus moderne et dynamique ». Quatre
  // présentations proposées, une cinquième retenue (E) : le bandeau dégradé de
  // l'espace RGD, PLUS le récapitulatif vivant qui était le seul avantage du
  // rail de la proposition A.
  //
  // ⚠ LES TUILES NE SONT PAS DÉCORATIVES : métier, prestation et tarif sont les
  // trois choses qu'on vérifie du coin de l'œil pendant la saisie. Et comme le
  // bandeau défile avec la fenêtre, elles sont REPRISES dans la barre du bas,
  // qui ne défile pas — c'est ce que la maquette E montrait.
  //
  // ⚠ LES ÉTAPES RESTENT CLIQUABLES DANS LES DEUX SENS (`data-pas`, écouté par
  // `lier`). Elles sont devenues des `<button>` : la frise était faite de
  // `<div>`, inatteignables au clavier.
  // ⚠ PLUS DE TUILES DANS LE BANDEAU (15/12/2026, Élodie). Métier, prestation
  // et tarif y étaient écrits une seconde fois : la barre du bas porte déjà le
  // même récapitulatif, et elle, ne s'en va pas quand on descend.

  // ⚠ LA SYNTHÈSE SE REDESSINE SEULE, SANS TOUCHER AU RESTE (`majRecap`) : un
  // `dessine()` à chaque frappe aurait remplacé le champ en cours de saisie, et
  // le curseur serait reparti au début à chaque lettre de « 95 m² ».
  const synthese = () => {
    const amo = v.mission === 'amo';
    const p = laPrestation();
    // Le bien se résume avec ce qui est SAISI : un séparateur devant un champ
    // vide se lit comme une donnée manquante alors que rien n'a été demandé.
    const bien = [v.type_bien, v.surface, v.pieces ? `${v.pieces} p.` : ''].filter(Boolean).join(' · ');
    return `
      <div class="fp-barre-sy"><span>Métier</span><b>${amo ? 'AMO' : 'Expertise'}</b></div>
      <div class="fp-barre-sy est-presta"><span>Prestation</span><b>${p ? esc(p.label) : '—'}</b></div>
      <div class="fp-barre-sy est-bien"><span>Bien</span><b>${bien ? esc(bien) : '—'}</b></div>
      <div class="fp-barre-sy est-tarif"><span>${amo ? 'Honoraires' : 'Tarif plancher'}</span>
        <b>${esc(tarifAffiche())}</b></div>`;
  };

  const majRecap = () => {
    const s = corps.querySelector('.fp-barre-synthese'); if (s) s.innerHTML = synthese();
  };

  const bandeau = () => {
    return `
    <div class="fp-bandeau" style="${teinte()}">
      <button type="button" class="fp-fermer" data-close aria-label="Fermer">✕</button>
      <div class="fp-bandeau-haut">
        <div class="fp-bandeau-nom">
          <span>BTP Expertise</span>
          <h2>${existing ? 'Fiche projet' : 'Nouvelle fiche projet'}</h2>
        </div>
        <div class="fp-pas">
          ${PAS().map(([lbl, n]) => `
            <button type="button" class="fp-pas-item ${v.pas === n ? 'on' : ''} ${v.pas > n ? 'fait' : ''}" data-pas="${n}">
              <span class="fp-pas-num">${v.pas > n ? '✓' : n}</span>${esc(lbl)}
            </button>`).join('')}
        </div>
      </div>
    </div>`;
  };

  const chips = (cle, liste) => `<div class="fa-chips" data-chips="${cle}">${liste.map(x => `
    <button type="button" class="fa-chip ${v[cle].includes(x) ? 'on' : ''}" data-val="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
  // La meme pastille, avec sa vignette. 11/12/2026, Elodie : « je voudrais des
  // icones pour ramener un peu de dynamisme ».
  //
  // ⚠ MEMES ATTRIBUTS QUE `chips` -- `data-chips`, `data-val`, `.fa-chip.on`.
  // C'est `lier` qui branche les pastilles, en les cherchant par ces noms la :
  // une pastille illustree qui aurait pris d'autres attributs aurait ete muette.
  //
  // ⚠ LE LIBELLE EST DANS UN `span`, et le dessin a cote. Sans lui, un libelle
  // sur deux lignes revenait se glisser sous la vignette au lieu de s'aligner.
  const chipsIllustrees = (cle, liste) => `<div class="fa-chips est-illustree" data-chips="${cle}">${liste.map(x => `
    <button type="button" class="fa-chip ${v[cle].includes(x) ? 'on' : ''}" data-val="${esc(x)}"
      >${iconeTravaux(x)}<span>${esc(x)}</span></button>`).join('')}</div>`;

  // ⚠ `horsListe` FAIT SURVIVRE UNE VALEUR QUE LA LISTE NE PROPOSE PLUS, et le
  // cas est réel : deux affaires portent « Particulier », venu du formulaire
  // générique d'avant la fiche projet, qui n'a jamais figuré dans les profils.
  // Sans ce rattrapage, aucune pastille n'est allumée en rouvrant la fiche — on
  // croit le champ vide, et le premier enregistrement le rend vrai. Elle est
  // ajoutée en bout de liste, COCHÉE, en trait discontinu : même remède que les
  // budgets hors tranches de la fiche client RGD.
  const chipsUn = (cle, liste, horsListe = false) => {
    const valeur = v[cle];
    const tout = horsListe && valeur && !liste.includes(valeur) ? [...liste, valeur] : liste;
    return `<div class="fa-chips" data-chips-un="${cle}">${tout.map(x => `
      <button type="button" class="fa-chip ${valeur === x ? 'on' : ''}${liste.includes(x) ? '' : ' est-hors-liste'}"
        data-val="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
  };
  const champ = (id, label, valeur, attrs = '', plein = false) =>
    `<label class="mail-champ ${plein ? 'plein' : ''}"><span>${esc(label)}</span><input id="${id}" value="${esc(valeur ?? '')}" ${attrs}></label>`;

  // ⚠ UNE ADRESSE TIENT SUR UNE SEULE LIGNE : rue, code postal, ville (demande
  // du 25/09/2026). `mf-adresse` donne à la rue la place de deux champs, pour
  // que le code postal n'ait pas la même largeur qu'une rue.
  const adresse = (prefixe, titre, rue, cp, ville) => `
    <div class="mf-adresse">
      ${champ(prefixe + '-rue', titre, rue, 'placeholder="14 avenue des Platanes"')}
      ${champ(prefixe + '-cp', 'Code postal', cp, 'placeholder="06000" inputmode="numeric"')}
      ${champ(prefixe + '-ville', 'Ville', ville, 'placeholder="Nice"')}
    </div>`;

  // ⚠ LES INTITULÉS DES BOUTONS VIENNENT DU PARCOURS, ils ne sont plus écrits
  // dans chaque écran : l'ordre change d'un métier à l'autre, et deux libellés
  // recopiés finissent par annoncer une étape qui n'est pas la suivante.
  // ⚠ ELLE PORTE LE RÉCAPITULATIF ET NE DÉFILE PAS (`position: sticky`). C'est
  // la raison d'être de la maquette E : le bandeau du haut dit la même chose,
  // mais il s'en va dès qu'on descend dans le formulaire.
  //
  // ⚠ LES MÊMES IDENTIFIANTS QUE LA BARRE D'AVANT — `fp-retour`, `fp-suite`,
  // `fp-creer`, `fp-enregistrer`, `[data-close]` — parce que `lier` et
  // `enregistrer` les cherchent par leur nom. Repeindre une barre ne doit pas
  // débrancher ses boutons.
  const barre = () => {
    const liste = PAS();
    const i = v.pas - 1;
    // ⚠ SUR « Travaux et besoin », LES DEUX BOUTONS AVANCENT LA QUESTION tant
    // qu'il en reste une. Ils gardent leurs identifiants et leur place : la
    // maquette validee portait sa propre paire de boutons dans la carte, mais
    // l'ecran ne fait plus que 460 px et cette barre-ci s'arrete juste dessous
    // -- deux « suivant » a dix pixels l'un de l'autre, c'etait le contraire de
    // ce qui etait demande. SEULE DEVIATION A LA MAQUETTE, annoncee comme telle.
    const quest = nomEcran() === 'amo-fond' ? QUESTIONS_AMO : null;
    const gauche = quest && sousPas > 0 ? quest[sousPas - 1].court
      : i > 0 ? liste[i - 1][0] : null;
    const droite = quest && sousPas < quest.length - 1 ? quest[sousPas + 1].court
      : i < liste.length - 1 ? liste[i + 1][0] : null;
    return `
    <div class="fp-barre" style="${teinte()}">
      <div class="fp-barre-synthese">${synthese()}</div>
      <div class="fp-barre-boutons">
        ${gauche ? `<button type="button" class="btn ghost" id="fp-retour">← ${esc(gauche)}</button>` : ''}
        <button type="button" class="btn ghost" data-close>Annuler</button>
        ${existing ? '<button type="button" class="btn ghost" id="fp-enregistrer">Enregistrer</button>' : ''}
        ${droite
          ? `<button type="button" class="btn" id="fp-suite">${esc(droite)} →</button>`
          : `<button type="button" class="btn" id="fp-creer">${existing ? 'Enregistrer et fermer' : 'Créer la mission'}</button>`}
      </div>
    </div>`;
  };

  // ------------------------------------------------------------ 1. la mission
  // ⚠ LE CHOIX SE FAIT EN DEUX TEMPS CÔTÉ EXPERTISE, EN UN SEUL CÔTÉ AMO
  // (29/09/2026). Le METIER se choisit ici pour les deux ; la PRESTATION ne se
  // choisit ici que pour l'expertise.
  //
  // ⚠ CE N'EST PAS UNE ASYMÉTRIE GRATUITE : les trois expertises sont des
  // missions de NATURE différente, que seul l'humain peut trancher et dont
  // dépend le tarif de l'écran suivant. Les trois niveaux d'AMO sont des
  // DEGRÉS DE CHARGE, et ils ont déjà leur place à l'étape « Complexité et
  // honoraires », où la matrice les propose à partir du budget, des lots et de
  // la durée. Les poser ici aussi aurait fait DEUX ENDROITS POUR UNE MÊME
  // DÉCISION, et le premier aurait fait choisir un degré de charge avant de
  // connaître ce qui le détermine.
  const PRESTATIONS = () => NIVEAUX_EXP;

  // ⚠ « RAPPORT ENVOYÉ LE » A QUITTÉ CET ÉCRAN LE 29/09/2026, ET LA DONNÉE
  // RESTE : `v.date_rapport` est toujours initialisé depuis `dateLivrable()` et
  // toujours enregistré dans `fields.date_rapport`. Le champ demandait, sur le
  // premier écran d'une mission qui commence, la date d'un livrable qui n'est
  // pas écrit — et il se remplit tout seul au passage à l'étape
  // (`ETAPE_LIVRABLE`), ce que son propre texte d'aide disait.
  // ⚠ NE PAS EN CONCLURE QUE `dateLivrable` OU `ETAPE_LIVRABLE` SONT MORTS :
  // les deux servent encore, à l'initialisation de `v` juste au-dessus.
  // ⚠ CONSÉQUENCE À CONNAÎTRE : la date ne se CORRIGE plus à la main nulle
  // part. Elle reste affichée sur la fiche d'affaire (`act.fields`, rubrique
  // « mission ») et se déduit de `stage_history` à chaque ouverture du
  // formulaire ; c'est le passage à l'étape qui la pose, pas une saisie.
  const ecranMission = () => {
    const etapes = etapesDe(v.mission);
    const choisi = cleNiveau(v.niveau);
    return `
    <div class="fp-carte">
    <div class="mf-bloc-titre">A. Type de mission</div>
    <div class="mf-seg mf-seg-large" style="${teinte()}">
      <button type="button" class="${v.mission === 'expertise' ? 'on' : ''}" data-metier="expertise">Expertise</button>
      <button type="button" class="${v.mission === 'amo' ? 'on' : ''}" data-metier="amo">AMO / accompagnement</button>
    </div>
    <p class="mf-aide">${v.mission === 'amo'
      ? 'Accompagnement du maître d’ouvrage : les honoraires sont un pourcentage des travaux, et le niveau de mission se définit à l’étape « Complexité et honoraires ».'
      : 'Expertise technique : le tarif part du plancher de la prestation choisie.'}</p>

    ${v.mission === 'amo' ? '' : `
      <div class="mf-sous-titre">Quelle expertise ?</div>
      <div class="mf-niveaux" style="${teinte()}">
        ${PRESTATIONS().map(n => `
          <button type="button" class="mf-niveau ${n.key === choisi ? 'on' : ''}" data-choix="${esc(n.key)}">
            <span class="mf-niveau-pts">${esc(n.tarif)}</span>
            <b>${esc(n.label)}</b>
            <span class="mf-niveau-txt">${esc(n.contenu)}</span>
          </button>`).join('')}
      </div>
      ${choisi ? '' : '<p class="mf-aide attention">Choisissez la prestation : c’est elle qui commande le tarif.</p>'}`}

    </div>

    <div class="fp-carte">
    <div class="mf-bloc-titre">B. Le bien</div>
    <div class="mf-grille mf-grille-serree">
      <label class="mail-champ"><span>Type de bien</span>
        <select id="fp-type"><option value="">—</option>${TYPES_BIEN.map(t => `<option ${t === v.type_bien ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
      ${champ('fp-annee', 'Année de construction', v.annee, 'placeholder="1972"')}
      ${champ('fp-surface', 'Surface approximative', v.surface, 'placeholder="95 m²"')}
      ${/* ⚠ PAS DE NOMBRE DE PIÈCES POUR UN IMMEUBLE : il se saisit dans CHAQUE
            appartement (08/12/2026). Un seul nombre ici aurait dû vouloir dire
            soit un appartement type, soit le total du bâtiment, et les deux
            auraient donné un schéma faux. */ ''}
      ${SANS_PIECES_PROPRES.includes(v.type_bien) ? ''
        : champ('fp-pieces', 'Nombre de pièces', v.pieces, 'placeholder="4" inputmode="numeric"')}
      <label class="mail-champ"><span>${v.mission === 'amo' ? 'Occupation pendant travaux' : 'Occupation actuelle'}</span>
        <select id="fp-occupation"><option value="">—</option>${(v.mission === 'amo' ? FICHE_AMO.occupation : FICHE_EXPERTISE.occupation)
          .map(o => `<option ${o === v.occupation ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>
    </div>
    ${adresse('fp-bien', 'Adresse du bien', v.adresse, v.code_postal, v.ville)}

    </div>

    <div class="fp-carte">
    <div class="mf-bloc-titre">C. Dates et suivi</div>
    <div class="mf-grille">
      <label class="mail-champ"><span>Date de visite</span>
        <input type="date" id="fp-visite" value="${esc(v.date_visite)}">
        ${agenda ? `<em class="mf-champ-aide">Google Agenda : ${esc(agenda.title)}${agenda.day ? ` le ${esc(agenda.day)}` : ''}</em>`
          : '<em class="mf-champ-aide">Aucun rendez-vous à ce nom dans l’agenda.</em>'}</label>
      <label class="mail-champ"><span>Où en est la mission ?</span>
        <select id="fp-stage">${etapes.map(e => `<option value="${e.key}" ${e.key === v.stage ? 'selected' : ''}>${esc(e.label)}</option>`).join('')}</select></label>
      <label class="mail-champ"><span>Chargé d'affaires</span>
        <select id="fp-owner">${users.map(u => `<option value="${u.id}" ${u.id === v.owner_id ? 'selected' : ''}>${esc(u.full_name)}</option>`).join('')}</select></label>
    </div>
    </div>`;
  };

  // ------------------------------------------------------ le schéma du bien
  // ⚠ LES ESPACES SE FABRIQUENT AU RENDU, PAS À L'OUVERTURE : le nombre de
  // pièces se saisit à l'étape Mission, le schéma se lit à l'étape suivante.
  // Les figer à l'ouverture aurait montré le bien d'avant la saisie.
  //
  // ⚠ ON N'AJOUTE QUE, ON NE RETIRE JAMAIS CE QUI PORTE QUELQUE CHOSE. Passer
  // le bien de 5 à 3 pièces après avoir repéré un désordre dans la chambre 4
  // effacerait ce désordre sans un mot — et une faute de frappe dans un champ
  // numérique est vite arrivée. Un espace VIDE en trop disparaît, lui : il n'y
  // a rien à perdre, et laisser des chambres fantômes allonge le schéma.
  // ------------------------------------------------------- les deux niveaux
  const parLots = () => SANS_PIECES_PROPRES.includes(v.type_bien);
  const leLot = (id) => v.lots.find(l => l.id === id) || null;
  const nomDuLot = (id) => leLot(id)?.nom || '';
  // ⚠ LE NOM DU LOT NE SE RECOPIE PAS DANS L'ESPACE, il se relit à chaque
  // affichage : renommer « Appartement 1 » en « 3e gauche » doit suivre partout,
  // et une copie figée dans dix espaces aurait gardé l'ancien nom.
  const libelleEspace = (e) => (e.lot && nomDuLot(e.lot)
    ? `${nomDuLot(e.lot)} · ${e.nom}` : e.nom);
  const duLot = (e, id) => (e.lot || null) === (id || null);
  const nouvelIdLot = () => {
    // Un identifiant qui ne se déduit PAS du rang : supprimer un lot
    // renuméroterait les suivants et déplacerait les désordres de leurs pièces.
    const pris = new Set(v.lots.map(l => l.id));
    let n = v.lots.length + 1;
    while (pris.has(`l${n}`)) n += 1;
    return `l${n}`;
  };

  const espacesAJour = () => {
    const voulus = [
      ...espacesDuBien({ pieces: v.pieces, type_bien: v.type_bien }),
      // Les pièces de chaque appartement, avec SON nombre de pièces à lui.
      ...(parLots() ? v.lots.flatMap(l => espacesDuLot(l)) : []),
    ];
    if (!v.espaces) {
      v.espaces = voulus;
      // ⚠ LES PIÈCES QUE LE CLIENT A NOMMÉES SONT COCHÉES (09/12/2026, Élodie :
      // « j'ai dit qu'il y avait une fissure sur la façade, la salle à manger
      // et l'entrée, je veux juste que ces pièces-là soient cliquées avec le
      // bon désordre, et après nous on aura juste à détailler »). Le message
      // du formulaire du site est lu une fois, à la première ouverture : un
      // motif ne se pose que dans une pièce où il existe (`motifsDeLEspace`),
      // et ce qui ne trouve aucune pièce reste « Non localisé », comme avant.
      const places = placerDepuisLeMessage(v.description, v.motifs, voulus);
      places.ajouts.forEach(e => v.espaces.push(e));
      // La reprise des anciennes saisies : voir le commentaire de `espaces`.
      if (places.restants.length) {
        v.espaces.push({ nom: 'Non localisé', groupe: 'annexe', repris: true,
          desordres: [...places.restants], gravite: '', note: '' });
      }
      return v.espaces;
    }
    // ⚠ LA CLÉ EST << LOT | NOM >>, PAS LE NOM SEUL : dix appartements ont
    // chacun une « Cuisine », et apparier sur le nom aurait fait porter à toutes
    // les cuisines de l'immeuble le désordre de la première.
    const cle = e => `${e.lot || ''}|${e.nom}`;
    const parNom = new Map(v.espaces.map(e => [cle(e), e]));
    const garde = e => e.desordres?.length || e.note?.trim() || e.ajoute || e.repris;
    const suite = voulus.map(e => parNom.get(cle(e)) || e);
    v.espaces.forEach(e => { if (!suite.includes(e) && garde(e)) suite.push(e); });
    v.espaces = suite;
    return v.espaces;
  };

  // ------------------------------------------------ le detail d'UN desordre
  // ⚠ UN DÉSORDRE = UN MOTIF DANS UN ESPACE, et ce n'est pas une décision
  // prise ici : c'est DÉJÀ le compte du CRM. `compteEspaces().desordres`
  // additionne les motifs cochés, l'en-tête du schéma dit « 3 désordres dans
  // 2 espaces », et ce chiffre entre dans la grille tarifaire. L'historique,
  // l'urgence et les pièces descendent donc à ce niveau (07/12/2026, Élodie :
  // « les parties E. et F. [...] appartiennent à un désordre en particulier.
  // Chaque désordre peut avoir un historique et une urgence différente »).
  //
  // ⚠ `e.desordres` RESTE UNE LISTE DE NOMS, le détail vit à côté dans
  // `e.details`, indexé par le nom du motif. En faire des objets aurait cassé
  // d'un seul coup `resumeEspaces`, `motifsDesEspaces` -- donc `problematique`,
  // que lisent la recherche et les mails types --, le dessin du schéma, et
  // toutes les fiches déjà enregistrées.
  const detailVierge = (e) => ({
    // ⚠ LA REPRISE, PAS DES CASES VIDES. Ce qui était saisi POUR TOUTE LA
    // MISSION s'applique à chacun de ses désordres tant que personne ne les
    // distingue. Repartir de zéro ferait croire que rien n'avait été
    // renseigné, et le premier enregistrement le rendrait vrai.
    gravite: e.gravite || '', note: e.note || '',
    apparition: v.apparition || '', butoir: v.butoir || '',
    sinistre: v.sinistre || '', sinistre_aupres: v.sinistre_aupres || '',
    procedure: [...v.procedure],
  });
  const detail = (e, mo) => {
    if (!e.details) e.details = {};
    if (!e.details[mo]) e.details[mo] = detailVierge(e);
    return e.details[mo];
  };
  const espaceEstOuvert = (i) => v.espacesOuverts.includes(i);
  // `null` = aucune fiche dépliée dans cet espace. Un motif décoché pendant
  // qu'il était ouvert ne désigne plus rien : on ne le rouvre pas à la place
  // d'un autre.
  const desordreOuvert = (i) => {
    const mo = v.desordresOuverts[i];
    return (v.espaces[i]?.desordres || []).includes(mo) ? mo : null;
  };
  const categorieDoc = (e, mo) => `${e.nom} · ${mo}`;
  // ⚠ RENOMMER UN ESPACE DÉPLACE AUSSI SES PIÈCES EN ATTENTE : la catégorie
  // d'un document porte le nom de l'espace (« Garage · fissure »). Sans ce
  // report, un fichier déposé avant que la pièce soit nommée tomberait dans
  // « Autres documents » et disparaîtrait de la fiche de son désordre.
  // ⚠ CE QUI EST DÉJÀ ENREGISTRÉ NE SUIT PAS : un document rattaché à
  // l'affaire garde sa catégorie en base. Renommer une pièce longtemps après
  // coup laisse ses anciens documents derrière -- à traiter le jour où le cas
  // se présente, il demande une écriture en base.
  const renommeEspace = (e, nom) => {
    const avant = e.nom;
    if (avant === nom) return;
    e.nom = nom;
    if (!avant) return;
    const prefixe = `${avant} · `;
    v.fichiers.forEach(f => {
      if (f.categorie?.startsWith(prefixe)) f.categorie = `${nom} · ${f.categorie.slice(prefixe.length)}`;
    });
  };
  const jourFr = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '')
    ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : (iso || ''));

  // Tous les désordres de la fiche, à plat, avec leur espace. ⚠ Il MATÉRIALISE
  // la reprise au passage (`detail`) : c'est voulu, c'est ce qui fait qu'une
  // ancienne fiche rouverte garde sa date d'apparition sur chaque désordre.
  const tousLesDesordres = () => (v.espaces || []).flatMap(e =>
    // ⚠ `libelleEspace` ET PAS `e.nom` : la fiche imprimée lit ce tableau hors
    // du schéma, et trois lignes « Salle de bains » sans dire dans quel
    // appartement n'indiquent plus rien.
    (e.desordres || []).map(mo => ({ espace: libelleEspace(e), desordre: mo, ...detail(e, mo) })));

  const rangApparition = (lbl) => {
    const a = litApparition(lbl);
    return a ? Number(a.annee) * 100 + (MOIS.indexOf(a.mois) + 1) : null;
  };
  // ⚠ LES CHAMPS DE MISSION NE SE SAISISSENT PLUS, ILS SE DÉDUISENT. Deux
  // endroits où écrire la même date auraient fini par se contredire -- le piège
  // est déjà écrit dans ce fichier pour le nombre de désordres. La mission
  // retient donc la plus ANCIENNE apparition et la plus PROCHE échéance de ses
  // désordres : c'est bien elle qui rend la mission urgente.
  // ⚠ Le repli sur `v.xxx` garde la valeur d'une fiche enregistrée avant ce
  // découpage et qu'aucun désordre ne porte -- une fiche sans aucun espace,
  // par exemple.
  const historiqueMission = () => {
    const D = tousLesDesordres();
    const ap = D.map(x => x.apparition).filter(Boolean)
      .sort((a, b) => (rangApparition(a) ?? 1e9) - (rangApparition(b) ?? 1e9))[0];
    const bu = D.map(x => x.butoir).filter(Boolean).sort()[0];
    const si = D.some(x => x.sinistre === 'Oui') ? 'Oui'
      : (D.some(x => x.sinistre === 'Non') ? 'Non' : '');
    const au = D.find(x => x.sinistre === 'Oui' && x.sinistre_aupres)?.sinistre_aupres || '';
    const pr = [...new Set(D.flatMap(x => x.procedure || []))];
    return {
      apparition: ap || v.apparition,
      butoir: bu || v.butoir,
      sinistre: si || v.sinistre || v.sinistre_libre,
      sinistre_aupres: au || v.sinistre_aupres,
      procedure: pr.length ? pr : (v.procedure.length ? v.procedure : v.procedure_libre),
    };
  };

  // Les désordres de l'affaire sont l'UNION de ceux des espaces, jamais une
  // seconde liste. ⚠ `fields.problematique` en découle, et il est lu par la
  // recherche et par les mails types : deux listes auraient fini par ne plus
  // dire la même chose, et c'est celle-ci qui sort du CRM.
  // ⚠ `v.espaces` À `null` N'EST PAS « AUCUN DÉSORDRE » : c'est « le schéma
  // n'a pas encore été construit », et il ne l'est plus du tout tant que le type
  // de bien manque (partie D verrouillée). Une fiche d'avant le schéma porte
  // ses motifs dans `v.motifs` : rendre [] ici les aurait EFFACÉS au premier
  // enregistrement, sans que personne ne touche à rien.
  const motifsDesEspaces = () => (v.espaces
    ? [...new Set(v.espaces.flatMap(e => e.desordres || []))]
    : [...v.motifs]);

  const compteEspaces = () => {
    const touches = (v.espaces || []).filter(e => e.desordres?.length);
    return { espaces: touches.length, desordres: touches.reduce((n, e) => n + e.desordres.length, 0) };
  };
  // ⚠ LE COMPTE AFFICHÉ EST CELUI DU NIVEAU, LE TARIF GARDE LE TOTAL. Dans un
  // appartement ouvert, l'en-tête du schéma parle de CET appartement -- annoncer
  // les 14 désordres de l'immeuble au-dessus du plan d'un seul logement se lit
  // comme 14 désordres chez lui. `compteEspaces()`, lui, ne change pas : c'est
  // la mission qui se facture, pas le lot.
  const compteDuLot = (id) => {
    const touches = (v.espaces || []).filter(e => duLot(e, id) && e.desordres?.length);
    return { espaces: touches.length, desordres: touches.reduce((n, e) => n + e.desordres.length, 0) };
  };

  const carteEspace = (e, i, complet = false) => {
    const n = e.desordres?.length || 0;
    return `<button type="button" class="fp-espace ${n ? 'a-desordre' : ''} ${espaceEstOuvert(i) ? 'ouvert' : ''}"
      data-espace="${i}" aria-expanded="${espaceEstOuvert(i)}">
      ${/* Le nom de l'appartement en tête quand la carte est posée HORS de son
            bloc : trois cartes « Cuisine » côte à côte ne disent plus laquelle. */ ''}
      <span class="fp-espace-nom">${e.nom
        ? esc(complet ? libelleEspace(e) : e.nom) : 'Pièce sans nom'}</span>
      ${n ? `<span class="fp-espace-pastille">${n}</span>` : ''}
      ${n ? `<span class="fp-espace-liste">${esc(e.desordres.join(', '))}</span>` : ''}
      ${e.gravite ? `<span class="fp-espace-grav g-${esc(e.gravite.toLowerCase())}">${esc(e.gravite)}</span>` : ''}
    </button>`;
  };

  // ⚠ LE PANNEAU S'OUVRE DANS LA PAGE, JAMAIS EN MODALE : `openModal` ferme
  // celle qui est ouverte avant d'ouvrir la suivante, donc une fenêtre par
  // espace ferait disparaître le formulaire entier au premier clic. Le piège
  // est déjà écrit trois fois dans ce dépôt.
  // ⚠ UN ESPACE AJOUTÉ À LA MAIN N'A PAS DE LISTE DE MOTIFS, et c'est voulu
  // (08/12/2026 : « je voudrais pouvoir personnaliser le nom de cette pièce et
  // juste un champ pour écrire le désordre »). La grille de `schema.js` est
  // indexée par le NOM de la pièce ; un nom que personne n'avait prévu n'y
  // figure pas, et lui servir les dix-sept motifs reposerait la question à
  // laquelle elle vient de répondre en nommant la pièce.
  const champLibreDesordre = (i) => `
    <div class="fp-dz-ajout">
      <input data-dz-libre="${i}" value="${esc(v.dzLibre[i] || '')}"
        placeholder="Quel désordre ? (ex. : fissure au-dessus de la porte)"
        aria-label="Désordre à ajouter">
      <button type="button" class="btn ghost sm" data-dz-ajouter="${i}">Ajouter</button>
    </div>`;

  const grilleMotifs = (i, e) => `
    ${/* ⚠ PAS LES DIX-SEPT MOTIFS, CEUX DE CET ESPACE (07/12/2026, Élodie :
          « si l'on sélectionne "toiture" ; toiture, façade, plomberie/évacuation,
          électricité etc n'ont rien à faire ici »). La grille vit dans
          `schema.js`, validée case par case ; `motifsDeLEspace` y ajoute ce qui
          est DÉJÀ coché ici, sans quoi un motif d'avant ce tri resterait dans la
          donnée sans plus pouvoir être décoché. */ ''}
    <div class="fa-chips" data-desordres="${i}">
      ${motifsDeLEspace(e.nom, e.desordres).map(m => `
        <button type="button" class="fa-chip ${e.desordres.includes(m) ? 'on' : ''}" data-val="${esc(m)}">${esc(m)}</button>`).join('')}
    </div>`;

  const panneauEspace = (i) => {
    const e = v.espaces[i];
    if (!e) return '';
    return `
    <div class="fp-panneau" data-panneau="${i}" style="${teinte()}">
      <div class="fp-panneau-tete">
        ${e.ajoute
          ? `<input class="fp-panneau-nom" data-nom-espace="${i}" value="${esc(e.nom)}"
              placeholder="Nom de la pièce (ex. : Garage, Escalier)" aria-label="Nom de la pièce">`
          : `<b>${esc(e.nom)}</b>`}
        <button type="button" class="fp-panneau-x" data-fermer-espace="${i}" aria-label="Fermer">×</button>
      </div>
      ${e.ajoute ? champLibreDesordre(i) : grilleMotifs(i, e)}
      ${/* ⚠ LA GRAVITÉ ET « CE QU'ON OBSERVE » ÉTAIENT ICI, COMMUNS À L'ESPACE.
            Ils descendent dans la fiche de chaque désordre avec le reste : une
            infiltration grave et une isolation tassée dans la même toiture ne
            partagent ni leur gravité ni leur constat. `e.gravite` et `e.note`
            ne sont PAS effacés pour autant -- ils nourrissent la reprise
            (`detailVierge`) et `resumeEspaces`, qui les lit encore. */ ''}
      ${e.desordres.length
        ? `<div class="fp-dz-liste">${e.desordres.map(mo => carteDesordre(e, i, mo)).join('')}</div>`
        : `<p class="mf-champ-aide">${e.ajoute
            ? 'Écrivez le désordre constaté ci-dessus : sa fiche s’ouvre en dessous.'
            : 'Cochez un désordre ci-dessus pour le détailler : sa gravité, depuis quand, son urgence et ses pièces.'}</p>`}
    </div>`;
  };

  // ------------------------------------- la fiche dépliable d'UN désordre
  // ⚠ UNE LIGNE PAR DÉSORDRE, DÉPLIABLE, et c'est le choix d'Élodie entre les
  // deux maquettes du 07/12/2026. L'autre montrait toutes les fiches ouvertes :
  // lisible à deux désordres, interminable à cinq. La ligne fermée doit donc
  // DIRE ce qu'elle contient, sinon il faut l'ouvrir pour le savoir -- et
  // « trop de clics » est l'un des quatre griefs auxquels cet écran répond.
  const resumeDesordre = (e, mo) => {
    const d = detail(e, mo);
    const cat = categorieDoc(e, mo);
    const n = v.fichiers.filter(f => f.categorie === cat).length
      + (existing ? docsOf('deals', existing.id).filter(x => x.category === cat).length : 0);
    const bouts = [];
    if (d.gravite) bouts.push(`<span class="fp-dz-grav g-${esc(d.gravite.toLowerCase())}">${esc(d.gravite)}</span>`);
    if (d.apparition) bouts.push(`depuis ${esc(d.apparition)}`);
    if (d.butoir) bouts.push(`<span class="fp-dz-urgent">avant le ${esc(jourFr(d.butoir))}</span>`);
    if (d.sinistre === 'Oui') bouts.push('sinistre déclaré');
    if (d.procedure.length) bouts.push(esc(d.procedure.join(', ').toLowerCase()));
    if (d.note.trim()) bouts.push('constat noté');
    if (n) bouts.push(`${n} pièce${n > 1 ? 's' : ''}`);
    return bouts.length
      ? bouts.join(' <i class="fp-dz-sep">·</i> ')
      : '<i class="fp-dz-vide">à détailler</i>';
  };

  // ⚠ PLUS AUCUN `id` DANS CETTE CARTE (08/12/2026). Plusieurs espaces sont
  // ouverts en même temps, donc plusieurs fiches peuvent l'être aussi :
  // `#fp-dz-note` aurait désigné la première, et la frappe serait partie dans
  // le mauvais désordre. Tout passe par la carte, qui porte son espace
  // (`data-i`) et son motif (`data-mo`).
  const carteDesordre = (e, i, mo) => {
    const d = detail(e, mo);
    const ouvert = desordreOuvert(i) === mo;
    const ap = litApparition(d.apparition);
    const cat = categorieDoc(e, mo);
    // ⚠ L'INDICE DU FICHIER EN ATTENTE EST CELUI DE `v.fichiers`, pas celui de
    // la zone : c'est lui que lit `[data-retirer]`, branché une seule fois pour
    // tout l'écran. Un indice local retirerait le fichier d'un autre désordre.
    const attente = v.fichiers.map((f, n) => ({ f, n })).filter(({ f }) => f.categorie === cat);
    const dejaLa = existing ? docsOf('deals', existing.id).filter(x => x.category === cat) : [];
    // ⚠ LE × N'EXISTE QUE SUR UN ESPACE AJOUTÉ À LA MAIN : ailleurs, on retire
    // un désordre en décochant sa pastille, et deux gestes pour la même chose
    // au même endroit se contrediraient. ⚠ ET IL EST À CÔTÉ DU BOUTON, PAS
    // DEDANS : un bouton dans un bouton n'est pas du HTML valide, et le clic
    // partirait aux deux.
    const tete = (ouv) => `
      <div class="fp-dz-tete">
        <button type="button" class="fp-dz-ouvrir" data-desordre="1" aria-expanded="${ouv}">
          <span class="fp-dz-pt"></span>
          <span class="fp-dz-nom">${esc(mo)}</span>
          ${ouv ? '' : `<span class="fp-dz-resume">${resumeDesordre(e, mo)}</span>`}
          <span class="fp-dz-fleche">▸</span>
        </button>
        ${e.ajoute ? `<button type="button" class="fp-dz-x" data-dz-retirer="1"
          aria-label="Retirer ce désordre">×</button>` : ''}
      </div>`;
    if (!ouvert) {
      return `
      <div class="fp-dz" data-i="${i}" data-mo="${esc(mo)}">
        ${tete(false)}
      </div>`;
    }
    return `
    <div class="fp-dz est-ouvert" data-i="${i}" data-mo="${esc(mo)}">
      ${tete(true)}
      <div class="fp-dz-corps">
        <div class="fp-dz-rangee">
          <div class="fp-dz-bloc"><span class="fp-dz-lbl">Gravité</span>
            <div class="fa-chips" data-dz-gravite="1">
              ${GRAVITES.map(g => `
                <button type="button" class="fa-chip ${d.gravite === g ? 'on' : ''}" data-val="${esc(g)}">${esc(g)}</button>`).join('')}
            </div>
          </div>
          <label class="mail-champ"><span>Apparu en</span>
            <div class="fp-duo">
              <select data-dz-mois="1">
                <option value="">Mois</option>
                ${MOIS.map(x => `<option ${ap?.mois === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}
              </select>
              <select data-dz-annee="1">
                <option value="">Année</option>
                ${anneesApparition().map(a => `<option ${ap?.annee === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}
              </select>
            </div>
            ${ap ? '' : repris(d.apparition)}</label>
          <label class="mail-champ"><span>À traiter avant le</span>
            <input type="date" data-dz-butoir="1" value="${esc(d.butoir)}">
            <em class="mf-champ-aide">Une date rend CE désordre urgent.</em></label>
        </div>

        <div class="fp-dz-rangee">
          <label class="mail-champ est-large"><span>Ce qu'on observe</span>
            <input data-dz-note="1" value="${esc(d.note)}"
              placeholder="Fissure en escalier au-dessus de la fenêtre, 1,5 m"></label>
        </div>

        <div class="fp-dz-rangee">
          <div class="fp-dz-bloc"><span class="fp-dz-lbl">Sinistre déclaré ?</span>
            <div class="fa-chips" data-dz-sinistre="1">
              ${['Oui', 'Non'].map(x => `
                <button type="button" class="fa-chip ${d.sinistre === x ? 'on' : ''}" data-val="${esc(x)}">${esc(x)}</button>`).join('')}
            </div>
          </div>
          ${d.sinistre === 'Oui' ? `
            <label class="mail-champ"><span>À qui ?</span>
              <select data-dz-aupres="1">
                <option value="">—</option>
                ${FICHE_EXPERTISE.sinistre_aupres.map(a => `
                  <option ${a === d.sinistre_aupres ? 'selected' : ''}>${esc(a)}</option>`).join('')}
              </select></label>` : ''}
        </div>

        ${/* ⚠ LA PROCÉDURE A SA PROPRE RANGÉE. Dans la modale -- environ 570 px
              de large -- les trois blocs se cassaient en deux lignes AU MILIEU
              des pastilles : « Mise en demeure / Expertise » en haut,
              « Procédure » en dessous, comme si c'était un autre champ. */ ''}
        <div class="fp-dz-rangee">
          <div class="fp-dz-bloc est-large"><span class="fp-dz-lbl">Procédure engagée ?</span>
            <div class="fa-chips" data-dz-procedure="1">
              ${FICHE_EXPERTISE.procedures.map(x => `
                <button type="button" class="fa-chip ${d.procedure.includes(x) ? 'on' : ''}" data-val="${esc(x)}">${esc(x)}</button>`).join('')}
            </div>
          </div>
        </div>

        <div class="fp-dz-rangee est-depot">
          <span class="fp-dz-lbl">Pièces de ce désordre</span>
          <div class="fp-zone" data-dz-depot="${esc(cat)}">
            <label class="fp-zone-tete">
              <input type="file" multiple hidden data-dz-input>
              <span class="fp-zone-nom">Photos, devis, facture, rapport…</span>
              <span class="fp-zone-action">Déposer ou choisir…</span>
            </label>
            ${attente.length || dejaLa.length ? `
              <div class="fp-depot-liste">
                ${attente.map(({ f, n }) => ligneFichier(f, n)).join('')}
                ${dejaLa.map(ligneDoc).join('')}
              </div>` : ''}
          </div>
        </div>
      </div>
    </div>`;
  };

  // ⚠ LE DESSIN NE PORTE QUE LES ESPACES QU'IL CONNAIT, et le reste tombe en
  // cartes sous lui. Un espace ajouté à la main ou repris d'une ancienne saisie
  // (« Non localisé ») n'a aucune place dans une coupe de maison : lui en
  // inventer une le poserait à un endroit que personne n'a dit.
  // ⚠ UN BLOC PAR NIVEAU, ET ILS S'EMPILENT. Le dessin, ce qui tombe hors du
  // schéma, les boutons et les panneaux d'un niveau -- le bien lui-même
  // (`lot` à `null`) ou l'un de ses appartements.
  const blocNiveau = (id, espaces) => {
    // ⚠ DANS UN APPARTEMENT, AUCUNE ANNEXE N'EST DESSINÉE : la façade, la
    // toiture et la cave appartiennent à l'immeuble et sont déjà sur SON plan.
    // Les redessiner ici ferait saisir deux fois le même désordre.
    const dessines = id ? [] : DESSINES(v.type_bien);
    // ⚠ UN ESPACE DONT L'APPARTEMENT N'EST PLUS UN NIVEAU NE DOIT PAS
    // DISPARAÎTRE DE L'ÉCRAN EN RESTANT DANS LA DONNÉE. C'est exactement le piège
    // déjà écrit plus bas pour un motif coché absent de sa liste : invisible,
    // impossible à décocher, et il continue de compter dans le tarif et de
    // sortir dans `problematique`. Le bien repassé d'Immeuble à Maison, ses
    // pièces d'appartement tombent donc sous le schéma DU BIEN, sous leur nom
    // complet. (Un orphelin VIDE, lui, a déjà été balayé par `espacesAJour`.)
    const orphelin = (e) => !id && !!e.lot && !parLots();
    // ⚠ LES PRINCIPALES ET LES SERVICES SONT DESSINÉS PAR LEUR GROUPE, les
    // annexes par leur NOM : un filtre sur le seul nom aurait fait tomber TOUTES
    // les pièces dans « hors du schéma », c'est-à-dire le dessin vide et la
    // liste entière en dessous.
    const hors = espaces.map((e, i) => ({ e, i })).filter(({ e }) => orphelin(e)
      || (duLot(e, id) && e.groupe === 'annexe' && !dessines.includes(e.nom)));
    // Les cases des appartements : sur le plan de l'immeuble seulement.
    const cases = (!id && parLots()) ? v.lots.map(l => {
      const n = compteDuLot(l.id).desordres;
      return {
        nom: l.nom || 'Appartement sans nom', lotId: l.id, n,
        sous: n ? `${n} désordre${n > 1 ? 's' : ''}`
          : (l.pieces ? `${esc(l.pieces)} pièce${nombreLu(l.pieces) > 1 ? 's' : ''}` : 'à décrire'),
      };
    }) : [];
    return `
    <div class="fp-dessin" style="${teinte()}">${planSvg(espaces, v.type_bien, v.espacesOuverts,
      { lots: cases, lotOuvert: id })}</div>
    ${hors.length ? `
      <div class="fp-plan-groupe">Hors du schéma</div>
      <div class="fp-plan" style="${teinte()}">${hors.map(({ e, i }) => carteEspace(e, i, !!e.lot && !id)).join('')}</div>` : ''}
    <div class="fp-plan-pied">
      ${!id && parLots()
        ? '<button type="button" class="btn ghost" id="fp-ajout-lot">+ Appartement</button>' : ''}
      <button type="button" class="btn ghost" data-ajout-espace="${id || ''}">+ Ajouter un espace</button>
      <em class="mf-champ-aide">${!id && parLots()
        ? 'Ajoutez les appartements visités un par un : chacun s’ouvre sous l’immeuble.'
        : (id || v.pieces
          ? 'Schéma de repérage : il situe les désordres, il ne représente pas le plan du bien.'
          : 'Renseignez le nombre de pièces à l’étape Mission pour que les chambres apparaissent.')}</em>
    </div>
    ${/* ⚠ TOUS LES ESPACES OUVERTS DE CE NIVEAU, DANS L'ORDRE DES CLICS
          (08/12/2026) : le panneau suivant se pose SOUS le précédent au lieu de
          le remplacer. `filter` écarte un indice qui ne désigne plus rien -- ET
          un espace d'un autre niveau, qui a son propre bloc. */ ''}
    ${v.espacesOuverts.filter(i => v.espaces[i] && duLot(v.espaces[i], id))
      .map(i => panneauEspace(i)).join('')}`;
  };

  const nbPieces = (p) => `${esc(p)} pièce${nombreLu(p) > 1 ? 's' : ''}`;
  const teteDuPlan = (gauche, c) => `
    <div class="fp-plan-tete">
      <span>${gauche}</span>
      <span class="fp-plan-compte">${c.desordres
        ? `${c.desordres} désordre${c.desordres > 1 ? 's' : ''} dans ${c.espaces} espace${c.espaces > 1 ? 's' : ''}`
        : 'Aucun désordre repéré'}</span>
    </div>`;

  // Le bloc d'UN appartement ouvert, posé sous le plan de l'immeuble.
  const blocLot = (l, espaces) => `
    ${/* La teinte du métier est posée ICI aussi : `--m-encre` n'était déclarée
          que sur le dessin et la liste, donc le liséré du bloc retombait sur le
          gris par défaut et ne se voyait presque pas. */ ''}
    <div class="fp-lot-bloc" style="${teinte()}">
      ${teteDuPlan(`${esc(l.nom || 'Appartement sans nom')} · ${l.pieces
        ? nbPieces(l.pieces) : 'nombre de pièces non renseigné'}`, compteDuLot(l.id))}
      ${/* ⚠ LE NOM ET LES PIÈCES AU-DESSUS DU DESSIN, et la fermeture avec eux :
            le plan d'un appartement est long, et un bouton tout en bas se
            cherche. */ ''}
      <div class="fp-plan-pied fp-lot-barre">
        <button type="button" class="btn ghost" data-fermer-lot="${l.id}">Fermer cet appartement</button>
        <label class="mail-champ"><span>Nom de l’appartement</span>
          <input data-lot-nom="${l.id}" value="${esc(l.nom || '')}" placeholder="3e gauche"></label>
        <label class="mail-champ"><span>Nombre de pièces</span>
          <input data-lot-pieces="${l.id}" value="${esc(l.pieces || '')}" placeholder="3" inputmode="numeric"></label>
      </div>
      ${blocNiveau(l.id, espaces)}
    </div>`;

  // ------------------------------------------- le schema sert-il ici ?
  // 08/12/2026, Élodie : « est-ce que dans l'expertise pré-achat et
  // l'assistance à réception des travaux, il faut garder la partie D ? ».
  // Non, et la grille tarifaire le disait déjà : le NOMBRE DE DÉSORDRES n'entre
  // dans le prix que de l'expertise désordres ; le pré-achat se tarife sur le
  // type de bien, la réception sur le montant des travaux. Surtout, cette fiche
  // est une qualification TÉLÉPHONIQUE : un acheteur en pré-achat n'a rien vu,
  // et les réserves d'une réception se relèvent pendant la visite. Ni l'un ni
  // l'autre n'a quoi que ce soit à pointer sur un plan.
  //
  // ⚠ MAIS ON NE CACHE JAMAIS UNE SAISIE. Le schéma reparaît dès qu'une fiche
  // en porte déjà — un désordre, une note, un espace ajouté à la main, ou les
  // motifs d'une fiche d'avant le schéma —, et la prestation peut changer après
  // coup. Sans cette clause, basculer une fiche de « désordres » à « pré-achat »
  // aurait fait disparaître de l'écran des désordres qui restent enregistrés.
  const aDuReperage = () => (v.motifs || []).length > 0
    || (v.espaces || []).some(e => e.desordres?.length || e.note?.trim() || e.ajoute || e.repris);
  const sansSchema = () => ['exp_preachat', 'exp_reception'].includes(cleNiveau(v.niveau));
  const schemaUtile = () => (sansSchema() ? (v.reperageOuvert || aDuReperage()) : true);

  // Les intitulés de la rubrique D, par prestation. Le pré-achat et la
  // réception ne demandent pas OÙ, ils demandent CE QUE le client appelle pour.
  const RUBRIQUE_D = {
    exp_preachat: { titre: 'D. La demande du client', champ: 'Description libre de la demande',
                    invite: 'Ce que le client attend de la visite, dans ses mots.' },
    exp_reception: { titre: 'D. La demande du client', champ: 'Description libre de la demande',
                     invite: 'Ce que le client attend de la visite, dans ses mots.' },
  };
  const rubriqueD = () => RUBRIQUE_D[cleNiveau(v.niveau)]
    || { titre: 'D. Où sont les désordres ?', champ: 'Description libre du problème',
         invite: 'Ce que le client décrit, dans ses mots.' };

  const blocPlan = () => {
    // ⚠ SANS TYPE DE BIEN, LA PARTIE D NE SE REMPLIT PAS (08/12/2026, Élodie :
    // « si l'on n'a pas sélectionné de type de bien dans mission, on ne peut pas
    // remplir la partie D »). Ce n'est pas qu'une garde : sans type, le schéma
    // retombait sur la MAISON et dessinait des combles et un sous-sol à un bien
    // dont personne n'avait dit ce qu'il était. On y repérait des désordres dans
    // des pièces inventées, qui disparaissaient au vrai choix du type.
    if (!v.type_bien) {
      return `<div class="fp-plan-verrou">
        <b>Choisissez d’abord le type de bien.</b>
        <span>Le schéma de repérage en dépend : une maison, un appartement, un
          immeuble et un local ne se découpent pas de la même façon.</span>
        <button type="button" class="btn ghost" data-pas="0">← Revenir à Mission</button>
      </div>`;
    }
    const espaces = espacesAJour();
    // ⚠ LE TYPE DE BIEN PEUT CHANGER APRÈS COUP, et il change à l'étape d'avant.
    // Passer d'Immeuble à Maison laissait des blocs d'appartement ouverts sous
    // un plan de maison, avec un bouton « Fermer cet appartement » alors qu'il
    // n'y a plus d'appartements.
    v.lotsOuverts = (parLots() ? v.lotsOuverts : []).filter(id => leLot(id));
    // ⚠ L'EN-TÊTE DU BIEN COMPTE TOUTE LA MISSION, chaque appartement compte le
    // sien. S'en tenir au niveau affichait « Aucun désordre repéré » juste
    // au-dessus d'une case « 3e gauche · 1 désordre » -- deux chiffres côte à
    // côte qui se contredisent.
    return `
    ${teteDuPlan(`${parLots()
      ? (v.lots.length ? `${v.lots.length} appartement${v.lots.length > 1 ? 's' : ''}`
        : 'Aucun appartement décrit')
      : (v.pieces ? nbPieces(v.pieces) : 'Nombre de pièces non renseigné')}${
      v.surface ? ` · ${esc(v.surface)}` : ''} · ${esc(v.type_bien)}`, compteEspaces())}
    ${blocNiveau(null, espaces)}
    ${v.lotsOuverts.map(id => blocLot(leLot(id), espaces)).join('')}`;
  };

  // ------------------------------------------------ le dépôt de documents
  // ⚠ CE N'EST PAS `documentsSection()` DE `documents.js`, ET CE N'EST PAS UN
  // OUBLI. Ce module-là supprime un document derrière le `confirm()` de
  // `ui.js`, qui appelle `closeModal(true)` et REMPLACE la fenêtre courante :
  // le formulaire entier disparaîtrait, avec la saisie en cours. Le piège est
  // déjà écrit cinq fois dans ce dépôt. Ici on ne supprime rien : on RETIRE de
  // la liste d'attente, ce qui n'efface aucun fichier et ne demande donc aucune
  // confirmation. La suppression d'un document déjà rattaché reste sur la fiche
  // d'affaire, qui porte le vrai bloc Documents.
  const MAX_MO = 25;
  const poids = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);

  // ⚠ UNE ZONE DE DÉPÔT PAR TYPE COCHÉ (30/09/2026, demandé : « je voudrais
  // vraiment une zone de dépôts pour les documents que l'on sélectionne juste
  // avant »). Première version : les puces déclaraient ce que le client A, et
  // une zone unique en dessous recevait les fichiers avec une liste déroulante
  // de catégorie. Cocher « Devis » ne permettait donc PAS de déposer le devis,
  // et il fallait rechoisir la catégorie à la main entre deux dépôts.
  //
  // ⚠ LA CATÉGORIE EST LE LIBELLÉ DE LA PUCE, pas une valeur de
  // `DOC_CATEGORIES` : « PV de réception » et « Constat commissaire de
  // justice » n'y existent pas, et `documents.category` est du texte libre.
  // Une table de correspondance entre les deux listes se périmerait au premier
  // ajout, et traduire « PV de réception » en « Autre » perdrait justement ce
  // que la personne venait de dire.
  //
  // ⚠ « AUTRES DOCUMENTS » EST TOUJOURS LÀ : sans elle, rien ne se dépose tant
  // qu'aucune puce n'est cochée, et un fichier qui n'entre dans aucun type
  // n'aurait nulle part où aller.
  // Les documents généraux, PLUS ceux qu'une saisie antérieure a cochés et que
  // la liste ne propose plus. Sans ce rattrapage ils disparaîtraient de l'écran
  // EN RESTANT dans la donnée : impossibles à décocher, et leur zone de dépôt
  // resterait ouverte plus bas sans qu'on sache d'où elle vient.
  const documentsMission = () => {
    const sus = v.documents.filter(x => !DOCUMENTS_MISSION.includes(x));
    return sus.length ? [...DOCUMENTS_MISSION, ...sus] : DOCUMENTS_MISSION;
  };

  const ZONES = () => [
    ...FICHE_EXPERTISE.documents.filter(d => v.documents.includes(d)).map(nom => ({ nom, cle: nom })),
    { nom: 'Autres documents', cle: '' },
  ];

  const ligneFichier = (f, i) => `
    <div class="fp-fichier en-attente">
      <span class="fp-fichier-nom">${esc(f.file.name)}</span>
      <span class="fp-fichier-info">${esc(poids(f.file.size))}</span>
      <button type="button" class="fp-fichier-x" data-retirer="${i}" aria-label="Retirer">×</button>
    </div>`;

  const ligneDoc = (d) => `
    <div class="fp-fichier">
      <a href="#" class="fp-fichier-nom" data-ouvrir="${esc(d.id)}">${esc(d.name)}</a>
      <span class="fp-fichier-info">${esc(poids(d.size || 0))} · déjà rattaché</span>
    </div>`;

  const blocDepot = () => {
    const zones = ZONES();
    const typesOuverts = zones.slice(0, -1).map(z => z.cle);
    const dejaLa = existing ? docsOf('deals', existing.id) : [];
    // Un document dont la catégorie n'a plus de zone (la puce a été décochée,
    // ou il vient d'ailleurs) tombe dans « Autres » plutôt que de disparaître.
    const pourZone = (cle) => (cle
      ? { attente: v.fichiers.map((f, i) => ({ f, i })).filter(({ f }) => f.categorie === cle),
          docs: dejaLa.filter(d => d.category === cle) }
      : { attente: v.fichiers.map((f, i) => ({ f, i })).filter(({ f }) => !typesOuverts.includes(f.categorie)),
          docs: dejaLa.filter(d => !typesOuverts.includes(d.category || '')) });
    const total = v.fichiers.length;
    return `
    <div class="fp-depot" id="fp-depot">
      ${zones.map((z, n) => {
        const { attente, docs } = pourZone(z.cle);
        return `
        <div class="fp-zone ${z.cle ? '' : 'est-autres'}" data-zone="${n}">
          <label class="fp-zone-tete">
            <input type="file" multiple hidden data-input="${n}">
            <span class="fp-zone-nom">${esc(z.nom)}</span>
            <span class="fp-zone-action">Déposer ou choisir…</span>
          </label>
          ${attente.length || docs.length ? `
            <div class="fp-depot-liste">
              ${attente.map(({ f, i }) => ligneFichier(f, i)).join('')}
              ${docs.map(ligneDoc).join('')}
            </div>` : ''}
        </div>`;
      }).join('')}
      <em class="mf-champ-aide">${total
        ? `${total} fichier${total > 1 ? 's' : ''} partira${total > 1 ? 'ont' : ''} à l’enregistrement. ${MAX_MO} Mo par fichier.`
        : `Glissez vos fichiers sur la ligne du type correspondant, ou cliquez dessus. ${MAX_MO} Mo par fichier.`}</em>
      ${existing ? '<em class="mf-champ-aide">Pour supprimer un document déjà rattaché, passez par la fiche de l’affaire.</em>' : ''}
    </div>`;
  };

  // ⚠ LE DÉPÔT NE REDESSINE QUE SON PROPRE BLOC quand c'est possible : un
  // `dessine()` complet ferme le panneau d'espace ouvert et remonte la page au
  // milieu d'une saisie. Ici il n'y a pas de champ en cours de frappe dans le
  // bloc, donc le redessin local suffit et coûte moins.
  const redessineDepot = () => {
    const bloc = corps.querySelector('#fp-depot');
    if (!bloc) return dessine();
    bloc.outerHTML = blocDepot();
    lierDepot();
  };

  const ajouteFichiers = (liste, categorie) => {
    let refuses = 0;
    [...liste].forEach(file => {
      if (file.size > MAX_MO * 1048576) { refuses += 1; return; }
      v.fichiers.push({ file, categorie });
    });
    if (refuses) toast(`${refuses} fichier${refuses > 1 ? 's' : ''} trop lourd${refuses > 1 ? 's' : ''} (${MAX_MO} Mo max)`, 'warn');
    redessineDepot();
  };

  function lierDepot() {
    const zones = ZONES();
    corps.querySelectorAll('[data-zone]').forEach(zone => {
      const n = Number(zone.dataset.zone);
      const cle = zones[n]?.cle ?? '';
      const input = zone.querySelector(`[data-input="${n}"]`);
      if (input) input.onchange = () => { ajouteFichiers(input.files, cle); input.value = ''; };
      // ⚠ IL FAUT ANNULER `dragover` POUR QUE `drop` EXISTE : sans
      // `preventDefault`, le navigateur ouvre le fichier dans l'onglet et on
      // perd le formulaire entier.
      ['dragenter', 'dragover'].forEach(e => zone.addEventListener(e, ev => {
        ev.preventDefault(); zone.classList.add('survol');
      }));
      ['dragleave', 'drop'].forEach(e => zone.addEventListener(e, ev => {
        ev.preventDefault(); zone.classList.remove('survol');
      }));
      zone.addEventListener('drop', ev => ajouteFichiers(ev.dataTransfer?.files || [], cle));
    });
    corps.querySelectorAll('[data-retirer]').forEach(b => b.onclick = () => {
      v.fichiers.splice(Number(b.dataset.retirer), 1);
      redessineDepot();
    });
    corps.querySelectorAll('[data-ouvrir]').forEach(a => a.onclick = async (e) => {
      e.preventDefault();
      const doc = db.byId('documents', a.dataset.ouvrir);
      try { window.open(await db.fileUrl(doc.storage_path), '_blank', 'noopener'); }
      catch (err) { toast(err.message, 'err'); }
    });
  }

  // ⚠ LE TÉLÉVERSEMENT N'EMPÊCHE PAS L'ENREGISTREMENT D'AVOIR EU LIEU : un
  // fichier qui échoue est dit, l'affaire reste enregistrée. Refuser la fiche
  // entière parce qu'une photo de 24 Mo a coupé ferait reperdre quatre écrans
  // de saisie.
  async function envoyerFichiers(dealId) {
    if (!v.fichiers.length) return;
    let ok = 0;
    for (const { file, categorie } of v.fichiers) {
      try {
        const chemin = `deals/${dealId}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
        await db.uploadFile(chemin, file);
        await db.insert('documents', {
          entity_type: 'deals', entity_id: dealId, name: file.name,
          mime: file.type || null, size: file.size, storage_path: chemin,
          category: categorie || null, created_by: scope.user?.id || null,
        });
        ok += 1;
      } catch (err) { toast(`${file.name} : ${err.message}`, 'err'); }
    }
    if (ok) toast(`${ok} document${ok > 1 ? 's' : ''} déposé${ok > 1 ? 's' : ''}`);
    v.fichiers = [];
  }

  // ------------------------------------------- l'historique et l'urgence
  // ⚠ LA SAISIE LIBRE D'AVANT EST MONTRÉE, PAS EFFACÉE. Trois de ces champs
  // étaient du texte libre jusqu'au 30/09/2026 ; une valeur qui ne rentre pas
  // dans les nouvelles cases s'affiche sous le champ, en clair. Un formulaire
  // qui repart vide sur une fiche déjà remplie fait croire que rien n'a jamais
  // été saisi, et le premier enregistrement le rend vrai.
  const repris = (valeur) => (valeur
    ? `<em class="mf-champ-aide est-repris">Saisi auparavant : ${esc(valeur)}</em>` : '');


  // ------------------------------------------------- 2. le desordre et le tarif
  // ⚠ LE TARIF SE CALCULE, IL NE SE DEVINE PAS. `tarifExpertise` applique la
  // grille interne V2 : une base par prestation, plus la surface, le critère
  // propre au métier, l'analyse documentaire et le déplacement.
  //
  // ⚠ TROIS RÉSULTATS, ET L'ÉCRAN NE LES CONFOND PAS.
  //   « sur devis »   — la grille REFUSE de chiffrer (plus de 250 m², plus de
  //                     100 km, immeuble, travaux > 200 000 €, plus de 10
  //                     désordres). Afficher un montant ici annoncerait un prix
  //                     que le cabinet ne tiendra pas.
  //   total provisoire — il manque un critère. ⚠ UN CRITÈRE VIDE N'EST PAS
  //                     « INCLUS » : une distance non saisie ne veut pas dire
  //                     que le chantier est à moins de 30 km.
  //   total ferme     — le prix de la grille, détail à l'appui.
  //
  // ⚠ LE DÉTAIL EST AFFICHÉ, PAS SEULEMENT LE TOTAL : un prix dont on ne voit
  // pas la composition ne se vérifie pas, et c'est ce qu'on lit au client.
  const blocTarif = () => {
    const t = tarifExpertise(argsTarif());
    if (!t) {
      return `<div class="fp-tarif est-vide"><p class="fp-tarif-note">
        Le tarif s’affichera dès qu’une prestation sera choisie à l’étape <b>Mission</b>.</p></div>`;
    }
    const nom = niveauExp()?.label || '';

    const lignes = t.lignes.map(l => {
      const val = l.devis ? '<span class="fp-t-devis">sur devis</span>'
        : l.manque ? '<span class="fp-t-manque">à renseigner</span>'
        : l.montant ? esc('+ ' + eur(l.montant))
        : (l.titre === 'Tarif de base' ? esc(eur(l.montant)) : 'inclus');
      return `<div class="fp-t-l ${l.devis ? 'est-devis' : ''} ${l.manque ? 'est-manque' : ''}">
        <span>${esc(l.titre)}${l.detail && !l.manque ? ` <em>${esc(l.detail)}</em>` : ''}</span>
        <b>${val}</b></div>`;
    }).join('');

    const tete = t.devis
      ? `<div class="fp-tarif-prix est-devis"><b>Sur devis</b></div>
         <p class="fp-tarif-note"><b>${esc(nom)}</b> — la grille ne chiffre pas ce cas
           (${esc(t.motifDevis)}). Le montant se fixe à la main, ci-dessous.</p>`
      : `<div class="fp-tarif-prix"><b>${esc(eur(t.ttc))}</b><span>TTC</span></div>
         <p class="fp-tarif-note"><b>${esc(nom)}</b> — ${t.complet
            ? 'd’après la grille interne.'
            : `total <b>provisoire</b> : il manque ${esc(t.manque.join(', '))}.`}
           Soit environ <b>${esc(eur(t.ht))} HT</b> au taux de ${TVA_TAUX} %.</p>`;

    // ⚠ LE CHAMP DE SAISIE NE REVIENT QUE QUAND LA GRILLE NE TRANCHE PAS. Il
    // avait été retiré de l'écran le 30/09 parce qu'un montant libre à côté
    // d'un tarif calculé fait hésiter ; mais sans lui, un dossier « sur devis »
    // partirait sans montant et rien ne permettrait de le corriger.
    const saisie = (t.devis || !t.complet) ? `
      <label class="mail-champ plein fp-t-saisie"><span>Montant retenu HT
        ${t.devis ? '(obligatoire : la grille ne chiffre pas ce cas)' : '(laisser vide pour garder le total ci-dessus)'}</span>
        <input id="fp-tarif" value="${esc(v.tarif ?? '')}" inputmode="decimal"
               placeholder="${t.devis ? 'Montant à convenir' : esc(String(t.ht ?? ''))}"></label>` : '';

    return `<div class="fp-tarif" style="${teinte()}">
      ${tete}
      <div class="fp-t-detail">${lignes}</div>
      ${saisie}
    </div>`;
  };

  // ⚠ ON NE DEMANDE QUE CE QUI MANQUE VRAIMENT. La surface et le type de bien
  // sont déjà saisis à l'étape du bien, et le nombre de désordres se déduit du
  // schéma de repérage : seuls la distance, l'analyse documentaire et — selon
  // la prestation — le montant des travaux restent à poser.
  //
  // ⚠ LE CRITÈRE PROPRE À LA PRESTATION CHANGE AVEC ELLE : le montant des
  // travaux ne concerne que la réception, le nombre de désordres que
  // l'expertise désordres. Les afficher tous les deux ferait remplir des champs
  // qui n'entrent dans aucun calcul.
  const blocCriteres = () => {
    const cle = niveauExp()?.key;
    if (!cle) return '';
    const deduit = compteEspaces().desordres;
    const propre = cle === 'exp_reception'
      ? champ('fp-travaux-montant', 'Montant des travaux à réceptionner',
              v.travaux_montant, 'placeholder="80 000 €" inputmode="decimal"')
      : cle === 'exp_desordres'
        ? `<label class="mail-champ"><span>Nombre de désordres</span>
            <input id="fp-nb-desordres" value="${esc(v.nb_desordres ?? '')}" inputmode="numeric"
                   placeholder="${deduit ? esc(String(deduit)) : '3'}">
            <em class="mf-champ-aide">${deduit
              ? `${deduit} repéré${deduit > 1 ? 's' : ''} sur le schéma ci-dessus. Laissez vide pour garder ce compte.`
              : 'Aucun désordre pointé sur le schéma : indiquez-le ici.'}</em></label>`
        : '';
    return `<div class="mf-grille">
      ${champ('fp-distance', 'Distance aller (km)', v.distance_km, 'placeholder="25" inputmode="numeric"')}
      ${propre}
      <label class="mail-champ fp-coche">
        <input type="checkbox" id="fp-analyse-doc" ${v.analyse_doc ? 'checked' : ''}>
        <span>Analyse documentaire importante <em>+ 200 €</em></span></label>
    </div>
    <p class="fp-t-aide">La distance se compte en <b>aller simple</b>, depuis le point de
      départ habituel de l'expert jusqu'à l'adresse de la mission.</p>`;
  };

  const ecranDesordreTarif = () => {
    const D = rubriqueD();
    const schema = schemaUtile();
    return `
    <div class="fp-carte">
    <div class="mf-bloc-titre">${esc(D.titre)}</div>
    ${schema ? blocPlan() : ''}
    ${/* ⚠ LA DESCRIPTION EST DANS D, ELLE SE VERROUILLE AVEC D (08/12/2026 :
          « si l'on n'a pas sélectionné de type de bien dans mission, on ne peut
          pas remplir la partie D »). Ce qui a déjà été saisi reste À L'ÉCRAN,
          grisé : le vider aurait effacé le texte d'une fiche enregistrée dont
          le type de bien n'a jamais été renseigné. */ ''}
    <div class="mf-grille">
      <label class="mail-champ plein"><span>${esc(D.champ)}</span>
        <textarea id="fp-description" rows="3" ${v.type_bien ? '' : 'disabled'}
          placeholder="${v.type_bien ? esc(D.invite)
            : 'Choisissez d’abord le type de bien à l’étape Mission.'}">${esc(v.description)}</textarea></label>
    </div>
    ${schema ? '' : `
      <p class="fp-t-aide">
        <button type="button" class="btn ghost" id="fp-ouvrir-reperage">+ Ajouter un repérage dans le bien</button>
        Utile seulement si le client pointe déjà une pièce : le schéma n'entre pas
        dans le tarif de cette prestation.</p>`}
    ${/* ⚠ LES DEUX SAISIES LIBRES D'AVANT LE 30/09/2026 N'ONT PLUS DE CHAMP
          OÙ S'AFFICHER. « Sinistre » et « procédure » étaient du texte libre ;
          ils vivaient sous les cases de la rubrique E, que la fiche de chaque
          désordre a remplacée. Elles sont de la mission, pas d'un désordre en
          particulier : elles restent donc ici, visibles. */ ''}
    ${v.sinistre_libre || v.procedure_libre ? `
      <div class="mf-sous-titre">Saisi avant le découpage par désordre</div>
      ${v.sinistre_libre ? repris(`sinistre — ${v.sinistre_libre}`) : ''}
      ${v.procedure_libre ? repris(`procédure — ${v.procedure_libre}`) : ''}` : ''}

    ${/* ⚠ « E. HISTORIQUE ET URGENCE » A DISPARU D'ICI, ET C'EST LA DEMANDE
          (07/12/2026, Élodie). Date d'apparition, date butoir, sinistre et
          procédure se saisissaient une fois pour toute la mission ; ils se
          saisissent désormais sur la fiche de CHAQUE désordre, dans le panneau
          de l'espace ci-dessus. Les champs de mission existent toujours, mais
          ils se DÉDUISENT -- voir `historiqueMission`. */ ''}
    </div>

    <div class="fp-carte">
    <div class="mf-bloc-titre">E. Documents généraux de la mission</div>
    <p class="mf-aide">Les photos, devis, factures et rapports se déposent sur le désordre
      qu'ils prouvent. Ne restent ici que les pièces qui couvrent le bien ou le contrat entier.</p>
    ${chips('documents', documentsMission())}
    ${blocDepot()}

    </div>

    <div class="fp-carte">
    <div class="mf-bloc-titre">F. Tarif de l'expertise</div>
    ${blocCriteres()}
    ${blocTarif()}
    </div>`;
  };

  // --------------------------------------------------- 2 bis. le fond, cote AMO
  // ------------------------------- 2. les travaux et le besoin, AMO
  // ⚠ UNE QUESTION A LA FOIS (11/12/2026, Elodie : « je trouve que c'est
  // beaucoup charge, et on ne sait pas trop ou il faut cliquer, je voudrais
  // quelque chose de plus simple intuitif et fluide »). Maquette validee avant
  // codage, apres quatre propositions mesurees cote a cote.
  //
  // L'ecran empilait quatre rubriques : 47 pastilles et cinq champs d'un seul
  // tenant, 1 212 px de corps. Il pose maintenant cinq questions l'une apres
  // l'autre, 450 a 530 px chacune.
  //
  // ⚠ LES QUATRE LISTES NE BOUGENT PAS. Ce sont celles de `FICHE_AMO`, dans le
  // meme ordre et avec les memes libelles : seul leur emballage change. Un
  // libelle reecrit ici aurait cesse de correspondre a ce qui est enregistre
  // dans `v.travaux` & consorts, et les pastilles d'une fiche rouverte
  // seraient revenues eteintes.
  //
  // ⚠ LA DESCRIPTION ET LES QUATRE CHIFFRES SONT UNE QUESTION A PART. Ils
  // etaient coinces au milieu des seize pastilles du bloc D, entre « Autre » et
  // « Etat d'avancement » -- l'endroit ou personne ne les cherchait.
  //
  // ⚠ CINQ ECRANS SONT DEVENUS TROIS LE 11/12/2026 (Élodie : « la partie 2 est
  // beaucoup trop longue »). Ce n'etait pas la hauteur -- mesure : 324 px par
  // carte, aucune ne defilait -- mais le nombre d'ecrans a enchainer. Le
  // decoupage suit ce que chaque liste ALIMENTE : `travaux` donne le nombre de
  // lots au score de complexite et le budget donne les deux autres criteres,
  // tandis qu'`avancement`, `besoins` et `risques` ne nourrissent AUCUN calcul
  // -- ils ne font qu'etre imprimes sur la fiche de mission (`btp-amo.js`,
  // `pastilles`). Rien n'obligeait donc a leur donner un ecran chacun : on
  // apparie ce qui se dit dans le meme souffle au telephone.
  //
  // ⚠ UN ECRAN PORTE DES « VOLETS », PAS UNE SEULE QUESTION. Les quatre listes
  // et leurs libelles ne bougent toujours pas : seul leur emballage change.
  const QUESTIONS_AMO = [
    { court: 'Le projet', volets: [
      { cle: 'travaux', famille: 'f-travaux', court: 'Travaux',
        titre: 'Quels travaux sont envisagés ?',
        aide: 'Les postes cochés servent à coter le nombre de lots.',
        liste: FICHE_AMO.travaux },
      { cle: 'avancement', famille: 'f-avancement', court: 'Avancement',
        titre: 'Où en est le projet ?',
        aide: "Ce qui existe déjà au moment où le client appelle.",
        liste: FICHE_AMO.avancement },
    ] },
    { court: 'Le besoin', volets: [
      { cle: 'besoins', famille: 'f-besoin', court: 'Besoin',
        titre: "Qu'attend-il de nous ?",
        aide: 'Le périmètre de la mission se dessine ici.',
        liste: FICHE_AMO.besoins },
      { cle: 'risques', famille: 'f-risques', court: 'Risques',
        titre: 'Quels risques et contraintes ?',
        aide: "Ils pèsent sur la cotation de complexité, à l'étape suivante.",
        liste: FICHE_AMO.risques },
    ] },
    { court: 'Budget', volets: [
      { champs: true, famille: 'f-chiffres', court: 'Budget',
        titre: 'Budget et calendrier',
        aide: 'Le budget travaux commande la cotation : il est obligatoire.' },
    ] },
  ];

  // ⚠ CES DEUX VARIABLES NE SONT PAS DANS `v` : `v` est ce qui s'enregistre, et
  // la question ouverte n'a rien a faire dans la base. Elles vivent le temps de
  // la fiche, comme `v.pas`... qui, lui, y est deja pour d'autres raisons.
  let sousPas = 0;
  // `glisse` ne vaut vrai QUE quand la question change. Cocher une pastille
  // redessine tout l'ecran : sans ce drapeau, l'animation d'entree rejouait a
  // chaque clic et la carte clignotait.
  let glisse = false;
  // ⚠ UNE NOUVELLE ETAPE SE LIT DEPUIS SON HAUT (11/12/2026 : « quand je fais
  // l'etape suivante ca ne remonte pas la page de la fiche projet, ce n'est pas
  // pratique »). Sur telephone la feuille defile ; on touche « suivant » tout en
  // bas, l'etape d'apres s'affiche, et le regard reste au bas d'un ecran qu'on
  // n'a pas encore lu.
  // ⚠ UN DRAPEAU, PAS UN REMONTE-TOUT DANS `dessine` : la fiche se redessine a
  // chaque pastille cochee et a chaque champ qui change d'avis. Remonter a
  // chaque dessin arracherait la page des doigts en pleine saisie. Seuls les
  // gestes qui CHANGENT D'ECRAN le levent.
  let remonter = false;
  // Le conteneur qui defile n'est pas le meme partout : la feuille
  // (`.modal-body`) sur telephone, le fond de la fenetre (`.modal-backdrop`)
  // sur ordinateur. On remonte le premier ancetre qui defile pour de bon.
  const remonterLaFeuille = () => {
    for (let el = corps.parentElement; el && el !== document.body; el = el.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1) {
        el.scrollTop = 0;
        return;
      }
    }
    window.scrollTo(0, 0);
  };

  const allerSousPas = (n) => { sousPas = n; glisse = true; remonter = true; dessine(); };

  const champsChiffresAmo = () => `
    <div class="mf-grille">
      <label class="mail-champ plein"><span>Description du projet</span>
        <textarea id="fp-description" rows="3" placeholder="Ce que le client veut obtenir, dans ses mots.">${esc(v.description)}</textarea></label>
      <label class="mail-champ"><span>Budget travaux TTC estimé *</span>
        <input type="number" id="fp-budget" min="0" step="1000" value="${esc(v.budget_ht)}" placeholder="200000"></label>
      <label class="mail-champ"><span>Budget maximum client</span>
        <input type="number" id="fp-budgetmax" min="0" step="1000" value="${esc(v.budget_max)}" placeholder="230000"></label>
      <label class="mail-champ"><span>Démarrage souhaité</span>
        <input type="date" id="fp-debut" value="${esc(v.date_debut)}"></label>
      <label class="mail-champ"><span>Fin souhaitée</span>
        <input type="date" id="fp-fin" value="${esc(v.date_fin)}"></label>
    </div>`;

  const ecran3Amo = () => {
    const q = QUESTIONS_AMO[sousPas] || QUESTIONS_AMO[0];
    return `
    <div class="fp-carte fpq-carte">
      <div class="fpq-jauge">${QUESTIONS_AMO.map((x, i) => `
        <button type="button" data-sq="${i}" title="${esc(x.volets.map(o => o.titre).join(' · '))}"
          class="${i < sousPas ? 'est-faite' : i === sousPas ? 'est-ici' : ''}"><i></i><b>${esc(x.court)}</b></button>`).join('')}</div>

      <div class="fpq-corps${glisse ? ' fpq-glisse' : ''}">${q.volets.map(o => `
        <div class="fpq-volet">
          <div class="fpq-tete">
            <span class="fpq-rond">${iconeTravaux(o.famille, 23)}</span>
            <span><h3>${esc(o.titre)}</h3><p>${esc(o.aide)}</p></span>
          </div>
          ${o.champs ? champsChiffresAmo() : chipsIllustrees(o.cle, o.liste)}
        </div>`).join('')}</div>
    </div>

    ${/* ⚠ LE RAPPEL GARDE SES QUATRE COMPTEURS, un par liste, meme si les
          ecrans ne sont plus que trois : c'est le nombre de postes coches qu'on
          vient y lire, pas le nombre d'ecrans. Chacun ramene a SON ecran. */ ''}
    <div class="fpq-recap">${QUESTIONS_AMO.flatMap((x, i) => x.volets
      .filter(o => !o.champs)
      .map(o => `
      <button type="button" data-sq="${i}" class="${v[o.cle].length ? '' : 'est-vide'}"
        title="Revenir à « ${esc(o.titre)} »">${iconeTravaux(o.famille, 14)}${esc(o.court)} <b>${v[o.cle].length}</b></button>`)).join('')}</div>`;
  };

  // ------------------------------------------------------- 3. l'identification
  // ⚠ ELLE EST PASSEE EN DERNIER (29/09/2026). On qualifie la mission, puis on
  // prend les coordonnees - l'ordre d'un appel, pas celui d'un fichier.
  const ecranIdentification = () => `
    <div class="fp-carte">
    <div class="mf-bloc-titre">${v.mission === 'amo' ? 'I' : 'I'}. Identification</div>
    <div class="mf-grille">
      ${champ('fp-nom', 'Nom *', v.nom, 'placeholder="Dupont, ou SCI Les Oliviers"')}
      ${champ('fp-prenom', 'Prénom', v.prenom, 'placeholder="Marie"')}
      ${champ('fp-tel', 'Téléphone', v.telephone, 'placeholder="06 12 34 56 78"')}
      ${champ('fp-email', 'E-mail', v.email, 'type="email" placeholder="contact@exemple.fr"')}
      <label class="mail-champ"><span>Origine du lead</span>
        <select id="fp-canal">
          ${CANAUX_COURANTS.map(x => `<option ${x === v.canal ? 'selected' : ''}>${esc(x)}</option>`).join('')}
          <optgroup label="Autres canaux">${CHANNELS.filter(x => !CANAUX_COURANTS.includes(x)).map(x => `<option ${x === v.canal ? 'selected' : ''}>${esc(x)}</option>`).join('')}</optgroup>
        </select></label>
      <label class="mail-champ" id="fp-apporteur-champ"${v.canal === 'Partenaire / apporteur' ? '' : ' hidden'}><span>Apporteur</span>
        <select id="fp-apporteur"><option value="">— Choisir l’apporteur —</option>
          ${apporteursBtp().map(o => `<option value="${esc(o.id)}"${o.id === v.apporteur_id ? ' selected' : ''}>${esc(o.name)}${o.partner_job ? ` · ${esc(o.partner_job)}` : ''}</option>`).join('')}
        </select>${apporteursBtp().length ? '' : '<em class="mf-aide">Aucun apporteur encore : ils se créent dans Prospection › Apporteurs d’affaires.</em>'}</label>
    </div>
    ${/* ⚠ L'ADRESSE DU BIEN SE REPREND D'UN GESTE (15/12/2026, Élodie) : elle
          est déjà saisie à la première étape, et c'est le plus souvent celle
          du client. Le bouton recopie, il ne lie pas : les trois champs restent
          à modifier pour un bailleur ou un acquéreur qui habite ailleurs. */
       (v.adresse || v.ville) ? `<button type="button" class="btn ghost sm fp-meme-adresse" id="fp-meme-adresse" style="margin: 4px 0 14px">Même adresse que le bien · ${esc([v.adresse, [v.code_postal, v.ville].filter(Boolean).join(' ')].filter(Boolean).join(', '))}</button>` : ''}
    ${adresse('fp-cl', 'Adresse du client', v.cl_adresse, v.cl_cp, v.cl_ville)}
    ${v.contact_id ? `<p class="mf-aide">Rattaché à la fiche contact de <b>${esc(contactName(db.byId('contacts', v.contact_id) || {}))}</b> — ce qui est corrigé ici y est reporté.</p>` : ''}

    </div>

    <div class="fp-carte">
    <div class="mf-bloc-titre">J. Profil du demandeur</div>
    ${chipsUn('profil', FICHE_EXPERTISE.profils, true)}
    <p class="mf-aide">Un seul profil : c'est lui qui dit à qui l'on parle, et souvent ce qui est en jeu.
    Acquéreur et vendeur n'attendent pas le même rapport.</p>
    </div>`;

  const ecran4Amo = () => {
    const score = scoreAmo();
    const faites = cotesFaitesAmo();
    const complet = faites === CRITERES_V5.length;

    // ⚠ TANT QUE RIEN N'EST COTE, ON N'AFFICHE AUCUN CHIFFRE (28/09/2026,
    // demande de Mickael). L'ecran s'ouvrait sur « 0 points sur 10 » et
    // « 5 % de taux suggéré », avec le champ du taux déjà rempli à 5 — une
    // suggestion présentée comme acquise alors qu'elle ne repose sur rien. On
    // lit alors un resultat qui n'existe pas, et pire : le taux se serait
    // enregistré tel quel sans que personne ne l'ait choisi.
    //
    // ⚠ « AUCUNE COTE » N'EST PAS « AUCUN CLIC » : budget, lots et durée se
    // DÉDUISENT de l'étape précédente. Des que l'un d'eux est connu, la
    // cotation existe et les chiffres reviennent — c'est `cotesFaitesAmo` qui
    // le dit, et c'est la meme fonction qui compte les criteres a l'ecran.
    //
    // Meme regle que la tuile de rentabilite du tableau de bord RGD : ne rien
    // savoir et valoir zero ne sont pas la meme chose.
    const aucuneCote = faites === 0;
    const sug = aucuneCote ? null : tauxSug();
    const taux = aucuneCote ? v.taux_final : tauxRetenu();
    // Sans cotation il n'y a pas d'ecart a justifier : `controleTaux` comparerait
    // le taux a un suggere inexistant et reclamerait un motif de derogation sur
    // un formulaire vierge.
    const ctrl = aucuneCote
      ? { ecart: false, motifManquant: false, validationDirection: false }
      : controleTaux(sug, taux, v.motif);
    const niv = niveauAmo();
    // ⚠ LE NIVEAU SE DÉDUIT DU SCORE, ET IL FAUT QUE ÇA SE VOIE (Élodie,
    // 11/12/2026 : « ce tableau de complexité je voudrais que ça déduise le
    // niveau de la mission »). La déduction existait déjà — `niveauAmo()`
    // retombe sur `niveauSuggere(score)`, vérifié à l'écran : score 5 cochait
    // bien « AMO étendue ». Mais elle ne se lisait QUE 320 px plus bas, dans une
    // rangée de trois cartes égales qui dit « choisis », pas « voilà ce que ta
    // cotation donne ». Le panneau porte donc le niveau à côté du score et du
    // taux, au même titre qu'eux ; les trois cartes restent le moyen d'en
    // retenir un autre.
    const nivSug = aucuneCote ? null : niveauSuggere(score);
    // Un niveau CHOISI ne doit pas s'annoncer « déduit » : on compare au suggéré.
    const nivForce = !!(nivSug && niv && niv.key !== nivSug.key);
    return `
    <div class="fp-carte fp-mx" style="--vif:var(--m);--vif-encre:var(--m-encre)">
    <div class="mf-bloc-titre">J. Complexité et honoraires</div>
    <p class="mx-intro">Répondez aux ${CRITERES_V5.length} questions : le score, le taux et les honoraires se
      calculent au fur et à mesure. Deux chargés d'affaires doivent arriver au même résultat sur le même dossier.</p>
    <div class="mx-corps">
      ${questionsComplexite({
        criteres: CRITERES_V5,
        cote: (c) => coteAmo(c.key),
        // ⚠ « DÉDUIT » N'EST PAS « COTÉ » : budget, lots et durée se lisent de l'étape
        // précédente tant que personne n'a cliqué. Le dire évite qu'on croie avoir
        // répondu — et un clic reprend la main sur la déduction, comme avant.
        deduit: (c) => (v.cotesAmo[c.key] === null || v.cotesAmo[c.key] === undefined) && coteAmo(c.key) !== null,
        ref: (c) => c.key,
      })}
      <aside class="mx-res">
        <p class="mx-res-lbl">Score de complexité</p>
        <p class="mx-res-score"><b>${aucuneCote ? '—' : score}</b><span>/ ${CRITERES_V5.length * 2}</span></p>
        <div class="mx-paliers">${MATRICE_AMO.paliers.map(p => `<div class="${!aucuneCote && sug === p.taux ? 'on' : ''}" style="flex:${p.max - p.min + 1}">
          <i></i><b>${p.taux} %</b><span>${p.min}–${p.max}</span></div>`).join('')}</div>
        ${aucuneCote
          ? '<p class="mx-res-taux vide">Répondez aux questions pour obtenir le taux.</p>'
          : `<p class="mx-res-taux">Taux suggéré : <b>${sug} %</b></p>`}
        ${!aucuneCote && !complet ? `<p class="mx-manque">Encore ${CRITERES_V5.length - faites} question${CRITERES_V5.length - faites > 1 ? 's' : ''} : taux et niveau provisoires.</p>` : ''}
        <div class="mx-niv">
          <p class="mx-res-lbl">Niveau de mission</p>
          ${aucuneCote
            ? '<p class="mx-niv-vide">Répondez aux questions pour obtenir le niveau.</p>'
            : `<p class="mx-niv-nom">${esc(niv ? niv.label : nivSug.label)}</p>
               <p class="mx-niv-src">${nivForce
                 ? `Choisi. La cotation suggère « ${esc(nivSug.label)} ».`
                 : 'Déduit du score. Pour en retenir un autre, voir plus bas.'}</p>`}
        </div>
        <div class="mx-calc">
          <p class="mx-res-lbl">Honoraires</p>
          ${champsHonoraires({ travaux: v.budget_ht, taux, idTravaux: 'fp-travaux2', idTaux: 'fp-taux' })}
          <div id="fp-hono">${resultatsHonoraires(v.budget_ht, taux, sug)}</div>
          ${ctrl.ecart ? `
            <label class="mail-champ plein" style="margin-top:10px"><span>Motif de la dérogation *</span>
              <input id="fp-motif" value="${esc(v.motif)}" placeholder="Ex. opération importante, décision commerciale validée"></label>` : ''}
          ${ctrl.validationDirection ? `<p class="mx-manque">Taux inférieur à ${ctrl.plancher} % : validation de la direction obligatoire.</p>` : ''}
        </div>
      </aside>
    </div>
    </div>

    <div class="fp-carte">
    <div class="mf-bloc-titre">Niveau de mission</div>
    <p class="mx-intro">${aucuneCote
      ? 'Le niveau se déduit du score de complexité ci-dessus, dès la première réponse.'
      : `Déduit du score : <b>${score}</b> sur ${CRITERES_V5.length * 2} donne « ${esc(nivSug.label)} ». Cliquez pour en retenir un autre.`}</p>
    <div class="mf-niveaux" style="${teinte()}">
      ${NIVEAUX_AMO.map(n => `
        <button type="button" class="mf-niveau ${niv && n.key === niv.key ? 'on' : ''}" data-niveau="${n.key}">
          <span class="mf-niveau-pts">${n.points} pts</span>
          <b>${esc(n.label)}${!aucuneCote && niveauSuggere(score).key === n.key ? '<em class="fa-suggere">suggéré</em>' : ''}</b>
          <span class="mf-niveau-txt">${esc(n.contenu)}</span>
        </button>`).join('')}
    </div>
    </div>`;
  };

  // ------------------------------------------------------------- le dessin
  const RENDU = {
    mission: () => ecranMission(),
    desordre: () => ecranDesordreTarif(),
    'amo-fond': () => ecran3Amo(),
    'amo-cote': () => ecran4Amo(),
    identification: () => ecranIdentification(),
  };

  const dessine = () => {
    // ⚠ LES SOUS-TITRES PRENNENT LA COULEUR DU METIER (06/10/2026, demande
    // d'Elodie : « que les sous-titres ressortent »). Violet pour l'expertise,
    // ambre pour l'AMO — les memes teintes que les pastilles et le kanban, pas
    // une seconde palette.
    //
    // ⚠ `encre` ET NON `couleur`, ET C'EST MESURE : l'orange de l'AMO
    // (#F09300) donne 2,37:1 sur blanc, illisible sur un intitule de 10,5 px
    // en capitales ; sa version assombrie (#9A5E00) monte a 5,28:1. Meme piege
    // que les grands chiffres des indicateurs, qui prennent `--accent-ink` et
    // jamais `--accent`.
    //
    // ⚠ C'EST POSE A CHAQUE REDESSIN, PAS UNE FOIS A L'OUVERTURE : le metier
    // se change au segment du premier ecran, et `dessine()` est le seul
    // passage oblige. Pose a l'ouverture, la couleur resterait celle du metier
    // de depart.
    corps.style.setProperty('--titre-metier', couleurMission(v.mission).encre);
    // ⚠ ET LA TEINTE DU METIER SUR LE CORPS (11/12/2026, Elodie : « quand on
    // selectionne un element, je voudrais qu'il soit orange au lieu de bleu »).
    // `.fa-chip.on` DEMANDE DEJA l'orange : sa regle dit `var(--m, var(--accent))`.
    // Elle sortait cyan (#E6F8FF borde de #00BBF6, releve a l'ecran) parce que la
    // teinte n'etait posee que sur le bandeau et la barre, jamais sur le corps :
    // la variable manquait et la regle retombait sur l'accent de l'espace BTP.
    // Rien a changer dans la feuille de style, il suffit que le metier soit la.
    // Pose au meme endroit que la ligne du dessus, et pour la meme raison : le
    // metier se change au premier ecran, `dessine()` est le seul passage oblige.
    const CM = couleurMission(v.mission);
    corps.style.setProperty('--m', CM.couleur);
    corps.style.setProperty('--m-clair', CM.clair);
    corps.style.setProperty('--m-encre', CM.encre);
    // ⚠ LA FEUILLE EST UN CALQUE, PAS UNE CARTE : elle remonte de 32 px sur le
    // bandeau (maquette E) et porte le fond gris sur lequel les cartes blanches
    // se détachent. CHAQUE ÉCRAN APPORTE SES CARTES, une par rubrique — les
    // emballer ici dans une carte unique aurait fait, à l'étape du désordre,
    // un pavé blanc de 1 700 px qui ne range rien.
    const dedans = RENDU[nomEcran()]();
    corps.innerHTML = bandeau()
      + `<div class="fp-feuille">${dedans}</div>`
      + barre();
    lier();
    // ⚠ DESARME L'ANIMATION : elle ne doit jouer qu'au dessin qui suit un
    // changement de question, pas aux suivants (une pastille cochee redessine).
    glisse = false;
    // Meme regle pour la remontee, et APRES le dessin : la hauteur du nouvel
    // ecran decide quel conteneur defile.
    if (remonter) { remonter = false; remonterLaFeuille(); }
  };

  // ⚠ ELLE NE FAIT RIEN HORS DE « Travaux et besoin » : appelee apres chaque
  // changement d'etape, elle aurait sinon arme l'animation d'entree sur des
  // ecrans qui n'ont pas de questions.
  const entreeSousPas = (n) => {
    if (nomEcran() !== 'amo-fond') return;
    sousPas = n; glisse = true;
  };

  const poser = (sel, cle) => { const el = corps.querySelector(sel); if (el) el.oninput = () => { v[cle] = el.value; }; };
  const choisir = (sel, cle) => { const el = corps.querySelector(sel); if (el) el.onchange = () => { v[cle] = el.value; }; };

  const lier = () => {
    // ⚠ ON PEUT ALLER DANS LES DEUX SENS (demande du 25/09/2026 : « avoir la
    // possibilité de passer d'une étape à une autre »). Les fiches découverte
    // ne laissaient revenir qu'en arrière ; corriger une adresse depuis la
    // dernière étape obligeait à tout reparcourir.
    corps.querySelectorAll('[data-pas]').forEach(b => b.onclick = () => {
      v.pas = Number(b.dataset.pas); entreeSousPas(0); remonter = true; dessine();
    });
    // La jauge des questions, et le rappel des familles sous la carte.
    corps.querySelectorAll('[data-sq]').forEach(b => b.onclick = () => allerSousPas(Number(b.dataset.sq)));
    corps.querySelector('#fp-retour')?.addEventListener('click', () => {
      if (nomEcran() === 'amo-fond' && sousPas > 0) return allerSousPas(sousPas - 1);
      v.pas -= 1;
      // ⚠ ON REVIENT SUR LA DERNIERE QUESTION, PAS SUR LA PREMIERE : remonter
      // depuis la cotation pour corriger un budget et retomber sur « Quels
      // travaux » aurait redemande quatre clics pour revenir ou l'on etait.
      entreeSousPas(QUESTIONS_AMO.length - 1); remonter = true; dessine();
    });
    corps.querySelector('#fp-suite')?.addEventListener('click', () => {
      // ⚠ PLUS DE CONTRÔLE DU NOM ICI : l'identification est passée en
      // DERNIER, il n'y a plus d'écran après elle. C'est `enregistrer` qui
      // exige le nom, et qui ramène sur la bonne étape s'il manque.
      // ⚠ LA PRESTATION SE VÉRIFIE ICI, ET CÔTÉ EXPERTISE SEULEMENT : c'est
      // elle qui commande le tarif de l'écran suivant, il n'y aurait rien à
      // montrer sans elle. Côté AMO le niveau se DÉDUIT de la cotation, et
      // l'exiger dès le premier écran ferait choisir un degré de charge avant
      // de connaître le budget, les lots et la durée.
      if (nomEcran() === 'mission' && v.mission !== 'amo' && !cleNiveau(v.niveau)) {
        return toast('Choisissez la prestation', 'warn');
      }
      // ⚠ TANT QU'IL RESTE UNE QUESTION, LE BOUTON NE CHANGE PAS D'ETAPE.
      if (nomEcran() === 'amo-fond' && sousPas < QUESTIONS_AMO.length - 1) {
        return allerSousPas(sousPas + 1);
      }
      v.pas += 1; entreeSousPas(0); remonter = true; dessine();
    });
    corps.querySelector('#fp-enregistrer')?.addEventListener('click', () => enregistrer(false));
    corps.querySelector('#fp-creer')?.addEventListener('click', () => enregistrer(true));

    corps.querySelectorAll('[data-chips]').forEach(g => {
      const cle = g.dataset.chips;
      g.querySelectorAll('.fa-chip').forEach(b => b.onclick = () => {
        const x = b.dataset.val;
        v[cle] = v[cle].includes(x) ? v[cle].filter(y => y !== x) : [...v[cle], x];
        dessine();
      });
    });
    corps.querySelectorAll('[data-chips-un]').forEach(g => {
      const cle = g.dataset.chipsUn;
      g.querySelectorAll('.fa-chip').forEach(b => b.onclick = () => { v[cle] = v[cle] === b.dataset.val ? '' : b.dataset.val; dessine(); });
    });

    const ecran = nomEcran();

    if (ecran === 'identification') {
      poser('#fp-nom', 'nom'); poser('#fp-prenom', 'prenom'); poser('#fp-tel', 'telephone');
      poser('#fp-email', 'email'); poser('#fp-cl-rue', 'cl_adresse'); poser('#fp-cl-cp', 'cl_cp');
      poser('#fp-cl-ville', 'cl_ville'); choisir('#fp-apporteur', 'apporteur_id');
      corps.querySelector('#fp-canal')?.addEventListener('change', (e) => {
        v.canal = e.target.value;
        corps.querySelector('#fp-apporteur-champ').hidden = v.canal !== 'Partenaire / apporteur';
      });
      corps.querySelector('#fp-meme-adresse')?.addEventListener('click', () => {
        [['#fp-cl-rue', 'cl_adresse', v.adresse], ['#fp-cl-cp', 'cl_cp', v.code_postal], ['#fp-cl-ville', 'cl_ville', v.ville]]
          .forEach(([sel, cle, val]) => { v[cle] = val || ''; const el = corps.querySelector(sel); if (el) el.value = v[cle]; });
      });
      return;
    }

    corps.querySelector('#fp-ouvrir-reperage')?.addEventListener('click', () => {
      v.reperageOuvert = true; dessine();
    });

    if (ecran === 'mission') {
      corps.querySelectorAll('[data-metier]').forEach(b => b.onclick = () => {
        const metier = b.dataset.metier;
        if (v.mission === metier) return;
        v.mission = metier;
        // ⚠ CHANGER DE METIER CHANGE LE DEROULE : les étapes de l'expertise
        // n'existent pas côté AMO. On replace l'affaire au départ du nouveau
        // métier plutôt que de la laisser à une étape qui n'a plus de colonne.
        const etapes = etapesDe(metier);
        if (!etapes.some(e => e.key === v.stage)) v.stage = etapes[0].key;
        // ⚠ LE NIVEAU APPARTIENT AU METIER : `exp_preachat` n'existe pas côté
        // AMO, le garder afficherait une prestation absente de la rangée et
        // ferait chercher un tarif dans la mauvaise grille.
        v.niveau = null;
        dessine();
      });
      // La prestation — CÔTÉ EXPERTISE SEULEMENT, la rangée n'existe pas en
      // AMO. Un second clic sur la carte retenue la désélectionne : c'est le
      // seul moyen de revenir à « rien de choisi » après s'être trompé.
      corps.querySelectorAll('[data-choix]').forEach(b => b.onclick = () => {
        v.niveau = cleNiveau(v.niveau) === b.dataset.choix ? null : b.dataset.choix;
        dessine();
      });
      poser('#fp-annee', 'annee'); poser('#fp-surface', 'surface'); poser('#fp-pieces', 'pieces');
      // ⚠ LA SURFACE ET LES PIÈCES SONT DANS LE RÉCAPITULATIF : sans ce
      // rappel, la barre du bas gardait « Maison » seul jusqu'au redessin
      // suivant, et le récapitulatif « vivant » ne vivait qu'à moitié.
      ['#fp-surface', '#fp-pieces'].forEach((sel) => {
        const el = corps.querySelector(sel);
        if (el) el.addEventListener('input', majRecap);
      });
      poser('#fp-bien-rue', 'adresse'); poser('#fp-bien-cp', 'code_postal'); poser('#fp-bien-ville', 'ville');
      // ⚠ LE TYPE DE BIEN REDESSINE, les autres listes non : lui seul change
      // L'ÉCRAN -- choisir « Immeuble » retire le champ « Nombre de pièces » (il
      // se saisit dans chaque appartement) et change le schéma de l'étape
      // suivante. Sans ça le champ restait là jusqu'au prochain redessin, et on
      // pouvait y taper un nombre qui n'allait nulle part.
      const selType = corps.querySelector('#fp-type');
      if (selType) selType.onchange = () => { v.type_bien = selType.value; dessine(); };
      choisir('#fp-occupation', 'occupation');
      choisir('#fp-visite', 'date_visite');
      choisir('#fp-stage', 'stage'); choisir('#fp-owner', 'owner_id');
      return;
    }

    if (ecran === 'desordre') {
      // ⚠ OUVRIR UN ESPACE REDESSINE L'ÉCRAN, donc on relit d'abord la note en
      // cours de frappe : `poser` n'écrit qu'au `input`, mais le panneau
      // disparaît avec le redessin et la saisie partirait avec lui.
      // ⚠ TOUT EST AU PLURIEL ICI (08/12/2026) : plusieurs espaces sont
      // ouverts à la fois, donc plusieurs grilles de motifs, plusieurs champs
      // de nom et plusieurs fiches dépliées coexistent. Un `querySelector` au
      // singulier n'aurait branché que le premier panneau.
      //
      // ⚠ CE QUI EST TAPÉ SE RELIT AVANT CHAQUE REDESSIN. Les champs qui
      // n'entraînent pas de redessin à la frappe — le constat, le nom d'une
      // pièce ajoutée, le désordre en cours de saisie — disparaîtraient avec
      // l'ancien HTML, et la saisie partirait avec eux.
      const avantRedessin = () => {
        corps.querySelectorAll('[data-dz-note]').forEach(ch => {
          const c = ch.closest('.fp-dz'); if (!c) return;
          const e = v.espaces[Number(c.dataset.i)];
          if (e) detail(e, c.dataset.mo).note = ch.value;
        });
        corps.querySelectorAll('[data-nom-espace]').forEach(ch => {
          const i = Number(ch.dataset.nomEspace);
          const e = v.espaces[i];
          if (e) renommeEspace(e, ch.value);
        });
        corps.querySelectorAll('[data-dz-libre]').forEach(ch => {
          v.dzLibre[ch.dataset.dzLibre] = ch.value;
        });
        // ⚠ LE NOM ET LES PIÈCES DE CHAQUE APPARTEMENT OUVERT AUSSI : taper
        // « 3e gauche » puis cliquer une pièce redessine, et sans cette reprise le
        // nom repartait à « Appartement 1 » sans un mot. Même raison que
        // `data-nom-espace` juste au-dessus, et il y en a UN PAR BLOC OUVERT.
        corps.querySelectorAll('[data-lot-nom]').forEach(ch => {
          const l = leLot(ch.dataset.lotNom); if (l) l.nom = ch.value;
        });
        corps.querySelectorAll('[data-lot-pieces]').forEach(ch => {
          const l = leLot(ch.dataset.lotPieces); if (l) l.pieces = ch.value;
        });
      };

      // ⚠ LA CASE D'UN APPARTEMENT N'EST PAS UN ESPACE : elle n'a pas d'indice
      // dans `v.espaces`, et son clic OUVRE SON BLOC SOUS CELUI DE L'IMMEUBLE
      // (08/12/2026, Élodie : « quand on fait + appartement je veux que ça
      // apparaisse en dessous de l'immeuble »). En FIN de liste, comme les
      // panneaux d'espace : le suivant se pose sous le précédent.
      corps.querySelectorAll('[data-lot]').forEach(b => b.onclick = () => {
        avantRedessin();
        const id = b.dataset.lot;
        v.lotsOuverts = v.lotsOuverts.includes(id)
          ? v.lotsOuverts.filter(x => x !== id) : [...v.lotsOuverts, id];
        dessine();
      });
      corps.querySelectorAll('[data-fermer-lot]').forEach(b => b.onclick = () => {
        avantRedessin();
        v.lotsOuverts = v.lotsOuverts.filter(x => x !== b.dataset.fermerLot);
        dessine();
      });
      corps.querySelector('#fp-ajout-lot')?.addEventListener('click', () => {
        avantRedessin();
        // ⚠ ON L'OUVRE TOUT DE SUITE : l'expert vient de dire qu'il visite cet
        // appartement, et une case vide de plus sur le plan demanderait un clic
        // pour commencer à le décrire -- « trop de clics » est l'un des quatre
        // griefs que cet écran doit corriger.
        const id = nouvelIdLot();
        v.lots = [...v.lots, { id, nom: `Appartement ${v.lots.length + 1}`, pieces: '' }];
        v.lotsOuverts = [...v.lotsOuverts, id];
        dessine();
        corps.querySelector(`[data-lot-nom="${id}"]`)?.focus();
      });
      // Le nom et le nombre de pièces de chaque appartement ouvert. Le nombre
      // REDESSINE (il crée les chambres), le nom non : il se retaperait à chaque
      // lettre, et `avantRedessin` le garde de toute façon.
      corps.querySelectorAll('[data-lot-nom]').forEach(ch => {
        ch.oninput = () => { const l = leLot(ch.dataset.lotNom); if (l) l.nom = ch.value; };
      });
      corps.querySelectorAll('[data-lot-pieces]').forEach(ch => {
        ch.oninput = () => { const l = leLot(ch.dataset.lotPieces); if (l) l.pieces = ch.value; };
        ch.onchange = () => { avantRedessin(); dessine(); };
      });

      corps.querySelectorAll('[data-espace]').forEach(b => b.onclick = () => {
        avantRedessin();
        const i = Number(b.dataset.espace);
        if (espaceEstOuvert(i)) {
          v.espacesOuverts = v.espacesOuverts.filter(x => x !== i);
          return dessine();
        }
        // ⚠ EN FIN DE LISTE, PAS À LA PLACE DU PRÉCÉDENT : « quand on
        // sélectionne une autre partie de la maison, je veux que ça s'affiche
        // en dessous du désordre juste avant comme une liste » (08/12/2026).
        v.espacesOuverts = [...v.espacesOuverts, i];
        // Ouvrir un espace déplie son premier désordre : laisser les fiches
        // toutes fermées ajouterait un clic à chaque espace, et « trop de
        // clics » est l'un des quatre griefs que cet écran doit corriger.
        v.desordresOuverts[i] = v.espaces[i]?.desordres?.[0] || null;
        dessine();
      });
      corps.querySelectorAll('[data-fermer-espace]').forEach(b => b.onclick = () => {
        avantRedessin();
        const i = Number(b.dataset.fermerEspace);
        v.espacesOuverts = v.espacesOuverts.filter(x => x !== i);
        dessine();
      });

      corps.querySelectorAll('[data-desordres]').forEach(grille => {
        const i = Number(grille.dataset.desordres);
        const e = v.espaces[i];
        grille.querySelectorAll('.fa-chip').forEach(b => b.onclick = () => {
          avantRedessin();
          const m = b.dataset.val;
          const avait = e.desordres.includes(m);
          e.desordres = avait ? e.desordres.filter(x => x !== m) : [...e.desordres, m];
          // Cocher un motif, c'est vouloir le décrire : sa fiche s'ouvre. Le
          // décocher referme la sienne sans en ouvrir une autre à sa place.
          if (!avait) v.desordresOuverts[i] = m;
          else if (v.desordresOuverts[i] === m) v.desordresOuverts[i] = null;
          dessine();
        });
      });

      // ------------------- le désordre écrit à la main, dans un espace ajouté
      const ajouteDesordreLibre = (i) => {
        const ch = corps.querySelector(`[data-dz-libre="${i}"]`);
        const m = (ch?.value || '').trim();
        if (!m) return ch?.focus();
        const e = v.espaces[i];
        // ⚠ PAS DEUX FOIS LE MÊME NOM DANS UN ESPACE : `e.details` est indexé
        // par le nom du motif, un doublon écrirait dans la même fiche et la
        // seconde saisie effacerait la première sans rien dire.
        if (e.desordres.includes(m)) return toast('Ce désordre est déjà dans cet espace', 'warn');
        avantRedessin();
        e.desordres = [...e.desordres, m];
        v.desordresOuverts[i] = m;
        v.dzLibre[i] = '';
        dessine();
      };
      corps.querySelectorAll('[data-dz-ajouter]').forEach(b => b.onclick = () => {
        ajouteDesordreLibre(Number(b.dataset.dzAjouter));
      });
      corps.querySelectorAll('[data-dz-libre]').forEach(ch => ch.onkeydown = (ev) => {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        ajouteDesordreLibre(Number(ch.dataset.dzLibre));
      });

      // ------------------------------------ la fiche dépliée d'un désordre
      corps.querySelectorAll('[data-desordre]').forEach(b => b.onclick = () => {
        avantRedessin();
        const c = b.closest('.fp-dz');
        const i = Number(c.dataset.i);
        v.desordresOuverts[i] = v.desordresOuverts[i] === c.dataset.mo ? null : c.dataset.mo;
        dessine();
      });
      corps.querySelectorAll('[data-dz-retirer]').forEach(b => b.onclick = () => {
        avantRedessin();
        const c = b.closest('.fp-dz');
        const i = Number(c.dataset.i); const mo = c.dataset.mo;
        const e = v.espaces[i];
        e.desordres = e.desordres.filter(x => x !== mo);
        // Sa fiche part avec lui : la garder ferait revenir une gravité et un
        // constat sur un désordre qu'on vient de retirer, s'il est réécrit.
        if (e.details) delete e.details[mo];
        if (v.desordresOuverts[i] === mo) v.desordresOuverts[i] = null;
        dessine();
      });

      corps.querySelectorAll('.fp-dz.est-ouvert').forEach(carte => {
        const i = Number(carte.dataset.i); const mo = carte.dataset.mo;
        const e = v.espaces[i];
        if (!e || !e.desordres.includes(mo)) return;
        const d = detail(e, mo);
        const q = (sel) => carte.querySelector(sel);
        const bascule = (sel, maj) => {
          q(sel)?.querySelectorAll('.fa-chip').forEach(b => b.onclick = () => {
            avantRedessin(); maj(b.dataset.val); dessine();
          });
        };
        bascule('[data-dz-gravite]', (x) => { d.gravite = d.gravite === x ? '' : x; });
        bascule('[data-dz-sinistre]', (x) => { d.sinistre = d.sinistre === x ? '' : x; });
        bascule('[data-dz-procedure]', (x) => {
          d.procedure = d.procedure.includes(x) ? d.procedure.filter(y => y !== x) : [...d.procedure, x];
        });
        // ⚠ LE LIBELLÉ SE FABRIQUE ICI (« Mars 2025 »), pas un format machine --
        // voir `litApparition`. Un mois sans année ne désigne rien : on attend
        // l'année avant d'écrire quoi que ce soit.
        const majApparition = () => {
          const mois = q('[data-dz-mois]')?.value || '';
          const an = q('[data-dz-annee]')?.value || '';
          d.apparition = an ? [mois, an].filter(Boolean).join(' ') : '';
        };
        q('[data-dz-mois]')?.addEventListener('change', majApparition);
        q('[data-dz-annee]')?.addEventListener('change', majApparition);
        const bu = q('[data-dz-butoir]');
        if (bu) bu.onchange = () => { d.butoir = bu.value; };
        const au = q('[data-dz-aupres]');
        if (au) au.onchange = () => { d.sinistre_aupres = au.value; };
        // ⚠ LA NOTE N'ENTRAÎNE PAS DE REDESSIN à la frappe : il détruirait le
        // champ et le curseur partirait avec. `avantRedessin` la relit avant
        // chaque redessin provoqué par autre chose.
        const note = q('[data-dz-note]');
        if (note) note.oninput = () => { d.note = note.value; };
        // Le dépôt propre au désordre. La catégorie du document porte l'espace
        // ET le motif (« Toiture · Infiltration ») : c'est elle qui le ramène
        // sur la bonne fiche en rouvrant l'affaire.
        const zone = q('[data-dz-depot]');
        if (zone) {
          const cat = zone.dataset.dzDepot;
          const input = zone.querySelector('[data-dz-input]');
          if (input) input.onchange = () => { ajouteFichiers(input.files, cat); input.value = ''; };
          // Sans `preventDefault` sur `dragover`, `drop` n'existe pas et le
          // navigateur ouvre le fichier dans l'onglet : le formulaire est perdu.
          ['dragenter', 'dragover'].forEach(ev => zone.addEventListener(ev, e2 => {
            e2.preventDefault(); zone.classList.add('survol');
          }));
          ['dragleave', 'drop'].forEach(ev => zone.addEventListener(ev, e2 => {
            e2.preventDefault(); zone.classList.remove('survol');
          }));
          zone.addEventListener('drop', e2 => ajouteFichiers(e2.dataTransfer?.files || [], cat));
        }
      });

      // ⚠ UN BOUTON PAR NIVEAU, ET L'ESPACE NAÎT DANS LE SIEN : un identifiant
      // unique ne suffisait plus dès que deux blocs sont à l'écran en même temps.
      corps.querySelectorAll('[data-ajout-espace]').forEach(b => b.onclick = () => {
        avantRedessin();
        const lotCible = b.dataset.ajoutEspace || undefined;
        // `ajoute: true` le protège du ménage : un espace créé à la main est
        // voulu, même vide, et le regénérer ne le retrouverait pas. C'est aussi
        // lui qui ouvre le champ de nom et le champ libre de désordre.
        // ⚠ SANS NOM, exprès : le champ reçoit le focus juste après, et un
        // « Espace 7 » à effacer d'abord est un geste de plus.
        // ⚠ `lot` : UN ESPACE AJOUTÉ DANS UN APPARTEMENT LUI APPARTIENT. Sans
        // cette marque il se serait posé au niveau de l'immeuble, donc
        // invisible depuis l'appartement où on vient de le créer.
        v.espaces.push({ nom: '', groupe: 'annexe', lot: lotCible,
          ajoute: true, desordres: [], gravite: '', note: '' });
        const i = v.espaces.length - 1;
        v.espacesOuverts = [...v.espacesOuverts, i];
        v.desordresOuverts[i] = null;
        dessine();
        corps.querySelector(`[data-nom-espace="${i}"]`)?.focus();
      });
      poser('#fp-description', 'description');
      // ⚠ LES CRITÈRES DU TARIF S'ÉCRIVENT À LA FRAPPE MAIS NE REDESSINENT QU'AU
      // `change` : recalculer le prix à chaque caractère ferait perdre le
      // curseur au milieu d'un nombre, et « 2 » clignoterait avant « 25 ».
      const critere = (sel, cle) => {
        const el = corps.querySelector(sel);
        if (!el) return;
        el.oninput = () => { v[cle] = el.value; };
        el.onchange = () => { v[cle] = el.value; dessine(); };
      };
      critere('#fp-distance', 'distance_km');
      critere('#fp-travaux-montant', 'travaux_montant');
      critere('#fp-nb-desordres', 'nb_desordres');
      critere('#fp-tarif', 'tarif');
      const coche = corps.querySelector('#fp-analyse-doc');
      if (coche) coche.onchange = () => { v.analyse_doc = coche.checked; dessine(); };
      lierDepot();
      return;
    }

    if (ecran === 'amo-fond') {
      poser('#fp-description', 'description');
      poser('#fp-budget', 'budget_ht'); poser('#fp-budgetmax', 'budget_max');
      choisir('#fp-debut', 'date_debut'); choisir('#fp-fin', 'date_fin');
      return;
    }

    // Reste l'écran de cotation AMO : les matrices.
    corps.querySelectorAll('[data-crit]').forEach(td => {
      const coter = () => {
        const cle = td.dataset.crit; const n = Number(td.dataset.score);
        v.cotesAmo[cle] = v.cotesAmo[cle] === n ? null : n;
        dessine();
      };
      td.onclick = coter;
      td.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); coter(); } };
    });
    corps.querySelectorAll('[data-niveau]').forEach(b => b.onclick = () => { v.niveau = b.dataset.niveau; dessine(); });
    if (v.mission === 'amo') {
      poser('#fp-motif', 'motif');
      // ⚠ LA FRAPPE NE REDESSINE QUE LES RESULTATS.
      //
      // Redessiner tout l'ecran a chaque caractere detruit le champ et en
      // recree un autre : le curseur part avec l'ancien, et on ne peut plus
      // saisir qu'un chiffre a la fois. Signale par Mickael le 28/09/2026 sur
      // le montant des travaux TTC, qu'il fallait retaper dix fois.
      //
      // ⚠ LE REDESSIN COMPLET ATTEND LA SORTIE DU CHAMP (`change`), et il est
      // necessaire : c'est lui qui met a jour la cotation DEDUITE du budget
      // dans la matrice, le score, le taux suggere et le motif de derogation.
      // Se contenter de `input` laisserait la matrice affirmer une cotation
      // que le montant ne justifie plus.
      //
      // C'est la mecanique que l'ecran AMO portait depuis l'origine ; je l'ai
      // perdue en ecrivant la fiche projet. Ne pas la resimplifier.
      // ⚠ LA MEME REGLE QUE LE RENDU, sinon les deux se contredisent sous les
      // yeux : pendant la frappe les honoraires annonçaient 10 000 € calculés
      // sur un taux de 5 % que le champ ne montrait pas et que le score disait
      // « — ». `coteBudget` rend null tant que le montant vaut zéro, donc dès le
      // premier chiffre tapé la cotation existe et les résultats reviennent
      // d'eux-mêmes — sans attendre la sortie du champ.
      const majHono = () => {
        const z = corps.querySelector('#fp-hono');
        if (!z) return;
        const rien = cotesFaitesAmo() === 0;
        z.innerHTML = resultatsHonoraires(v.budget_ht,
          rien ? v.taux_final : tauxRetenu(), rien ? null : tauxSug());
      };
      const chTrav = corps.querySelector('#fp-travaux2');
      if (chTrav) {
        chTrav.oninput = () => { v.budget_ht = chTrav.value; majHono(); };
        chTrav.onchange = () => dessine();
      }
      const chTaux = corps.querySelector('#fp-taux');
      if (chTaux) {
        chTaux.oninput = () => { v.taux_final = chTaux.value === '' ? null : Number(chTaux.value); majHono(); };
        chTaux.onchange = () => dessine();
      }
    }
  };

  // ------------------------------------------------------- l'enregistrement
  // La copie complète de ce qui a été saisi. ⚠ Elle sert à REMPLIR le
  // formulaire la fois suivante, donc elle garde les cotations brutes : sans
  // elles, rouvrir la fiche repartirait d'une matrice vierge et le niveau
  // choisi n'aurait plus de justification visible.
  const copie = () => ({
    metier: v.mission,
    client: nomComplet() || '—', telephone: v.telephone, email: v.email,
    adresse_client: [v.cl_adresse, v.cl_cp, v.cl_ville].filter(Boolean).join(', '),
    canal: v.canal, profil: v.profil,
    type_bien: v.type_bien, annee: v.annee, surface: v.surface, pieces: v.pieces,
    occupation: v.occupation,
    adresse: [v.adresse, v.code_postal, v.ville].filter(Boolean).join(', '),
    motifs: motifsDesEspaces(), description: v.description,
    lots: v.lots,
    espaces: v.espaces || [], espaces_resume: resumeEspaces(v.espaces || [], v.lots),
    // La liste à plat des désordres, avec leur espace et leur détail. ⚠ C'est
    // ELLE que lit la fiche imprimée : `espaces` garde la forme du schéma,
    // celle-ci se lit en tableau sans connaître les espaces.
    desordres_detail: tousLesDesordres(),
    // ⚠ CES CINQ CHAMPS NE SE SAISISSENT PLUS, ILS SE DÉDUISENT des désordres
    // (07/12/2026) : plus ancienne apparition, plus proche échéance, union des
    // procédures. Ils RESTENT écrits parce que la fiche imprimée, la recherche
    // et les mails types les lisent — ce qui change, c'est qu'il n'y a plus
    // qu'un seul endroit où les écrire.
    ...historiqueMission(),
    evolution: v.evolution, securite: v.securite,
    documents: v.documents, controles: v.controles,
    cotesBrutes: { ...v.cotes },
    cotes: QUALIF_EXPERTISE.map(c => ({ label: c.label, valeurs: c.valeurs, cote: v.cotes[c.key] ?? null })),
    travaux: v.travaux, budget_ht: v.budget_ht, budget_max: v.budget_max,
    date_debut: v.date_debut, date_fin: v.date_fin,
    avancement: v.avancement, besoins: v.besoins, risques: v.risques,
    cotesAmo: { ...v.cotesAmo }, motif: v.motif,
    niveau: niveauRetenu()?.label || '—', points: niveauRetenu()?.points || 0,
    tarif: montant(),
    date_visite: v.date_visite,
    charge: users.find(u => u.id === v.owner_id)?.full_name || '—',
    etape: etapesDe(v.mission).find(e => e.key === v.stage)?.label || v.stage,
    etablie_le: new Date().toISOString().slice(0, 10),
  });

  async function enregistrer(fermer) {
    if (!v.nom.trim()) {
      // ⚠ PAS « v.pas = 1 » : l'identification n'est plus la première étape.
      // On revient sur l'écran qui porte le champ manquant, quel que soit
      // son rang dans le métier courant.
      v.pas = ECRANS().indexOf('identification') + 1;
      dessine(); return toast('Le nom du client est nécessaire', 'warn');
    }
    const niv = niveauRetenu();
    const champsClient = {
      last_name: v.nom.trim() || null, first_name: v.prenom.trim() || null,
      phone: v.telephone.trim() || null, email: v.email.trim() || null,
      address: v.cl_adresse.trim() || null, postal_code: v.cl_cp.trim() || null, city: v.cl_ville.trim() || null,
    };
    try {
      // ⚠ LE CONTACT NE REÇOIT QUE CE QUI A CHANGÉ. Réécrire les sept champs à
      // chaque enregistrement effacerait en silence ce qu'un autre écran a
      // rempli entre-temps.
      let contactId = v.contact_id;
      if (contactId) {
        const avant = db.byId('contacts', contactId) || {};
        const ecart = {};
        for (const [k, val] of Object.entries(champsClient)) if ((val || '') !== (avant[k] || '')) ecart[k] = val;
        if (!(avant.activities || []).includes(KEY)) ecart.activities = [...(avant.activities || []), KEY];
        if (Object.keys(ecart).length) await db.update('contacts', contactId, ecart);
      } else {
        const neuf = await db.insert('contacts', { ...champsClient, type: 'Prospect', activities: [KEY], channel: v.canal, owner_id: v.owner_id });
        contactId = neuf.id; v.contact_id = neuf.id;
      }

      const fiches = {
        type_mission: v.mission,
        niveau: niv?.key || null,
        type_bien: v.type_bien || null,
        contexte: v.profil || null,
        adresse: v.adresse.trim() || null,
        code_postal: v.code_postal.trim() || null,
        ville: v.ville.trim() || null,
        detail: v.description.trim() || null,
        problematique: (v.mission === 'amo' ? v.travaux : motifsDesEspaces()).join(', ') || null,
        date_visite: v.date_visite || null,
        // ⚠ LES CRITÈRES DU TARIF SONT ENREGISTRÉS, pas seulement le résultat :
        // sans eux, rouvrir la fiche repartirait d'un calcul vide et le montant
        // affiché n'aurait plus de justification lisible. Ils vont dans
        // `fields` et non dans la copie du questionnaire — c'est de la donnée
        // qui sert à calculer, pas une réponse d'entretien.
        distance_km: v.mission === 'expertise' ? (v.distance_km || null) : null,
        analyse_doc: v.mission === 'expertise' ? !!v.analyse_doc : null,
        travaux_montant: v.mission === 'expertise' ? (v.travaux_montant || null) : null,
        nb_desordres: v.mission === 'expertise' ? (v.nb_desordres || null) : null,
        date_rapport: v.date_rapport || null,
        montant_travaux: v.mission === 'amo' ? (Number(v.budget_ht) || null) : null,
        taux_amo: v.mission === 'amo' ? tauxRetenu() : null,
        // ⚠ L'URGENCE SE LIT SUR LA DATE BUTOIR DEPUIS LE 30/09/2026. Elle se
        // lisait sur « Risque sécurité immédiat ? », champ retiré de l'écran :
        // la laisser dessus l'aurait figée à « non » pour toujours, sans que
        // rien ne le dise. Le texte d'aide citait déjà les deux signaux, il n'en
        // reste qu'un.
        urgence: v.mission === 'expertise' && !!v.butoir,
        decouverte: copie(),
      };
      const titre = `${(v.mission === 'amo' ? v.travaux[0] : motifsDesEspaces()[0]) || (v.mission === 'amo' ? 'AMO' : 'Expertise')} — ${nomComplet()}`;
      const maintenant = new Date().toISOString();

      let id;
      if (existing) {
        // ⚠ `fields` est remplacé en bloc : on repart de l'existant, sinon la
        // facturation déjà saisie disparaîtrait à chaque enregistrement.
        const courant = db.byId('deals', existing.id);
        const patch = { contact_id: contactId, owner_id: v.owner_id, channel: v.canal,
          referrer_org_id: apporteurRetenu(),
          amount: montant(), fields: { ...courant.fields, ...fiches } };
        if (v.stage !== courant.stage) {
          Object.assign(patch, { stage: v.stage, stage_changed_at: maintenant,
            stage_history: [...(courant.stage_history || []), { stage: v.stage, at: maintenant }] });
        }
        await db.update('deals', existing.id, patch);
        id = existing.id;
        toast('Fiche projet enregistrée');
      } else {
        const deal = await db.insert('deals', {
          title: titre, activity: KEY, stage: v.stage, status: 'open',
          contact_id: contactId, owner_id: v.owner_id, channel: v.canal,
          referrer_org_id: apporteurRetenu(),
          amount: montant(), fields: fiches,
          stage_history: [{ stage: v.stage, at: maintenant }], stage_changed_at: maintenant,
        });
        id = deal.id;
        toast(v.mission === 'amo' ? 'Mission AMO créée' : 'Mission d’expertise créée');
      }
      // ⚠ LES FICHIERS PARTENT APRÈS L'AFFAIRE, jamais avant : ils se rattachent
      // à `id`, qui n'existe pas tant que l'insertion n'a pas eu lieu.
      await envoyerFichiers(id);
      if (fermer) closeModal(true);
      // Sans fermeture, le bloc doit montrer les fichiers désormais rattachés et
      // ne plus annoncer une attente qui n'a plus lieu.
      else redessineDepot();
      apres?.(id);
    } catch (err) {
      toast(err.message, 'err');
    }
  }

  dessine();
  return m;
}
