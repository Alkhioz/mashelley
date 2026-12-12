package llm

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"mashelley/backend/internal/auth"
	"mashelley/backend/internal/config"
	"mashelley/backend/internal/models"
)

// UsageGuard validates a user's budget before an LLM call and records token/cost usage after.
type UsageGuard interface {
	CheckUserBudget(userID string) error
	RecordUsage(userID string, role models.ModelRole, modelID string, promptTokens, completionTokens, totalTokens int, costUSD float64, costSource string)
}

type modelPricing struct {
	PromptPerToken     float64
	CompletionPerToken float64
}

type Client struct {
	httpClient   *http.Client
	cfg          config.Config
	mu           sync.RWMutex
	usageGuard   UsageGuard
	pricingCache map[string]modelPricing
	pricingAt    time.Time
}

func NewClient(cfg config.Config) *Client {
	timeout := time.Duration(cfg.LLMTimeoutSeconds) * time.Second
	if timeout <= 0 {
		timeout = 300 * time.Second
	}
	var transport *http.Transport
	if base, ok := http.DefaultTransport.(*http.Transport); ok {
		transport = base.Clone()
	} else {
		transport = &http.Transport{}
	}
	transport.ResponseHeaderTimeout = timeout
	transport.IdleConnTimeout = 90 * time.Second

	return &Client{
		httpClient: &http.Client{
			Timeout:   timeout,
			Transport: transport,
		},
		cfg:          cfg,
		pricingCache: make(map[string]modelPricing),
	}
}

func (c *Client) SetUsageGuard(g UsageGuard) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.usageGuard = g
}

func (c *Client) getUsageGuard() UsageGuard {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.usageGuard
}

func (c *Client) checkBudget(ctx context.Context) (string, error) {
	u := auth.UserFromContext(ctx)
	if u == nil {
		return "", nil
	}
	if g := c.getUsageGuard(); g != nil {
		if err := g.CheckUserBudget(u.ID); err != nil {
			return u.ID, err
		}
	}
	return u.ID, nil
}

func (c *Client) recordUsage(ctx context.Context, userID string, mc models.ModelConfig, baseURL, apiKey string, u *usageResponse) {
	if userID == "" {
		return
	}
	g := c.getUsageGuard()
	if g == nil {
		return
	}
	var promptTok, compTok, totalTok int
	var cost float64
	costSource := "zero"
	if u != nil {
		promptTok = u.PromptTokens
		compTok = u.CompletionTokens
		totalTok = u.TotalTokens
		if totalTok == 0 {
			totalTok = promptTok + compTok
		}
		if u.Cost > 0 {
			cost = u.Cost
			costSource = "openrouter"
		} else if u.CostDetails != nil && u.CostDetails.UpstreamInferenceCost > 0 {
			cost = u.CostDetails.UpstreamInferenceCost
			costSource = "openrouter"
		} else if promptTok > 0 || compTok > 0 {
			if p, ok := c.lookupModelPricing(ctx, baseURL, apiKey, mc.ModelID); ok {
				cost = float64(promptTok)*p.PromptPerToken + float64(compTok)*p.CompletionPerToken
				if cost > 0 {
					costSource = "estimated"
				}
			}
		}
	}
	g.RecordUsage(userID, mc.Role, mc.ModelID, promptTok, compTok, totalTok, cost, costSource)
}

func (c *Client) lookupModelPricing(ctx context.Context, baseURL, apiKey, modelID string) (modelPricing, bool) {
	if !strings.Contains(strings.ToLower(baseURL), "openrouter.ai") {
		return modelPricing{}, false
	}
	c.mu.RLock()
	if time.Since(c.pricingAt) < time.Hour && len(c.pricingCache) > 0 {
		p, ok := c.pricingCache[modelID]
		c.mu.RUnlock()
		return p, ok
	}
	c.mu.RUnlock()

	fetchCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(fetchCtx, http.MethodGet, baseURL+"/models", nil)
	if err != nil {
		return modelPricing{}, false
	}
	c.setCommonHeaders(req, apiKey)
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return modelPricing{}, false
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return modelPricing{}, false
	}
	var payload struct {
		Data []struct {
			ID      string `json:"id"`
			Pricing struct {
				Prompt     string `json:"prompt"`
				Completion string `json:"completion"`
			} `json:"pricing"`
		} `json:"data"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 8<<20)).Decode(&payload); err != nil {
		return modelPricing{}, false
	}
	next := make(map[string]modelPricing, len(payload.Data))
	for _, m := range payload.Data {
		pVal, _ := strconv.ParseFloat(strings.TrimSpace(m.Pricing.Prompt), 64)
		cVal, _ := strconv.ParseFloat(strings.TrimSpace(m.Pricing.Completion), 64)
		if pVal > 0 || cVal > 0 {
			next[m.ID] = modelPricing{PromptPerToken: pVal, CompletionPerToken: cVal}
		}
	}
	c.mu.Lock()
	c.pricingCache = next
	c.pricingAt = time.Now()
	c.mu.Unlock()

	p, ok := next[modelID]
	return p, ok
}

type usageResponse struct {
	PromptTokens     int     `json:"prompt_tokens"`
	CompletionTokens int     `json:"completion_tokens"`
	TotalTokens      int     `json:"total_tokens"`
	Cost             float64 `json:"cost"`
	CostDetails      *struct {
		UpstreamInferenceCost float64 `json:"upstream_inference_cost"`
	} `json:"cost_details,omitempty"`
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
	User           string          `json:"user,omitempty"`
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
	Usage *usageResponse `json:"usage,omitempty"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error,omitempty"`
}

