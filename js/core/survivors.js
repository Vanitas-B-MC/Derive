// Les survivants jouables. La logique des compétences est dans skills.js.

export const SURVIVORS = {
  vigie: {
    id: 'vigie',
    name: 'Vigie',
    role: 'Tireuse agile',
    lore: 'Éclaireuse du convoi. Elle préfère ne jamais rester immobile.',
    color: '#f0a040',
    hp: 110, hpLvl: 33, regen: 1.0, regenLvl: 0.2, dmg: 12, dmgLvl: 2.4,
    speed: 7.2, armor: 0, jump: 12.5,
    skills: {
      primary: { key: 'Clic G.', name: 'Doublé', glyph: '⁑', cd: 0,
        desc: 'Tire en rafale avec deux pistolets : 100 % de dégâts par balle.' },
      secondary: { key: 'Clic D.', name: 'Trait perforant', glyph: '➶', cd: 3,
        desc: 'Un tir qui transperce tous les ennemis alignés : 350 % de dégâts.' },
      utility: { key: 'Maj', name: 'Roulade', glyph: '↻', cd: 4,
        desc: 'Roule sur 11 m. Tu es intouchable pendant la roulade.' },
      special: { key: 'R', name: 'Grenade à fragmentation', glyph: '✺', cd: 8,
        desc: 'Lance une grenade qui explose dans un rayon de 9 m : 700 % de dégâts.' },
    },
  },
  bastion: {
    id: 'bastion',
    name: 'Bastion',
    role: 'Colosse de près',
    lore: 'Ancien docker orbital. Son armure pèse plus lourd que lui.',
    color: '#5ab0e0',
    hp: 165, hpLvl: 48, regen: 1.2, regenLvl: 0.25, dmg: 12, dmgLvl: 2.4,
    speed: 6.7, armor: 20, jump: 12,
    skills: {
      primary: { key: 'Clic G.', name: 'Chevrotine', glyph: '⁂', cd: 0,
        desc: 'Tire 6 plombs en éventail : 55 % de dégâts chacun.' },
      secondary: { key: 'Clic D.', name: 'Onde de choc', glyph: '◗', cd: 4,
        desc: 'Repousse tout ce qui se trouve devant toi : 450 % de dégâts.' },
      utility: { key: 'Maj', name: 'Charge', glyph: '➤', cd: 6,
        desc: 'Fonce sur 15 m en renversant les ennemis : 300 % de dégâts. +100 d\'armure pendant la charge.' },
      special: { key: 'R', name: 'Frappe sismique', glyph: '⤓', cd: 10,
        desc: 'Bondit puis retombe lourdement : 900 % de dégâts dans un rayon de 11 m.' },
    },
  },
};

export const SURVIVOR_LIST = Object.values(SURVIVORS);
