package llm

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"mashelley/backend/internal/config"
	"mashelley/backend/internal/models"
)

type Client struct {
	httpClient *http.Client
	cfg        config.Config
}

func NewClient(cfg config.Config) *Client {
	return &Client{
		httpClient: &http.Client{Timeout: 120 * time.Second},
		cfg:        cfg,
	}
}

type ChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type chatCompletionRequest struct {
	Model          string          `json:"model"`
	Messages       []ChatMessage   `json:"messages"`
	Temperature    float64         `json:"temperature"`
	MaxTokens      int             `json:"max_tokens,omitempty"`
	ResponseFormat *responseFormat `json:"response_format,omitempty"`
}

type responseFormat struct {
	Type string `json:"type"`
}

type chatCompletionResponse struct {
	Choices []struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
	} `json:"choices"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error,omitempty"`
}

type embeddingsRequest struct {
	Model string `json:"model"`
	Input string `json:"input"`
}

type embeddingsResponse struct {
	Data []struct {
		Embedding []float32 `json:"embedding"`
	} `json:"data"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error,omitempty"`
}

func (c *Client) resolveAuth(mc models.ModelConfig) (baseURL, apiKey string, err error) {
	baseURL = strings.TrimRight(strings.TrimSpace(mc.ProviderURL), "/")
	if baseURL == "" {
		baseURL = c.cfg.OpenRouterBaseURL
	}
	if baseURL == "" {
		baseURL = "https://openrouter.ai/api/v1"
	}
	apiKey = strings.TrimSpace(mc.APIKeyOverride)
	if apiKey == "" {
		apiKey = c.cfg.OpenRouterAPIKey
	}
	if apiKey == "" {
		return "", "", errors.New("no API key configured (set OPENROUTER_API_KEY or model api_key_override)")
	}
	return baseURL, apiKey, nil
}

func (c *Client) setCommonHeaders(req *http.Request, apiKey string) {
	referer := strings.TrimSpace(c.cfg.AppPublicURL)
	if referer == "" {
		referer = "http://localhost:8080"
	}
	title := strings.TrimSpace(c.cfg.AppTitle)
	if title == "" {
		title = "Mashelley"
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+apiKey)
	req.Header.Set("HTTP-Referer", referer)
	req.Header.Set("X-OpenRouter-Title", title)
	req.Header.Set("X-Title", title)
}

func (c *Client) ChatCompletion(ctx context.Context, mc models.ModelConfig, messages []ChatMessage) (string, error) {
	baseURL, apiKey, err := c.resolveAuth(mc)
	if err != nil {
		return "", err
	}

	reqBody := chatCompletionRequest{
		Model:       mc.ModelID,
		Messages:    messages,
		Temperature: mc.Temperature,
		MaxTokens:   mc.MaxTokens,
	}
	if mc.ForceJSON {
		reqBody.ResponseFormat = &responseFormat{Type: "json_object"}
	}

	payload, err := json.Marshal(reqBody)
	if err != nil {
		return "", err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL+"/chat/completions", bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	c.setCommonHeaders(req, apiKey)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("llm request failed: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return "", err
	}

	var parsed chatCompletionResponse
	if err := json.Unmarshal(body, &parsed); err != nil {
		return "", fmt.Errorf("decode llm response (status %d): %w", resp.StatusCode, err)
	}
	if resp.StatusCode >= 400 {
		if parsed.Error != nil && parsed.Error.Message != "" {
			return "", fmt.Errorf("llm provider error (%d): %s", resp.StatusCode, parsed.Error.Message)
		}
		return "", fmt.Errorf("llm provider returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	if len(parsed.Choices) == 0 {
		return "", errors.New("llm returned zero choices")
	}

	content := strings.TrimSpace(parsed.Choices[0].Message.Content)
	if mc.ForceJSON {
		content = StripMarkdownCodeFence(content)
	}
	return content, nil
}

func (c *Client) Embed(ctx context.Context, mc models.ModelConfig, text string) ([]float32, error) {
	baseURL, apiKey, err := c.resolveAuth(mc)
	if err != nil {
		return nil, err
	}

	payload, err := json.Marshal(embeddingsRequest{
		Model: mc.ModelID,
		Input: text,
	})
	if err != nil {
		return nil, err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL+"/embeddings", bytes.NewReader(payload))
	if err != nil {
		return nil, err
	}
	c.setCommonHeaders(req, apiKey)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil, err
	}
	var parsed embeddingsResponse
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, err
	}
	if resp.StatusCode >= 400 {
		if parsed.Error != nil && parsed.Error.Message != "" {
			return nil, fmt.Errorf("embeddings error (%d): %s", resp.StatusCode, parsed.Error.Message)
		}
		return nil, fmt.Errorf("embeddings HTTP %d", resp.StatusCode)
	}
	if len(parsed.Data) == 0 {
		return nil, errors.New("embeddings response returned no vectors")
	}
	return parsed.Data[0].Embedding, nil
}

