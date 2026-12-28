package bot

import (
	"strings"
	"testing"
	"time"

	"github.com/kewldan/edu3105/apps/api/internal/models"
	"github.com/kewldan/edu3105/apps/api/internal/store"
)

func TestExamWindow(t *testing.T) {
	loc := time.FixedZone("MSK", 3*3600)
	at := func(day, hour int) time.Time { return time.Date(2027, 1, day, hour, 30, 0, 0, loc) }
	exam := time.Date(2027, 1, 11, 9, 50, 0, 0, loc)
	cases := []struct {
		name string
		now  time.Time
		due  bool
	}{
		{"накануне днём рано", at(10, 15), false},
		{"накануне вечером", at(10, 18), true},
		{"за два дня вечером", at(9, 20), false},
		{"ночью перед экзаменом молчим", at(11, 3), false},
		{"утром в день экзамена", at(11, 7), true},
	}
	for _, c := range cases {
		to, ok := examWindow(c.now)
		if got := ok && !exam.After(to); got != c.due {
			t.Errorf("%s: due = %v, want %v", c.name, got, c.due)
		}
	}
}

func TestExamMessage(t *testing.T) {
	loc := time.FixedZone("MSK", 3*3600)
	e := models.Event{Title: "Экзамен", SubjectName: "Математический анализ", SubjectShortName: "Матан",
		StartsAt: time.Date(2027, 1, 11, 9, 50, 0, 0, loc), Location: "Кронверкский, 1216"}
	note := &store.PrepNote{Title: "Подготовка к экзамену", Path: "/notes/matan/prep", Trainer: true}
	msg := examMessage("https://m3105.ru/", e, note, time.Date(2027, 1, 10, 18, 0, 0, 0, loc), loc)
	for _, want := range []string{"Завтра экзамен", "Матан: Экзамен", "пн, 11 янв, 09:50", "Кронверкский, 1216",
		"https://m3105.ru/notes/matan/prep\"", "https://m3105.ru/notes/matan/prep/trainer"} {
		if !strings.Contains(msg, want) {
			t.Errorf("нет %q в сообщении:\n%s", want, msg)
		}
	}
	e.AllDay = true
	if msg := examMessage("https://m3105.ru", e, nil, e.StartsAt, loc); !strings.Contains(msg, "Сегодня") || strings.Contains(msg, "09:50") || strings.Contains(msg, "trainer") {
		t.Errorf("экзамен на весь день:\n%s", msg)
	}
	if got := examTitle(models.Event{Title: "Экзамен по матану", SubjectShortName: "Матан", SubjectName: "Математический анализ"}); got != "Экзамен по матану" {
		t.Errorf("предмет назван дважды: %q", got)
	}
}
