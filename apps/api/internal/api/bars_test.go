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
