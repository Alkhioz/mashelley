package models

import (
	"encoding/json"
	"strings"
)

type Role string

const (
	RoleAdmin  Role = "admin"
	RoleWriter Role = "writer"
	RoleReader Role = "reader"
)

func (r Role) IsValid() bool {
	return r == RoleAdmin || r == RoleWriter || r == RoleReader
}

func (r Role) CanWrite() bool {
	return r == RoleAdmin || r == RoleWriter
}

type WriterLLMConfig struct {
	StyleInstructions string `json:"style_instructions"`
	POVPreference     string `json:"pov_preference"`
	ToneNotes         string `json:"tone_notes"`
	AvoidNotes        string `json:"avoid_notes"`
}

func (w WriterLLMConfig) IsEmpty() bool {
	return strings.TrimSpace(w.StyleInstructions) == "" &&
		strings.TrimSpace(w.POVPreference) == "" &&
		strings.TrimSpace(w.ToneNotes) == "" &&
		strings.TrimSpace(w.AvoidNotes) == ""
}

type WriterConfigSafetyResult struct {
	Safe       bool     `json:"safe"`
	RiskLevel  string   `json:"risk_level"`
	Categories []string `json:"categories"`
	Reason     string   `json:"reason"`
}

type User struct {
	ID           string          `json:"id"`
	Username     string          `json:"username"`
	DisplayName  string          `json:"display_name"`
	Role         Role            `json:"role"`
	IsActive     bool            `json:"is_active"`
	WriterConfig WriterLLMConfig `json:"writer_config"`
	UILanguage   string          `json:"ui_language"`
	UITheme      string          `json:"ui_theme"`
	CreatedAt    string          `json:"created_at"`
	UpdatedAt    string          `json:"updated_at"`
}

type InviteLink struct {
	ID                string `json:"id"`
	Token             string `json:"token"`
	Role              Role   `json:"role"`
	CreatedBy         string `json:"created_by"`
	CreatedByUsername string `json:"created_by_username"`
	ExpiresAt         string `json:"expires_at"`
	CreatedAt         string `json:"created_at"`
}

type Work struct {
	ID                   string            `json:"id"`
	Title                string            `json:"title"`
	Slug                 string            `json:"slug"`
	Genre                string            `json:"genre"`
	Subgenre             string            `json:"subgenre"`
	Language             string            `json:"language"`
	Synopsis             string            `json:"synopsis"`
	Status               string            `json:"status"`
	Tags                 []string          `json:"tags"`
	Metadata             map[string]string `json:"metadata"`
	AuthorID             string            `json:"author_id"`
	AuthorName           string            `json:"author_name"`
	AuthorUsername       string            `json:"author_username"`
	IsPublished          bool              `json:"is_published"`
	HasCover             bool              `json:"has_cover"`
	CoverURL             string            `json:"cover_url,omitempty"`
	ApprovedChapterCount int               `json:"approved_chapter_count"`
	DraftChapterCount    int               `json:"draft_chapter_count,omitempty"`
	CreatedAt            string            `json:"created_at"`
	UpdatedAt            string            `json:"updated_at"`
}

// CharacterProfile holds structured character sheet details.
type CharacterProfile struct {
	Identity struct {
		Age         string `json:"age"`
		Occupation  string `json:"occupation"`
		Origin      string `json:"origin"`
		Appearance  string `json:"appearance"`
		DistMarks   string `json:"distinguishing_marks"`
	} `json:"identity"`
	Physicality struct {
		Build         string `json:"build"`
		GaitPosture   string `json:"gait_posture"`
		Mannerisms    string `json:"mannerisms"`
		HealthLimits  string `json:"health_limits"`
	} `json:"physicality"`
	Psychology struct {
		CoreDesire    string `json:"core_desire"`
		CoreFear      string `json:"core_fear"`
		FatalFlaw     string `json:"fatal_flaw"`
		MoralBoundary string `json:"moral_boundary"`
		BlindSpots    string `json:"blind_spots"`
		UnderPressure string `json:"under_pressure"`
	} `json:"psychology"`
	SocialHistory struct {
		Upbringing    string `json:"upbringing"`
		KeyTrauma     string `json:"key_trauma"`
		Secrets       string `json:"secrets"`
		Allies        string `json:"allies"`
		Rivals        string `json:"rivals"`
		SocialStatus  string `json:"social_status"`
	} `json:"social_history"`
	VoiceDialogue struct {
		Register      string `json:"register"`
		VerbalTics    string `json:"verbal_tics"`
		TabooTopics   string `json:"taboo_topics"`
	} `json:"voice_dialogue"`
	MutableState struct {
		CurrentInjuries    string `json:"current_injuries"`
		CurrentPossessions string `json:"current_possessions"`
		CurrentKnowledge   string `json:"current_knowledge"`
		EmotionalBaseline  string `json:"emotional_baseline"`
	} `json:"mutable_state"`
}

