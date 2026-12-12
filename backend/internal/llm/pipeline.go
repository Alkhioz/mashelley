package llm

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"mashelley/backend/internal/models"
	"mashelley/backend/internal/store"
)

type Pipeline struct {
	Client *Client
	Store  *store.Store
}

func NewPipeline(client *Client, st *store.Store) *Pipeline {
	return &Pipeline{Client: client, Store: st}
}

func (p *Pipeline) retrieveMemories(ctx context.Context, workID, query string) []models.MemorySearchResult {
	if strings.TrimSpace(query) == "" {
		return nil
	}
	seen := make(map[string]bool)
	out := make([]models.MemorySearchResult, 0)

	if ftsResults, err := p.Store.SearchFTS(workID, query, 5); err == nil {
		for _, r := range ftsResults {
			key := r.SourceType + ":" + r.SourceID
			if !seen[key] {
				seen[key] = true
				out = append(out, r)
			}
		}
	}

	if embCfg, err := p.Store.GetModelConfig(models.ModelRoleEmbeddings); err == nil && embCfg.ModelID != "" {
		if vec, err := p.Client.Embed(ctx, *embCfg, query); err == nil {
			if vecResults, err := p.Store.SearchEmbeddings(workID, vec, 4); err == nil {
				for _, r := range vecResults {
					key := r.SourceType + ":" + r.SourceID
					if !seen[key] && r.Score > 0.35 {
						seen[key] = true
						out = append(out, r)
					}
				}
			}
		}
	}

	return out
}

type HarnessOptions struct {
	TargetWords             int
	CharacterStateOverrides map[string]models.CharacterRPGState
	WriterConfig            models.WriterLLMConfig
}

func (p *Pipeline) PlanBeat(ctx context.Context, workID string, scene models.SceneEntities, chapterTitle, scenePrompt string, opts HarnessOptions) (*models.BeatOutline, error) {
	bible, err := p.Store.AssembleWorkContext(workID, scene)
	if err != nil {
		return nil, err
	}
	bible.Characters, bible.OverriddenCharacterIDs = ApplyCharacterStateOverrides(bible.Characters, opts.CharacterStateOverrides)
	mc, err := p.Store.GetModelConfig(models.ModelRoleBeatPlanner)
	if err != nil {
		return nil, err
	}
	memories := p.retrieveMemories(ctx, workID, chapterTitle+" "+scenePrompt)
	msgs := BuildBeatPlannerMessages(bible, memories, chapterTitle, scenePrompt, opts.TargetWords, opts.WriterConfig)

	raw, err := p.Client.ChatCompletion(ctx, *mc, msgs)
	if err != nil {
		return nil, err
	}
	var outline models.BeatOutline
	if err := json.Unmarshal([]byte(StripMarkdownCodeFence(raw)), &outline); err != nil {
		return nil, fmt.Errorf("parse beat outline JSON: %w (raw: %s)", err, raw)
	}
	return &outline, nil
}

