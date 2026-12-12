import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Image, Sparkles, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import type { Character, LoreEntry, StoryLocation, StoryObject, Work } from '../types';

export function CoverGeneratorPanel({
  workId,
  work,
  characters,
  locations,
  objects,
  loreEntries,
  onCoverChanged,
}: {
  workId: string;
  work?: Work;
  characters: Character[];
  locations: StoryLocation[];
  objects: StoryObject[];
  loreEntries: LoreEntry[];
  onCoverChanged: () => void;
}) {
  const [includeSynopsis, setIncludeSynopsis] = useState(true);
  const [characterIds, setCharacterIds] = useState<string[]>([]);
  const [locationIds, setLocationIds] = useState<string[]>([]);
  const [objectIds, setObjectIds] = useState<string[]>([]);
  const [loreIds, setLoreIds] = useState<string[]>([]);
  const [styleNotes, setStyleNotes] = useState('');
  const [customPrompt, setCustomPrompt] = useState('');
  const [lastPrompt, setLastPrompt] = useState('');

  const toggleID = (setter: React.Dispatch<React.SetStateAction<string[]>>, id: string) => {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const genMut = useMutation({
    mutationFn: () =>
      api.generateWorkCover(workId, {
        include_synopsis: includeSynopsis,
        character_ids: characterIds,
        location_ids: locationIds,
        object_ids: objectIds,
        lore_ids: loreIds,
        style_notes: styleNotes,
        custom_prompt: customPrompt,
      }),
    onSuccess: (res) => {
      setLastPrompt(res.prompt);
      onCoverChanged();
    },
  });

  const delMut = useMutation({
    mutationFn: () => api.deleteWorkCover(workId),
    onSuccess: () => {
      onCoverChanged();
    },
  });

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="lg:col-span-4 space-y-3">
        <div className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-base font-semibold text-stone-900">Current Cover</h3>
            {work?.has_cover && (
              <button
                type="button"
                disabled={delMut.isPending}
                onClick={() => delMut.mutate()}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-red-600 hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            )}
          </div>

          {work?.has_cover && work.cover_url ? (
            <img
              src={work.cover_url}
              alt={`${work.title} cover`}
              className="w-full aspect-[2/3] object-cover rounded-xl border border-stone-200 bg-stone-100"
            />
          ) : (
            <div className="w-full aspect-[2/3] rounded-xl border border-dashed border-stone-300 bg-stone-50 flex flex-col items-center justify-center p-6 text-center text-stone-400">
              <Image className="h-10 w-10 mb-2" />
              <span className="text-xs">No cover image generated yet.</span>
            </div>
          )}
        </div>
      </div>

      <div className="lg:col-span-8 rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
        <div className="border-b border-stone-100 pb-3">
          <h3 className="font-serif text-lg font-semibold text-stone-900">Cover Image Generator</h3>
          <p className="text-xs text-stone-500 mt-0.5">
            Select which Story Bible details should inspire the cover illustration, then generate using your configured
            Cover Image Generator model.
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium text-stone-800 cursor-pointer">
          <input
            type="checkbox"
            checked={includeSynopsis}
            onChange={(e) => setIncludeSynopsis(e.target.checked)}
          />
          Include Work Title, Genre, Tone Notes &amp; Synopsis
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <EntityCheckboxGroup
            title="Characters"
            items={characters.map((c) => ({ id: c.id, label: c.name }))}
            selected={characterIds}
            onToggle={(id) => toggleID(setCharacterIds, id)}
          />
          <EntityCheckboxGroup
            title="Locations"
            items={locations.map((l) => ({ id: l.id, label: l.name }))}
            selected={locationIds}
            onToggle={(id) => toggleID(setLocationIds, id)}
          />
          <EntityCheckboxGroup
            title="Objects"
            items={objects.map((o) => ({ id: o.id, label: o.name }))}
            selected={objectIds}
            onToggle={(id) => toggleID(setObjectIds, id)}
          />
          <EntityCheckboxGroup
            title="Mythology & Folklore"
            items={loreEntries.map((le) => ({ id: le.id, label: `${le.name} (${le.category})` }))}
            selected={loreIds}
            onToggle={(id) => toggleID(setLoreIds, id)}
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-stone-600 mb-1">Art Style &amp; Mood</label>
          <input
            value={styleNotes}
            onChange={(e) => setStyleNotes(e.target.value)}
            placeholder="e.g., painterly gothic oil illustration, misty teal and amber lighting, vintage sci-fi paperback"
            className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-sm text-stone-900 focus:border-stone-900 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-stone-600 mb-1">Additional Visual Direction</label>
          <textarea
            rows={3}
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            placeholder="Describe focal composition, foreground/background elements, lighting, or what to avoid..."
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:outline-none"
          />
        </div>

        {genMut.error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {genMut.error.message}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={genMut.isPending}
            onClick={() => genMut.mutate()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            {genMut.isPending ? 'Generating Cover...' : 'Generate Cover Image'}
          </button>
        </div>

        {lastPrompt && (
          <div className="border-t border-stone-100 pt-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
              Prompt Sent to Cover Generator
            </div>
            <pre className="whitespace-pre-wrap rounded-lg bg-stone-50 border border-stone-200 p-3 text-xs text-stone-700">
              {lastPrompt}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

function EntityCheckboxGroup({
  title,
  items,
  selected,
  onToggle,
}: {
  title: string;
  items: { id: string; label: string }[];
  selected: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <div>
      <div className="text-xs font-medium text-stone-600 mb-1">
        {title} ({selected.length}/{items.length})
      </div>
      <div className="max-h-28 overflow-y-auto rounded-lg border border-stone-200 p-2 space-y-1 text-xs">
        {items.length === 0 ? (
          <div className="text-stone-400">None registered</div>
        ) : (
          items.map((it) => (
            <label key={it.id} className="flex items-center gap-2 cursor-pointer text-stone-700">
              <input
                type="checkbox"
                checked={selected.includes(it.id)}
                onChange={() => onToggle(it.id)}
              />
              <span className="truncate">{it.label}</span>
            </label>
          ))
        )}
      </div>
    </div>
  );
}
