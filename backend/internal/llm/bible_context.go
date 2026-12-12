package llm

import (
	"encoding/json"
	"fmt"
	"strings"
	"unicode"

	"mashelley/backend/internal/models"
)

// MatchedBibleContext holds registered Story Bible entities relevant to a Quick Fill prompt.
type MatchedBibleContext struct {
	Characters []models.Character
	Locations  []models.Location
	Objects    []models.StoryObject
	Lore       []models.LoreEntry
	Events     []models.StoryEvent
}

var searchStopwords = map[string]bool{
	"the": true, "and": true, "for": true, "with": true, "from": true,
	"that": true, "this": true, "house": true, "room": true, "town": true,
	"city": true, "old": true, "new": true, "los": true, "las": true,
	"del": true, "una": true, "uno": true, "con": true, "por": true,
	"para": true, "casa": true, "pueblo": true, "ciudad": true,
	"viejo": true, "vieja": true, "san": true, "santa": true,
	"don": true, "dona": true, "dra": true, "mrs": true, "miss": true,
}

func foldLatinDiacritic(r rune) rune {
	switch r {
	case 'á', 'à', 'ä', 'â', 'ã', 'å':
		return 'a'
	case 'é', 'è', 'ë', 'ê':
		return 'e'
	case 'í', 'ì', 'ï', 'î':
		return 'i'
	case 'ó', 'ò', 'ö', 'ô', 'õ':
		return 'o'
	case 'ú', 'ù', 'ü', 'û':
		return 'u'
	case 'ñ':
		return 'n'
	case 'ç':
		return 'c'
	case 'ý', 'ÿ':
		return 'y'
	default:
		return r
	}
}

func normalizeCore(s string) string {
	lower := strings.ToLower(s)
	var b strings.Builder
	b.Grow(len(lower))
	for _, r := range lower {
		b.WriteRune(foldLatinDiacritic(r))
	}
	folded := b.String()
	// Strip possessive suffixes before turning punctuation into spaces so "Jesus's" -> "jesus".
	folded = strings.ReplaceAll(folded, "'s", " ")
	folded = strings.ReplaceAll(folded, "’s", " ")

	var clean strings.Builder
	clean.Grow(len(folded))
	prevSpace := true
	for _, r := range folded {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			clean.WriteRune(r)
			prevSpace = false
		} else if !prevSpace {
			clean.WriteByte(' ')
			prevSpace = true
		}
	}
	return strings.TrimSpace(clean.String())
}

// normalizeSearchText lowercases, folds Latin diacritics, strips possessives/punctuation,
// and pads with spaces for whole-phrase boundary matching.
func normalizeSearchText(s string) string {
	core := normalizeCore(s)
	if core == "" {
		return ""
	}
	return " " + core + " "
}

func containsWholePhrase(paddedText, phrase string) bool {
	if paddedText == "" {
		return false
	}
	norm := normalizeCore(phrase)
	if norm == "" {
		return false
	}
	return strings.Contains(paddedText, " "+norm+" ")
}

func distinctiveTokens(s string, minLen int) []string {
	core := normalizeCore(s)
	if core == "" {
		return nil
	}
	fields := strings.Fields(core)
	out := make([]string, 0, len(fields))
	for _, tok := range fields {
		if len([]rune(tok)) < minLen || searchStopwords[tok] {
			continue
		}
		out = append(out, tok)
	}
	return out
}

func containsDistinctiveToken(paddedText, name string, minLen int) bool {
	for _, tok := range distinctiveTokens(name, minLen) {
		if strings.Contains(paddedText, " "+tok+" ") {
			return true
		}
	}
	return false
}

