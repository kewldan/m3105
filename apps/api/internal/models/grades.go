package models

import (
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"

	"github.com/kewldan/edu3105/apps/api/internal/httpx"
)

// GradeColumn is a sheet column shown as part of the score breakdown.
type GradeColumn struct {
	// Key identifies the part in GradeRow.Parts; stable across header renames.
	Key   string `json:"key"`
	Label string `json:"label"`
	// Header is the column title in the sheet (the first match wins).
	Header string `json:"header"`
	// Max is the most the part can give; 0 when unknown.
	Max float64 `json:"max"`
	// SourceID is set only on the course rating's columns: the subject's
	// source whose total the column is. Never stored.
	SourceID int64 `json:"sourceId,omitempty"`
	// Pending is where the column's score waits before the teacher counts it.
	Pending *GradePending `json:"pending,omitempty"`
	// Bars is the title of the same work in BARS, letter for letter; empty —
	// BARS has no such work. Columns with one title are parts of one BARS work.
	Bars string `json:"bars,omitempty"`
}

// GradePending points at a score the teacher has graded but not counted yet:
// a homework tab where the tasks are scored, while the summary tab keeps 0
// until the flag column says the work is defended. The site shows it next to
// the counted score and leaves it out of the total.
type GradePending struct {
	// Tab is the tab's name, matched exactly.
	Tab string `json:"tab"`
	// Header is the column with the score on that tab.
	Header string `json:"header"`
	// Done is the column whose TRUE means the score is counted; empty — the
	// score is pending whenever it is more than the counted one.
	Done string `json:"done"`
}

// GradeSource is an external spreadsheet with scores for one subject.
type GradeSource struct {
	ID            int64         `db:"id" json:"id"`
	SubjectID     int64         `db:"subject_id" json:"subjectId"`
	Title         string        `db:"title" json:"title"`
	SpreadsheetID string        `db:"spreadsheet_id" json:"spreadsheetId"`
	TabPattern    string        `db:"tab_pattern" json:"tabPattern"`
	NameColumn    string        `db:"name_column" json:"nameColumn"`
	IDColumn      string        `db:"id_column" json:"idColumn"`
	GroupColumn   string        `db:"group_column" json:"groupColumn"`
	TotalColumn   string        `db:"total_column" json:"totalColumn"`
	MaxTotal      float64       `db:"max_total" json:"maxTotal"`
	Columns       []GradeColumn `db:"columns" json:"columns"`
	Scheme        GradeScheme   `db:"scheme" json:"scheme"`
	SyncMinutes   int           `db:"sync_minutes" json:"syncMinutes"`
	// FastUntil: until then the sheet syncs every few minutes instead.
	FastUntil *time.Time `db:"fast_until" json:"fastUntil"`
	Enabled   bool       `db:"enabled" json:"enabled"`
	// MembersOnly: only students whose ISU is in the sheet see the source.
	MembersOnly bool `db:"members_only" json:"membersOnly"`
	// PassFail: the subject ends in a pass, not a letter grade.
	PassFail bool `db:"pass_fail" json:"passFail"`
	// ExamMax is the most the exam gives; 0 — no exam ahead, no forecast.
	ExamMax float64 `db:"exam_max" json:"examMax"`
	// ExamAdmission is the total needed to be let in to the exam; 0 — none.
	ExamAdmission float64 `db:"exam_admission" json:"examAdmission"`
	// ParentID: the source this one is part of. Its sheet is read with its
	// own headers when the parent syncs, the rows and the columns it adds go
	// to the parent, and the site shows only the parent.
	ParentID  *int64     `db:"parent_id" json:"parentId,omitempty"`
	SyncedAt  *time.Time `db:"synced_at" json:"syncedAt"`
	SyncError string     `db:"sync_error" json:"syncError"`
	RowsCount int        `db:"rows_count" json:"rowsCount"`
	CreatedAt time.Time  `db:"created_at" json:"createdAt"`
	UpdatedAt time.Time  `db:"updated_at" json:"updatedAt"`

	SubjectSlug  string `db:"subject_slug" json:"subjectSlug"`
	SubjectName  string `db:"subject_name" json:"subjectName"`
	SubjectColor string `db:"subject_color" json:"subjectColor"`
	SubjectIcon  string `db:"subject_icon" json:"subjectIcon"`
	// Semester is the subject's.
	Semester int `db:"semester" json:"semester"`
	// LinkedCount is how many rows belong to site accounts (admin only).
	LinkedCount int `db:"linked_count" json:"linkedCount"`
}

