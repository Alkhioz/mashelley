package api

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"mashelley/backend/internal/auth"
	"mashelley/backend/internal/config"
	"mashelley/backend/internal/llm"
	"mashelley/backend/internal/models"
	"mashelley/backend/internal/store"
	"mashelley/backend/internal/usage"
)

type Server struct {
	Cfg      config.Config
	Store    *store.Store
	Sessions *auth.SessionManager
	Pipeline *llm.Pipeline
	Usage    *usage.Tracker
}

func NewServer(cfg config.Config, st *store.Store, sm *auth.SessionManager, pl *llm.Pipeline, tracker ...*usage.Tracker) *Server {
	var ut *usage.Tracker
	if len(tracker) > 0 && tracker[0] != nil {
		ut = tracker[0]
	} else {
		ut = usage.NewTracker()
	}
	srv := &Server{
		Cfg:      cfg,
		Store:    st,
		Sessions: sm,
		Pipeline: pl,
		Usage:    ut,
	}
	if pl != nil && pl.Client != nil {
		pl.Client.SetUsageGuard(&storeUsageGuard{store: st, tracker: ut})
	}
	return srv
}

func (s *Server) Routes() http.Handler {
	mux := http.NewServeMux()

	// Health
	mux.HandleFunc("GET /api/health", s.handleHealth)

	// Auth (no public registration endpoint)
	mux.HandleFunc("POST /api/auth/login", s.handleLogin)
	mux.HandleFunc("POST /api/auth/logout", s.handleLogout)
	mux.HandleFunc("GET /api/auth/me", auth.RequireAuth(s.handleMe))
	mux.HandleFunc("PATCH /api/auth/me/profile", auth.RequireAuth(s.handleUpdateMyProfile))
	mux.HandleFunc("PATCH /api/auth/me/preferences", auth.RequireAuth(s.handleUpdateMyPreferences))

	// Public Invite Links
	mux.HandleFunc("GET /api/invites/{token}", s.handleGetInvite)
	mux.HandleFunc("POST /api/invites/{token}/accept", s.handleAcceptInvite)

	// Writer & Admin personal LLM style config
	writerOrAdmin := auth.RequireRoles(models.RoleWriter, models.RoleAdmin)
	mux.HandleFunc("GET /api/auth/me/writer-config", writerOrAdmin(s.handleGetMyWriterConfig))
	mux.HandleFunc("PUT /api/auth/me/writer-config", writerOrAdmin(s.handleUpdateMyWriterConfig))

	// Admin Users & Invites
	adminOnly := auth.RequireRoles(models.RoleAdmin)
	mux.HandleFunc("GET /api/admin/users", adminOnly(s.handleListUsers))
	mux.HandleFunc("POST /api/admin/users", adminOnly(s.handleCreateUser))
	mux.HandleFunc("PATCH /api/admin/users/{id}", adminOnly(s.handleUpdateUser))
	mux.HandleFunc("DELETE /api/admin/users/{id}", adminOnly(s.handleDeleteUser))
	mux.HandleFunc("GET /api/admin/invites", adminOnly(s.handleListInvites))
	mux.HandleFunc("POST /api/admin/invites", adminOnly(s.handleCreateInvite))
	mux.HandleFunc("DELETE /api/admin/invites/{id}", adminOnly(s.handleDeleteInvite))

	// Works
	anyAuth := auth.RequireAuth

	mux.HandleFunc("GET /api/works", anyAuth(s.handleListWorks))
	mux.HandleFunc("POST /api/works", writerOrAdmin(s.handleCreateWork))
	mux.HandleFunc("GET /api/works/{workId}", anyAuth(s.handleGetWork))
	mux.HandleFunc("GET /api/works/{workId}/cover", anyAuth(s.handleGetWorkCover))
	mux.HandleFunc("PATCH /api/works/{workId}", writerOrAdmin(s.handleUpdateWork))
	mux.HandleFunc("DELETE /api/works/{workId}", writerOrAdmin(s.handleDeleteWork))
	mux.HandleFunc("DELETE /api/works/{workId}/cover", writerOrAdmin(s.handleDeleteWorkCover))

	// Story Bible (writer & admin)
	mux.HandleFunc("GET /api/works/{workId}/characters", writerOrAdmin(s.handleListCharacters))
	mux.HandleFunc("POST /api/works/{workId}/characters", writerOrAdmin(s.handleCreateCharacter))
	mux.HandleFunc("PATCH /api/works/{workId}/characters/{id}", writerOrAdmin(s.handleUpdateCharacter))
	mux.HandleFunc("DELETE /api/works/{workId}/characters/{id}", writerOrAdmin(s.handleDeleteCharacter))

	mux.HandleFunc("GET /api/works/{workId}/objects", writerOrAdmin(s.handleListObjects))
	mux.HandleFunc("POST /api/works/{workId}/objects", writerOrAdmin(s.handleCreateObject))
	mux.HandleFunc("PATCH /api/works/{workId}/objects/{id}", writerOrAdmin(s.handleUpdateObject))
	mux.HandleFunc("DELETE /api/works/{workId}/objects/{id}", writerOrAdmin(s.handleDeleteObject))

	mux.HandleFunc("GET /api/works/{workId}/locations", writerOrAdmin(s.handleListLocations))
	mux.HandleFunc("POST /api/works/{workId}/locations", writerOrAdmin(s.handleCreateLocation))
	mux.HandleFunc("PATCH /api/works/{workId}/locations/{id}", writerOrAdmin(s.handleUpdateLocation))
	mux.HandleFunc("DELETE /api/works/{workId}/locations/{id}", writerOrAdmin(s.handleDeleteLocation))

	mux.HandleFunc("GET /api/works/{workId}/events", writerOrAdmin(s.handleListEvents))
	mux.HandleFunc("POST /api/works/{workId}/events", writerOrAdmin(s.handleCreateEvent))
	mux.HandleFunc("PATCH /api/works/{workId}/events/{id}", writerOrAdmin(s.handleUpdateEvent))
	mux.HandleFunc("DELETE /api/works/{workId}/events/{id}", writerOrAdmin(s.handleDeleteEvent))

	mux.HandleFunc("GET /api/works/{workId}/lore", writerOrAdmin(s.handleListLore))
	mux.HandleFunc("POST /api/works/{workId}/lore", writerOrAdmin(s.handleCreateLore))
	mux.HandleFunc("PATCH /api/works/{workId}/lore/{id}", writerOrAdmin(s.handleUpdateLore))
	mux.HandleFunc("DELETE /api/works/{workId}/lore/{id}", writerOrAdmin(s.handleDeleteLore))

	mux.HandleFunc("GET /api/works/{workId}/relationships", writerOrAdmin(s.handleListRelationships))
	mux.HandleFunc("POST /api/works/{workId}/relationships", writerOrAdmin(s.handleCreateRelationship))
	mux.HandleFunc("PATCH /api/works/{workId}/relationships/{id}", writerOrAdmin(s.handleUpdateRelationship))
	mux.HandleFunc("DELETE /api/works/{workId}/relationships/{id}", writerOrAdmin(s.handleDeleteRelationship))

	mux.HandleFunc("GET /api/works/{workId}/truths", writerOrAdmin(s.handleListTruths))
	mux.HandleFunc("POST /api/works/{workId}/truths", writerOrAdmin(s.handleCreateTruth))
	mux.HandleFunc("PATCH /api/works/{workId}/truths/{id}", writerOrAdmin(s.handleUpdateTruth))
	mux.HandleFunc("DELETE /api/works/{workId}/truths/{id}", writerOrAdmin(s.handleDeleteTruth))

	mux.HandleFunc("GET /api/works/{workId}/memory/search", writerOrAdmin(s.handleMemorySearch))

	// Chapters
	mux.HandleFunc("GET /api/works/{workId}/chapters", anyAuth(s.handleListChapters))
	mux.HandleFunc("GET /api/works/{workId}/chapters/{chapterId}", anyAuth(s.handleGetChapter))
	mux.HandleFunc("POST /api/works/{workId}/chapters", writerOrAdmin(s.handleCreateChapter))
	mux.HandleFunc("PATCH /api/works/{workId}/chapters/{chapterId}", writerOrAdmin(s.handleUpdateChapter))
	mux.HandleFunc("DELETE /api/works/{workId}/chapters/{chapterId}", writerOrAdmin(s.handleDeleteChapter))
	mux.HandleFunc("POST /api/works/{workId}/chapters/{chapterId}/approve", writerOrAdmin(s.handleApproveChapter))
	mux.HandleFunc("POST /api/works/{workId}/chapters/{chapterId}/unpublish", writerOrAdmin(s.handleUnpublishChapter))

	// LLM Model Configs (admin only) & Harness (writer & admin only — readers strictly blocked)
	mux.HandleFunc("GET /api/llm/models", adminOnly(s.handleListModelConfigs))
	mux.HandleFunc("PUT /api/llm/models/{role}", adminOnly(s.handleUpsertModelConfig))
	mux.HandleFunc("POST /api/llm/work-autofill", writerOrAdmin(s.requireAIBudget(s.handleWorkAutofill)))
	mux.HandleFunc("POST /api/llm/bible-seed-preview", writerOrAdmin(s.requireAIBudget(s.handleBibleSeedPreview)))
	mux.HandleFunc("POST /api/llm/bible-autofill-preview", writerOrAdmin(s.requireAIBudget(s.handleBibleAutofillPreview)))
	mux.HandleFunc("POST /api/works/{workId}/llm/bible-autofill", writerOrAdmin(s.requireAIBudget(s.handleBibleAutofill)))
	mux.HandleFunc("POST /api/works/{workId}/llm/bible-seed", writerOrAdmin(s.requireAIBudget(s.handleBibleSeed)))
	mux.HandleFunc("POST /api/works/{workId}/llm/cover", writerOrAdmin(s.requireAIBudget(s.handleGenerateWorkCover)))
	mux.HandleFunc("POST /api/works/{workId}/llm/plan-beat", writerOrAdmin(s.requireAIBudget(s.handlePlanBeat)))
	mux.HandleFunc("POST /api/works/{workId}/llm/draft", writerOrAdmin(s.requireAIBudget(s.handleDraftProse)))
	mux.HandleFunc("POST /api/works/{workId}/llm/validate", writerOrAdmin(s.handleValidateProse))
	mux.HandleFunc("POST /api/works/{workId}/llm/summarize", writerOrAdmin(s.requireAIBudget(s.handleSummarizeChapter)))
	mux.HandleFunc("POST /api/works/{workId}/llm/critique", writerOrAdmin(s.requireAIBudget(s.handleCritiqueChapter)))

	// AI Usage Rates & Limits
	mux.HandleFunc("GET /api/auth/me/ai-usage", writerOrAdmin(s.handleGetMyAIUsage))
	mux.HandleFunc("GET /api/admin/ai-usage", adminOnly(s.handleAdminListAIUsage))
	mux.HandleFunc("PUT /api/admin/ai-usage/users/{id}/limits", adminOnly(s.handleAdminReplaceUserAILimits))
	mux.HandleFunc("GET /api/admin/ai-usage/users/{id}/events", adminOnly(s.handleAdminGetUserAIEvents))
	mux.HandleFunc("POST /api/admin/ai-usage/users/{id}/reset", adminOnly(s.handleAdminResetUserAIUsage))

	return auth.Authenticate(s.Sessions, mux)
}

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func decodeJSON(r *http.Request, dst any) error {
	dec := json.NewDecoder(http.MaxBytesReader(nil, r.Body, 4<<20))
	return dec.Decode(dst)
}

