package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writeFile(t *testing.T, path string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestCatalogLoad(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "more", "01 Нам покер")
	writeFile(t, filepath.Join(dir, "Нам покер. Сезон 1. Серия 1.mp4"))
	writeFile(t, filepath.Join(dir, "Нам покер. Сезон 1. Серия 1.srt"))
	writeFile(t, filepath.Join(dir, "Нам покер. Сезон 1. Серия 2 (MiXX).mp4"))
	writeFile(t, filepath.Join(dir, "Нам покер. Сезон 2. Серия 1.mp4"))
	writeFile(t, filepath.Join(dir, "Бонус.mp4"))

	other := filepath.Join(root, "top10", "02 Тест. Части")
	writeFile(t, filepath.Join(other, "Тест. Часть 1.mp4"))
	writeFile(t, filepath.Join(other, "Тест. Часть 2.mp4"))
	writeFile(t, filepath.Join(other, "Тест. Часть 10.mp4"))
	writeFile(t, filepath.Join(other, "Серия 1-2.mp4"))

	cat := NewCatalog(root)
	if err := cat.Load(); err != nil {
		t.Fatalf("Load: %v", err)
	}
	series, episodes := cat.Stats()
	if series != 2 || episodes != 8 {
		t.Fatalf("stats = %d series, %d episodes; want 2, 8", series, episodes)
	}

	list := cat.List()
	if list[0].Title != "Нам покер" || list[1].Title != "Тест. Части" {
		t.Fatalf("titles = %q, %q", list[0].Title, list[1].Title)
	}

	s := list[0]
	if len(s.Seasons) != 2 {
		t.Fatalf("seasons = %d, want 2", len(s.Seasons))
	}
	season1 := s.Seasons[0].Episodes
	if len(season1) != 3 {
		t.Fatalf("season 1 episodes = %d, want 3", len(season1))
	}
	if season1[0].Number != 1 || season1[0].Subtitles == "" {
		t.Fatalf("episode 1 = %+v", season1[0])
	}
	if season1[1].Number != 2 || season1[1].Title != "Серия 2 (MiXX)" {
		t.Fatalf("episode 2 = %+v", season1[1])
	}
	if season1[2].Number != 3 || season1[2].Title != "Бонус" {
		t.Fatalf("unmatched episode = %+v", season1[2])
	}

	// The episode file map must keep its paths after the slice copies.
	f, ok := cat.Episode(s.ID, season1[0].ID)
	if !ok || f.video == "" || f.subtitle == "" {
		t.Fatalf("Episode lookup = %+v, %v", f, ok)
	}
	if !strings.HasSuffix(f.video, "Серия 1.mp4") {
		t.Fatalf("video path = %q", f.video)
	}

	// Unmatched files are ordered naturally, not lexically.
	parts := list[1].Seasons[0].Episodes
	got := []string{}
	for _, ep := range parts {
		got = append(got, ep.Title)
	}
	want := []string{"Серия 1-2", "Тест. Часть 1", "Тест. Часть 2", "Тест. Часть 10"}
	if strings.Join(got, "|") != strings.Join(want, "|") {
		t.Fatalf("unmatched order = %v, want %v", got, want)
	}
}

func TestSRTToVTT(t *testing.T) {
	in := "\ufeff1\r\n00:00:01,000 --> 00:00:04,500\r\nПривет, мир!\r\n\r\n2\r\n01:02:03,004 --> 01:02:05,000\r\n{\\an8}Вторая строка\r\n"
	out := string(srtToVTT([]byte(in)))
	if !strings.HasPrefix(out, "WEBVTT\n\n") {
		t.Fatalf("missing WEBVTT header: %q", out)
	}
	if strings.Contains(out, "\r") || strings.Contains(out, "\ufeff") {
		t.Fatalf("unexpected CR or BOM: %q", out)
	}
	if !strings.Contains(out, "00:00:01.000 --> 00:00:04.500\nПривет, мир!") {
		t.Fatalf("first cue wrong: %q", out)
	}
	if !strings.Contains(out, "01:02:03.004 --> 01:02:05.000\nВторая строка") {
		t.Fatalf("second cue wrong: %q", out)
	}
	if strings.Contains(out, "\n1\n") || strings.Contains(out, "{\\an8}") {
		t.Fatalf("counter or SSA tag remained: %q", out)
	}
}

func TestNaturalLess(t *testing.T) {
	inputs := []string{"Серия 10", "Серия 2", "серия 1", "Часть 1"}
	for i := 0; i < len(inputs); i++ {
		for j := i + 1; j < len(inputs); j++ {
			a, b := inputs[i], inputs[j]
			if naturalLess(a, b) && naturalLess(b, a) {
				t.Fatalf("not antisymmetric: %q %q", a, b)
			}
		}
	}
	if !naturalLess("Серия 2", "Серия 10") {
		t.Fatal("2 should sort before 10")
	}
	if !naturalLess("Часть 1", "Часть 2") {
		t.Fatal("Часть 1 should sort before Часть 2")
	}
}
