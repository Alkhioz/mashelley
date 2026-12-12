package usage

import (
	"fmt"
	"math"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"mashelley/backend/internal/models"
)

const (
	defaultMaxRetention = 366 * 24 * time.Hour
	maxRecordsPerUser   = 10000
	costEpsilon         = 1e-12
)

// Record represents a single tracked LLM API call stored in the in-memory keystore.
type Record struct {
	ID               string
	UserID           string
	Role             models.ModelRole
	ModelID          string
	PromptTokens     int
	CompletionTokens int
	TotalTokens      int
	CostUSD          float64
	CostSource       string
	Timestamp        time.Time
}

// RateLimitError is returned when a user has reached or exceeded an active AI usage limit.
type RateLimitError struct {
	UserID            string  `json:"user_id"`
	LimitID           string  `json:"limit_id"`
	Label             string  `json:"label"`
	MaxCostUSD        float64 `json:"max_cost_usd"`
	SpentUSD          float64 `json:"spent_usd"`
	WindowSeconds     int64   `json:"window_seconds"`
	RetryAfterSeconds int64   `json:"retry_after_seconds"`
}

func (e *RateLimitError) Error() string {
	name := strings.TrimSpace(e.Label)
	if name == "" {
		name = formatDurationCompact(time.Duration(e.WindowSeconds) * time.Second)
	}
	return fmt.Sprintf(
		"AI usage limit exceeded (%q: $%.4f / $%.4f in %s window). Try again in %s.",
		name,
		e.SpentUSD,
		e.MaxCostUSD,
		formatDurationCompact(time.Duration(e.WindowSeconds)*time.Second),
		formatDurationCompact(time.Duration(e.RetryAfterSeconds)*time.Second),
	)
}

func formatDurationCompact(d time.Duration) string {
	if d <= 0 {
		return "0s"
	}
	secs := int64(math.Ceil(d.Seconds()))
	if secs < 60 {
		return fmt.Sprintf("%ds", secs)
	}
	days := secs / 86400
	secs %= 86400
	hours := secs / 3600
	secs %= 3600
	mins := secs / 60
	secs %= 60

	var parts []string
	if days > 0 {
		parts = append(parts, fmt.Sprintf("%dd", days))
	}
	if hours > 0 {
		parts = append(parts, fmt.Sprintf("%dh", hours))
	}
	if mins > 0 {
		parts = append(parts, fmt.Sprintf("%dm", mins))
	}
	if len(parts) == 0 && secs > 0 {
		parts = append(parts, fmt.Sprintf("%ds", secs))
	}
	return strings.Join(parts, " ")
}

// Tracker is an ephemeral thread-safe in-memory key-value store tracking per-user AI spend and tokens.
type Tracker struct {
	mu      sync.RWMutex
	records map[string][]Record
	Now     func() time.Time
}

func NewTracker() *Tracker {
	return &Tracker{
		records: make(map[string][]Record),
		Now:     time.Now,
	}
}

func (t *Tracker) currentTime() time.Time {
	if t.Now != nil {
		return t.Now().UTC()
	}
	return time.Now().UTC()
}

func (t *Tracker) Record(rec Record) {
	if strings.TrimSpace(rec.UserID) == "" {
		return
	}
	now := t.currentTime()
	if rec.Timestamp.IsZero() {
		rec.Timestamp = now
	} else {
		rec.Timestamp = rec.Timestamp.UTC()
	}
	if rec.ID == "" {
		rec.ID = uuid.NewString()
	}
	if rec.TotalTokens == 0 && (rec.PromptTokens > 0 || rec.CompletionTokens > 0) {
		rec.TotalTokens = rec.PromptTokens + rec.CompletionTokens
	}
	if rec.CostUSD < 0 || math.IsNaN(rec.CostUSD) || math.IsInf(rec.CostUSD, 0) {
		rec.CostUSD = 0
	}

	t.mu.Lock()
	defer t.mu.Unlock()

	list := append(t.records[rec.UserID], rec)
	list = pruneRecords(list, now)
	if len(list) > maxRecordsPerUser {
		list = list[len(list)-maxRecordsPerUser:]
	}
	t.records[rec.UserID] = list
}

func pruneRecords(list []Record, now time.Time) []Record {
	if len(list) == 0 {
		return nil
	}
	cutoff := now.Add(-defaultMaxRetention)
	out := make([]Record, 0, len(list))
	for _, r := range list {
		if !r.Timestamp.Before(cutoff) {
			out = append(out, r)
		}
	}
	return out
}

// CheckLimits evaluates all enabled limit rules for a user and returns a RateLimitError if any is exceeded.
func (t *Tracker) CheckLimits(userID string, limits []models.AIUsageLimit) *RateLimitError {
	if len(limits) == 0 {
		return nil
	}
	now := t.currentTime()

	t.mu.RLock()
	recs := append([]Record(nil), t.records[userID]...)
	t.mu.RUnlock()

	if len(recs) == 0 {
		return nil
	}

	sort.Slice(recs, func(i, j int) bool {
		return recs[i].Timestamp.Before(recs[j].Timestamp)
	})

	for _, lim := range limits {
		if !lim.Enabled || lim.MaxCostUSD <= 0 || lim.WindowSeconds <= 0 {
			continue
		}
		window := time.Duration(lim.WindowSeconds) * time.Second
		inWindow := make([]Record, 0)
		var spent float64
		for _, r := range recs {
			age := now.Sub(r.Timestamp)
			if age < window {
				inWindow = append(inWindow, r)
				spent += r.CostUSD
			}
		}
		if spent+costEpsilon >= lim.MaxCostUSD {
			retrySecs := computeRetryAfter(inWindow, spent, lim.MaxCostUSD, window, now)
			return &RateLimitError{
				UserID:            userID,
				LimitID:           lim.ID,
				Label:             lim.Label,
				MaxCostUSD:        lim.MaxCostUSD,
				SpentUSD:          spent,
				WindowSeconds:     lim.WindowSeconds,
				RetryAfterSeconds: retrySecs,
			}
		}
	}
	return nil
}

