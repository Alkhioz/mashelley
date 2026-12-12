package llm

import (
	"encoding/json"
	"strings"
	"testing"

	"mashelley/backend/internal/models"
)

func strPtr(s string) *string { return &s }

func TestMatchRelevantBibleEntities(t *testing.T) {
	chars := []models.Character{
		{
			ID:                "c-jesus",
			Name:              "Jesús Morales",
			Aliases:           []string{"Chucho"},
			RoleInStory:       "Protagonist",
			Status:            "alive",
			CurrentLocationID: strPtr("l-town"),
			Profile: func() models.CharacterProfile {
				var p models.CharacterProfile
				p.Identity.Age = "27"
				p.Identity.Occupation = "Mechanic"
				p.Identity.Appearance = "Short black hair, oil-stained jacket"
				return p
			}(),
		},
		{
			ID:          "c-other",
			Name:        "Elena Vance",
			Aliases:     []string{"La Doctora"},
			RoleInStory: "Ally",
			Status:      "alive",
		},
	}

	locs := []models.Location{
		{
			ID:               "l-town",
			Name:             "San Marcos",
			Description:      "Quiet mountain town shrouded in mist.",
			ParentLocationID: strPtr("l-valley"),
			State:            "intact",
		},
		{
			ID:          "l-valley",
			Name:        "Sierra Verde",
			Description: "High-altitude valley surrounding the town.",
			State:       "intact",
		},
		{
			ID:          "l-bakery",
			Name:        "Old Town Bakery",
			Description: "Closed bakery on the east corner.",
			State:       "intact",
		},
	}

	objs := []models.StoryObject{
		{
			ID:               "o-radio",
			Name:             "Silver Locket",
			Description:      "Tarnished silver locket with a scratched initial.",
			OwnerCharacterID: strPtr("c-other"),
			State:            "intact",
		},
		{
			ID:          "o-ledger",
			Name:        "Harbor Ledger",
			Description: "Water-damaged shipping logbook.",
			State:       "intact",
		},
	}

	events := []models.StoryEvent{
		{
			ID:            "e1",
			SequenceOrder: 1,
			Title:         "Harbor Inspection",
			Description:   "Elena checked the cargo manifest.",
			CharacterIDs:  []string{"c-other"},
		},
		{
			ID:            "e2",
			SequenceOrder: 2,
			Title:         "Festival Disappearance",
			Description:   "Jesús noticed his cousin had stopped replying.",
			LocationID:    strPtr("l-town"),
			CharacterIDs:  []string{"c-jesus"},
		},
	}

	lore := []models.LoreEntry{
		{
			ID:                "lore-fog",
			Name:              "The Fog Choir",
			Category:          "folklore",
			Summary:           "Voices heard in the mist before a resident is forgotten.",
			RulesAndLimits:    "Only heard at dusk near San Marcos.",
			RelatedLocationID: strPtr("l-town"),
		},
		{
			ID:       "lore-sea",
			Name:     "Sea Serpent Pact",
			Category: "myth",
			Summary:  "Ancient maritime legend.",
		},
	}

	t.Run("accent-insensitive character match and 1-hop location & lore expansion without stopword false positives", func(t *testing.T) {
		prompt := "Jesus' cousin she is 25 years, when younger they used to play a lot. Now she is missing and everyone in the town seems to forget about her existence, working as a nurse"
		matched := MatchRelevantBibleEntities(prompt, nil, chars, objs, locs, lore, events)

		if len(matched.Characters) != 1 || matched.Characters[0].ID != "c-jesus" {
			t.Fatalf("expected only c-jesus matched, got %+v", matched.Characters)
		}
		// 1-hop expansion: c-jesus -> l-town -> l-valley; l-bakery must NOT match stopword "town"
		if len(matched.Locations) != 2 || matched.Locations[0].ID != "l-town" || matched.Locations[1].ID != "l-valley" {
			t.Fatalf("expected l-town and parent l-valley via 1-hop expansion, got %+v", matched.Locations)
		}
		if len(matched.Objects) != 0 {
			t.Fatalf("expected 0 matched objects, got %+v", matched.Objects)
		}
		// 1-hop expansion from matched location l-town pulls in lore-fog
		if len(matched.Lore) != 1 || matched.Lore[0].ID != "lore-fog" {
			t.Fatalf("expected lore-fog matched via l-town, got %+v", matched.Lore)
		}
	})

	t.Run("alias, object, lore name, and 1-hop owner expansion", func(t *testing.T) {
		prompt := "Chucho found the Silver Locket near the Old Town Bakery and heard the Sea Serpent Pact"
		matched := MatchRelevantBibleEntities(prompt, nil, chars, objs, locs, lore, events)

		if len(matched.Characters) != 2 {
			t.Fatalf("expected c-jesus (via alias) and c-other (via object owner), got %+v", matched.Characters)
		}
		if len(matched.Objects) != 1 || matched.Objects[0].ID != "o-radio" {
			t.Fatalf("expected only o-radio matched, got %+v", matched.Objects)
		}
		foundBakery := false
		for _, l := range matched.Locations {
			if l.ID == "l-bakery" {
				foundBakery = true
			}
		}
		if !foundBakery {
			t.Fatalf("expected l-bakery matched, got %+v", matched.Locations)
		}
		foundSea := false
		for _, le := range matched.Lore {
			if le.ID == "lore-sea" {
				foundSea = true
			}
		}
		if !foundSea {
			t.Fatalf("expected lore-sea matched by name, got %+v", matched.Lore)
		}
	})

	t.Run("SummarizeLore and SummarizeObject placement labels", func(t *testing.T) {
		locNames := map[string]string{"l-town": "San Marcos"}
		charNames := map[string]string{"c-other": "Elena Vance"}

		loreSum := SummarizeLore(lore[0], locNames)
		if !strings.Contains(loreSum, "Name: The Fog Choir") || !strings.Contains(loreSum, "Location: San Marcos (l-town)") {
			t.Errorf("unexpected lore summary: %s", loreSum)
		}
		invSum := SummarizeObject(objs[0], charNames, locNames)
		if !strings.Contains(invSum, "Inventory of: Elena Vance (c-other)") {
			t.Errorf("unexpected inventory object summary: %s", invSum)
		}
		unassignedSum := SummarizeObject(objs[1], charNames, locNames)
		if !strings.Contains(unassignedSum, "Placement: unassigned") {
			t.Errorf("unexpected unassigned object summary: %s", unassignedSum)
		}
	})
}

