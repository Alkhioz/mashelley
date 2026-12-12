package store

import (
	"database/sql"
	"errors"
	"strings"

	"github.com/google/uuid"

	"mashelley/backend/internal/models"
)

type CreateChapterInput struct {
	ChapterNumber int                  `json:"chapter_number"`
	Title         string               `json:"title"`
	Content       string               `json:"content"`
	BeatOutline   *models.BeatOutline  `json:"beat_outline"`
	SceneEntities models.SceneEntities `json:"scene_entities"`
	AuthorID      string               `json:"-"`
}

type UpdateChapterInput struct {
	ChapterNumber        *int                          `json:"chapter_number"`
	Title                *string                       `json:"title"`
	Content              *string                       `json:"content"`
	BeatOutline          *models.BeatOutline           `json:"beat_outline"`
	SceneEntities        *models.SceneEntities         `json:"scene_entities"`
	ValidationReport     *models.ValidationReport      `json:"validation_report"`
	Summary              *string                       `json:"summary"`
	ProposedEvents       *[]models.ProposedEvent       `json:"proposed_events"`
	ProposedStateUpdates *[]models.ProposedStateUpdate `json:"proposed_state_updates"`
}

type ApproveChapterInput struct {
	ApprovedBy               string                              `json:"-"`
	Summary                  *string                             `json:"summary"`
	ProposedEvents           []models.ProposedEvent              `json:"proposed_events"`
	ProposedStateUpdates     []models.ProposedStateUpdate        `json:"proposed_state_updates"`
	CharacterRPGStateCommits map[string]models.CharacterRPGState `json:"character_rpg_state_commits"`
}

func (s *Store) ListChaptersByWork(workID string, approvedOnly bool) ([]models.Chapter, error) {
	query := `
		SELECT id, work_id, chapter_number, title, status, content, beat_outline_json, scene_entities_json, validation_report_json,
		       summary, proposed_events_json, proposed_state_updates_json, author_id, approved_by, approved_at, created_at, updated_at
		FROM chapters WHERE work_id = ?
	`
	if approvedOnly {
		query += ` AND status = 'approved'`
	}
	query += ` ORDER BY chapter_number ASC, created_at ASC`

	rows, err := s.DB.Query(query, workID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.Chapter, 0)
	for rows.Next() {
		ch, err := scanChapter(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *ch)
	}
	return out, rows.Err()
}

func (s *Store) GetChapter(workID, chapterID string, approvedOnly bool) (*models.Chapter, error) {
	query := `
		SELECT id, work_id, chapter_number, title, status, content, beat_outline_json, scene_entities_json, validation_report_json,
		       summary, proposed_events_json, proposed_state_updates_json, author_id, approved_by, approved_at, created_at, updated_at
		FROM chapters WHERE id = ? AND work_id = ?
	`
	if approvedOnly {
		query += ` AND status = 'approved'`
	}
	row := s.DB.QueryRow(query, chapterID, workID)
	ch, err := scanChapter(row)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	return ch, err
}

