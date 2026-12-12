ALTER TABLE characters RENAME COLUMN araki_profile_json TO character_profile_json;

UPDATE story_objects
SET location_id = NULL
WHERE owner_character_id IS NOT NULL AND location_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS lore_entries (
    id TEXT PRIMARY KEY,
    work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'folklore',
    summary TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    rules_and_limits TEXT NOT NULL DEFAULT '',
    cultural_impact TEXT NOT NULL DEFAULT '',
    related_location_id TEXT REFERENCES locations(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lore_entries_work_id ON lore_entries(work_id);
