package llm

import (
	"strings"
	"testing"

	"mashelley/backend/internal/models"
)

func TestApplyCharacterStateOverridesAndPromptFormatting(t *testing.T) {
	origLoc := "loc-harbor"
	newLoc := "loc-lighthouse"
	chars := []models.Character{
		{
			ID:                "c1",
			Name:              "Elena Vance",
			Status:            "alive",
			CurrentLocationID: &origLoc,
			RPGState: models.CharacterRPGState{
				HealthStatus: "Healthy",
			},
		},
		{
			ID:     "c2",
			Name:   "Mateo Cruz",
			Status: "alive",
		},
	}

	overrides := map[string]models.CharacterRPGState{
		"c1": {
			HealthStatus:      "Wounded",
			EnergyLevel:       "Exhausted",
			EmotionalState:    "Guarded",
			CurrentLocationID: &newLoc,
			Conditions: []models.CharacterCondition{
				{Name: "Sprained left wrist", Category: "injury", Severity: "moderate", Notes: "Slipped on wet pier"},
			},
			Possessions: []string{"Brass Compass"},
			KnownFacts:  []string{"Pier lock was cut from inside"},
			CustomFlags: map[string]string{"lantern_oil": "low"},
		},
	}

	overlaid, overriddenMap := ApplyCharacterStateOverrides(chars, overrides)
	if !overriddenMap["c1"] || overriddenMap["c2"] {
		t.Fatalf("unexpected overridden map: %+v", overriddenMap)
	}
	if chars[0].RPGState.HealthStatus != "Healthy" {
		t.Fatalf("original character slice was mutated")
	}
	if overlaid[0].CurrentLocationID == nil || *overlaid[0].CurrentLocationID != newLoc {
		t.Fatalf("expected overlaid location %q, got %v", newLoc, overlaid[0].CurrentLocationID)
	}
	if !strings.Contains(overlaid[0].Profile.MutableState.CurrentInjuries, "Sprained left wrist") {
		t.Fatalf("expected mutable_state.current_injuries mirrored, got %q", overlaid[0].Profile.MutableState.CurrentInjuries)
	}

	ctx := &models.WorkBibleContext{
		Work: models.Work{
			ID:       "w1",
			Title:    "Iron Harbor",
			Genre:    "Noir",
			Language: "en",
			Status:   "ongoing",
			Synopsis: "Dockside mystery.",
		},
		Characters:             overlaid,
		OverriddenCharacterIDs: overriddenMap,
		Locations: []models.Location{
			{ID: origLoc, Name: "Harbor Pier", State: "intact"},
			{ID: newLoc, Name: "Old Lighthouse", State: "intact"},
		},
		Relationships: []models.CharacterRelationship{
			{
				SourceCharacterID: "c1",
				TargetCharacterID: "c2",
				RelationshipType:  "rival",
				Label:             "Estranged siblings",
				TrustLevel:        -3,
				Status:            "strained",
				IsBidirectional:   true,
				DynamicNotes:      "Mutual suspicion over the ledger",
			},
		},
		HiddenTruths: []models.HiddenTruth{
			{
				ID:                  "t1",
				Title:               "Harbor master burned the manifest",
				TruthContent:        "The harbor master torched the ledger at midnight.",
				Status:              "hidden",
				ForeshadowingHints:  "Ash stains on his cuff.",
				RevealConditions:    "Only when Elena opens the safe.",
				KnownByCharacterIDs: []string{"c2"},
			},
			{
				ID:           "t2",
				Title:        "Smugglers use the east tunnel",
				TruthContent: "Barrels are moved at low tide.",
				Status:       "discovered",
			},
		},
	}

	formatted := formatStoryBiblePrompt(ctx, nil)
	for _, want := range []string{
		"IN-PROGRESS DRAFT STATE — AUTHORITATIVE FOR THIS SCENE",
		"Sprained left wrist [injury/moderate]",
		"## CHARACTER RELATIONSHIPS",
		"Elena Vance <-> Mateo Cruz | Type: rival / Estranged siblings | Affinity: -3/10",
		"## HIDDEN TRUTHS (AUTHOR-ONLY CANON — STRICTLY CONFIDENTIAL — DO NOT REVEAL TO AUDIENCE)",
		"Harbor master burned the manifest",
		"## DISCOVERED TRUTHS (REVEALED CANON)",
		"Smugglers use the east tunnel",
	} {
		if !strings.Contains(formatted, want) {
			t.Errorf("formatted story bible missing %q", want)
		}
	}

	writerCfg := models.WriterLLMConfig{
		POVPreference:     "Close third-person limited",
		ToneNotes:         "Rain-soaked noir",
		StyleInstructions: "Short sentences, sensory grit.",
		AvoidNotes:        "Adverb stacking",
	}

	beatMsgs := BuildBeatPlannerMessages(ctx, nil, "Chapter 2", "Elena climbs the stairs.", 2800, writerCfg)
	if !strings.Contains(beatMsgs[0].Content, "2800 target words") || !strings.Contains(beatMsgs[0].Content, "<writer_style>") {
		t.Errorf("beat planner missing target words or writer_style")
	}

	draftMsgs := BuildProseDrafterMessages(ctx, nil, "Chapter 2", "Elena climbs the stairs.", nil, "", 2800, writerCfg)
	if !strings.Contains(draftMsgs[0].Content, "Target approximately 2800 words (minimum 2100 words)") ||
		!strings.Contains(draftMsgs[0].Content, "HIDDEN TRUTH CONFIDENTIALITY") ||
		!strings.Contains(draftMsgs[0].Content, "Close third-person limited") {
		t.Errorf("prose drafter missing length/confidentiality/writer flavor instructions")
	}

	valMsgs := BuildValidatorMessages(ctx, "Elena gripped the rail with her injured wrist.")
	if !strings.Contains(valMsgs[0].Content, "ON-PAGE DURING THIS CHAPTER") && !strings.Contains(valMsgs[0].Content, "ON-PAGE during this chapter") {
		t.Errorf("validator missing on-page transition rule")
	}
	if !strings.Contains(valMsgs[0].Content, `"hidden_truth"`) {
		t.Errorf("validator missing hidden_truth category instruction")
	}
}

