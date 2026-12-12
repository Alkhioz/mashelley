package store

import (
	"database/sql"
	"errors"
	"net/url"
	"regexp"
	"strings"

	"github.com/google/uuid"

	"mashelley/backend/internal/models"
)

var nonSlugRe = regexp.MustCompile(`[^a-z0-9]+`)

type CreateWorkInput struct {
	Title    string            `json:"title"`
	Genre    string            `json:"genre"`
	Subgenre string            `json:"subgenre"`
	Language string            `json:"language"`
	Synopsis string            `json:"synopsis"`
	Status   string            `json:"status"`
	Tags     []string          `json:"tags"`
	Metadata map[string]string `json:"metadata"`
	AuthorID string            `json:"-"`
}

type UpdateWorkInput struct {
	Title       *string            `json:"title"`
	Genre       *string            `json:"genre"`
	Subgenre    *string            `json:"subgenre"`
	Language    *string            `json:"language"`
	Synopsis    *string            `json:"synopsis"`
	Status      *string            `json:"status"`
	IsPublished *bool              `json:"is_published"`
	AuthorID    *string            `json:"author_id"`
	Tags        *[]string          `json:"tags"`
	Metadata    *map[string]string `json:"metadata"`
}

func slugify(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	s = nonSlugRe.ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	if s == "" {
		s = "work"
	}
	return s
}

