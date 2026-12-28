package search

import (
	"slices"
	"testing"
)

func TestFixLayout(t *testing.T) {
	for in, want := range map[string]string{
		"ghtltk":   "предел",
		"Kf,f 3":   "лаба 3",
		"предел":   "",
		"лаба kf,": "",
		"27":       "",
	} {
		if got := FixLayout(in); got != want {
			t.Errorf("FixLayout(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestPersonTerms(t *testing.T) {
	for in, want := range map[string][]string{
		"Семёнов Пётр":   {"семенов", "петр"},
		"во":             nil,
		"лаба 3":         nil,
		"a%":             nil,
		"один два три ч": nil,
	} {
		if got := PersonTerms(in); !slices.Equal(got, want) {
			t.Errorf("PersonTerms(%q) = %v, want %v", in, got, want)
		}
	}
}
