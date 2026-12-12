package store

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"

	"mashelley/backend/internal/models"
)

type CharacterRelationshipInput struct {
	SourceCharacterID string `json:"source_character_id"`
	TargetCharacterID string `json:"target_character_id"`
	RelationshipType  string `json:"relationship_type"`
	Label             string `json:"label"`
	TrustLevel        int    `json:"trust_level"`
	Status            string `json:"status"`
	IsBidirectional   *bool  `json:"is_bidirectional"`
	DynamicNotes      string `json:"dynamic_notes"`
	SharedHistory     string `json:"shared_history"`
}

func (s *Store) ListCharacterRelationships(workID string) ([]models.CharacterRelationship, error) {
	rows, err := s.DB.Query(`
		SELECT id, work_id, source_character_id, target_character_id, relationship_type, label, trust_level, status, is_bidirectional, dynamic_notes, shared_history, created_at, updated_at
		FROM character_relationships WHERE work_id = ? ORDER BY created_at ASC
	`, workID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.CharacterRelationship, 0)
	for rows.Next() {
		var r models.CharacterRelationship
		var bidirInt int
		if err := rows.Scan(
			&r.ID, &r.WorkID, &r.SourceCharacterID, &r.TargetCharacterID, &r.RelationshipType, &r.Label,
			&r.TrustLevel, &r.Status, &bidirInt, &r.DynamicNotes, &r.SharedHistory, &r.CreatedAt, &r.UpdatedAt,
		); err != nil {
			return nil, err
		}
		r.IsBidirectional = bidirInt == 1
		out = append(out, r)
	}
	return out, rows.Err()
}

func validateRelationshipInput(in CharacterRelationshipInput) (sourceID, targetID, relType, status string, trust int, bidir bool, err error) {
	sourceID = strings.TrimSpace(in.SourceCharacterID)
	targetID = strings.TrimSpace(in.TargetCharacterID)
	if sourceID == "" || targetID == "" {
		err = errors.New("source_character_id and target_character_id are required")
		return
	}
	if sourceID == targetID {
		err = errors.New("a character cannot have a relationship with themselves")
		return
	}
	relType = strings.TrimSpace(strings.ToLower(in.RelationshipType))
	if relType == "" {
		relType = "acquaintance"
	}
	status = strings.TrimSpace(strings.ToLower(in.Status))
	if status == "" {
		status = "active"
	}
	trust = in.TrustLevel
	if trust < -10 {
		trust = -10
	} else if trust > 10 {
		trust = 10
	}
	bidir = true
	if in.IsBidirectional != nil {
		bidir = *in.IsBidirectional
	}
	return
}