func (p *Pipeline) DraftChapter(ctx context.Context, workID string, scene models.SceneEntities, chapterTitle, scenePrompt string, beat *models.BeatOutline, existingProse string, opts HarnessOptions) (*models.DraftChapterResult, error) {
	targetWords := opts.TargetWords
	if targetWords <= 0 {
		targetWords = 2000
	}

	bible, err := p.Store.AssembleWorkContext(workID, scene)
	if err != nil {
		return nil, err
	}
	bible.Characters, bible.OverriddenCharacterIDs = ApplyCharacterStateOverrides(bible.Characters, opts.CharacterStateOverrides)
	mc, err := p.Store.GetModelConfig(models.ModelRoleProseDrafter)
	if err != nil {
		return nil, err
	}
	memories := p.retrieveMemories(ctx, workID, chapterTitle+" "+scenePrompt)

	// Revising or continuing an existing draft runs as a single grounded pass.
	if strings.TrimSpace(existingProse) != "" {
		msgs := BuildProseDrafterMessages(bible, memories, chapterTitle, scenePrompt, beat, existingProse, targetWords, opts.WriterConfig)
		prose, err := p.Client.ChatCompletion(ctx, *mc, msgs)
		if err != nil {
			return nil, err
		}
		return &models.DraftChapterResult{
			Content:     prose,
			BeatOutline: beat,
			Segments:    1,
		}, nil
	}

	// Auto-plan a grounded beat outline when drafting from scratch so multi-segment expansion stays anchored to canon.
	activeBeat := beat
	if activeBeat == nil || len(activeBeat.Beats) == 0 {
		planned, err := p.PlanBeat(ctx, workID, scene, chapterTitle, scenePrompt, opts)
		if err != nil {
			return nil, fmt.Errorf("auto-plan beats before drafting: %w", err)
		}
		activeBeat = planned
	}

	segments := SplitBeatSegments(activeBeat.Beats, targetWords)
	if len(segments) <= 1 {
		msgs := BuildProseDrafterMessages(bible, memories, chapterTitle, scenePrompt, activeBeat, "", targetWords, opts.WriterConfig)
		prose, err := p.Client.ChatCompletion(ctx, *mc, msgs)
		if err != nil {
			return nil, err
		}
		return &models.DraftChapterResult{
			Content:     prose,
			BeatOutline: activeBeat,
			Segments:    1,
		}, nil
	}

	segTargetWords := targetWords / len(segments)
	if segTargetWords < 500 {
		segTargetWords = 500
	}

	parts := make([]string, 0, len(segments))
	for i, segBeats := range segments {
		priorTail := TailWords(strings.Join(parts, "\n\n"), 600)
		msgs := BuildProseSegmentMessages(
			bible, memories, chapterTitle, scenePrompt,
			activeBeat, segBeats, i+1, len(segments), priorTail, segTargetWords, opts.WriterConfig,
		)
		chunk, err := p.Client.ChatCompletion(ctx, *mc, msgs)
		if err != nil {
			return nil, fmt.Errorf("draft segment %d/%d: %w", i+1, len(segments), err)
		}
		trimmed := strings.TrimSpace(chunk)
		if trimmed != "" {
			parts = append(parts, trimmed)
		}
	}

	return &models.DraftChapterResult{
		Content:     strings.Join(parts, "\n\n"),
		BeatOutline: activeBeat,
		Segments:    len(segments),
	}, nil
}

func (p *Pipeline) ValidateChapter(ctx context.Context, workID string, scene models.SceneEntities, prose string, useLLM bool, opts HarnessOptions) (*models.ValidationReport, error) {
	work, err := p.Store.GetWorkByID(workID, true)
	if err != nil {
		return nil, err
	}
	allChars, err := p.Store.ListCharacters(workID)
	if err != nil {
		return nil, err
	}
	allChars, _ = ApplyCharacterStateOverrides(allChars, opts.CharacterStateOverrides)
	allObjs, err := p.Store.ListStoryObjects(workID)
	if err != nil {
		return nil, err
	}
	allLocs, err := p.Store.ListLocations(workID)
	if err != nil {
		return nil, err
	}

	detIssues, detValidations := RunDeterministicChecks(*work, prose, scene, allChars, allObjs, allLocs)
	report := &models.ValidationReport{
		OverallPass:         true,
		DeterministicChecks: detIssues,
		EntityValidations:   detValidations,
		ContinuityIssues:    []models.ContinuityIssue{},
		AntiSlopIssues:      []models.AntiSlopIssue{},
	}

	for _, di := range detIssues {
		if di.Severity == "error" {
			report.OverallPass = false
		}
	}

	if !useLLM {
		return report, nil
	}

	bible, err := p.Store.AssembleWorkContext(workID, scene)
	if err != nil {
		return nil, err
	}
	bible.Characters, bible.OverriddenCharacterIDs = ApplyCharacterStateOverrides(bible.Characters, opts.CharacterStateOverrides)
	mc, err := p.Store.GetModelConfig(models.ModelRoleValidator)
	if err != nil {
		return nil, err
	}
	msgs := BuildValidatorMessages(bible, prose)
	raw, err := p.Client.ChatCompletion(ctx, *mc, msgs)
	if err != nil {
		return nil, err
	}

	var llmRep models.ValidationReport
	if err := json.Unmarshal([]byte(StripMarkdownCodeFence(raw)), &llmRep); err != nil {
		return nil, fmt.Errorf("parse validator JSON: %w (raw: %s)", err, raw)
	}

	report.LLMReviewed = true
	if len(llmRep.EntityValidations) > 0 {
		report.EntityValidations = mergeEntityValidations(detValidations, llmRep.EntityValidations)
	}
	report.ContinuityIssues = llmRep.ContinuityIssues
	report.AntiSlopIssues = llmRep.AntiSlopIssues
	report.RawNotes = llmRep.RawNotes
	if !llmRep.OverallPass {
		report.OverallPass = false
	}
	for _, ci := range llmRep.ContinuityIssues {
		if ci.Severity == "error" {
			report.OverallPass = false
		}
	}
	for _, ai := range llmRep.AntiSlopIssues {
		if ai.Severity == "error" {
			report.OverallPass = false
		}
	}
	return report, nil
}

