package models

import (
	"strings"
	"time"

	"github.com/kewldan/edu3105/apps/api/internal/httpx"
)

// User is a student account created on first Telegram or passkey login.
type User struct {
	ID         int64  `db:"id" json:"id"`
	WebauthnID []byte `db:"webauthn_id" json:"-"`
	// Name is what the site shows: the admin's DisplayName when set, otherwise TelegramName.
	Name string `db:"name" json:"name"`
	// TelegramName is refreshed from Telegram on every login.
	TelegramName string `db:"telegram_name" json:"telegramName"`
	// DisplayName is "Имя Фамилия" set by the student or an admin; it overrides TelegramName.
	DisplayName string `db:"display_name" json:"displayName"`
	// GroupName is the study group the account belongs to; confirmed by an admin.
	GroupName        string     `db:"group_name" json:"groupName"`
	Approved         bool       `db:"approved" json:"approved"`
	ApprovedAt       *time.Time `db:"approved_at" json:"approvedAt"`
	TelegramID       *int64     `db:"telegram_id" json:"telegramId"`
	TelegramUsername string     `db:"telegram_username" json:"telegramUsername"`
	PhotoURL         string     `db:"photo_url" json:"photoUrl"`
	// ISU is the university student number that links the account to score sheets.
	ISU         string    `db:"isu" json:"isu"`
	CreatedAt   time.Time `db:"created_at" json:"createdAt"`
	LastLoginAt time.Time `db:"last_login_at" json:"lastLoginAt"`
}

// AdminUserInput is what an admin can change about an account.
type AdminUserInput struct {
	DisplayName string `json:"displayName"`
	GroupName   string `json:"groupName"`
	Approved    bool   `json:"approved"`
	// ISU is left as is when omitted; empty unlinks.
	ISU *string `json:"isu"`
}

// Validate normalises and checks the payload.
func (in *AdminUserInput) Validate() error {
	ve := httpx.NewValidation()
	validateISU(ve, in.ISU)
	in.DisplayName = strings.Join(strings.Fields(in.DisplayName), " ")
	in.GroupName = strings.TrimSpace(in.GroupName)
	if n := len([]rune(in.DisplayName)); n > 80 {
		ve.Add("displayName", "Не длиннее 80 символов")
	} else if n == 1 {
		ve.Add("displayName", "Слишком короткое имя")
	}
	if len([]rune(in.GroupName)) > 40 {
		ve.Add("groupName", "Не длиннее 40 символов")
	}
	if !ve.Empty() {
		return ve
	}
	return nil
}

// ProfileInput is what students can change about themselves.
type ProfileInput struct {
	DisplayName string `json:"displayName"`
	// ISU is left as is when omitted; empty unlinks.
	ISU *string `json:"isu"`
}

func validateISU(ve *httpx.ValidationError, isu *string) {
	if isu == nil {
		return
	}
	v, ok := NormalizeISU(*isu)
	*isu = v
	if !ok {
		ve.Add("isu", "Номер ИСУ — от 5 до 7 цифр")
	}
}

// Validate normalises and checks the payload. Empty resets to the Telegram name.
func (in *ProfileInput) Validate() error {
	ve := httpx.NewValidation()
	validateISU(ve, in.ISU)
	in.DisplayName = strings.Join(strings.Fields(in.DisplayName), " ")
	switch n := len([]rune(in.DisplayName)); {
	case n > 80:
		ve.Add("displayName", "Не длиннее 80 символов")
	case n > 0 && len(strings.Fields(in.DisplayName)) < 2:
		ve.Add("displayName", "Укажите имя и фамилию")
	}
	if !ve.Empty() {
		return ve
	}
	return nil
}

// PublicUser is the minimal shape shown to other students.
type PublicUser struct {
	ID       int64  `db:"id" json:"id"`
	Name     string `db:"name" json:"name"`
	PhotoURL string `db:"photo_url" json:"photoUrl"`
	// Group is the study group, e.g. "М3105"; empty until the account is confirmed.
	Group string `db:"group_name" json:"group"`
}

