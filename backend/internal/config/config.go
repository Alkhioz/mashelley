package config

import (
	"crypto/rand"
	"encoding/base64"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

type Config struct {
	Port              string
	DBPath            string
	UsageStorePath    string
	CookieSecure      bool
	SessionTTLHours   int
	AdminUsername     string
	AdminPassword     string
	OpenRouterAPIKey  string
	OpenRouterBaseURL string
	AppPublicURL      string
	AppTitle          string
	LLMTimeoutSeconds int
}

func Load() Config {
	ttl := 168
	if v := strings.TrimSpace(os.Getenv("SESSION_TTL_HOURS")); v != "" {
		if parsed, err := strconv.Atoi(v); err == nil && parsed > 0 {
			ttl = parsed
		}
	}

	llmTimeout := 300
	if v := strings.TrimSpace(os.Getenv("LLM_TIMEOUT_SECONDS")); v != "" {
		if parsed, err := strconv.Atoi(v); err == nil && parsed > 0 {
			llmTimeout = parsed
		}
	}

	cookieSecure := false
	if v := strings.TrimSpace(os.Getenv("COOKIE_SECURE")); v != "" {
		cookieSecure = strings.EqualFold(v, "true") || v == "1"
	}

	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = "8080"
	}

	dbPath := strings.TrimSpace(os.Getenv("DB_PATH"))
	if dbPath == "" {
		dbPath = "./data/mashelley.db"
	}

	usageStorePath := strings.TrimSpace(os.Getenv("USAGE_STORE_PATH"))
	if usageStorePath == "" && dbPath != "" && dbPath != ":memory:" {
		usageStorePath = filepath.Join(filepath.Dir(dbPath), "ai_usage_keystore.json")
	}

	adminUser := strings.TrimSpace(os.Getenv("ADMIN_USERNAME"))
	if adminUser == "" {
		adminUser = "admin"
	}

	openRouterURL := strings.TrimSpace(os.Getenv("OPENROUTER_BASE_URL"))
	if openRouterURL == "" {
		openRouterURL = "https://openrouter.ai/api/v1"
	}

	appPublicURL := strings.TrimSpace(os.Getenv("APP_PUBLIC_URL"))
	if appPublicURL == "" {
		appPublicURL = "https://mashelley.app"
	}

	appTitle := strings.TrimSpace(os.Getenv("APP_TITLE"))
	if appTitle == "" {
		appTitle = strings.TrimSpace(os.Getenv("OPENROUTER_APP_TITLE"))
	}
	if appTitle == "" {
		appTitle = "Mashelley"
	}

	return Config{
		Port:              port,
		DBPath:            dbPath,
		UsageStorePath:    usageStorePath,
		CookieSecure:      cookieSecure,
		SessionTTLHours:   ttl,
		AdminUsername:     adminUser,
		AdminPassword:     os.Getenv("ADMIN_PASSWORD"),
		OpenRouterAPIKey:  strings.TrimSpace(os.Getenv("OPENROUTER_API_KEY")),
		OpenRouterBaseURL: strings.TrimRight(openRouterURL, "/"),
		AppPublicURL:      appPublicURL,
		AppTitle:          appTitle,
		LLMTimeoutSeconds: llmTimeout,
	}
}

func GenerateRandomPassword(length int) (string, error) {
	buf := make([]byte, length)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	encoded := base64.RawURLEncoding.EncodeToString(buf)
	if len(encoded) > length {
		return encoded[:length], nil
	}
	return encoded, nil
}