func computeRetryAfter(inWindow []Record, spent, maxCost float64, window time.Duration, now time.Time) int64 {
	remaining := spent
	for _, r := range inWindow {
		remaining -= r.CostUSD
		if remaining+costEpsilon < maxCost {
			dur := r.Timestamp.Add(window).Sub(now)
			secs := int64(math.Ceil(dur.Seconds()))
			if secs < 1 {
				secs = 1
			}
			return secs
		}
	}
	secs := int64(math.Ceil(window.Seconds()))
	if secs < 1 {
		secs = 1
	}
	return secs
}

// UserStatus computes the current rolling-window status and lifetime (in-memory) totals for a user.
func (t *Tracker) UserStatus(userID string, limits []models.AIUsageLimit) (
	windows []models.AIUsageWindowStatus,
	totalCost float64,
	promptTok int,
	compTok int,
	totalTok int,
	reqCount int,
	isLimited bool,
) {
	now := t.currentTime()

	t.mu.RLock()
	recs := append([]Record(nil), t.records[userID]...)
	t.mu.RUnlock()

	sort.Slice(recs, func(i, j int) bool {
		return recs[i].Timestamp.Before(recs[j].Timestamp)
	})

	cutoff := now.Add(-defaultMaxRetention)
	for _, r := range recs {
		if r.Timestamp.Before(cutoff) {
			continue
		}
		totalCost += r.CostUSD
		promptTok += r.PromptTokens
		compTok += r.CompletionTokens
		totalTok += r.TotalTokens
		reqCount++
	}

	windows = make([]models.AIUsageWindowStatus, 0, len(limits))
	for _, lim := range limits {
		window := time.Duration(lim.WindowSeconds) * time.Second
		inWindow := make([]Record, 0)
		var spent float64
		var winTokens int
		var winReqs int
		for _, r := range recs {
			if now.Sub(r.Timestamp) < window {
				inWindow = append(inWindow, r)
				spent += r.CostUSD
				winTokens += r.TotalTokens
				winReqs++
			}
		}

		remaining := lim.MaxCostUSD - spent
		if remaining < 0 {
			remaining = 0
		}
		var pct float64
		if lim.MaxCostUSD > 0 {
			pct = (spent / lim.MaxCostUSD) * 100
			if pct > 100 {
				pct = 100
			}
		}
		exceeded := lim.Enabled && lim.MaxCostUSD > 0 && spent+costEpsilon >= lim.MaxCostUSD
		var retrySecs int64
		if exceeded {
			retrySecs = computeRetryAfter(inWindow, spent, lim.MaxCostUSD, window, now)
			isLimited = true
		}

		windows = append(windows, models.AIUsageWindowStatus{
			LimitID:           lim.ID,
			Label:             lim.Label,
			MaxCostUSD:        lim.MaxCostUSD,
			WindowSeconds:     lim.WindowSeconds,
			Enabled:           lim.Enabled,
			SpentUSD:          spent,
			RemainingUSD:      remaining,
			PercentUsed:       pct,
			RequestCount:      winReqs,
			TotalTokens:       winTokens,
			Exceeded:          exceeded,
			RetryAfterSeconds: retrySecs,
		})
	}

	return windows, totalCost, promptTok, compTok, totalTok, reqCount, isLimited
}

// RecentEvents returns up to maxCount newest-first usage events for a user.
func (t *Tracker) RecentEvents(userID string, maxCount int) []models.AIUsageEvent {
	if maxCount <= 0 {
		maxCount = 50
	}
	now := t.currentTime()
	cutoff := now.Add(-defaultMaxRetention)

	t.mu.RLock()
	recs := append([]Record(nil), t.records[userID]...)
	t.mu.RUnlock()

	out := make([]models.AIUsageEvent, 0, min(len(recs), maxCount))
	for i := len(recs) - 1; i >= 0 && len(out) < maxCount; i-- {
		r := recs[i]
		if r.Timestamp.Before(cutoff) {
			continue
		}
		out = append(out, models.AIUsageEvent{
			ID:               r.ID,
			UserID:           r.UserID,
			Role:             r.Role,
			ModelID:          r.ModelID,
			PromptTokens:     r.PromptTokens,
			CompletionTokens: r.CompletionTokens,
			TotalTokens:      r.TotalTokens,
			CostUSD:          r.CostUSD,
			CostSource:       r.CostSource,
			CreatedAt:        r.Timestamp.UTC().Format(time.RFC3339),
		})
	}
	return out
}

// ResetUser clears all in-memory usage records for the specified user.
func (t *Tracker) ResetUser(userID string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	delete(t.records, userID)
}