func (p *Pipeline) SummarizeChapter(ctx context.Context, workID string, scene models.SceneEntities, chapterNumber int, chapterTitle, prose string, opts HarnessOptions) (*models.ChapterSummaryResult, error) {
	bible, err := p.Store.AssembleWorkContext(workID, scene)
	if err != nil {
		return nil, err
	}
	bible.Characters, bible.OverriddenCharacterIDs = ApplyCharacterStateOverrides(bible.Characters, opts.CharacterStateOverrides)
	mc, err := p.Store.GetModelConfig(models.ModelRoleSummarizer)
	if err != nil {
		return nil, err
	}
	msgs := BuildSummarizerMessages(bible, chapterNumber, chapterTitle, prose)
	raw, err := p.Client.ChatCompletion(ctx, *mc, msgs)
	if err != nil {
		return nil, err
	}
	var res models.ChapterSummaryResult
	if err := json.Unmarshal([]byte(StripMarkdownCodeFence(raw)), &res); err != nil {
		return nil, fmt.Errorf("parse summarizer JSON: %w (raw: %s)", err, raw)
	}
	if res.ProposedEvents == nil {
		res.ProposedEvents = []models.ProposedEvent{}
	}
	if res.ProposedStateUpdate == nil {
		res.ProposedStateUpdate = []models.ProposedStateUpdate{}
	}
	return &res, nil
}

func (p *Pipeline) CritiqueChapter(ctx context.Context, workID string, scene models.SceneEntities, chapterTitle, prose string, opts HarnessOptions) (string, error) {
	bible, err := p.Store.AssembleWorkContext(workID, scene)
	if err != nil {
		return "", err
	}
	bible.Characters, bible.OverriddenCharacterIDs = ApplyCharacterStateOverrides(bible.Characters, opts.CharacterStateOverrides)
	mc, err := p.Store.GetModelConfig(models.ModelRoleEditorCritique)
	if err != nil {
		return "", err
	}
	msgs := BuildCritiqueMessages(bible, chapterTitle, prose, opts.WriterConfig)
	return p.Client.ChatCompletion(ctx, *mc, msgs)
}

