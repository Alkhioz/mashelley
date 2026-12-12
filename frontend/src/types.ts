export type Role = 'admin' | 'writer' | 'reader';
export type UILanguage = 'en' | 'es';
export type UITheme = 'light' | 'dark';

export interface WriterLLMConfig {
  style_instructions: string;
  pov_preference: string;
  tone_notes: string;
  avoid_notes: string;
}

export function emptyWriterLLMConfig(): WriterLLMConfig {
  return {
    style_instructions: '',
    pov_preference: '',
    tone_notes: '',
    avoid_notes: '',
  };
}

export interface WriterConfigSafetyResult {
  safe: boolean;
  risk_level: string;
  categories: string[];
  reason: string;
}

export interface User {
  id: string;
  username: string;
  display_name: string;
  role: Role;
  is_active: boolean;
  writer_config?: WriterLLMConfig;
  ui_language?: UILanguage;
  ui_theme?: UITheme;
  created_at: string;
  updated_at: string;
}

export interface InviteLink {
  id: string;
  token: string;
  role: Role;
  created_by: string;
  created_by_username: string;
  expires_at: string;
  created_at: string;
}

export interface PublicInviteInfo {
  role: Role;
  expires_at: string;
}

export interface Work {
  id: string;
  title: string;
  slug: string;
  genre: string;
  subgenre: string;
  language: string;
  synopsis: string;
  status: 'ongoing' | 'completed' | 'hiatus' | 'archived';
  tags: string[];
  metadata: Record<string, string>;
  author_id: string;
  author_name: string;
  author_username: string;
  is_published: boolean;
  has_cover: boolean;
  cover_url?: string;
  approved_chapter_count: number;
  draft_chapter_count?: number;
  created_at: string;
  updated_at: string;
}

export interface CharacterProfile {
  identity: {
    age: string;
    occupation: string;
    origin: string;
    appearance: string;
    distinguishing_marks: string;
  };
  physicality: {
    build: string;
    gait_posture: string;
    mannerisms: string;
    health_limits: string;
  };
  psychology: {
    core_desire: string;
    core_fear: string;
    fatal_flaw: string;
    moral_boundary: string;
    blind_spots: string;
    under_pressure: string;
  };
  social_history: {
    upbringing: string;
    key_trauma: string;
    secrets: string;
    allies: string;
    rivals: string;
    social_status: string;
  };
  voice_dialogue: {
    register: string;
    verbal_tics: string;
    taboo_topics: string;
  };
  mutable_state: {
    current_injuries: string;
    current_possessions: string;
    current_knowledge: string;
    emotional_baseline: string;
  };
}

export function emptyCharacterProfile(): CharacterProfile {
  return {
    identity: { age: '', occupation: '', origin: '', appearance: '', distinguishing_marks: '' },
    physicality: { build: '', gait_posture: '', mannerisms: '', health_limits: '' },
    psychology: { core_desire: '', core_fear: '', fatal_flaw: '', moral_boundary: '', blind_spots: '', under_pressure: '' },
    social_history: { upbringing: '', key_trauma: '', secrets: '', allies: '', rivals: '', social_status: '' },
    voice_dialogue: { register: '', verbal_tics: '', taboo_topics: '' },
    mutable_state: { current_injuries: '', current_possessions: '', current_knowledge: '', emotional_baseline: '' },
  };
}

export interface CharacterCondition {
  name: string;
  category: 'injury' | 'status_effect' | 'buff' | 'debuff' | 'psychological' | string;
  severity: 'minor' | 'moderate' | 'severe' | 'critical' | string;
  notes: string;
  source: string;
}

export interface CharacterRPGState {
  health_status: string;
  energy_level: string;
  emotional_state: string;
  status?: 'alive' | 'dead' | 'missing' | 'unknown';
  current_location_id?: string | null;
  conditions: CharacterCondition[];
  possessions: string[];
  known_facts: string[];
  custom_flags: Record<string, string>;
}

export function emptyCharacterRPGState(): CharacterRPGState {
  return {
    health_status: '',
    energy_level: '',
    emotional_state: '',
    conditions: [],
    possessions: [],
    known_facts: [],
    custom_flags: {},
  };
}

export interface Character {
  id: string;
  work_id: string;
  name: string;
  aliases: string[];
  role_in_story: string;
  status: 'alive' | 'dead' | 'missing' | 'unknown';
  current_location_id: string | null;
  character_profile: CharacterProfile;
  rpg_state?: CharacterRPGState;
  created_at: string;
  updated_at: string;
}

