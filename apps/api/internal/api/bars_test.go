package api_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/kewldan/edu3105/apps/api/internal/bars"
	"github.com/kewldan/edu3105/apps/api/internal/models"
	"github.com/kewldan/edu3105/apps/api/internal/store"
)

const (
	barsStudent    = "985001"
	barsToken      = "11111111-2222-3333-4444-555555555555"
	barsOtherToken = "99999999-2222-3333-4444-555555555555"
)

// testBarsConfig — настройки, с которыми запущен тестовый API.
var testBarsConfig bars.Config

// fakeBars — БАРС с родительскими аккаунтами: ссылка → студент, логин → пароль.
var fakeBars = struct {
	sync.Mutex
	down     bool
	students map[string]string    // token → isu
	accounts map[string][2]string // login → пароль, isu
	mark     float64
}{
	students: map[string]string{barsToken: barsStudent, barsOtherToken: "985002"},
	accounts: map[string][2]string{"mama": {"secret-pass", barsStudent}},
	mark:     10,
}

func fakeBarsServer() *httptest.Server {
	mux := http.NewServeMux()
	reply := func(w http.ResponseWriter, v any) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(v)
	}
	mux.HandleFunc("POST /registration/{token}", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Login, Password, RetryPassword string }
		_ = json.NewDecoder(r.Body).Decode(&in)
		isu, ok := fakeBars.students[r.PathValue("token")]
		if !ok || in.Password == "" || in.Password != in.RetryPassword {
			http.Error(w, "", http.StatusNotFound)
			return
		}
		fakeBars.accounts[in.Login] = [2]string{in.Password, isu}
	})
	mux.HandleFunc("POST /login", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Login, Password string }
		_ = json.NewDecoder(r.Body).Decode(&in)
		if acc, ok := fakeBars.accounts[in.Login]; !ok || acc[0] != in.Password {
			http.Error(w, "", http.StatusUnauthorized)
			return
		}
		w.Header().Set("Authorization", "Bearer session-of-"+in.Login)
	})
	isuOf := func(r *http.Request) string {
		return fakeBars.accounts[strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer session-of-")][1]
	}
	mux.HandleFunc("GET /users/current_user/", func(w http.ResponseWriter, r *http.Request) {
		reply(w, map[string]any{"id": 1, "selected_year": "2026/2027", "selected_term": 1,
			"selected_role": map[string]any{"id": 4, "name": "Родитель", "main_user": map[string]any{"id": 2, "login": isuOf(r)}}})
	})
	mux.HandleFunc("GET /journal/disciplines", func(w http.ResponseWriter, _ *http.Request) {
		reply(w, []map[string]any{{"id": 5, "name": "Матан", "checkpoint_plan_ids": []int{9}}})
	})
	mux.HandleFunc("GET /journal/groups-and-flows", func(w http.ResponseWriter, _ *http.Request) {
		// Лекции и практика — два потока одного плана.
		reply(w, []map[string]any{
			{"type": "flow", "identifier": "12", "checkpoint_plan_ids": []int{9}},
			{"type": "flow", "identifier": "13", "checkpoint_plan_ids": []int{9}},
		})
	})
	mux.HandleFunc("GET /marks/9/flow/{flow}/student", func(w http.ResponseWriter, r *http.Request) {
		reply(w, map[string]any{
			"headers": map[string]any{"plan": map[string]any{"id": 9, "regular_checkpoints": []map[string]any{{"id": 3, "name": "КР", "max_grade": 60}},
				"final_checkpoint": map[string]any{"id": 4, "type": "Экзамен", "max_grade": 40}}},
			"students": []map[string]any{{"student_login": isuOf(r), "marks": map[string]any{
				"regular": []map[string]any{{"id": 1, "checkpoint_id": 3, "mark": fakeBars.mark}}, "total": fakeBars.mark}}},
		})
	})
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fakeBars.Lock()
		defer fakeBars.Unlock()
		if fakeBars.down {
			http.Error(w, "", http.StatusBadGateway)
			return
		}
		mux.ServeHTTP(w, r)
	}))
}

func barsLink(token string) map[string]string {
	return map[string]string{"link": "https://bars.itmo.ru/register/" + token}
}