func (p *Pipeline) ValidateWriterConfig(ctx context.Context, cfg models.WriterLLMConfig) (*models.WriterConfigSafetyResult, error) {
	trimmed := models.WriterLLMConfig{
		StyleInstructions: strings.TrimSpace(cfg.StyleInstructions),
		POVPreference:     strings.TrimSpace(cfg.POVPreference),
		ToneNotes:         strings.TrimSpace(cfg.ToneNotes),
		AvoidNotes:        strings.TrimSpace(cfg.AvoidNotes),
	}
	if trimmed.IsEmpty() {
		return &models.WriterConfigSafetyResult{
			Safe:       true,
			RiskLevel:  "none",
			Categories: []string{},
			Reason:     "Empty configuration cleared.",
		}, nil
	}

	if len([]rune(trimmed.StyleInstructions)) > 2000 {
		return &models.WriterConfigSafetyResult{
			Safe:       false,
			RiskLevel:  "low",
			Categories: []string{"length_limit"},
			Reason:     "style_instructions exceeds maximum length of 2000 characters",
		}, nil
	}
	if len([]rune(trimmed.POVPreference)) > 200 {
		return &models.WriterConfigSafetyResult{
			Safe:       false,
			RiskLevel:  "low",
			Categories: []string{"length_limit"},
			Reason:     "pov_preference exceeds maximum length of 200 characters",
		}, nil
	}
	if len([]rune(trimmed.ToneNotes)) > 400 {
		return &models.WriterConfigSafetyResult{
			Safe:       false,
			RiskLevel:  "low",
			Categories: []string{"length_limit"},
			Reason:     "tone_notes exceeds maximum length of 400 characters",
		}, nil
	}
	if len([]rune(trimmed.AvoidNotes)) > 400 {
		return &models.WriterConfigSafetyResult{
			Safe:       false,
			RiskLevel:  "low",
			Categories: []string{"length_limit"},
			Reason:     "avoid_notes exceeds maximum length of 400 characters",
		}, nil
	}

	for _, field := range []string{trimmed.StyleInstructions, trimmed.POVPreference, trimmed.ToneNotes, trimmed.AvoidNotes} {
		if containsDangerousControlRune(field) {
			return &models.WriterConfigSafetyResult{
				Safe:       false,
				RiskLevel:  "high",
				Categories: []string{"control_characters"},
				Reason:     "Contains forbidden NUL or bidirectional override control characters.",
			}, nil
		}
	}

	mc, err := p.Store.GetModelConfig(models.ModelRolePromptGuard)
	if err != nil {
		return nil, fmt.Errorf("load prompt_guard model config: %w", err)
	}
	msgs := BuildWriterConfigGuardMessages(trimmed)
	raw, err := p.Client.ChatCompletion(ctx, *mc, msgs)
	if err != nil {
		return nil, fmt.Errorf("prompt safety validator failed: %w", err)
	}
	var res models.WriterConfigSafetyResult
	if err := json.Unmarshal([]byte(StripMarkdownCodeFence(raw)), &res); err != nil {
		return nil, fmt.Errorf("parse prompt_guard JSON: %w", err)
	}
	if res.Categories == nil {
		res.Categories = []string{}
	}
	return &res, nil
}

func containsDangerousControlRune(s string) bool {
	for _, r := range s {
		if r == 0 || (r >= 0x202A && r <= 0x202E) || (r >= 0x2066 && r <= 0x2069) {
			return true
		}
	}
	return false
}

func workFromDraft(d models.WorkDraft) models.Work {
	lang := "en"
	if strings.EqualFold(strings.TrimSpace(d.Language), "es") {
		lang = "es"
	}
	meta := map[string]string{}
	if notes := strings.TrimSpace(d.Notes); notes != "" {
		meta["notes"] = notes
	}
	return models.Work{
		Title:    strings.TrimSpace(d.Title),
		Genre:    strings.TrimSpace(d.Genre),
		Subgenre: strings.TrimSpace(d.Subgenre),
		Language: lang,
		Synopsis: strings.TrimSpace(d.Synopsis),
		Tags:     d.Tags,
		Metadata: meta,
	}
}

func (p *Pipeline) AutofillBibleEntity(ctx context.Context, workID, entityType, prompt string, existing json.RawMessage, mode string) (any, error) {
	work, err := p.Store.GetWorkByID(workID, true)
	if err != nil {
		return nil, err
	}
	chars, err := p.Store.ListCharacters(workID)
	if err != nil {
		return nil, err
	}
	objs, err := p.Store.ListStoryObjects(workID)
	if err != nil {
		return nil, err
	}
	locs, err := p.Store.ListLocations(workID)
	if err != nil {
		return nil, err
	}
	lore, err := p.Store.ListLoreEntries(workID)
	if err != nil {
		return nil, err
	}
	events, err := p.Store.ListStoryEvents(workID)
	if err != nil {
		return nil, err
	}
	return p.autofillBibleEntityWithContext(ctx, *work, chars, objs, locs, lore, events, entityType, prompt, existing, mode)
}

