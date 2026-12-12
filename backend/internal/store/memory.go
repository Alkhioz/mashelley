package store

import (
	"encoding/binary"
	"math"
	"sort"
	"strings"

	"github.com/google/uuid"

	"mashelley/backend/internal/models"
)

func (s *Store) UpsertFTS(workID, sourceType, sourceID, title, content string) error {
	if err := s.DeleteFTS(workID, sourceType, sourceID); err != nil {
		return err
	}
	_, err := s.DB.Exec(
		`INSERT INTO memory_fts (work_id, source_type, source_id, title, content) VALUES (?, ?, ?, ?, ?)`,
		workID, sourceType, sourceID, title, content,
	)
	return err
}

func (s *Store) DeleteFTS(workID, sourceType, sourceID string) error {
	_, err := s.DB.Exec(
		`DELETE FROM memory_fts WHERE work_id = ? AND source_type = ? AND source_id = ?`,
		workID, sourceType, sourceID,
	)
	return err
}

func (s *Store) SearchFTS(workID, query string, limit int) ([]models.MemorySearchResult, error) {
	if limit <= 0 {
		limit = 8
	}
	cleaned := sanitizeFTSQuery(query)
	if cleaned == "" {
		return []models.MemorySearchResult{}, nil
	}

	rows, err := s.DB.Query(`
		SELECT source_type, source_id, title, content, -bm25(memory_fts) AS score
		FROM memory_fts
		WHERE work_id = ? AND memory_fts MATCH ?
		ORDER BY score DESC
		LIMIT ?
	`, workID, cleaned, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]models.MemorySearchResult, 0)
	for rows.Next() {
		var r models.MemorySearchResult
		if err := rows.Scan(&r.SourceType, &r.SourceID, &r.Title, &r.Content, &r.Score); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Store) UpsertEmbedding(workID, sourceType, sourceID, contentText, modelID string, vec []float32) error {
	if len(vec) == 0 {
		return nil
	}
	blob := encodeFloat32Slice(vec)
	now := nowUTC()
	_, err := s.DB.Exec(`
		INSERT INTO memory_embeddings (id, work_id, source_type, source_id, content_text, embedding_blob, model_id, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(work_id, source_type, source_id) DO UPDATE SET
			content_text = excluded.content_text,
			embedding_blob = excluded.embedding_blob,
			model_id = excluded.model_id,
			updated_at = excluded.updated_at
	`, uuid.NewString(), workID, sourceType, sourceID, contentText, blob, modelID, now)
	return err
}

func (s *Store) SearchEmbeddings(workID string, queryVec []float32, limit int) ([]models.MemorySearchResult, error) {
	if len(queryVec) == 0 {
		return []models.MemorySearchResult{}, nil
	}
	if limit <= 0 {
		limit = 6
	}
	rows, err := s.DB.Query(`
		SELECT source_type, source_id, content_text, embedding_blob
		FROM memory_embeddings WHERE work_id = ?
	`, workID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	results := make([]models.MemorySearchResult, 0)
	for rows.Next() {
		var sourceType, sourceID, contentText string
		var blob []byte
		if err := rows.Scan(&sourceType, &sourceID, &contentText, &blob); err != nil {
			return nil, err
		}
		vec := decodeFloat32Slice(blob)
		if len(vec) != len(queryVec) {
			continue
		}
		sim := cosineSimilarity(queryVec, vec)
		results = append(results, models.MemorySearchResult{
			SourceType: sourceType,
			SourceID:   sourceID,
			Title:      sourceType,
			Content:    contentText,
			Score:      sim,
		})
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	sort.Slice(results, func(i, j int) bool {
		return results[i].Score > results[j].Score
	})
	if len(results) > limit {
		results = results[:limit]
	}
	return results, nil
}

func encodeFloat32Slice(vec []float32) []byte {
	buf := make([]byte, len(vec)*4)
	for i, f := range vec {
		binary.LittleEndian.PutUint32(buf[i*4:(i+1)*4], math.Float32bits(f))
	}
	return buf
}

func decodeFloat32Slice(buf []byte) []float32 {
	if len(buf)%4 != 0 {
		return nil
	}
	vec := make([]float32, len(buf)/4)
	for i := range vec {
		vec[i] = math.Float32frombits(binary.LittleEndian.Uint32(buf[i*4 : (i+1)*4]))
	}
	return vec
}

func cosineSimilarity(a, b []float32) float64 {
	var dot, normA, normB float64
	for i := range a {
		fa, fb := float64(a[i]), float64(b[i])
		dot += fa * fb
		normA += fa * fa
		normB += fb * fb
	}
	if normA == 0 || normB == 0 {
		return 0
	}
	return dot / (math.Sqrt(normA) * math.Sqrt(normB))
}

func sanitizeFTSQuery(q string) string {
	fields := strings.Fields(q)
	if len(fields) == 0 {
		return ""
	}
	tokens := make([]string, 0, len(fields))
	for _, f := range fields {
		cleaned := strings.Map(func(r rune) rune {
			if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r >= 0x00C0 {
				return r
			}
			return -1
		}, f)
		if cleaned != "" {
			tokens = append(tokens, cleaned+"*")
		}
	}
	return strings.Join(tokens, " OR ")
}
