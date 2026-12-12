package llm

import (
	"fmt"
	"regexp"
	"strings"

	"mashelley/backend/internal/models"
)

var (
	mdHeaderRe        = regexp.MustCompile(`(?m)^#{1,6}\s+`)
	mdBoldRe          = regexp.MustCompile(`\*\*[^*\n]+\*\*`)
	spanishQuoteDlgRe = regexp.MustCompile(`(?m)(^|\n)\s*"[^"\n]{2,}"`)
)

// RunDeterministicChecks validates scene entities, status rules, and typography without an LLM.
func RunDeterministicChecks(
	work models.Work,
	prose string,
	scene models.SceneEntities,
	allChars []models.Character,
	allObjs []models.StoryObject,
	allLocs []models.Location,
) ([]models.ContinuityIssue, []models.EntityValidation) {
	issues := make([]models.ContinuityIssue, 0)
	validations := make([]models.EntityValidation, 0)

	charMap := make(map[string]models.Character, len(allChars))
	for _, c := range allChars {
		charMap[c.ID] = c
	}
	objMap := make(map[string]models.StoryObject, len(allObjs))
	for _, o := range allObjs {
		objMap[o.ID] = o
	}
	locMap := make(map[string]models.Location, len(allLocs))
	for _, l := range allLocs {
		locMap[l.ID] = l
	}

	lowerProse := strings.ToLower(prose)

	for _, cid := range scene.CharacterIDs {
		c, ok := charMap[cid]
		if !ok {
			issues = append(issues, models.ContinuityIssue{
				Severity:    "error",
				Category:    "character",
				Description: fmt.Sprintf("Referenced character ID %q does not exist in this work's Story Bible.", cid),
			})
			validations = append(validations, models.EntityValidation{
				EntityType: "character",
				EntityID:   cid,
				Name:       cid,
				Valid:      false,
				Notes:      "Missing from Story Bible",
			})
			continue
		}

		appears := containsAnyName(lowerProse, append([]string{c.Name}, c.Aliases...))
		valid := true
		notes := "Registered in Story Bible."
		if c.Status == "dead" || c.Status == "missing" {
			if appears {
				valid = false
				notes = fmt.Sprintf("Character status is %q yet appears in scene prose.", c.Status)
				issues = append(issues, models.ContinuityIssue{
					Severity:    "error",
					Category:    "character",
					Description: fmt.Sprintf("Character %q has status %q in Story Bible, check whether this is a flashback/corpse or continuity error.", c.Name, c.Status),
				})
			} else {
				notes = fmt.Sprintf("Character status is %q.", c.Status)
			}
		}
		if !appears && strings.TrimSpace(prose) != "" {
			notes += " Not explicitly named in draft prose."
		}
		validations = append(validations, models.EntityValidation{
			EntityType: "character",
			EntityID:   c.ID,
			Name:       c.Name,
			Valid:      valid,
			AppearsIn:  appears,
			Notes:      notes,
		})
	}

	for _, oid := range scene.ObjectIDs {
		o, ok := objMap[oid]
		if !ok {
			issues = append(issues, models.ContinuityIssue{
				Severity:    "error",
				Category:    "object",
				Description: fmt.Sprintf("Referenced object ID %q does not exist in this work's Story Bible.", oid),
			})
			validations = append(validations, models.EntityValidation{
				EntityType: "object",
				EntityID:   oid,
				Name:       oid,
				Valid:      false,
				Notes:      "Missing from Story Bible",
			})
			continue
		}
		appears := containsAnyName(lowerProse, []string{o.Name})
		valid := true
		notes := fmt.Sprintf("State: %s.", o.State)
		if strings.EqualFold(o.State, "destroyed") && appears {
			valid = false
			notes = "Object state is 'destroyed' yet appears in scene prose."
			issues = append(issues, models.ContinuityIssue{
				Severity:    "error",
				Category:    "object",
				Description: fmt.Sprintf("Object %q is marked 'destroyed' in Story Bible.", o.Name),
			})
		}
		validations = append(validations, models.EntityValidation{
			EntityType: "object",
			EntityID:   o.ID,
			Name:       o.Name,
			Valid:      valid,
			AppearsIn:  appears,
			Notes:      notes,
		})
	}

	for _, lid := range scene.LocationIDs {
		l, ok := locMap[lid]
		if !ok {
			issues = append(issues, models.ContinuityIssue{
				Severity:    "error",
				Category:    "location",
				Description: fmt.Sprintf("Referenced location ID %q does not exist in this work's Story Bible.", lid),
			})
			validations = append(validations, models.EntityValidation{
				EntityType: "location",
				EntityID:   lid,
				Name:       lid,
				Valid:      false,
				Notes:      "Missing from Story Bible",
			})
			continue
		}
		appears := containsAnyName(lowerProse, []string{l.Name})
		validations = append(validations, models.EntityValidation{
			EntityType: "location",
			EntityID:   l.ID,
			Name:       l.Name,
			Valid:      true,
			AppearsIn:  appears,
			Notes:      fmt.Sprintf("Location state: %s.", l.State),
		})
	}

	if strings.TrimSpace(prose) != "" {
		if m := mdHeaderRe.FindString(prose); m != "" {
			issues = append(issues, models.ContinuityIssue{
				Severity:    "error",
				Category:    "state",
				Description: "Typography violation: markdown header found inside narrative prose.",
				Excerpt:     strings.TrimSpace(m),
			})
		}
		if m := mdBoldRe.FindString(prose); m != "" {
			issues = append(issues, models.ContinuityIssue{
				Severity:    "warning",
				Category:    "state",
				Description: "Typography violation: markdown bolding (**) found inside narrative prose.",
				Excerpt:     m,
			})
		}
		if strings.EqualFold(work.Language, "es") {
			if m := spanishQuoteDlgRe.FindString(prose); m != "" {
				issues = append(issues, models.ContinuityIssue{
					Severity:    "error",
					Category:    "state",
					Description: "Spanish typography violation: straight quotation marks used instead of Latin American editorial raya (—).",
					Excerpt:     strings.TrimSpace(m),
				})
			}
		}
	}

	return issues, validations
}

func containsAnyName(lowerProse string, names []string) bool {
	if lowerProse == "" {
		return false
	}
	for _, n := range names {
		trimmed := strings.ToLower(strings.TrimSpace(n))
		if trimmed != "" && strings.Contains(lowerProse, trimmed) {
			return true
		}
	}
	return false
}
