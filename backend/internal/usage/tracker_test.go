package usage

import (
	"path/filepath"
	"testing"
	"time"

	"mashelley/backend/internal/models"
)

func TestTrackerRollingWindowAndLimits(t *testing.T) {
	now := time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)
	tr := NewTracker()
	tr.Now = func() time.Time { return now }

	limits := []models.AIUsageLimit{
		{
			ID:            "lim-4h",
			UserID:        "u1",
			Label:         "4h cap",
			MaxCostUSD:    1.00,
			WindowSeconds: 4 * 3600,
			Enabled:       true,
		},
		{
			ID:            "lim-month",
			UserID:        "u1",
			Label:         "Monthly cap",
			MaxCostUSD:    5.00,
			WindowSeconds: 30 * 86400,
			Enabled:       true,
		},
		{
			ID:            "lim-disabled",
			UserID:        "u1",
			Label:         "Disabled tiny cap",
			MaxCostUSD:    0.01,
			WindowSeconds: 3600,
			Enabled:       false,
		},
	}

	// Initially allowed
	if err := tr.CheckLimits("u1", limits, 0); err != nil {
		t.Fatalf("expected nil initially, got %v", err)
	}

	// Spend $0.60 at t=0
	tr.Record(Record{
		UserID:           "u1",
		Role:             models.ModelRoleProseDrafter,
		ModelID:          "deepseek/deepseek-chat-v3-0324",
		PromptTokens:     1000,
		CompletionTokens: 2000,
		CostUSD:          0.60,
		CostSource:       "openrouter",
	})
	if err := tr.CheckLimits("u1", limits, 0); err != nil {
		t.Fatalf("expected nil at $0.60, got %v", err)
	}

	// Advance 1 hour, spend another $0.45 -> $1.05 in 4h window
	now = now.Add(1 * time.Hour)
	tr.Record(Record{
		UserID:           "u1",
		Role:             models.ModelRoleProseDrafter,
		ModelID:          "deepseek/deepseek-chat-v3-0324",
		PromptTokens:     500,
		CompletionTokens: 1500,
		CostUSD:          0.45,
		CostSource:       "openrouter",
	})

	rlErr := tr.CheckLimits("u1", limits, 0)
	if rlErr == nil {
		t.Fatalf("expected RateLimitError at $1.05 / $1.00")
	}
	if rlErr.LimitID != "lim-4h" {
		t.Fatalf("expected lim-4h to trigger, got %s", rlErr.LimitID)
	}
	// First record ($0.60) was at t=0; now is t=1h. It expires at t=4h (in 3h = 10800s).
	if rlErr.RetryAfterSeconds != 3*3600 {
		t.Fatalf("expected RetryAfterSeconds = %d, got %d", 3*3600, rlErr.RetryAfterSeconds)
	}

	// Check UserStatus reflects both windows and token totals
	windows, totalCost, promptTok, compTok, totalTok, reqCount, isLimited := tr.UserStatus("u1", limits)
	if !isLimited {
		t.Fatalf("expected isLimited=true")
	}
	if len(windows) != 3 {
		t.Fatalf("expected 3 windows, got %d", len(windows))
	}
	if reqCount != 2 || promptTok != 1500 || compTok != 3500 || totalTok != 5000 {
		t.Fatalf("unexpected totals: req=%d prompt=%d comp=%d total=%d", reqCount, promptTok, compTok, totalTok)
	}
	if totalCost < 1.049 || totalCost > 1.051 {
		t.Fatalf("expected totalCost ~1.05, got %f", totalCost)
	}

	// Advance another 3 hours (total 4h since first record) -> first $0.60 expires from 4h window, leaving $0.45 < $1.00
	now = now.Add(3 * time.Hour)
	if err := tr.CheckLimits("u1", limits, 0); err != nil {
		t.Fatalf("expected limit cleared after 4h window rolled, got %v", err)
	}

	// Spend $0.90 every 5 hours (5 times = $4.50, total in 30d = $5.55, while each 4h window stays <= $0.90 < $1.00)
	for i := 0; i < 5; i++ {
		now = now.Add(5 * time.Hour)
		tr.Record(Record{
			UserID:      "u1",
			Role:        models.ModelRoleProseDrafter,
			ModelID:     "deepseek/deepseek-chat-v3-0324",
			TotalTokens: 2000,
			CostUSD:     0.90,
			CostSource:  "openrouter",
		})
	}
	rlErr = tr.CheckLimits("u1", limits, 0)
	if rlErr == nil || rlErr.LimitID != "lim-month" {
		t.Fatalf("expected lim-month to trigger, got %v", rlErr)
	}

	// RecentEvents returns newest first
	events := tr.RecentEvents("u1", 10)
	if len(events) != 7 {
		t.Fatalf("expected 7 recent events, got %d", len(events))
	}
	if events[0].CostUSD != 0.90 {
		t.Fatalf("expected newest event first ($0.90), got %f", events[0].CostUSD)
	}

	// ResetUser clears usage so user is unblocked immediately
	tr.ResetUser("u1")
	if err := tr.CheckLimits("u1", limits, 0); err != nil {
		t.Fatalf("expected nil after ResetUser, got %v", err)
	}
	if evs := tr.RecentEvents("u1", 10); len(evs) != 0 {
		t.Fatalf("expected 0 events after ResetUser, got %d", len(evs))
	}
}

