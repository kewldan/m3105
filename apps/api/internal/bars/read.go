// Package bars reads a student's own scores from BARS (bars.itmo.ru) through
// a parent account: the student issues an invitation link there, the site
// registers a read-only account by it and needs no ITMO ID password or token.
package bars

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/kewldan/go-itmo/bars"

	"github.com/kewldan/edu3105/apps/api/internal/models"
)

// Failures the student can do something about.
var (
	// ErrRejected: BARS does not accept the login and password.
	ErrRejected = errors.New("БАРС не принял логин и пароль")
	// ErrLink: the invitation link is used up, deleted or wrong.
	ErrLink = errors.New("БАРС не принял ссылку: создайте новую в разделе «Родители»")
	// ErrNoStudent: the account is not bound to a student.
	ErrNoStudent = errors.New("к этому аккаунту БАРС не привязан студент")
	// ErrUnavailable: BARS is down or answers something unexpected.
	ErrUnavailable = errors.New("БАРС сейчас не отвечает, попробуйте позже")
)

// failure turns a client error into one of the errors above. The original
// keeps only the status: the path may carry the invitation token.
func failure(err error, rejected error) error {
	var e *bars.Error
	if !errors.As(err, &e) {
		if errors.Is(err, context.Canceled) {
			return err
		}
		return ErrUnavailable
	}
	if rejected != nil && e.StatusCode >= 400 && e.StatusCode < 500 && e.StatusCode != http.StatusTooManyRequests {
		return fmt.Errorf("%w (HTTP %d)", rejected, e.StatusCode)
	}
	return fmt.Errorf("%w (HTTP %d)", ErrUnavailable, e.StatusCode)
}

// session is a signed-in parent account.
type session struct {
	c *bars.Client
	// isu is the student the account watches.
	isu    string
	period string
}

func (s *Service) client() *bars.Client {
	return bars.New(bars.WithBaseURL(s.baseURL), bars.WithHTTPClient(s.http), bars.WithUserAgent("m3105.ru"))
}

// signIn opens a session and finds out whose scores it shows.
func (s *Service) signIn(ctx context.Context, login, password string) (*session, error) {
	c := s.client()
	if err := c.LoginParent(ctx, login, password); err != nil {
		return nil, failure(err, ErrRejected)
	}
	u, err := c.CurrentUser(ctx)
	if err != nil {
		return nil, failure(err, nil)
	}
	r := u.SelectedRole
	if r == nil || r.ID != bars.RoleParent || r.MainUser == nil || strings.TrimSpace(r.MainUser.Login) == "" {
		return nil, ErrNoStudent
	}
	return &session{c: c, isu: strings.TrimSpace(r.MainUser.Login), period: fmt.Sprintf("%s, %s", u.SelectedYear, u.SelectedTerm)}, nil
}

// grades reads every journal of the selected period. One failed journal fails
// the read: a subject missing for a moment must not look like a lost score.
func (s *session) grades(ctx context.Context) ([]models.BarsGrade, error) {
	disciplines, err := s.c.Disciplines(ctx, true)
	if err != nil {
		return nil, failure(err, nil)
	}
	out := []models.BarsGrade{}
	seen := map[int64]bool{}
	for _, d := range disciplines {
		flows, err := s.c.GroupsAndFlows(ctx, d.ID)
		if err != nil {
			return nil, failure(err, nil)
		}
		first := len(out)
		for _, f := range flows {
			for _, plan := range f.CheckpointPlanIDs {
				// Лекционный и практический потоки ведут к одному плану.
				if seen[plan] {
					continue
				}
				seen[plan] = true
				j, err := s.c.StudentJournal(ctx, plan, f.Type, f.Identifier)
				var e *bars.Error
				if errors.As(err, &e) && (e.IsForbidden() || e.IsNotFound() || e.IsLocked()) {
					continue // этого журнала у студента нет
				}
				if err != nil {
					return nil, failure(err, nil)
				}
				g, ok := gradeOf(plan, d.Name, j, s.isu)
				if ok && !slices.ContainsFunc(out[first:], func(o models.BarsGrade) bool { return sameScores(o, g) }) {
					out = append(out, g)
				}
			}
		}
	}
	return out, nil
}