func (s *Store) CreateWork(in CreateWorkInput) (*models.Work, error) {
	title := strings.TrimSpace(in.Title)
	if title == "" {
		return nil, errors.New("title is required")
	}
	lang := strings.TrimSpace(strings.ToLower(in.Language))
	if lang == "" {
		lang = "en"
	}
	status := strings.TrimSpace(strings.ToLower(in.Status))
	if status == "" {
		status = "ongoing"
	}
	tags := in.Tags
	if tags == nil {
		tags = []string{}
	}
	meta := in.Metadata
	if meta == nil {
		meta = map[string]string{}
	}

	id := uuid.NewString()
	slug := slugify(title) + "-" + id[:6]
	now := nowUTC()

	w := &models.Work{
		ID:        id,
		Title:     title,
		Slug:      slug,
		Genre:     strings.TrimSpace(in.Genre),
		Subgenre:  strings.TrimSpace(in.Subgenre),
		Language:  lang,
		Synopsis:  strings.TrimSpace(in.Synopsis),
		Status:    status,
		Tags:      tags,
		Metadata:  meta,
		AuthorID:  in.AuthorID,
		CreatedAt: now,
		UpdatedAt: now,
	}

	_, err := s.DB.Exec(`
		INSERT INTO works (id, title, slug, genre, subgenre, language, synopsis, status, tags_json, metadata_json, author_id, is_published, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
	`, w.ID, w.Title, w.Slug, w.Genre, w.Subgenre, w.Language, w.Synopsis, w.Status,
		models.MarshalJSONString(w.Tags, "[]"),
		models.MarshalJSONString(w.Metadata, "{}"),
		w.AuthorID, w.CreatedAt, w.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	return s.GetWorkByID(id, true)
}

func buildWorkCoverURL(workID, updatedAt string, hasCover bool) string {
	if !hasCover {
		return ""
	}
	return "/api/works/" + workID + "/cover?v=" + url.QueryEscape(updatedAt)
}

func (s *Store) ListWorks(viewer models.User) ([]models.Work, error) {
	query := `
		SELECT w.id, w.title, w.slug, w.genre, w.subgenre, w.language, w.synopsis, w.status, w.tags_json, w.metadata_json,
		       w.author_id, COALESCE(NULLIF(u.display_name, ''), u.username), u.username,
		       w.is_published, (w.cover_image != '') AS has_cover,
		       w.created_at, w.updated_at,
		       COALESCE((SELECT COUNT(*) FROM chapters c WHERE c.work_id = w.id AND c.status = 'approved'), 0),
		       COALESCE((SELECT COUNT(*) FROM chapters c WHERE c.work_id = w.id AND c.status = 'draft'), 0)
		FROM works w
		JOIN users u ON u.id = w.author_id
	`
	var args []any
	switch viewer.Role {
	case models.RoleAdmin:
		// Admins see all works (published and unpublished).
	case models.RoleWriter:
		query += ` WHERE (w.is_published = 1 OR w.author_id = ?)`
		args = append(args, viewer.ID)
	default:
		query += ` WHERE w.is_published = 1`
	}
	query += ` ORDER BY w.updated_at DESC`

	rows, err := s.DB.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	works := make([]models.Work, 0)
	for rows.Next() {
		var w models.Work
		var tagsRaw, metaRaw string
		var draftCount, isPubInt, hasCoverInt int
		if err := rows.Scan(
			&w.ID, &w.Title, &w.Slug, &w.Genre, &w.Subgenre, &w.Language, &w.Synopsis, &w.Status,
			&tagsRaw, &metaRaw, &w.AuthorID, &w.AuthorName, &w.AuthorUsername,
			&isPubInt, &hasCoverInt, &w.CreatedAt, &w.UpdatedAt,
			&w.ApprovedChapterCount, &draftCount,
		); err != nil {
			return nil, err
		}
		w.IsPublished = isPubInt == 1
		w.HasCover = hasCoverInt == 1
		w.CoverURL = buildWorkCoverURL(w.ID, w.UpdatedAt, w.HasCover)
		if viewer.Role == models.RoleAdmin || w.AuthorID == viewer.ID {
			w.DraftChapterCount = draftCount
		}
		w.Tags = unmarshalOrDefault(tagsRaw, []string{})
		w.Metadata = unmarshalOrDefault(metaRaw, map[string]string{})
		works = append(works, w)
	}
	return works, rows.Err()
}

func (s *Store) GetWorkByID(id string, includeDraftCounts bool) (*models.Work, error) {
	var w models.Work
	var tagsRaw, metaRaw string
	var draftCount, isPubInt, hasCoverInt int
	err := s.DB.QueryRow(`
		SELECT w.id, w.title, w.slug, w.genre, w.subgenre, w.language, w.synopsis, w.status, w.tags_json, w.metadata_json,
		       w.author_id, COALESCE(NULLIF(u.display_name, ''), u.username), u.username,
		       w.is_published, (w.cover_image != '') AS has_cover,
		       w.created_at, w.updated_at,
		       COALESCE((SELECT COUNT(*) FROM chapters c WHERE c.work_id = w.id AND c.status = 'approved'), 0),
		       COALESCE((SELECT COUNT(*) FROM chapters c WHERE c.work_id = w.id AND c.status = 'draft'), 0)
		FROM works w
		JOIN users u ON u.id = w.author_id
		WHERE w.id = ?
	`, id).Scan(
		&w.ID, &w.Title, &w.Slug, &w.Genre, &w.Subgenre, &w.Language, &w.Synopsis, &w.Status,
		&tagsRaw, &metaRaw, &w.AuthorID, &w.AuthorName, &w.AuthorUsername,
		&isPubInt, &hasCoverInt, &w.CreatedAt, &w.UpdatedAt,
		&w.ApprovedChapterCount, &draftCount,
	)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	w.IsPublished = isPubInt == 1
	w.HasCover = hasCoverInt == 1
	w.CoverURL = buildWorkCoverURL(w.ID, w.UpdatedAt, w.HasCover)
	if includeDraftCounts {
		w.DraftChapterCount = draftCount
	}
	w.Tags = unmarshalOrDefault(tagsRaw, []string{})
	w.Metadata = unmarshalOrDefault(metaRaw, map[string]string{})
	return &w, nil
}

func (s *Store) UpdateWork(id string, in UpdateWorkInput) (*models.Work, error) {
	w, err := s.GetWorkByID(id, true)
	if err != nil {
		return nil, err
	}
	if in.Title != nil {
		t := strings.TrimSpace(*in.Title)
		if t == "" {
			return nil, errors.New("title cannot be empty")
		}
		w.Title = t
	}
	if in.Genre != nil {
		w.Genre = strings.TrimSpace(*in.Genre)
	}
	if in.Subgenre != nil {
		w.Subgenre = strings.TrimSpace(*in.Subgenre)
	}
	if in.Language != nil {
		w.Language = strings.TrimSpace(strings.ToLower(*in.Language))
	}
	if in.Synopsis != nil {
		w.Synopsis = strings.TrimSpace(*in.Synopsis)
	}
	if in.Status != nil {
		w.Status = strings.TrimSpace(strings.ToLower(*in.Status))
	}
	if in.IsPublished != nil {
		w.IsPublished = *in.IsPublished
	}
	if in.AuthorID != nil {
		a := strings.TrimSpace(*in.AuthorID)
		if a != "" {
			w.AuthorID = a
		}
	}
	if in.Tags != nil {
		w.Tags = *in.Tags
	}
	if in.Metadata != nil {
		w.Metadata = *in.Metadata
	}
	w.UpdatedAt = nowUTC()

	_, err = s.DB.Exec(`
		UPDATE works
		SET title = ?, genre = ?, subgenre = ?, language = ?, synopsis = ?, status = ?, is_published = ?, author_id = ?, tags_json = ?, metadata_json = ?, updated_at = ?
		WHERE id = ?
	`, w.Title, w.Genre, w.Subgenre, w.Language, w.Synopsis, w.Status, boolToInt(w.IsPublished), w.AuthorID,
		models.MarshalJSONString(w.Tags, "[]"),
		models.MarshalJSONString(w.Metadata, "{}"),
		w.UpdatedAt, id,
	)
	if err != nil {
		return nil, err
	}
	return s.GetWorkByID(id, true)
}

func (s *Store) GetWorkCover(id string) (string, error) {
	var cover string
	err := s.DB.QueryRow(`SELECT cover_image FROM works WHERE id = ?`, id).Scan(&cover)
	if err == sql.ErrNoRows {
		return "", ErrNotFound
	}
	if err != nil {
		return "", err
	}
	return cover, nil
}

func (s *Store) SetWorkCover(id, coverImage string) (*models.Work, error) {
	now := nowUTC()
	res, err := s.DB.Exec(`UPDATE works SET cover_image = ?, updated_at = ? WHERE id = ?`, coverImage, now, id)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, ErrNotFound
	}
	return s.GetWorkByID(id, true)
}

func (s *Store) DeleteWork(id string) error {
	res, err := s.DB.Exec(`DELETE FROM works WHERE id = ?`, id)
	if err != nil {
		return err
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		return ErrNotFound
	}
	_, _ = s.DB.Exec(`DELETE FROM memory_fts WHERE work_id = ?`, id)
	return nil
}