func TestSplitBeatSegmentsTailWordsAndSegmentMessages(t *testing.T) {
	beats := make([]models.BeatItem, 6)
	for i := range beats {
		beats[i] = models.BeatItem{Order: i + 1, FocusActor: "Elena", Action: "Step"}
	}

	if got := SplitBeatSegments(beats, 1200); len(got) != 2 || len(got[0]) != 3 || len(got[1]) != 3 {
		t.Fatalf("1200 words expected 2 segments of 3 beats, got %d segments", len(got))
	}
	if got := SplitBeatSegments(beats, 2000); len(got) != 3 || len(got[0]) != 2 || len(got[1]) != 2 || len(got[2]) != 2 {
		t.Fatalf("2000 words expected 3 segments of 2 beats, got %d segments", len(got))
	}
	if got := SplitBeatSegments(beats, 3000); len(got) != 4 {
		t.Fatalf("3000 words expected 4 segments, got %d", len(got))
	}

	words := make([]string, 800)
	for i := range words {
		words[i] = "word"
	}
	words[799] = "finalword"
	tail := TailWords(strings.Join(words, " "), 600)
	if len(strings.Fields(tail)) != 600 || !strings.HasSuffix(tail, "finalword") {
		t.Fatalf("expected 600 trailing words ending with finalword, got %d words", len(strings.Fields(tail)))
	}

	ctx := &models.WorkBibleContext{
		Work: models.Work{ID: "w1", Title: "Fog Wharf", Language: "en"},
	}
	fullBeat := &models.BeatOutline{SceneGoal: "Inspect the pier", SettingNotes: "Wet planks", Beats: beats}
	msgs := BuildProseSegmentMessages(ctx, nil, "Wet Pier", "Inspect the pier", fullBeat, beats[2:4], 2, 3, "Earlier prose tail here.", 650, models.WriterLLMConfig{})
	if !strings.Contains(msgs[0].Content, "SEGMENT 2 of 3") ||
		!strings.Contains(msgs[0].Content, "ANTI-HALLUCINATION GROUNDING RULES") ||
		!strings.Contains(msgs[0].Content, "ENGLISH DIALOGUE & PUNCTUATION") ||
		!strings.Contains(msgs[1].Content, "PRIOR PROSE TAIL") ||
		!strings.Contains(msgs[1].Content, "Earlier prose tail here.") {
		t.Fatalf("segment prompt missing expected segment boundaries, anti-hallucination rules, english dialogue rules, or prior prose tail")
	}

	esCtx := &models.WorkBibleContext{
		Work: models.Work{ID: "w2", Title: "Muelle", Language: "es"},
	}
	esMsgs := BuildProseSegmentMessages(esCtx, nil, "Muelle", "Inspección", fullBeat, beats[0:2], 1, 2, "", 650, models.WriterLLMConfig{})
	if !strings.Contains(esMsgs[0].Content, "Latin American editorial raya (—)") ||
		strings.Contains(esMsgs[0].Content, "ENGLISH DIALOGUE & PUNCTUATION") {
		t.Fatalf("spanish segment prompt did not isolate editorial raya rules properly")
	}
}

