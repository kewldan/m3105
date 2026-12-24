package bot

import (
	"strings"
	"testing"
	"time"

	"github.com/kewldan/edu3105/apps/api/internal/models"
	"github.com/kewldan/edu3105/apps/api/internal/store"
)

var msk = time.FixedZone("MSK", 3*3600)

func lab(id int64, title string, deadline time.Time, done bool) store.BotLab {
	return store.BotLab{Lab: models.Lab{ID: id, Number: int(id), Title: title, Slug: "l", SubjectSlug: "s",
		SubjectName: "Прога", SubjectShortName: "Прога", DeadlineAt: &deadline}, Done: done}
}

func TestFmtRelative(t *testing.T) {
	now := time.Date(2026, 9, 12, 12, 0, 0, 0, msk)
	cases := map[string]time.Time{
		"сегодня, через 11 часов": time.Date(2026, 9, 12, 23, 59, 0, 0, msk),
		"завтра":               time.Date(2026, 9, 13, 9, 0, 0, 0, msk),
		"через 3 дня":          time.Date(2026, 9, 15, 23, 59, 0, 0, msk),
		"через 5 дней":         time.Date(2026, 9, 17, 0, 0, 0, 0, msk),
		"просрочено на 1 день": time.Date(2026, 9, 11, 23, 59, 0, 0, msk),
		"просрочено сегодня":   time.Date(2026, 9, 12, 8, 0, 0, 0, msk),
	}
	for want, at := range cases {
		if got := fmtRelative(at, now, msk); got != want {
			t.Errorf("fmtRelative(%v) = %q, want %q", at, got, want)
		}
	}
	if got := fmtWhen(time.Date(2026, 9, 14, 23, 59, 0, 0, msk), msk); got != "пн, 14 сен, 23:59" {
		t.Errorf("fmtWhen = %q", got)
	}
}

func TestDeadlinesMessage(t *testing.T) {
	now := time.Date(2026, 9, 12, 12, 0, 0, 0, msk)
	labs := []store.BotLab{
		lab(1, "Сдано", now.Add(24*time.Hour), true),
		lab(2, "Просрочка <b>", now.Add(-48*time.Hour), false),
		lab(3, "Скоро", now.Add(72*time.Hour), false),
	}
	msg := deadlinesMessage("https://m3105.ru/", labs, now, msk, false)
	for _, want := range []string{"Просрочено", "Впереди", "Лаба 2. Просрочка &lt;b&gt;", "Лаба 3. Скоро", "https://m3105.ru/labs/s/l", "Войди на"} {
		if !strings.Contains(msg, want) {
			t.Errorf("message lacks %q:\n%s", want, msg)
		}
	}
	if strings.Contains(msg, "Сдано") {
		t.Errorf("done lab must be hidden:\n%s", msg)
	}
	if got := deadlinesMessage("x", nil, now, msk, true); !strings.Contains(got, "Всё сдано") || strings.Contains(got, "Войди") {
		t.Errorf("empty message: %s", got)
	}
}

func TestDigestMessage(t *testing.T) {
	now := time.Date(2026, 9, 12, 10, 0, 0, 0, msk)
	labs := []store.BotLab{
		lab(1, "Далеко", now.Add(10*24*time.Hour), false),
		lab(2, "Рядом", now.Add(30*time.Hour), false),
		lab(3, "Готово", now.Add(30*time.Hour), true),
	}
	msg := digestMessage("https://m3105.ru", labs, now, msk, 72*time.Hour)
	if !strings.Contains(msg, "1 лаба с дедлайном в ближайшие 3 дня") || !strings.Contains(msg, "Рядом") || strings.Contains(msg, "Далеко") || strings.Contains(msg, "Готово") {
		t.Errorf("digest: %s", msg)
	}
	if digestMessage("x", labs[2:], now, msk, 72*time.Hour) != "" {
		t.Error("digest with nothing pending must be empty")
	}
}

func TestNewLabMessage(t *testing.T) {
	now := time.Date(2026, 9, 12, 10, 0, 0, 0, msk)
	l := lab(4, "Архиватор", now.Add(14*24*time.Hour), false).Lab
	score := 12
	l.MaxScore = &score
	l.Summary = "Сжатие & кодирование"
	msg := newLabMessage("https://m3105.ru", l, now, msk)
	for _, want := range []string{"Новая лаба", "Лаба 4. Архиватор", "Сжатие &amp; кодирование", "через 14 дней", "До 12 баллов"} {
		if !strings.Contains(msg, want) {
			t.Errorf("lacks %q:\n%s", want, msg)
		}
	}
}

