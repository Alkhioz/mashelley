UPDATE model_configs
SET model_id = 'google/gemini-2.5-flash-image', updated_at = datetime('now')
WHERE role = 'cover_generator' AND model_id = 'google/gemini-2.5-flash-image-preview';