type CharacterCondition struct {
	Name     string `json:"name"`
	Category string `json:"category"` // injury | status_effect | buff | debuff | psychological
	Severity string `json:"severity"` // minor | moderate | severe | critical
	Notes    string `json:"notes"`
	Source   string `json:"source"`
}

type CharacterRPGState struct {
	HealthStatus      string               `json:"health_status"`
	EnergyLevel       string               `json:"energy_level"`
	EmotionalState    string               `json:"emotional_state"`
	Status            string               `json:"status,omitempty"`
	CurrentLocationID *string              `json:"current_location_id,omitempty"`
	Conditions        []CharacterCondition `json:"conditions"`
	Possessions       []string             `json:"possessions"`
	KnownFacts        []string             `json:"known_facts"`
	CustomFlags       map[string]string    `json:"custom_flags"`
}

func NormalizeCharacterRPGState(s CharacterRPGState) CharacterRPGState {
	if s.Conditions == nil {
		s.Conditions = []CharacterCondition{}
	}
	if s.Possessions == nil {
		s.Possessions = []string{}
	}
	if s.KnownFacts == nil {
		s.KnownFacts = []string{}
	}
	if s.CustomFlags == nil {
		s.CustomFlags = map[string]string{}
	}
	return s
}

type Character struct {
	ID                string            `json:"id"`
	WorkID            string            `json:"work_id"`
	Name              string            `json:"name"`
	Aliases           []string          `json:"aliases"`
	RoleInStory       string            `json:"role_in_story"`
	Status            string            `json:"status"`
	CurrentLocationID *string           `json:"current_location_id"`
	Profile           CharacterProfile  `json:"character_profile"`
	RPGState          CharacterRPGState `json:"rpg_state"`
	CreatedAt         string            `json:"created_at"`
	UpdatedAt         string            `json:"updated_at"`
}

type CharacterRelationship struct {
	ID                string `json:"id"`
	WorkID            string `json:"work_id"`
	SourceCharacterID string `json:"source_character_id"`
	TargetCharacterID string `json:"target_character_id"`
	RelationshipType  string `json:"relationship_type"`
	Label             string `json:"label"`
	TrustLevel        int    `json:"trust_level"`
	Status            string `json:"status"`
	IsBidirectional   bool   `json:"is_bidirectional"`
	DynamicNotes      string `json:"dynamic_notes"`
	SharedHistory     string `json:"shared_history"`
	CreatedAt         string `json:"created_at"`
	UpdatedAt         string `json:"updated_at"`
}

type HiddenTruth struct {
	ID                  string   `json:"id"`
	WorkID              string   `json:"work_id"`
	Title               string   `json:"title"`
	TruthContent        string   `json:"truth_content"`
	Status              string   `json:"status"` // hidden | discovered
	RevealConditions    string   `json:"reveal_conditions"`
	ForeshadowingHints  string   `json:"foreshadowing_hints"`
	KnownByCharacterIDs []string `json:"known_by_character_ids"`
	RelatedCharacterIDs []string `json:"related_character_ids"`
	RelatedLocationIDs  []string `json:"related_location_ids"`
	DiscoveredChapterID *string  `json:"discovered_chapter_id,omitempty"`
	CreatedAt           string   `json:"created_at"`
	UpdatedAt           string   `json:"updated_at"`
}

