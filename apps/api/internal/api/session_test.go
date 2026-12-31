package api_test

import (
	"context"
	"fmt"
	"net/url"
	"testing"
	"time"

	"github.com/kewldan/edu3105/apps/api/internal/models"
	"github.com/kewldan/edu3105/apps/api/internal/store"
)

// TestExamSession: экзамены на главной с конспектом подготовки, семестры и
// прогноз по экзамену в источнике баллов.
func TestExamSession(t *testing.T) {
	spec := loadSpec(t)
	c := newClient(t).bearer(testAPIToken)
	id := func(m map[string]any) int64 { return int64(m["id"].(float64)) }

	subj := c.do("POST", "/api/v1/admin/subjects", map[string]any{"name": "Сессионный анализ", "color": "teal"}, 201)
	if subj["semester"] != float64(1) {
		t.Fatalf("новый предмет не в текущем семестре: %v", subj["semester"])
	}
	subjPath := fmt.Sprintf("/api/v1/admin/subjects/%d", id(subj))
	t.Cleanup(func() { c.do("DELETE", subjPath, nil, 200) })
	c.do("POST", "/api/v1/admin/notes", map[string]any{"subjectId": id(subj), "number": 1, "title": "Подготовка к экзамену",
		"content": "Вводная\n\n## Теормин\n\n### 1. Поле\n\nОпределение", "status": "published"}, 201)

	event := func(title, kind string, at time.Time, extra map[string]any) {
		in := map[string]any{"title": title, "kind": kind, "subjectId": id(subj), "startsAt": at.Format(time.RFC3339)}
		for k, v := range extra {
			in[k] = v
		}
		e := c.do("POST", "/api/v1/admin/events", in, 201)
		t.Cleanup(func() { c.do("DELETE", fmt.Sprintf("/api/v1/admin/events/%d", id(e)), nil, 200) })
	}
	now := time.Now()
	event("Экзамен через месяц", "exam", now.AddDate(0, 0, 30), nil)
	event("Экзамен чужой группы", "exam", now.AddDate(0, 0, 5), map[string]any{"audience": []string{"group:М3199"}})
	event("Экзамен давно", "exam", now.AddDate(0, 0, -3), nil)
	event("Контрольная", "test", now.AddDate(0, 0, 4), nil)

	exams := func(query string) map[string]map[string]any {
		out := map[string]map[string]any{}
		for _, raw := range c.do("GET", "/api/v1/home"+query, nil, 200)["exams"].([]any) {
			e := raw.(map[string]any)
			out[e["title"].(string)] = e
		}
		return out
	}
	mine := exams("?for=" + url.QueryEscape("М3105"))
	if len(mine) != 1 || mine["Экзамен через месяц"] == nil {
		t.Fatalf("экзамены группы: %v", mine)
	}
	e := mine["Экзамен через месяц"]
	assertMatchesSchema(t, spec, "ExamItem", e)
	prep, _ := e["prep"].(map[string]any)
	if prep == nil || prep["trainer"] != true || prep["path"] != fmt.Sprintf("/notes/%s/podgotovka-k-ekzamenu", subj["slug"]) {
		t.Fatalf("конспект подготовки: %v", e["prep"])
	}
	if all := exams(""); len(all) != 2 {
		t.Fatalf("гость видит все будущие экзамены, а пришло: %v", all)
	}

	// Предмет прошлого семестра уходит с главной, но остаётся в списке.
	settings := c.do("GET", "/api/v1/admin/settings", nil, 200)
	t.Cleanup(func() { settings["semester"] = 1; c.do("PUT", "/api/v1/admin/settings", settings, 200) })
	settings["semester"] = 2
	c.do("PUT", "/api/v1/admin/settings", settings, 200)
	has := func(items []any) bool {
		for _, raw := range items {
			if raw.(map[string]any)["slug"] == subj["slug"] {
				return true
			}
		}
		return false
	}
	if has(c.do("GET", "/api/v1/home", nil, 200)["subjects"].([]any)) {
		t.Fatal("предмет прошлого семестра остался на главной")
	}
	found := false
	for _, s := range c.list("/api/v1/subjects", 200) {
		found = found || s["slug"] == subj["slug"]
	}
	if !found {
		t.Fatal("предмет прошлого семестра пропал из списка")
	}
	// Правка без семестра его не трогает, новый предмет встаёт в текущий.
	if got := c.do("PUT", subjPath, map[string]any{"name": "Сессионный анализ", "slug": subj["slug"], "color": "teal"}, 200); got["semester"] != float64(1) {
		t.Fatalf("правка сменила семестр: %v", got["semester"])
	}
	next := c.do("POST", "/api/v1/admin/subjects", map[string]any{"name": "Анализ, часть 2", "color": "teal"}, 201)
	t.Cleanup(func() { c.do("DELETE", fmt.Sprintf("/api/v1/admin/subjects/%d", id(next)), nil, 200) })
	if next["semester"] != float64(2) {
		t.Fatalf("новый предмет не в текущем семестре: %v", next["semester"])
	}
	c.do("PUT", subjPath, map[string]any{"name": "Сессионный анализ", "color": "teal", "semester": 13}, 422)
}

