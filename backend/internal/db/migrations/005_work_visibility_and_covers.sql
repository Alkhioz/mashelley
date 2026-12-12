ALTER TABLE works ADD COLUMN is_published INTEGER NOT NULL DEFAULT 1;
ALTER TABLE works ADD COLUMN cover_image TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS model_configs_new (
    role TEXT PRIMARY KEY CHECK(role IN ('beat_planner', 'prose_drafter', 'validator', 'summarizer', 'editor_critique', 'embeddings', 'bible_assistant', 'cover_generator')),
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
VALUES ('cover_generator', 'https://openrouter.ai/api/v1', 'google/gemini-2.5-flash-image', 0.7, 1024, 0, '', datetime('now'));
