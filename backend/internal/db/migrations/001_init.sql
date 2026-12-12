PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'writer', 'reader')),
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS works (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    genre TEXT NOT NULL DEFAULT '',
    subgenre TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT 'en',
    synopsis TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'ongoing' CHECK(status IN ('ongoing', 'completed', 'hiatus', 'archived')),
    tags_json TEXT NOT NULL DEFAULT '[]',
    metadata_json TEXT NOT NULL DEFAULT '{}',
    author_id TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS locations (
    id TEXT PRIMARY KEY,
    work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    sensory_details TEXT NOT NULL DEFAULT '',
    rules_and_layout TEXT NOT NULL DEFAULT '',
    parent_location_id TEXT REFERENCES locations(id) ON DELETE SET NULL,
    state TEXT NOT NULL DEFAULT 'intact',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_locations_work_id ON locations(work_id);

CREATE TABLE IF NOT EXISTS characters (
    id TEXT PRIMARY KEY,
    work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    aliases_json TEXT NOT NULL DEFAULT '[]',
    role_in_story TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'alive' CHECK(status IN ('alive', 'dead', 'missing', 'unknown')),
    current_location_id TEXT REFERENCES locations(id) ON DELETE SET NULL,
    araki_profile_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_characters_work_id ON characters(work_id);

CREATE TABLE IF NOT EXISTS story_objects (
    id TEXT PRIMARY KEY,
    work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    properties_json TEXT NOT NULL DEFAULT '{}',
    owner_character_id TEXT REFERENCES characters(id) ON DELETE SET NULL,
    location_id TEXT REFERENCES locations(id) ON DELETE SET NULL,
    state TEXT NOT NULL DEFAULT 'intact',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_story_objects_work_id ON story_objects(work_id);

CREATE TABLE IF NOT EXISTS chapters (
    id TEXT PRIMARY KEY,
    work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    chapter_number INTEGER NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'approved')),
    content TEXT NOT NULL DEFAULT '',
    beat_outline_json TEXT NOT NULL DEFAULT '{}',
    scene_entities_json TEXT NOT NULL DEFAULT '{"character_ids":[],"object_ids":[],"location_ids":[]}',
    validation_report_json TEXT NOT NULL DEFAULT '{}',
    summary TEXT NOT NULL DEFAULT '',
    proposed_events_json TEXT NOT NULL DEFAULT '[]',
    proposed_state_updates_json TEXT NOT NULL DEFAULT '[]',
    author_id TEXT NOT NULL REFERENCES users(id),
    approved_by TEXT REFERENCES users(id),
    approved_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chapters_work_id ON chapters(work_id);

CREATE TABLE IF NOT EXISTS story_events (
    id TEXT PRIMARY KEY,
    work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    chapter_id TEXT REFERENCES chapters(id) ON DELETE SET NULL,
    sequence_order INTEGER NOT NULL DEFAULT 0,
    in_world_time TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    location_id TEXT REFERENCES locations(id) ON DELETE SET NULL,
    character_ids_json TEXT NOT NULL DEFAULT '[]',
    object_ids_json TEXT NOT NULL DEFAULT '[]',
    consequences TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_story_events_work_id ON story_events(work_id);

CREATE TABLE IF NOT EXISTS model_configs (
    role TEXT PRIMARY KEY CHECK(role IN ('beat_planner', 'prose_drafter', 'validator', 'summarizer', 'editor_critique', 'embeddings')),
    provider_url TEXT NOT NULL DEFAULT 'https://openrouter.ai/api/v1',
    model_id TEXT NOT NULL,
    temperature REAL NOT NULL DEFAULT 0.7,
    max_tokens INTEGER NOT NULL DEFAULT 4096,
    force_json INTEGER NOT NULL DEFAULT 0,
    api_key_override TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO model_configs (role, provider_url, model_id, temperature, max_tokens, force_json, api_key_override, updated_at)
VALUES
    ('beat_planner', 'https://openrouter.ai/api/v1', 'deepseek/deepseek-chat-v3-0324', 0.4, 2500, 1, '', datetime('now')),
    ('prose_drafter', 'https://openrouter.ai/api/v1', 'deepseek/deepseek-chat-v3-0324', 0.7, 6000, 0, '', datetime('now')),
    ('validator', 'https://openrouter.ai/api/v1', 'qwen/qwen-2.5-72b-instruct', 0.1, 3000, 1, '', datetime('now')),
    ('summarizer', 'https://openrouter.ai/api/v1', 'deepseek/deepseek-chat-v3-0324', 0.2, 2500, 1, '', datetime('now')),
    ('editor_critique', 'https://openrouter.ai/api/v1', 'deepseek/deepseek-r1', 0.5, 3000, 0, '', datetime('now')),
    ('embeddings', 'https://openrouter.ai/api/v1', 'qwen/qwen3-embedding-8b', 0.0, 512, 0, '', datetime('now'));

CREATE TABLE IF NOT EXISTS memory_embeddings (
    id TEXT PRIMARY KEY,
    work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    source_type TEXT NOT NULL CHECK(source_type IN ('chapter_summary', 'event', 'character', 'object', 'location')),
    source_id TEXT NOT NULL,
    content_text TEXT NOT NULL,
    embedding_blob BLOB NOT NULL,
    model_id TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(work_id, source_type, source_id)
);

CREATE INDEX IF NOT EXISTS idx_memory_embeddings_work_id ON memory_embeddings(work_id);

CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(
    work_id UNINDEXED,
    source_type UNINDEXED,
    source_id UNINDEXED,
    title,
    content
);