func (s *Store) CreateCharacterRelationship(workID string, in CharacterRelationshipInput) (*models.CharacterRelationship, error) {
	sourceID, targetID, relType, status, trust, bidir, err := validateRelationshipInput(in)
	if err != nil {
		return nil, err
	}
	now := nowUTC()
	r := &models.CharacterRelationship{
		ID:                uuid.NewString(),
		WorkID:            workID,
		SourceCharacterID: sourceID,
		TargetCharacterID: targetID,
		RelationshipType:  relType,
		Label:             strings.TrimSpace(in.Label),
		TrustLevel:        trust,
		Status:            status,
		IsBidirectional:   bidir,
		DynamicNotes:      strings.TrimSpace(in.DynamicNotes),
		SharedHistory:     strings.TrimSpace(in.SharedHistory),
		CreatedAt:         now,
		UpdatedAt:         now,
	}

	_, err = s.DB.Exec(`
		INSERT INTO character_relationships (id, work_id, source_character_id, target_character_id, relationship_type, label, trust_level, status, is_bidirectional, dynamic_notes, shared_history, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, r.ID, r.WorkID, r.SourceCharacterID, r.TargetCharacterID, r.RelationshipType, r.Label, r.TrustLevel, r.Status, boolToInt(r.IsBidirectional), r.DynamicNotes, r.SharedHistory, r.CreatedAt, r.UpdatedAt)
	if err != nil {
		return nil, err
	}
	_ = s.UpsertFTS(workID, "relationship", r.ID, formatRelationshipFTSTitle(*r), formatRelationshipFTSBody(*r))
	return r, nil
}

func (s *Store) UpdateCharacterRelationship(workID, id string, in CharacterRelationshipInput) (*models.CharacterRelationship, error) {
	sourceID, targetID, relType, status, trust, bidir, err := validateRelationshipInput(in)
	if err != nil {
		return nil, err
	}
	now := nowUTC()
	res, err := s.DB.Exec(`
		UPDATE character_relationships
		SET source_character_id = ?, target_character_id = ?, relationship_type = ?, label = ?, trust_level = ?, status = ?, is_bidirectional = ?, dynamic_notes = ?, shared_history = ?, updated_at = ?
		WHERE id = ? AND work_id = ?
	`, sourceID, targetID, relType, strings.TrimSpace(in.Label), trust, status, boolToInt(bidir), strings.TrimSpace(in.DynamicNotes), strings.TrimSpace(in.SharedHistory), now, id, workID)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, ErrNotFound
	}
	r := &models.CharacterRelationship{
		ID:                id,
		WorkID:            workID,
		SourceCharacterID: sourceID,
		TargetCharacterID: targetID,
		RelationshipType:  relType,
		Label:             strings.TrimSpace(in.Label),
		TrustLevel:        trust,
		Status:            status,
		IsBidirectional:   bidir,
		DynamicNotes:      strings.TrimSpace(in.DynamicNotes),
		SharedHistory:     strings.TrimSpace(in.SharedHistory),
		UpdatedAt:         now,
	}
	_ = s.UpsertFTS(workID, "relationship", r.ID, formatRelationshipFTSTitle(*r), formatRelationshipFTSBody(*r))
	return r, nil
}

func (s *Store) DeleteCharacterRelationship(workID, id string) error {
	res, err := s.DB.Exec(`DELETE FROM character_relationships WHERE id = ? AND work_id = ?`, id, workID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	_ = s.DeleteFTS(workID, "relationship", id)
	return nil
}

func formatRelationshipFTSTitle(r models.CharacterRelationship) string {
	if r.Label != "" {
		return fmt.Sprintf("%s (%s)", r.Label, r.RelationshipType)
	}
	return r.RelationshipType
}

func formatRelationshipFTSBody(r models.CharacterRelationship) string {
	return fmt.Sprintf("type:%s status:%s trust:%d %s %s", r.RelationshipType, r.Status, r.TrustLevel, r.DynamicNotes, r.SharedHistory)
}

type HiddenTruthInput struct {
	Title               string   `json:"title"`
	TruthContent        string   `json:"truth_content"`
	Status              string   `json:"status"`
	RevealConditions    string   `json:"reveal_conditions"`
	ForeshadowingHints  string   `json:"foreshadowing_hints"`
	KnownByCharacterIDs []string `json:"known_by_character_ids"`
	RelatedCharacterIDs []string `json:"related_character_ids"`
	RelatedLocationIDs  []string `json:"related_location_ids"`
	DiscoveredChapterID *string  `json:"discovered_chapter_id"`
}

func (s *Store) ListHiddenTruths(workID string) ([]models.HiddenTruth, error) {
	rows, err := s.DB.Query(`
		SELECT id, work_id, title, truth_content, status, reveal_conditions, foreshadowing_hints,
		       known_by_character_ids_json, related_character_ids_json, related_location_ids_json,
		       discovered_chapter_id, created_at, updated_at
		FROM hidden_truths WHERE work_id = ? ORDER BY created_at ASC
	`, workID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.HiddenTruth, 0)
	for rows.Next() {
		var t models.HiddenTruth
		var knownRaw, relCharRaw, relLocRaw string
		var discChapID sql.NullString
		if err := rows.Scan(
			&t.ID, &t.WorkID, &t.Title, &t.TruthContent, &t.Status, &t.RevealConditions, &t.ForeshadowingHints,
			&knownRaw, &relCharRaw, &relLocRaw, &discChapID, &t.CreatedAt, &t.UpdatedAt,
		); err != nil {
			return nil, err
		}
		if discChapID.Valid {
			v := discChapID.String
			t.DiscoveredChapterID = &v
		}
		t.KnownByCharacterIDs = unmarshalOrDefault(knownRaw, []string{})
		t.RelatedCharacterIDs = unmarshalOrDefault(relCharRaw, []string{})
		t.RelatedLocationIDs = unmarshalOrDefault(relLocRaw, []string{})
		out = append(out, t)
	}
	return out, rows.Err()
}

func normalizeTruthStatus(status string) (string, error) {
	st := strings.TrimSpace(strings.ToLower(status))
	if st == "" {
		return "hidden", nil
	}
	if st != "hidden" && st != "discovered" {
		return "", errors.New("status must be 'hidden' or 'discovered'")
	}
	return st, nil
}

func nonNilSlice(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}

func (s *Store) CreateHiddenTruth(workID string, in HiddenTruthInput) (*models.HiddenTruth, error) {
	title := strings.TrimSpace(in.Title)
	if title == "" {
		return nil, errors.New("hidden truth title is required")
	}
	status, err := normalizeTruthStatus(in.Status)
	if err != nil {
		return nil, err
	}
	now := nowUTC()
	discChap := normalizeNullableID(in.DiscoveredChapterID)
	if status == "hidden" {
		discChap = nil
	}
	t := &models.HiddenTruth{
		ID:                  uuid.NewString(),
		WorkID:              workID,
		Title:               title,
		TruthContent:        strings.TrimSpace(in.TruthContent),
		Status:              status,
		RevealConditions:    strings.TrimSpace(in.RevealConditions),
		ForeshadowingHints:  strings.TrimSpace(in.ForeshadowingHints),
		KnownByCharacterIDs: nonNilSlice(in.KnownByCharacterIDs),
		RelatedCharacterIDs: nonNilSlice(in.RelatedCharacterIDs),
		RelatedLocationIDs:  nonNilSlice(in.RelatedLocationIDs),
		DiscoveredChapterID: discChap,
		CreatedAt:           now,
		UpdatedAt:           now,
	}

	// NOTE: Intentionally NOT indexed in memory_fts so hidden truths never leak into RETRIEVED STORY MEMORY.
	_, err = s.DB.Exec(`
		INSERT INTO hidden_truths (
			id, work_id, title, truth_content, status, reveal_conditions, foreshadowing_hints,
			known_by_character_ids_json, related_character_ids_json, related_location_ids_json,
			discovered_chapter_id, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, t.ID, t.WorkID, t.Title, t.TruthContent, t.Status, t.RevealConditions, t.ForeshadowingHints,
		models.MarshalJSONString(t.KnownByCharacterIDs, "[]"),
		models.MarshalJSONString(t.RelatedCharacterIDs, "[]"),
		models.MarshalJSONString(t.RelatedLocationIDs, "[]"),
		t.DiscoveredChapterID, t.CreatedAt, t.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return t, nil
}

func (s *Store) UpdateHiddenTruth(workID, id string, in HiddenTruthInput) (*models.HiddenTruth, error) {
	title := strings.TrimSpace(in.Title)
	if title == "" {
		return nil, errors.New("hidden truth title is required")
	}
	status, err := normalizeTruthStatus(in.Status)
	if err != nil {
		return nil, err
	}
	now := nowUTC()
	discChap := normalizeNullableID(in.DiscoveredChapterID)
	if status == "hidden" {
		discChap = nil
	}
	known := nonNilSlice(in.KnownByCharacterIDs)
	relChars := nonNilSlice(in.RelatedCharacterIDs)
	relLocs := nonNilSlice(in.RelatedLocationIDs)

	res, err := s.DB.Exec(`
		UPDATE hidden_truths
		SET title = ?, truth_content = ?, status = ?, reveal_conditions = ?, foreshadowing_hints = ?,
		    known_by_character_ids_json = ?, related_character_ids_json = ?, related_location_ids_json = ?,
		    discovered_chapter_id = ?, updated_at = ?
		WHERE id = ? AND work_id = ?
	`, title, strings.TrimSpace(in.TruthContent), status, strings.TrimSpace(in.RevealConditions), strings.TrimSpace(in.ForeshadowingHints),
		models.MarshalJSONString(known, "[]"),
		models.MarshalJSONString(relChars, "[]"),
		models.MarshalJSONString(relLocs, "[]"),
		discChap, now, id, workID)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, ErrNotFound
	}
	return &models.HiddenTruth{
		ID:                  id,
		WorkID:              workID,
		Title:               title,
		TruthContent:        strings.TrimSpace(in.TruthContent),
		Status:              status,
		RevealConditions:    strings.TrimSpace(in.RevealConditions),
		ForeshadowingHints:  strings.TrimSpace(in.ForeshadowingHints),
		KnownByCharacterIDs: known,
		RelatedCharacterIDs: relChars,
		RelatedLocationIDs:  relLocs,
		DiscoveredChapterID: discChap,
		UpdatedAt:           now,
	}, nil
}

func (s *Store) DeleteHiddenTruth(workID, id string) error {
	res, err := s.DB.Exec(`DELETE FROM hidden_truths WHERE id = ? AND work_id = ?`, id, workID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}