type embeddingsRequest struct {
	Model string `json:"model"`
	Input string `json:"input"`
	User  string `json:"user,omitempty"`
}

type embeddingsResponse struct {
	Data []struct {
		Embedding []float32 `json:"embedding"`
	} `json:"data"`
	Usage *usageResponse `json:"usage,omitempty"`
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
		referer = "https://mashelley.app"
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
	userID, err := c.checkBudget(ctx)
	if err != nil {
		return "", err
	}
	baseURL, apiKey, err := c.resolveAuth(mc)
	if err != nil {
		return "", err
	}

	reqBody := chatCompletionRequest{
		Model:       mc.ModelID,
		Messages:    messages,
		Temperature: mc.Temperature,
		MaxTokens:   mc.MaxTokens,
		User:        userID,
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

	c.recordUsage(ctx, userID, mc, baseURL, apiKey, parsed.Usage)

	content := strings.TrimSpace(parsed.Choices[0].Message.Content)
	if mc.ForceJSON {
		content = StripMarkdownCodeFence(content)
	}
	return content, nil
}

func (c *Client) Embed(ctx context.Context, mc models.ModelConfig, text string) ([]float32, error) {
	userID, err := c.checkBudget(ctx)
	if err != nil {
		return nil, err
	}
	baseURL, apiKey, err := c.resolveAuth(mc)
	if err != nil {
		return nil, err
	}

	payload, err := json.Marshal(embeddingsRequest{
		Model: mc.ModelID,
		Input: text,
		User:  userID,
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
	c.recordUsage(ctx, userID, mc, baseURL, apiKey, parsed.Usage)
	return parsed.Data[0].Embedding, nil
}

type imageChatRequest struct {
	Model       string            `json:"model"`
	Messages    []ChatMessage     `json:"messages"`
	Modalities  []string          `json:"modalities,omitempty"`
	ImageConfig map[string]string `json:"image_config,omitempty"`
	User        string            `json:"user,omitempty"`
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
	Usage *usageResponse `json:"usage,omitempty"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error,omitempty"`
}

func (c *Client) GenerateImage(ctx context.Context, mc models.ModelConfig, prompt string) (string, error) {
	userID, err := c.checkBudget(ctx)
	if err != nil {
		return "", err
	}
	baseURL, apiKey, err := c.resolveAuth(mc)
	if err != nil {
		return "", err
	}

	reqBody := imageChatRequest{
		Model:       mc.ModelID,
		Messages:    []ChatMessage{{Role: "user", Content: prompt}},
		Modalities:  []string{"image", "text"},
		ImageConfig: map[string]string{"aspect_ratio": "2:3"},
		User:        userID,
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
				c.recordUsage(ctx, userID, mc, baseURL, apiKey, parsed.Usage)
				return u, nil
			}
		}
		content := strings.TrimSpace(msg.Content)
		if strings.HasPrefix(content, "data:image/") || strings.HasPrefix(content, "http://") || strings.HasPrefix(content, "https://") {
			c.recordUsage(ctx, userID, mc, baseURL, apiKey, parsed.Usage)
			return content, nil
		}
	}
	if len(parsed.Data) > 0 {
		if b64 := strings.TrimSpace(parsed.Data[0].B64JSON); b64 != "" {
			c.recordUsage(ctx, userID, mc, baseURL, apiKey, parsed.Usage)
			if strings.HasPrefix(b64, "data:image/") {
				return b64, nil
			}
			return "data:image/png;base64," + b64, nil
		}
		if u := strings.TrimSpace(parsed.Data[0].URL); u != "" {
			c.recordUsage(ctx, userID, mc, baseURL, apiKey, parsed.Usage)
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
