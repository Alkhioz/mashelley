CREATE TABLE IF NOT EXISTS model_configs_new (
    role TEXT PRIMARY KEY CHECK(role IN ('beat_planner', 'prose_drafter', 'validator', 'summarizer', 'editor_critique', 'embeddings', 'bible_assistant')),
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
VALUES ('bible_assistant', 'https://openrouter.ai/api/v1', 'openai/gpt-4o-mini', 0.3, 2500, 1, '', datetime('now'));
