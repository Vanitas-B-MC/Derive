// Objets : ils se cumulent sans limite. Les effets sont lus par la simulation via count(id).

export const RARITY = {
  commun: { name: 'Commun', color: '#e8e8e8', glow: [0.95, 0.95, 0.95] },
  rare: { name: 'Rare', color: '#6fe08a', glow: [0.35, 1.0, 0.5] },
  legendaire: { name: 'Légendaire', color: '#ff5a5a', glow: [1.0, 0.3, 0.3] },
};

export const ITEMS = [
  // ---------------------------------------------------------------- communs
  { id: 'gachette', rarity: 'commun', glyph: '»', name: 'Gâchette nerveuse',
    short: 'Tire plus vite.', desc: '+15 % de vitesse d\'attaque (+15 % par exemplaire).' },
  { id: 'semelles', rarity: 'commun', glyph: '⇶', name: 'Semelles de vent',
    short: 'Cours plus vite.', desc: '+14 % de vitesse de déplacement (+14 %).' },
  { id: 'lentille', rarity: 'commun', glyph: '◎', name: 'Lentille fêlée',
    short: 'Chance de coup critique.', desc: '+10 % de chance de coup critique (+10 %). Un critique inflige le double.' },
  { id: 'mousse', rarity: 'commun', glyph: '❀', name: 'Mousse régénérante',
    short: 'Régénère tes PV.', desc: '+1,6 PV par seconde (+1,6).' },
  { id: 'plaque', rarity: 'commun', glyph: '⬢', name: 'Plaque de blindage',
    short: 'Réduit les dégâts subis.', desc: '+15 d\'armure (+15). 100 d\'armure divisent les dégâts par deux.' },
  { id: 'epine', rarity: 'commun', glyph: '✶', name: 'Épine barbelée',
    short: 'Chance de faire saigner.', desc: '10 % de chance (+10 %) d\'infliger une hémorragie : 240 % de dégâts en 3 s.' },
  { id: 'cellule', rarity: 'commun', glyph: '⬡', name: 'Cellule de bouclier',
    short: 'Un bouclier qui se recharge.', desc: 'Bouclier égal à 8 % de tes PV max (+8 %). Il se recharge après 7 s sans dégâts.' },
  { id: 'plume', rarity: 'commun', glyph: '⇡', name: 'Plume d\'altitude',
    short: 'Un saut de plus.', desc: '+1 saut en l\'air (+1).' },
  { id: 'belier', rarity: 'commun', glyph: '⚒', name: 'Bélier miniature',
    short: 'Frappe fort les ennemis en forme.', desc: '+75 % de dégâts (+75 %) contre les ennemis à plus de 90 % de leurs PV.' },
  { id: 'sangsue', rarity: 'commun', glyph: '♦', name: 'Sangsue de verre',
    short: 'Chaque coup te soigne.', desc: 'Chaque coup soigne 1 PV (+1), multiplié par le coefficient de la compétence.' },
  { id: 'piece', rarity: 'commun', glyph: '¤', name: 'Pièce porte-bonheur',
    short: 'Plus d\'or.', desc: '+20 % d\'or gagné (+20 %).' },
  { id: 'galvan', rarity: 'commun', glyph: '♥', name: 'Cœur galvanisé',
    short: 'Accélère après une élimination.', desc: 'Éliminer un ennemi donne +35 % de vitesse pendant 1,5 s (+1 s).' },
  { id: 'ration', rarity: 'commun', glyph: '✚', name: 'Ration de survie',
    short: 'Plus de PV max.', desc: '+25 PV max (+25).' },
  { id: 'viseur', rarity: 'commun', glyph: '⌖', name: 'Viseur de chasse',
    short: 'Plus de dégâts à distance.', desc: '+15 % de dégâts (+15 %) contre les ennemis à plus de 20 m.' },

  // ---------------------------------------------------------------- rares
  { id: 'meche', rarity: 'rare', glyph: '✹', name: 'Mèche incendiaire',
    short: 'Les ennemis éliminés explosent.', desc: 'Éliminer un ennemi provoque une explosion de 150 % dans un rayon de 7 m (+2,5 m), qui enflamme.' },
  { id: 'bobine', rarity: 'rare', glyph: 'ϟ', name: 'Bobine d\'arc',
    short: 'Chance d\'éclair en chaîne.', desc: '25 % de chance de lancer un éclair de 80 % qui rebondit sur 3 cibles (+2).' },
  { id: 'roquette', rarity: 'rare', glyph: '➹', name: 'Lance-roquette d\'épaule',
    short: 'Chance de tirer une roquette.', desc: '10 % de chance (+10 %) de tirer une roquette téléguidée de 300 %.' },
  { id: 'sablier', rarity: 'rare', glyph: '⧗', name: 'Sablier fendu',
    short: 'Recharges plus rapides.', desc: '-15 % de temps de recharge des compétences (multiplicatif).' },
  { id: 'propulseur', rarity: 'rare', glyph: '⇆', name: 'Propulseur de poche',
    short: 'Une esquive de plus.', desc: '+1 charge (+1) pour ta compétence utilitaire.' },
  { id: 'couronne', rarity: 'rare', glyph: '♛', name: 'Couronne d\'orage',
    short: 'La foudre frappe autour de toi.', desc: 'Toutes les 2 s, la foudre frappe un ennemi à moins de 25 m pour 200 % (+100 %).' },
  { id: 'lames', rarity: 'rare', glyph: '✣', name: 'Lames orbitales',
    short: 'Des lames tournent autour de toi.', desc: '2 lames (+1) tournent autour de toi et infligent 100 % de dégâts au contact.' },
  { id: 'cristal', rarity: 'rare', glyph: '❖', name: 'Cristal vampire',
    short: 'Soin à chaque élimination.', desc: 'Éliminer un ennemi soigne 8 PV (+6) et 2 % de tes PV max.' },
  { id: 'rage', rarity: 'rare', glyph: '☍', name: 'Rage contenue',
    short: 'Plus fort quand tu es blessé.', desc: 'Sous 50 % de PV : +40 % de vitesse d\'attaque (+40 %) et +20 % de vitesse.' },

  // ---------------------------------------------------------------- légendaires
  { id: 'oeil', rarity: 'legendaire', glyph: '◉', name: 'Œil de l\'abysse',
    short: 'Critiques dévastateurs.', desc: '+5 % de critique. Les critiques infligent ×3 au lieu de ×2 (+1).' },
  { id: 'drones', rarity: 'legendaire', glyph: '⋔', name: 'Essaim de drones',
    short: 'Des drones combattent avec toi.', desc: '3 drones (+2) tirent sur les ennemis proches pour 60 % de dégâts.' },
  { id: 'phenix', rarity: 'legendaire', glyph: '☀', name: 'Plume de phénix',
    short: 'Tu ressuscites une fois.', desc: 'À ta mort, tu renais avec tous tes PV. L\'objet est consommé.' },
  { id: 'noyau', rarity: 'legendaire', glyph: '☢', name: 'Noyau instable',
    short: 'Une explosion tous les 10 coups.', desc: 'Chaque 10e coup déclenche une explosion de 600 % (+300 %) dans un rayon de 12 m.' },
];

export const ITEM = Object.fromEntries(ITEMS.map((it) => [it.id, it]));
export const byRarity = (r) => ITEMS.filter((it) => it.rarity === r);

export const DROP_TABLES = {
  petit: [['commun', 79], ['rare', 20], ['legendaire', 1]],
  grand: [['rare', 80], ['legendaire', 20]],
  autel: [['commun', 60], ['rare', 32], ['legendaire', 8]],
  boss: [['rare', 100]],
  elite: [['commun', 70], ['rare', 30]],
};

export function rollItem(rnd, table) {
  const rarity = rnd.weighted(DROP_TABLES[table]);
  return rnd.pick(byRarity(rarity)).id;
}