// MatchRelevantBibleEntities deterministically finds registered entities referenced by the
// prompt or existing form data, expands 1-hop relations, and selects relevant timeline events.
func MatchRelevantBibleEntities(
	prompt string,
	existing json.RawMessage,
	chars []models.Character,
	objs []models.StoryObject,
	locs []models.Location,
	lore []models.LoreEntry,
	events []models.StoryEvent,
) MatchedBibleContext {
	rawExisting := string(existing)
	searchText := normalizeSearchText(prompt + " " + rawExisting)

	matchedCharIDs := make(map[string]bool)
	matchedLocIDs := make(map[string]bool)
	matchedObjIDs := make(map[string]bool)
	matchedLoreIDs := make(map[string]bool)

	for _, c := range chars {
		if c.ID != "" && strings.Contains(rawExisting, c.ID) {
			matchedCharIDs[c.ID] = true
			continue
		}
		if containsWholePhrase(searchText, c.Name) || containsDistinctiveToken(searchText, c.Name, 3) {
			matchedCharIDs[c.ID] = true
			continue
		}
		for _, alias := range c.Aliases {
			if containsWholePhrase(searchText, alias) {
				matchedCharIDs[c.ID] = true
				break
			}
		}
	}

	for _, l := range locs {
		if l.ID != "" && strings.Contains(rawExisting, l.ID) {
			matchedLocIDs[l.ID] = true
			continue
		}
		if containsWholePhrase(searchText, l.Name) || containsDistinctiveToken(searchText, l.Name, 4) {
			matchedLocIDs[l.ID] = true
		}
	}

	for _, o := range objs {
		if o.ID != "" && strings.Contains(rawExisting, o.ID) {
			matchedObjIDs[o.ID] = true
			continue
		}
		if containsWholePhrase(searchText, o.Name) || containsDistinctiveToken(searchText, o.Name, 4) {
			matchedObjIDs[o.ID] = true
		}
	}

	for _, le := range lore {
		if le.ID != "" && strings.Contains(rawExisting, le.ID) {
			matchedLoreIDs[le.ID] = true
			continue
		}
		if containsWholePhrase(searchText, le.Name) || containsDistinctiveToken(searchText, le.Name, 4) {
			matchedLoreIDs[le.ID] = true
		}
	}

	// 1-hop deterministic expansion from directly matched entities.
	charExpandLocs := make([]string, 0)
	for _, c := range chars {
		if matchedCharIDs[c.ID] && c.CurrentLocationID != nil && *c.CurrentLocationID != "" {
			charExpandLocs = append(charExpandLocs, *c.CurrentLocationID)
		}
	}
	objExpandChars := make([]string, 0)
	objExpandLocs := make([]string, 0)
	for _, o := range objs {
		if !matchedObjIDs[o.ID] {
			continue
		}
		if o.OwnerCharacterID != nil && *o.OwnerCharacterID != "" {
			objExpandChars = append(objExpandChars, *o.OwnerCharacterID)
		}
		if o.LocationID != nil && *o.LocationID != "" {
			objExpandLocs = append(objExpandLocs, *o.LocationID)
		}
	}
	loreExpandLocs := make([]string, 0)
	for _, le := range lore {
		if matchedLoreIDs[le.ID] && le.RelatedLocationID != nil && *le.RelatedLocationID != "" {
			loreExpandLocs = append(loreExpandLocs, *le.RelatedLocationID)
		}
	}

	for _, id := range objExpandChars {
		matchedCharIDs[id] = true
	}
	for _, id := range charExpandLocs {
		matchedLocIDs[id] = true
	}
	for _, id := range objExpandLocs {
		matchedLocIDs[id] = true
	}
	for _, id := range loreExpandLocs {
		matchedLocIDs[id] = true
	}

	locExpandParents := make([]string, 0)
	for _, l := range locs {
		if matchedLocIDs[l.ID] && l.ParentLocationID != nil && *l.ParentLocationID != "" {
			locExpandParents = append(locExpandParents, *l.ParentLocationID)
		}
	}
	for _, id := range locExpandParents {
		matchedLocIDs[id] = true
	}

	// Also include lore tied to any matched location.
	for _, le := range lore {
		if le.RelatedLocationID != nil && matchedLocIDs[*le.RelatedLocationID] {
			matchedLoreIDs[le.ID] = true
		}
	}

	out := MatchedBibleContext{
		Characters: make([]models.Character, 0),
		Locations:  make([]models.Location, 0),
		Objects:    make([]models.StoryObject, 0),
		Lore:       make([]models.LoreEntry, 0),
		Events:     make([]models.StoryEvent, 0),
	}

	for _, c := range chars {
		if matchedCharIDs[c.ID] {
			out.Characters = append(out.Characters, c)
		}
	}
	for _, l := range locs {
		if matchedLocIDs[l.ID] {
			out.Locations = append(out.Locations, l)
		}
	}
	for _, o := range objs {
		if matchedObjIDs[o.ID] {
			out.Objects = append(out.Objects, o)
		}
	}
	for _, le := range lore {
		if matchedLoreIDs[le.ID] {
			out.Lore = append(out.Lore, le)
		}
	}

	// Relevant events: match entity IDs or prompt tokens, then fill up to 8 with most recent events.
	promptTokens := distinctiveTokens(prompt, 4)
	selectedEvents := make([]bool, len(events))
	matchedCount := 0
	for i, ev := range events {
		matched := false
		if ev.LocationID != nil && matchedLocIDs[*ev.LocationID] {
			matched = true
		}
		if !matched {
			for _, cid := range ev.CharacterIDs {
				if matchedCharIDs[cid] {
					matched = true
					break
				}
			}
		}
		if !matched {
			for _, oid := range ev.ObjectIDs {
				if matchedObjIDs[oid] {
					matched = true
					break
				}
			}
		}
		if !matched && len(promptTokens) > 0 {
			evText := normalizeSearchText(ev.Title + " " + ev.Description)
			for _, tok := range promptTokens {
				if strings.Contains(evText, " "+tok+" ") {
					matched = true
					break
				}
			}
		}
		if matched {
			selectedEvents[i] = true
			matchedCount++
		}
	}

	const maxEvents = 8
	if matchedCount < maxEvents {
		for i := len(events) - 1; i >= 0 && matchedCount < maxEvents; i-- {
			if !selectedEvents[i] {
				selectedEvents[i] = true
				matchedCount++
			}
		}
	}
	for i, ev := range events {
		if selectedEvents[i] {
			out.Events = append(out.Events, ev)
		}
	}

	return out
}

