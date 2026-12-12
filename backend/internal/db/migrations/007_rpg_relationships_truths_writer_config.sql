ALTER TABLE characters ADD COLUMN rpg_state_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE users ADD COLUMN writer_config_json TEXT NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS character_relationships (
    id TEXT PRIMARY KEY,
    work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    source_character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    target_character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    relationship_type TEXT NOT NULL DEFAULT 'acquaintance',
    label TEXT NOT NULL DEFAULT '',
    trust_level INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    is_bidirectional INTEGER NOT NULL DEFAULT 1,
    dynamic_notes TEXT NOT NULL DEFAULT '',
    shared_history TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_char_relationships_work_id ON character_relationships(work_id);

CREATE TABLE IF NOT EXISTS hidden_truths (
    id TEXT PRIMARY KEY,
    work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    truth_content TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'hidden' CHECK(status IN ('hidden', 'discovered')),
    reveal_conditions TEXT NOT NULL DEFAULT '',
    foreshadowing_hints TEXT NOT NULL DEFAULT '',
    known_by_character_ids_json TEXT NOT NULL DEFAULT '[]',
    related_character_ids_json TEXT NOT NULL DEFAULT '[]',
    related_location_ids_json TEXT NOT NULL DEFAULT '[]',
    discovered_chapter_id TEXT REFERENCES chapters(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_hidden_truths_work_id ON hidden_truths(work_id);

CREATE TABLE IF NOT EXISTS model_configs_new (
    role TEXT PRIMARY KEY CHECK(role IN ('beat_planner', 'prose_drafter', 'validator', 'summarizer', 'editor_critique', 'embeddings', 'bible_assistant', 'cover_generator', 'prompt_guard')),
    provider_url TEXT NOT NULL DEFAULT 'https://openrouter.ai/api/v1',
    model_id TEXT NOT NULL,
    temperature REAL NOT NULL DEFAULT 0.7,
    max_tokens INTEGER NOT NULL DEFAULT 4096,
    force_json INTEGER NOT NULL DEFAULT 0,
    api_key_override TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO model_configs_new (role, provider_url, model_id, temperature, max_tokens, force_json, api_key_override, updated_at)
SELECT role, provider_url, model_id, temperature, max_tokens, force_json, api_key_override, updated_at FROM model_configs;

DROP TABLE model_configs;
ALTER TABLE model_configs_new RENAME TO model_configs;

INSERT OR IGNORE INTO model_configs (role, provider_url, model_id, temperature, max_tokens, force_json, api_key_override, updated_at)
VALUES ('prompt_guard', 'https://openrouter.ai/api/v1', 'openai/gpt-4o-mini', 0.0, 512, 1, '', datetime('now'));

UPDATE model_configs SET max_tokens = 8192 WHERE role = 'prose_drafter' AND max_tokens < 8192;
UPDATE model_configs SET max_tokens = 3500 WHERE role = 'beat_planner' AND max_tokens < 3500;
