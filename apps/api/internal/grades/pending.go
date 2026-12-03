package grades

import (
	"strings"

	"github.com/kewldan/edu3105/apps/api/internal/models"
)

// PendingScore is a student's score on a homework tab that the summary tab
// does not count yet.
type PendingScore struct {
	ISU   string
	Name  string
	Group string
	Value float64
}

// ParsePending reads the pending column p of one tab. The students are found
// by the source's name, ID and group columns, like on the summary tab; rows
// with the done flag set and empty or zero scores are left out. A tab without
// the name or the score column gives nil.
func ParsePending(records [][]string, src models.GradeSource, p models.GradePending) []PendingScore {
	h := findHeader(records, models.GradeSource{NameColumn: src.NameColumn})
	if h.head < 0 {
		return nil
	}
	nameCol, idCol, groupCol := h.find(src.NameColumn), h.find(src.IDColumn), h.find(src.GroupColumn)
	valueCol, doneCol := h.find(p.Header), h.find(p.Done)
	if valueCol < 0 {
		return nil
	}
	cell := func(row []string, j int) string {
		if j < 0 || j >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[j])
	}
	var out []PendingScore
	section := ""
	for _, rec := range records[h.head+1:] {
		if g := sectionGroup(rec); g != "" {
			section = g
			continue
		}
		name := strings.Join(strings.Fields(cell(rec, nameCol)), " ")
		if len(strings.Fields(name)) < 2 || ParseNumber(name) != nil {
			continue
		}
		if doneCol >= 0 && isDone(cell(rec, doneCol)) {
			continue
		}
		v := ParseNumber(cell(rec, valueCol))
		if v == nil || *v <= 0 {
			continue
		}
		g := cell(rec, groupCol)
		if g == "" {
			g = section
		}
		out = append(out, PendingScore{
			ISU: normalizeID(cell(rec, idCol)), Name: name, Group: models.NormalizeGroup(g), Value: *v,
		})
	}
	return out
}

// isDone reads a checkbox or a mark: TRUE, «да», 1, ✓.
func isDone(s string) bool {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case "true", "1", "да", "+", "✓", "✔", "x", "х":
		return true
	}
	return false
}

// ApplyPending puts the pending scores of column key into the rows: matched
// by ISU when the tab has one, else by full name and group, and kept only
// when above the counted score.
func ApplyPending(rows []models.GradeRow, key string, scores []PendingScore) {
	byISU := map[string]int{}
	byName := map[string]int{}
	for i, r := range rows {
		if r.ISU != "" {
			byISU[r.ISU] = i
		}
		byName[pendingNameKey(r.FullName, r.Group)] = i
	}
	for _, s := range scores {
		i, ok := byISU[s.ISU]
		if s.ISU == "" || !ok {
			if i, ok = byName[pendingNameKey(s.Name, s.Group)]; !ok {
				continue
			}
		}
		r := &rows[i]
		part, has := r.Parts[key]
		if !has || (part != nil && *part >= s.Value) {
			continue
		}
		if r.Pending == nil {
			r.Pending = map[string]float64{}
		}
		r.Pending[key] = s.Value
	}
}

func pendingNameKey(name, group string) string {
	return models.NormalizeGroup(group) + "|" + strings.Join(nameWords(name), " ")
}
