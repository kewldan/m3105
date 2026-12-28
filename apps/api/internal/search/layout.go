package search

import "strings"

// Клавиши QWERTY и буквы на них в русской раскладке.
const (
	latinKeys    = "`qwertyuiop[]asdfghjkl;'zxcvbnm,."
	cyrillicKeys = "ёйцукенгшщзхъфывапролджэячсмитьбю"
)

var layout = func() map[rune]rune {
	m := map[rune]rune{}
	to := []rune(cyrillicKeys)
	for i, r := range []rune(latinKeys) {
		m[r] = to[i]
	}
	return m
}()

// FixLayout turns a Russian query typed in the English layout ("ghtltk") into
// what was meant ("предел"). Empty when there is nothing to fix: no Latin
// letters or some Cyrillic already.
func FixLayout(raw string) string {
	latin := false
	out := strings.Map(func(r rune) rune {
		if r >= 'a' && r <= 'z' {
			latin = true
		}
		if to, ok := layout[r]; ok {
			return to
		}
		return r
	}, strings.ToLower(raw))
	if !latin || strings.ContainsFunc(raw, func(r rune) bool { return r >= 'Ѐ' && r <= 'ӿ' }) {
		return ""
	}
	return out
}

// PersonTerms splits a query into lower-case name prefixes («ё» as «е»), or
// nil when it cannot be a person: a digit in it, under three letters, or too
// many words.
func PersonTerms(raw string) []string {
	fields := strings.Fields(strings.ReplaceAll(strings.ToLower(raw), "ё", "е"))
	letters := 0
	for _, f := range fields {
		for _, r := range f {
			if (r < 'а' || r > 'я') && r != '-' {
				return nil
			}
			letters++
		}
	}
	if letters < 3 || len(fields) > 3 {
		return nil
	}
	return fields
}
