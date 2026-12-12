import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { CharacterCondition, CharacterRPGState, StoryLocation } from '../types';

const CONDITION_CATEGORIES = ['injury', 'status_effect', 'buff', 'debuff', 'psychological'];
const CONDITION_SEVERITIES = ['minor', 'moderate', 'severe', 'critical'];

export function CharacterRPGStateEditor({
  value,
  onChange,
  locations,
  showStatusAndLocation = false,
}: {
  value: CharacterRPGState;
  onChange: (next: CharacterRPGState) => void;
  locations: StoryLocation[];
  showStatusAndLocation?: boolean;
}) {
  const [condName, setCondName] = useState('');
  const [condCat, setCondCat] = useState<string>('injury');
  const [condSev, setCondSev] = useState<string>('moderate');
  const [condNotes, setCondNotes] = useState('');

  const [newPossession, setNewPossession] = useState('');
  const [newFact, setNewFact] = useState('');
  const [flagKey, setFlagKey] = useState('');
  const [flagVal, setFlagVal] = useState('');

  const addCondition = () => {
    const name = condName.trim();
    if (!name) return;
    const nextCond: CharacterCondition = {
      name,
      category: condCat,
      severity: condSev,
      notes: condNotes.trim(),
      source: showStatusAndLocation ? 'Draft scene' : 'Story Bible',
    };
    onChange({
      ...value,
      conditions: [...(value.conditions || []), nextCond],
    });
    setCondName('');
    setCondNotes('');
  };

  const removeCondition = (idx: number) => {
    onChange({
      ...value,
      conditions: (value.conditions || []).filter((_, i) => i !== idx),
    });
  };

  const addListItem = (field: 'possessions' | 'known_facts', raw: string, clear: () => void) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const existing = value[field] || [];
    if (!existing.includes(trimmed)) {
      onChange({ ...value, [field]: [...existing, trimmed] });
    }
    clear();
  };

  const removeListItem = (field: 'possessions' | 'known_facts', idx: number) => {
    onChange({
      ...value,
      [field]: (value[field] || []).filter((_, i) => i !== idx),
    });
  };

  const addFlag = () => {
    const k = flagKey.trim();
    if (!k) return;
    onChange({
      ...value,
      custom_flags: {
        ...(value.custom_flags || {}),
        [k]: flagVal.trim(),
      },
    });
    setFlagKey('');
    setFlagVal('');
  };

  const removeFlag = (k: string) => {
    const nextFlags = { ...(value.custom_flags || {}) };
    delete nextFlags[k];
    onChange({ ...value, custom_flags: nextFlags });
  };

  const severityBadgeClass = (sev: string) => {
    switch (sev) {
      case 'critical':
        return 'bg-red-100 text-red-900 border-red-200';
      case 'severe':
        return 'bg-orange-100 text-orange-900 border-orange-200';
      case 'moderate':
        return 'bg-amber-100 text-amber-900 border-amber-200';
      default:
        return 'bg-stone-100 text-stone-700 border-stone-200';
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="grid gap-2.5 sm:grid-cols-3">
        {showStatusAndLocation && (
          <>
            <div>
              <label className="block font-medium text-stone-600 mb-1">Life Status</label>
              <select
                value={value.status || 'alive'}
                onChange={(e) =>
                  onChange({
                    ...value,
                    status: e.target.value as CharacterRPGState['status'],
                  })
                }
                className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="alive">Alive</option>
                <option value="dead">Dead</option>
                <option value="missing">Missing</option>
                <option value="unknown">Unknown</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-medium text-stone-600 mb-1">Current Location</label>
              <select
                value={value.current_location_id || ''}
                onChange={(e) => onChange({ ...value, current_location_id: e.target.value })}
                className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="">Unspecified</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        <div>
          <label className="block font-medium text-stone-600 mb-1">Health Status</label>
          <input
            value={value.health_status}
            onChange={(e) => onChange({ ...value, health_status: e.target.value })}
            placeholder="Healthy, Wounded, Bleeding..."
            className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
          />
        </div>
        <div>
          <label className="block font-medium text-stone-600 mb-1">Energy / Stamina</label>
          <input
            value={value.energy_level}
            onChange={(e) => onChange({ ...value, energy_level: e.target.value })}
            placeholder="Rested, Fatigued, Exhausted..."
            className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
          />
        </div>
        <div>
          <label className="block font-medium text-stone-600 mb-1">Emotional State</label>
          <input
            value={value.emotional_state}
            onChange={(e) => onChange({ ...value, emotional_state: e.target.value })}
            placeholder="Guarded, Suspicious, Steady..."
            className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
          />
        </div>
      </div>

      {/* Active Conditions & Injuries */}
      <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50/70 p-3">
        <div className="font-semibold text-stone-700">
          Active Conditions, Injuries &amp; Effects ({(value.conditions || []).length})
        </div>

        {(value.conditions || []).length > 0 && (
          <div className="space-y-1.5">
            {value.conditions.map((cond, idx) => (
              <div
                key={idx}
                className="flex items-start justify-between gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-2"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-stone-900">{cond.name}</span>
                    <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] uppercase text-stone-600">
                      {cond.category}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] uppercase ${severityBadgeClass(
                        cond.severity,
                      )}`}
                    >
                      {cond.severity}
                    </span>
                  </div>
                  {cond.notes && <div className="text-stone-600">{cond.notes}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => removeCondition(idx)}
                  className="text-stone-400 hover:text-red-600 p-0.5 cursor-pointer shrink-0"
                  title="Remove condition"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="grid gap-2 sm:grid-cols-12 pt-1">
          <input
            value={condName}
            onChange={(e) => setCondName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addCondition();
              }
            }}
            placeholder="Condition / injury (e.g., Sprained left ankle)"
            className="sm:col-span-4 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs"
          />
          <select
            value={condCat}
            onChange={(e) => setCondCat(e.target.value)}
            className="sm:col-span-2 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs"
          >
            {CONDITION_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={condSev}
            onChange={(e) => setCondSev(e.target.value)}
            className="sm:col-span-2 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs"
          >
            {CONDITION_SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <input
            value={condNotes}
            onChange={(e) => setCondNotes(e.target.value)}
            placeholder="Notes / impact..."
            className="sm:col-span-3 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={addCondition}
            disabled={!condName.trim()}
            className="sm:col-span-1 inline-flex items-center justify-center rounded-lg bg-stone-900 px-2 py-1.5 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-40 cursor-pointer"
            title="Add condition"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Possessions & Known Facts */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2 rounded-xl border border-stone-200 p-3 bg-white">
          <div className="font-semibold text-stone-700">Possessions ({(value.possessions || []).length})</div>
          <div className="flex flex-wrap gap-1.5">
            {(value.possessions || []).map((p, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] text-stone-800"
              >
                {p}
                <button
                  type="button"
                  onClick={() => removeListItem('possessions', idx)}
                  className="text-stone-400 hover:text-red-600 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-1.5">
            <input
              value={newPossession}
              onChange={(e) => setNewPossession(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addListItem('possessions', newPossession, () => setNewPossession(''));
                }
              }}
              placeholder="Add carried item..."
              className="flex-1 rounded-lg border border-stone-300 px-2 py-1 text-xs"
            />
            <button
              type="button"
              onClick={() => addListItem('possessions', newPossession, () => setNewPossession(''))}
              disabled={!newPossession.trim()}
              className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40 cursor-pointer"
            >
              Add
            </button>
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-stone-200 p-3 bg-white">
          <div className="font-semibold text-stone-700">Known Facts ({(value.known_facts || []).length})</div>
          <div className="space-y-1 max-h-28 overflow-y-auto">
            {(value.known_facts || []).map((fact, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-1.5 rounded bg-stone-50 px-2 py-1 text-[11px] text-stone-800"
              >
                <span className="truncate">{fact}</span>
                <button
                  type="button"
                  onClick={() => removeListItem('known_facts', idx)}
                  className="text-stone-400 hover:text-red-600 cursor-pointer shrink-0"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex gap-1.5">
            <input
              value={newFact}
              onChange={(e) => setNewFact(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addListItem('known_facts', newFact, () => setNewFact(''));
                }
              }}
              placeholder="Add known clue or fact..."
              className="flex-1 rounded-lg border border-stone-300 px-2 py-1 text-xs"
            />
            <button
              type="button"
              onClick={() => addListItem('known_facts', newFact, () => setNewFact(''))}
              disabled={!newFact.trim()}
              className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40 cursor-pointer"
            >
              Add
            </button>
          </div>
        </div>
      </div>

      {/* Custom Flags */}
      <div className="space-y-2 rounded-xl border border-stone-200 p-3 bg-white">
        <div className="font-semibold text-stone-700">
          Custom RPG Flags ({Object.keys(value.custom_flags || {}).length})
        </div>
        {Object.keys(value.custom_flags || {}).length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(value.custom_flags || {}).map(([k, v]) => (
              <span
                key={k}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-0.5 text-[11px]"
              >
                <span className="font-mono font-semibold text-stone-800">{k}:</span>
                <span className="text-stone-600">{v}</span>
                <button
                  type="button"
                  onClick={() => removeFlag(k)}
                  className="text-stone-400 hover:text-red-600 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="grid gap-1.5 sm:grid-cols-12">
          <input
            value={flagKey}
            onChange={(e) => setFlagKey(e.target.value)}
            placeholder="Flag key (e.g., ammo, disguise)"
            className="sm:col-span-5 rounded-lg border border-stone-300 px-2 py-1 text-xs"
          />
          <input
            value={flagVal}
            onChange={(e) => setFlagVal(e.target.value)}
            placeholder="Value (e.g., 3 rounds, harbor clerk)"
            className="sm:col-span-5 rounded-lg border border-stone-300 px-2 py-1 text-xs"
          />
          <button
            type="button"
            onClick={addFlag}
            disabled={!flagKey.trim()}
            className="sm:col-span-2 rounded-lg border border-stone-300 px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40 cursor-pointer"
          >
            Add Flag
          </button>
        </div>
      </div>
    </div>
  );
}
