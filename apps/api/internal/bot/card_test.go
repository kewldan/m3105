package bot

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kewldan/edu3105/apps/api/internal/models"
	"github.com/kewldan/edu3105/apps/api/internal/store"
)

func cardFixture() gradesCard {
	score := 12.5
	user := models.User{ID: 7, Name: "Иван Петров", GroupName: "M3105", ISU: "412345", PhotoURL: "/api/v1/files/x/avatar"}
	return newGradesCard("https://m3105.ru/", user, []gradeLine{
		{
			Source: models.GradeSource{SubjectName: "Матан", SubjectColor: "blue", MaxTotal: 100, Columns: []models.GradeColumn{{Key: "t1", Label: "Тест 1"}}},
			Row: store.MyGradeRow{GradeRow: models.GradeRow{Total: 92, ISU: "412345", Parts: map[string]*float64{"t1": &score}},
				GroupRank: 3, GroupSize: 28, CourseRank: 40, CourseSize: 445},
		},
		{
			Source: models.GradeSource{Title: "Английский", MaxTotal: 100, MembersOnly: true, PassFail: true},
			Row:    store.MyGradeRow{GradeRow: models.GradeRow{Total: 61}, GroupRank: 1, GroupSize: 1, CourseRank: 2, CourseSize: 14},
		},
	}, time.Date(2026, 12, 25, 12, 0, 0, 0, msk))
}

func TestNewGradesCard(t *testing.T) {
	card := cardFixture()
	if card.Group != "М3105" || card.Date != "25 декабря 2026" || card.Site != "m3105.ru" || len(card.Subjects) != 2 {
		t.Fatalf("card = %+v", card)
	}
	math, eng := card.Subjects[0], card.Subjects[1]
	if math.Name != "Матан" || math.Mark != "A5" || !slices.Equal(math.Places, []string{"3-е из 28 в группе", "40-е из 445 на курсе"}) {
		t.Errorf("math = %+v", math)
	}
	if eng.Name != "Английский" || eng.Mark != "зачёт" || !slices.Equal(eng.Places, []string{"2-е из 14 в группе"}) {
		t.Errorf("english = %+v", eng)
	}
	raw, err := json.Marshal(card)
	if err != nil || strings.Contains(string(raw), "412345") {
		t.Errorf("card carries the ISU number: %s, %v", raw, err)
	}
}

func TestReportsGradesCard(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var got gradesCard
		if err := json.NewDecoder(r.Body).Decode(&got); err != nil || got.Name != "Иван Петров" {
			t.Errorf("body = %+v, %v", got, err)
		}
		if r.Method != http.MethodPost || r.URL.Path != "/api/grades-card" || r.URL.RawQuery != "" || r.Header.Get("Authorization") != "Bearer secret" {
			t.Errorf("request = %s %s", r.Method, r.URL)
		}
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write([]byte("PNG"))
	}))
	defer srv.Close()
	png, err := NewReports(srv.URL, "secret").GradesCard(context.Background(), cardFixture())
	if err != nil || string(png) != "PNG" {
		t.Fatalf("card = %q, %v", png, err)
	}
}
