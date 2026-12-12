package store

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"

	"mashelley/backend/internal/models"
)

type CharacterInput struct {
	Name              string                   `json:"name"`
	Aliases           []string                 `json:"aliases"`
	RoleInStory       string                   `json:"role_in_story"`
	Status            string                   `json:"status"`
	CurrentLocationID *string                  `json:"current_location_id"`
	Profile           models.CharacterProfile  `json:"character_profile"`
	RPGState          models.CharacterRPGState `json:"rpg_state"`
}

func (s *Store) ListCharacters(workID string) ([]models.Character, error) {
	rows, err := s.DB.Query(`
		SELECT id, work_id, name, aliases_json, role_in_story, status, current_location_id, character_profile_json, rpg_state_json, created_at, updated_at
		FROM characters WHERE work_id = ? ORDER BY name ASC
	`, workID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.Character, 0)
	for rows.Next() {
		var c models.Character
		var aliasesRaw, profileRaw, rpgRaw string
		var locID sql.NullString
		if err := rows.Scan(&c.ID, &c.WorkID, &c.Name, &aliasesRaw, &c.RoleInStory, &c.Status, &locID, &profileRaw, &rpgRaw, &c.CreatedAt, &c.UpdatedAt); err != nil {
			return nil, err
		}
		if locID.Valid {
			v := locID.String
			c.CurrentLocationID = &v
		}
		c.Aliases = unmarshalOrDefault(aliasesRaw, []string{})
		c.Profile = unmarshalOrDefault(profileRaw, models.CharacterProfile{})
		c.RPGState = models.NormalizeCharacterRPGState(unmarshalOrDefault(rpgRaw, models.CharacterRPGState{}))
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) CreateCharacter(workID string, in CharacterInput) (*models.Character, error) {
	name := strings.TrimSpace(in.Name)
	if name == "" {
		return nil, errors.New("character name is required")
	}
	status := strings.TrimSpace(strings.ToLower(in.Status))
	if status == "" {
		status = "alive"
	}
	aliases := in.Aliases
	if aliases == nil {
		aliases = []string{}
	}
	rpgState := models.NormalizeCharacterRPGState(in.RPGState)
	now := nowUTC()
	c := &models.Character{
		ID:                uuid.NewString(),
		WorkID:            workID,
		Name:              name,
		Aliases:           aliases,
		RoleInStory:       strings.TrimSpace(in.RoleInStory),
		Status:            status,
		CurrentLocationID: normalizeNullableID(in.CurrentLocationID),
		Profile:           in.Profile,
		RPGState:          rpgState,
		CreatedAt:         now,
		UpdatedAt:         now,
	}

	_, err := s.DB.Exec(`
		INSERT INTO characters (id, work_id, name, aliases_json, role_in_story, status, current_location_id, character_profile_json, rpg_state_json, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, c.ID, c.WorkID, c.Name, models.MarshalJSONString(c.Aliases, "[]"), c.RoleInStory, c.Status, c.CurrentLocationID,
		models.MarshalJSONString(c.Profile, "{}"), models.MarshalJSONString(c.RPGState, "{}"), c.CreatedAt, c.UpdatedAt)
	if err != nil {
		return nil, err
	}
	_ = s.UpsertFTS(workID, "character", c.ID, c.Name, formatCharacterFTS(*c))
	return c, nil
}

func (s *Store) UpdateCharacter(workID, id string, in CharacterInput) (*models.Character, error) {
	name := strings.TrimSpace(in.Name)
	if name == "" {
		return nil, errors.New("character name is required")
	}
	status := strings.TrimSpace(strings.ToLower(in.Status))
	if status == "" {
		status = "alive"
	}
	aliases := in.Aliases
	if aliases == nil {
		aliases = []string{}
	}
	rpgState := models.NormalizeCharacterRPGState(in.RPGState)
	now := nowUTC()
	locID := normalizeNullableID(in.CurrentLocationID)
	res, err := s.DB.Exec(`
		UPDATE characters
		SET name = ?, aliases_json = ?, role_in_story = ?, status = ?, current_location_id = ?, character_profile_json = ?, rpg_state_json = ?, updated_at = ?
		WHERE id = ? AND work_id = ?
	`, name, models.MarshalJSONString(aliases, "[]"), strings.TrimSpace(in.RoleInStory), status, locID,
		models.MarshalJSONString(in.Profile, "{}"), models.MarshalJSONString(rpgState, "{}"), now, id, workID)
	if err != nil {
		return nil, err
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		return nil, ErrNotFound
	}
	c := &models.Character{
		ID:                id,
		WorkID:            workID,
		Name:              name,
		Aliases:           aliases,
		RoleInStory:       strings.TrimSpace(in.RoleInStory),
		Status:            status,
		CurrentLocationID: locID,
		Profile:           in.Profile,
		RPGState:          rpgState,
		UpdatedAt:         now,
	}
	_ = s.UpsertFTS(workID, "character", c.ID, c.Name, formatCharacterFTS(*c))
	return c, nil
}

func (s *Store) DeleteCharacter(workID, id string) error {
	res, err := s.DB.Exec(`DELETE FROM characters WHERE id = ? AND work_id = ?`, id, workID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	_ = s.DeleteFTS(workID, "character", id)
	return nil
}

type StoryObjectInput struct {
	Name             string            `json:"name"`
	Description      string            `json:"description"`
	Properties       map[string]string `json:"properties"`
	OwnerCharacterID *string           `json:"owner_character_id"`
	LocationID       *string           `json:"location_id"`
	State            string            `json:"state"`
}

func (s *Store) ListStoryObjects(workID string) ([]models.StoryObject, error) {
	rows, err := s.DB.Query(`
		SELECT id, work_id, name, description, properties_json, owner_character_id, location_id, state, created_at, updated_at
		FROM story_objects WHERE work_id = ? ORDER BY name ASC
	`, workID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.StoryObject, 0)
	for rows.Next() {
		var o models.StoryObject
		var propsRaw string
		var ownerID, locID sql.NullString
		if err := rows.Scan(&o.ID, &o.WorkID, &o.Name, &o.Description, &propsRaw, &ownerID, &locID, &o.State, &o.CreatedAt, &o.UpdatedAt); err != nil {
			return nil, err
		}
		if ownerID.Valid {
			v := ownerID.String
			o.OwnerCharacterID = &v
		}
		if locID.Valid {
			v := locID.String
			o.LocationID = &v
		}
		o.Properties = unmarshalOrDefault(propsRaw, map[string]string{})
		out = append(out, o)
	}
	return out, rows.Err()
}

func (s *Store) CreateStoryObject(workID string, in StoryObjectInput) (*models.StoryObject, error) {
	name := strings.TrimSpace(in.Name)
	if name == "" {
		return nil, errors.New("object name is required")
	}
	props := in.Properties
	if props == nil {
		props = map[string]string{}
	}
	state := strings.TrimSpace(in.State)
	if state == "" {
		state = "intact"
	}
	now := nowUTC()
	ownerID := normalizeNullableID(in.OwnerCharacterID)
	locID := normalizeNullableID(in.LocationID)
	// Enforce inventory mutual exclusivity: an object is either in a character's inventory or at a location.
	if ownerID != nil {
		locID = nil
	}
	o := &models.StoryObject{
		ID:               uuid.NewString(),
		WorkID:           workID,
		Name:             name,
		Description:      strings.TrimSpace(in.Description),
		Properties:       props,
		OwnerCharacterID: ownerID,
		LocationID:       locID,
		State:            state,
		CreatedAt:        now,
		UpdatedAt:        now,
	}
	_, err := s.DB.Exec(`
		INSERT INTO story_objects (id, work_id, name, description, properties_json, owner_character_id, location_id, state, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, o.ID, o.WorkID, o.Name, o.Description, models.MarshalJSONString(o.Properties, "{}"), o.OwnerCharacterID, o.LocationID, o.State, o.CreatedAt, o.UpdatedAt)
	if err != nil {
		return nil, err
	}
	_ = s.UpsertFTS(workID, "object", o.ID, o.Name, o.Description+" state:"+o.State)
	return o, nil
}

func (s *Store) UpdateStoryObject(workID, id string, in StoryObjectInput) (*models.StoryObject, error) {
	name := strings.TrimSpace(in.Name)
	if name == "" {
		return nil, errors.New("object name is required")
	}
	props := in.Properties
	if props == nil {
		props = map[string]string{}
	}
	state := strings.TrimSpace(in.State)
	if state == "" {
		state = "intact"
	}
	now := nowUTC()
	ownerID := normalizeNullableID(in.OwnerCharacterID)
	locID := normalizeNullableID(in.LocationID)
	// Enforce inventory mutual exclusivity: an object is either in a character's inventory or at a location.
	if ownerID != nil {
		locID = nil
	}
	res, err := s.DB.Exec(`
		UPDATE story_objects
		SET name = ?, description = ?, properties_json = ?, owner_character_id = ?, location_id = ?, state = ?, updated_at = ?
		WHERE id = ? AND work_id = ?
	`, name, strings.TrimSpace(in.Description), models.MarshalJSONString(props, "{}"), ownerID, locID, state, now, id, workID)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, ErrNotFound
	}
	o := &models.StoryObject{
		ID:               id,
		WorkID:           workID,
		Name:             name,
		Description:      strings.TrimSpace(in.Description),
		Properties:       props,
		OwnerCharacterID: ownerID,
		LocationID:       locID,
		State:            state,
		UpdatedAt:        now,
	}
	_ = s.UpsertFTS(workID, "object", o.ID, o.Name, o.Description+" state:"+o.State)
	return o, nil
}

func (s *Store) DeleteStoryObject(workID, id string) error {
	res, err := s.DB.Exec(`DELETE FROM story_objects WHERE id = ? AND work_id = ?`, id, workID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	_ = s.DeleteFTS(workID, "object", id)
	return nil
}

type LocationInput struct {
	Name             string  `json:"name"`
	Description      string  `json:"description"`
	SensoryDetails   string  `json:"sensory_details"`
	RulesAndLayout   string  `json:"rules_and_layout"`
	ParentLocationID *string `json:"parent_location_id"`
	State            string  `json:"state"`
}

func (s *Store) ListLocations(workID string) ([]models.Location, error) {
	rows, err := s.DB.Query(`
		SELECT id, work_id, name, description, sensory_details, rules_and_layout, parent_location_id, state, created_at, updated_at
		FROM locations WHERE work_id = ? ORDER BY name ASC
	`, workID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.Location, 0)
	for rows.Next() {
		var l models.Location
		var parentID sql.NullString
		if err := rows.Scan(&l.ID, &l.WorkID, &l.Name, &l.Description, &l.SensoryDetails, &l.RulesAndLayout, &parentID, &l.State, &l.CreatedAt, &l.UpdatedAt); err != nil {
			return nil, err
		}
		if parentID.Valid {
			v := parentID.String
			l.ParentLocationID = &v
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

func (s *Store) CreateLocation(workID string, in LocationInput) (*models.Location, error) {
	name := strings.TrimSpace(in.Name)
	if name == "" {
		return nil, errors.New("location name is required")
	}
	state := strings.TrimSpace(in.State)
	if state == "" {
		state = "intact"
	}
	now := nowUTC()
	l := &models.Location{
		ID:               uuid.NewString(),
		WorkID:           workID,
		Name:             name,
		Description:      strings.TrimSpace(in.Description),
		SensoryDetails:   strings.TrimSpace(in.SensoryDetails),
		RulesAndLayout:   strings.TrimSpace(in.RulesAndLayout),
		ParentLocationID: normalizeNullableID(in.ParentLocationID),
		State:            state,
		CreatedAt:        now,
		UpdatedAt:        now,
	}
	_, err := s.DB.Exec(`
		INSERT INTO locations (id, work_id, name, description, sensory_details, rules_and_layout, parent_location_id, state, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, l.ID, l.WorkID, l.Name, l.Description, l.SensoryDetails, l.RulesAndLayout, l.ParentLocationID, l.State, l.CreatedAt, l.UpdatedAt)
	if err != nil {
		return nil, err
	}
	_ = s.UpsertFTS(workID, "location", l.ID, l.Name, l.Description+" "+l.SensoryDetails+" "+l.RulesAndLayout)
	return l, nil
}

func (s *Store) UpdateLocation(workID, id string, in LocationInput) (*models.Location, error) {
	name := strings.TrimSpace(in.Name)
	if name == "" {
		return nil, errors.New("location name is required")
	}
	state := strings.TrimSpace(in.State)
	if state == "" {
		state = "intact"
	}
	now := nowUTC()
	parentID := normalizeNullableID(in.ParentLocationID)
	res, err := s.DB.Exec(`
		UPDATE locations
		SET name = ?, description = ?, sensory_details = ?, rules_and_layout = ?, parent_location_id = ?, state = ?, updated_at = ?
		WHERE id = ? AND work_id = ?
	`, name, strings.TrimSpace(in.Description), strings.TrimSpace(in.SensoryDetails), strings.TrimSpace(in.RulesAndLayout), parentID, state, now, id, workID)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, ErrNotFound
	}
	l := &models.Location{
		ID:               id,
		WorkID:           workID,
		Name:             name,
		Description:      strings.TrimSpace(in.Description),
		SensoryDetails:   strings.TrimSpace(in.SensoryDetails),
		RulesAndLayout:   strings.TrimSpace(in.RulesAndLayout),
		ParentLocationID: parentID,
		State:            state,
		UpdatedAt:        now,
	}
	_ = s.UpsertFTS(workID, "location", l.ID, l.Name, l.Description+" "+l.SensoryDetails+" "+l.RulesAndLayout)
	return l, nil
}

func (s *Store) DeleteLocation(workID, id string) error {
	res, err := s.DB.Exec(`DELETE FROM locations WHERE id = ? AND work_id = ?`, id, workID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	_ = s.DeleteFTS(workID, "location", id)
	return nil
}

type StoryEventInput struct {
	ChapterID     *string  `json:"chapter_id"`
	SequenceOrder int      `json:"sequence_order"`
	InWorldTime   string   `json:"in_world_time"`
	Title         string   `json:"title"`
	Description   string   `json:"description"`
	LocationID    *string  `json:"location_id"`
	CharacterIDs  []string `json:"character_ids"`
	ObjectIDs     []string `json:"object_ids"`
	Consequences  string   `json:"consequences"`
}

func (s *Store) ListStoryEvents(workID string) ([]models.StoryEvent, error) {
	rows, err := s.DB.Query(`
		SELECT id, work_id, chapter_id, sequence_order, in_world_time, title, description, location_id, character_ids_json, object_ids_json, consequences, created_at
		FROM story_events WHERE work_id = ? ORDER BY sequence_order ASC, created_at ASC
	`, workID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.StoryEvent, 0)
	for rows.Next() {
		var ev models.StoryEvent
		var chapID, locID sql.NullString
		var charsRaw, objsRaw string
		if err := rows.Scan(&ev.ID, &ev.WorkID, &chapID, &ev.SequenceOrder, &ev.InWorldTime, &ev.Title, &ev.Description, &locID, &charsRaw, &objsRaw, &ev.Consequences, &ev.CreatedAt); err != nil {
			return nil, err
		}
		if chapID.Valid {
			v := chapID.String
			ev.ChapterID = &v
		}
		if locID.Valid {
			v := locID.String
			ev.LocationID = &v
		}
		ev.CharacterIDs = unmarshalOrDefault(charsRaw, []string{})
		ev.ObjectIDs = unmarshalOrDefault(objsRaw, []string{})
		out = append(out, ev)
	}
	return out, rows.Err()
}

func (s *Store) CreateStoryEvent(workID string, in StoryEventInput) (*models.StoryEvent, error) {
	title := strings.TrimSpace(in.Title)
	if title == "" {
		return nil, errors.New("event title is required")
	}
	seq := in.SequenceOrder
	if seq <= 0 {
		var maxSeq int
		_ = s.DB.QueryRow(`SELECT COALESCE(MAX(sequence_order), 0) FROM story_events WHERE work_id = ?`, workID).Scan(&maxSeq)
		seq = maxSeq + 1
	}
	chars := in.CharacterIDs
	if chars == nil {
		chars = []string{}
	}
	objs := in.ObjectIDs
	if objs == nil {
		objs = []string{}
	}
	ev := &models.StoryEvent{
		ID:            uuid.NewString(),
		WorkID:        workID,
		ChapterID:     normalizeNullableID(in.ChapterID),
		SequenceOrder: seq,
		InWorldTime:   strings.TrimSpace(in.InWorldTime),
		Title:         title,
		Description:   strings.TrimSpace(in.Description),
		LocationID:    normalizeNullableID(in.LocationID),
		CharacterIDs:  chars,
		ObjectIDs:     objs,
		Consequences:  strings.TrimSpace(in.Consequences),
		CreatedAt:     nowUTC(),
	}
	_, err := s.DB.Exec(`
		INSERT INTO story_events (id, work_id, chapter_id, sequence_order, in_world_time, title, description, location_id, character_ids_json, object_ids_json, consequences, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, ev.ID, ev.WorkID, ev.ChapterID, ev.SequenceOrder, ev.InWorldTime, ev.Title, ev.Description, ev.LocationID,
		models.MarshalJSONString(ev.CharacterIDs, "[]"),
		models.MarshalJSONString(ev.ObjectIDs, "[]"),
		ev.Consequences, ev.CreatedAt)
	if err != nil {
		return nil, err
	}
	_ = s.UpsertFTS(workID, "event", ev.ID, ev.Title, ev.Description+" "+ev.Consequences)
	return ev, nil
}

func (s *Store) UpdateStoryEvent(workID, id string, in StoryEventInput) (*models.StoryEvent, error) {
	title := strings.TrimSpace(in.Title)
	if title == "" {
		return nil, errors.New("event title is required")
	}
	chars := in.CharacterIDs
	if chars == nil {
		chars = []string{}
	}
	objs := in.ObjectIDs
	if objs == nil {
		objs = []string{}
	}
	chapID := normalizeNullableID(in.ChapterID)
	locID := normalizeNullableID(in.LocationID)
	res, err := s.DB.Exec(`
		UPDATE story_events
		SET chapter_id = ?, sequence_order = ?, in_world_time = ?, title = ?, description = ?, location_id = ?, character_ids_json = ?, object_ids_json = ?, consequences = ?
		WHERE id = ? AND work_id = ?
	`, chapID, in.SequenceOrder, strings.TrimSpace(in.InWorldTime), title, strings.TrimSpace(in.Description), locID,
		models.MarshalJSONString(chars, "[]"),
		models.MarshalJSONString(objs, "[]"),
		strings.TrimSpace(in.Consequences), id, workID)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, ErrNotFound
	}
	ev := &models.StoryEvent{
		ID:            id,
		WorkID:        workID,
		ChapterID:     chapID,
		SequenceOrder: in.SequenceOrder,
		InWorldTime:   strings.TrimSpace(in.InWorldTime),
		Title:         title,
		Description:   strings.TrimSpace(in.Description),
		LocationID:    locID,
		CharacterIDs:  chars,
		ObjectIDs:     objs,
		Consequences:  strings.TrimSpace(in.Consequences),
	}
	_ = s.UpsertFTS(workID, "event", ev.ID, ev.Title, ev.Description+" "+ev.Consequences)
	return ev, nil
}

func (s *Store) DeleteStoryEvent(workID, id string) error {
	res, err := s.DB.Exec(`DELETE FROM story_events WHERE id = ? AND work_id = ?`, id, workID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	_ = s.DeleteFTS(workID, "event", id)
	return nil
}

type LoreEntryInput struct {
	Name              string  `json:"name"`
	Category          string  `json:"category"`
	Summary           string  `json:"summary"`
	Details           string  `json:"details"`
	RulesAndLimits    string  `json:"rules_and_limits"`
	CulturalImpact    string  `json:"cultural_impact"`
	RelatedLocationID *string `json:"related_location_id"`
}

func (s *Store) ListLoreEntries(workID string) ([]models.LoreEntry, error) {
	rows, err := s.DB.Query(`
		SELECT id, work_id, name, category, summary, details, rules_and_limits, cultural_impact, related_location_id, created_at, updated_at
		FROM lore_entries WHERE work_id = ? ORDER BY name ASC
	`, workID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.LoreEntry, 0)
	for rows.Next() {
		var l models.LoreEntry
		var relLocID sql.NullString
		if err := rows.Scan(&l.ID, &l.WorkID, &l.Name, &l.Category, &l.Summary, &l.Details, &l.RulesAndLimits, &l.CulturalImpact, &relLocID, &l.CreatedAt, &l.UpdatedAt); err != nil {
			return nil, err
		}
		if relLocID.Valid {
			v := relLocID.String
			l.RelatedLocationID = &v
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

func (s *Store) CreateLoreEntry(workID string, in LoreEntryInput) (*models.LoreEntry, error) {
	name := strings.TrimSpace(in.Name)
	if name == "" {
		return nil, errors.New("lore entry name is required")
	}
	category := strings.TrimSpace(in.Category)
	if category == "" {
		category = "folklore"
	}
	now := nowUTC()
	l := &models.LoreEntry{
		ID:                uuid.NewString(),
		WorkID:            workID,
		Name:              name,
		Category:          category,
		Summary:           strings.TrimSpace(in.Summary),
		Details:           strings.TrimSpace(in.Details),
		RulesAndLimits:    strings.TrimSpace(in.RulesAndLimits),
		CulturalImpact:    strings.TrimSpace(in.CulturalImpact),
		RelatedLocationID: normalizeNullableID(in.RelatedLocationID),
		CreatedAt:         now,
		UpdatedAt:         now,
	}
	_, err := s.DB.Exec(`
		INSERT INTO lore_entries (id, work_id, name, category, summary, details, rules_and_limits, cultural_impact, related_location_id, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, l.ID, l.WorkID, l.Name, l.Category, l.Summary, l.Details, l.RulesAndLimits, l.CulturalImpact, l.RelatedLocationID, l.CreatedAt, l.UpdatedAt)
	if err != nil {
		return nil, err
	}
	_ = s.UpsertFTS(workID, "lore", l.ID, l.Name, formatLoreFTS(*l))
	return l, nil
}

func (s *Store) UpdateLoreEntry(workID, id string, in LoreEntryInput) (*models.LoreEntry, error) {
	name := strings.TrimSpace(in.Name)
	if name == "" {
		return nil, errors.New("lore entry name is required")
	}
	category := strings.TrimSpace(in.Category)
	if category == "" {
		category = "folklore"
	}
	now := nowUTC()
	relLocID := normalizeNullableID(in.RelatedLocationID)
	res, err := s.DB.Exec(`
		UPDATE lore_entries
		SET name = ?, category = ?, summary = ?, details = ?, rules_and_limits = ?, cultural_impact = ?, related_location_id = ?, updated_at = ?
		WHERE id = ? AND work_id = ?
	`, name, category, strings.TrimSpace(in.Summary), strings.TrimSpace(in.Details), strings.TrimSpace(in.RulesAndLimits), strings.TrimSpace(in.CulturalImpact), relLocID, now, id, workID)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, ErrNotFound
	}
	l := &models.LoreEntry{
		ID:                id,
		WorkID:            workID,
		Name:              name,
		Category:          category,
		Summary:           strings.TrimSpace(in.Summary),
		Details:           strings.TrimSpace(in.Details),
		RulesAndLimits:    strings.TrimSpace(in.RulesAndLimits),
		CulturalImpact:    strings.TrimSpace(in.CulturalImpact),
		RelatedLocationID: relLocID,
		UpdatedAt:         now,
	}
	_ = s.UpsertFTS(workID, "lore", l.ID, l.Name, formatLoreFTS(*l))
	return l, nil
}

func (s *Store) DeleteLoreEntry(workID, id string) error {
	res, err := s.DB.Exec(`DELETE FROM lore_entries WHERE id = ? AND work_id = ?`, id, workID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	_ = s.DeleteFTS(workID, "lore", id)
	return nil
}

func (s *Store) AssembleWorkContext(workID string, scene models.SceneEntities) (*models.WorkBibleContext, error) {
	work, err := s.GetWorkByID(workID, true)
	if err != nil {
		return nil, err
	}
	allChars, err := s.ListCharacters(workID)
	if err != nil {
		return nil, err
	}
	allObjs, err := s.ListStoryObjects(workID)
	if err != nil {
		return nil, err
	}
	allLocs, err := s.ListLocations(workID)
	if err != nil {
		return nil, err
	}
	lore, err := s.ListLoreEntries(workID)
	if err != nil {
		return nil, err
	}
	events, err := s.ListStoryEvents(workID)
	if err != nil {
		return nil, err
	}
	allRels, err := s.ListCharacterRelationships(workID)
	if err != nil {
		return nil, err
	}
	truths, err := s.ListHiddenTruths(workID)
	if err != nil {
		return nil, err
	}

	chars := filterByIDs(allChars, scene.CharacterIDs, func(c models.Character) string { return c.ID })
	objs := filterByIDs(allObjs, scene.ObjectIDs, func(o models.StoryObject) string { return o.ID })
	locs := filterByIDs(allLocs, scene.LocationIDs, func(l models.Location) string { return l.ID })

	rels := allRels
	if len(scene.CharacterIDs) > 0 {
		charSet := make(map[string]bool, len(scene.CharacterIDs))
		for _, cid := range scene.CharacterIDs {
			charSet[cid] = true
		}
		rels = make([]models.CharacterRelationship, 0)
		for _, r := range allRels {
			if charSet[r.SourceCharacterID] || charSet[r.TargetCharacterID] {
				rels = append(rels, r)
			}
		}
	}

	chapters, err := s.ListChaptersByWork(workID, true)
	if err != nil {
		return nil, err
	}
	briefs := make([]models.ChapterBrief, 0, len(chapters))
	for _, ch := range chapters {
		if strings.TrimSpace(ch.Summary) != "" {
			briefs = append(briefs, models.ChapterBrief{
				ChapterID:     ch.ID,
				ChapterNumber: ch.ChapterNumber,
				Title:         ch.Title,
				Summary:       ch.Summary,
			})
		}
	}

	return &models.WorkBibleContext{
		Work:           *work,
		Characters:     chars,
		Objects:        objs,
		Locations:      locs,
		Lore:           lore,
		Events:         events,
		Relationships:  rels,
		HiddenTruths:   truths,
		PriorSummaries: briefs,
	}, nil
}

func filterByIDs[T any](items []T, ids []string, getID func(T) string) []T {
	if len(ids) == 0 {
		return items
	}
	set := make(map[string]bool, len(ids))
	for _, id := range ids {
		set[id] = true
	}
	filtered := make([]T, 0, len(ids))
	for _, it := range items {
		if set[getID(it)] {
			filtered = append(filtered, it)
		}
	}
	return filtered
}

func normalizeNullableID(v *string) *string {
	if v == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*v)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}

func formatCharacterFTS(c models.Character) string {
	return fmt.Sprintf("%s %s %s %s %s %s",
		c.RoleInStory,
		c.Profile.Identity.Appearance,
		c.Profile.Psychology.CoreDesire,
		c.Profile.Psychology.FatalFlaw,
		c.Profile.SocialHistory.Secrets,
		c.Profile.MutableState.CurrentPossessions,
	)
}

func formatLoreFTS(l models.LoreEntry) string {
	return fmt.Sprintf("%s %s %s %s %s",
		l.Category,
		l.Summary,
		l.Details,
		l.RulesAndLimits,
		l.CulturalImpact,
	)
}
