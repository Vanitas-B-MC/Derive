// Définitions des ennemis, élites et boss. Le comportement est dans ai.js.

export const ENEMIES = {
  rodeur: {
    id: 'rodeur', name: 'Rôdeur', ai: 'melee', cost: 10, weight: 10,
    hp: 85, dmg: 12, speed: 7.6, radius: 0.9, hitR: 1.0, hitY: 0.8, height: 1.4,
  },
  cracheur: {
    id: 'cracheur', name: 'Cracheur', ai: 'ranged', cost: 16, weight: 7,
    hp: 135, dmg: 14, speed: 4.6, radius: 1.0, hitR: 1.2, hitY: 1.3, height: 2.4,
  },
  meduse: {
    id: 'meduse', name: 'Méduse', ai: 'flyer', cost: 18, weight: 6, flying: true,
    hp: 75, dmg: 8, speed: 5.5, radius: 1.0, hitR: 1.1, hitY: 0, height: 1.4,
  },
  brute: {
    id: 'brute', name: 'Brute', ai: 'brute', cost: 48, weight: 3, minCoeff: 1.5,
    hp: 560, dmg: 26, speed: 4.4, radius: 1.8, hitR: 2.0, hitY: 2.2, height: 4.2,
  },
  // ------------------------------------------------------------- boss
  colosse: {
    id: 'colosse', name: 'Colosse de Basalte', title: 'Gardien de la balise', ai: 'colosse', boss: true,
    hp: 2600, dmg: 30, speed: 3.6, radius: 3.4, hitR: 3.6, hitY: 5, height: 10,
  },
  mere: {
    id: 'mere', name: 'Mère-Essaim', title: 'Reine des courants', ai: 'mere', boss: true, flying: true,
    hp: 2100, dmg: 16, speed: 5, radius: 3.0, hitR: 3.2, hitY: 0, height: 3,
  },
};

export const SPAWN_CARDS = ['rodeur', 'cracheur', 'meduse', 'brute'];

export const ELITES = {
  ardent: { id: 'ardent', name: 'Ardent', tint: [1.6, 0.6, 0.25], glow: [1, 0.45, 0.1], desc: 'Ses coups t\'enflamment.' },
  givre: { id: 'givre', name: 'Givré', tint: [0.55, 1.0, 1.7], glow: [0.5, 0.9, 1], desc: 'Te ralentit, explose en mourant.' },
  orage: { id: 'orage', name: 'Orageux', tint: [1.3, 1.3, 0.4], glow: [1, 1, 0.4], desc: 'Appelle la foudre sur toi.' },
};
export const ELITE_LIST = Object.keys(ELITES);
export const ELITE_HP = 4;
export const ELITE_DMG = 2;
export const ELITE_COST = 6;