// Label is what the site calls the source: its title or the subject name.
func (s GradeSource) Label() string {
	if s.Title != "" {
		return s.Title
	}
	return s.SubjectName
}

// GradeSourceInput is the admin create/update payload.
type GradeSourceInput struct {
	SubjectID int64  `json:"subjectId"`
	Title     string `json:"title"`
	// Spreadsheet accepts the full Google Sheets link or the bare id.
	Spreadsheet string        `json:"spreadsheet"`
	TabPattern  string        `json:"tabPattern"`
	NameColumn  string        `json:"nameColumn"`
	IDColumn    string        `json:"idColumn"`
	GroupColumn string        `json:"groupColumn"`
	TotalColumn string        `json:"totalColumn"`
	MaxTotal    float64       `json:"maxTotal"`
	Columns     []GradeColumn `json:"columns"`
	Scheme      GradeScheme   `json:"scheme"`
	SyncMinutes int           `json:"syncMinutes"`
	// FastUntil: until then the sheet syncs every few minutes; null — never.
	FastUntil   *time.Time `json:"fastUntil"`
	Enabled     bool       `json:"enabled"`
	MembersOnly bool       `json:"membersOnly"`
	PassFail    bool       `json:"passFail"`
	// ExamMax and ExamAdmission, see GradeSource.
	ExamMax       float64 `json:"examMax"`
	ExamAdmission float64 `json:"examAdmission"`
	// ParentID makes the source a part of another one of the same subject.
	ParentID *int64 `json:"parentId"`

	// SpreadsheetID is filled by Validate from Spreadsheet.
	SpreadsheetID string `json:"-"`
}

var (
	spreadsheetURLRe = regexp.MustCompile(`/spreadsheets/d/([A-Za-z0-9_-]{20,})`)
	spreadsheetIDRe  = regexp.MustCompile(`^[A-Za-z0-9_-]{20,}$`)
	columnKeyRe      = regexp.MustCompile(`^[a-z0-9_]{1,32}$`)
)

