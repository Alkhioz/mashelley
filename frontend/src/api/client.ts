import type {
  BeatOutline,
  BibleCharacterDraft,
  BibleEntityType,
  BibleEventDraft,
  BibleLocationDraft,
  BibleLoreDraft,
  BibleObjectDraft,
  Chapter,
  Character,
  CharacterRPGState,
  CharacterRelationship,
  CoverGenerationInput,
  HiddenTruth,
  InviteLink,
  LoreEntry,
  ModelConfig,
  ModelRole,
  ProposedEvent,
  ProposedStateUpdate,
  PublicInviteInfo,
  SceneEntities,
  SeedOptions,
  SeedPlan,
  StoryEvent,
  StoryLocation,
  StoryObject,
  UILanguage,
  UITheme,
  User,
  ValidationReport,
  Work,
  WorkDraft,
  WriterConfigSafetyResult,
  WriterLLMConfig,
  MemorySearchResult,
  AIUsageEvent,
  AIUsageLimitRuleInput,
  AdminAIUsageResponse,
  UserAIUsageSummary,
} from '../types';

export class ApiError extends Error {
  status: number;
  data?: unknown;
  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });

  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    let data: unknown;
    try {
      data = await res.json();
      if (data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string') {
        msg = (data as { error: string }).error;
      }
    } catch {
      // ignore non-json
    }
    throw new ApiError(res.status, msg, data);
  }
  return res.json();
}