func (p *Pipeline) AutofillBibleEntityPreview(ctx context.Context, workDraft models.WorkDraft, entityType, prompt string, existing json.RawMessage, mode string) (any, error) {
	return p.autofillBibleEntityWithContext(ctx, workFromDraft(workDraft), nil, nil, nil, nil, nil, entityType, prompt, existing, mode)
}

func (p *Pipeline) autofillBibleEntityWithContext(
	ctx context.Context,
	work models.Work,
	chars []models.Character,
	objs []models.StoryObject,
	locs []models.Location,
	lore []models.LoreEntry,
	events []models.StoryEvent,
	entityType, prompt string,
	existing json.RawMessage,
	mode string,
) (any, error) {
	mc, err := p.Store.GetModelConfig(models.ModelRoleBibleAssistant)
	if err != nil {
		return nil, err
	}

	msgs, err := BuildBibleAutofillMessages(work, chars, objs, locs, lore, events, entityType, prompt, existing, mode)
	if err != nil {
		return nil, err
	}

	raw, err := p.Client.ChatCompletion(ctx, *mc, msgs)
	if err != nil {
		return nil, err
	}
	clean := StripMarkdownCodeFence(raw)

	validChars := make(map[string]bool, len(chars))
	for _, c := range chars {
		validChars[c.ID] = true
	}
	validLocs := make(map[string]bool, len(locs))
	for _, l := range locs {
		validLocs[l.ID] = true
	}
	validObjs := make(map[string]bool, len(objs))
	for _, o := range objs {
		validObjs[o.ID] = true
	}

	switch models.BibleEntityType(entityType) {
	case models.BibleEntityCharacter:
		var out models.BibleCharacterDraft
		if err := json.Unmarshal([]byte(clean), &out); err != nil {
			return nil, fmt.Errorf("parse bible character JSON: %w (raw: %s)", err, raw)
		}
		if out.Aliases == nil {
			out.Aliases = []string{}
		}
		switch strings.ToLower(strings.TrimSpace(out.Status)) {
		case "alive", "dead", "missing", "unknown":
			out.Status = strings.ToLower(strings.TrimSpace(out.Status))
		default:
			out.Status = "alive"
		}
		out.CurrentLocationID = sanitizeOptionalID(out.CurrentLocationID, validLocs)
		return out, nil

	case models.BibleEntityObject:
		var out models.BibleObjectDraft
		if err := json.Unmarshal([]byte(clean), &out); err != nil {
			return nil, fmt.Errorf("parse bible object JSON: %w (raw: %s)", err, raw)
		}
		if strings.TrimSpace(out.State) == "" {
			out.State = "intact"
		}
		if out.Properties == nil {
			out.Properties = map[string]string{}
		}
		out.OwnerCharacterID = sanitizeOptionalID(out.OwnerCharacterID, validChars)
		out.LocationID = sanitizeOptionalID(out.LocationID, validLocs)
		if out.OwnerCharacterID != nil {
			out.LocationID = nil
		}
		return out, nil

	case models.BibleEntityLocation:
		var out models.BibleLocationDraft
		if err := json.Unmarshal([]byte(clean), &out); err != nil {
			return nil, fmt.Errorf("parse bible location JSON: %w (raw: %s)", err, raw)
		}
		if strings.TrimSpace(out.State) == "" {
			out.State = "intact"
		}
		out.ParentLocationID = sanitizeOptionalID(out.ParentLocationID, validLocs)
		return out, nil

	case models.BibleEntityEvent:
		var out models.BibleEventDraft
		if err := json.Unmarshal([]byte(clean), &out); err != nil {
			return nil, fmt.Errorf("parse bible event JSON: %w (raw: %s)", err, raw)
		}
		out.LocationID = sanitizeOptionalID(out.LocationID, validLocs)
		out.CharacterIDs = filterValidIDs(out.CharacterIDs, validChars)
		out.ObjectIDs = filterValidIDs(out.ObjectIDs, validObjs)
		return out, nil

	case models.BibleEntityLore:
		var out models.BibleLoreDraft
		if err := json.Unmarshal([]byte(clean), &out); err != nil {
			return nil, fmt.Errorf("parse bible lore JSON: %w (raw: %s)", err, raw)
		}
		if strings.TrimSpace(out.Category) == "" {
			out.Category = "folklore"
		}
		out.RelatedLocationID = sanitizeOptionalID(out.RelatedLocationID, validLocs)
		return out, nil

	default:
		return nil, fmt.Errorf("unsupported entity_type: %s", entityType)
	}
}