// Validate normalises and checks the payload.
func (in *GradeSourceInput) Validate() error {
	ve := httpx.NewValidation()
	in.Title = strings.TrimSpace(in.Title)
	in.Spreadsheet = strings.TrimSpace(in.Spreadsheet)
	in.TabPattern = strings.TrimSpace(in.TabPattern)
	in.NameColumn = strings.TrimSpace(in.NameColumn)
	in.IDColumn = strings.TrimSpace(in.IDColumn)
	in.GroupColumn = strings.TrimSpace(in.GroupColumn)
	in.TotalColumn = strings.TrimSpace(in.TotalColumn)
	if in.ParentID != nil && *in.ParentID <= 0 {
		in.ParentID = nil
	}
	if in.SubjectID <= 0 {
		ve.Add("subjectId", "Выберите предмет")
	}
	if len([]rune(in.Title)) > 80 {
		ve.Add("title", "Не длиннее 80 символов")
	}
	if m := spreadsheetURLRe.FindStringSubmatch(in.Spreadsheet); m != nil {
		in.SpreadsheetID = m[1]
	} else if spreadsheetIDRe.MatchString(in.Spreadsheet) {
		in.SpreadsheetID = in.Spreadsheet
	} else {
		ve.Add("spreadsheet", "Нужна ссылка на Google-таблицу")
	}
	if in.TabPattern != "" {
		if _, err := regexp.Compile(in.TabPattern); err != nil {
			ve.Add("tabPattern", "Некорректное регулярное выражение")
		}
	}
	if in.NameColumn == "" {
		ve.Add("nameColumn", "Укажите столбец с ФИО")
	}
	if in.MaxTotal <= 0 {
		in.MaxTotal = 100
	}
	if in.ExamMax < 0 || in.ExamMax > in.MaxTotal {
		ve.Add("examMax", "От 0 до максимума итога")
	}
	if in.ExamAdmission < 0 || in.ExamAdmission > in.MaxTotal {
		ve.Add("examAdmission", "От 0 до максимума итога")
	}
	if in.SyncMinutes < 5 || in.SyncMinutes > 7*24*60 {
		ve.Add("syncMinutes", "От 5 минут до недели (10080)")
	}
	if in.Columns == nil {
		in.Columns = []GradeColumn{}
	}
	seen := map[string]bool{}
	for i := range in.Columns {
		c := &in.Columns[i]
		c.Header = strings.TrimSpace(c.Header)
		c.Label = strings.TrimSpace(c.Label)
		c.Key = strings.ToLower(strings.TrimSpace(c.Key))
		c.Bars = strings.TrimSpace(c.Bars)
		c.SourceID = 0
		if c.Key == "" {
			c.Key = fmt.Sprintf("c%d", i+1)
		}
		if c.Label == "" {
			c.Label = c.Header
		}
		if p := c.Pending; p != nil {
			p.Tab, p.Header, p.Done = strings.TrimSpace(p.Tab), strings.TrimSpace(p.Header), strings.TrimSpace(p.Done)
			switch {
			case p.Tab == "" && p.Header == "" && p.Done == "":
				c.Pending = nil
			case p.Tab == "" || p.Header == "":
				ve.Add("columns", fmt.Sprintf("Столбец %d: для предварительного балла нужны вкладка и столбец", i+1))
			}
		}
		switch {
		case c.Header == "":
			ve.Add("columns", fmt.Sprintf("Столбец %d: нет заголовка", i+1))
		case !columnKeyRe.MatchString(c.Key):
			ve.Add("columns", fmt.Sprintf("Столбец %d: ключ — латиница, цифры и _", i+1))
		case seen[c.Key]:
			ve.Add("columns", fmt.Sprintf("Ключ %q повторяется", c.Key))
		case c.Max < 0:
			ve.Add("columns", fmt.Sprintf("Столбец %d: максимум не может быть отрицательным", i+1))
		}
		seen[c.Key] = true
	}
	if len(in.Columns) > 20 {
		ve.Add("columns", "Не больше 20 столбцов")
	}
	in.Scheme.validate(ve)
	if !ve.Empty() {
		return ve
	}
	return nil
}

// GradeRow is one student's line of a source.
type GradeRow struct {
	SourceID int64               `db:"source_id" json:"-"`
	RowKey   string              `db:"row_key" json:"-"`
	ISU      string              `db:"isu" json:"-"`
	FullName string              `db:"full_name" json:"-"`
	Group    string              `db:"group_name" json:"group"`
	Total    float64             `db:"total" json:"total"`
	Parts    map[string]*float64 `db:"parts" json:"parts"`
	// Details are the lab blocks' cells by part key (see GradeScheme).
	Details map[string]LabCells `db:"details" json:"-"`
	// Pending are graded but not yet counted scores by part key (see
	// GradePending); only those above the counted score are kept.
	Pending   map[string]float64 `db:"pending" json:"-"`
	ChangedAt time.Time          `db:"changed_at" json:"changedAt"`
}

