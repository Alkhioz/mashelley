package store

import (
	"database/sql"
	"errors"
	"strings"

	"mashelley/backend/internal/models"
)

type UpsertModelConfigInput struct {
	ProviderURL    string  `json:"provider_url"`
	ModelID        string  `json:"model_id"`
	Temperature    float64 `json:"temperature"`
	MaxTokens      int     `json:"max_tokens"`
	ForceJSON      bool    `json:"force_json"`
	APIKeyOverride *string `json:"api_key_override"`
}

func (s *Store) ListModelConfigs() ([]models.ModelConfig, error) {
	rows, err := s.DB.Query(`
		SELECT role, provider_url, model_id, temperature, max_tokens, force_json, api_key_override, updated_at
		FROM model_configs ORDER BY role ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.ModelConfig, 0)
	for rows.Next() {
		var mc models.ModelConfig
		var forceJSON int
		var apiKey string
		if err := rows.Scan(&mc.Role, &mc.ProviderURL, &mc.ModelID, &mc.Temperature, &mc.MaxTokens, &forceJSON, &apiKey, &mc.UpdatedAt); err != nil {
			return nil, err
		}
		mc.ForceJSON = forceJSON == 1
		mc.HasAPIKeyOverride = strings.TrimSpace(apiKey) != ""
		mc.APIKeyOverride = apiKey
		out = append(out, mc)
	}
	return out, rows.Err()
}

func (s *Store) GetModelConfig(role models.ModelRole) (*models.ModelConfig, error) {
	if !role.IsValid() {
		return nil, errors.New("invalid model role")
	}
	var mc models.ModelConfig
	var forceJSON int
	var apiKey string
	err := s.DB.QueryRow(`
		SELECT role, provider_url, model_id, temperature, max_tokens, force_json, api_key_override, updated_at
		FROM model_configs WHERE role = ?
	`, role).Scan(&mc.Role, &mc.ProviderURL, &mc.ModelID, &mc.Temperature, &mc.MaxTokens, &forceJSON, &apiKey, &mc.UpdatedAt)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	mc.ForceJSON = forceJSON == 1
	mc.HasAPIKeyOverride = strings.TrimSpace(apiKey) != ""
	mc.APIKeyOverride = apiKey
	return &mc, nil
}

func (s *Store) UpsertModelConfig(role models.ModelRole, in UpsertModelConfigInput) (*models.ModelConfig, error) {
	if !role.IsValid() {
		return nil, errors.New("invalid model role")
	}
	modelID := strings.TrimSpace(in.ModelID)
	if modelID == "" {
		return nil, errors.New("model_id is required")
	}
	providerURL := strings.TrimRight(strings.TrimSpace(in.ProviderURL), "/")
	if providerURL == "" {
		providerURL = "https://openrouter.ai/api/v1"
	}
	maxTokens := in.MaxTokens
	if maxTokens <= 0 {
		maxTokens = 4096
	}

	existing, err := s.GetModelConfig(role)
	apiKey := ""
	if err == nil {
		apiKey = existing.APIKeyOverride
	}
	if in.APIKeyOverride != nil {
		apiKey = strings.TrimSpace(*in.APIKeyOverride)
	}

	now := nowUTC()
	_, err = s.DB.Exec(`
		INSERT INTO model_configs (role, provider_url, model_id, temperature, max_tokens, force_json, api_key_override, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(role) DO UPDATE SET
			provider_url = excluded.provider_url,
			model_id = excluded.model_id,
			temperature = excluded.temperature,
			max_tokens = excluded.max_tokens,
			force_json = excluded.force_json,
			api_key_override = excluded.api_key_override,
			updated_at = excluded.updated_at
	`, role, providerURL, modelID, in.Temperature, maxTokens, boolToInt(in.ForceJSON), apiKey, now)
	if err != nil {
		return nil, err
	}
	return s.GetModelConfig(role)
}