// Public strips private fields.
func (u User) Public() PublicUser {
	return PublicUser{ID: u.ID, Name: u.Name, PhotoURL: u.PhotoURL, Group: u.GroupName}
}

// SameGroup compares group names ignoring case, spaces and a Latin "M" typed
// instead of the Cyrillic "М".
func SameGroup(a, b string) bool {
	return NormalizeGroup(a) != "" && NormalizeGroup(a) == NormalizeGroup(b)
}

// AdminUser adds activity counters for the admin panel.
type AdminUser struct {
	User
	PasskeysCount    int `db:"passkeys_count" json:"passkeysCount"`
	CompletionsCount int `db:"completions_count" json:"completionsCount"`
	SignupsCount     int `db:"signups_count" json:"signupsCount"`
}

// Passkey is a WebAuthn credential (public key only) bound to a user.
type Passkey struct {
	ID         string     `db:"id" json:"id"`
	UserID     int64      `db:"user_id" json:"-"`
	Label      string     `db:"label" json:"label"`
	Credential []byte     `db:"credential" json:"-"`
	CreatedAt  time.Time  `db:"created_at" json:"createdAt"`
	LastUsedAt *time.Time `db:"last_used_at" json:"lastUsedAt"`
}

// PracticeSession is a class where completed labs can be handed in.
type PracticeSession struct {
	// Audience lists who it is for: "stream:1", "group:М3105"; empty is everyone.
	Audience  []string   `db:"audience" json:"audience"`
	ID        int64      `db:"id" json:"id"`
	SubjectID int64      `db:"subject_id" json:"subjectId"`
	StartsAt  time.Time  `db:"starts_at" json:"startsAt"`
	EndsAt    *time.Time `db:"ends_at" json:"endsAt"`
	Location  string     `db:"location" json:"location"`
	Capacity  *int       `db:"capacity" json:"capacity"`
	Note      string     `db:"note" json:"note"`
	CreatedAt time.Time  `db:"created_at" json:"createdAt"`
	UpdatedAt time.Time  `db:"updated_at" json:"updatedAt"`

	SubjectSlug      string `db:"subject_slug" json:"subjectSlug"`
	SubjectName      string `db:"subject_name" json:"subjectName"`
	SubjectShortName string `db:"subject_short_name" json:"subjectShortName"`
	SubjectColor     string `db:"subject_color" json:"subjectColor"`
	SubjectIcon      string `db:"subject_icon" json:"subjectIcon"`
	// SignupsCount is the number of distinct students signed up for
	// defenses; theory mins are counted in TheoryCount.
	SignupsCount int `db:"signups_count" json:"signupsCount"`
	// TheoryMin: the subject has theory mins, students can sign up for them.
	TheoryMin bool `db:"subject_theory_min" json:"theoryMin"`
	// TheoryCount is the number of theory-min signups (student × lab).
	TheoryCount int `db:"theory_count" json:"theoryCount"`
	// QueueManual: the admin has set the order by hand.
	QueueManual bool `db:"queue_manual" json:"-"`
	// QueueFrozen: the order has been frozen and stored in queue_pos.
	QueueFrozen bool `db:"queue_frozen" json:"-"`
	// RuleID is the regular rule the session comes from; nil for a one-off.
	RuleID *int64 `db:"rule_id" json:"ruleId"`
	// OccursOn is the rule's date the session stands for.
	OccursOn *time.Time `db:"occurs_on" json:"-"`
	// Overridden: changed by hand, edits of the rule leave it alone.
	Overridden   bool   `db:"overridden" json:"overridden"`
	Canceled     bool   `db:"canceled" json:"canceled"`
	CancelReason string `db:"cancel_reason" json:"cancelReason"`
}