func handleStoreError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, "not found")
	case errors.Is(err, store.ErrConflict):
		writeError(w, http.StatusConflict, "resource already exists")
	case errors.Is(err, store.ErrInviteExpired):
		writeError(w, http.StatusGone, "invite link has expired")
	default:
		writeError(w, http.StatusBadRequest, err.Error())
	}
}

func (s *Server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	user, err := s.Store.VerifyLogin(body.Username, body.Password)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "invalid username or password")
		return
	}
	if err := s.Sessions.CreateSession(w, user.ID); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create session")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": user})
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	s.Sessions.DeleteSession(w, r)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"user": auth.UserFromContext(r.Context())})
}

func (s *Server) handleUpdateMyProfile(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFromContext(r.Context())
	var body struct {
		Username        *string `json:"username"`
		DisplayName     *string `json:"display_name"`
		CurrentPassword *string `json:"current_password"`
		NewPassword     *string `json:"new_password"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	updated, err := s.Store.UpdateUserProfile(me.ID, store.UpdateUserProfileInput{
		Username:        body.Username,
		DisplayName:     body.DisplayName,
		CurrentPassword: body.CurrentPassword,
		NewPassword:     body.NewPassword,
	})
	if err != nil {
		if errors.Is(err, store.ErrConflict) {
			writeError(w, http.StatusConflict, "username is already taken")
			return
		}
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": updated})
}

func (s *Server) handleUpdateMyPreferences(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFromContext(r.Context())
	var in store.UpdateUserPreferencesInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	updated, err := s.Store.UpdateUserPreferences(me.ID, in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": updated})
}

func (s *Server) handleGetMyWriterConfig(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFromContext(r.Context())
	writeJSON(w, http.StatusOK, map[string]any{"writer_config": me.WriterConfig})
}

func (s *Server) handleUpdateMyWriterConfig(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFromContext(r.Context())
	var cfg models.WriterLLMConfig
	if err := decodeJSON(r, &cfg); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	safetyRes, err := s.Pipeline.ValidateWriterConfig(r.Context(), cfg)
	if err != nil {
		s.writePipelineError(w, err)
		return
	}
	if !safetyRes.Safe {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]any{
			"error":        "Writer configuration rejected by safety validator: " + safetyRes.Reason,
			"safety_check": safetyRes,
		})
		return
	}
	updated, err := s.Store.UpdateUserWriterConfig(me.ID, cfg)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"user":          updated,
		"writer_config": updated.WriterConfig,
		"safety_check":  safetyRes,
	})
}

func (s *Server) handleListUsers(w http.ResponseWriter, _ *http.Request) {
	users, err := s.Store.ListUsers()
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"users": users})
}

func (s *Server) handleCreateUser(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Username    string      `json:"username"`
		DisplayName string      `json:"display_name"`
		Password    string      `json:"password"`
		Role        models.Role `json:"role"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	u, err := s.Store.CreateUser(store.CreateUserInput{
		Username:    body.Username,
		DisplayName: body.DisplayName,
		Password:    body.Password,
		Role:        body.Role,
	})
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"user": u})
}

