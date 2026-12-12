package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"mashelley/backend/internal/models"
)

const SessionCookieName = "mashelley_session"

type SessionManager struct {
	db           *sql.DB
	cookieSecure bool
	ttl          time.Duration
}

func NewSessionManager(db *sql.DB, cookieSecure bool, ttlHours int) *SessionManager {
	if ttlHours <= 0 {
		ttlHours = 168
	}
	return &SessionManager{
		db:           db,
		cookieSecure: cookieSecure,
		ttl:          time.Duration(ttlHours) * time.Hour,
	}
}

func HashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func (m *SessionManager) CreateSession(w http.ResponseWriter, userID string) error {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return err
	}
	token := base64.RawURLEncoding.EncodeToString(raw)
	tokenHash := HashToken(token)
	now := time.Now().UTC()
	expiresAt := now.Add(m.ttl)

	_, err := m.db.Exec(
		`INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`,
		tokenHash, userID, expiresAt.Format(time.RFC3339), now.Format(time.RFC3339),
	)
	if err != nil {
		return err
	}

	http.SetCookie(w, &http.Cookie{
		Name:     SessionCookieName,
		Value:    token,
		Path:     "/",
		Expires:  expiresAt,
		MaxAge:   int(m.ttl.Seconds()),
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		Secure:   m.cookieSecure,
	})
	return nil
}

func (m *SessionManager) DeleteSession(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(SessionCookieName); err == nil && c.Value != "" {
		_, _ = m.db.Exec(`DELETE FROM sessions WHERE token_hash = ?`, HashToken(c.Value))
	}
	http.SetCookie(w, &http.Cookie{
		Name:     SessionCookieName,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		Expires:  time.Unix(0, 0),
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		Secure:   m.cookieSecure,
	})
}

func (m *SessionManager) LookupUser(r *http.Request) (*models.User, error) {
	c, err := r.Cookie(SessionCookieName)
	if err != nil || c.Value == "" {
		return nil, nil
	}

	row := m.db.QueryRow(`
		SELECT u.id, u.username, u.display_name, u.role, u.is_active, u.writer_config_json, u.ui_language, u.ui_theme, u.created_at, u.updated_at, s.expires_at
		FROM sessions s
		JOIN users u ON u.id = s.user_id
		WHERE s.token_hash = ?
	`, HashToken(c.Value))

	var u models.User
	var isActive int
	var writerCfgRaw string
	var expiresAtStr string
	if err := row.Scan(&u.ID, &u.Username, &u.DisplayName, &u.Role, &isActive, &writerCfgRaw, &u.UILanguage, &u.UITheme, &u.CreatedAt, &u.UpdatedAt, &expiresAtStr); err != nil {
		if err == sql.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	if u.UILanguage == "" {
		u.UILanguage = "en"
	}
	if u.UITheme == "" {
		u.UITheme = "light"
	}
	if strings.TrimSpace(writerCfgRaw) != "" {
		_ = json.Unmarshal([]byte(writerCfgRaw), &u.WriterConfig)
	}

	u.IsActive = isActive == 1
	expiresAt, err := time.Parse(time.RFC3339, expiresAtStr)
	if err != nil || time.Now().UTC().After(expiresAt) || !u.IsActive {
		_, _ = m.db.Exec(`DELETE FROM sessions WHERE token_hash = ?`, HashToken(c.Value))
		return nil, nil
	}
	return &u, nil
}
