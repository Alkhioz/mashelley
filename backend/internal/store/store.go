package store

import (
	"database/sql"
	"encoding/json"
	"strings"
	"time"
)

type Store struct {
	DB *sql.DB
}

func New(db *sql.DB) *Store {
	return &Store{DB: db}
}

func nowUTC() string {
	return time.Now().UTC().Format(time.RFC3339)
}

func unmarshalOrDefault[T any](raw string, fallback T) T {
	if strings.TrimSpace(raw) == "" {
		return fallback
	}
	var out T
	if err := json.Unmarshal([]byte(raw), &out); err != nil {
		return fallback
	}
	return out
}

func boolToInt(v bool) int {
	if v {
		return 1
	}
	return 0
}
