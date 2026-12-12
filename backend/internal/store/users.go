package store

import (
	"database/sql"
	"errors"
	"fmt"
	"log"
	"strings"

	"github.com/google/uuid"

	"mashelley/backend/internal/auth"
	"mashelley/backend/internal/config"
	"mashelley/backend/internal/models"
)

var (
	ErrNotFound = errors.New("not found")
	ErrConflict = errors.New("already exists")
)

type CreateUserInput struct {
	Username    string
	DisplayName string
	Password    string
	Role        models.Role
}

type UpdateUserInput struct {
	DisplayName *string
	Role        *models.Role
	IsActive    *bool
	Password    *string
}

type UpdateUserProfileInput struct {
	Username        *string
	DisplayName     *string
	CurrentPassword *string
	NewPassword     *string
}

func normalizeUsername(raw string) (string, error) {
	u := strings.TrimSpace(strings.ToLower(raw))
	if u == "" {
		return "", errors.New("username is required")
	}
	if len(u) > 64 {
		return "", errors.New("username is too long")
	}
	if strings.ContainsAny(u, " \t\r\n") {
		return "", errors.New("username cannot contain whitespace")
	}
	return u, nil
}

func (s *Store) CountUsers() (int, error) {
	var count int
	err := s.DB.QueryRow(`SELECT COUNT(*) FROM users`).Scan(&count)
	return count, err
}

func (s *Store) BootstrapAdmin(cfg config.Config) error {
	count, err := s.CountUsers()
	if err != nil {
		return err
	}
	if count > 0 {
		return nil
	}

	password := cfg.AdminPassword
	generated := false
	if strings.TrimSpace(password) == "" {
		var err error
		password, err = config.GenerateRandomPassword(24)
		if err != nil {
			return fmt.Errorf("generate admin password: %w", err)
		}
		generated = true
	}

	_, err = s.CreateUser(CreateUserInput{
		Username:    cfg.AdminUsername,
		DisplayName: "Administrator",
		Password:    password,
		Role:        models.RoleAdmin,
	})
	if err != nil {
		return fmt.Errorf("create bootstrap admin: %w", err)
	}

	if generated {
		log.Printf("[BOOTSTRAP] Created initial admin user %q with generated password: %s", cfg.AdminUsername, password)
	} else {
		log.Printf("[BOOTSTRAP] Created initial admin user %q from ADMIN_PASSWORD", cfg.AdminUsername)
	}
	return nil
}

