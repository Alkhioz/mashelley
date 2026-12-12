package llm

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"mashelley/backend/internal/auth"
	"mashelley/backend/internal/config"
	"mashelley/backend/internal/models"
)

func TestOpenRouterAttributionHeaders(t *testing.T) {
	t.Run("defaults when AppPublicURL and AppTitle are unset", func(t *testing.T) {
		var gotReferer, gotOpenRouterTitle, gotXTitle string
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			gotReferer = r.Header.Get("HTTP-Referer")
			gotOpenRouterTitle = r.Header.Get("X-OpenRouter-Title")
			gotXTitle = r.Header.Get("X-Title")
			w.Header().Set("Content-Type", "application/json")
			if r.URL.Path == "/embeddings" {
				_, _ = w.Write([]byte(`{"data":[{"embedding":[0.1,0.2]}]}`))
				return
			}
			_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"ok"}}]}`))
		}))
		defer srv.Close()

		c := NewClient(config.Config{OpenRouterAPIKey: "test-key"})
		mc := models.ModelConfig{ProviderURL: srv.URL, ModelID: "test-model", MaxTokens: 100}

		if _, err := c.ChatCompletion(context.Background(), mc, []ChatMessage{{Role: "user", Content: "hi"}}); err != nil {
			t.Fatalf("ChatCompletion failed: %v", err)
		}
		if gotReferer != "https://mashelley.app" {
			t.Errorf("ChatCompletion HTTP-Referer = %q, want %q", gotReferer, "https://mashelley.app")
		}
		if gotOpenRouterTitle != "Mashelley" {
			t.Errorf("ChatCompletion X-OpenRouter-Title = %q, want %q", gotOpenRouterTitle, "Mashelley")
		}
		if gotXTitle != "Mashelley" {
			t.Errorf("ChatCompletion X-Title = %q, want %q", gotXTitle, "Mashelley")
		}

		gotReferer, gotOpenRouterTitle, gotXTitle = "", "", ""
		if _, err := c.Embed(context.Background(), mc, "hello"); err != nil {
			t.Fatalf("Embed failed: %v", err)
		}
		if gotReferer != "https://mashelley.app" {
			t.Errorf("Embed HTTP-Referer = %q, want %q", gotReferer, "https://mashelley.app")
		}
		if gotOpenRouterTitle != "Mashelley" {
			t.Errorf("Embed X-OpenRouter-Title = %q, want %q", gotOpenRouterTitle, "Mashelley")
		}
		if gotXTitle != "Mashelley" {
			t.Errorf("Embed X-Title = %q, want %q", gotXTitle, "Mashelley")
		}
	})

	t.Run("uses configured AppPublicURL and AppTitle", func(t *testing.T) {
		var gotReferer, gotOpenRouterTitle, gotXTitle string
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			gotReferer = r.Header.Get("HTTP-Referer")
			gotOpenRouterTitle = r.Header.Get("X-OpenRouter-Title")
			gotXTitle = r.Header.Get("X-Title")
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"ok"}}]}`))
		}))
		defer srv.Close()

		c := NewClient(config.Config{
			OpenRouterAPIKey: "test-key",
			AppPublicURL:     "https://custom.example.com",
			AppTitle:         "CustomApp",
		})
		mc := models.ModelConfig{ProviderURL: srv.URL, ModelID: "test-model", MaxTokens: 100}

		if _, err := c.ChatCompletion(context.Background(), mc, []ChatMessage{{Role: "user", Content: "hi"}}); err != nil {
			t.Fatalf("ChatCompletion failed: %v", err)
		}
		if gotReferer != "https://custom.example.com" {
			t.Errorf("HTTP-Referer = %q, want %q", gotReferer, "https://custom.example.com")
		}
		if gotOpenRouterTitle != "CustomApp" || gotXTitle != "CustomApp" {
			t.Errorf("titles = (%q, %q), want CustomApp", gotOpenRouterTitle, gotXTitle)
		}
	})
}