export interface CharacterRelationship {
  id: string;
  work_id: string;
  source_character_id: string;
  target_character_id: string;
  relationship_type: string;
  label: string;
  trust_level: number;
  status: string;
  is_bidirectional: boolean;
  dynamic_notes: string;
  shared_history: string;
  created_at: string;
  updated_at: string;
}

export interface HiddenTruth {
  id: string;
  work_id: string;
  title: string;
  truth_content: string;
  status: 'hidden' | 'discovered';
  reveal_conditions: string;
  foreshadowing_hints: string;
  known_by_character_ids: string[];
  related_character_ids: string[];
  related_location_ids: string[];
  discovered_chapter_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoryObject {
  id: string;
  work_id: string;
  name: string;
  description: string;
  properties: Record<string, string>;
  owner_character_id: string | null;
  location_id: string | null;
  state: string;
  created_at: string;
  updated_at: string;
}

export interface StoryLocation {
  id: string;
  work_id: string;
  name: string;
  description: string;
  sensory_details: string;
  rules_and_layout: string;
  parent_location_id: string | null;
  state: string;
  created_at: string;
  updated_at: string;
}

export interface LoreEntry {
  id: string;
  work_id: string;
  name: string;
  category: string;
  summary: string;
  details: string;
  rules_and_limits: string;
  cultural_impact: string;
  related_location_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoryEvent {
  id: string;
  work_id: string;
  chapter_id: string | null;
  sequence_order: number;
  in_world_time: string;
  title: string;
  description: string;
  location_id: string | null;
  character_ids: string[];
  object_ids: string[];
  consequences: string;
  created_at: string;
}

export interface SceneEntities {
  character_ids: string[];
  object_ids: string[];
  location_ids: string[];
}

export interface BeatItem {
  order: number;
  focus_actor: string;
  action: string;
  dialogue_subtext: string;
  physical_mechanics: string;
  entities_used: string[];
}

export interface BeatOutline {
  scene_goal: string;
  setting_notes: string;
  beats: BeatItem[];
  continuity_reminders: string[];
}

export interface EntityValidation {
  entity_type: string;
  entity_id: string;
  name: string;
  valid: boolean;
  appears_in_prose: boolean;
  notes: string;
}

export interface ContinuityIssue {
  severity: 'error' | 'warning';
  category: string;
  description: string;
  excerpt?: string;
}

export interface AntiSlopIssue {
  rule: string;
  severity: 'error' | 'warning';
  description: string;
  excerpt?: string;
}

export interface ValidationReport {
  overall_pass: boolean;
  deterministic_checks: ContinuityIssue[];
  entity_validations: EntityValidation[];
  continuity_issues: ContinuityIssue[];
  anti_slop_issues: AntiSlopIssue[];
  llm_reviewed: boolean;
  raw_notes?: string;
}

export interface ProposedEvent {
  title: string;
  in_world_time: string;
  description: string;
  location_id: string | null;
  character_ids: string[];
  object_ids: string[];
  consequences: string;
  accepted: boolean;
}

export interface ProposedStateUpdate {
  entity_type: 'character' | 'object' | 'location' | 'hidden_truth';
  entity_id: string;
  entity_name: string;
  field: string;
  new_value: string;
  reason: string;
  accepted: boolean;
}

export interface Chapter {
  id: string;
  work_id: string;
  chapter_number: number;
  title: string;
  status: 'draft' | 'approved';
  content: string;
  beat_outline?: BeatOutline | null;
  scene_entities: SceneEntities;
  validation_report?: ValidationReport | null;
  summary: string;
  proposed_events: ProposedEvent[];
  proposed_state_updates: ProposedStateUpdate[];
  author_id: string;
  approved_by?: string | null;
  approved_at?: string | null;
  created_at: string;
  updated_at: string;
}

export type ModelRole =
  | 'beat_planner'
  | 'prose_drafter'
  | 'validator'
  | 'summarizer'
  | 'editor_critique'
  | 'embeddings'
  | 'bible_assistant'
  | 'cover_generator'
  | 'prompt_guard';

export type BibleEntityType = 'character' | 'object' | 'location' | 'event' | 'lore';

export interface BibleCharacterDraft {
  name: string;
  aliases: string[];
  role_in_story: string;
  status: 'alive' | 'dead' | 'missing' | 'unknown';
  current_location_id: string | null;
  character_profile: CharacterProfile;
}

export interface BibleObjectDraft {
  name: string;
  description: string;
  state: string;
  owner_character_id: string | null;
  location_id: string | null;
  properties: Record<string, string>;
}

export interface BibleLocationDraft {
  name: string;
  description: string;
  sensory_details: string;
  rules_and_layout: string;
  parent_location_id: string | null;
  state: string;
}

export interface BibleEventDraft {
  title: string;
  in_world_time: string;
  description: string;
  consequences: string;
  location_id: string | null;
  character_ids: string[];
  object_ids: string[];
}

export interface BibleLoreDraft {
  name: string;
  category: string;
  summary: string;
  details: string;
  rules_and_limits: string;
  cultural_impact: string;
  related_location_id: string | null;
}

export interface WorkDraft {
  title: string;
  genre: string;
  subgenre: string;
  language: 'en' | 'es';
  synopsis: string;
  tags: string[];
  notes: string;
}

export interface SeedItem {
  name_hint: string;
  notes: string;
}

export interface SeedPlan {
  locations: SeedItem[];
  characters: SeedItem[];
  objects: SeedItem[];
  lore: SeedItem[];
}

export interface SeedOptions {
  characters_count: number;
  locations_count: number;
  objects_count: number;
  lore_count: number;
  include_protagonist: boolean;
  include_villain: boolean;
  include_mentor: boolean;
  include_ally: boolean;
  include_faction: boolean;
  include_magic_or_tech: boolean;
  include_mystery_hook: boolean;
}

export function emptySeedOptions(): SeedOptions {
  return {
    characters_count: 0,
    locations_count: 0,
    objects_count: 0,
    lore_count: 0,
    include_protagonist: false,
    include_villain: false,
    include_mentor: false,
    include_ally: false,
    include_faction: false,
    include_magic_or_tech: false,
    include_mystery_hook: false,
  };
}

export function defaultNewWorkSeedOptions(): SeedOptions {
  return {
    characters_count: 3,
    locations_count: 2,
    objects_count: 2,
    lore_count: 2,
    include_protagonist: true,
    include_villain: true,
    include_mentor: false,
    include_ally: false,
    include_faction: false,
    include_magic_or_tech: false,
    include_mystery_hook: false,
  };
}

export interface ModelConfig {
  role: ModelRole;
  provider_url: string;
  model_id: string;
  temperature: number;
  max_tokens: number;
  force_json: boolean;
  has_api_key_override: boolean;
  updated_at: string;
}

export interface CoverGenerationInput {
  include_synopsis: boolean;
  character_ids: string[];
  location_ids: string[];
  object_ids: string[];
  lore_ids: string[];
  style_notes: string;
  custom_prompt: string;
}

export interface MemorySearchResult {
  source_type: string;
  source_id: string;
  title: string;
  content: string;
  score: number;
}

export interface AIUsageLimit {
  id: string;
  user_id: string;
  label: string;
  max_cost_usd: number;
  window_seconds: number;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface AIUsageLimitRuleInput {
  label: string;
  max_cost_usd: number;
  window_seconds: number;
  enabled: boolean;
}

export interface AIUsageEvent {
  id: string;
  user_id: string;
  role: ModelRole;
  model_id: string;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  cost_usd: number;
  cost_source: string;
  created_at: string;
}

export interface AIUsageWindowStatus {
  limit_id: string;
  label: string;
  max_cost_usd: number;
  window_seconds: number;
  enabled: boolean;
  spent_usd: number;
  remaining_usd: number;
  percent_used: number;
  request_count: number;
  total_tokens: number;
  exceeded: boolean;
  retry_after_seconds: number;
}

export interface UserAIUsageSummary {
  user: User;
  limits: AIUsageLimit[];
  windows: AIUsageWindowStatus[];
  total_spent_usd: number;
  total_prompt_tokens: number;
  total_completion_tokens: number;
  total_tokens: number;
  total_requests: number;
  is_limited: boolean;
}

export interface AdminAIUsageResponse {
  users: UserAIUsageSummary[];
  totals: {
    total_spent_usd: number;
    total_prompt_tokens: number;
    total_completion_tokens: number;
    total_tokens: number;
    total_requests: number;
    limited_users: number;
  };
}