export const api = {
  // Auth
  me: () => request<{ user: User }>('/api/auth/me'),
  login: (username: string, password: string) =>
    request<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  updateMyProfile: (payload: {
    username?: string;
    display_name?: string;
    current_password?: string;
    new_password?: string;
  }) =>
    request<{ user: User }>('/api/auth/me/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  updateMyPreferences: (payload: { ui_language?: UILanguage; ui_theme?: UITheme }) =>
    request<{ user: User }>('/api/auth/me/preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getMyWriterConfig: () => request<{ writer_config: WriterLLMConfig }>('/api/auth/me/writer-config'),
  updateMyWriterConfig: (payload: WriterLLMConfig) =>
    request<{ user: User; writer_config: WriterLLMConfig; safety_check: WriterConfigSafetyResult }>(
      '/api/auth/me/writer-config',
      { method: 'PUT', body: JSON.stringify(payload) },
    ),

  // Admin Users
  listUsers: () => request<{ users: User[] }>('/api/admin/users'),
  createUser: (payload: { username: string; display_name: string; password: string; role: string }) =>
    request<{ user: User }>('/api/admin/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (
    id: string,
    payload: { display_name?: string; role?: string; is_active?: boolean; password?: string },
  ) => request<{ user: User }>(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteUser: (id: string) => request<{ ok: boolean }>(`/api/admin/users/${id}`, { method: 'DELETE' }),

  // Invites (Admin & Public)
  listInvites: () => request<{ invites: InviteLink[] }>('/api/admin/invites'),
  createInvite: (payload: {
    role: string;
    expires_in_minutes?: number;
    expires_in_hours?: number;
    expires_at?: string;
  }) => request<{ invite: InviteLink }>('/api/admin/invites', { method: 'POST', body: JSON.stringify(payload) }),
  deleteInvite: (id: string) => request<{ ok: boolean }>(`/api/admin/invites/${id}`, { method: 'DELETE' }),
  getInvite: (token: string) => request<{ invite: PublicInviteInfo }>(`/api/invites/${encodeURIComponent(token)}`),
  acceptInvite: (token: string, payload: { username: string; display_name: string; password: string }) =>
    request<{ user: User }>(`/api/invites/${encodeURIComponent(token)}/accept`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Works
  listWorks: () => request<{ works: Work[] }>('/api/works'),
  getWork: (workId: string) => request<{ work: Work }>(`/api/works/${workId}`),
  createWork: (payload: Partial<Work>) =>
    request<{ work: Work }>('/api/works', { method: 'POST', body: JSON.stringify(payload) }),
  updateWork: (workId: string, payload: Partial<Work>) =>
    request<{ work: Work }>(`/api/works/${workId}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteWork: (workId: string) => request<{ ok: boolean }>(`/api/works/${workId}`, { method: 'DELETE' }),
  deleteWorkCover: (workId: string) => request<{ work: Work }>(`/api/works/${workId}/cover`, { method: 'DELETE' }),
  generateWorkCover: (workId: string, payload: CoverGenerationInput) =>
    request<{ work: Work; prompt: string }>(`/api/works/${workId}/llm/cover`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Story Bible
  listCharacters: (workId: string) => request<{ characters: Character[] }>(`/api/works/${workId}/characters`),
  createCharacter: (workId: string, payload: Partial<Character>) =>
    request<{ character: Character }>(`/api/works/${workId}/characters`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCharacter: (workId: string, id: string, payload: Partial<Character>) =>
    request<{ character: Character }>(`/api/works/${workId}/characters/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteCharacter: (workId: string, id: string) =>
    request<{ ok: boolean }>(`/api/works/${workId}/characters/${id}`, { method: 'DELETE' }),

  listObjects: (workId: string) => request<{ objects: StoryObject[] }>(`/api/works/${workId}/objects`),
  createObject: (workId: string, payload: Partial<StoryObject>) =>
    request<{ object: StoryObject }>(`/api/works/${workId}/objects`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateObject: (workId: string, id: string, payload: Partial<StoryObject>) =>
    request<{ object: StoryObject }>(`/api/works/${workId}/objects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteObject: (workId: string, id: string) =>
    request<{ ok: boolean }>(`/api/works/${workId}/objects/${id}`, { method: 'DELETE' }),

  listLocations: (workId: string) => request<{ locations: StoryLocation[] }>(`/api/works/${workId}/locations`),
  createLocation: (workId: string, payload: Partial<StoryLocation>) =>
    request<{ location: StoryLocation }>(`/api/works/${workId}/locations`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateLocation: (workId: string, id: string, payload: Partial<StoryLocation>) =>
    request<{ location: StoryLocation }>(`/api/works/${workId}/locations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteLocation: (workId: string, id: string) =>
    request<{ ok: boolean }>(`/api/works/${workId}/locations/${id}`, { method: 'DELETE' }),

  listEvents: (workId: string) => request<{ events: StoryEvent[] }>(`/api/works/${workId}/events`),
  createEvent: (workId: string, payload: Partial<StoryEvent>) =>
    request<{ event: StoryEvent }>(`/api/works/${workId}/events`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateEvent: (workId: string, id: string, payload: Partial<StoryEvent>) =>
    request<{ event: StoryEvent }>(`/api/works/${workId}/events/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteEvent: (workId: string, id: string) =>
    request<{ ok: boolean }>(`/api/works/${workId}/events/${id}`, { method: 'DELETE' }),

  listLore: (workId: string) => request<{ lore: LoreEntry[] }>(`/api/works/${workId}/lore`),
  createLore: (workId: string, payload: Partial<LoreEntry>) =>
    request<{ lore_entry: LoreEntry }>(`/api/works/${workId}/lore`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateLore: (workId: string, id: string, payload: Partial<LoreEntry>) =>
    request<{ lore_entry: LoreEntry }>(`/api/works/${workId}/lore/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteLore: (workId: string, id: string) =>
    request<{ ok: boolean }>(`/api/works/${workId}/lore/${id}`, { method: 'DELETE' }),

  listRelationships: (workId: string) =>
    request<{ relationships: CharacterRelationship[] }>(`/api/works/${workId}/relationships`),
  createRelationship: (workId: string, payload: Partial<CharacterRelationship>) =>
    request<{ relationship: CharacterRelationship }>(`/api/works/${workId}/relationships`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateRelationship: (workId: string, id: string, payload: Partial<CharacterRelationship>) =>
    request<{ relationship: CharacterRelationship }>(`/api/works/${workId}/relationships/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteRelationship: (workId: string, id: string) =>
    request<{ ok: boolean }>(`/api/works/${workId}/relationships/${id}`, { method: 'DELETE' }),

  listTruths: (workId: string) => request<{ truths: HiddenTruth[] }>(`/api/works/${workId}/truths`),
  createTruth: (workId: string, payload: Partial<HiddenTruth>) =>
    request<{ truth: HiddenTruth }>(`/api/works/${workId}/truths`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTruth: (workId: string, id: string, payload: Partial<HiddenTruth>) =>
    request<{ truth: HiddenTruth }>(`/api/works/${workId}/truths/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTruth: (workId: string, id: string) =>
    request<{ ok: boolean }>(`/api/works/${workId}/truths/${id}`, { method: 'DELETE' }),

  searchMemory: (workId: string, q: string) =>
    request<{ results: MemorySearchResult[] }>(`/api/works/${workId}/memory/search?q=${encodeURIComponent(q)}`),

  // Chapters
  listChapters: (workId: string) => request<{ chapters: Chapter[] }>(`/api/works/${workId}/chapters`),
  getChapter: (workId: string, chapterId: string) =>
    request<{ chapter: Chapter }>(`/api/works/${workId}/chapters/${chapterId}`),
  createChapter: (workId: string, payload: Partial<Chapter>) =>
    request<{ chapter: Chapter }>(`/api/works/${workId}/chapters`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateChapter: (workId: string, chapterId: string, payload: Partial<Chapter>) =>
    request<{ chapter: Chapter }>(`/api/works/${workId}/chapters/${chapterId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteChapter: (workId: string, chapterId: string) =>
    request<{ ok: boolean }>(`/api/works/${workId}/chapters/${chapterId}`, { method: 'DELETE' }),
  approveChapter: (
    workId: string,
    chapterId: string,
    payload: {
      summary?: string;
      proposed_events?: ProposedEvent[];
      proposed_state_updates?: ProposedStateUpdate[];
      character_rpg_state_commits?: Record<string, CharacterRPGState>;
    },
  ) =>
    request<{ chapter: Chapter }>(`/api/works/${workId}/chapters/${chapterId}/approve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  unpublishChapter: (workId: string, chapterId: string) =>
    request<{ chapter: Chapter }>(`/api/works/${workId}/chapters/${chapterId}/unpublish`, {
      method: 'POST',
    }),

  // LLM Config & Pipeline
  listModels: () => request<{ models: ModelConfig[] }>('/api/llm/models'),
  updateModel: (
    role: ModelRole,
    payload: {
      provider_url: string;
      model_id: string;
      temperature: number;
      max_tokens: number;
      force_json: boolean;
      api_key_override?: string;
    },
  ) => request<{ model: ModelConfig }>(`/api/llm/models/${role}`, { method: 'PUT', body: JSON.stringify(payload) }),

  planBeat: (
    workId: string,
    payload: {
      chapter_id?: string;
      chapter_title: string;
      scene_prompt: string;
      scene_entities: SceneEntities;
      target_words?: number;
      character_state_overrides?: Record<string, CharacterRPGState>;
    },
  ) =>
    request<{ beat_outline: BeatOutline }>(`/api/works/${workId}/llm/plan-beat`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  draftProse: (
    workId: string,
    payload: {
      chapter_id?: string;
      chapter_title: string;
      scene_prompt: string;
      scene_entities: SceneEntities;
      beat_outline?: BeatOutline | null;
      existing_prose?: string;
      target_words?: number;
      character_state_overrides?: Record<string, CharacterRPGState>;
    },
  ) =>
    request<{ content: string; beat_outline?: BeatOutline | null; segments?: number }>(
      `/api/works/${workId}/llm/draft`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  validateProse: (
    workId: string,
    payload: {
      chapter_id?: string;
      scene_entities: SceneEntities;
      content: string;
      use_llm: boolean;
      character_state_overrides?: Record<string, CharacterRPGState>;
    },
  ) =>
    request<{ validation_report: ValidationReport }>(`/api/works/${workId}/llm/validate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  summarizeChapter: (
    workId: string,
    payload: {
      chapter_id?: string;
      chapter_number: number;
      chapter_title: string;
      scene_entities: SceneEntities;
      content: string;
      character_state_overrides?: Record<string, CharacterRPGState>;
    },
  ) =>
    request<{
      summary_result: {
        summary: string;
        proposed_events: ProposedEvent[];
        proposed_state_updates: ProposedStateUpdate[];
      };
    }>(`/api/works/${workId}/llm/summarize`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  critiqueChapter: (
    workId: string,
    payload: {
      chapter_title: string;
      scene_entities: SceneEntities;
      content: string;
      character_state_overrides?: Record<string, CharacterRPGState>;
    },
  ) =>
    request<{ critique: string }>(`/api/works/${workId}/llm/critique`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  autofillWork: (payload: { prompt: string; existing?: unknown }) =>
    request<{ work: WorkDraft }>('/api/llm/work-autofill', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  planBibleSeed: (workId: string, payload: { prompt: string; options?: SeedOptions }) =>
    request<{ seed: SeedPlan }>(`/api/works/${workId}/llm/bible-seed`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  planBibleSeedPreview: (payload: { work: Partial<WorkDraft>; prompt: string; options?: SeedOptions }) =>
    request<{ seed: SeedPlan }>('/api/llm/bible-seed-preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  autofillBibleEntityPreview: <T extends BibleEntityType>(payload: {
    work: Partial<WorkDraft>;
    entity_type: T;
    prompt: string;
    existing?: unknown;
    mode?: 'create' | 'edit';
  }) =>
    request<{
      entity_type: T;
      data: T extends 'character'
        ? BibleCharacterDraft
        : T extends 'object'
        ? BibleObjectDraft
        : T extends 'location'
        ? BibleLocationDraft
        : T extends 'lore'
        ? BibleLoreDraft
        : BibleEventDraft;
    }>('/api/llm/bible-autofill-preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  autofillBibleEntity: <T extends BibleEntityType>(
    workId: string,
    payload: {
      entity_type: T;
      prompt: string;
      existing?: unknown;
      mode?: 'create' | 'edit';
    },
  ) =>
    request<{
      entity_type: T;
      data: T extends 'character'
        ? BibleCharacterDraft
        : T extends 'object'
        ? BibleObjectDraft
        : T extends 'location'
        ? BibleLocationDraft
        : T extends 'lore'
        ? BibleLoreDraft
        : BibleEventDraft;
    }>(`/api/works/${workId}/llm/bible-autofill`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // AI Usage Rates & Limits
  getMyAIUsage: () => request<{ usage: UserAIUsageSummary; events: AIUsageEvent[] }>('/api/auth/me/ai-usage'),
  getAdminAIUsage: () => request<AdminAIUsageResponse>('/api/admin/ai-usage'),
  updateUserAILimits: (userId: string, limits: AIUsageLimitRuleInput[]) =>
    request<{ usage: UserAIUsageSummary }>(`/api/admin/ai-usage/users/${userId}/limits`, {
      method: 'PUT',
      body: JSON.stringify({ limits }),
    }),
  getUserAIEvents: (userId: string) =>
    request<{ events: AIUsageEvent[] }>(`/api/admin/ai-usage/users/${userId}/events`),
  resetUserAIUsage: (userId: string) =>
    request<{ usage: UserAIUsageSummary }>(`/api/admin/ai-usage/users/${userId}/reset`, {
      method: 'POST',
    }),
};
