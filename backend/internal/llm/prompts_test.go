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