func (s *Store) CreateChapter(workID string, in CreateChapterInput) (*models.Chapter, error) {
	title := strings.TrimSpace(in.Title)
	if title == "" {
		return nil, errors.New("chapter title is required")
	}
	num := in.ChapterNumber
	if num <= 0 {
		var maxNum int
		_ = s.DB.QueryRow(`SELECT COALESCE(MAX(chapter_number), 0) FROM chapters WHERE work_id = ?`, workID).Scan(&maxNum)
		num = maxNum + 1
	}
	scene := in.SceneEntities
	if scene.CharacterIDs == nil {
		scene.CharacterIDs = []string{}
	}
	if scene.ObjectIDs == nil {
		scene.ObjectIDs = []string{}
	}
	if scene.LocationIDs == nil {
		scene.LocationIDs = []string{}
	}
	now := nowUTC()
	ch := &models.Chapter{
		ID:                   uuid.NewString(),
		WorkID:               workID,
		ChapterNumber:        num,
		Title:                title,
		Status:               "draft",
		Content:              in.Content,
		BeatOutline:          in.BeatOutline,
		SceneEntities:        scene,
		ProposedEvents:       []models.ProposedEvent{},
		ProposedStateUpdates: []models.ProposedStateUpdate{},
		AuthorID:             in.AuthorID,
		CreatedAt:            now,
		UpdatedAt:            now,
	}

	beatJSON := "null"
	if in.BeatOutline != nil {
		beatJSON = models.MarshalJSONString(in.BeatOutline, "{}")
	}

	_, err := s.DB.Exec(`
		INSERT INTO chapters (
			id, work_id, chapter_number, title, status, content, beat_outline_json, scene_entities_json,
			validation_report_json, summary, proposed_events_json, proposed_state_updates_json, author_id, created_at, updated_at
		) VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, 'null', '', '[]', '[]', ?, ?, ?)
	`, ch.ID, ch.WorkID, ch.ChapterNumber, ch.Title, ch.Content, beatJSON,
		models.MarshalJSONString(ch.SceneEntities, `{"character_ids":[],"object_ids":[],"location_ids":[]}`),
		ch.AuthorID, ch.CreatedAt, ch.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return ch, nil
}

func (s *Store) UpdateChapter(workID, chapterID string, in UpdateChapterInput) (*models.Chapter, error) {
	ch, err := s.GetChapter(workID, chapterID, false)
	if err != nil {
		return nil, err
	}
	if in.ChapterNumber != nil && *in.ChapterNumber > 0 {
		ch.ChapterNumber = *in.ChapterNumber
	}
	if in.Title != nil {
		t := strings.TrimSpace(*in.Title)
		if t == "" {
			return nil, errors.New("title cannot be empty")
		}
		ch.Title = t
	}
	if in.Content != nil {
		ch.Content = *in.Content
	}
	if in.BeatOutline != nil {
		ch.BeatOutline = in.BeatOutline
	}
	if in.SceneEntities != nil {
		ch.SceneEntities = *in.SceneEntities
	}
	if in.ValidationReport != nil {
		ch.ValidationReport = in.ValidationReport
	}
	if in.Summary != nil {
		ch.Summary = strings.TrimSpace(*in.Summary)
	}
	if in.ProposedEvents != nil {
		ch.ProposedEvents = *in.ProposedEvents
	}
	if in.ProposedStateUpdates != nil {
		ch.ProposedStateUpdates = *in.ProposedStateUpdates
	}
	ch.UpdatedAt = nowUTC()

	beatJSON := "null"
	if ch.BeatOutline != nil {
		beatJSON = models.MarshalJSONString(ch.BeatOutline, "null")
	}
	valJSON := "null"
	if ch.ValidationReport != nil {
		valJSON = models.MarshalJSONString(ch.ValidationReport, "null")
	}

	_, err = s.DB.Exec(`
		UPDATE chapters
		SET chapter_number = ?, title = ?, content = ?, beat_outline_json = ?, scene_entities_json = ?,
		    validation_report_json = ?, summary = ?, proposed_events_json = ?, proposed_state_updates_json = ?, updated_at = ?
		WHERE id = ? AND work_id = ?
	`, ch.ChapterNumber, ch.Title, ch.Content, beatJSON,
		models.MarshalJSONString(ch.SceneEntities, `{"character_ids":[],"object_ids":[],"location_ids":[]}`),
		valJSON, ch.Summary,
		models.MarshalJSONString(ch.ProposedEvents, "[]"),
		models.MarshalJSONString(ch.ProposedStateUpdates, "[]"),
		ch.UpdatedAt, chapterID, workID,
	)
	if err != nil {
		return nil, err
	}
	return ch, nil
}

func (s *Store) DeleteChapter(workID, chapterID string) error {
	res, err := s.DB.Exec(`DELETE FROM chapters WHERE id = ? AND work_id = ?`, chapterID, workID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	_ = s.DeleteFTS(workID, "chapter_summary", chapterID)
	return nil
}

func (s *Store) ApproveChapter(workID, chapterID string, in ApproveChapterInput) (*models.Chapter, error) {
	ch, err := s.GetChapter(workID, chapterID, false)
	if err != nil {
		return nil, err
	}

	if in.Summary != nil {
		ch.Summary = strings.TrimSpace(*in.Summary)
	}
	if in.ProposedEvents != nil {
		ch.ProposedEvents = in.ProposedEvents
	}
	if in.ProposedStateUpdates != nil {
		ch.ProposedStateUpdates = in.ProposedStateUpdates
	}

	now := nowUTC()
	tx, err := s.DB.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	_, err = tx.Exec(`
		UPDATE chapters
		SET status = 'approved', summary = ?, proposed_events_json = ?, proposed_state_updates_json = ?,
		    approved_by = ?, approved_at = ?, updated_at = ?
		WHERE id = ? AND work_id = ?
	`, ch.Summary,
		models.MarshalJSONString(ch.ProposedEvents, "[]"),
		models.MarshalJSONString(ch.ProposedStateUpdates, "[]"),
		in.ApprovedBy, now, now, chapterID, workID,
	)
	if err != nil {
		return nil, err
	}

	var maxSeq int
	_ = tx.QueryRow(`SELECT COALESCE(MAX(sequence_order), 0) FROM story_events WHERE work_id = ?`, workID).Scan(&maxSeq)

	type indexedEvent struct {
		id, title, body string
	}
	var eventsToIndex []indexedEvent

	for _, pe := range ch.ProposedEvents {
		if !pe.Accepted {
			continue
		}
		maxSeq++
		evID := uuid.NewString()
		chars := pe.CharacterIDs
		if chars == nil {
			chars = []string{}
		}
		objs := pe.ObjectIDs
		if objs == nil {
			objs = []string{}
		}
		_, err := tx.Exec(`
			INSERT INTO story_events (id, work_id, chapter_id, sequence_order, in_world_time, title, description, location_id, character_ids_json, object_ids_json, consequences, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`, evID, workID, chapterID, maxSeq, strings.TrimSpace(pe.InWorldTime), strings.TrimSpace(pe.Title), strings.TrimSpace(pe.Description),
			normalizeNullableID(pe.LocationID),
			models.MarshalJSONString(chars, "[]"),
			models.MarshalJSONString(objs, "[]"),
			strings.TrimSpace(pe.Consequences), now,
		)
		if err != nil {
			return nil, err
		}
		eventsToIndex = append(eventsToIndex, indexedEvent{
			id:    evID,
			title: strings.TrimSpace(pe.Title),
			body:  strings.TrimSpace(pe.Description) + " " + strings.TrimSpace(pe.Consequences),
		})
	}

	for _, su := range ch.ProposedStateUpdates {
		if !su.Accepted || su.EntityID == "" {
			continue
		}
		switch su.EntityType {
		case "character":
			if err := applyCharacterStateUpdate(tx, workID, su.EntityID, su.Field, su.NewValue, now); err != nil {
				return nil, err
			}
		case "object":
			if err := applyObjectStateUpdate(tx, workID, su.EntityID, su.Field, su.NewValue, now); err != nil {
				return nil, err
			}
		case "location":
			if err := applyLocationStateUpdate(tx, workID, su.EntityID, su.Field, su.NewValue, now); err != nil {
				return nil, err
			}
		case "hidden_truth":
			if err := applyHiddenTruthStateUpdate(tx, workID, su.EntityID, su.Field, su.NewValue, chapterID, now); err != nil {
				return nil, err
			}
		}
	}

	for charID, rpgState := range in.CharacterRPGStateCommits {
		if strings.TrimSpace(charID) == "" {
			continue
		}
		if err := applyCharacterRPGStateCommit(tx, workID, charID, rpgState, now); err != nil {
			return nil, err
		}
	}

	_, _ = tx.Exec(`UPDATE works SET updated_at = ? WHERE id = ?`, now, workID)

	if err := tx.Commit(); err != nil {
		return nil, err
	}

	if ch.Summary != "" {
		_ = s.UpsertFTS(workID, "chapter_summary", chapterID, ch.Title, ch.Summary)
	}
	for _, ev := range eventsToIndex {
		_ = s.UpsertFTS(workID, "event", ev.id, ev.title, ev.body)
	}

	return s.GetChapter(workID, chapterID, false)
}

func (s *Store) UnpublishChapter(workID, chapterID string) (*models.Chapter, error) {
	now := nowUTC()
	res, err := s.DB.Exec(`
		UPDATE chapters SET status = 'draft', approved_by = NULL, approved_at = NULL, updated_at = ?
		WHERE id = ? AND work_id = ?
	`, now, chapterID, workID)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, ErrNotFound
	}
	return s.GetChapter(workID, chapterID, false)
}

func applyCharacterStateUpdate(tx *sql.Tx, workID, charID, field, newValue, now string) error {
	switch field {
	case "status":
		v := strings.ToLower(strings.TrimSpace(newValue))
		if v == "alive" || v == "dead" || v == "missing" || v == "unknown" {
			_, err := tx.Exec(`UPDATE characters SET status = ?, updated_at = ? WHERE id = ? AND work_id = ?`, v, now, charID, workID)
			return err
		}
	case "current_location_id":
		var loc *string
		if strings.TrimSpace(newValue) != "" {
			v := strings.TrimSpace(newValue)
			loc = &v
		}
		_, err := tx.Exec(`UPDATE characters SET current_location_id = ?, updated_at = ? WHERE id = ? AND work_id = ?`, loc, now, charID, workID)
		return err
	case "current_injuries", "current_possessions", "current_knowledge", "emotional_baseline":
		var raw string
		err := tx.QueryRow(`SELECT character_profile_json FROM characters WHERE id = ? AND work_id = ?`, charID, workID).Scan(&raw)
		if err != nil {
			if err == sql.ErrNoRows {
				return nil
			}
			return err
		}
		prof := unmarshalOrDefault(raw, models.CharacterProfile{})
		switch field {
		case "current_injuries":
			prof.MutableState.CurrentInjuries = newValue
		case "current_possessions":
			prof.MutableState.CurrentPossessions = newValue
		case "current_knowledge":
			prof.MutableState.CurrentKnowledge = newValue
		case "emotional_baseline":
			prof.MutableState.EmotionalBaseline = newValue
		}
		_, err = tx.Exec(`UPDATE characters SET character_profile_json = ?, updated_at = ? WHERE id = ? AND work_id = ?`,
			models.MarshalJSONString(prof, "{}"), now, charID, workID)
		return err
	}
	return nil
}

func applyObjectStateUpdate(tx *sql.Tx, workID, objID, field, newValue, now string) error {
	switch field {
	case "state":
		_, err := tx.Exec(`UPDATE story_objects SET state = ?, updated_at = ? WHERE id = ? AND work_id = ?`, strings.TrimSpace(newValue), now, objID, workID)
		return err
	case "owner_character_id":
		if strings.TrimSpace(newValue) != "" {
			v := strings.TrimSpace(newValue)
			_, err := tx.Exec(`UPDATE story_objects SET owner_character_id = ?, location_id = NULL, updated_at = ? WHERE id = ? AND work_id = ?`, v, now, objID, workID)
			return err
		}
		_, err := tx.Exec(`UPDATE story_objects SET owner_character_id = NULL, updated_at = ? WHERE id = ? AND work_id = ?`, now, objID, workID)
		return err
	case "location_id":
		if strings.TrimSpace(newValue) != "" {
			v := strings.TrimSpace(newValue)
			_, err := tx.Exec(`UPDATE story_objects SET location_id = ?, owner_character_id = NULL, updated_at = ? WHERE id = ? AND work_id = ?`, v, now, objID, workID)
			return err
		}
		_, err := tx.Exec(`UPDATE story_objects SET location_id = NULL, updated_at = ? WHERE id = ? AND work_id = ?`, now, objID, workID)
		return err
	}
	return nil
}

func applyLocationStateUpdate(tx *sql.Tx, workID, locID, field, newValue, now string) error {
	if field == "state" {
		_, err := tx.Exec(`UPDATE locations SET state = ?, updated_at = ? WHERE id = ? AND work_id = ?`, strings.TrimSpace(newValue), now, locID, workID)
		return err
	}
	return nil
}

func applyHiddenTruthStateUpdate(tx *sql.Tx, workID, truthID, field, newValue, chapterID, now string) error {
	if field != "status" {
		return nil
	}
	v := strings.ToLower(strings.TrimSpace(newValue))
	if v == "discovered" {
		_, err := tx.Exec(`UPDATE hidden_truths SET status = 'discovered', discovered_chapter_id = ?, updated_at = ? WHERE id = ? AND work_id = ?`, chapterID, now, truthID, workID)
		return err
	}
	if v == "hidden" {
		_, err := tx.Exec(`UPDATE hidden_truths SET status = 'hidden', discovered_chapter_id = NULL, updated_at = ? WHERE id = ? AND work_id = ?`, now, truthID, workID)
		return err
	}
	return nil
}

func applyCharacterRPGStateCommit(tx *sql.Tx, workID, charID string, rpg models.CharacterRPGState, now string) error {
	var rawProfile, currentStatus string
	var currentLoc sql.NullString
	err := tx.QueryRow(`SELECT character_profile_json, status, current_location_id FROM characters WHERE id = ? AND work_id = ?`, charID, workID).
		Scan(&rawProfile, &currentStatus, &currentLoc)
	if err != nil {
		if err == sql.ErrNoRows {
			return nil
		}
		return err
	}

	norm := models.NormalizeCharacterRPGState(rpg)
	prof := unmarshalOrDefault(rawProfile, models.CharacterProfile{})

	// Mirror RPG fields back into character_profile.mutable_state so legacy views stay synchronized.
	var injuries []string
	for _, cond := range norm.Conditions {
		cat := strings.ToLower(strings.TrimSpace(cond.Category))
		if cat == "injury" || cat == "debuff" {
			name := strings.TrimSpace(cond.Name)
			if name != "" {
				if cond.Severity != "" {
					injuries = append(injuries, name+" ("+cond.Severity+")")
				} else {
					injuries = append(injuries, name)
				}
			}
		}
	}
	if len(injuries) > 0 {
		prof.MutableState.CurrentInjuries = strings.Join(injuries, "; ")
	} else if strings.TrimSpace(norm.HealthStatus) != "" {
		prof.MutableState.CurrentInjuries = strings.TrimSpace(norm.HealthStatus)
	}
	if strings.TrimSpace(norm.EmotionalState) != "" {
		prof.MutableState.EmotionalBaseline = strings.TrimSpace(norm.EmotionalState)
	}
	if len(norm.Possessions) > 0 {
		prof.MutableState.CurrentPossessions = strings.Join(norm.Possessions, "; ")
	}
	if len(norm.KnownFacts) > 0 {
		prof.MutableState.CurrentKnowledge = strings.Join(norm.KnownFacts, "; ")
	}

	newStatus := currentStatus
	if st := strings.ToLower(strings.TrimSpace(norm.Status)); st == "alive" || st == "dead" || st == "missing" || st == "unknown" {
		newStatus = st
	}
	var newLoc *string
	if currentLoc.Valid {
		v := currentLoc.String
		newLoc = &v
	}
	if norm.CurrentLocationID != nil {
		newLoc = normalizeNullableID(norm.CurrentLocationID)
	}

	_, err = tx.Exec(`
		UPDATE characters
		SET status = ?, current_location_id = ?, character_profile_json = ?, rpg_state_json = ?, updated_at = ?
		WHERE id = ? AND work_id = ?
	`, newStatus, newLoc, models.MarshalJSONString(prof, "{}"), models.MarshalJSONString(norm, "{}"), now, charID, workID)
	return err
}

type rowScanner interface {
	Scan(dest ...any) error
}

func scanChapter(row rowScanner) (*models.Chapter, error) {
	var ch models.Chapter
	var beatRaw, sceneRaw, valRaw, peRaw, suRaw string
	var appBy, appAt sql.NullString

	err := row.Scan(
		&ch.ID, &ch.WorkID, &ch.ChapterNumber, &ch.Title, &ch.Status, &ch.Content,
		&beatRaw, &sceneRaw, &valRaw, &ch.Summary, &peRaw, &suRaw,
		&ch.AuthorID, &appBy, &appAt, &ch.CreatedAt, &ch.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	if appBy.Valid {
		v := appBy.String
		ch.ApprovedBy = &v
	}
	if appAt.Valid {
		v := appAt.String
		ch.ApprovedAt = &v
	}

	if beatRaw != "" && beatRaw != "null" && beatRaw != "{}" {
		var b models.BeatOutline
		b = unmarshalOrDefault(beatRaw, models.BeatOutline{})
		ch.BeatOutline = &b
	}
	ch.SceneEntities = unmarshalOrDefault(sceneRaw, models.SceneEntities{
		CharacterIDs: []string{},
		ObjectIDs:    []string{},
		LocationIDs:  []string{},
	})
	if ch.SceneEntities.CharacterIDs == nil {
		ch.SceneEntities.CharacterIDs = []string{}
	}
	if ch.SceneEntities.ObjectIDs == nil {
		ch.SceneEntities.ObjectIDs = []string{}
	}
	if ch.SceneEntities.LocationIDs == nil {
		ch.SceneEntities.LocationIDs = []string{}
	}

	if valRaw != "" && valRaw != "null" && valRaw != "{}" {
		v := unmarshalOrDefault(valRaw, models.ValidationReport{})
		ch.ValidationReport = &v
	}
	ch.ProposedEvents = unmarshalOrDefault(peRaw, []models.ProposedEvent{})
	ch.ProposedStateUpdates = unmarshalOrDefault(suRaw, []models.ProposedStateUpdate{})
	return &ch, nil
}