type mockUsageGuard struct {
	checkErr error
	recorded []struct {
		userID           string
		role             models.ModelRole
		modelID          string
		promptTokens     int
		completionTokens int
		totalTokens      int
		costUSD          float64
		costSource       string
	}
}

func (m *mockUsageGuard) CheckUserBudget(userID string) error {
	return m.checkErr
}

func (m *mockUsageGuard) RecordUsage(userID string, role models.ModelRole, modelID string, promptTokens, completionTokens, totalTokens int, costUSD float64, costSource string) {
	m.recorded = append(m.recorded, struct {
		userID           string
		role             models.ModelRole
		modelID          string
		promptTokens     int
		completionTokens int
		totalTokens      int
		costUSD          float64
		costSource       string
	}{
		userID:           userID,
		role:             role,
		modelID:          modelID,
		promptTokens:     promptTokens,
		completionTokens: completionTokens,
		totalTokens:      totalTokens,
		costUSD:          costUSD,
		costSource:       costSource,
	})
}

func TestUsageParsingAndBudgetGuard(t *testing.T) {
	calls := 0
	var gotUser string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		var req map[string]any
		_ = json.NewDecoder(r.Body).Decode(&req)
		if u, ok := req["user"].(string); ok {
			gotUser = u
		}
		w.Header().Set("Content-Type", "application/json")
		if calls == 1 {
			_, _ = w.Write([]byte(`{
				"choices":[{"message":{"content":"hello"}}],
				"usage":{"prompt_tokens":120,"completion_tokens":340,"total_tokens":460,"cost":0.0125}
			}`))
			return
		}
		_, _ = w.Write([]byte(`{
			"choices":[{"message":{"content":"hello 2"}}],
			"usage":{"prompt_tokens":50,"completion_tokens":80,"total_tokens":130,"cost":0,"cost_details":{"upstream_inference_cost":0.0042}}
		}`))
	}))
	defer srv.Close()

	c := NewClient(config.Config{OpenRouterAPIKey: "test-key"})
	guard := &mockUsageGuard{}
	c.SetUsageGuard(guard)

	ctx := auth.WithUser(context.Background(), &models.User{ID: "user-123", Role: models.RoleWriter})
	mc := models.ModelConfig{Role: models.ModelRoleProseDrafter, ProviderURL: srv.URL, ModelID: "deepseek/deepseek-chat", MaxTokens: 500}

	if _, err := c.ChatCompletion(ctx, mc, []ChatMessage{{Role: "user", Content: "hi"}}); err != nil {
		t.Fatalf("first ChatCompletion failed: %v", err)
	}
	if gotUser != "user-123" {
		t.Fatalf("expected user=user-123 forwarded to provider, got %q", gotUser)
	}
	if len(guard.recorded) != 1 {
		t.Fatalf("expected 1 recorded usage event, got %d", len(guard.recorded))
	}
	rec := guard.recorded[0]
	if rec.promptTokens != 120 || rec.completionTokens != 340 || rec.totalTokens != 460 || rec.costUSD != 0.0125 || rec.costSource != "openrouter" {
		t.Fatalf("unexpected recorded usage: %+v", rec)
	}

	// Second call tests fallback to cost_details.upstream_inference_cost
	if _, err := c.ChatCompletion(ctx, mc, []ChatMessage{{Role: "user", Content: "hi again"}}); err != nil {
		t.Fatalf("second ChatCompletion failed: %v", err)
	}
	if len(guard.recorded) != 2 || guard.recorded[1].costUSD != 0.0042 || guard.recorded[1].costSource != "openrouter" {
		t.Fatalf("expected upstream_inference_cost fallback, got %+v", guard.recorded)
	}

	// Third call blocked by CheckUserBudget before hitting HTTP server
	guard.checkErr = errors.New("limit exceeded")
	if _, err := c.ChatCompletion(ctx, mc, []ChatMessage{{Role: "user", Content: "blocked"}}); err == nil {
		t.Fatalf("expected error when budget check fails")
	}
	if calls != 2 {
		t.Fatalf("expected blocked call not to reach HTTP server (calls=%d)", calls)
	}
}