// PracticeSessionInput is the admin create/update payload.
type PracticeSessionInput struct {
	// Audience lists who it is for: "stream:1", "group:М3105"; empty is everyone.
	Audience  []string   `json:"audience"`
	SubjectID int64      `json:"subjectId"`
	StartsAt  time.Time  `json:"startsAt"`
	EndsAt    *time.Time `json:"endsAt"`
	Location  string     `json:"location"`
	Capacity  *int       `json:"capacity"`
	Note      string     `json:"note"`
	// Canceled cancels or restores the session; nil keeps it as it is. The
	// form leaves it out, a journal snapshot carries it back on a revert.
	Canceled     *bool  `json:"canceled"`
	CancelReason string `json:"cancelReason"`
}

// Validate normalises and checks the payload.
func (in *PracticeSessionInput) Validate() error {
	ve := httpx.NewValidation()
	checkAudience(ve, &in.Audience)
	in.Location = strings.TrimSpace(in.Location)
	in.Note = strings.TrimSpace(in.Note)
	in.CancelReason = strings.TrimSpace(in.CancelReason)
	if in.SubjectID <= 0 {
		ve.Add("subjectId", "Выберите предмет")
	}
	if in.StartsAt.IsZero() {
		ve.Add("startsAt", "Укажите дату и время")
	}
	if in.EndsAt != nil && in.EndsAt.Before(in.StartsAt) {
		ve.Add("endsAt", "Окончание раньше начала")
	}
	if in.Capacity != nil && *in.Capacity <= 0 {
		in.Capacity = nil
	}
	if !ve.Empty() {
		return ve
	}
	return nil
}

// SignupOrderInput is the admin payload that sets the queue order of a session.
type SignupOrderInput struct {
	Entries []struct {
		UserID int64 `json:"userId"`
		LabID  int64 `json:"labId"`
	} `json:"entries"`
}

// Validate checks the payload.
func (in *SignupOrderInput) Validate() error {
	if len(in.Entries) == 0 {
		ve := httpx.NewValidation()
		ve.Add("entries", "Список пуст")
		return ve
	}
	return nil
}

// LabRef is a compact lab reference used in signup lists.
type LabRef struct {
	ID          int64  `db:"id" json:"id"`
	Number      int    `db:"number" json:"number"`
	Title       string `db:"title" json:"title"`
	Slug        string `db:"slug" json:"slug"`
	SubjectSlug string `db:"subject_slug" json:"subjectSlug"`
}

// SignupRow is one (session, user, lab) triple with joined names.
type SignupRow struct {
	SessionID   int64     `db:"session_id" json:"sessionId"`
	UserID      int64     `db:"user_id" json:"userId"`
	UserName    string    `db:"user_name" json:"userName"`
	PhotoURL    string    `db:"photo_url" json:"photoUrl"`
	UserGroup   string    `db:"user_group" json:"userGroup"`
	LabID       int64     `db:"lab_id" json:"labId"`
	LabNumber   int       `db:"lab_number" json:"labNumber"`
	LabTitle    string    `db:"lab_title" json:"labTitle"`
	LabSlug     string    `db:"lab_slug" json:"labSlug"`
	SubjectSlug string    `db:"subject_slug" json:"subjectSlug"`
	CreatedAt   time.Time `db:"created_at" json:"createdAt"`
	// NotReached: the student said this lab was not reached at the previous session.
	NotReached bool `db:"not_reached" json:"-"`
	// Theory: a theory-min signup, not a defense in the queue.
	Theory bool `db:"theory" json:"-"`
}

// Participant groups a student's labs for one session.
type Participant struct {
	User PublicUser `json:"user"`
	Labs []LabRef   `json:"labs"`
}