func (s *Server) handleUpdateUser(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var body struct {
		DisplayName *string      `json:"display_name"`
		Role        *models.Role `json:"role"`
		IsActive    *bool        `json:"is_active"`
		Password    *string      `json:"password"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	u, err := s.Store.UpdateUser(id, store.UpdateUserInput{
		DisplayName: body.DisplayName,
		Role:        body.Role,
		IsActive:    body.IsActive,
		Password:    body.Password,
	})
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": u})
}

func (s *Server) handleDeleteUser(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	me := auth.UserFromContext(r.Context())
	if me != nil && me.ID == id {
		writeError(w, http.StatusBadRequest, "cannot delete your own account")
		return
	}
	if err := s.Store.DeleteUser(id); err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListInvites(w http.ResponseWriter, _ *http.Request) {
	invites, err := s.Store.ListActiveInvites()
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"invites": invites})
}

func (s *Server) handleCreateInvite(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFromContext(r.Context())
	var body struct {
		Role             models.Role `json:"role"`
		ExpiresInMinutes *int        `json:"expires_in_minutes"`
		ExpiresInHours   *float64    `json:"expires_in_hours"`
		ExpiresAt        *string     `json:"expires_at"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if body.Role == "" {
		body.Role = models.RoleReader
	}
	if !body.Role.IsValid() {
		writeError(w, http.StatusBadRequest, "invalid role")
		return
	}

	now := time.Now().UTC()
	var expiresAt time.Time
	switch {
	case body.ExpiresInMinutes != nil:
		if *body.ExpiresInMinutes < 1 || *body.ExpiresInMinutes > 43200 {
			writeError(w, http.StatusBadRequest, "expires_in_minutes must be between 1 and 43200")
			return
		}
		expiresAt = now.Add(time.Duration(*body.ExpiresInMinutes) * time.Minute)
	case body.ExpiresInHours != nil:
		if *body.ExpiresInHours <= 0 || *body.ExpiresInHours > 720 {
			writeError(w, http.StatusBadRequest, "expires_in_hours must be between 0 and 720")
			return
		}
		expiresAt = now.Add(time.Duration(*body.ExpiresInHours * float64(time.Hour)))
	case body.ExpiresAt != nil && strings.TrimSpace(*body.ExpiresAt) != "":
		parsed, err := time.Parse(time.RFC3339, strings.TrimSpace(*body.ExpiresAt))
		if err != nil {
			writeError(w, http.StatusBadRequest, "expires_at must be a valid RFC3339 timestamp")
			return
		}
		if !parsed.UTC().After(now) {
			writeError(w, http.StatusBadRequest, "expires_at must be in the future")
			return
		}
		expiresAt = parsed.UTC()
	default:
		expiresAt = now.Add(24 * time.Hour)
	}

	inv, err := s.Store.CreateInvite(store.CreateInviteInput{
		Role:      body.Role,
		CreatedBy: me.ID,
		ExpiresAt: expiresAt,
	})
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"invite": inv})
}