func TestBuildBibleAutofillMessagesModesAndSummaries(t *testing.T) {
	work := models.Work{
		Title:    "Niebla",
		Genre:    "Mystery",
		Subgenre: "Small Town",
		Language: "en",
		Synopsis: "People vanish from memory.",
	}
	chars := []models.Character{
		{
			ID:                "c-jesus",
			Name:              "Jesús Morales",
			RoleInStory:       "Protagonist",
			Status:            "alive",
			CurrentLocationID: strPtr("l-town"),
			Profile: func() models.CharacterProfile {
				var p models.CharacterProfile
				p.Identity.Age = "27"
				p.Identity.Occupation = "Mechanic"
				return p
			}(),
		},
		{
			ID:          "c-mayor",
			Name:        "Mayor Ortega",
			RoleInStory: "Antagonist",
			Status:      "alive",
		},
	}
	locs := []models.Location{
		{ID: "l-town", Name: "San Marcos", Description: "Foggy town.", State: "intact"},
	}

	prompt := "Jesus' cousin she is 25 years, missing nurse with long brown hair and blue eyes."

	t.Run("create mode includes anti-duplication, restraint, matched summary, and ID index", func(t *testing.T) {
		msgs, err := BuildBibleAutofillMessages(work, chars, nil, locs, nil, nil, "character", prompt, nil, "create")
		if err != nil {
			t.Fatalf("BuildBibleAutofillMessages failed: %v", err)
		}
		if len(msgs) != 2 {
			t.Fatalf("expected 2 messages, got %d", len(msgs))
		}
		sys := msgs[0].Content
		usr := msgs[1].Content

		for _, want := range []string{
			"BRAND-NEW character",
			"FOR REFERENCE ONLY",
			"NEVER a copy or duplicate",
			"Leave any schema field not supported by the user's notes as \"\"",
		} {
			if !strings.Contains(sys, want) {
				t.Errorf("system prompt missing %q", want)
			}
		}

		if !strings.Contains(usr, "## MATCHED EXISTING ENTITIES (REFERENCE ONLY — DO NOT DUPLICATE)") {
			t.Errorf("user prompt missing matched entities header")
		}
		if !strings.Contains(usr, "Name: Jesús Morales") || !strings.Contains(usr, "occupation=Mechanic") {
			t.Errorf("user prompt missing concise summary for Jesús Morales:\n%s", usr)
		}
		if !strings.Contains(usr, "## OTHER REGISTERED ENTITIES (ID INDEX ONLY — DO NOT DUPLICATE)") {
			t.Errorf("user prompt missing other registered entities section")
		}
		if !strings.Contains(usr, "- ID: c-mayor | Name: Mayor Ortega") {
			t.Errorf("user prompt missing c-mayor in ID index:\n%s", usr)
		}
		if !strings.Contains(usr, "Mode: CREATE NEW CHARACTER") {
			t.Errorf("user prompt missing CREATE NEW CHARACTER target task:\n%s", usr)
		}
	})

	t.Run("edit mode preserves edit instructions", func(t *testing.T) {
		existing := json.RawMessage(`{"name":"Valeria Morales","status":"missing"}`)
		msgs, err := BuildBibleAutofillMessages(work, chars, nil, locs, nil, nil, "character", "Update her appearance to short hair.", existing, "edit")
		if err != nil {
			t.Fatalf("BuildBibleAutofillMessages failed: %v", err)
		}
		if !strings.Contains(msgs[0].Content, "MODE — EDIT EXISTING CHARACTER") {
			t.Errorf("expected edit mode header in system prompt")
		}
		if !strings.Contains(msgs[1].Content, "Mode: EDIT EXISTING CHARACTER") {
			t.Errorf("expected edit mode target task in user prompt")
		}
		if !strings.Contains(msgs[1].Content, "## EXISTING FORM DATA") {
			t.Errorf("expected EXISTING FORM DATA in user prompt")
		}
	})
}