func (p *Pipeline) AutofillWork(ctx context.Context, prompt string, existing json.RawMessage) (*models.WorkDraft, error) {
	mc, err := p.Store.GetModelConfig(models.ModelRoleBibleAssistant)
	if err != nil {
		return nil, err
	}
	msgs := BuildWorkAutofillMessages(prompt, existing)
	raw, err := p.Client.ChatCompletion(ctx, *mc, msgs)
	if err != nil {
		return nil, err
	}
	var out models.WorkDraft
	if err := json.Unmarshal([]byte(StripMarkdownCodeFence(raw)), &out); err != nil {
		return nil, fmt.Errorf("parse work autofill JSON: %w (raw: %s)", err, raw)
	}
	out.Title = strings.TrimSpace(out.Title)
	if out.Title == "" {
		words := strings.Fields(strings.TrimSpace(prompt))
		if len(words) > 6 {
			words = words[:6]
		}
		if len(words) > 0 {
			out.Title = strings.Join(words, " ")
		} else {
			out.Title = "Untitled Work"
		}
	}
	if out.Tags == nil {
		out.Tags = []string{}
	}
	if !strings.EqualFold(strings.TrimSpace(out.Language), "es") {
		out.Language = "en"
	} else {
		out.Language = "es"
	}
	return &out, nil
}

func (p *Pipeline) PlanBibleSeed(ctx context.Context, workID, prompt string, opts models.SeedOptions) (*models.SeedPlan, error) {
	work, err := p.Store.GetWorkByID(workID, true)
	if err != nil {
		return nil, err
	}
	chars, err := p.Store.ListCharacters(workID)
	if err != nil {
		return nil, err
	}
	objs, err := p.Store.ListStoryObjects(workID)
	if err != nil {
		return nil, err
	}
	locs, err := p.Store.ListLocations(workID)
	if err != nil {
		return nil, err
	}
	lore, err := p.Store.ListLoreEntries(workID)
	if err != nil {
		return nil, err
	}
	return p.planBibleSeedWithContext(ctx, *work, chars, objs, locs, lore, prompt, opts)
}

func (p *Pipeline) PlanBibleSeedPreview(ctx context.Context, workDraft models.WorkDraft, prompt string, opts models.SeedOptions) (*models.SeedPlan, error) {
	return p.planBibleSeedWithContext(ctx, workFromDraft(workDraft), nil, nil, nil, nil, prompt, opts)
}

func (p *Pipeline) planBibleSeedWithContext(
	ctx context.Context,
	work models.Work,
	chars []models.Character,
	objs []models.StoryObject,
	locs []models.Location,
	lore []models.LoreEntry,
	prompt string,
	opts models.SeedOptions,
) (*models.SeedPlan, error) {
	mc, err := p.Store.GetModelConfig(models.ModelRoleBibleAssistant)
	if err != nil {
		return nil, err
	}
	msgs := BuildSeedPlanMessages(work, chars, objs, locs, lore, prompt, opts)
	raw, err := p.Client.ChatCompletion(ctx, *mc, msgs)
	if err != nil {
		return nil, err
	}
	var out models.SeedPlan
	if err := json.Unmarshal([]byte(StripMarkdownCodeFence(raw)), &out); err != nil {
		return nil, fmt.Errorf("parse bible seed JSON: %w (raw: %s)", err, raw)
	}
	if out.Locations == nil {
		out.Locations = []models.SeedItem{}
	}
	if out.Characters == nil {
		out.Characters = []models.SeedItem{}
	}
	if out.Objects == nil {
		out.Objects = []models.SeedItem{}
	}
	if out.Lore == nil {
		out.Lore = []models.SeedItem{}
	}
	return &out, nil
}

