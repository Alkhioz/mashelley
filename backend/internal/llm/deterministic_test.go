package llm

import (
	"testing"

	"mashelley/backend/internal/models"
)

func TestRunDeterministicChecks(t *testing.T) {
	work := models.Work{ID: "w1", Title: "La Casa", Language: "es"}
	chars := []models.Character{
		{ID: "c1", Name: "Elena Vance", Aliases: []string{"Elena"}, Status: "alive"},
		{ID: "c2", Name: "Mateo Cruz", Status: "dead"},
	}
	objs := []models.StoryObject{
		{ID: "o1", Name: "Brass Compass", State: "intact"},
		{ID: "o2", Name: "Broken Key", State: "destroyed"},
	}
	locs := []models.Location{
		{ID: "l1", Name: "Harbor Pier", State: "intact"},
	}

	t.Run("detects missing entity, dead character, destroyed object, markdown, and spanish straight quotes", func(t *testing.T) {
		prose := "# Chapter 1\n**Bold** text.\n\"Hola\", dijo Elena en Harbor Pier mientras Mateo Cruz sostenía la Broken Key."
		scene := models.SceneEntities{
			CharacterIDs: []string{"c1", "c2", "missing-char"},
			ObjectIDs:    []string{"o2"},
			LocationIDs:  []string{"l1"},
		}
		issues, validations := RunDeterministicChecks(work, prose, scene, chars, objs, locs)
		if len(validations) != 5 {
			t.Fatalf("expected 5 validations, got %d", len(validations))
		}
		if len(issues) < 5 {
			t.Fatalf("expected at least 5 deterministic issues, got %d: %+v", len(issues), issues)
		}
	})

	t.Run("passes clean spanish prose with raya and valid entities", func(t *testing.T) {
		prose := "Elena dejó el Brass Compass sobre la madera húmeda de Harbor Pier.\n—No regreses —dijo Elena—. La marea sube."
		scene := models.SceneEntities{
			CharacterIDs: []string{"c1"},
			ObjectIDs:    []string{"o1"},
			LocationIDs:  []string{"l1"},
		}
		issues, validations := RunDeterministicChecks(work, prose, scene, chars, objs, locs)
		if len(issues) != 0 {
			t.Fatalf("expected 0 issues, got %+v", issues)
		}
		for _, v := range validations {
			if !v.Valid || !v.AppearsIn {
				t.Fatalf("expected valid and appearing entity, got %+v", v)
			}
		}
	})
}