// sameScores: two plans of one subject with the same checkpoints and scores
// are one journal shown twice.
func sameScores(a, b models.BarsGrade) bool {
	if a.Total != b.Total || a.Mark != b.Mark || len(a.Columns) != len(b.Columns) {
		return false
	}
	for i := range a.Columns {
		x, y := a.Columns[i], b.Columns[i]
		v, w := a.Parts[x.Key], b.Parts[y.Key]
		if x.Label != y.Label || x.Max != y.Max || (v == nil) != (w == nil) || v != nil && *v != *w {
			return false
		}
	}
	return true
}

const (
	finalKey = "final"
	extraKey = "extra"
)

// gradeOf turns the student's row of a journal into a subject's scores; false
// when the journal has no row of this student.
func gradeOf(planID int64, name string, j *bars.StudentJournal, isu string) (models.BarsGrade, bool) {
	i := slices.IndexFunc(j.Students, func(r bars.StudentRecord) bool { return r.StudentLogin == isu })
	if i < 0 {
		return models.BarsGrade{}, false
	}
	marks := j.Students[i].Marks
	byCheckpoint := map[int64]*float64{}
	g := models.BarsGrade{PlanID: planID, Name: strings.Join(strings.Fields(name), " "), Columns: []models.GradeColumn{}, Parts: map[string]*float64{}}
	changed := func(m bars.Mark) {
		if at := m.UpdatedAt; m.Mark != nil && !at.IsZero() && (g.ChangedAt == nil || at.After(*g.ChangedAt)) {
			g.ChangedAt = &at
		}
	}
	for _, m := range marks.Regular {
		changed(m)
		if m.CheckpointID != nil {
			byCheckpoint[*m.CheckpointID] = m.Mark
		}
	}
	add := func(key, label string, maxGrade float64, v *float64) {
		g.Columns = append(g.Columns, models.GradeColumn{Key: key, Label: label, Max: maxGrade})
		g.Parts[key] = v
	}
	plan := j.Headers.Plan
	for _, c := range plan.RegularCheckpoints {
		g.MaxTotal += c.MaxGrade
		// У группы точек баллы стоят у вложенных; свой балл группы — если он есть.
		if v := byCheckpoint[c.ID]; len(c.SubCheckpoints) == 0 || v != nil {
			add(checkpointKey(c.ID), checkpointLabel(c), c.MaxGrade, v)
		}
		for _, sub := range c.SubCheckpoints {
			add(checkpointKey(sub.ID), checkpointLabel(c)+": "+checkpointLabel(sub), sub.MaxGrade, byCheckpoint[sub.ID])
		}
	}
	if c := plan.FinalCheckpoint; c != nil {
		g.MaxTotal += c.MaxGrade
		var v *float64
		if marks.Final != nil {
			v = marks.Final.Mark
			changed(*marks.Final)
		}
		add(finalKey, checkpointLabel(*c), c.MaxGrade, v)
	}
	if marks.Additional != nil && marks.Additional.Mark != nil {
		changed(*marks.Additional)
		add(extraKey, "Дополнительные баллы", 0, marks.Additional.Mark)
	}
	if g.MaxTotal <= 0 {
		g.MaxTotal = 100
	}
	if marks.Total != nil {
		g.Total = math.Round(*marks.Total*100) / 100
	}
	for _, a := range marks.ActiveApprovals {
		if a.Active && !a.Invalid && !a.Course {
			g.Mark = strings.TrimSpace(a.MarkString)
		}
	}
	return g, true
}

func checkpointKey(id int64) string { return "c" + strconv.FormatInt(id, 10) }

func checkpointLabel(c bars.Checkpoint) string {
	for _, v := range []string{c.TestName, c.Name, c.Type} {
		if v = strings.TrimSpace(v); v != "" {
			return v
		}
	}
	return "Контрольная точка"
}