// TestExamForecastAndPeopleSearch: настройки экзамена видны в рейтинге, а
// студенты из него находятся поиском.
func TestExamForecastAndPeopleSearch(t *testing.T) {
	spec := loadSpec(t)
	c := newClient(t).bearer(testAPIToken)
	setFakeTab("11", "ФИО,ИСУ,КР,Экзамен,Итог\nЁлкин Семён Петрович,555001,20,,20\n")
	subj := c.do("POST", "/api/v1/admin/subjects", map[string]any{"name": "Предмет с экзаменом", "color": "teal"}, 201)
	subjectID := int64(subj["id"].(float64))
	t.Cleanup(func() { c.do("DELETE", fmt.Sprintf("/api/v1/admin/subjects/%d", subjectID), nil, 200) })
	in := map[string]any{"subjectId": subjectID, "spreadsheet": "1RPnkkIYz1yWKvegiurVcmc-UIvRXBZZ7OqjRtw_gI9E", "syncMinutes": 180, "enabled": true,
		"tabPattern": "^M3105$", "nameColumn": "ФИО", "idColumn": "ИСУ", "totalColumn": "Итог", "maxTotal": 100, "examMax": 120, "examAdmission": 48,
		"columns": []map[string]any{{"key": "kr", "header": "КР", "max": 60}, {"key": "exam", "header": "Экзамен", "max": 40}}}
	c.do("POST", "/api/v1/admin/grade-sources", in, 422)
	in["examMax"] = 40
	src := c.do("POST", "/api/v1/admin/grade-sources", in, 201)
	srcID := int64(src["id"].(float64))
	c.do("POST", fmt.Sprintf("/api/v1/admin/grade-sources/%d/sync", srcID), nil, 200)

	source := c.do("GET", fmt.Sprintf("/api/v1/grades?source=%d", srcID), nil, 200)["source"].(map[string]any)
	assertMatchesSchema(t, spec, "GradeSourceSummary", source)
	exam, _ := source["exam"].(map[string]any)
	if exam == nil || exam["max"] != float64(40) || exam["admission"] != float64(48) || exam["column"] != "exam" {
		t.Fatalf("экзамен источника: %v", source["exam"])
	}

	for _, q := range []string{"елкин", "Семён Ёлк", "`krby"} {
		hits := c.list("/api/v1/search?q="+url.QueryEscape(q), 200)
		if len(hits) != 1 || hits[0]["kind"] != "person" || hits[0]["title"] != "Ёлкин Семён" {
			t.Errorf("поиск %q: %v", q, hits)
			continue
		}
		assertMatchesSchema(t, spec, "SearchResult", hits[0])
	}
	// Отчества в рейтинге нет — и найти по нему нельзя.
	if hits := c.list("/api/v1/search?q="+url.QueryEscape("Петрович"), 200); len(hits) != 0 {
		t.Errorf("нашлось по отчеству: %v", hits)
	}
}

// TestExamReminders: о каждом начале экзамена бот напоминает один раз и только
// тем, чей это экзамен.
func TestExamReminders(t *testing.T) {
	ctx := t.Context()
	st := store.New(testPool)
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := testPool.Exec(ctx, q, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO users (name, telegram_id, group_name, approved_at, webauthn_id) VALUES
		('Свой', 990001, 'М3190', now(), 'exam-1'), ('Чужой', 990002, 'М3191', now(), 'exam-2')`)
	exec(`INSERT INTO bot_chats (chat_id, telegram_id) VALUES (990001, 990001), (990002, 990002), (990003, 990003)`)
	t.Cleanup(func() {
		_, _ = testPool.Exec(context.Background(), `DELETE FROM bot_chats WHERE chat_id BETWEEN 990001 AND 990003`)
		_, _ = testPool.Exec(context.Background(), `DELETE FROM users WHERE telegram_id BETWEEN 990001 AND 990003`)
		_, _ = testPool.Exec(context.Background(), `DELETE FROM events WHERE title = 'Экзамен М3190'`)
	})
	now := time.Now()
	var id int64
	if err := testPool.QueryRow(ctx, `INSERT INTO events (title, kind, starts_at, audience) VALUES ('Экзамен М3190', 'exam', $1, '{group:М3190}') RETURNING id`,
		now.Add(10*time.Hour)).Scan(&id); err != nil {
		t.Fatal(err)
	}
	due := func() []models.Event {
		t.Helper()
		list, err := st.ListExamsToRemind(ctx, now, now.Add(24*time.Hour))
		if err != nil {
			t.Fatal(err)
		}
		return list
	}
	list := due()
	if len(list) != 1 || list[0].ID != id {
		t.Fatalf("к напоминанию: %v", list)
	}
	chats, err := st.ListBotChatsForEvent(ctx, id)
	if err != nil || len(chats) != 1 || chats[0].ChatID != 990001 {
		t.Fatalf("получатели: %v, %v", chats, err)
	}
	if err := st.MarkExamReminded(ctx, id, list[0].StartsAt); err != nil {
		t.Fatal(err)
	}
	if left := due(); len(left) != 0 {
		t.Fatalf("напомнил дважды: %v", left)
	}
	exec(`UPDATE events SET starts_at = starts_at + interval '1 hour' WHERE id = $1`, id)
	if moved := due(); len(moved) != 1 {
		t.Fatal("о перенесённом экзамене не напомнил")
	}
}
