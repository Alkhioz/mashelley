import { emptyCharacterRPGState, type Character, type CharacterRPGState } from '../types';

const DB_NAME = 'mashelley_studio';
const DB_VERSION = 1;
const STORE_NAME = 'in_progress_character_states';

interface StoredChapterStates {
  key: string;
  workId: string;
  chapterId: string;
  states: Record<string, CharacterRPGState>;
  updatedAt: string;
}

function makeKey(workId: string, chapterId: string): string {
  return `${workId}::${chapterId}`;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function loadChapterCharacterStates(
  workId: string,
  chapterId: string,
): Promise<Record<string, CharacterRPGState>> {
  if (!workId || !chapterId) return {};
  try {
    const db = await openDB();
    return await new Promise<Record<string, CharacterRPGState>>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(makeKey(workId, chapterId));
      req.onsuccess = () => {
        const record = req.result as StoredChapterStates | undefined;
        resolve(record?.states || {});
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return {};
  }
}

export async function saveChapterCharacterStates(
  workId: string,
  chapterId: string,
  states: Record<string, CharacterRPGState>,
): Promise<void> {
  if (!workId || !chapterId) return;
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const payload: StoredChapterStates = {
        key: makeKey(workId, chapterId),
        workId,
        chapterId,
        states,
        updatedAt: new Date().toISOString(),
      };
      const req = store.put(payload);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore storage errors in restricted environments
  }
}

export async function clearChapterCharacterStates(workId: string, chapterId: string): Promise<void> {
  if (!workId || !chapterId) return;
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(makeKey(workId, chapterId));
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}

function splitSemiList(val?: string): string[] {
  if (!val) return [];
  return val
    .split(/[;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function normalizeRPGState(s?: Partial<CharacterRPGState> | null): CharacterRPGState {
  const base = emptyCharacterRPGState();
  return {
    health_status: s?.health_status || '',
    energy_level: s?.energy_level || '',
    emotional_state: s?.emotional_state || '',
    status: s?.status,
    current_location_id: s?.current_location_id !== undefined ? s.current_location_id : undefined,
    conditions: Array.isArray(s?.conditions) ? s.conditions.map((c) => ({ ...c })) : base.conditions,
    possessions: Array.isArray(s?.possessions) ? [...s.possessions] : base.possessions,
    known_facts: Array.isArray(s?.known_facts) ? [...s.known_facts] : base.known_facts,
    custom_flags: s?.custom_flags ? { ...s.custom_flags } : base.custom_flags,
  };
}

export function seedCharacterRPGState(char: Character): CharacterRPGState {
  const rpg = normalizeRPGState(char.rpg_state);
  const mut = char.character_profile?.mutable_state;

  const conditions = [...rpg.conditions];
  if (conditions.length === 0 && mut?.current_injuries?.trim()) {
    for (const part of splitSemiList(mut.current_injuries)) {
      conditions.push({
        name: part,
        category: 'injury',
        severity: 'moderate',
        notes: 'Seeded from character sheet',
        source: 'Character sheet',
      });
    }
  }

  return {
    health_status: rpg.health_status || (conditions.some((c) => c.category === 'injury') ? 'Injured' : 'Healthy'),
    energy_level: rpg.energy_level || 'Rested',
    emotional_state: rpg.emotional_state || mut?.emotional_baseline || '',
    status: rpg.status || char.status,
    current_location_id:
      rpg.current_location_id !== undefined ? rpg.current_location_id : char.current_location_id ?? '',
    conditions,
    possessions: rpg.possessions.length > 0 ? rpg.possessions : splitSemiList(mut?.current_possessions),
    known_facts: rpg.known_facts.length > 0 ? rpg.known_facts : splitSemiList(mut?.current_knowledge),
    custom_flags: { ...rpg.custom_flags },
  };
}

function stableRPGState(s: CharacterRPGState): CharacterRPGState {
  const norm = normalizeRPGState(s);
  const sortedFlags: Record<string, string> = {};
  for (const k of Object.keys(norm.custom_flags).sort()) {
    sortedFlags[k] = norm.custom_flags[k];
  }
  return {
    health_status: norm.health_status.trim(),
    energy_level: norm.energy_level.trim(),
    emotional_state: norm.emotional_state.trim(),
    status: norm.status,
    current_location_id: norm.current_location_id ?? '',
    conditions: norm.conditions.map((c) => ({
      name: c.name.trim(),
      category: c.category,
      severity: c.severity,
      notes: c.notes.trim(),
      source: c.source.trim(),
    })),
    possessions: norm.possessions.map((p) => p.trim()).filter(Boolean),
    known_facts: norm.known_facts.map((f) => f.trim()).filter(Boolean),
    custom_flags: sortedFlags,
  };
}

export function rpgStatesEqual(a: CharacterRPGState, b: CharacterRPGState): boolean {
  return JSON.stringify(stableRPGState(a)) === JSON.stringify(stableRPGState(b));
}