func (s *Server) handleDeleteInvite(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if err := s.Store.DeleteInvite(id); err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleGetInvite(w http.ResponseWriter, r *http.Request) {
	token := r.PathValue("token")
	inv, err := s.Store.GetValidInviteByToken(token)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"invite": map[string]any{
			"role":       inv.Role,
			"expires_at": inv.ExpiresAt,
		},
	})
}

func (s *Server) handleAcceptInvite(w http.ResponseWriter, r *http.Request) {
	token := r.PathValue("token")
	var body struct {
		Username    string `json:"username"`
		DisplayName string `json:"display_name"`
		Password    string `json:"password"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	user, err := s.Store.RedeemInvite(token, body.Username, body.DisplayName, body.Password)
	if err != nil {
		if errors.Is(err, store.ErrConflict) {
			writeError(w, http.StatusConflict, "username is already taken")
			return
		}
		handleStoreError(w, err)
		return
	}
	if err := s.Sessions.CreateSession(w, user.ID); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create session")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"user": user})
}

func canManageWork(me *models.User, work *models.Work) bool {
	return me != nil && work != nil && (me.Role == models.RoleAdmin || work.AuthorID == me.ID)
}

func (s *Server) requireWorkReadAccess(w http.ResponseWriter, r *http.Request, workID string) (*models.Work, bool) {
	me := auth.UserFromContext(r.Context())
	work, err := s.Store.GetWorkByID(workID, true)
	if err != nil {
		handleStoreError(w, err)
		return nil, false
	}
	if !work.IsPublished && !canManageWork(me, work) {
		writeError(w, http.StatusNotFound, "not found")
		return nil, false
	}
	if !canManageWork(me, work) {
		work.DraftChapterCount = 0
	}
	return work, true
}

func (s *Server) requireWorkWriteAccess(w http.ResponseWriter, r *http.Request, workID string) (*models.Work, bool) {
	me := auth.UserFromContext(r.Context())
	work, err := s.Store.GetWorkByID(workID, true)
	if err != nil {
		handleStoreError(w, err)
		return nil, false
	}
	if !canManageWork(me, work) {
		writeError(w, http.StatusForbidden, "only the work's author or an admin can modify this work")
		return nil, false
	}
	return work, true
}

// Works
func (s *Server) handleListWorks(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFromContext(r.Context())
	works, err := s.Store.ListWorks(*me)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"works": works})
}

func (s *Server) handleCreateWork(w http.ResponseWriter, r *http.Request) {
	var in store.CreateWorkInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	in.AuthorID = auth.UserFromContext(r.Context()).ID
	work, err := s.Store.CreateWork(in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"work": work})
}

func (s *Server) handleGetWork(w http.ResponseWriter, r *http.Request) {
	work, ok := s.requireWorkReadAccess(w, r, r.PathValue("workId"))
	if !ok {
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"work": work})
}

func (s *Server) handleUpdateWork(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.UpdateWorkInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	me := auth.UserFromContext(r.Context())
	if in.AuthorID != nil && me.Role != models.RoleAdmin {
		writeError(w, http.StatusForbidden, "only an admin can reassign work author")
		return
	}
	work, err := s.Store.UpdateWork(workID, in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"work": work})
}

func (s *Server) handleDeleteWork(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	if err := s.Store.DeleteWork(workID); err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleGetWorkCover(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkReadAccess(w, r, workID); !ok {
		return
	}
	img, err := s.Store.GetWorkCover(workID)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	if strings.TrimSpace(img) == "" {
		writeError(w, http.StatusNotFound, "cover not found")
		return
	}
	if strings.HasPrefix(img, "data:") {
		commaIdx := strings.Index(img, ",")
		if commaIdx == -1 {
			writeError(w, http.StatusInternalServerError, "invalid stored cover image")
			return
		}
		meta := img[len("data:"):commaIdx]
		rawData := img[commaIdx+1:]
		contentType := "image/png"
		if semiIdx := strings.Index(meta, ";"); semiIdx != -1 {
			if ct := strings.TrimSpace(meta[:semiIdx]); ct != "" {
				contentType = ct
			}
		} else if ct := strings.TrimSpace(meta); ct != "" {
			contentType = ct
		}
		decoded, err := base64.StdEncoding.DecodeString(rawData)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "invalid cover image encoding")
			return
		}
		w.Header().Set("Content-Type", contentType)
		w.Header().Set("Cache-Control", "private, max-age=3600")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(decoded)
		return
	}
	if strings.HasPrefix(img, "http://") || strings.HasPrefix(img, "https://") {
		http.Redirect(w, r, img, http.StatusFound)
		return
	}
	writeError(w, http.StatusNotFound, "cover not found")
}

func (s *Server) handleDeleteWorkCover(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	work, err := s.Store.SetWorkCover(workID, "")
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"work": work})
}

// Story Bible
func (s *Server) handleListCharacters(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	items, err := s.Store.ListCharacters(workID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"characters": items})
}

func (s *Server) handleCreateCharacter(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.CharacterInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	item, err := s.Store.CreateCharacter(workID, in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"character": item})
}

func (s *Server) handleUpdateCharacter(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.CharacterInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	item, err := s.Store.UpdateCharacter(workID, r.PathValue("id"), in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"character": item})
}

func (s *Server) handleDeleteCharacter(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	if err := s.Store.DeleteCharacter(workID, r.PathValue("id")); err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListObjects(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	items, err := s.Store.ListStoryObjects(workID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"objects": items})
}

func (s *Server) handleCreateObject(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.StoryObjectInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	item, err := s.Store.CreateStoryObject(workID, in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"object": item})
}

func (s *Server) handleUpdateObject(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.StoryObjectInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	item, err := s.Store.UpdateStoryObject(workID, r.PathValue("id"), in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"object": item})
}

func (s *Server) handleDeleteObject(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	if err := s.Store.DeleteStoryObject(workID, r.PathValue("id")); err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListLocations(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	items, err := s.Store.ListLocations(workID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"locations": items})
}

func (s *Server) handleCreateLocation(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.LocationInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	item, err := s.Store.CreateLocation(workID, in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"location": item})
}

func (s *Server) handleUpdateLocation(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.LocationInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	item, err := s.Store.UpdateLocation(workID, r.PathValue("id"), in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"location": item})
}

func (s *Server) handleDeleteLocation(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	if err := s.Store.DeleteLocation(workID, r.PathValue("id")); err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListEvents(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	items, err := s.Store.ListStoryEvents(workID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"events": items})
}

func (s *Server) handleCreateEvent(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.StoryEventInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	item, err := s.Store.CreateStoryEvent(workID, in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"event": item})
}

func (s *Server) handleUpdateEvent(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.StoryEventInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	item, err := s.Store.UpdateStoryEvent(workID, r.PathValue("id"), in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"event": item})
}

func (s *Server) handleDeleteEvent(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	if err := s.Store.DeleteStoryEvent(workID, r.PathValue("id")); err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListLore(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	items, err := s.Store.ListLoreEntries(workID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"lore": items})
}

func (s *Server) handleCreateLore(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.LoreEntryInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	item, err := s.Store.CreateLoreEntry(workID, in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"lore_entry": item})
}

func (s *Server) handleUpdateLore(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.LoreEntryInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	item, err := s.Store.UpdateLoreEntry(workID, r.PathValue("id"), in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"lore_entry": item})
}

func (s *Server) handleDeleteLore(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	if err := s.Store.DeleteLoreEntry(workID, r.PathValue("id")); err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListRelationships(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	items, err := s.Store.ListCharacterRelationships(workID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"relationships": items})
}

func (s *Server) handleCreateRelationship(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.CharacterRelationshipInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	item, err := s.Store.CreateCharacterRelationship(workID, in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"relationship": item})
}

func (s *Server) handleUpdateRelationship(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.CharacterRelationshipInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	item, err := s.Store.UpdateCharacterRelationship(workID, r.PathValue("id"), in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"relationship": item})
}

func (s *Server) handleDeleteRelationship(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	if err := s.Store.DeleteCharacterRelationship(workID, r.PathValue("id")); err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListTruths(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	items, err := s.Store.ListHiddenTruths(workID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"truths": items})
}

func (s *Server) handleCreateTruth(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.HiddenTruthInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	item, err := s.Store.CreateHiddenTruth(workID, in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"truth": item})
}

func (s *Server) handleUpdateTruth(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.HiddenTruthInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	item, err := s.Store.UpdateHiddenTruth(workID, r.PathValue("id"), in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"truth": item})
}

func (s *Server) handleDeleteTruth(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	if err := s.Store.DeleteHiddenTruth(workID, r.PathValue("id")); err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleMemorySearch(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	results, err := s.Store.SearchFTS(workID, q, 10)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"results": results})
}

// Chapters
func (s *Server) handleListChapters(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	work, ok := s.requireWorkReadAccess(w, r, workID)
	if !ok {
		return
	}
	me := auth.UserFromContext(r.Context())
	approvedOnly := !canManageWork(me, work)
	chapters, err := s.Store.ListChaptersByWork(workID, approvedOnly)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"chapters": chapters})
}

func (s *Server) handleGetChapter(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	work, ok := s.requireWorkReadAccess(w, r, workID)
	if !ok {
		return
	}
	me := auth.UserFromContext(r.Context())
	approvedOnly := !canManageWork(me, work)
	ch, err := s.Store.GetChapter(workID, r.PathValue("chapterId"), approvedOnly)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"chapter": ch})
}

func (s *Server) handleCreateChapter(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.CreateChapterInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	in.AuthorID = auth.UserFromContext(r.Context()).ID
	ch, err := s.Store.CreateChapter(workID, in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"chapter": ch})
}

func (s *Server) handleUpdateChapter(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.UpdateChapterInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	ch, err := s.Store.UpdateChapter(workID, r.PathValue("chapterId"), in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"chapter": ch})
}

func (s *Server) handleDeleteChapter(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	if err := s.Store.DeleteChapter(workID, r.PathValue("chapterId")); err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleApproveChapter(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in store.ApproveChapterInput
	if err := decodeJSON(r, &in); err != nil {
		// allow empty body when approving directly
		in = store.ApproveChapterInput{}
	}
	in.ApprovedBy = auth.UserFromContext(r.Context()).ID
	chapterID := r.PathValue("chapterId")

	ch, err := s.Store.ApproveChapter(workID, chapterID, in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	bgCtx := context.WithoutCancel(r.Context())
	go func() {
		ctx, cancel := context.WithTimeout(bgCtx, 60*time.Second)
		defer cancel()
		s.Pipeline.IndexChapterEmbedding(ctx, workID, ch.ID, ch.Title, ch.Summary)
	}()
	writeJSON(w, http.StatusOK, map[string]any{"chapter": ch})
}

func (s *Server) handleUnpublishChapter(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	ch, err := s.Store.UnpublishChapter(workID, r.PathValue("chapterId"))
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"chapter": ch})
}

// LLM Model Configs & Harness
func (s *Server) handleListModelConfigs(w http.ResponseWriter, _ *http.Request) {
	items, err := s.Store.ListModelConfigs()
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"models": items})
}

func (s *Server) handleUpsertModelConfig(w http.ResponseWriter, r *http.Request) {
	role := models.ModelRole(r.PathValue("role"))
	var in store.UpsertModelConfigInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	mc, err := s.Store.UpsertModelConfig(role, in)
	if err != nil {
		handleStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"model": mc})
}

func (s *Server) handlePlanBeat(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var body struct {
		ChapterID               string                              `json:"chapter_id"`
		ChapterTitle            string                              `json:"chapter_title"`
		ScenePrompt             string                              `json:"scene_prompt"`
		SceneEntities           models.SceneEntities                `json:"scene_entities"`
		TargetWords             int                                 `json:"target_words"`
		CharacterStateOverrides map[string]models.CharacterRPGState `json:"character_state_overrides"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	me := auth.UserFromContext(r.Context())
	opts := llm.HarnessOptions{
		TargetWords:             body.TargetWords,
		CharacterStateOverrides: body.CharacterStateOverrides,
		WriterConfig:            me.WriterConfig,
	}
	outline, err := s.Pipeline.PlanBeat(r.Context(), workID, body.SceneEntities, body.ChapterTitle, body.ScenePrompt, opts)
	if err != nil {
		s.writePipelineError(w, err)
		return
	}
	if body.ChapterID != "" {
		_, _ = s.Store.UpdateChapter(workID, body.ChapterID, store.UpdateChapterInput{
			BeatOutline:   outline,
			SceneEntities: &body.SceneEntities,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"beat_outline": outline})
}

func (s *Server) handleDraftProse(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var body struct {
		ChapterID               string                              `json:"chapter_id"`
		ChapterTitle            string                              `json:"chapter_title"`
		ScenePrompt             string                              `json:"scene_prompt"`
		SceneEntities           models.SceneEntities                `json:"scene_entities"`
		BeatOutline             *models.BeatOutline                 `json:"beat_outline"`
		ExistingProse           string                              `json:"existing_prose"`
		TargetWords             int                                 `json:"target_words"`
		CharacterStateOverrides map[string]models.CharacterRPGState `json:"character_state_overrides"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	me := auth.UserFromContext(r.Context())
	opts := llm.HarnessOptions{
		TargetWords:             body.TargetWords,
		CharacterStateOverrides: body.CharacterStateOverrides,
		WriterConfig:            me.WriterConfig,
	}
	res, err := s.Pipeline.DraftChapter(r.Context(), workID, body.SceneEntities, body.ChapterTitle, body.ScenePrompt, body.BeatOutline, body.ExistingProse, opts)
	if err != nil {
		s.writePipelineError(w, err)
		return
	}
	if body.ChapterID != "" {
		updateIn := store.UpdateChapterInput{
			Content:       &res.Content,
			SceneEntities: &body.SceneEntities,
		}
		if res.BeatOutline != nil {
			updateIn.BeatOutline = res.BeatOutline
		}
		_, _ = s.Store.UpdateChapter(workID, body.ChapterID, updateIn)
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"content":      res.Content,
		"beat_outline": res.BeatOutline,
		"segments":     res.Segments,
	})
}

func (s *Server) handleValidateProse(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var body struct {
		ChapterID               string                              `json:"chapter_id"`
		SceneEntities           models.SceneEntities                `json:"scene_entities"`
		Content                 string                              `json:"content"`
		UseLLM                  *bool                               `json:"use_llm"`
		CharacterStateOverrides map[string]models.CharacterRPGState `json:"character_state_overrides"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	useLLM := true
	if body.UseLLM != nil {
		useLLM = *body.UseLLM
	}
	if useLLM {
		if me := auth.UserFromContext(r.Context()); me != nil {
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
	}
	opts := llm.HarnessOptions{
		CharacterStateOverrides: body.CharacterStateOverrides,
	}
	report, err := s.Pipeline.ValidateChapter(r.Context(), workID, body.SceneEntities, body.Content, useLLM, opts)
	if err != nil {
		s.writePipelineError(w, err)
		return
	}
	if body.ChapterID != "" {
		_, _ = s.Store.UpdateChapter(workID, body.ChapterID, store.UpdateChapterInput{
			ValidationReport: report,
			SceneEntities:    &body.SceneEntities,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"validation_report": report})
}

func (s *Server) handleSummarizeChapter(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var body struct {
		ChapterID               string                              `json:"chapter_id"`
		ChapterNumber           int                                 `json:"chapter_number"`
		ChapterTitle            string                              `json:"chapter_title"`
		SceneEntities           models.SceneEntities                `json:"scene_entities"`
		Content                 string                              `json:"content"`
		CharacterStateOverrides map[string]models.CharacterRPGState `json:"character_state_overrides"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	opts := llm.HarnessOptions{
		CharacterStateOverrides: body.CharacterStateOverrides,
	}
	res, err := s.Pipeline.SummarizeChapter(r.Context(), workID, body.SceneEntities, body.ChapterNumber, body.ChapterTitle, body.Content, opts)
	if err != nil {
		s.writePipelineError(w, err)
		return
	}
	if body.ChapterID != "" {
		_, _ = s.Store.UpdateChapter(workID, body.ChapterID, store.UpdateChapterInput{
			Summary:              &res.Summary,
			ProposedEvents:       &res.ProposedEvents,
			ProposedStateUpdates: &res.ProposedStateUpdate,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"summary_result": res})
}

func (s *Server) handleCritiqueChapter(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var body struct {
		ChapterTitle            string                              `json:"chapter_title"`
		SceneEntities           models.SceneEntities                `json:"scene_entities"`
		Content                 string                              `json:"content"`
		CharacterStateOverrides map[string]models.CharacterRPGState `json:"character_state_overrides"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	me := auth.UserFromContext(r.Context())
	opts := llm.HarnessOptions{
		CharacterStateOverrides: body.CharacterStateOverrides,
		WriterConfig:            me.WriterConfig,
	}
	critique, err := s.Pipeline.CritiqueChapter(r.Context(), workID, body.SceneEntities, body.ChapterTitle, body.Content, opts)
	if err != nil {
		s.writePipelineError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"critique": critique})
}

func (s *Server) handleBibleAutofill(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var body struct {
		EntityType string          `json:"entity_type"`
		Prompt     string          `json:"prompt"`
		Existing   json.RawMessage `json:"existing,omitempty"`
		Mode       string          `json:"mode,omitempty"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	entityType := strings.TrimSpace(strings.ToLower(body.EntityType))
	switch models.BibleEntityType(entityType) {
	case models.BibleEntityCharacter, models.BibleEntityObject, models.BibleEntityLocation, models.BibleEntityEvent, models.BibleEntityLore:
	default:
		writeError(w, http.StatusBadRequest, "entity_type must be character, object, location, event, or lore")
		return
	}
	if strings.TrimSpace(body.Prompt) == "" {
		writeError(w, http.StatusBadRequest, "prompt is required")
		return
	}
	mode := strings.TrimSpace(strings.ToLower(body.Mode))
	switch mode {
	case "":
		existingStr := strings.TrimSpace(string(body.Existing))
		if existingStr == "" || existingStr == "null" || existingStr == "{}" {
			mode = "create"
		} else {
			mode = "edit"
		}
	case "create", "edit":
	default:
		writeError(w, http.StatusBadRequest, "mode must be create or edit")
		return
	}

	result, err := s.Pipeline.AutofillBibleEntity(r.Context(), workID, entityType, body.Prompt, body.Existing, mode)
	if err != nil {
		s.writePipelineError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"entity_type": entityType,
		"data":        result,
	})
}

func (s *Server) handleWorkAutofill(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Prompt   string          `json:"prompt"`
		Existing json.RawMessage `json:"existing,omitempty"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if strings.TrimSpace(body.Prompt) == "" {
		writeError(w, http.StatusBadRequest, "prompt is required")
		return
	}
	draft, err := s.Pipeline.AutofillWork(r.Context(), body.Prompt, body.Existing)
	if err != nil {
		s.writePipelineError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"work": draft})
}

func (s *Server) handleBibleSeed(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var body struct {
		Prompt  string             `json:"prompt"`
		Options models.SeedOptions `json:"options,omitempty"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if strings.TrimSpace(body.Prompt) == "" {
		writeError(w, http.StatusBadRequest, "prompt is required")
		return
	}
	plan, err := s.Pipeline.PlanBibleSeed(r.Context(), workID, body.Prompt, body.Options)
	if err != nil {
		s.writePipelineError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"seed": plan})
}

func (s *Server) handleBibleSeedPreview(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Work    models.WorkDraft   `json:"work"`
		Prompt  string             `json:"prompt"`
		Options models.SeedOptions `json:"options,omitempty"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if strings.TrimSpace(body.Prompt) == "" {
		writeError(w, http.StatusBadRequest, "prompt is required")
		return
	}
	plan, err := s.Pipeline.PlanBibleSeedPreview(r.Context(), body.Work, body.Prompt, body.Options)
	if err != nil {
		s.writePipelineError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"seed": plan})
}

func (s *Server) handleBibleAutofillPreview(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Work       models.WorkDraft `json:"work"`
		EntityType string           `json:"entity_type"`
		Prompt     string           `json:"prompt"`
		Existing   json.RawMessage  `json:"existing,omitempty"`
		Mode       string           `json:"mode,omitempty"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	entityType := strings.TrimSpace(strings.ToLower(body.EntityType))
	switch models.BibleEntityType(entityType) {
	case models.BibleEntityCharacter, models.BibleEntityObject, models.BibleEntityLocation, models.BibleEntityEvent, models.BibleEntityLore:
	default:
		writeError(w, http.StatusBadRequest, "entity_type must be character, object, location, event, or lore")
		return
	}
	if strings.TrimSpace(body.Prompt) == "" {
		writeError(w, http.StatusBadRequest, "prompt is required")
		return
	}
	mode := strings.TrimSpace(strings.ToLower(body.Mode))
	switch mode {
	case "":
		existingStr := strings.TrimSpace(string(body.Existing))
		if existingStr == "" || existingStr == "null" || existingStr == "{}" {
			mode = "create"
		} else {
			mode = "edit"
		}
	case "create", "edit":
	default:
		writeError(w, http.StatusBadRequest, "mode must be create or edit")
		return
	}

	result, err := s.Pipeline.AutofillBibleEntityPreview(r.Context(), body.Work, entityType, body.Prompt, body.Existing, mode)
	if err != nil {
		s.writePipelineError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"entity_type": entityType,
		"data":        result,
	})
}

func (s *Server) handleGenerateWorkCover(w http.ResponseWriter, r *http.Request) {
	workID := r.PathValue("workId")
	if _, ok := s.requireWorkWriteAccess(w, r, workID); !ok {
		return
	}
	var in models.CoverGenerationInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	work, prompt, err := s.Pipeline.GenerateWorkCover(r.Context(), workID, in)
	if err != nil {
		s.writePipelineError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"work":   work,
		"prompt": prompt,
	})
}
