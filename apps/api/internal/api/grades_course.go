package api

import (
	"cmp"
	"context"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/kewldan/edu3105/apps/api/internal/models"
)

// courseSourceID is the id of the course rating in `sources`: negative, so it
// never meets a real source.
const courseSourceID int64 = -1

// courseLabels are short column names for subjects with long ones.
var courseLabels = map[string]string{
	"diskretnaya-matematika":       "ДМ",
	"osnovy-programmirovaniya":     "ОП",
	"algoritmy-i-struktury-dannyh": "АиСД",
}

// courseBoard ranks the whole course by the sum of totals over every subject:
// a column per source, a row per student. The site filters subjects and
// streams itself, so rows carry their group's stream.
type courseBoard struct {
	summary models.GradeSourceSummary
	// sources are the subjects' sources, in the order of the columns.
	sources []models.GradeSource
}

// newCourseBoard returns the course rating over the shown sources, or nil
// when there are fewer than two of them: one subject is its own rating.
// Sheets of one group (English) stay out: most of the course is not in them.
func newCourseBoard(sources []models.GradeSource) *courseBoard {
	b := &courseBoard{}
	var synced *time.Time
	used := map[string]bool{}
	for _, src := range sources {
		if src.MembersOnly {
			continue
		}
		key := courseKey(src)
		if used[key] {
			// Две таблицы одного предмета — у второй свой столбец.
			key += "-" + strconv.FormatInt(src.ID, 10)
		}
		used[key] = true
		label := courseLabels[src.SubjectSlug]
		if label == "" {
			label = src.Label()
		}
		b.sources = append(b.sources, src)
		b.summary.Columns = append(b.summary.Columns, models.GradeColumn{
			Key: key, Label: label, Max: src.MaxTotal, SourceID: src.ID,
		})
		b.summary.MaxTotal += src.MaxTotal
		// Рейтинг курса свеж настолько, насколько свежа самая старая таблица.
		if src.SyncedAt != nil && (synced == nil || src.SyncedAt.Before(*synced)) {
			synced = src.SyncedAt
		}
	}
	if len(b.sources) < 2 {
		return nil
	}
	b.summary.ID = courseSourceID
	b.summary.Title = "Рейтинг курса"
	b.summary.SubjectName = "Все предметы"
	b.summary.SubjectColor = "amber"
	b.summary.SubjectIcon = "sigma"
	b.summary.SyncedAt = synced
	b.summary.Combined = true
	return b
}

// courseKey is the column of a source's total: its subject's slug, which the
// site keeps in its filter between visits.
func courseKey(src models.GradeSource) string {
	if src.SubjectSlug != "" {
		return src.SubjectSlug
	}
	return "s" + strconv.FormatInt(src.ID, 10)
}

// rows sums every student's totals over the subjects, best first.
func (b *courseBoard) rows(ctx context.Context, h *Handler, isu string) ([]models.GradeEntry, error) {
	studyGroups, err := h.store.ListStudyGroups(ctx)
	if err != nil {
		return nil, err
	}
	streams := map[string]int{}
	for _, g := range studyGroups {
		streams[models.NormalizeGroup(g.Name)] = g.Stream
	}
	byKey := map[string]*models.GradeEntry{}
	for i, src := range b.sources {
		rows, err := h.store.ListGradeRows(ctx, src.ID)
		if err != nil {
			return nil, err
		}
		col := b.summary.Columns[i].Key
		for _, row := range rows {
			// Один студент в разных таблицах узнаётся по ИСУ, без него — по ФИО и группе.
			key := "isu:" + row.ISU
			if row.ISU == "" {
				key = "name:" + strings.ToLower(strings.Join(strings.Fields(row.FullName), " ")) + "|" + models.NormalizeGroup(row.Group)
			}
			e, ok := byKey[key]
			if !ok {
				e = &models.GradeEntry{
					Name:    models.ShortName(row.FullName),
					Group:   row.Group,
					Stream:  streams[models.NormalizeGroup(row.Group)],
					Star:    models.ItmoStar(row.FullName),
					Parts:   map[string]*float64{},
					Pending: map[string]float64{},
					Labs:    map[string]models.GradeLab{},
				}
				byKey[key] = e
			}
			if models.PaidISU(row.ISU) {
				e.Paid = true
			}
			total := row.Total
			e.Parts[col] = &total
			e.Total += total
			if most, ok := row.Bars["total"]; ok {
				if e.Bars == nil {
					e.Bars = map[string]float64{}
				}
				e.Bars[col] = most
			}
			if row.ChangedAt.After(e.ChangedAt) {
				e.ChangedAt = row.ChangedAt
			}
			if e.User == nil && row.UserID != nil {
				e.User = &models.PublicUser{ID: *row.UserID, Name: deref(row.UserName), PhotoURL: deref(row.UserPhoto), Group: deref(row.UserGroup)}
			}
			if isu != "" && row.ISU == isu {
				e.Me = true
			}
		}
	}
	out := make([]models.GradeEntry, 0, len(byKey))
	for _, e := range byKey {
		e.Total = math.Round(e.Total*100) / 100
		out = append(out, *e)
	}
	slices.SortFunc(out, func(a, b models.GradeEntry) int {
		return cmp.Or(cmp.Compare(b.Total, a.Total), strings.Compare(a.Name, b.Name), strings.Compare(a.Group, b.Group))
	})
	return out, nil
}
