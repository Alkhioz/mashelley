package llm

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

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