type StoryObject struct {
	ID               string            `json:"id"`
	WorkID           string            `json:"work_id"`
	Name             string            `json:"name"`
	Description      string            `json:"description"`
	Properties       map[string]string `json:"properties"`
	OwnerCharacterID *string           `json:"owner_character_id"`
	LocationID       *string           `json:"location_id"`
	State            string            `json:"state"`
	CreatedAt        string            `json:"created_at"`
	UpdatedAt        string            `json:"updated_at"`
}

type Location struct {
	ID               string  `json:"id"`
	WorkID           string  `json:"work_id"`
	Name             string  `json:"name"`
	Description      string  `json:"description"`
	SensoryDetails   string  `json:"sensory_details"`
	RulesAndLayout   string  `json:"rules_and_layout"`
	ParentLocationID *string `json:"parent_location_id"`
	State            string  `json:"state"`
	CreatedAt        string  `json:"created_at"`
	UpdatedAt        string  `json:"updated_at"`
}

type LoreEntry struct {
	ID                string  `json:"id"`
	WorkID            string  `json:"work_id"`
	Name              string  `json:"name"`
	Category          string  `json:"category"`
	Summary           string  `json:"summary"`
	Details           string  `json:"details"`
	RulesAndLimits    string  `json:"rules_and_limits"`
	CulturalImpact    string  `json:"cultural_impact"`
	RelatedLocationID *string `json:"related_location_id"`
	CreatedAt         string  `json:"created_at"`
	UpdatedAt         string  `json:"updated_at"`
}

type SceneEntities struct {
	CharacterIDs []string `json:"character_ids"`
	ObjectIDs    []string `json:"object_ids"`
	LocationIDs  []string `json:"location_ids"`
}

type BeatItem struct {
	Order             int      `json:"order"`
	FocusActor        string   `json:"focus_actor"`
	Action            string   `json:"action"`
	DialogueSubtext   string   `json:"dialogue_subtext"`
	PhysicalMechanics string   `json:"physical_mechanics"`
	EntitiesUsed      []string `json:"entities_used"`
}

type BeatOutline struct {
	SceneGoal           string     `json:"scene_goal"`
	SettingNotes        string     `json:"setting_notes"`
	Beats               []BeatItem `json:"beats"`
	ContinuityReminders []string   `json:"continuity_reminders"`
}

type DraftChapterResult struct {
	Content     string       `json:"content"`
	BeatOutline *BeatOutline `json:"beat_outline,omitempty"`
	Segments    int          `json:"segments"`
}

type EntityValidation struct {
	EntityType string `json:"entity_type"` // character | object | location
	EntityID   string `json:"entity_id"`
	Name       string `json:"name"`
	Valid      bool   `json:"valid"`
	AppearsIn  bool   `json:"appears_in_prose"`
	Notes      string `json:"notes"`
}

type ContinuityIssue struct {
	Severity    string `json:"severity"` // error | warning
	Category    string `json:"category"` // character | object | location | event | state
	Description string `json:"description"`
	Excerpt     string `json:"excerpt,omitempty"`
}

type AntiSlopIssue struct {
	Rule        string `json:"rule"`
	Severity    string `json:"severity"` // error | warning
	Description string `json:"description"`
	Excerpt     string `json:"excerpt,omitempty"`
}

type ValidationReport struct {
	OverallPass         bool               `json:"overall_pass"`
	DeterministicChecks []ContinuityIssue  `json:"deterministic_checks"`
	EntityValidations   []EntityValidation `json:"entity_validations"`
	ContinuityIssues    []ContinuityIssue  `json:"continuity_issues"`
	AntiSlopIssues      []AntiSlopIssue    `json:"anti_slop_issues"`
	LLMReviewed         bool               `json:"llm_reviewed"`
	RawNotes            string             `json:"raw_notes,omitempty"`
}

