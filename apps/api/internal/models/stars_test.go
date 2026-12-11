package models

import "testing"

func TestItmoStar(t *testing.T) {
	for name, want := range map[string]bool{
		"Шматов Илья Сергеевич": true,
		"шматов  илья":          true,
		"Капля Елизавета":       true,
		"Шматов Иван":           false,
		"Илья":                  false,
		"":                      false,
	} {
		if got := ItmoStar(name); got != want {
			t.Errorf("ItmoStar(%q) = %v, want %v", name, got, want)
		}
	}
}