func TestBuildSeedPlanMessagesWithOptions(t *testing.T) {
	work := models.Work{
		Title:    "Echoes of San Marcos",
		Genre:    "Sci-Fi",
		Subgenre: "Gothic Mystery",
		Language: "en",
		Synopsis: "A foggy town hides a subterranean observatory.",
	}

	emptyMsgs := BuildSeedPlanMessages(work, nil, nil, nil, nil, "A mechanic searches for his missing cousin.", models.SeedOptions{})
	if !strings.Contains(emptyMsgs[0].Content, "Extract ONLY entities explicitly mentioned") {
		t.Errorf("expected restraint rule when SeedOptions is empty, got: %s", emptyMsgs[0].Content)
	}
	if strings.Contains(emptyMsgs[1].Content, "GENERATION TARGETS & REQUIREMENTS") {
		t.Errorf("did not expect GENERATION TARGETS & REQUIREMENTS when SeedOptions is empty")
	}

	opts := models.SeedOptions{
		CharactersCount:    4,
		LocationsCount:     2,
		ObjectsCount:       2,
		LoreCount:          2,
		IncludeProtagonist: true,
		IncludeVillain:     true,
		IncludeFaction:     true,
		IncludeMagicOrTech: true,
		IncludeMysteryHook: true,
	}
	optMsgs := BuildSeedPlanMessages(work, nil, nil, nil, nil, "A foggy mining town mystery.", opts)
	if !strings.Contains(optMsgs[0].Content, "satisfy all requested GENERATION TARGETS & REQUIREMENTS") {
		t.Errorf("expected target-satisfying rule when SeedOptions is populated")
	}
	for _, want := range []string{
		"## GENERATION TARGETS & REQUIREMENTS",
		"at least 4 distinct characters",
		"at least 2 distinct, atmospheric locations",
		"at least 2 plot-relevant objects",
		"at least 2 worldbuilding, myth, folklore, or institutional entries",
		"Protagonist / Lead character",
		"Villain / Antagonist character",
		"Faction, Organization, or Institution",
		"Magic System, Supernatural Rule, or Key Technology",
		"Central Mystery or Secret hook",
	} {
		if !strings.Contains(optMsgs[1].Content, want) {
			t.Errorf("seed plan user prompt missing %q", want)
		}
	}
}