// GradeEntry is a row as shown in the rating: no ISU, a short name.
type GradeEntry struct {
	// Name is "Фамилия Имя" from the sheet, or the site name of a linked account.
	Name      string              `json:"name"`
	Group     string              `json:"group"`
	Total     float64             `json:"total"`
	Parts     map[string]*float64 `json:"parts"`
	ChangedAt time.Time           `json:"changedAt"`
	// Stream is the group's stream, only in the course rating; 0 — unknown.
	Stream int `json:"stream,omitempty"`
	// Paid: the ISU number is in a contract range (PaidISU).
	Paid bool `json:"paid,omitempty"`
	// Star: an ITMO.Stars winner (ItmoStar).
	Star bool `json:"star,omitempty"`
	// Pending are graded scores the teacher has not counted yet, by part key.
	Pending map[string]float64 `json:"pending"`
	// Labs is the state of each lab block by part key; empty without a scheme.
	Labs map[string]GradeLab `json:"labs"`
	// User is the site account the row belongs to.
	User *PublicUser `json:"user"`
	Me   bool        `json:"me"`
	// Bars are the parts scored by BARS instead of the sheet, with the most
	// each gives there: "total" and the works in a subject's rating, subjects
	// in the course's.
	Bars map[string]float64 `json:"bars,omitempty"`
}

// GradeSourceSummary is a source as students see it.
type GradeSourceSummary struct {
	ID           int64         `json:"id"`
	Title        string        `json:"title"`
	SubjectSlug  string        `json:"subjectSlug"`
	SubjectName  string        `json:"subjectName"`
	SubjectColor string        `json:"subjectColor"`
	SubjectIcon  string        `json:"subjectIcon"`
	MaxTotal     float64       `json:"maxTotal"`
	Columns      []GradeColumn `json:"columns"`
	SyncedAt     *time.Time    `json:"syncedAt"`
	// MembersOnly: one small group's sheet; places are counted within it only.
	MembersOnly bool `json:"membersOnly"`
	// PassFail: no letter grades, 60% of the maximum is a pass.
	PassFail bool `json:"passFail"`
	// Combined is set on the course rating: the sum of totals over every
	// subject, a column per subject.
	Combined bool `json:"combined,omitempty"`
	// Semester is the subject's; 0 on the course rating.
	Semester int `json:"semester"`
	// Exam is what the exam gives; nil without one.
	Exam *GradeExam `json:"exam"`
}

// GradeExam tells what a student can still get at the exam.
type GradeExam struct {
	Max float64 `json:"max"`
	// Admission is the total needed to be let in; 0 — none.
	Admission float64 `json:"admission"`
	// Column is the key of the exam's own column, "" when the sheet has none:
	// a score in it means the exam is over for the student.
	Column string `json:"column"`
}

// ExamColumn is the key of the column with the exam score.
const ExamColumn = "exam"

func (s GradeSource) exam() *GradeExam {
	if s.ExamMax <= 0 {
		return nil
	}
	e := &GradeExam{Max: s.ExamMax, Admission: s.ExamAdmission}
	for _, c := range s.Columns {
		if c.Key == ExamColumn {
			e.Column = c.Key
		}
	}
	return e
}

// Summary strips admin-only settings.
func (s GradeSource) Summary() GradeSourceSummary {
	cols := make([]GradeColumn, len(s.Columns))
	for i, c := range s.Columns {
		cols[i] = GradeColumn{Key: c.Key, Label: c.Label, Max: c.Max}
	}
	return GradeSourceSummary{
		ID: s.ID, Title: s.Label(), SubjectSlug: s.SubjectSlug, SubjectName: s.SubjectName,
		SubjectColor: s.SubjectColor, SubjectIcon: s.SubjectIcon, MaxTotal: s.MaxTotal,
		Columns: cols, SyncedAt: s.SyncedAt, MembersOnly: s.MembersOnly,
		PassFail: s.PassFail, Semester: s.Semester, Exam: s.exam(),
	}
}

