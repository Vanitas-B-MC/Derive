// Les survivants jouables. Chaque emplacement propose plusieurs compétences (voir skills.js).

export const SURVIVORS = {
  vigie: {
    id: 'vigie',
    name: 'Vigie',
    role: 'Tireuse polyvalente',
    lore: 'Éclaireuse du convoi. Elle préfère ne jamais rester immobile.',
    tips: 'Garde tes distances et utilise la glissade pour tirer en te déplaçant.',
    color: '#f0a040',
    hp: 110, hpLvl: 33, regen: 1.0, regenLvl: 0.2, dmg: 12, dmgLvl: 2.4,
    speed: 7.2, armor: 0, jump: 12.5,
    cam: { side: 0.85, up: 1.9, dist: 6.2 },
    skills: {
      primary: ['double', 'carabine'],
      secondary: ['perforant', 'eclat'],
      utility: ['plongeon', 'glissade'],
      special: ['grenade', 'suppression'],
    },
  },
  bastion: {
    id: 'bastion',
    name: 'Bastion',
    role: 'Colosse de près',
    lore: 'Ancien docker orbital. Son armure pèse plus lourd que lui.',
    tips: 'Fonce au contact. Le grappin projette loin si tu lâches au bon moment.',
    color: '#5ab0e0',
    hp: 165, hpLvl: 48, regen: 1.2, regenLvl: 0.25, dmg: 12, dmgLvl: 2.4,
    speed: 6.7, armor: 20, jump: 12,
    cam: { side: 1.15, up: 2.3, dist: 7.4 },
    skills: {
      primary: ['chevrotine', 'clous'],
      secondary: ['onde', 'harpon'],
      utility: ['charge', 'grappin'],
      special: ['sismique', 'surcharge'],
    },
  },
  traqueuse: {
    id: 'traqueuse',
    name: 'Traqueuse',
    role: 'Archère mobile',
    lore: 'Elle chassait sur trois lunes avant le naufrage. Ses flèches trouvent toujours leur cible.',
    tips: 'Ses flèches visent toutes seules : tu peux tirer en sprintant. Fragile, ne reste jamais au contact.',
    color: '#c070ff',
    hp: 90, hpLvl: 27, regen: 1.0, regenLvl: 0.2, dmg: 12, dmgLvl: 2.4,
    speed: 7.6, armor: 0, jump: 12.5,
    cam: { side: 0.85, up: 1.9, dist: 6.2 },
    skills: {
      primary: ['fleche', 'rafale'],
      secondary: ['glaive', 'javelot'],
      utility: ['clignement', 'phase'],
      special: ['pluie', 'baliste'],
    },
  },
  lame: {
    id: 'lame',
    name: 'Lame',
    role: 'Duelliste au sabre',
    lore: 'Personne ne sait d\'où il vient. Il arrivait toujours avant l\'ennemi.',
    tips: 'L\'assaut fulgurant s\'enchaîne trois fois et se recharge en touchant. Les esquives te rendent intouchable.',
    color: '#5af0c0',
    hp: 120, hpLvl: 36, regen: 1.0, regenLvl: 0.2, dmg: 12, dmgLvl: 2.4,
    speed: 7.3, armor: 10, jump: 12.5,
    cam: { side: 0.8, up: 1.9, dist: 6.0 },
    skills: {
      primary: ['taille', 'estoc'],
      secondary: ['uppercut', 'tourbillon'],
      utility: ['fulgurant', 'focalise'],
      special: ['evisceration', 'ombres'],
    },
  },
};

export const SURVIVOR_LIST = Object.values(SURVIVORS);
export const SLOTS = ['primary', 'secondary', 'utility', 'special'];
export const SLOT_NAMES = { primary: 'Principale', secondary: 'Secondaire', utility: 'Utilitaire', special: 'Spéciale' };
export const SLOT_KEYS = { primary: 'Clic G.', secondary: 'Clic D.', utility: 'Maj', special: 'R' };

export function defaultLoadout(id) {
  const s = SURVIVORS[id];
  return Object.fromEntries(SLOTS.map((k) => [k, s.skills[k][0]]));
}

export function sanitizeLoadout(id, lo = {}) {
  const s = SURVIVORS[id];
  const out = {};
  for (const k of SLOTS) out[k] = s.skills[k].includes(lo[k]) ? lo[k] : s.skills[k][0];
  return out;
}