// waitBars дожидается фонового чтения журналов.
func waitBars(t *testing.T, c *client, ready func(st map[string]any) bool) map[string]any {
	t.Helper()
	for range 100 {
		if st := c.do("GET", "/api/v1/me/bars", nil, 200); ready(st) {
			return st
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("не дождались: %v", c.do("GET", "/api/v1/me/bars", nil, 200))
	return nil
}

func TestBars(t *testing.T) {
	ctx := context.Background()
	admin := newClient(t).bearer(testAPIToken)
	admin.do("POST", "/api/v1/admin/students/import", map[string]string{"text": "ИСУ\tФИО\tПоток\tГруппа\n" +
		barsStudent + "\tБарсова Вера Ильинична\t8\tM3181\n985002\tЧужаков Пётр Ильич\t8\tM3181\n"}, 200)
	vera := claimAs(t, "Вера Барсова", "Барсова Вера Ильинична")
	petr := claimAs(t, "Пётр Чужаков", "Чужаков Пётр Ильич")
	veraID := userIDByName(t, admin, "Вера Барсова")

	// Пилот: закрыто гостю и студенту не из списка.
	newClient(t).do("GET", "/api/v1/me/bars", nil, 401)
	if st := petr.do("GET", "/api/v1/me/bars", nil, 200); st["enabled"] != false {
		t.Fatalf("открыто не из списка: %v", st)
	}
	petr.do("POST", "/api/v1/me/bars", barsLink(barsOtherToken), 403)

	// Плохая ссылка, неизвестная ссылка, ссылка другого студента, неверный пароль.
	for _, link := range []string{"", "https://evil.example/register/" + barsToken, "https://bars.itmo.ru/register/../login"} {
		vera.do("POST", "/api/v1/me/bars", map[string]string{"link": link}, 422)
	}
	vera.do("POST", "/api/v1/me/bars", barsLink("00000000-0000-0000-0000-000000000000"), 422)
	if res := vera.do("POST", "/api/v1/me/bars", barsLink(barsOtherToken), 422); !strings.Contains(fmt.Sprint(res["fields"]), "другого студента") {
		t.Errorf("чужая ссылка: %v", res)
	}
	vera.do("POST", "/api/v1/me/bars", map[string]string{"login": "mama", "password": "wrong"}, 422)
	if st := vera.do("GET", "/api/v1/me/bars", nil, 200); st["linked"] != false {
		t.Fatalf("привязалось после ошибок: %v", st)
	}

	synced := func(st map[string]any) bool { return st["syncedAt"] != nil }
	// Готовый аккаунт, потом замена на свой по ссылке.
	vera.do("POST", "/api/v1/me/bars", map[string]string{"login": "mama", "password": "secret-pass"}, 200)
	waitBars(t, vera, synced)
	vera.do("POST", "/api/v1/me/bars", barsLink(barsToken), 200)
	st := waitBars(t, vera, synced)
	grades := st["grades"].([]any)
	if len(grades) != 1 {
		t.Fatalf("предмет с двумя потоками пришёл %d раз", len(grades))
	}
	g := grades[0].(map[string]any)
	if g["name"] != "Матан" || g["total"] != 10.0 || g["maxTotal"] != 100.0 || g["parts"].(map[string]any)["final"] != nil {
		t.Errorf("баллы: %v", g)
	}

	// Пароль в базе зашифрован, в ответ не попадает; в рейтинге БАРС нет.
	var login string
	var sealed []byte
	if err := testPool.QueryRow(ctx, `SELECT login, password FROM bars_links WHERE user_id = $1`, veraID).Scan(&login, &sealed); err != nil {
		t.Fatal(err)
	}
	fakeBars.Lock()
	password := fakeBars.accounts[login][0]
	fakeBars.Unlock()
	if !strings.HasPrefix(login, "m3105-") || password == "" || strings.Contains(string(sealed), password) {
		t.Errorf("аккаунт %q хранится неправильно", login)
	}
	if raw := fmt.Sprint(st); strings.Contains(raw, login) || strings.Contains(raw, password) {
		t.Error("логин или пароль БАРС ушёл в ответ")
	}
	if raw := fmt.Sprint(petr.do("GET", "/api/v1/grades", nil, 200)); strings.Contains(raw, "Барсова") {
		t.Error("баллы БАРС попали в рейтинг")
	}

	// Новый балл: фоновое чтение по расписанию, разница для бота.
	svc, err := bars.New(store.New(testPool), testBarsConfig)
	if err != nil {
		t.Fatal(err)
	}
	syncNow := func() {
		if _, err := testPool.Exec(ctx, `UPDATE bars_links SET attempted_at = now() - interval '1 day'`); err != nil {
			t.Fatal(err)
		}
		run, cancel := context.WithCancel(ctx)
		defer cancel()
		go svc.Run(run)
		waitBars(t, vera, func(map[string]any) bool {
			var busy bool
			_ = testPool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM bars_links WHERE attempted_at < now() - interval '1 hour'
				OR (sync_error = '' AND synced_at < attempted_at))`).Scan(&busy)
			return !busy
		})
	}
	fakeBars.Lock()
	fakeBars.mark = 25.5
	fakeBars.Unlock()
	syncNow()
	if _, err := testPool.Exec(ctx, `UPDATE users SET telegram_id = 985001 WHERE id = $1`, veraID); err != nil {
		t.Fatal(err)
	}
	if _, err := testPool.Exec(ctx, `INSERT INTO bot_chats (chat_id, telegram_id) VALUES (985001, 985001)`); err != nil {
		t.Fatal(err)
	}
	changes, err := store.New(testPool).ListBarsChanges(ctx)
	if err != nil || len(changes) != 1 || changes[0].NotifiedTotal != 10 || changes[0].Total != 25.5 {
		t.Fatalf("изменения: %+v, %v", changes, err)
	}
	if err := store.New(testPool).MarkBarsNotified(ctx, changes[0]); err != nil {
		t.Fatal(err)
	}
	if changes, _ = store.New(testPool).ListBarsChanges(ctx); len(changes) != 0 {
		t.Errorf("повтор уведомления: %+v", changes)
	}

	// БАРС лежит: старые баллы на месте, есть сообщение.
	fakeBars.Lock()
	fakeBars.down = true
	fakeBars.Unlock()
	syncNow()
	st = waitBars(t, vera, func(st map[string]any) bool { return st["syncError"] != "" })
	if len(st["grades"].([]any)) != 1 {
		t.Error("баллы пропали из-за недоступного БАРС")
	}
	vera.do("POST", "/api/v1/me/bars", barsLink(barsToken), 502)
	fakeBars.Lock()
	fakeBars.down = false
	fakeBars.Unlock()

	// Отвязка стирает всё.
	count := func() (n int) {
		if err := testPool.QueryRow(ctx, `SELECT (SELECT count(*) FROM bars_links) + (SELECT count(*) FROM bars_grades)`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if st = vera.do("DELETE", "/api/v1/me/bars", nil, 200); st["linked"] != false || count() != 0 {
		t.Errorf("после отвязки: %v, строк %d", st, count())
	}
	vera.do("DELETE", "/api/v1/me/bars", nil, 200)

	// Админ отвязал студента от аккаунта — баллы БАРС больше не его.
	vera.do("POST", "/api/v1/me/bars", barsLink(barsToken), 200)
	waitBars(t, vera, synced)
	admin.do("DELETE", fmt.Sprintf("/api/v1/admin/users/%d/student", veraID), nil, 200)
	if st = vera.do("GET", "/api/v1/me/bars", nil, 200); st["enabled"] != false || len(st["grades"].([]any)) != 0 {
		t.Errorf("после отвязки админом: %v", st)
	}
	if err := store.New(testPool).PurgeBarsLinks(ctx); err != nil || count() != 0 {
		t.Errorf("чужой аккаунт БАРС остался: %v", err)
	}
}

// Рейтинг: оценённая в БАРС работа считается только по БАРС, остальное добавляет таблица;
// без согласия БАРС в рейтинг не идёт.
func TestBarsRating(t *testing.T) {
	ctx := context.Background()
	admin := newClient(t).bearer(testAPIToken)
	admin.do("POST", "/api/v1/admin/students/import", map[string]string{"text": barsStudent + "\tБарсова Вера Ильинична\tM3181\t8"}, 200)
	header := ",ФИО,Итог,ИСУ\n"
	setFakeTab("11", header+`1,Чужаков Пётр Ильич,20,985002`+"\n")
	setFakeTab("12", header)
	setFakeTab("13", "Вкладка,Среднее\n1,2\n")
	addSource := func(subject string, membersOnly bool) int64 {
		subj := admin.do("POST", "/api/v1/admin/subjects", map[string]any{"name": subject, "color": "blue"}, 201)
		id := int64(subj["id"].(float64))
		t.Cleanup(func() { admin.do("DELETE", fmt.Sprintf("/api/v1/admin/subjects/%d", id), nil, 200) })
		src := admin.do("POST", "/api/v1/admin/grade-sources", map[string]any{"subjectId": id, "membersOnly": membersOnly,
			"spreadsheet": "https://docs.google.com/spreadsheets/d/1RPnkkIYz1yWKvegiurVcmc-UIvRXBZZ7OqjRtw_gI9E/edit",
			"syncMinutes": 180, "enabled": true, "nameColumn": "ФИО", "idColumn": "ИСУ", "totalColumn": "Итог"}, 201)
		return int64(src["id"].(float64))
	}
	source := addSource("Матан", false)
	addSource("Физика", false) // рейтингу курса нужны хотя бы два предмета
	sync := func() { admin.do("POST", fmt.Sprintf("/api/v1/admin/grade-sources/%d/sync", source), nil, 200) }
	sync()

	fakeBars.Lock()
	fakeBars.mark = 34
	fakeBars.Unlock()
	vera := claimAs(t, "Вера Рейтингова", "Барсова Вера Ильинична")
	vera.do("POST", "/api/v1/me/bars", barsLink(barsToken), 200)
	st := waitBars(t, vera, func(st map[string]any) bool { return st["syncedAt"] != nil })
	if st["inRating"] != false || st["grades"].([]any)[0].(map[string]any)["sourceId"] != float64(source) {
		t.Fatalf("состояние: %v", st)
	}

	// find ищет Веру в рейтинге глазами гостя.
	find := func(id int64) map[string]any {
		for _, r := range newClient(t).do("GET", fmt.Sprintf("/api/v1/grades?source=%d", id), nil, 200)["rows"].([]any) {
			if r := r.(map[string]any); r["name"] == "Барсова Вера" {
				return r
			}
		}
		return nil
	}
	if find(source) != nil || find(-1) != nil {
		t.Fatal("баллы БАРС в рейтинге без согласия")
	}
	if st = vera.do("PUT", "/api/v1/me/bars", map[string]bool{"inRating": true}, 200); st["inRating"] != true {
		t.Fatalf("не включилось: %v", st)
	}

	// В таблице строки нет: балл БАРС как есть; работы наружу не уходят.
	r := find(source)
	if r == nil || r["total"] != 34.0 || len(r["parts"].(map[string]any)) != 0 || fmt.Sprint(r["bars"]) != "map[total:100]" {
		t.Fatalf("строка по БАРС: %v", r)
	}
	if c := find(-1); c == nil || c["total"] != 34.0 || c["parts"].(map[string]any)["matan"] != 34.0 || fmt.Sprint(c["bars"]) != "map[matan:100]" {
		t.Errorf("рейтинг курса: %v", c)
	}
	mine := vera.do("GET", "/api/v1/me", nil, 200)["grades"].([]any)
	if len(mine) != 1 || mine[0].(map[string]any)["total"] != 34.0 || fmt.Sprint(mine[0].(map[string]any)["course"]) != "map[rank:1 size:2]" {
		t.Errorf("места в профиле: %v", mine)
	}

	// Какая работа какая, не сказано: больший итог, а не сумма.
	sheet := func(total, kr1, kr2, rgr string) {
		t.Helper()
		setFakeTab("11", ",ФИО,Итог,ИСУ,КР1,КР2,РГР\n1,Чужаков Пётр Ильич,20,985002,20,,\n2,Барсова Вера Ильинична,"+
			strings.Join([]string{total, barsStudent, kr1, kr2, rgr}, ",")+"\n")
		sync()
	}
	for total, want := range map[string]float64{"20": 34, "60": 60} {
		sheet(total, total, "", "")
		if r := find(source); r["total"] != want || (r["bars"] != nil) != (want == 34) {
			t.Errorf("в таблице %s: %v", total, r)
		}
	}

	setColumns := func(kr2 string) {
		t.Helper()
		if _, err := testPool.Exec(ctx, `UPDATE grade_sources SET columns = $2 WHERE id = $1`, source, []models.GradeColumn{
			{Key: "kr1", Label: "КР 1", Header: "КР1", Max: 70, Bars: "КР"},
			{Key: "kr2", Label: "КР 2", Header: "КР2", Max: 70, Bars: kr2},
			{Key: "rgr", Label: "РГР", Header: "РГР", Max: 20},
		}); err != nil {
			t.Fatal(err)
		}
	}
	for _, c := range []struct {
		name, kr2          string // какой работе БАРС соответствует вторая КР
		total, k1, k2, rgr string
		want               float64
		parts, bars        string
	}{
		{"в БАРС меньше — верим БАРС", "", "50", "50", "", "", 34, "map[kr1:34 kr2:<nil> rgr:<nil>]", "map[kr1:60 total:100]"},
		{"новая работа прибавляется", "", "65", "50", "", "15", 49, "map[kr1:34 kr2:<nil> rgr:15]", "map[kr1:60 total:100]"},
		{"в таблице работы ещё нет", "", "15", "", "", "15", 49, "map[kr1:34 kr2:<nil> rgr:15]", "map[kr1:60 total:100]"},
		{"две части одной работы", "КР", "65", "20", "30", "15", 49, "map[kr1:20 kr2:30 rgr:15]", "map[total:100]"},
	} {
		setColumns(c.kr2)
		sheet(c.total, c.k1, c.k2, c.rgr)
		if r := find(source); r["total"] != c.want || fmt.Sprint(r["parts"]) != c.parts || fmt.Sprint(r["bars"]) != c.bars {
			t.Errorf("%s: %v", c.name, r)
		}
	}
	// В БАРС оценены все работы: итог таблицы больше суммы её столбцов (так
	// нормируют АиСД), но прибавлять уже нечего.
	setColumns("")
	sheet("65", "50", "", "")
	if r := find(source); r["total"] != 49.0 {
		t.Errorf("журнал БАРС ещё не заполнен: %v", r)
	}
	var allColumns string
	if err := testPool.QueryRow(ctx, `UPDATE bars_grades g SET columns = (SELECT jsonb_agg(c) FROM jsonb_array_elements(g.columns) c
			WHERE g.parts->>(c->>'key') IS NOT NULL)
		FROM bars_grades old WHERE old.user_id = g.user_id AND old.plan_id = g.plan_id AND g.total = 34 RETURNING old.columns::text`).Scan(&allColumns); err != nil {
		t.Fatal(err)
	}
	if r := find(source); r["total"] != 34.0 || fmt.Sprint(r["bars"]) != "map[kr1:60 total:100]" {
		t.Errorf("журнал БАРС заполнен: %v", r)
	}
	if _, err := testPool.Exec(ctx, `UPDATE bars_grades SET columns = $1::text::jsonb WHERE total = 34`, allColumns); err != nil {
		t.Fatal(err)
	}
	// Названия работы в плане студента нет (другой поток): складывать опасно, берётся больший итог.
	setColumns("Лабораторные")
	for total, want := range map[string]float64{"20": 34, "65": 65} {
		sheet(total, total, "", "")
		if r := find(source); r["total"] != want || fmt.Sprint(r["parts"]) != "map[kr1:"+total+" kr2:<nil> rgr:<nil>]" {
			t.Errorf("чужой план, в таблице %s: %v", total, r)
		}
	}
	// Чужая строка остаётся по таблице.
	for _, r := range newClient(t).do("GET", fmt.Sprintf("/api/v1/grades?source=%d", source), nil, 200)["rows"].([]any) {
		if r := r.(map[string]any); r["name"] == "Чужаков Пётр" && (r["total"] != 20.0 || r["bars"] != nil) {
			t.Errorf("чужая строка: %v", r)
		}
	}

	// Таблица одной группы чужих не принимает.
	setFakeTab("11", header+`1,Чужаков Пётр Ильич,20,985002`+"\n")
	sync()
	if _, err := testPool.Exec(ctx, `UPDATE grade_sources SET members_only = true WHERE id = $1`, source); err != nil {
		t.Fatal(err)
	}
	if mine = vera.do("GET", "/api/v1/me", nil, 200)["grades"].([]any); len(mine) != 0 {
		t.Errorf("строка в таблице чужой группы: %v", mine)
	}
	if _, err := testPool.Exec(ctx, `UPDATE grade_sources SET members_only = false WHERE id = $1`, source); err != nil {
		t.Fatal(err)
	}

	vera.do("PUT", "/api/v1/me/bars", map[string]bool{"inRating": false}, 200)
	if find(source) != nil {
		t.Error("выключенные баллы остались в рейтинге")
	}
	vera.do("DELETE", "/api/v1/me/bars", nil, 200)
	admin.do("DELETE", fmt.Sprintf("/api/v1/admin/users/%d/student", userIDByName(t, admin, "Вера Барсова")), nil, 200)
}