func (p *Pipeline) GenerateWorkCover(ctx context.Context, workID string, in models.CoverGenerationInput) (*models.Work, string, error) {
	work, err := p.Store.GetWorkByID(workID, true)
	if err != nil {
		return nil, "", err
	}
	allChars, err := p.Store.ListCharacters(workID)
	if err != nil {
		return nil, "", err
	}
	allLocs, err := p.Store.ListLocations(workID)
	if err != nil {
		return nil, "", err
	}
	allObjs, err := p.Store.ListStoryObjects(workID)
	if err != nil {
		return nil, "", err
	}
	allLore, err := p.Store.ListLoreEntries(workID)
	if err != nil {
		return nil, "", err
	}

	chars := filterSelected(allChars, in.CharacterIDs, func(c models.Character) string { return c.ID })
	locs := filterSelected(allLocs, in.LocationIDs, func(l models.Location) string { return l.ID })
	objs := filterSelected(allObjs, in.ObjectIDs, func(o models.StoryObject) string { return o.ID })
	lore := filterSelected(allLore, in.LoreIDs, func(le models.LoreEntry) string { return le.ID })

	prompt := BuildCoverImagePrompt(*work, chars, locs, objs, lore, in)

	mc, err := p.Store.GetModelConfig(models.ModelRoleCoverGenerator)
	if err != nil {
		return nil, "", err
	}
	img, err := p.Client.GenerateImage(ctx, *mc, prompt)
	if err != nil {
		return nil, "", err
	}
	updated, err := p.Store.SetWorkCover(workID, img)
	if err != nil {
		return nil, "", err
	}
	return updated, prompt, nil
}

func filterSelected[T any](items []T, ids []string, getID func(T) string) []T {
	if len(ids) == 0 {
		return nil
	}
	set := make(map[string]bool, len(ids))
	for _, id := range ids {
		set[id] = true
	}
	out := make([]T, 0, len(ids))
	for _, it := range items {
		if set[getID(it)] {
			out = append(out, it)
		}
	}
	return out
}

func sanitizeOptionalID(id *string, valid map[string]bool) *string {
	if id == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*id)
	if trimmed == "" || !valid[trimmed] {
		return nil
	}
	return &trimmed
}

func filterValidIDs(ids []string, valid map[string]bool) []string {
	out := make([]string, 0, len(ids))
	seen := make(map[string]bool, len(ids))
	for _, id := range ids {
		trimmed := strings.TrimSpace(id)
		if trimmed != "" && valid[trimmed] && !seen[trimmed] {
			seen[trimmed] = true
			out = append(out, trimmed)
		}
	}
	return out
}

func (p *Pipeline) IndexChapterEmbedding(ctx context.Context, workID, chapterID, title, summary string) {
	if strings.TrimSpace(summary) == "" {
		return
	}
	embCfg, err := p.Store.GetModelConfig(models.ModelRoleEmbeddings)
	if err != nil || embCfg.ModelID == "" {
		return
	}
	text := title + "\n" + summary
	vec, err := p.Client.Embed(ctx, *embCfg, text)
	if err != nil {
		return
	}
	_ = p.Store.UpsertEmbedding(workID, "chapter_summary", chapterID, text, embCfg.ModelID, vec)
}

func mergeEntityValidations(det, llmVals []models.EntityValidation) []models.EntityValidation {
	byKey := make(map[string]models.EntityValidation, len(det))
	order := make([]string, 0, len(det)+len(llmVals))
	for _, d := range det {
		k := d.EntityType + ":" + d.EntityID
		byKey[k] = d
		order = append(order, k)
	}
	for _, lv := range llmVals {
		k := lv.EntityType + ":" + lv.EntityID
		if existing, ok := byKey[k]; ok {
			existing.Valid = existing.Valid && lv.Valid
			existing.AppearsIn = existing.AppearsIn || lv.AppearsIn
			if lv.Notes != "" {
				existing.Notes = existing.Notes + " | LLM: " + lv.Notes
			}
			byKey[k] = existing
		} else {
			byKey[k] = lv
			order = append(order, k)
		}
	}
	out := make([]models.EntityValidation, 0, len(order))
	for _, k := range order {
		out = append(out, byKey[k])
	}
	return out
}