func TestSplitMessage(t *testing.T) {
	long := strings.Repeat("строка\n", 1000)
	parts := splitMessage(long, 4000)
	if len(parts) < 2 {
		t.Fatalf("expected split, got %d parts", len(parts))
	}
	for _, p := range parts {
		if len(p) > 4000 {
			t.Errorf("part too long: %d", len(p))
		}
	}
}

func TestParseCommand(t *testing.T) {
	cases := map[string]string{
		"/start":              "/start",
		"  /labs  ":           "/labs",
		"/deadlines@edu_bot":  "/deadlines",
		"/notify@edu_bot off": "/notify",
		"/help\nтекст":        "/help",
		btnDeadlines:          btnDeadlines,
		" " + btnLabs + " ":   btnLabs,
		btnNotify:             btnNotify,
		btnSite:               btnSite,
		"привет бот":          "привет бот",
		"баллы":               "/grades",
		" Баллы ":             "/grades",
		"/баллы":              "/grades",
	}
	for in, want := range cases {
		if got := parseCommand(in); got != want {
			t.Errorf("parseCommand(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestClaimedMessage(t *testing.T) {
	u := models.User{ID: 7, Name: "Иван Петров", TelegramName: "Ваня <3", TelegramUsername: "ivan_p", GroupName: "М3105"}
	st := models.Student{FullName: "Петров Иван Иванович", GroupName: "М3105"}
	msg := claimedMessage("https://m3105.ru/", u, st)
	for _, want := range []string{
		"Ваня &lt;3",
		`<a href="https://t.me/ivan_p">@ivan_p</a>`,
		"<b>Петров Иван Иванович</b>, М3105",
		`<a href="https://m3105.ru/admin/users">`,
	} {
		if !strings.Contains(msg, want) {
			t.Errorf("message has no %q:\n%s", want, msg)
		}
	}
	u.TelegramUsername = ""
	if msg := unclaimedMessage("https://m3105.ru", u); !strings.Contains(msg, "Выбор отменён") || strings.Contains(msg, "t.me") {
		t.Errorf("unclaimed message:\n%s", msg)
	}
	if kb := unclaimKeyboard(42)["inline_keyboard"].([][]map[string]string); kb[0][0]["callback_data"] != "unclaim:42" {
		t.Errorf("keyboard: %v", kb)
	}
}

func TestGradeChangeMessage(t *testing.T) {
	f := func(v float64) *float64 { return &v }
	msg := gradeChangeMessage("https://m3105.ru/", store.GradeChange{
		SourceID: 3, SubjectName: "Программирование", MaxTotal: 100,
		Columns:       []models.GradeColumn{{Key: "lab1", Label: "Лаба 1"}, {Key: "lab2", Label: "Лаба 2"}, {Key: "exam", Label: "Экзамен"}},
		NotifiedTotal: 11.04, Total: 23.04,
		NotifiedParts: map[string]*float64{"lab1": f(11.04), "lab2": f(0), "exam": nil},
		Parts:         map[string]*float64{"lab1": f(11.04), "lab2": f(12), "exam": nil},
	})
	for _, want := range []string{"📈 <b>Программирование</b>: 11,04 → <b>23,04</b> (+12)", "• Лаба 2: 0 → 12", "https://m3105.ru/grades?source=3"} {
		if !strings.Contains(msg, want) {
			t.Errorf("no %q in:\n%s", want, msg)
		}
	}
	if strings.Contains(msg, "Лаба 1") || strings.Contains(msg, "Экзамен") {
		t.Errorf("unchanged parts listed:\n%s", msg)
	}
}

func TestGradeChangeMessageLabs(t *testing.T) {
	f := func(v float64) *float64 { return &v }
	scheme := models.GradeScheme{Theory: "12", Plus: "+", Minus: "-", Late: "D", BonusPercent: 4, LateFactors: []float64{1, 0.85}}
	c := store.GradeChange{
		SourceID: 3, SubjectName: "ОП", Scheme: scheme,
		Columns:       []models.GradeColumn{{Key: "lab1", Label: "Лаба 1", Max: 12}, {Key: "lab2", Label: "Лаба 2", Max: 12}},
		NotifiedTotal: 12, Total: 12,
		NotifiedParts:   map[string]*float64{"lab1": f(12), "lab2": f(0)},
		Parts:           map[string]*float64{"lab1": f(12), "lab2": f(0)},
		NotifiedDetails: map[string]models.LabCells{"lab1": {Theory: f(12)}, "lab2": {}},
		Details:         map[string]models.LabCells{"lab1": {Theory: f(12)}, "lab2": {Plus: f(2), Late: f(1)}},
	}
	msg := gradeChangeMessage("https://m3105.ru", c)
	for _, want := range []string{"📝 <b>ОП</b>: <b>12</b>", "• Лаба 2 принята, осталось сдать теормин — на кону 11,02",
		"• Лаба 2: плюсиков 0 → 2", "• Лаба 2: просрочка, 1-я ступень — лаба даст ×0,85"} {
		if !strings.Contains(msg, want) {
			t.Errorf("no %q in:\n%s", want, msg)
		}
	}
	if strings.Contains(msg, "Лаба 1") {
		t.Errorf("unchanged lab listed:\n%s", msg)
	}
	c.Details = c.NotifiedDetails
	if msg := gradeChangeMessage("https://m3105.ru", c); msg != "" {
		t.Errorf("nothing changed, got:\n%s", msg)
	}
}

func TestSwapMessages(t *testing.T) {
	sess := models.PracticeSession{ID: 24, SubjectName: "Программирование", SubjectShortName: "Прога",
		StartsAt: time.Date(2026, 10, 26, 20, 30, 0, 0, msk)}
	req := swapRequestMessage("https://m3105.ru", sess, msk, "Оля <К>", SwapPlace{Place: 1, Lab: 42}, SwapPlace{Place: 4, Lab: 41})
	for _, want := range []string{"Оля &lt;К&gt;", "«Прога», пн, 26 окт, 20:30", "ваше 4-е место (лаба №41) на 1-е (лаба №42)", "/practice?session=24"} {
		if !strings.Contains(req, want) {
			t.Errorf("request lacks %q:\n%s", want, req)
		}
	}
	if msg := swapDeclinedMessage("https://m3105.ru", sess, msk, "Маша"); !strings.Contains(msg, "Обмен не состоялся") {
		t.Errorf("declined: %s", msg)
	}
	if msg := swapDoneMessage("https://m3105.ru", sess, msk, "Оля", 1); !strings.Contains(msg, "теперь вы 1-е") {
		t.Errorf("done: %s", msg)
	}

	// Кнопки несут id запроса, и бот узнаёт их по префиксу; Telegram ограничивает callback_data 64 байтами.
	rows := swapKeyboard(1234567890)["inline_keyboard"].([][]map[string]string)
	if len(rows) != 1 || len(rows[0]) != 2 {
		t.Fatalf("keyboard = %v", rows)
	}
	ok, no := rows[0][0]["callback_data"], rows[0][1]["callback_data"]
	if ok != swapAcceptPrefix+"1234567890" || no != swapDeclinePrefix+"1234567890" || len(ok) > 64 {
		t.Fatalf("callback data = %q, %q", ok, no)
	}
}

func TestBarsChangeMessage(t *testing.T) {
	v := func(f float64) *float64 { return &f }
	c := store.BarsChange{NotifiedTotal: 10, NotifiedParts: map[string]*float64{"c1": v(10), "final": nil}}
	c.Name, c.Total, c.Mark = "Матан <1>", 45.5, "Отл., A"
	c.Columns = []models.GradeColumn{{Key: "c1", Label: "КР"}, {Key: "final", Label: "Экзамен"}}
	c.Parts = map[string]*float64{"c1": v(10), "final": v(35.5)}
	msg := barsChangeMessage("https://m3105.ru/", []store.BarsChange{c})
	for _, want := range []string{"<b>Матан &lt;1&gt;</b>: 10 → <b>45,5</b> (+35,5)", "• Экзамен: — → 35,5", "Отл., A", "https://m3105.ru/me"} {
		if !strings.Contains(msg, want) {
			t.Errorf("нет %q в:\n%s", want, msg)
		}
	}
	if strings.Contains(msg, "КР") {
		t.Errorf("лишний неизменившийся балл:\n%s", msg)
	}
	if notice := barsNoticeMessage("https://m3105.ru"); strings.ContainsAny(strings.ReplaceAll(notice, "m3105", ""), "0123456789") {
		t.Errorf("баллы в тексте для журнала: %s", notice)
	}
	c.NotifiedTotal, c.NotifiedParts, c.NotifiedMark = c.Total, c.Parts, c.Mark
	if msg := barsChangeMessage("", []store.BarsChange{c}); msg != "" {
		t.Errorf("сообщение ни о чём: %s", msg)
	}
}
