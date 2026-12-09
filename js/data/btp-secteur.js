// ---- Qui peut prendre une affaire BTP : les chargés d'affaires du secteur ----
// ⚠ DEMANDE D'ÉLODIE LE 09/12/2026 : « pour le responsable, je veux pouvoir
// cliquer sur "à attribuer" et une liste déroulante apparaît avec seulement les
// chargés d'affaires qui font partie du secteur, et en plus Mickael qui lui a
// tous les secteurs ».
//
// Le SECTEUR d'une affaire, c'est la commune du bien (`fields.ville`, et
// `fields.code_postal` quand il est connu). Celui d'un chargé d'affaires, ce
// sont les zones de sa fiche (`btp_charges_affaires.zones`) : un département
// entier, certains départements d'une région, certaines villes, ou un rayon
// autour d'une ville. Un chargé n'est proposé que s'il est relié à un compte du
// CRM (`profile_id`) : une affaire se confie à un compte, pas à une fiche.
//
// ⚠ LE FORMULAIRE DU SITE NE DONNE QUE LE NOM DE LA VILLE (« Gouvieux »), sans
// code postal. Le département se demande donc à geo.api.gouv.fr, une fois par
// ville ; sans réponse, on ne trie pas — mieux vaut proposer tous les chargés
// que n'en proposer aucun.
import { db } from './db.js';
import { REGIONS, departementsDuRayon, normal } from './zones-btp.js';

// Mickael a tous les secteurs. Il n'a pas de fiche de chargé d'affaires : c'est
// la direction, reconnue par son prénom — Élodie est aussi de la direction,
// mais elle, elle a une fiche et des zones, et c'est par elles qu'elle sort.
export const estMickael = (u) => u?.role === 'direction' && /^mick/i.test(u.full_name || '');

const depDuCp = (cp) => {
  const c = String(cp || '').replace(/\s/g, '');
  if (!/^\d{5}$/.test(c)) return null;
  if (c.startsWith('97')) return c.slice(0, 3);
  if (c.startsWith('20')) return Number(c) < 20200 ? '2A' : '2B';
  return c.slice(0, 2);
};

const communes = new Map();
// La commune du bien : son code INSEE, son département, son centre.
export function communeDuBien(fields = {}) {
  const ville = String(fields.ville || '').trim();
  const cp = String(fields.code_postal || '').replace(/\s/g, '');
  if (!ville && !cp) return Promise.resolve(null);
  const cle = `${normal(ville)}|${cp}`;
  if (!communes.has(cle)) {
    const q = cp && /^\d{5}$/.test(cp)
      ? `codePostal=${encodeURIComponent(cp)}`
      : `nom=${encodeURIComponent(ville)}`;
    const p = fetch(`https://geo.api.gouv.fr/communes?${q}&fields=nom,code,codeDepartement,centre,population&limit=20`)
      .then(r => (r.ok ? r.json() : []))
      .then(liste => {
        // Le nom exact d'abord, puis la plus peuplée : on cherche Nice, pas Nieul.
        const t = normal(ville);
        const tri = (liste || []).slice().sort((a, b) =>
          ((normal(b.nom) === t) - (normal(a.nom) === t)) || ((b.population || 0) - (a.population || 0)));
        const c = tri[0];
        if (!c) return depDuCp(cp) ? { dep: depDuCp(cp) } : null;
        return { nom: c.nom, code: c.code, dep: c.codeDepartement,
          lat: c.centre?.coordinates?.[1] ?? null, lon: c.centre?.coordinates?.[0] ?? null };
      })
      .catch(() => { communes.delete(cle); return depDuCp(cp) ? { dep: depDuCp(cp) } : null; });
    communes.set(cle, p);
  }
  return communes.get(cle);
}

const km = (a, b) => {
  const r = (x) => x * Math.PI / 180;
  const dLat = r(b.lat - a.lat), dLon = r(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
};

// Une zone couvre-t-elle la commune ?
function couvre(z, lieu) {
  const dep = lieu.dep;
  const dansLaZone = z.dep === dep || (REGIONS[z.dep] || []).includes(dep);
  if (z.mode === 'deps') return (z.deps || []).includes(dep);
  if (z.mode === 'villes') {
    return (z.villes || []).some(v => (v.code && lieu.code && v.code === lieu.code)
      || (lieu.nom && normal(v.nom) === normal(lieu.nom)));
  }
  if (z.mode === 'rayon' && z.rayon) {
    const r = z.rayon;
    if (r.lat != null && r.lon != null && lieu.lat != null && lieu.lon != null) {
      return km({ lat: r.lat, lon: r.lon }, lieu) <= (Number(r.km) || 20);
    }
    return departementsDuRayon(z.dep).includes(dep);
  }
  return dansLaZone;
}

// Les comptes à proposer : Mickael, puis les chargés dont une zone couvre le
// bien. `lieu` à null (ville inconnue ou introuvable) : tous les chargés.
export function candidatsDuSecteur(lieu) {
  const profils = db.t('profiles').filter(u => u.active !== false);
  const mickael = profils.filter(estMickael);
  const fiches = db.t('btp_charges_affaires').filter(c => c.actif !== false && c.profile_id);
  const retenues = lieu?.dep ? fiches.filter(c => (c.zones || []).some(z => couvre(z, lieu))) : fiches;
  const charges = retenues
    .map(c => profils.find(u => u.id === c.profile_id))
    .filter(u => u && !mickael.includes(u));
  return [...mickael, ...new Map(charges.map(u => [u.id, u])).values()];
}