func truncateSummary(s string, maxRunes int) string {
	trimmed := strings.Join(strings.Fields(strings.TrimSpace(s)), " ")
	if trimmed == "" || maxRunes <= 0 {
		return ""
	}
	runes := []rune(trimmed)
	if len(runes) <= maxRunes {
		return trimmed
	}
	if maxRunes <= 3 {
		return string(runes[:maxRunes])
	}
	return strings.TrimSpace(string(runes[:maxRunes-1])) + "…"
}

// SummarizeCharacter returns a concise, deterministic single-line summary of a character.
func SummarizeCharacter(c models.Character, locNameByID map[string]string) string {
	parts := []string{
		fmt.Sprintf("ID: %s", c.ID),
		fmt.Sprintf("Name: %s", c.Name),
	}
	if len(c.Aliases) > 0 {
		parts = append(parts, fmt.Sprintf("Aliases: %s", strings.Join(c.Aliases, ", ")))
	}
	if r := truncateSummary(c.RoleInStory, 80); r != "" {
		parts = append(parts, fmt.Sprintf("Role: %s", r))
	}
	if st := strings.TrimSpace(c.Status); st != "" {
		parts = append(parts, fmt.Sprintf("Status: %s", st))
	}
	if c.CurrentLocationID != nil && *c.CurrentLocationID != "" {
		locName := locNameByID[*c.CurrentLocationID]
		if locName != "" {
			parts = append(parts, fmt.Sprintf("Location: %s (%s)", locName, *c.CurrentLocationID))
		} else {
			parts = append(parts, fmt.Sprintf("Location: %s", *c.CurrentLocationID))
		}
	}

	var idParts []string
	if v := truncateSummary(c.Profile.Identity.Age, 40); v != "" {
		idParts = append(idParts, "age="+v)
	}
	if v := truncateSummary(c.Profile.Identity.Occupation, 60); v != "" {
		idParts = append(idParts, "occupation="+v)
	}
	if v := truncateSummary(c.Profile.Identity.Origin, 60); v != "" {
		idParts = append(idParts, "origin="+v)
	}
	if v := truncateSummary(c.Profile.Identity.Appearance, 120); v != "" {
		idParts = append(idParts, "appearance="+v)
	}
	if len(idParts) > 0 {
		parts = append(parts, "Identity: "+strings.Join(idParts, ", "))
	}

	var traitParts []string
	if v := truncateSummary(c.Profile.Psychology.CoreDesire, 80); v != "" {
		traitParts = append(traitParts, "desire="+v)
	}
	if v := truncateSummary(c.Profile.SocialHistory.Allies, 80); v != "" {
		traitParts = append(traitParts, "allies="+v)
	}
	if v := truncateSummary(c.Profile.SocialHistory.Secrets, 80); v != "" {
		traitParts = append(traitParts, "secrets="+v)
	}
	if len(traitParts) > 0 {
		parts = append(parts, "Key traits: "+strings.Join(traitParts, "; "))
	}

	return "- " + strings.Join(parts, " | ")
}

