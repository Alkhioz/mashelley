package api

import (
	"errors"
	"net/http"
	"strconv"

	"mashelley/backend/internal/auth"
	"mashelley/backend/internal/models"
	"mashelley/backend/internal/store"
	"mashelley/backend/internal/usage"
)

type storeUsageGuard struct {
	store   *store.Store
	tracker *usage.Tracker
}

func (g *storeUsageGuard) CheckUserBudget(userID string, estimatedCostUSD float64) error {
	if g == nil || g.store == nil || g.tracker == nil || userID == "" {
		return nil
	}
	limits, err := g.store.ListUserAILimits(userID)
	if err != nil {
		return err
	}
	if rlErr := g.tracker.CheckLimits(userID, limits, estimatedCostUSD); rlErr != nil {
		return rlErr
	}
	return nil
}

func (g *storeUsageGuard) RecordUsage(userID string, role models.ModelRole, modelID string, promptTokens, completionTokens, totalTokens int, costUSD float64, costSource string) {
	if g == nil || g.tracker == nil || userID == "" {
		return
	}
	g.tracker.Record(usage.Record{
		UserID:           userID,
		Role:             role,
		ModelID:          modelID,
		PromptTokens:     promptTokens,
		CompletionTokens: completionTokens,
		TotalTokens:      totalTokens,
		CostUSD:          costUSD,
		CostSource:       costSource,
	})
}

func (s *Server) checkUserBudget(userID string) error {
	if s.Usage == nil || s.Store == nil || userID == "" {
		return nil
	}
	limits, err := s.Store.ListUserAILimits(userID)
	if err != nil {
		return err
	}
	if rlErr := s.Usage.CheckLimits(userID, limits, 0); rlErr != nil {
		return rlErr
	}
	return nil
}

func writeRateLimitError(w http.ResponseWriter, rlErr *usage.RateLimitError) {
	if rlErr.RetryAfterSeconds > 0 {
		w.Header().Set("Retry-After", strconv.FormatInt(rlErr.RetryAfterSeconds, 10))
	}
	writeJSON(w, http.StatusTooManyRequests, map[string]any{
		"error":      rlErr.Error(),
		"rate_limit": rlErr,
	})
}

func (s *Server) requireAIBudget(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		me := auth.UserFromContext(r.Context())
		if me != nil {
			if err := s.checkUserBudget(me.ID); err != nil {
				var rlErr *usage.RateLimitError
				if errors.As(err, &rlErr) {
					writeRateLimitError(w, rlErr)
					return
				}
				writeError(w, http.StatusInternalServerError, "failed to validate AI usage limits")
				return
			}
		}
		next(w, r)
	}
}

func (s *Server) writePipelineError(w http.ResponseWriter, err error) {
	var rlErr *usage.RateLimitError
	if errors.As(err, &rlErr) {
		writeRateLimitError(w, rlErr)
		return
	}
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not found")
		return
	}
	writeError(w, http.StatusBadGateway, err.Error())
}

func (s *Server) buildUserAIUsageSummary(user models.User, limits []models.AIUsageLimit) models.UserAIUsageSummary {
	if limits == nil {
		limits = []models.AIUsageLimit{}
	}
	windows, totalCost, promptTok, compTok, totalTok, reqCount, isLimited := s.Usage.UserStatus(user.ID, limits)
	return models.UserAIUsageSummary{
		User:                  user,
		Limits:                limits,
		Windows:               windows,
		TotalSpentUSD:         totalCost,
		TotalPromptTokens:     promptTok,
		TotalCompletionTokens: compTok,
		TotalTokens:           totalTok,
		TotalRequests:         reqCount,
		IsLimited:             isLimited,
	}
}

func (s *Server) handleGetMyAIUsage(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFromContext(r.Context())
	limits, err := s.Store.ListUserAILimits(me.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	summary := s.buildUserAIUsageSummary(*me, limits)
	events := s.Usage.RecentEvents(me.ID, 25)
	writeJSON(w, http.StatusOK, map[string]any{
		"usage":  summary,
		"events": events,
	})
}

func (s *Server) handleAdminListAIUsage(w http.ResponseWriter, _ *http.Request) {
	users, err := s.Store.ListUsers()
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	limitsByUser, err := s.Store.ListAllAILimits()
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}

	summaries := make([]models.UserAIUsageSummary, 0, len(users))
	var totalSpent float64
	var totalPrompt, totalComp, totalTok, totalReqs, limitedCount int

	for _, u := range users {
		sum := s.buildUserAIUsageSummary(u, limitsByUser[u.ID])
		summaries = append(summaries, sum)
		totalSpent += sum.TotalSpentUSD
		totalPrompt += sum.TotalPromptTokens
		totalComp += sum.TotalCompletionTokens
		totalTok += sum.TotalTokens
		totalReqs += sum.TotalRequests
		if sum.IsLimited {
			limitedCount++
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"users": summaries,
		"totals": map[string]any{
			"total_spent_usd":         totalSpent,
			"total_prompt_tokens":     totalPrompt,
			"total_completion_tokens": totalComp,
			"total_tokens":            totalTok,
			"total_requests":          totalReqs,
			"limited_users":           limitedCount,
		},
	})
}

func (s *Server) handleAdminReplaceUserAILimits(w http.ResponseWriter, r *http.Request) {
	userID := r.PathValue("id")
	var body struct {
		Limits []store.AILimitRuleInput `json:"limits"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	limits, err := s.Store.ReplaceUserAILimits(userID, body.Limits)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	user, err := s.Store.GetUserByID(userID)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	summary := s.buildUserAIUsageSummary(*user, limits)
	writeJSON(w, http.StatusOK, map[string]any{"usage": summary})
}

func (s *Server) handleAdminGetUserAIEvents(w http.ResponseWriter, r *http.Request) {
	userID := r.PathValue("id")
	if _, err := s.Store.GetUserByID(userID); err != nil {
		handleStoreError(w, err)
		return
	}
	events := s.Usage.RecentEvents(userID, 100)
	writeJSON(w, http.StatusOK, map[string]any{"events": events})
}

func (s *Server) handleAdminResetUserAIUsage(w http.ResponseWriter, r *http.Request) {
	userID := r.PathValue("id")
	user, err := s.Store.GetUserByID(userID)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	s.Usage.ResetUser(userID)
	limits, err := s.Store.ListUserAILimits(userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	summary := s.buildUserAIUsageSummary(*user, limits)
	writeJSON(w, http.StatusOK, map[string]any{"usage": summary})
}
