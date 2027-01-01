package grades

import (
	"testing"

	"github.com/kewldan/edu3105/apps/api/internal/models"
)

// Таблица алгебры одной группы: заголовок в две строки (ФИО объединена по
// вертикали), одна вкладка «Sheet1», вместо ИСУ — фамилия с инициалами.
const algebraSheet = "ФИО,Контрольная 1,,,,\n" +
	",\"Сумма\n[21 балл]\",\"1 (с. р.)\n[2 балла]\",\"2 (с. р.)\n[2 балла]\",\"1\n[2]\",\"2a\n[1]\"\n" +
	"Морозов А. И.,9,0,2,1,1\n" +
	"Невский Е. Д.,6.5,,,0.5,--\n" +
	"Седых В.А.,12,1,2,0,1\n"

func TestParseTabTwoRowHeader(t *testing.T) {
	src := models.GradeSource{NameColumn: "ФИО", TotalColumn: "Сумма", Columns: []models.GradeColumn{
		{Key: "sr1", Header: "1 (с. р.)"}, {Key: "sr2", Header: "2 (с. р.)"},
		{Key: "t1", Header: "1 [2]"}, {Key: "t2a", Header: "2a"},
	}}
	group := TabGroup("Sheet1", ParseTitle("<title>M3104. Алгебра - Google Drive</title>"))
	rows, err := ParseTab(records(t, algebraSheet), src, group)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 3 {
		t.Fatalf("rows: %+v", rows)
	}
	m := rows[0]
	if m.FullName != "Морозов А. И." || m.Group != "М3104" || m.Total != 9 || m.RowKey != "name:морозов а. и." {
		t.Errorf("row: %+v", m)
	}
	for key, want := range map[string]float64{"sr1": 0, "sr2": 2, "t1": 1, "t2a": 1} {
		if v := m.Parts[key]; v == nil || *v != want {
			t.Errorf("%s = %v, want %v", key, v, want)
		}
	}
	if n := rows[1]; n.Parts["sr1"] != nil || n.Parts["t2a"] != nil || *n.Parts["t1"] != 0.5 {
		t.Errorf("пустые и «--» — null: %+v", n.Parts)
	}

	students := []models.Student{
		{ISU: "400001", FullName: "Морозов Артур Иванович", GroupName: "М3104"},
		{ISU: "400002", FullName: "Невский Егор Дмитриевич", GroupName: "М3104"},
		{ISU: "400003", FullName: "Невский Егор Денисович", GroupName: "М3104"}, // тёзка по инициалам
		{ISU: "400004", FullName: "Седых Виктория Алексеевна", GroupName: "М3104"},
		{ISU: "500001", FullName: "Морозов Андрей Ильич", GroupName: "М3105"}, // другая группа
	}
	FillFromCourse(rows, students)
	if rows[0].ISU != "400001" || rows[0].RowKey != "400001" || rows[0].FullName != "Морозов Артур Иванович" {
		t.Errorf("Морозов: %+v", rows[0])
	}
	if rows[1].ISU != "" || rows[1].FullName != "Невский Е. Д." {
		t.Errorf("двух кандидатов не сопоставляем: %+v", rows[1])
	}
	if rows[2].ISU != "400004" {
		t.Errorf("«В.А.» без пробела: %+v", rows[2])
	}
}

func TestTabGroup(t *testing.T) {
	cases := []struct{ tab, title, want string }{
		{"M3105", "Баллы М3104", "M3105"},
		{"Sheet1", "M3104. Алгебра", "М3104"},
		{"Лист1", "Английский М3104, М3105", "Лист1"},
		{"Sheet1", "Алгебра", "Sheet1"},
		{"Sheet1", "XM31045", "Sheet1"},
		// Группа без буквы; год за группу не сходит.
		{"Лист1", "3110 кр1 матан", "М3110"},
		{"результаты", "ИТМО 2026 алгебра  3110 public", "М3110"},
		{"Лист1", "Матан 3109, 3110", "Лист1"},
		{"Лист1", "Алгебра 2026/2027", "Лист1"},
		{"Лист1", "M3104 и 3110", "М3104"},
	}
	for _, c := range cases {
		if got := models.NormalizeGroup(TabGroup(c.tab, c.title)); got != models.NormalizeGroup(c.want) {
			t.Errorf("TabGroup(%q, %q) = %q, want %q", c.tab, c.title, got, c.want)
		}
	}
	if got := ParseTitle("<html><title>M3104. Алгебра &amp; геометрия - Google Таблицы</title>"); got != "M3104. Алгебра & геометрия" {
		t.Errorf("title: %q", got)
	}
}

// Ведомость контрольных одной группы: вкладка «Ведомость», в названии таблицы
// группы нет, заголовок в две строки, «Задача 1» повторяется в каждой
// контрольной, числа с запятой без дробной части («4,»).
const statementSheet = "КОНТРОЛЬНЫЕ РАБОТЫ · АЛГЕБРА · ПОТОК 93288,,,,,,,,\n" +
	"№,Таб. номер,Ф. И. О. студента,КОНТРОЛЬНАЯ № 1,,КОНТРОЛЬНАЯ № 2,,ИТОГИ,,\n" +
	",,,Задача 1,Задача 2,Задача 1,Задача 2,КР № 1,КР № 2,Всего\n" +
	"1,100001,Морозов Андрей Ильич,,,,,,,\n" +
	"2,100002,Невский Егор Дмитриевич,\"4,\",\"0,5\",\"3,\",\"0,\",\"4,5\",\"3,\",\"7,5\"\n" +
	"3,100009,Седых Виктория Алексеевна,\"4,\",\"4,\",,,\"8,\",,\"8,\"\n"

func TestFillGroups(t *testing.T) {
	src := models.GradeSource{NameColumn: "Ф. И. О. студента", IDColumn: "Таб. номер", TotalColumn: "Всего",
		Columns: []models.GradeColumn{{Key: "kr1", Header: "КР № 1"}, {Key: "kr2", Header: "КР № 2"}}}
	group := TabGroup("Ведомость", ParseTitle("<title>Таблица Алгебра - Google Drive</title>"))
	rows, err := ParseTab(records(t, statementSheet), src, group)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 3 {
		t.Fatalf("rows: %+v", rows)
	}
	if n := rows[1]; n.Total != 7.5 || *n.Parts["kr1"] != 4.5 || *n.Parts["kr2"] != 3 {
		t.Errorf("row: %+v", n)
	}
	if m := rows[0]; m.Total != 0 || m.Parts["kr1"] != nil {
		t.Errorf("пустая строка — без баллов: %+v", m)
	}
	// У третьей строки группа уже есть (например, из строки-разделителя).
	rows[2].Group = "М3104"
	FillGroups(rows, []models.Student{
		{ISU: "100001", GroupName: "M3106"},
		{ISU: "100009", GroupName: "М3106"},
	})
	for i, want := range []string{"М3106", "ВЕДОМОСТЬ", "М3104"} {
		if rows[i].Group != want {
			t.Errorf("группа %d: %q, нужна %q", i, rows[i].Group, want)
		}
	}
}