func TestTrackerPreCallEstimatedCostAndFilePersistence(t *testing.T) {
	now := time.Date(2026, 12, 12, 12, 0, 0, 0, time.UTC)
	storePath := filepath.Join(t.TempDir(), "keystore.json")

	tr, err := NewTrackerWithFile(storePath)
	if err != nil {
		t.Fatalf("NewTrackerWithFile failed: %v", err)
	}
	tr.Now = func() time.Time { return now }

	smallLimit := []models.AIUsageLimit{
		{
			ID:            "lim-tiny",
			UserID:        "u1",
			Label:         "Usage Cap",
			MaxCostUSD:    0.0100,
			WindowSeconds: 4 * 3600,
			Enabled:       true,
		},
	}

	// Even with $0 spent, an estimated $0.0388 image call exceeds $0.0100 limit (RetryAfterSeconds == 0)
	rlErr := tr.CheckLimits("u1", smallLimit, 0.0388)
	if rlErr == nil {
		t.Fatalf("expected pre-call RateLimitError when estimated $0.0388 > $0.0100")
	}
	if rlErr.EstimatedCostUSD != 0.0388 || rlErr.RetryAfterSeconds != 0 {
		t.Fatalf("unexpected pre-call error: %+v", rlErr)
	}

	// With $0.05 cap and $0.04 spent at t=0, a $0.03 estimate is rejected with positive RetryAfterSeconds
	cap5 := []models.AIUsageLimit{
		{
			ID:            "lim-5c",
			UserID:        "u1",
			Label:         "5c Cap",
			MaxCostUSD:    0.05,
			WindowSeconds: 4 * 3600,
			Enabled:       true,
		},
	}
	tr.Record(Record{
		UserID:     "u1",
		Role:       models.ModelRoleCoverGenerator,
		ModelID:    "google/gemini-2.5-flash-image",
		CostUSD:    0.04,
		CostSource: "openrouter",
	})
	now = now.Add(30 * time.Minute)
	rlErr = tr.CheckLimits("u1", cap5, 0.03)
	if rlErr == nil || rlErr.RetryAfterSeconds != 3*3600+1800 {
		t.Fatalf("expected pre-call RateLimitError with RetryAfterSeconds=12600, got %+v", rlErr)
	}

	// Reload from disk into a fresh Tracker and verify persistence
	tr2, err := NewTrackerWithFile(storePath)
	if err != nil {
		t.Fatalf("reload NewTrackerWithFile failed: %v", err)
	}
	tr2.Now = func() time.Time { return now }
	evs := tr2.RecentEvents("u1", 10)
	if len(evs) != 1 || evs[0].CostUSD != 0.04 {
		t.Fatalf("expected persisted event on reload, got %+v", evs)
	}

	// ResetUser persists removal to disk
	tr2.ResetUser("u1")
	tr3, err := NewTrackerWithFile(storePath)
	if err != nil {
		t.Fatalf("reload after reset failed: %v", err)
	}
	if evs3 := tr3.RecentEvents("u1", 10); len(evs3) != 0 {
		t.Fatalf("expected 0 events after persisted reset, got %d", len(evs3))
	}
}