type imageChatRequest struct {
	Model       string            `json:"model"`
	Messages    []ChatMessage     `json:"messages"`
	Modalities  []string          `json:"modalities,omitempty"`
	ImageConfig map[string]string `json:"image_config,omitempty"`
}

type imageChatResponse struct {
	Choices []struct {
		Message struct {
			Content string `json:"content"`
			Images  []struct {
				Type     string `json:"type"`
				ImageURL struct {
					URL string `json:"url"`
				} `json:"image_url"`
			} `json:"images"`
		} `json:"message"`
	} `json:"choices"`
	Data []struct {
		B64JSON string `json:"b64_json"`
		URL     string `json:"url"`
	} `json:"data"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error,omitempty"`
}

func (c *Client) GenerateImage(ctx context.Context, mc models.ModelConfig, prompt string) (string, error) {
	baseURL, apiKey, err := c.resolveAuth(mc)
	if err != nil {
		return "", err
	}

	reqBody := imageChatRequest{
		Model:       mc.ModelID,
		Messages:    []ChatMessage{{Role: "user", Content: prompt}},
		Modalities:  []string{"image", "text"},
		ImageConfig: map[string]string{"aspect_ratio": "2:3"},
	}
	payload, err := json.Marshal(reqBody)
	if err != nil {
		return "", err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL+"/chat/completions", bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	c.setCommonHeaders(req, apiKey)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("image generation request failed: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 16<<20))
	if err != nil {
		return "", err
	}

	var parsed imageChatResponse
	if err := json.Unmarshal(body, &parsed); err != nil {
		return "", fmt.Errorf("decode image response (status %d): %w", resp.StatusCode, err)
	}
	if resp.StatusCode >= 400 {
		if parsed.Error != nil && parsed.Error.Message != "" {
			return "", fmt.Errorf("image provider error (%d): %s", resp.StatusCode, parsed.Error.Message)
		}
		return "", fmt.Errorf("image provider returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	if len(parsed.Choices) > 0 {
		msg := parsed.Choices[0].Message
		if len(msg.Images) > 0 {
			if u := strings.TrimSpace(msg.Images[0].ImageURL.URL); u != "" {
				return u, nil
			}
		}
		content := strings.TrimSpace(msg.Content)
		if strings.HasPrefix(content, "data:image/") || strings.HasPrefix(content, "http://") || strings.HasPrefix(content, "https://") {
			return content, nil
		}
	}
	if len(parsed.Data) > 0 {
		if b64 := strings.TrimSpace(parsed.Data[0].B64JSON); b64 != "" {
			if strings.HasPrefix(b64, "data:image/") {
				return b64, nil
			}
			return "data:image/png;base64," + b64, nil
		}
		if u := strings.TrimSpace(parsed.Data[0].URL); u != "" {
			return u, nil
		}
	}
	return "", errors.New("image provider returned no image payload")
}

func StripMarkdownCodeFence(s string) string {
	s = strings.TrimSpace(s)
	if strings.HasPrefix(s, "```") {
		if idx := strings.Index(s, "\n"); idx != -1 {
			s = s[idx+1:]
		}
		if end := strings.LastIndex(s, "```"); end != -1 {
			s = s[:end]
		}
	}
	return strings.TrimSpace(s)
}
