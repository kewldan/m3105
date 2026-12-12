package models

import (
	"regexp"
	"strings"
	"time"

	"github.com/kewldan/edu3105/apps/api/internal/httpx"
)

// BarsLink is a student's read-only BARS account. The password is encrypted
// and never leaves the server.
type BarsLink struct {
	UserID   int64      `db:"user_id"`
	ISU      string     `db:"isu"`
	Login    string     `db:"login"`
	Password []byte     `db:"password"`
	Period   string     `db:"period"`
	SyncedAt *time.Time `db:"synced_at"`
	// SyncError is a message for the student; empty after a good sync.
	SyncError string `db:"sync_error"`
	// InRating: the student lets their BARS scores into the public rating.
	InRating  bool      `db:"in_rating"`
	CreatedAt time.Time `db:"created_at"`
}

// BarsGrade is one subject of the student's BARS journal.
type BarsGrade struct {
	PlanID   int64   `db:"plan_id" json:"planId"`
	Name     string  `db:"name" json:"name"`
	Total    float64 `db:"total" json:"total"`
	MaxTotal float64 `db:"max_total" json:"maxTotal"`
	// Mark is the approved result in words; empty until it is approved.
	Mark string `db:"mark" json:"mark"`
	// Columns are the checkpoints, Parts their scores by column key (null —
	// nothing entered yet), as in GradeSource and GradeRow.
	Columns []GradeColumn       `db:"columns" json:"columns"`
	Parts   map[string]*float64 `db:"parts" json:"parts"`
	// ChangedAt is when a teacher last changed a mark, by BARS; null without marks.
	ChangedAt *time.Time `db:"changed_at" json:"changedAt"`
	SubjectID *int64     `db:"subject_id" json:"-"`
	// SourceID is the rating the score goes to; null — the subject has none.
	SourceID *int64 `db:"source_id" json:"sourceId"`
}

// BarsRatingInput switches the student's BARS scores in the rating.
type BarsRatingInput struct {
	InRating bool `json:"inRating"`
}

// BarsState is the BARS block of the student's own profile.
type BarsState struct {
	// Enabled: the integration is on and open to this student.
	Enabled bool `json:"enabled"`
	Linked  bool `json:"linked"`
	// SyncedAt is null until the first sync finishes.
	SyncedAt *time.Time `json:"syncedAt"`
	// InRating: the scores take part in the public rating.
	InRating  bool        `json:"inRating"`
	SyncError string      `json:"syncError"`
	Grades    []BarsGrade `json:"grades"`
}

// BarsConnectInput is either a parent invitation link, by which the site makes
// its own BARS account, or the login of a parent account that already exists.
type BarsConnectInput struct {
	Link     string `json:"link"`
	Login    string `json:"login"`
	Password string `json:"password"`

	// Token is filled by Validate from Link.
	Token string `json:"-"`
}

var barsLinkRe = regexp.MustCompile(`^https://bars\.itmo\.ru/register/([0-9a-fA-F-]{36})/?$`)

// Validate normalises and checks the payload.
func (in *BarsConnectInput) Validate() error {
	ve := httpx.NewValidation()
	in.Link = strings.TrimSpace(in.Link)
	in.Login = strings.TrimSpace(in.Login)
	if in.Link == "" && (in.Login != "" || in.Password != "") {
		if in.Login == "" || len(in.Login) > 255 {
			ve.Add("login", "Укажите логин родительского аккаунта БАРС")
		}
		if in.Password == "" || len(in.Password) > 255 {
			ve.Add("password", "Укажите пароль")
		}
	} else if m := barsLinkRe.FindStringSubmatch(in.Link); m != nil {
		in.Token = m[1]
	} else {
		ve.Add("link", "Нужна ссылка вида https://bars.itmo.ru/register/…")
	}
	if !ve.Empty() {
		return ve
	}
	return nil
}