type ProposedEvent struct {
	Title        string   `json:"title"`
	InWorldTime  string   `json:"in_world_time"`
	Description  string   `json:"description"`
	LocationID   *string  `json:"location_id"`
	CharacterIDs []string `json:"character_ids"`
	ObjectIDs    []string `json:"object_ids"`
	Consequences string   `json:"consequences"`
	Accepted     bool     `json:"accepted"`
}

type ProposedStateUpdate struct {
	EntityType string `json:"entity_type"` // character | object | location
	EntityID   string `json:"entity_id"`
	EntityName string `json:"entity_name"`
	Field      string `json:"field"`
	NewValue   string `json:"new_value"`
	Reason     string `json:"reason"`
	Accepted   bool   `json:"accepted"`
}

type ChapterSummaryResult struct {
	Summary             string                `json:"summary"`
	ProposedEvents      []ProposedEvent       `json:"proposed_events"`
	ProposedStateUpdate []ProposedStateUpdate `json:"proposed_state_updates"`
}

type Chapter struct {
	ID                   string                `json:"id"`
	WorkID               string                `json:"work_id"`
	ChapterNumber        int                   `json:"chapter_number"`
	Title                string                `json:"title"`
	Status               string                `json:"status"`
	Content              string                `json:"content"`
	BeatOutline          *BeatOutline          `json:"beat_outline,omitempty"`
	SceneEntities        SceneEntities         `json:"scene_entities"`
	ValidationReport     *ValidationReport     `json:"validation_report,omitempty"`
	Summary              string                `json:"summary"`
	ProposedEvents       []ProposedEvent       `json:"proposed_events"`
	ProposedStateUpdates []ProposedStateUpdate `json:"proposed_state_updates"`
	AuthorID             string                `json:"author_id"`
	ApprovedBy           *string               `json:"approved_by,omitempty"`
	ApprovedAt           *string               `json:"approved_at,omitempty"`
	CreatedAt            string                `json:"created_at"`
	UpdatedAt            string                `json:"updated_at"`
}

type StoryEvent struct {
	ID            string   `json:"id"`
	WorkID        string   `json:"work_id"`
	ChapterID     *string  `json:"chapter_id"`
	SequenceOrder int      `json:"sequence_order"`
	InWorldTime   string   `json:"in_world_time"`
	Title         string   `json:"title"`
	Description   string   `json:"description"`
	LocationID    *string  `json:"location_id"`
	CharacterIDs  []string `json:"character_ids"`
	ObjectIDs     []string `json:"object_ids"`
	Consequences  string   `json:"consequences"`
	CreatedAt     string   `json:"created_at"`
}

type ModelRole string

const (
	ModelRoleBeatPlanner    ModelRole = "beat_planner"
	ModelRoleProseDrafter   ModelRole = "prose_drafter"
	ModelRoleValidator      ModelRole = "validator"
	ModelRoleSummarizer     ModelRole = "summarizer"
	ModelRoleEditorCritique ModelRole = "editor_critique"
	ModelRoleEmbeddings     ModelRole = "embeddings"
	ModelRoleBibleAssistant ModelRole = "bible_assistant"
	ModelRoleCoverGenerator ModelRole = "cover_generator"
	ModelRolePromptGuard    ModelRole = "prompt_guard"
)

func (m ModelRole) IsValid() bool {
	switch m {
	case ModelRoleBeatPlanner, ModelRoleProseDrafter, ModelRoleValidator, ModelRoleSummarizer, ModelRoleEditorCritique, ModelRoleEmbeddings, ModelRoleBibleAssistant, ModelRoleCoverGenerator, ModelRolePromptGuard:
		return true
	}
	return false
}

type CoverGenerationInput struct {
	IncludeSynopsis bool     `json:"include_synopsis"`
	CharacterIDs    []string `json:"character_ids"`
	LocationIDs     []string `json:"location_ids"`
	ObjectIDs       []string `json:"object_ids"`
	LoreIDs         []string `json:"lore_ids"`
	StyleNotes      string   `json:"style_notes"`
	CustomPrompt    string   `json:"custom_prompt"`
}

