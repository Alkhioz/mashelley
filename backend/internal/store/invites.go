package store

import (
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"mashelley/backend/internal/auth"
	"mashelley/backend/internal/models"
)

var ErrInviteExpired = errors.New("invite link has expired")

type CreateInviteInput struct {
	Role      models.Role
	CreatedBy string
	ExpiresAt time.Time
}

func generateInviteToken() (string, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", fmt.Errorf("generate invite token: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(raw), nil
}

func isInviteExpired(expiresAtStr string, now time.Time) bool {
	exp, err := time.Parse(time.RFC3339, expiresAtStr)
	if err != nil {
		return true
	}
	return !now.Before(exp)
}

func (s *Store) DeleteExpiredInvites() (int64, error) {
	res, err := s.DB.Exec(`DELETE FROM invite_links WHERE expires_at <= ?`, nowUTC())
	if err != nil {
		return 0, err
	}
	n, _ := res.RowsAffected()
	return n, nil
}

func (s *Store) CreateInvite(in CreateInviteInput) (*models.InviteLink, error) {
	if !in.Role.IsValid() {
		return nil, errors.New("invalid role")
	}
	now := time.Now().UTC()
	if !in.ExpiresAt.UTC().After(now) {
		return nil, errors.New("expiration time must be in the future")
	}
	token, err := generateInviteToken()
	if err != nil {
		return nil, err
	}
	id := uuid.NewString()
	expiresAtStr := in.ExpiresAt.UTC().Format(time.RFC3339)
	createdAtStr := now.Format(time.RFC3339)

	_, err = s.DB.Exec(
		`INSERT INTO invite_links (id, token, role, created_by, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
		id, token, in.Role, in.CreatedBy, expiresAtStr, createdAtStr,
	)
	if err != nil {
		return nil, err
	}

	var inv models.InviteLink
	err = s.DB.QueryRow(`
		SELECT i.id, i.token, i.role, i.created_by, COALESCE(u.username, ''), i.expires_at, i.created_at
		FROM invite_links i
		LEFT JOIN users u ON u.id = i.created_by
		WHERE i.id = ?
	`, id).Scan(&inv.ID, &inv.Token, &inv.Role, &inv.CreatedBy, &inv.CreatedByUsername, &inv.ExpiresAt, &inv.CreatedAt)
	if err != nil {
		return nil, err
	}
	return &inv, nil
}

func (s *Store) ListActiveInvites() ([]models.InviteLink, error) {
	if _, err := s.DeleteExpiredInvites(); err != nil {
		return nil, err
	}
	rows, err := s.DB.Query(`
		SELECT i.id, i.token, i.role, i.created_by, COALESCE(u.username, ''), i.expires_at, i.created_at
		FROM invite_links i
		LEFT JOIN users u ON u.id = i.created_by
		ORDER BY i.created_at DESC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	invites := make([]models.InviteLink, 0)
	for rows.Next() {
		var inv models.InviteLink
		if err := rows.Scan(&inv.ID, &inv.Token, &inv.Role, &inv.CreatedBy, &inv.CreatedByUsername, &inv.ExpiresAt, &inv.CreatedAt); err != nil {
			return nil, err
		}
		invites = append(invites, inv)
	}
	return invites, rows.Err()
}

func (s *Store) DeleteInvite(id string) error {
	res, err := s.DB.Exec(`DELETE FROM invite_links WHERE id = ?`, id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) GetValidInviteByToken(token string) (*models.InviteLink, error) {
	token = strings.TrimSpace(token)
	if token == "" {
		return nil, ErrNotFound
	}
	var inv models.InviteLink
	err := s.DB.QueryRow(`
		SELECT i.id, i.token, i.role, i.created_by, COALESCE(u.username, ''), i.expires_at, i.created_at
		FROM invite_links i
		LEFT JOIN users u ON u.id = i.created_by
		WHERE i.token = ?
	`, token).Scan(&inv.ID, &inv.Token, &inv.Role, &inv.CreatedBy, &inv.CreatedByUsername, &inv.ExpiresAt, &inv.CreatedAt)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if isInviteExpired(inv.ExpiresAt, time.Now().UTC()) {
		_, _ = s.DB.Exec(`DELETE FROM invite_links WHERE id = ?`, inv.ID)
		return nil, ErrInviteExpired
	}
	return &inv, nil
}

func (s *Store) RedeemInvite(token, username, displayName, password string) (*models.User, error) {
	token = strings.TrimSpace(token)
	if token == "" {
		return nil, ErrNotFound
	}
	cleanUsername, err := normalizeUsername(username)
	if err != nil {
		return nil, err
	}
	hash, err := auth.HashPassword(password)
	if err != nil {
		return nil, err
	}

	tx, err := s.DB.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var invID string
	var invRole models.Role
	var expiresAtStr string
	err = tx.QueryRow(`SELECT id, role, expires_at FROM invite_links WHERE token = ?`, token).Scan(&invID, &invRole, &expiresAtStr)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	now := time.Now().UTC()
	if isInviteExpired(expiresAtStr, now) {
		_, _ = tx.Exec(`DELETE FROM invite_links WHERE id = ?`, invID)
		if commitErr := tx.Commit(); commitErr != nil {
			return nil, commitErr
		}
		return nil, ErrInviteExpired
	}

	display := strings.TrimSpace(displayName)
	if display == "" {
		display = cleanUsername
	}
	userID := uuid.NewString()
	nowStr := now.Format(time.RFC3339)

	_, err = tx.Exec(
		`INSERT INTO users (id, username, display_name, password_hash, role, is_active, ui_language, ui_theme, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, 'en', 'light', ?, ?)`,
		userID, cleanUsername, display, hash, invRole, nowStr, nowStr,
	)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			return nil, ErrConflict
		}
		return nil, err
	}

	if _, err := tx.Exec(`DELETE FROM invite_links WHERE id = ?`, invID); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return s.GetUserByID(userID)
}
