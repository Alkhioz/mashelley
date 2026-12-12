import { Minus, Plus, SlidersHorizontal } from 'lucide-react';
import { usePreferences } from '../context/PreferencesContext';
import { emptySeedOptions, type SeedOptions } from '../types';
import type { TranslationKey } from '../i18n/en';

const COUNT_FIELDS: {
  key: 'characters_count' | 'locations_count' | 'objects_count' | 'lore_count';
  labelKey: TranslationKey;
}[] = [
  { key: 'characters_count', labelKey: 'seed.countCharacters' },
  { key: 'locations_count', labelKey: 'seed.countLocations' },
  { key: 'objects_count', labelKey: 'seed.countObjects' },
  { key: 'lore_count', labelKey: 'seed.countLore' },
];

const TOGGLE_FIELDS: {
  key:
    | 'include_protagonist'
    | 'include_villain'
    | 'include_mentor'
    | 'include_ally'
    | 'include_faction'
    | 'include_magic_or_tech'
    | 'include_mystery_hook';
  labelKey: TranslationKey;
}[] = [
  { key: 'include_protagonist', labelKey: 'seed.protagonist' },
  { key: 'include_villain', labelKey: 'seed.villain' },
  { key: 'include_mentor', labelKey: 'seed.mentor' },
  { key: 'include_ally', labelKey: 'seed.ally' },
  { key: 'include_faction', labelKey: 'seed.faction' },
  { key: 'include_magic_or_tech', labelKey: 'seed.magicOrTech' },
  { key: 'include_mystery_hook', labelKey: 'seed.mysteryHook' },
];

const MAX_SEED_COUNT = 8;

export function SeedOptionsControls({
  value,
  onChange,
  disabled = false,
}: {
  value: SeedOptions;
  onChange: (next: SeedOptions) => void;
  disabled?: boolean;
}) {
  const { t } = usePreferences();

  const hasAnyTarget =
    COUNT_FIELDS.some((f) => value[f.key] > 0) || TOGGLE_FIELDS.some((f) => value[f.key]);

  const setCount = (key: (typeof COUNT_FIELDS)[number]['key'], nextVal: number) => {
    const clamped = Math.max(0, Math.min(MAX_SEED_COUNT, nextVal));
    onChange({ ...value, [key]: clamped });
  };

  const toggleFlag = (key: (typeof TOGGLE_FIELDS)[number]['key']) => {
    onChange({ ...value, [key]: !value[key] });
  };

  return (
    <div className="rounded-xl border border-amber-200/80 bg-white/80 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-stone-800">
            <SlidersHorizontal className="h-3.5 w-3.5 text-amber-700" />
            {t('seed.controlsTitle')}
          </span>
          <span className="text-stone-500 hidden sm:inline">· {t('seed.controlsHint')}</span>
        </div>
        {hasAnyTarget && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(emptySeedOptions())}
            className="text-xs font-medium text-stone-500 hover:text-stone-900 disabled:opacity-50 cursor-pointer"
          >
            {t('seed.clearTargets')}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {COUNT_FIELDS.map(({ key, labelKey }) => {
          const count = value[key];
          return (
            <div
              key={key}
              className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50/70 px-2.5 py-1.5"
            >
              <span className="text-xs font-medium text-stone-700 truncate">{t(labelKey)}</span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={disabled || count <= 0}
                  onClick={() => setCount(key, count - 1)}
                  aria-label={`Decrease ${t(labelKey)}`}
                  className="rounded border border-stone-300 bg-white p-0.5 text-stone-600 hover:bg-stone-100 disabled:opacity-40 cursor-pointer"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <span className="min-w-[2.25rem] text-center text-xs font-semibold text-stone-900">
                  {count === 0 ? t('seed.auto') : count}
                </span>
                <button
                  type="button"
                  disabled={disabled || count >= MAX_SEED_COUNT}
                  onClick={() => setCount(key, count + 1)}
                  aria-label={`Increase ${t(labelKey)}`}
                  className="rounded border border-stone-300 bg-white p-0.5 text-stone-600 hover:bg-stone-100 disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-stone-500 mr-1">{t('seed.includeLabel')}:</span>
        {TOGGLE_FIELDS.map(({ key, labelKey }) => {
          const active = value[key];
          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              onClick={() => toggleFlag(key)}
              aria-pressed={active}
              className={`rounded-full px-2.5 py-1 text-xs font-medium border transition cursor-pointer disabled:opacity-50 ${
                active
                  ? 'border-stone-900 bg-stone-900 text-white'
                  : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
              }`}
            >
              {t(labelKey)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