type BibleEntityType string

const (
	BibleEntityCharacter BibleEntityType = "character"
	BibleEntityObject    BibleEntityType = "object"
	BibleEntityLocation  BibleEntityType = "location"
	BibleEntityEvent     BibleEntityType = "event"
	BibleEntityLore      BibleEntityType = "lore"
)

type BibleCharacterDraft struct {
	Name              string           `json:"name"`
	Aliases           []string         `json:"aliases"`
	RoleInStory       string           `json:"role_in_story"`
	Status            string           `json:"status"`
	CurrentLocationID *string          `json:"current_location_id"`
	Profile           CharacterProfile `json:"character_profile"`
}

type BibleObjectDraft struct {
	Name             string            `json:"name"`
	Description      string            `json:"description"`
	State            string            `json:"state"`
	OwnerCharacterID *string           `json:"owner_character_id"`
	LocationID       *string           `json:"location_id"`
	Properties       map[string]string `json:"properties"`
}

type BibleLocationDraft struct {
	Name             string  `json:"name"`
	Description      string  `json:"description"`
	SensoryDetails   string  `json:"sensory_details"`
	RulesAndLayout   string  `json:"rules_and_layout"`
	ParentLocationID *string `json:"parent_location_id"`
	State            string  `json:"state"`
}

type BibleEventDraft struct {
	Title        string   `json:"title"`
	InWorldTime  string   `json:"in_world_time"`
	Description  string   `json:"description"`
	Consequences string   `json:"consequences"`
	LocationID   *string  `json:"location_id"`
	CharacterIDs []string `json:"character_ids"`
	ObjectIDs    []string `json:"object_ids"`
}

type BibleLoreDraft struct {
	Name              string  `json:"name"`
	Category          string  `json:"category"`
	Summary           string  `json:"summary"`
	Details           string  `json:"details"`
	RulesAndLimits    string  `json:"rules_and_limits"`
	CulturalImpact    string  `json:"cultural_impact"`
	RelatedLocationID *string `json:"related_location_id"`
}

type WorkDraft struct {
	Title    string   `json:"title"`
	Genre    string   `json:"genre"`
	Subgenre string   `json:"subgenre"`
	Language string   `json:"language"`
	Synopsis string   `json:"synopsis"`
	Tags     []string `json:"tags"`
	Notes    string   `json:"notes"`
}

type SeedItem struct {
	NameHint string `json:"name_hint"`
	Notes    string `json:"notes"`
}

type SeedPlan struct {
	Locations  []SeedItem `json:"locations"`
	Characters []SeedItem `json:"characters"`
	Objects    []SeedItem `json:"objects"`
	Lore       []SeedItem `json:"lore"`
}

type SeedOptions struct {
	CharactersCount    int  `json:"characters_count,omitempty"`
	LocationsCount     int  `json:"locations_count,omitempty"`
	ObjectsCount       int  `json:"objects_count,omitempty"`
	LoreCount          int  `json:"lore_count,omitempty"`
	IncludeProtagonist bool `json:"include_protagonist,omitempty"`
	IncludeVillain     bool `json:"include_villain,omitempty"`
	IncludeMentor      bool `json:"include_mentor,omitempty"`
	IncludeAlly        bool `json:"include_ally,omitempty"`
	IncludeFaction     bool `json:"include_faction,omitempty"`
	IncludeMagicOrTech bool `json:"include_magic_or_tech,omitempty"`
	IncludeMysteryHook bool `json:"include_mystery_hook,omitempty"`
}

func (o SeedOptions) HasConstraints() bool {
	return o.CharactersCount > 0 ||
		o.LocationsCount > 0 ||
		o.ObjectsCount > 0 ||
		o.LoreCount > 0 ||
		o.IncludeProtagonist ||
		o.IncludeVillain ||
		o.IncludeMentor ||
		o.IncludeAlly ||
		o.IncludeFaction ||
		o.IncludeMagicOrTech ||
		o.IncludeMysteryHook
}

