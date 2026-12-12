package bars

import (
	"strings"
	"unicode"

	"github.com/kewldan/edu3105/apps/api/internal/models"
)

// minPart: shorter names are too common to be looked for inside longer ones.
const minPart = 6

func normalize(name string) string {
	return strings.Join(strings.FieldsFunc(strings.ReplaceAll(strings.ToLower(name), "ё", "е"), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	}), " ")
}

// matchSubject finds the site's subject of a BARS discipline. The systems
// share no ids, so names decide: equal, else one inside the other, the
// longest match first. BARS lists translations through a slash.
func matchSubject(discipline string, subjects []models.Subject) *int64 {
	var names []string
	for _, n := range strings.Split(discipline, "/") {
		if n = normalize(n); n != "" {
			names = append(names, n)
		}
	}
	var best *int64
	score := 0
	for i := range subjects {
		own := normalize(subjects[i].Name)
		for _, n := range names {
			got := 0
			switch {
			case own == n:
				got = 1 << 20
			case len([]rune(own)) >= minPart && strings.Contains(n, own):
				got = len(own)
			case len([]rune(n)) >= minPart && strings.Contains(own, n):
				got = len(n)
			}
			if got > score {
				best, score = &subjects[i].ID, got
			}
		}
	}
	return best
}