// SummarizeLocation returns a concise, deterministic single-line summary of a location.
func SummarizeLocation(l models.Location, locNameByID map[string]string) string {
	parts := []string{
		fmt.Sprintf("ID: %s", l.ID),
		fmt.Sprintf("Name: %s", l.Name),
	}
	if st := strings.TrimSpace(l.State); st != "" {
		parts = append(parts, fmt.Sprintf("State: %s", st))
	}
	if l.ParentLocationID != nil && *l.ParentLocationID != "" {
		parentName := locNameByID[*l.ParentLocationID]
		if parentName != "" {
			parts = append(parts, fmt.Sprintf("Parent: %s (%s)", parentName, *l.ParentLocationID))
		} else {
			parts = append(parts, fmt.Sprintf("Parent: %s", *l.ParentLocationID))
		}
	}
	if desc := truncateSummary(l.Description, 140); desc != "" {
		parts = append(parts, fmt.Sprintf("Summary: %s", desc))
	}
	if sens := truncateSummary(l.SensoryDetails, 100); sens != "" {
		parts = append(parts, fmt.Sprintf("Sensory: %s", sens))
	}
	if layout := truncateSummary(l.RulesAndLayout, 100); layout != "" {
		parts = append(parts, fmt.Sprintf("Layout: %s", layout))
	}
	return "- " + strings.Join(parts, " | ")
}

// SummarizeObject returns a concise, deterministic single-line summary of a story object.
func SummarizeObject(o models.StoryObject, charNameByID, locNameByID map[string]string) string {
	parts := []string{
		fmt.Sprintf("ID: %s", o.ID),
		fmt.Sprintf("Name: %s", o.Name),
	}
	if st := strings.TrimSpace(o.State); st != "" {
		parts = append(parts, fmt.Sprintf("State: %s", st))
	}
	if o.OwnerCharacterID != nil && *o.OwnerCharacterID != "" {
		ownerName := charNameByID[*o.OwnerCharacterID]
		if ownerName != "" {
			parts = append(parts, fmt.Sprintf("Inventory of: %s (%s)", ownerName, *o.OwnerCharacterID))
		} else {
			parts = append(parts, fmt.Sprintf("Inventory of: %s", *o.OwnerCharacterID))
		}
	} else if o.LocationID != nil && *o.LocationID != "" {
		locName := locNameByID[*o.LocationID]
		if locName != "" {
			parts = append(parts, fmt.Sprintf("At Location: %s (%s)", locName, *o.LocationID))
		} else {
			parts = append(parts, fmt.Sprintf("At Location: %s", *o.LocationID))
		}
	} else {
		parts = append(parts, "Placement: unassigned")
	}
	if desc := truncateSummary(o.Description, 140); desc != "" {
		parts = append(parts, fmt.Sprintf("Summary: %s", desc))
	}
	return "- " + strings.Join(parts, " | ")
}

// SummarizeLore returns a concise, deterministic single-line summary of a mythology/folklore entry.
func SummarizeLore(l models.LoreEntry, locNameByID map[string]string) string {
	parts := []string{
		fmt.Sprintf("ID: %s", l.ID),
		fmt.Sprintf("Name: %s", l.Name),
	}
	if cat := strings.TrimSpace(l.Category); cat != "" {
		parts = append(parts, fmt.Sprintf("Category: %s", cat))
	}
	if l.RelatedLocationID != nil && *l.RelatedLocationID != "" {
		locName := locNameByID[*l.RelatedLocationID]
		if locName != "" {
			parts = append(parts, fmt.Sprintf("Location: %s (%s)", locName, *l.RelatedLocationID))
		} else {
			parts = append(parts, fmt.Sprintf("Location: %s", *l.RelatedLocationID))
		}
	}
	if s := truncateSummary(l.Summary, 140); s != "" {
		parts = append(parts, fmt.Sprintf("Summary: %s", s))
	}
	if r := truncateSummary(l.RulesAndLimits, 100); r != "" {
		parts = append(parts, fmt.Sprintf("Rules: %s", r))
	}
	return "- " + strings.Join(parts, " | ")
}