type ModelConfig struct {
	Role              ModelRole `json:"role"`
	ProviderURL       string    `json:"provider_url"`
	ModelID           string    `json:"model_id"`
	Temperature       float64   `json:"temperature"`
	MaxTokens         int       `json:"max_tokens"`
	ForceJSON         bool      `json:"force_json"`
	HasAPIKeyOverride bool      `json:"has_api_key_override"`
	APIKeyOverride    string    `json:"-"`
	UpdatedAt         string    `json:"updated_at"`
}

type MemorySearchResult struct {
	SourceType string  `json:"source_type"`
	SourceID   string  `json:"source_id"`
	Title      string  `json:"title"`
	Content    string  `json:"content"`
	Score      float64 `json:"score"`
}

type WorkBibleContext struct {
	Work                   Work                    `json:"work"`
	Characters             []Character             `json:"characters"`
	Objects                []StoryObject           `json:"objects"`
	Locations              []Location              `json:"locations"`
	Lore                   []LoreEntry             `json:"lore"`
	Events                 []StoryEvent            `json:"events"`
	Relationships          []CharacterRelationship `json:"relationships"`
	HiddenTruths           []HiddenTruth           `json:"hidden_truths"`
	PriorSummaries         []ChapterBrief          `json:"prior_summaries"`
	OverriddenCharacterIDs map[string]bool         `json:"-"`
}

type ChapterBrief struct {
	ChapterID     string `json:"chapter_id"`
	ChapterNumber int    `json:"chapter_number"`
	Title         string `json:"title"`
	Summary       string `json:"summary"`
}

type AIUsageLimit struct {
	ID            string  `json:"id"`
	UserID        string  `json:"user_id"`
	Label         string  `json:"label"`
	MaxCostUSD    float64 `json:"max_cost_usd"`
	WindowSeconds int64   `json:"window_seconds"`
	Enabled       bool    `json:"enabled"`
	CreatedAt     string  `json:"created_at"`
	UpdatedAt     string  `json:"updated_at"`
}

type AIUsageEvent struct {
	ID               string    `json:"id"`
	UserID           string    `json:"user_id"`
	Role             ModelRole `json:"role"`
	ModelID          string    `json:"model_id"`
	PromptTokens     int       `json:"prompt_tokens"`
	CompletionTokens int       `json:"completion_tokens"`
	TotalTokens      int       `json:"total_tokens"`
	CostUSD          float64   `json:"cost_usd"`
	CostSource       string    `json:"cost_source"`
	CreatedAt        string    `json:"created_at"`
}

type AIUsageWindowStatus struct {
	LimitID           string  `json:"limit_id"`
	Label             string  `json:"label"`
	MaxCostUSD        float64 `json:"max_cost_usd"`
	WindowSeconds     int64   `json:"window_seconds"`
	Enabled           bool    `json:"enabled"`
	SpentUSD          float64 `json:"spent_usd"`
	RemainingUSD      float64 `json:"remaining_usd"`
	PercentUsed       float64 `json:"percent_used"`
	RequestCount      int     `json:"request_count"`
	TotalTokens       int     `json:"total_tokens"`
	Exceeded          bool    `json:"exceeded"`
	RetryAfterSeconds int64   `json:"retry_after_seconds"`
}

type UserAIUsageSummary struct {
	User                  User                  `json:"user"`
	Limits                []AIUsageLimit        `json:"limits"`
	Windows               []AIUsageWindowStatus `json:"windows"`
	TotalSpentUSD         float64               `json:"total_spent_usd"`
	TotalPromptTokens     int                   `json:"total_prompt_tokens"`
	TotalCompletionTokens int                   `json:"total_completion_tokens"`
	TotalTokens           int                   `json:"total_tokens"`
	TotalRequests         int                   `json:"total_requests"`
	IsLimited             bool                  `json:"is_limited"`
}

func MarshalJSONString(v any, fallback string) string {
	b, err := json.Marshal(v)
	if err != nil {
		return fallback
	}
	return string(b)
}
