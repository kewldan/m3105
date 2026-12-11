package models

import "testing"

func TestPaidISU(t *testing.T) {
	for isu, want := range map[string]bool{
		"560927": true, "561500": true, "562207": true,
		"558064": false, "559113": false, "560443": false, "467000": false,
		"": false, "abc": false,
	} {
		if got := PaidISU(isu); got != want {
			t.Errorf("PaidISU(%q) = %v, want %v", isu, got, want)
		}
	}
}
