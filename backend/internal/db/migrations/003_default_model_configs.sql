INSERT INTO model_configs (role, provider_url, model_id, temperature, max_tokens, force_json, api_key_override, updated_at)
VALUES
    ('beat_planner', 'https://openrouter.ai/api/v1', 'deepseek/deepseek-chat-v3-0324', 0.4, 2500, 1, '', datetime('now')),
    ('editor_critique', 'https://openrouter.ai/api/v1', 'deepseek/deepseek-r1', 0.5, 3000, 0, '', datetime('now')),
    ('embeddings', 'https://openrouter.ai/api/v1', 'qwen/qwen3-embedding-8b', 0.0, 512, 0, '', datetime('now')),
    ('prose_drafter', 'https://openrouter.ai/api/v1', 'deepseek/deepseek-chat-v3-0324', 0.7, 6000, 0, '', datetime('now')),
    ('summarizer', 'https://openrouter.ai/api/v1', 'deepseek/deepseek-chat-v3-0324', 0.2, 2500, 1, '', datetime('now')),
    ('validator', 'https://openrouter.ai/api/v1', 'qwen/qwen-2.5-72b-instruct', 0.1, 3000, 1, '', datetime('now')),
    ('bible_assistant', 'https://openrouter.ai/api/v1', 'openai/gpt-4o-mini', 0.3, 2500, 1, '', datetime('now'))
ON CONFLICT(role) DO UPDATE SET
    model_id = excluded.model_id,
    temperature = excluded.temperature,
    max_tokens = excluded.max_tokens,
    force_json = excluded.force_json,
    updated_at = excluded.updated_at;
