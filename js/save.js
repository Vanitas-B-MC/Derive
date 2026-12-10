// Sauvegarde locale : réglages, journal des objets découverts, records.
const KEY = 'derive.save.v1';

const DEFAULT = {
  settings: { sensitivity: 1, invertY: false, sfx: 0.8, music: 0.6, fov: 72, quality: 1, autoSprint: true, showFps: false },
  discovered: [],
  records: { runs: 0, wins: 0, bestStage: 0, bestTime: 0, kills: 0, fastestWin: 0 },
  last: { survivor: 'vigie', difficulty: 'tempete' },
  loadouts: {},
};

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULT);
    const data = JSON.parse(raw);
    return {
      settings: { ...DEFAULT.settings, ...(data.settings || {}) },
      discovered: Array.isArray(data.discovered) ? data.discovered : [],
      records: { ...DEFAULT.records, ...(data.records || {}) },
      last: { ...DEFAULT.last, ...(data.last || {}) },
      loadouts: data.loadouts && typeof data.loadouts === 'object' ? data.loadouts : {},
    };
  } catch {
    return structuredClone(DEFAULT);
  }
}

export function writeSave(save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // stockage indisponible (navigation privée...) : on continue sans sauvegarder
  }
}