func (s *Store) CreateUser(in CreateUserInput) (*models.User, error) {
	username := strings.TrimSpace(strings.ToLower(in.Username))
	if username == "" {
		return nil, errors.New("username is required")
	}
	if !in.Role.IsValid() {
		return nil, errors.New("invalid role")
	}
	hash, err := auth.HashPassword(in.Password)
	if err != nil {
		return nil, err
	}
	display := strings.TrimSpace(in.DisplayName)
	if display == "" {
		display = username
	}
	now := nowUTC()
	u := &models.User{
		ID:          uuid.NewString(),
		Username:    username,
		DisplayName: display,
		Role:        in.Role,
		IsActive:    true,
		UILanguage:  "en",
		UITheme:     "light",
		CreatedAt:   now,
		UpdatedAt:   now,
	}

	_, err = s.DB.Exec(
		`INSERT INTO users (id, username, display_name, password_hash, role, is_active, ui_language, ui_theme, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
		u.ID, u.Username, u.DisplayName, hash, u.Role, u.UILanguage, u.UITheme, u.CreatedAt, u.UpdatedAt,
	)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			return nil, ErrConflict
		}
		return nil, err
	}
	return u, nil
}

func normalizeUserDefaults(u *models.User) {
	if u.UILanguage == "" {
		u.UILanguage = "en"
	}
	if u.UITheme == "" {
		u.UITheme = "light"
	}
}

func (s *Store) ListUsers() ([]models.User, error) {
	rows, err := s.DB.Query(`SELECT id, username, display_name, role, is_active, writer_config_json, ui_language, ui_theme, created_at, updated_at FROM users ORDER BY created_at ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	users := make([]models.User, 0)
	for rows.Next() {
		var u models.User
		var active int
		var writerCfgRaw string
		if err := rows.Scan(&u.ID, &u.Username, &u.DisplayName, &u.Role, &active, &writerCfgRaw, &u.UILanguage, &u.UITheme, &u.CreatedAt, &u.UpdatedAt); err != nil {
			return nil, err
		}
		u.IsActive = active == 1
		normalizeUserDefaults(&u)
		u.WriterConfig = unmarshalOrDefault(writerCfgRaw, models.WriterLLMConfig{})
		users = append(users, u)
	}
	return users, rows.Err()
}

func (s *Store) GetUserByID(id string) (*models.User, error) {
	var u models.User
	var active int
	var writerCfgRaw string
	err := s.DB.QueryRow(`SELECT id, username, display_name, role, is_active, writer_config_json, ui_language, ui_theme, created_at, updated_at FROM users WHERE id = ?`, id).
		Scan(&u.ID, &u.Username, &u.DisplayName, &u.Role, &active, &writerCfgRaw, &u.UILanguage, &u.UITheme, &u.CreatedAt, &u.UpdatedAt)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	u.IsActive = active == 1
	normalizeUserDefaults(&u)
	u.WriterConfig = unmarshalOrDefault(writerCfgRaw, models.WriterLLMConfig{})
	return &u, nil
}

func (s *Store) VerifyLogin(username, password string) (*models.User, error) {
	username = strings.TrimSpace(strings.ToLower(username))
	var u models.User
	var active int
	var pwHash string
	var writerCfgRaw string
	err := s.DB.QueryRow(`SELECT id, username, display_name, password_hash, role, is_active, writer_config_json, ui_language, ui_theme, created_at, updated_at FROM users WHERE username = ?`, username).
		Scan(&u.ID, &u.Username, &u.DisplayName, &pwHash, &u.Role, &active, &writerCfgRaw, &u.UILanguage, &u.UITheme, &u.CreatedAt, &u.UpdatedAt)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	u.IsActive = active == 1
	normalizeUserDefaults(&u)
	u.WriterConfig = unmarshalOrDefault(writerCfgRaw, models.WriterLLMConfig{})
	if !u.IsActive {
		return nil, errors.New("user disabled")
	}
	ok, err := auth.VerifyPassword(password, pwHash)
	if err != nil || !ok {
		return nil, errors.New("invalid credentials")
	}
	return &u, nil
}

func (s *Store) UpdateUser(id string, in UpdateUserInput) (*models.User, error) {
	current, err := s.GetUserByID(id)
	if err != nil {
		return nil, err
	}

	if in.DisplayName != nil {
		current.DisplayName = strings.TrimSpace(*in.DisplayName)
	}
	if in.Role != nil {
		if !in.Role.IsValid() {
			return nil, errors.New("invalid role")
		}
		current.Role = *in.Role
	}
	if in.IsActive != nil {
		current.IsActive = *in.IsActive
	}
	now := nowUTC()
	current.UpdatedAt = now

	if in.Password != nil && *in.Password != "" {
		hash, err := auth.HashPassword(*in.Password)
		if err != nil {
			return nil, err
		}
		_, err = s.DB.Exec(
			`UPDATE users SET display_name = ?, role = ?, is_active = ?, password_hash = ?, updated_at = ? WHERE id = ?`,
			current.DisplayName, current.Role, boolToInt(current.IsActive), hash, now, id,
		)
		if err != nil {
			return nil, err
		}
	} else {
		_, err = s.DB.Exec(
			`UPDATE users SET display_name = ?, role = ?, is_active = ?, updated_at = ? WHERE id = ?`,
			current.DisplayName, current.Role, boolToInt(current.IsActive), now, id,
		)
		if err != nil {
			return nil, err
		}
	}

	if !current.IsActive {
		_, _ = s.DB.Exec(`DELETE FROM sessions WHERE user_id = ?`, id)
	}
	return current, nil
}

func (s *Store) UpdateUserProfile(userID string, in UpdateUserProfileInput) (*models.User, error) {
	var currentUsername, currentDisplayName, existingHash string
	err := s.DB.QueryRow(
		`SELECT username, display_name, password_hash FROM users WHERE id = ?`,
		userID,
	).Scan(&currentUsername, &currentDisplayName, &existingHash)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	username := currentUsername
	displayName := currentDisplayName
	pwHash := existingHash

	if in.Username != nil {
		u, err := normalizeUsername(*in.Username)
		if err != nil {
			return nil, err
		}
		username = u
	}
	if in.DisplayName != nil {
		displayName = strings.TrimSpace(*in.DisplayName)
	}
	if in.NewPassword != nil && *in.NewPassword != "" {
		if in.CurrentPassword == nil || *in.CurrentPassword == "" {
			return nil, errors.New("current password is required to change password")
		}
		ok, err := auth.VerifyPassword(*in.CurrentPassword, existingHash)
		if err != nil || !ok {
			return nil, errors.New("current password is incorrect")
		}
		hash, err := auth.HashPassword(*in.NewPassword)
		if err != nil {
			return nil, err
		}
		pwHash = hash
	}

	now := nowUTC()
	_, err = s.DB.Exec(
		`UPDATE users SET username = ?, display_name = ?, password_hash = ?, updated_at = ? WHERE id = ?`,
		username, displayName, pwHash, now, userID,
	)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			return nil, ErrConflict
		}
		return nil, err
	}
	return s.GetUserByID(userID)
}

