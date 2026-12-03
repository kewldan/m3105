package grades

import (
	"testing"

	"github.com/kewldan/edu3105/apps/api/internal/models"
)

func TestPending(t *testing.T) {
	// Вкладка задания как в ДМ: без ИСУ, группа отдельным столбцом и строкой-разделом,
	// итог в «HW 2» до защиты (D) — ноль, проверенный балл — в «S».
	tab := [][]string{
		{"Homework #2", "", "", "scale:", "1", ""},
		{"", "", "", "max:", "1", "10"},
		{"Group", "Name", "HW 2", "D", "#1", "S"},
		{"", "M3105", "", "", "", ""},
		{"M3105", "Иванов Иван Иванович", "0", "FALSE", "0.6", "5.7"},
		{"M3105", "Петров Пётр Петрович", "9", "TRUE", "1", "9.5"},
		{"M3105", "Сидоров Сидор Сидорович", "0", "FALSE", "", ""},
		{"M3106", "Козлов Кирилл Олегович", "4", "FALSE", "0.5", "3"},
	}
	src := models.GradeSource{NameColumn: "Name", IDColumn: "ID", GroupColumn: "Group"}
	scores := ParsePending(tab, src, models.GradePending{Tab: "HW2", Header: "S", Done: "D"})
	if len(scores) != 2 || scores[0].Value != 5.7 || scores[0].Group != "М3105" {
		t.Fatalf("scores = %+v", scores)
	}

	f := func(v float64) *float64 { return &v }
	rows := []models.GradeRow{
		{ISU: "1", FullName: "Иванов Иван Иванович", Group: "М3105", Parts: map[string]*float64{"hw2": f(0)}},
		{ISU: "2", FullName: "Петров Пётр Петрович", Group: "М3105", Parts: map[string]*float64{"hw2": f(9)}},
		// Засчитано больше, чем на вкладке, — ничего не ждёт.
		{ISU: "3", FullName: "Козлов Кирилл Олегович", Group: "М3106", Parts: map[string]*float64{"hw2": f(4)}},
	}
	ApplyPending(rows, "hw2", scores)
	if got := rows[0].Pending["hw2"]; got != 5.7 {
		t.Errorf("Иванов: pending = %v, want 5.7", rows[0].Pending)
	}
	if rows[1].Pending != nil || rows[2].Pending != nil {
		t.Errorf("pending where counted: %v, %v", rows[1].Pending, rows[2].Pending)
	}
}
