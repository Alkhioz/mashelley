import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Flame, Image, MapPin, Package, Plus, Search, Sparkles, Trash2, Users, Wand2 } from 'lucide-react';
import { api } from '../api/client';
import { usePreferences } from '../context/PreferencesContext';
import { CoverGeneratorPanel } from './CoverGeneratorPanel';
import { SeedGeneratorPanel } from './SeedGeneratorPanel';
import { CharacterRPGStateEditor } from './CharacterRPGStateEditor';
import {
  emptyCharacterProfile,
  emptyCharacterRPGState,
  type BibleCharacterDraft,
  type BibleEntityType,
  type BibleEventDraft,
  type BibleLocationDraft,
  type BibleLoreDraft,
  type BibleObjectDraft,
  type Character,
  type CharacterProfile,
  type CharacterRPGState,
  type LoreEntry,
  type StoryEvent,
  type StoryLocation,
  type StoryObject,
} from '../types';
import { normalizeRPGState } from '../lib/characterStateDb';

type SubTab = 'characters' | 'objects' | 'locations' | 'lore' | 'events' | 'seed' | 'cover' | 'memory';

export function StoryBiblePanel({ workId }: { workId: string }) {
  const [tab, setTab] = useState<SubTab>('characters');
  const qc = useQueryClient();
  const { t } = usePreferences();

  const { data: workData } = useQuery({
    queryKey: ['work', workId],
    queryFn: () => api.getWork(workId),
  });
  const { data: charsData } = useQuery({
    queryKey: ['characters', workId],
    queryFn: () => api.listCharacters(workId),
  });
  const { data: objsData } = useQuery({
    queryKey: ['objects', workId],
    queryFn: () => api.listObjects(workId),
  });
  const { data: locsData } = useQuery({
    queryKey: ['locations', workId],
    queryFn: () => api.listLocations(workId),
  });
  const { data: loreData } = useQuery({
    queryKey: ['lore', workId],
    queryFn: () => api.listLore(workId),
  });
  const { data: eventsData } = useQuery({
    queryKey: ['events', workId],
    queryFn: () => api.listEvents(workId),
  });

  const work = workData?.work;
  const characters = charsData?.characters ?? [];
  const objects = objsData?.objects ?? [];
  const locations = locsData?.locations ?? [];
  const loreEntries = loreData?.lore ?? [];
  const events = eventsData?.events ?? [];

  const invalidateAllBible = () => {
    qc.invalidateQueries({ queryKey: ['characters', workId] });
    qc.invalidateQueries({ queryKey: ['objects', workId] });
    qc.invalidateQueries({ queryKey: ['locations', workId] });
    qc.invalidateQueries({ queryKey: ['lore', workId] });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2 border-b border-stone-200 pb-3">
        {(
          [
            { id: 'characters', label: `${t('bible.characters')} (${characters.length})`, icon: Users },
            { id: 'objects', label: `${t('bible.objects')} (${objects.length})`, icon: Package },
            { id: 'locations', label: `${t('bible.locations')} (${locations.length})`, icon: MapPin },
            { id: 'lore', label: `${t('bible.lore')} (${loreEntries.length})`, icon: Flame },
            { id: 'events', label: `${t('bible.events')} (${events.length})`, icon: Calendar },
            { id: 'seed', label: t('bible.seed'), icon: Wand2 },
            { id: 'cover', label: t('bible.cover'), icon: Image },
            { id: 'memory', label: t('bible.memory'), icon: Search },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                active
                  ? 'bg-stone-900 text-white'
                  : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'characters' && (
        <CharactersEditor
          workId={workId}
          characters={characters}
          locations={locations}
          objects={objects}
          onChanged={() => qc.invalidateQueries({ queryKey: ['characters', workId] })}
          onObjectsChanged={() => qc.invalidateQueries({ queryKey: ['objects', workId] })}
        />
      )}
      {tab === 'objects' && (
        <ObjectsEditor
          workId={workId}
          objects={objects}
          characters={characters}
          locations={locations}
          onChanged={() => qc.invalidateQueries({ queryKey: ['objects', workId] })}
        />
      )}
      {tab === 'locations' && (
        <LocationsEditor
          workId={workId}
          locations={locations}
          objects={objects}
          onChanged={() => qc.invalidateQueries({ queryKey: ['locations', workId] })}
        />
      )}
      {tab === 'lore' && (
        <LoreEditor
          workId={workId}
          loreEntries={loreEntries}
          locations={locations}
          onChanged={() => qc.invalidateQueries({ queryKey: ['lore', workId] })}
        />
      )}
      {tab === 'events' && (
        <EventsEditor
          workId={workId}
          events={events}
          characters={characters}
          objects={objects}
          locations={locations}
          onChanged={() => qc.invalidateQueries({ queryKey: ['events', workId] })}
        />
      )}
      {tab === 'seed' && <SeedGeneratorPanel workId={workId} work={work} onSaved={invalidateAllBible} />}
      {tab === 'cover' && (
        <CoverGeneratorPanel
          workId={workId}
          work={work}
          characters={characters}
          locations={locations}
          objects={objects}
          loreEntries={loreEntries}
          onCoverChanged={() => {
            qc.invalidateQueries({ queryKey: ['work', workId] });
            qc.invalidateQueries({ queryKey: ['works'] });
          }}
        />
      )}
      {tab === 'memory' && <MemorySearchView workId={workId} />}
    </div>
  );
}

function CharactersEditor({
  workId,
  characters,
  locations,
  objects,
  onChanged,
  onObjectsChanged,
}: {
  workId: string;
  characters: Character[];
  locations: StoryLocation[];
  objects: StoryObject[];
  onChanged: () => void;
  onObjectsChanged: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [aliasesRaw, setAliasesRaw] = useState('');
  const [roleInStory, setRoleInStory] = useState('');
  const [status, setStatus] = useState<Character['status']>('alive');
  const [locationId, setLocationId] = useState<string>('');
  const [profile, setProfile] = useState<CharacterProfile>(emptyCharacterProfile());
  const [rpgState, setRpgState] = useState<CharacterRPGState>(emptyCharacterRPGState());
  const [quickFillResetKey, setQuickFillResetKey] = useState(0);
  const [inventoryObjId, setInventoryObjId] = useState('');

  const loadCharacter = (c: Character) => {
    setSelectedId(c.id);
    setName(c.name);
    setAliasesRaw((c.aliases ?? []).join(', '));
    setRoleInStory(c.role_in_story);
    setStatus(c.status);
    setLocationId(c.current_location_id || '');
    setInventoryObjId('');
    const empty = emptyCharacterProfile();
    setProfile({
      identity: { ...empty.identity, ...(c.character_profile?.identity || {}) },
      physicality: { ...empty.physicality, ...(c.character_profile?.physicality || {}) },
      psychology: { ...empty.psychology, ...(c.character_profile?.psychology || {}) },
      social_history: { ...empty.social_history, ...(c.character_profile?.social_history || {}) },
      voice_dialogue: { ...empty.voice_dialogue, ...(c.character_profile?.voice_dialogue || {}) },
      mutable_state: { ...empty.mutable_state, ...(c.character_profile?.mutable_state || {}) },
    });
    setRpgState(normalizeRPGState(c.rpg_state));
  };

  const resetForm = () => {
    setSelectedId(null);
    setName('');
    setAliasesRaw('');
    setRoleInStory('');
    setStatus('alive');
    setLocationId('');
    setInventoryObjId('');
    setProfile(emptyCharacterProfile());
    setRpgState(emptyCharacterRPGState());
  };

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = {
        name,
        aliases: aliasesRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        role_in_story: roleInStory,
        status,
        current_location_id: locationId || null,
        character_profile: profile,
        rpg_state: rpgState,
      };
      return selectedId
        ? api.updateCharacter(workId, selectedId, payload)
        : api.createCharacter(workId, payload);
    },
    onSuccess: () => {
      onChanged();
      setQuickFillResetKey((k) => k + 1);
      if (!selectedId) resetForm();
    },
  });

  const delMut = useMutation({
    mutationFn: (id: string) => api.deleteCharacter(workId, id),
    onSuccess: () => {
      onChanged();
      onObjectsChanged();
      resetForm();
    },
  });

  const inventoryMut = useMutation({
    mutationFn: ({ obj, ownerId }: { obj: StoryObject; ownerId: string | null }) =>
      api.updateObject(workId, obj.id, {
        name: obj.name,
        description: obj.description,
        state: obj.state,
        properties: obj.properties || {},
        owner_character_id: ownerId,
        location_id: null,
      }),
    onSuccess: () => {
      setInventoryObjId('');
      onObjectsChanged();
    },
  });

  const updateField = <K extends keyof CharacterProfile>(
    section: K,
    field: keyof CharacterProfile[K],
    val: string,
  ) => {
    setProfile((prev) => ({
      ...prev,
      [section]: {
        ...prev[section],
        [field]: val,
      },
    }));
  };

  const charInventory = selectedId ? objects.filter((o) => o.owner_character_id === selectedId) : [];
  const assignableObjects = selectedId ? objects.filter((o) => o.owner_character_id !== selectedId) : [];
  const charNameById = Object.fromEntries(characters.map((c) => [c.id, c.name]));

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="lg:col-span-4 space-y-2">
        <button
          onClick={resetForm}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          New Character
        </button>

        <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
          {characters.map((c) => (
            <div
              key={c.id}
              onClick={() => loadCharacter(c)}
              className={`rounded-xl border p-3 cursor-pointer transition ${
                selectedId === c.id
                  ? 'border-stone-900 bg-amber-50/50'
                  : 'border-stone-200 bg-white hover:border-stone-400'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-medium text-sm text-stone-900">{c.name}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    c.status === 'alive'
                      ? 'bg-emerald-100 text-emerald-800'
                      : c.status === 'dead'
                      ? 'bg-red-100 text-red-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {c.status}
                </span>
              </div>
              {c.role_in_story && <div className="mt-0.5 text-xs text-stone-500">{c.role_in_story}</div>}
            </div>
          ))}
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveMut.mutate();
        }}
        className="lg:col-span-8 rounded-2xl border border-stone-200 bg-white p-5 space-y-5"
      >
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <h3 className="font-serif text-lg font-semibold text-stone-900">
            {selectedId ? `Edit Character: ${name}` : 'Create Character'}
          </h3>
          {selectedId && (
            <button
              type="button"
              onClick={() => delMut.mutate(selectedId)}
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs text-red-600 hover:bg-red-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          )}
        </div>

        <BibleQuickFillBar<BibleCharacterDraft>
          key={`${selectedId ?? 'new'}-${quickFillResetKey}`}
          workId={workId}
          entityType="character"
          mode={selectedId ? 'edit' : 'create'}
          placeholder="Describe a character vaguely (e.g., 'gruff retired harbor pilot with a bad knee who secretly owes money to smugglers')..."
          getExisting={() =>
            selectedId || name || roleInStory || aliasesRaw || locationId || hasAnyProfileValue(profile)
              ? {
                  name,
                  aliases: aliasesRaw
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                  role_in_story: roleInStory,
                  status,
                  current_location_id: locationId || null,
                  character_profile: profile,
                }
              : undefined
          }
          onApply={(d) => {
            setName(d.name || '');
            setAliasesRaw((d.aliases ?? []).join(', '));
            setRoleInStory(d.role_in_story || '');
            setStatus(d.status || 'alive');
            setLocationId(d.current_location_id || '');
            const empty = emptyCharacterProfile();
            setProfile({
              identity: { ...empty.identity, ...(d.character_profile?.identity || {}) },
              physicality: { ...empty.physicality, ...(d.character_profile?.physicality || {}) },
              psychology: { ...empty.psychology, ...(d.character_profile?.psychology || {}) },
              social_history: { ...empty.social_history, ...(d.character_profile?.social_history || {}) },
              voice_dialogue: { ...empty.voice_dialogue, ...(d.character_profile?.voice_dialogue || {}) },
              mutable_state: { ...empty.mutable_state, ...(d.character_profile?.mutable_state || {}) },
            });
          }}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name *" value={name} onChange={setName} required />
          <Field label="Aliases (comma separated)" value={aliasesRaw} onChange={setAliasesRaw} />
          <Field label="Role in Story" value={roleInStory} onChange={setRoleInStory} placeholder="Protagonist, Antagonist..." />
          <div>
            <label className="block text-xs font-medium text-stone-600 mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as Character['status'])}
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white"
            >
              <option value="alive">Alive</option>
              <option value="dead">Dead</option>
              <option value="missing">Missing</option>
              <option value="unknown">Unknown</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-stone-600 mb-1">Current Location</label>
            <select
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white"
            >
              <option value="">Unspecified</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <Section title="1. Core Identity">
          <Field label="Age" value={profile.identity.age} onChange={(v) => updateField('identity', 'age', v)} />
          <Field label="Occupation" value={profile.identity.occupation} onChange={(v) => updateField('identity', 'occupation', v)} />
          <Field label="Origin" value={profile.identity.origin} onChange={(v) => updateField('identity', 'origin', v)} />
          <Field label="Distinguishing Marks" value={profile.identity.distinguishing_marks} onChange={(v) => updateField('identity', 'distinguishing_marks', v)} />
          <div className="sm:col-span-2">
            <TextAreaField label="Appearance" value={profile.identity.appearance} onChange={(v) => updateField('identity', 'appearance', v)} />
          </div>
        </Section>

        <Section title="2. Physicality & Kinematics">
          <Field label="Build" value={profile.physicality.build} onChange={(v) => updateField('physicality', 'build', v)} />
          <Field label="Gait & Posture" value={profile.physicality.gait_posture} onChange={(v) => updateField('physicality', 'gait_posture', v)} />
          <Field label="Physical Mannerisms" value={profile.physicality.mannerisms} onChange={(v) => updateField('physicality', 'mannerisms', v)} />
          <Field label="Health Limits" value={profile.physicality.health_limits} onChange={(v) => updateField('physicality', 'health_limits', v)} />
        </Section>

        <Section title="3. Psychology & Inner Engine">
          <Field label="Core Desire" value={profile.psychology.core_desire} onChange={(v) => updateField('psychology', 'core_desire', v)} />
          <Field label="Core Fear" value={profile.psychology.core_fear} onChange={(v) => updateField('psychology', 'core_fear', v)} />
          <Field label="Fatal Flaw" value={profile.psychology.fatal_flaw} onChange={(v) => updateField('psychology', 'fatal_flaw', v)} />
          <Field label="Moral Boundary (Will Never Cross)" value={profile.psychology.moral_boundary} onChange={(v) => updateField('psychology', 'moral_boundary', v)} />
          <Field label="Blind Spots" value={profile.psychology.blind_spots} onChange={(v) => updateField('psychology', 'blind_spots', v)} />
          <Field label="Behavior Under Pressure" value={profile.psychology.under_pressure} onChange={(v) => updateField('psychology', 'under_pressure', v)} />
        </Section>

        <Section title="4. Social History & Secrets">
          <Field label="Upbringing" value={profile.social_history.upbringing} onChange={(v) => updateField('social_history', 'upbringing', v)} />
          <Field label="Social Status" value={profile.social_history.social_status} onChange={(v) => updateField('social_history', 'social_status', v)} />
          <Field label="Key Trauma" value={profile.social_history.key_trauma} onChange={(v) => updateField('social_history', 'key_trauma', v)} />
          <Field label="Secrets" value={profile.social_history.secrets} onChange={(v) => updateField('social_history', 'secrets', v)} />
          <Field label="Allies" value={profile.social_history.allies} onChange={(v) => updateField('social_history', 'allies', v)} />
          <Field label="Rivals" value={profile.social_history.rivals} onChange={(v) => updateField('social_history', 'rivals', v)} />
        </Section>

        <Section title="5. Voice & Dialogue">
          <Field label="Register" value={profile.voice_dialogue.register} onChange={(v) => updateField('voice_dialogue', 'register', v)} />
          <Field label="Verbal Tics" value={profile.voice_dialogue.verbal_tics} onChange={(v) => updateField('voice_dialogue', 'verbal_tics', v)} />
          <div className="sm:col-span-2">
            <Field label="Taboo Topics" value={profile.voice_dialogue.taboo_topics} onChange={(v) => updateField('voice_dialogue', 'taboo_topics', v)} />
          </div>
        </Section>

        <Section title="6. Mutable Story State (Updated by Approved Chapters)">
          <Field label="Current Injuries" value={profile.mutable_state.current_injuries} onChange={(v) => updateField('mutable_state', 'current_injuries', v)} />
          <Field label="Current Possessions" value={profile.mutable_state.current_possessions} onChange={(v) => updateField('mutable_state', 'current_possessions', v)} />
          <Field label="Current Knowledge" value={profile.mutable_state.current_knowledge} onChange={(v) => updateField('mutable_state', 'current_knowledge', v)} />
          <Field label="Emotional Baseline" value={profile.mutable_state.emotional_baseline} onChange={(v) => updateField('mutable_state', 'emotional_baseline', v)} />
        </Section>

        <div className="border-t border-stone-100 pt-4 space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
            6b. Persisted RPG State (Canonical DB State)
          </h4>
          <CharacterRPGStateEditor
            value={rpgState}
            onChange={setRpgState}
            locations={locations}
            showStatusAndLocation={false}
          />
        </div>

        {selectedId && (
          <div className="border-t border-stone-100 pt-4 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              7. Character Inventory ({charInventory.length})
            </h4>
            {charInventory.length === 0 ? (
              <p className="text-xs text-stone-500">No objects currently in this character&apos;s inventory.</p>
            ) : (
              <div className="space-y-1.5">
                {charInventory.map((obj) => (
                  <div
                    key={obj.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-stone-900">{obj.name}</span>
                      <span className="ml-2 rounded bg-white px-1.5 py-0.5 text-[10px] uppercase text-stone-600 border border-stone-200">
                        {obj.state}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={inventoryMut.isPending}
                      onClick={() => inventoryMut.mutate({ obj, ownerId: null })}
                      className="text-xs text-stone-600 hover:text-red-700 cursor-pointer shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}

            {assignableObjects.length > 0 && (
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={inventoryObjId}
                  onChange={(e) => setInventoryObjId(e.target.value)}
                  className="flex-1 rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="">Select an existing object to move into inventory...</option>
                  {assignableObjects.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                      {o.owner_character_id && charNameById[o.owner_character_id]
                        ? ` (currently with ${charNameById[o.owner_character_id]})`
                        : o.location_id
                        ? ' (currently at location)'
                        : ' (unassigned)'}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!inventoryObjId || inventoryMut.isPending}
                  onClick={() => {
                    const obj = objects.find((o) => o.id === inventoryObjId);
                    if (obj) inventoryMut.mutate({ obj, ownerId: selectedId });
                  }}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100 disabled:opacity-50 cursor-pointer"
                >
                  Add to Inventory
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saveMut.isPending}
            className="rounded-lg bg-stone-900 px-5 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
          >
            {saveMut.isPending ? 'Saving...' : selectedId ? 'Update Character' : 'Save Character'}
          </button>
        </div>
      </form>
    </div>
  );
}

function ObjectsEditor({
  workId,
  objects,
  characters,
  locations,
  onChanged,
}: {
  workId: string;
  objects: StoryObject[];
  characters: Character[];
  locations: StoryLocation[];
  onChanged: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [state, setState] = useState('intact');
  const [placement, setPlacement] = useState<'unassigned' | 'character' | 'location'>('unassigned');
  const [ownerId, setOwnerId] = useState('');
  const [locId, setLocId] = useState('');
  const [properties, setProperties] = useState<Record<string, string>>({});
  const [quickFillResetKey, setQuickFillResetKey] = useState(0);

  const charById = Object.fromEntries(characters.map((c) => [c.id, c.name]));
  const locById = Object.fromEntries(locations.map((l) => [l.id, l.name]));

  const loadObj = (o: StoryObject) => {
    setSelectedId(o.id);
    setName(o.name);
    setDescription(o.description);
    setState(o.state);
    if (o.owner_character_id) {
      setPlacement('character');
      setOwnerId(o.owner_character_id);
      setLocId('');
    } else if (o.location_id) {
      setPlacement('location');
      setOwnerId('');
      setLocId(o.location_id);
    } else {
      setPlacement('unassigned');
      setOwnerId('');
      setLocId('');
    }
    setProperties(o.properties || {});
  };

  const reset = () => {
    setSelectedId(null);
    setName('');
    setDescription('');
    setState('intact');
    setPlacement('unassigned');
    setOwnerId('');
    setLocId('');
    setProperties({});
  };

  const handlePlacementChange = (next: 'unassigned' | 'character' | 'location') => {
    setPlacement(next);
    if (next === 'unassigned') {
      setOwnerId('');
      setLocId('');
    } else if (next === 'character') {
      setLocId('');
    } else {
      setOwnerId('');
    }
  };

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = {
        name,
        description,
        state,
        owner_character_id: placement === 'character' ? ownerId || null : null,
        location_id: placement === 'location' ? locId || null : null,
        properties,
      };
      return selectedId ? api.updateObject(workId, selectedId, payload) : api.createObject(workId, payload);
    },
    onSuccess: () => {
      onChanged();
      setQuickFillResetKey((k) => k + 1);
      if (!selectedId) reset();
    },
  });

  const delMut = useMutation({
    mutationFn: (id: string) => api.deleteObject(workId, id),
    onSuccess: () => {
      onChanged();
      reset();
    },
  });

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="lg:col-span-4 space-y-2">
        <button
          onClick={reset}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          New Object
        </button>
        {objects.map((o) => (
          <div
            key={o.id}
            onClick={() => loadObj(o)}
            className={`rounded-xl border p-3 cursor-pointer ${
              selectedId === o.id ? 'border-stone-900 bg-amber-50/50' : 'border-stone-200 bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-sm text-stone-900 truncate">{o.name}</span>
              <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] uppercase text-stone-600 shrink-0">
                {o.state}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-amber-800 font-medium">
              {o.owner_character_id
                ? `Inventory: ${charById[o.owner_character_id] || o.owner_character_id}`
                : o.location_id
                ? `At: ${locById[o.location_id] || o.location_id}`
                : 'Unassigned'}
            </div>
            {o.description && <div className="mt-1 line-clamp-2 text-xs text-stone-500">{o.description}</div>}
          </div>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveMut.mutate();
        }}
        className="lg:col-span-8 rounded-2xl border border-stone-200 bg-white p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <h3 className="font-serif text-lg font-semibold">{selectedId ? `Edit Object: ${name}` : 'Create Object'}</h3>
          {selectedId && (
            <button
              type="button"
              onClick={() => delMut.mutate(selectedId)}
              className="text-xs text-red-600 hover:underline cursor-pointer"
            >
              Delete
            </button>
          )}
        </div>

        <BibleQuickFillBar<BibleObjectDraft>
          key={`${selectedId ?? 'new'}-${quickFillResetKey}`}
          workId={workId}
          entityType="object"
          mode={selectedId ? 'edit' : 'create'}
          placeholder="Describe an object vaguely (e.g., 'brass sextant with a hairline crack in the mirror that belongs to the captain')..."
          getExisting={() =>
            selectedId || name || description || ownerId || locId
              ? {
                  name,
                  description,
                  state,
                  owner_character_id: placement === 'character' ? ownerId || null : null,
                  location_id: placement === 'location' ? locId || null : null,
                  properties,
                }
              : undefined
          }
          onApply={(d) => {
            setName(d.name || '');
            setDescription(d.description || '');
            setState(d.state || 'intact');
            if (d.owner_character_id) {
              setPlacement('character');
              setOwnerId(d.owner_character_id);
              setLocId('');
            } else if (d.location_id) {
              setPlacement('location');
              setOwnerId('');
              setLocId(d.location_id);
            } else {
              setPlacement('unassigned');
              setOwnerId('');
              setLocId('');
            }
            setProperties(d.properties || {});
          }}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name *" value={name} onChange={setName} required />
          <Field label="Physical State" value={state} onChange={setState} placeholder="intact, damaged, destroyed, missing" />

          <div className="sm:col-span-2 space-y-2">
            <label className="block text-xs font-medium text-stone-600">Placement (Inventory or Location)</label>
            <div className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-1 text-xs">
              {(
                [
                  { id: 'unassigned', label: 'Unassigned' },
                  { id: 'character', label: 'Character Inventory' },
                  { id: 'location', label: 'At Location' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handlePlacementChange(opt.id)}
                  className={`rounded-md px-3 py-1 font-medium transition cursor-pointer ${
                    placement === opt.id ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {placement === 'character' && (
              <select
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white"
              >
                <option value="">Select character...</option>
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}

            {placement === 'location' && (
              <select
                value={locId}
                onChange={(e) => setLocId(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white"
              >
                <option value="">Select location...</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        <TextAreaField label="Description & Mechanics" value={description} onChange={setDescription} />
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saveMut.isPending}
            className="rounded-lg bg-stone-900 px-5 py-2 text-sm font-medium text-white hover:bg-stone-800 cursor-pointer"
          >
            {saveMut.isPending ? 'Saving...' : selectedId ? 'Update Object' : 'Save Object'}
          </button>
        </div>
      </form>
    </div>
  );
}

function LocationsEditor({
  workId,
  locations,
  objects,
  onChanged,
}: {
  workId: string;
  locations: StoryLocation[];
  objects: StoryObject[];
  onChanged: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sensory, setSensory] = useState('');
  const [rules, setRules] = useState('');
  const [parentLocationId, setParentLocationId] = useState('');
  const [state, setState] = useState('intact');
  const [quickFillResetKey, setQuickFillResetKey] = useState(0);

  const loadLoc = (l: StoryLocation) => {
    setSelectedId(l.id);
    setName(l.name);
    setDescription(l.description);
    setSensory(l.sensory_details);
    setRules(l.rules_and_layout);
    setParentLocationId(l.parent_location_id || '');
    setState(l.state);
  };

  const reset = () => {
    setSelectedId(null);
    setName('');
    setDescription('');
    setSensory('');
    setRules('');
    setParentLocationId('');
    setState('intact');
  };

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = {
        name,
        description,
        sensory_details: sensory,
        rules_and_layout: rules,
        parent_location_id: parentLocationId || null,
        state,
      };
      return selectedId ? api.updateLocation(workId, selectedId, payload) : api.createLocation(workId, payload);
    },
    onSuccess: () => {
      onChanged();
      setQuickFillResetKey((k) => k + 1);
      if (!selectedId) reset();
    },
  });

  const delMut = useMutation({
    mutationFn: (id: string) => api.deleteLocation(workId, id),
    onSuccess: () => {
      onChanged();
      reset();
    },
  });

  const locationObjects = selectedId ? objects.filter((o) => o.location_id === selectedId) : [];

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="lg:col-span-4 space-y-2">
        <button
          onClick={reset}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          New Location
        </button>
        {locations.map((l) => (
          <div
            key={l.id}
            onClick={() => loadLoc(l)}
            className={`rounded-xl border p-3 cursor-pointer ${
              selectedId === l.id ? 'border-stone-900 bg-amber-50/50' : 'border-stone-200 bg-white'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-medium text-sm text-stone-900">{l.name}</span>
              <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] uppercase text-stone-600">{l.state}</span>
            </div>
            {l.description && <div className="mt-1 line-clamp-2 text-xs text-stone-500">{l.description}</div>}
          </div>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveMut.mutate();
        }}
        className="lg:col-span-8 rounded-2xl border border-stone-200 bg-white p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <h3 className="font-serif text-lg font-semibold">{selectedId ? `Edit Location: ${name}` : 'Create Location'}</h3>
          {selectedId && (
            <button
              type="button"
              onClick={() => delMut.mutate(selectedId)}
              className="text-xs text-red-600 hover:underline cursor-pointer"
            >
              Delete
            </button>
          )}
        </div>

        <BibleQuickFillBar<BibleLocationDraft>
          key={`${selectedId ?? 'new'}-${quickFillResetKey}`}
          workId={workId}
          entityType="location"
          mode={selectedId ? 'edit' : 'create'}
          placeholder="Describe a place vaguely (e.g., 'damp underground cistern beneath the customs house, echoing footsteps, locked iron grate')..."
          getExisting={() =>
            selectedId || name || description || sensory || rules
              ? {
                  name,
                  description,
                  sensory_details: sensory,
                  rules_and_layout: rules,
                  parent_location_id: parentLocationId || null,
                  state,
                }
              : undefined
          }
          onApply={(d) => {
            setName(d.name || '');
            setDescription(d.description || '');
            setSensory(d.sensory_details || '');
            setRules(d.rules_and_layout || '');
            setParentLocationId(d.parent_location_id || '');
            setState(d.state || 'intact');
          }}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name *" value={name} onChange={setName} required />
          <Field label="State" value={state} onChange={setState} placeholder="intact, flooded, burned..." />
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-stone-600 mb-1">Parent Location</label>
            <select
              value={parentLocationId}
              onChange={(e) => setParentLocationId(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white"
            >
              <option value="">None (top-level location)</option>
              {locations
                .filter((l) => l.id !== selectedId)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
            </select>
          </div>
        </div>
        <TextAreaField label="Physical Description" value={description} onChange={setDescription} />
        <TextAreaField label="Sensory Details (Sight, Sound, Smell, Acoustics)" value={sensory} onChange={setSensory} />
        <TextAreaField label="Layout & Physical Constraints" value={rules} onChange={setRules} />

        {selectedId && (
          <div className="border-t border-stone-100 pt-3 space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Objects at this Location ({locationObjects.length})
            </h4>
            {locationObjects.length === 0 ? (
              <p className="text-xs text-stone-500">No objects placed at this location.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {locationObjects.map((o) => (
                  <span
                    key={o.id}
                    className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs text-stone-800"
                  >
                    {o.name} <span className="text-stone-500">({o.state})</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saveMut.isPending}
            className="rounded-lg bg-stone-900 px-5 py-2 text-sm font-medium text-white hover:bg-stone-800 cursor-pointer"
          >
            {saveMut.isPending ? 'Saving...' : selectedId ? 'Update Location' : 'Save Location'}
          </button>
        </div>
      </form>
    </div>
  );
}

function LoreEditor({
  workId,
  loreEntries,
  locations,
  onChanged,
}: {
  workId: string;
  loreEntries: LoreEntry[];
  locations: StoryLocation[];
  onChanged: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('folklore');
  const [summary, setSummary] = useState('');
  const [details, setDetails] = useState('');
  const [rulesAndLimits, setRulesAndLimits] = useState('');
  const [culturalImpact, setCulturalImpact] = useState('');
  const [relatedLocationId, setRelatedLocationId] = useState('');
  const [quickFillResetKey, setQuickFillResetKey] = useState(0);

  const loadLore = (le: LoreEntry) => {
    setSelectedId(le.id);
    setName(le.name);
    setCategory(le.category || 'folklore');
    setSummary(le.summary);
    setDetails(le.details);
    setRulesAndLimits(le.rules_and_limits);
    setCulturalImpact(le.cultural_impact);
    setRelatedLocationId(le.related_location_id || '');
  };

  const reset = () => {
    setSelectedId(null);
    setName('');
    setCategory('folklore');
    setSummary('');
    setDetails('');
    setRulesAndLimits('');
    setCulturalImpact('');
    setRelatedLocationId('');
  };

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = {
        name,
        category,
        summary,
        details,
        rules_and_limits: rulesAndLimits,
        cultural_impact: culturalImpact,
        related_location_id: relatedLocationId || null,
      };
      return selectedId ? api.updateLore(workId, selectedId, payload) : api.createLore(workId, payload);
    },
    onSuccess: () => {
      onChanged();
      setQuickFillResetKey((k) => k + 1);
      if (!selectedId) reset();
    },
  });

  const delMut = useMutation({
    mutationFn: (id: string) => api.deleteLore(workId, id),
    onSuccess: () => {
      onChanged();
      reset();
    },
  });

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="lg:col-span-4 space-y-2">
        <button
          onClick={reset}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          New Mythology / Folklore
        </button>
        {loreEntries.map((le) => (
          <div
            key={le.id}
            onClick={() => loadLore(le)}
            className={`rounded-xl border p-3 cursor-pointer ${
              selectedId === le.id ? 'border-stone-900 bg-amber-50/50' : 'border-stone-200 bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-sm text-stone-900 truncate">{le.name}</span>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] uppercase text-amber-900 shrink-0">
                {le.category}
              </span>
            </div>
            {le.summary && <div className="mt-1 line-clamp-2 text-xs text-stone-500">{le.summary}</div>}
          </div>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveMut.mutate();
        }}
        className="lg:col-span-8 rounded-2xl border border-stone-200 bg-white p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <h3 className="font-serif text-lg font-semibold">
            {selectedId ? `Edit Lore: ${name}` : 'Create Mythology & Folklore Entry'}
          </h3>
          {selectedId && (
            <button
              type="button"
              onClick={() => delMut.mutate(selectedId)}
              className="text-xs text-red-600 hover:underline cursor-pointer"
            >
              Delete
            </button>
          )}
        </div>

        <BibleQuickFillBar<BibleLoreDraft>
          key={`${selectedId ?? 'new'}-${quickFillResetKey}`}
          workId={workId}
          entityType="lore"
          mode={selectedId ? 'edit' : 'create'}
          placeholder="Describe a myth, legend, creature, ritual, or local superstition (e.g., 'La Procesión de la Niebla, voices heard before a resident disappears from memory')..."
          getExisting={() =>
            selectedId || name || summary || details || rulesAndLimits || culturalImpact || relatedLocationId
              ? {
                  name,
                  category,
                  summary,
                  details,
                  rules_and_limits: rulesAndLimits,
                  cultural_impact: culturalImpact,
                  related_location_id: relatedLocationId || null,
                }
              : undefined
          }
          onApply={(d) => {
            setName(d.name || '');
            setCategory(d.category || 'folklore');
            setSummary(d.summary || '');
            setDetails(d.details || '');
            setRulesAndLimits(d.rules_and_limits || '');
            setCulturalImpact(d.cultural_impact || '');
            setRelatedLocationId(d.related_location_id || '');
          }}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name *" value={name} onChange={setName} required />
          <div>
            <label className="block text-xs font-medium text-stone-600 mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white"
            >
              <option value="folklore">Folklore</option>
              <option value="myth">Myth</option>
              <option value="legend">Legend</option>
              <option value="ritual">Ritual</option>
              <option value="creature">Creature</option>
              <option value="superstition">Superstition</option>
              <option value="prophecy">Prophecy</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-stone-600 mb-1">Related Location</label>
            <select
              value={relatedLocationId}
              onChange={(e) => setRelatedLocationId(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white"
            >
              <option value="">None</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <TextAreaField label="Summary" value={summary} onChange={setSummary} />
        <TextAreaField label="Origin & Oral Tradition / Details" value={details} onChange={setDetails} />
        <TextAreaField label="Rules, Triggers & Physical Limits" value={rulesAndLimits} onChange={setRulesAndLimits} />
        <TextAreaField label="Cultural & Social Impact" value={culturalImpact} onChange={setCulturalImpact} />

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saveMut.isPending}
            className="rounded-lg bg-stone-900 px-5 py-2 text-sm font-medium text-white hover:bg-stone-800 cursor-pointer"
          >
            {saveMut.isPending ? 'Saving...' : selectedId ? 'Update Lore' : 'Save Lore'}
          </button>
        </div>
      </form>
    </div>
  );
}

function EventsEditor({
  workId,
  events,
  characters,
  objects,
  locations,
  onChanged,
}: {
  workId: string;
  events: StoryEvent[];
  characters: Character[];
  objects: StoryObject[];
  locations: StoryLocation[];
  onChanged: () => void;
}) {
  const [title, setTitle] = useState('');
  const [inWorldTime, setInWorldTime] = useState('');
  const [description, setDescription] = useState('');
  const [consequences, setConsequences] = useState('');
  const [locationId, setLocationId] = useState('');
  const [characterIds, setCharacterIds] = useState<string[]>([]);
  const [objectIds, setObjectIds] = useState<string[]>([]);
  const [quickFillResetKey, setQuickFillResetKey] = useState(0);

  const toggleID = (setter: React.Dispatch<React.SetStateAction<string[]>>, id: string) => {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const createMut = useMutation({
    mutationFn: () =>
      api.createEvent(workId, {
        title,
        in_world_time: inWorldTime,
        description,
        consequences,
        location_id: locationId || null,
        character_ids: characterIds,
        object_ids: objectIds,
      }),
    onSuccess: () => {
      onChanged();
      setQuickFillResetKey((k) => k + 1);
      setTitle('');
      setInWorldTime('');
      setDescription('');
      setConsequences('');
      setLocationId('');
      setCharacterIds([]);
      setObjectIds([]);
    },
  });

  const delMut = useMutation({
    mutationFn: (id: string) => api.deleteEvent(workId, id),
    onSuccess: onChanged,
  });

  const locById = Object.fromEntries(locations.map((l) => [l.id, l.name]));
  const charById = Object.fromEntries(characters.map((c) => [c.id, c.name]));

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="lg:col-span-7 space-y-3">
        {events.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
            No timeline events yet. Events are added manually or when approving chapters.
          </div>
        ) : (
          events.map((ev) => (
            <div key={ev.id} className="rounded-xl border border-stone-200 bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 text-xs text-stone-500">
                    <span className="font-mono font-semibold text-stone-700">#{ev.sequence_order}</span>
                    {ev.in_world_time && <span>· {ev.in_world_time}</span>}
                    {ev.location_id && locById[ev.location_id] && <span>· {locById[ev.location_id]}</span>}
                  </div>
                  <h4 className="font-medium text-stone-900 mt-0.5">{ev.title}</h4>
                </div>
                <button
                  onClick={() => delMut.mutate(ev.id)}
                  className="text-stone-400 hover:text-red-600 cursor-pointer"
                  title="Delete event"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              {ev.description && <p className="mt-2 text-sm text-stone-700">{ev.description}</p>}
              {ev.consequences && (
                <p className="mt-1.5 text-xs text-amber-900 bg-amber-50 rounded px-2 py-1">
                  Consequence: {ev.consequences}
                </p>
              )}
              {ev.character_ids && ev.character_ids.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {ev.character_ids.map((cid) => (
                    <span key={cid} className="rounded bg-stone-100 px-2 py-0.5 text-[11px] text-stone-700">
                      {charById[cid] || cid}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          createMut.mutate();
        }}
        className="lg:col-span-5 rounded-2xl border border-stone-200 bg-white p-5 space-y-3 h-fit"
      >
        <h3 className="font-serif text-lg font-semibold text-stone-900">Record Canon Event</h3>
        <BibleQuickFillBar<BibleEventDraft>
          key={quickFillResetKey}
          workId={workId}
          entityType="event"
          mode="create"
          placeholder="Describe an event vaguely (e.g., 'dockyard warehouse fire last winter that injured Julian and destroyed the manifest')..."
          getExisting={() =>
            title || inWorldTime || description || consequences || locationId
              ? {
                  title,
                  in_world_time: inWorldTime,
                  description,
                  consequences,
                  location_id: locationId || null,
                  character_ids: characterIds,
                  object_ids: objectIds,
                }
              : undefined
          }
          onApply={(d) => {
            setTitle(d.title || '');
            setInWorldTime(d.in_world_time || '');
            setDescription(d.description || '');
            setConsequences(d.consequences || '');
            setLocationId(d.location_id || '');
            setCharacterIds(d.character_ids || []);
            setObjectIds(d.object_ids || []);
          }}
        />
        <Field label="Title *" value={title} onChange={setTitle} required />
        <Field label="In-World Time" value={inWorldTime} onChange={setInWorldTime} placeholder="Day 3, 22:15" />
        <div>
          <label className="block text-xs font-medium text-stone-600 mb-1">Location</label>
          <select
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white"
          >
            <option value="">Unspecified</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        <TextAreaField label="Description" value={description} onChange={setDescription} />
        <TextAreaField label="Consequences" value={consequences} onChange={setConsequences} />
        {characters.length > 0 && (
          <div>
            <label className="block text-xs font-medium text-stone-600 mb-1">Involved Characters</label>
            <div className="max-h-24 overflow-y-auto rounded-lg border border-stone-200 p-2 space-y-1 text-xs">
              {characters.map((c) => (
                <label key={c.id} className="flex items-center gap-2 cursor-pointer text-stone-700">
                  <input
                    type="checkbox"
                    checked={characterIds.includes(c.id)}
                    onChange={() => toggleID(setCharacterIds, c.id)}
                  />
                  <span className="truncate">{c.name}</span>
                </label>
              ))}
            </div>
          </div>
        )}
        {objects.length > 0 && (
          <div>
            <label className="block text-xs font-medium text-stone-600 mb-1">Involved Objects</label>
            <div className="max-h-24 overflow-y-auto rounded-lg border border-stone-200 p-2 space-y-1 text-xs">
              {objects.map((o) => (
                <label key={o.id} className="flex items-center gap-2 cursor-pointer text-stone-700">
                  <input
                    type="checkbox"
                    checked={objectIds.includes(o.id)}
                    onChange={() => toggleID(setObjectIds, o.id)}
                  />
                  <span className="truncate">{o.name}</span>
                </label>
              ))}
            </div>
          </div>
        )}
        <button
          type="submit"
          disabled={createMut.isPending}
          className="w-full rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 cursor-pointer"
        >
          Add Event
        </button>
      </form>
    </div>
  );
}

function MemorySearchView({ workId }: { workId: string }) {
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');

  const { data, isFetching } = useQuery({
    queryKey: ['memory-search', workId, submitted],
    queryFn: () => api.searchMemory(workId, submitted),
    enabled: submitted.trim().length > 0,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(query);
  };

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-6 space-y-4">
      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search indexed canon (chapter summaries, events, characters, objects, locations)..."
          className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 cursor-pointer"
        >
          Search
        </button>
      </form>

      {isFetching && <div className="text-xs text-stone-500">Searching SQLite FTS5 index...</div>}

      <div className="space-y-2">
        {(data?.results ?? []).map((r, i) => (
          <div key={i} className="rounded-lg border border-stone-200 p-3">
            <div className="flex items-center justify-between text-xs text-stone-500">
              <span className="uppercase font-semibold">{r.source_type}</span>
              <span>Score: {r.score.toFixed(2)}</span>
            </div>
            <div className="font-medium text-sm text-stone-900 mt-0.5">{r.title}</div>
            <p className="text-xs text-stone-600 mt-1">{r.content}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function hasAnyProfileValue(profile: CharacterProfile): boolean {
  return Object.values(profile).some((section) =>
    Object.values(section as Record<string, string>).some((v) => typeof v === 'string' && v.trim() !== ''),
  );
}

function BibleQuickFillBar<T>({
  workId,
  entityType,
  mode,
  placeholder,
  getExisting,
  onApply,
}: {
  workId: string;
  entityType: BibleEntityType;
  mode: 'create' | 'edit';
  placeholder: string;
  getExisting?: () => unknown;
  onApply: (data: T) => void;
}) {
  const [prompt, setPrompt] = useState('');
  const [status, setStatus] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const fillMut = useMutation({
    mutationFn: () =>
      api.autofillBibleEntity(workId, {
        entity_type: entityType,
        prompt,
        existing: getExisting?.(),
        mode,
      }),
    onSuccess: (res) => {
      setErrMsg('');
      onApply(res.data as T);
      setStatus('Form populated — review and save.');
    },
    onError: (err) => {
      setStatus('');
      setErrMsg(err instanceof Error ? err.message : 'Failed to generate entry');
    },
  });

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-950">
          <Sparkles className="h-3.5 w-3.5 text-amber-700" />
          Quick Fill with AI (Story Bible Assistant)
        </div>
        <button
          type="button"
          disabled={fillMut.isPending || !prompt.trim()}
          onClick={() => fillMut.mutate()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-1 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
        >
          <Sparkles className="h-3 w-3" />
          {fillMut.isPending ? 'Generating...' : 'Generate & Fill'}
        </button>
      </div>
      <textarea
        rows={2}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs text-stone-900 focus:border-stone-900 focus:outline-none"
      />
      {status && <div className="text-xs text-emerald-800">{status}</div>}
      {errMsg && <div className="text-xs text-red-700">{errMsg}</div>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-stone-100 pt-4">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-3">{title}</h4>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  required,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-stone-600 mb-1">{label}</label>
      <input
        required={required}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm text-stone-900 focus:border-stone-900 focus:outline-none"
      />
    </div>
  );
}

function TextAreaField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-stone-600 mb-1">{label}</label>
      <textarea
        rows={2}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm text-stone-900 focus:border-stone-900 focus:outline-none"
      />
    </div>
  );
}