type UpdateUserPreferencesInput struct {
	UILanguage *string `json:"ui_language"`
	UITheme    *string `json:"ui_theme"`
}

func (s *Store) UpdateUserPreferences(userID string, in UpdateUserPreferencesInput) (*models.User, error) {
	current, err := s.GetUserByID(userID)
	if err != nil {
		return nil, err
	}
	lang := current.UILanguage
	theme := current.UITheme
	if in.UILanguage != nil {
		v := strings.TrimSpace(strings.ToLower(*in.UILanguage))
		if v != "en" && v != "es" {
			return nil, errors.New("ui_language must be 'en' or 'es'")
		}
		lang = v
	}
	if in.UITheme != nil {
		v := strings.TrimSpace(strings.ToLower(*in.UITheme))
		if v != "light" && v != "dark" {
			return nil, errors.New("ui_theme must be 'light' or 'dark'")
		}
		theme = v
	}
	now := nowUTC()
	res, err := s.DB.Exec(
		`UPDATE users SET ui_language = ?, ui_theme = ?, updated_at = ? WHERE id = ?`,
		lang, theme, now, userID,
	)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, ErrNotFound
	}
	return s.GetUserByID(userID)
}

func (s *Store) UpdateUserWriterConfig(userID string, cfg models.WriterLLMConfig) (*models.User, error) {
	clean := models.WriterLLMConfig{
		StyleInstructions: strings.TrimSpace(cfg.StyleInstructions),
		POVPreference:     strings.TrimSpace(cfg.POVPreference),
		ToneNotes:         strings.TrimSpace(cfg.ToneNotes),
		AvoidNotes:        strings.TrimSpace(cfg.AvoidNotes),
	}
	now := nowUTC()
	res, err := s.DB.Exec(
		`UPDATE users SET writer_config_json = ?, updated_at = ? WHERE id = ?`,
		models.MarshalJSONString(clean, "{}"), now, userID,
	)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, ErrNotFound
	}
	return s.GetUserByID(userID)
}

func (s *Store) DeleteUser(id string) error {
	res, err := s.DB.Exec(`DELETE FROM users WHERE id = ?`, id)
	if err != nil {
		return err
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		return ErrNotFound
	}
	return nil
}