// GradesResponse is the rating page payload.
type GradesResponse struct {
	Sources []GradeSourceSummary `json:"sources"`
	// Source is the selected one; nil when there are none.
	Source *GradeSourceSummary `json:"source"`
	Rows   []GradeEntry        `json:"rows"`
	// MyGroup is the group to open the rating with: from the student's row, else the account.
	MyGroup string `json:"myGroup"`
	// Linked: the account has an ISU number bound.
	Linked bool `json:"linked"`
}

// Place is a rank among size people (1 is the best).
type Place struct {
	Rank int `db:"rank" json:"rank"`
	Size int `db:"size" json:"size"`
}

// MyGrade is the student's own result in one source, for the profile.
type MyGrade struct {
	Source  GradeSourceSummary  `json:"source"`
	Group   string              `json:"group"`
	Total   float64             `json:"total"`
	Parts   map[string]*float64 `json:"parts"`
	Pending map[string]float64  `json:"pending"`
	Labs    map[string]GradeLab `json:"labs"`
	Course  Place               `json:"course"`
	InGroup Place               `json:"inGroup"`
	// Site is the place among students registered on the site.
	Site      Place     `json:"site"`
	ChangedAt time.Time `json:"changedAt"`
	// Bars are the parts scored by BARS, see GradeEntry.
	Bars map[string]float64 `json:"bars,omitempty"`
}

// GradeSyncResult reports what a sync found.
type GradeSyncResult struct {
	Tabs    []string `json:"tabs"`
	Skipped []string `json:"skipped"`
	Rows    int      `json:"rows"`
	// Linked is how many accounts got their ISU from name matching.
	Linked int `json:"linked"`
	// Warnings are labs whose total in the sheet disagrees with the scheme:
	// the teacher changed the rules, and the settings need the same change.
	Warnings []string `json:"warnings"`
}

var isuRe = regexp.MustCompile(`^\d{5,7}$`)

// NormalizeISU trims the number and checks its shape; empty is allowed (unlink).
func NormalizeISU(raw string) (string, bool) {
	s := strings.TrimSpace(raw)
	return s, s == "" || isuRe.MatchString(s)
}

// NormalizeGroup brings "m 3105" and "М3105" to one spelling with a Cyrillic "М".
func NormalizeGroup(s string) string {
	return strings.ReplaceAll(strings.ToUpper(strings.Join(strings.Fields(s), "")), "M", "М")
}

// ShortName turns "Фамилия Имя Отчество" into "Фамилия Имя".
func ShortName(full string) string {
	f := strings.Fields(full)
	if len(f) > 2 {
		f = f[:2]
	}
	return strings.Join(f, " ")
}

// Mark is the result for a total: the letter with the five-point grade
// («D3», below 60% «пока ниже E3»: mid-term most rows are there, a bare «2»
// only scares), or for a pass-fail subject «зачёт» from 60% up and «пока не
// зачёт» below.
func Mark(total, maxTotal float64, passFail bool) string {
	l := Letter(total, maxTotal)
	if passFail {
		if l == "F" {
			return "пока не зачёт"
		}
		return "зачёт"
	}
	if l == "F" {
		return "пока ниже E3"
	}
	return l + fivePoint[l]
}

var fivePoint = map[string]string{"A": "5", "B": "4", "C": "4", "D": "3", "E": "3"}

// Letter is the ITMO letter grade for a score scaled to 100 points: A above
// 90, B above 83, C above 74, D above 67, E from 60.
func Letter(total, maxTotal float64) string {
	if maxTotal <= 0 {
		maxTotal = 100
	}
	// Rounding keeps 18.9 of 21 at exactly 90%, not a hair above it.
	p := math.Round(total/maxTotal*100*1e6) / 1e6
	switch {
	case p > 90:
		return "A"
	case p > 83:
		return "B"
	case p > 74:
		return "C"
	case p > 67:
		return "D"
	case p >= 60:
		return "E"
	default:
		return "F"
	}
}
