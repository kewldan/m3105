package bars

import (
	"bytes"
	"strings"
	"testing"
	"time"

	"github.com/kewldan/go-itmo/bars"

	"github.com/kewldan/edu3105/apps/api/internal/models"
)

func TestCipher(t *testing.T) {
	c, err := NewCipher(strings.Repeat("ab", 32))
	if err != nil {
		t.Fatal(err)
	}
	a, _ := c.Seal(1, "пароль")
	b, _ := c.Seal(1, "пароль")
	if bytes.Equal(a, b) || bytes.Contains(a, []byte("пароль")) {
		t.Fatal("шифротекст повторяется или содержит пароль")
	}
	if got, err := c.Open(1, a); err != nil || got != "пароль" {
		t.Fatalf("open: %q, %v", got, err)
	}
	if _, err := c.Open(2, a); err == nil {
		t.Error("пароль открылся для чужой строки")
	}
	other, _ := NewCipher(strings.Repeat("cd", 32))
	if _, err := other.Open(1, a); err == nil {
		t.Error("пароль открылся чужим ключом")
	}
	if _, err := c.Open(1, a[:5]); err == nil {
		t.Error("обрезанный пароль принят")
	}
	for _, key := range []string{"", "zz", strings.Repeat("ab", 16)} {
		if _, err := NewCipher(key); err == nil {
			t.Errorf("ключ %q принят", key)
		}
	}
}

func ptr[T any](v T) *T { return &v }

func TestGradeOf(t *testing.T) {
	day := time.Date(2026, 12, 8, 10, 0, 0, 0, time.UTC)
	j := &bars.StudentJournal{
		Headers: bars.JournalHeaders{Plan: bars.CheckpointPlan{
			RegularCheckpoints: []bars.Checkpoint{
				{ID: 1, Name: "Контрольная", MaxGrade: 20},
				{ID: 2, Name: "Лабы", MaxGrade: 40, SubCheckpoints: []bars.Checkpoint{
					{ID: 3, Name: "Лаба 1", MaxGrade: 20}, {ID: 4, Name: "Лаба 2", MaxGrade: 20}}},
			},
			FinalCheckpoint: &bars.Checkpoint{ID: 5, Type: "Экзамен", MaxGrade: 40},
		}},
		Students: []bars.StudentRecord{
			{StudentLogin: "999", Marks: bars.StudentMarks{Total: ptr(99.0)}},
			{StudentLogin: "100", Marks: bars.StudentMarks{
				Regular:         []bars.Mark{{CheckpointID: ptr(int64(1)), Mark: ptr(15.5), UpdatedAt: day}, {CheckpointID: ptr(int64(3)), Mark: ptr(0.0)}},
				Additional:      &bars.Mark{Mark: ptr(3.0)},
				Total:           ptr(18.5),
				ActiveApprovals: []bars.Approval{{Active: true, MarkString: "Зачет"}},
			}},
		},
	}
	g, ok := gradeOf(7, "  Матан  ", j, "100")
	if !ok || g.Name != "Матан" || g.Total != 18.5 || g.MaxTotal != 100 || g.Mark != "Зачет" {
		t.Fatalf("grade: %+v", g)
	}
	if g.ChangedAt == nil || !g.ChangedAt.Equal(day) {
		t.Errorf("changed at: %v", g.ChangedAt)
	}
	var labels []string
	for _, c := range g.Columns {
		labels = append(labels, c.Label)
	}
	if got := strings.Join(labels, "|"); got != "Контрольная|Лабы: Лаба 1|Лабы: Лаба 2|Экзамен|Дополнительные баллы" {
		t.Errorf("columns: %s", got)
	}
	if v := g.Parts["c3"]; v == nil || *v != 0 {
		t.Error("выставленный ноль потерялся")
	}
	if g.Parts["c4"] != nil || g.Parts["final"] != nil {
		t.Error("пустая точка превратилась в балл")
	}
	if _, ok := gradeOf(7, "Матан", j, "555"); ok {
		t.Error("чужая строка принята за свою")
	}
	same, _ := gradeOf(8, "Матан", j, "100")
	if !sameScores(g, same) {
		t.Error("одинаковые журналы не схлопнулись")
	}
	same.Total++
	if sameScores(g, same) {
		t.Error("разные журналы схлопнулись")
	}
}

func TestMatchSubject(t *testing.T) {
	subjects := []models.Subject{{ID: 1, Name: "Математический анализ"}, {ID: 2, Name: "Английский язык"},
		{ID: 3, Name: "Линейная алгебра"}, {ID: 4, Name: "Алгебра"}, {ID: 5, Name: "ОС"}, {ID: 6, Name: "Основы программирования"}}
	for name, want := range map[string]int64{
		"математический  анализ":          1,
		"English B2 / Английский язык B2": 2,
		"Линейная алгебра":                3,
		"Линейная алгебра (поток 2)":      3,
		"Основы программирования":         6,
		"Основы права":                    0,
		"Физика":                          0,
	} {
		got := int64(0)
		if id := matchSubject(name, subjects); id != nil {
			got = *id
		}
		if got != want {
			t.Errorf("%q → %d, want %d", name, got, want)
		}
	}
}

func TestOpen(t *testing.T) {
	for _, c := range []struct {
		students []string
		isu      string
		want     bool
	}{
		{nil, "1", false}, {[]string{"1"}, "1", true}, {[]string{"1"}, "2", false},
		{[]string{Everyone}, "2", true}, {[]string{Everyone}, "", false},
	} {
		if got := (&Service{students: c.students}).Open(c.isu); got != c.want {
			t.Errorf("%v, %q → %v", c.students, c.isu, got)
		}
	}
	if (*Service)(nil).Open("1") {
		t.Error("выключенная интеграция открыта")
	}
}

func TestConnectLimit(t *testing.T) {
	s := &Service{attempts: map[int64][]time.Time{}}
	now := time.Now()
	for i := range connectLimit {
		if !s.allow(1, now) {
			t.Fatalf("попытка %d отклонена", i+1)
		}
	}
	if s.allow(1, now) || !s.allow(2, now) || !s.allow(1, now.Add(connectWindow)) {
		t.Error("лимит должен быть на студента и на час")
	}
}