// QueueEntry is one defense in a session's queue.
type QueueEntry struct {
	User PublicUser `json:"user"`
	Lab  LabRef     `json:"lab"`
	// Reserve: beyond the number of defenses the teacher takes; taken if time allows.
	Reserve bool `json:"reserve"`
	// Carried: left in the reserve last time, so it goes first now.
	Carried bool `json:"carried"`
	// Missed is how many sessions in a row it was left in the reserve (0 if not carried).
	Missed int `json:"missed"`
	// Late: signed up after the freeze, so it went to the end.
	Late bool `json:"late"`
	// NotReached: the student said it was not reached at the previous session
	// and moved it to the front.
	NotReached bool `json:"notReached"`
}

// PracticeSessionView is a session with its queue, public to everyone.
type PracticeSessionView struct {
	PracticeSession
	// Queue is the defenses in hand-in order.
	Queue []QueueEntry `json:"queue"`
	// FreezesAt is when the order stops being reshuffled by new signups.
	FreezesAt time.Time `json:"freezesAt"`
	Frozen    bool      `json:"frozen"`
	// Participants are the students in the order of their first defense.
	Participants []Participant `json:"participants"`
	MyLabIDs     []int64       `json:"myLabIds"`
	// Theory are the students coming to the theory min, with its labs, in
	// the order they signed up. Not a queue: it only shows how many come.
	Theory         []Participant `json:"theory"`
	MyTheoryLabIDs []int64       `json:"myTheoryLabIds"`
	// Full: the main list is taken, new defenses go to the reserve.
	Full bool `json:"full"`
	Past bool `json:"past"`
	// ForMe: the signed-in student may sign up — the session is for everyone,
	// their group or their stream. Always true for guests.
	ForMe         bool     `json:"forMe"`
	AvailableLabs []LabRef `json:"availableLabs"`
	// Swaps are the pending swap requests the signed-in student sent or got.
	Swaps []PracticeSwap `json:"swaps"`
}

// PracticeSwap is a request to trade places in a stored queue: the sender's
// defense (From) for the receiver's (To).
type PracticeSwap struct {
	ID         int64     `db:"id" json:"id"`
	FromUserID int64     `db:"from_user_id" json:"fromUserId"`
	FromLabID  int64     `db:"from_lab_id" json:"fromLabId"`
	ToUserID   int64     `db:"to_user_id" json:"toUserId"`
	ToLabID    int64     `db:"to_lab_id" json:"toLabId"`
	CreatedAt  time.Time `db:"created_at" json:"createdAt"`
	// Incoming: the signed-in student is asked to agree.
	Incoming bool `db:"-" json:"incoming"`
}

// SwapInput asks another student to trade places: my LabID for their WithLabID.
type SwapInput struct {
	LabID      int64 `json:"labId"`
	WithUserID int64 `json:"withUserId"`
	WithLabID  int64 `json:"withLabId"`
}

// Validate checks the payload.
func (in *SwapInput) Validate() error {
	ve := httpx.NewValidation()
	if in.LabID <= 0 {
		ve.Add("labId", "Выберите свою защиту")
	}
	if in.WithUserID <= 0 || in.WithLabID <= 0 {
		ve.Add("withLabId", "Выберите, с кем поменяться")
	}
	if ve.Empty() {
		return nil
	}
	return ve
}

// MySignup is a signup as seen from the student's profile.
type MySignup struct {
	Session PracticeSession `json:"session"`
	Labs    []LabRef        `json:"labs"`
	// TheoryLabs are the labs whose theory min the student comes to.
	TheoryLabs []LabRef `json:"theoryLabs"`
}

// MeResponse is the signed-in student's profile bundle.
type MeResponse struct {
	User            User       `json:"user"`
	CompletedLabIDs []int64    `json:"completedLabIds"`
	Signups         []MySignup `json:"signups"`
	Passkeys        []Passkey  `json:"passkeys"`
	Grades          []MyGrade  `json:"grades"`
	// EditorScopes are the student's editor roles ("stream:1", "group:М3105").
	EditorScopes []string `json:"editorScopes"`
	// BotSubscribed: the bot has a chat with the student and may write to it.
	BotSubscribed bool `json:"botSubscribed"`
}
