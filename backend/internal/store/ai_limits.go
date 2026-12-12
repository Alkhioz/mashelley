package store

import (
	"errors"
	"fmt"
	"math"
	"strings"

	"github.com/google/uuid"

	"mashelley/backend/internal/models"
)

const (
	minLimitWindowSeconds int64 = 60
	maxLimitWindowSeconds int64 = 365 * 24 * 60 * 60
)

type AILimitRuleInput struct {
	Label         string  `json:"label"`
	MaxCostUSD    float64 `json:"max_cost_usd"`
	WindowSeconds int64   `json:"window_seconds"`
	Enabled       *bool   `json:"enabled"`
}

func (s *Store) ListUserAILimits(userID string) ([]models.AIUsageLimit, error) {
	rows, err := s.DB.Query(`
		SELECT id, user_id, label, max_cost_usd, window_seconds, enabled, created_at, updated_at
		FROM user_ai_limits
		WHERE user_id = ?
		ORDER BY window_seconds ASC, created_at ASC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.AIUsageLimit, 0)
	for rows.Next() {
		var item models.AIUsageLimit
		var enabled int
		if err := rows.Scan(
			&item.ID, &item.UserID, &item.Label, &item.MaxCostUSD,
			&item.WindowSeconds, &enabled, &item.CreatedAt, &item.UpdatedAt,
		); err != nil {
			return nil, err
		}
		item.Enabled = enabled == 1
		out = append(out, item)
	}
	return out, rows.Err()
}

func (s *Store) ListAllAILimits() (map[string][]models.AIUsageLimit, error) {
	rows, err := s.DB.Query(`
		SELECT id, user_id, label, max_cost_usd, window_seconds, enabled, created_at, updated_at
		FROM user_ai_limits
		ORDER BY window_seconds ASC, created_at ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make(map[string][]models.AIUsageLimit)
	for rows.Next() {
		var item models.AIUsageLimit
		var enabled int
		if err := rows.Scan(
			&item.ID, &item.UserID, &item.Label, &item.MaxCostUSD,
			&item.WindowSeconds, &enabled, &item.CreatedAt, &item.UpdatedAt,
		); err != nil {
			return nil, err
		}
		item.Enabled = enabled == 1
		out[item.UserID] = append(out[item.UserID], item)
	}
	return out, rows.Err()
}

func (s *Store) ReplaceUserAILimits(userID string, rules []AILimitRuleInput) ([]models.AIUsageLimit, error) {
	if _, err := s.GetUserByID(userID); err != nil {
		return nil, err
	}

	for i, r := range rules {
		if math.IsNaN(r.MaxCostUSD) || math.IsInf(r.MaxCostUSD, 0) || r.MaxCostUSD <= 0 {
			return nil, fmt.Errorf("rule %d: max_cost_usd must be greater than 0", i+1)
		}
		if r.WindowSeconds < minLimitWindowSeconds || r.WindowSeconds > maxLimitWindowSeconds {
			return nil, fmt.Errorf("rule %d: window_seconds must be between %d and %d", i+1, minLimitWindowSeconds, maxLimitWindowSeconds)
		}
	}

	tx, err := s.DB.Begin()
	if err != nil {
		return nil, err
	}
	defer func() {
		_ = tx.Rollback()
	}()

	if _, err := tx.Exec(`DELETE FROM user_ai_limits WHERE user_id = ?`, userID); err != nil {
		return nil, err
	}

	now := nowUTC()
	for _, r := range rules {
		enabled := true
		if r.Enabled != nil {
			enabled = *r.Enabled
		}
		label := strings.TrimSpace(r.Label)
		if len(label) > 80 {
			label = label[:80]
		}
		if _, err := tx.Exec(`
			INSERT INTO user_ai_limits (id, user_id, label, max_cost_usd, window_seconds, enabled, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)
		`, uuid.NewString(), userID, label, r.MaxCostUSD, r.WindowSeconds, boolToInt(enabled), now, now); err != nil {
			return nil, errors.New("failed to save user AI limit rule: " + err.Error())
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return s.ListUserAILimits(userID)
}
