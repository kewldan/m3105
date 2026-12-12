// Package api wires HTTP handlers to the store and auth service.
package api

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"github.com/kewldan/edu3105/apps/api/internal/auth"
	"github.com/kewldan/edu3105/apps/api/internal/bars"
	"github.com/kewldan/edu3105/apps/api/internal/bot"
	"github.com/kewldan/edu3105/apps/api/internal/buildinfo"
	"github.com/kewldan/edu3105/apps/api/internal/config"
	"github.com/kewldan/edu3105/apps/api/internal/cpplint"
	"github.com/kewldan/edu3105/apps/api/internal/files"
	"github.com/kewldan/edu3105/apps/api/internal/grades"
	"github.com/kewldan/edu3105/apps/api/internal/httpx"
	"github.com/kewldan/edu3105/apps/api/internal/models"
	"github.com/kewldan/edu3105/apps/api/internal/revalidate"
	"github.com/kewldan/edu3105/apps/api/internal/semester"
	"github.com/kewldan/edu3105/apps/api/internal/store"
	"github.com/kewldan/edu3105/apps/api/internal/userauth"
)

// Handler holds dependencies for every route.
type Handler struct {
	store *store.Store
	auth  *auth.Service
	users *userauth.Service
	cfg   config.Config
	// revalidator is nil when the frontend cache drop is not configured.
	revalidator *revalidate.Notifier
	// files is nil when attachment storage is not configured.
	files files.Storage
	// resizer is nil without imgproxy: previews then fall back to originals.
	resizer *files.Resizer
	// admin is nil without a bot token or ADMIN_CHAT_ID; its methods then do nothing.
	admin *bot.AdminNotifier
	// notify is nil without a bot token; its methods then do nothing.
	notify *bot.Notifier
	// grades copies score sheets; also used for a manual sync from the admin panel.
	grades *grades.Syncer
	// bars reads personal scores from BARS; nil without BARS_KEY.
	bars *bars.Service
	// cpp checks C++ style; nil when neither the service nor local tools are available.
	cpp cpplint.Service
	// reverters replay journal snapshots per entity; filled by mountAdmin.
	reverters map[string]reverter
}

// New constructs the handler set. fs may be nil: uploads then answer 503.
func New(st *store.Store, au *auth.Service, users *userauth.Service, cfg config.Config, fs files.Storage) *Handler {
	// config.Load уже проверил настройки imgproxy; ошибка здесь — только в тестах с ручным конфигом.
	resizer, err := files.NewResizer(cfg.Imgproxy, cfg.Files)
	if err != nil {
		slog.Error("imgproxy disabled", "err", err)
	}
	revalidator := revalidate.New(cfg.WebURL, cfg.RevalidateToken)
	syncer := grades.NewSyncer(st, &grades.Fetcher{Client: &http.Client{Timeout: 30 * time.Second}, BaseURL: cfg.SheetsURL})
	// Синк идёт по таймеру, мимо админского middleware revalidateCache.
	syncer.OnSynced = func() { revalidator.Tags(tagsForPath("/admin/grade-sources")...) }
	// Ключ уже проверил config.Load; ошибка здесь — только в тестах с ручным конфигом.
	barsSvc, err := bars.New(st, cfg.Bars)
	if err != nil {
		slog.Error("bars disabled", "err", err)
	}
	return &Handler{
		store:       st,
		auth:        au,
		users:       users,
		cfg:         cfg,
		revalidator: revalidator,
		files:       fs,
		resizer:     resizer,
		admin:       bot.NewAdminNotifier(cfg.TelegramBotToken, cfg.AdminChatID, cfg.PublicURL, st, bot.NewReports(cfg.WebURL, cfg.RevalidateToken)),
		notify:      bot.NewNotifier(cfg.TelegramBotToken, cfg.PublicURL, st),
		grades:      syncer,
		bars:        barsSvc,
		cpp:         newCppService(cfg),
	}
}

// newCppService picks the remote checker, or local tools outside production:
// in production the tools must not run next to the API's secrets.
func newCppService(cfg config.Config) cpplint.Service {
	if cfg.CppLintURL != "" {
		return cpplint.NewClient(cfg.CppLintURL)
	}
	if cfg.Env == "production" {
		return nil
	}
	c, err := cpplint.Find(2)
	if err != nil {
		slog.Debug("cpp check disabled", "err", err)
		return nil
	}
	return c
}

// healthz answers liveness checks and tells which commit is deployed.
func healthz(w http.ResponseWriter, _ *http.Request) {
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "ok", "commit": buildinfo.Commit()})
}

// Router builds the chi router with all routes mounted.
func (h *Handler) Router() http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(trustedRealIP)
	r.Use(requestLogger)
	r.Use(middleware.Recoverer)
	r.Use(timeoutExcept(30*time.Second, isFileTransfer))
	r.Use(middleware.Compress(5, "application/json", "text/calendar", "image/svg+xml"))

	r.Get("/healthz", healthz)
	// Короткий адрес для README: m3105.ru/api/badges/dark?isu=…
	r.Get("/api/badges/{style}", h.getBadge)

	r.Route("/api/v1", func(r chi.Router) {
		r.Use(h.users.Middleware)
		r.Get("/healthz", healthz)
		r.Get("/openapi.yaml", h.getOpenAPI)
		r.Get("/docs", h.getDocs)
		r.Get("/settings", h.getSettings)
		r.Get("/home", h.getHome)
		r.Get("/subjects", h.listSubjects)
		r.Get("/subjects/{slug}", h.getSubject)
		r.Get("/labs", h.listLabs)
		r.Get("/labs/{subject}/{slug}", h.getLab)
		r.Get("/calendar", h.getCalendar)
		r.Get("/calendar.ics", h.getCalendarICS)
		r.Get("/pages", h.listPages)
		r.Get("/pages/{slug}", h.getPage)
		r.Get("/notes", h.listNotes)
		r.Get("/notes/{subject}/{slug}", h.getNote)
		r.Get("/quizzes", h.listQuizzes)
		r.Get("/quizzes/{slug}", h.getQuiz)
		r.Get("/search", h.search)
		r.Post("/cpp/check", h.checkCpp)
		r.Get("/grades", h.getGrades)
		r.Get("/badges/{style}", h.getBadge)
		r.Get("/practice", h.listPractice)
		r.Get("/practice/{id}", h.getPractice)
		r.With(userauth.Require, h.requireApproved).Put("/practice/{id}/signups", h.setPracticeSignup)
		r.With(userauth.Require, h.requireApproved).Delete("/practice/{id}/signups", h.setPracticeSignup)
		r.With(userauth.Require, h.requireApproved).Post("/practice/{id}/skip", h.skipPractice)
		r.With(userauth.Require, h.requireApproved).Post("/practice/{id}/not-reached", h.notReachedPractice)
		r.With(userauth.Require, h.requireApproved).Post("/practice/{id}/swaps", h.requestSwap)
		r.With(userauth.Require, h.requireApproved).Post("/practice/swaps/{id}/accept", h.acceptSwap)
		r.With(userauth.Require, h.requireApproved).Delete("/practice/swaps/{id}", h.deleteSwap)
		// Comments: reading is public, writing needs a student session.
		r.Get("/comments/{target}/{id}", h.listComments)
		r.With(userauth.Require, h.requireApproved).Post("/comments/{target}/{id}", h.createComment)
		r.With(userauth.Require).Delete("/comments/{id}", h.deleteComment)
		// Вложения: студент загружает файл, потом прикрепляет его id к комментарию.
		r.With(userauth.Require, h.requireApproved).Post("/files", h.uploadFile)
		r.Get("/files/{id}/{name}", h.serveFile)

		r.Route("/auth", func(r chi.Router) {
			r.Post("/login", h.login)
			r.Post("/logout", h.logout)
			r.Get("/me", h.adminMe)

			r.Post("/telegram", h.telegramLogin)
			r.Post("/dev-login", h.devLogin)
			r.Post("/passkey/register/begin", h.passkeyRegisterBegin)
			r.Post("/passkey/register/finish", h.passkeyRegisterFinish)
			r.Post("/passkey/login/begin", h.passkeyLoginBegin)
			r.Post("/passkey/login/finish", h.passkeyLoginFinish)
			r.Route("/user", func(r chi.Router) {
				r.Get("/me", h.me)
				r.Post("/logout", h.userLogout)
			})
		})

		r.Route("/me", func(r chi.Router) {
			r.Use(userauth.Require)
			r.Get("/", h.me)
			r.Get("/students", h.freeStudents)
			r.Post("/claim", h.claimStudent)
			r.With(h.requireApproved).Put("/labs/{id}/done", h.setLabDone(true))
			r.With(h.requireApproved).Delete("/labs/{id}/done", h.setLabDone(false))
			r.Delete("/passkeys/{id}", h.deletePasskey)
			// Личные баллы из БАРС; отвязать аккаунт можно всегда.
			r.Get("/bars", h.getMyBars)
			r.With(h.requireApproved).Post("/bars", h.connectBars)
			r.With(h.requireApproved).Put("/bars", h.rateBars)
			r.Delete("/bars", h.disconnectBars)
		})

		r.Route("/admin", func(r chi.Router) {
			r.Use(h.requireStaff)
			r.Use(h.revalidateCache)
			h.mountAdmin(r)
		})
	})

	r.NotFound(func(w http.ResponseWriter, _ *http.Request) {
		httpx.Error(w, http.StatusNotFound, "not_found", "Маршрут не найден")
	})
	return r
}

// timeoutExcept bounds handler time like middleware.Timeout, skipping requests
// for which skip returns true.
func timeoutExcept(d time.Duration, skip func(*http.Request) bool) func(http.Handler) http.Handler {
	limit := middleware.Timeout(d)
	return func(next http.Handler) http.Handler {
		limited := limit(next)
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if skip(r) {
				next.ServeHTTP(w, r)
				return
			}
			limited.ServeHTTP(w, r)
		})
	}
}

func requestLogger(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		next.ServeHTTP(ww, r)
		slog.Info("http",
			"method", r.Method,
			"path", r.URL.Path,
			"status", ww.Status(),
			"bytes", ww.BytesWritten(),
			"dur", time.Since(start).Round(time.Millisecond).String(),
			"ip", auth.ClientIP(r),
		)
	})
}

// ---- shared helpers ----

// siteContext bundles settings-derived values used by several handlers.
type siteContext struct {
	Settings models.Settings
	Loc      *time.Location
	Now      time.Time
}

func (h *Handler) site(ctx context.Context) (siteContext, error) {
	st, err := h.store.GetSettings(ctx)
	if err != nil {
		return siteContext{}, err
	}
	loc, err := time.LoadLocation(st.Timezone)
	if err != nil {
		loc = time.UTC
	}
	return siteContext{Settings: st, Loc: loc, Now: time.Now().In(loc)}, nil
}

func (sc siteContext) week(at time.Time) semester.Week {
	var start, end time.Time
	if sc.Settings.SemesterStart.Valid {
		start = sc.Settings.SemesterStart.Time
	}
	if sc.Settings.SemesterEnd.Valid {
		end = sc.Settings.SemesterEnd.Time
	}
	return semester.Compute(at, start, end, semester.Parity(sc.Settings.FirstWeekParity), sc.Loc)
}

func subjectRef(id int64, slug, name, short, color, icon string) *models.SubjectRef {
	if slug == "" {
		return nil
	}
	return &models.SubjectRef{ID: id, Slug: slug, Name: name, ShortName: short, Color: color, Icon: icon}
}

func labToItem(l models.Lab) models.CalendarItem {
	title := fmt.Sprintf("Лаба %d · %s", l.Number, l.Title)
	desc := l.Summary
	if l.DeadlineNote != "" {
		if desc != "" {
			desc += "\n"
		}
		desc += l.DeadlineNote
	}
	return models.CalendarItem{
		ID:          "lab-" + strconv.FormatInt(l.ID, 10),
		Source:      "lab",
		Kind:        "deadline",
		Title:       title,
		StartsAt:    *l.DeadlineAt,
		Description: desc,
		Path:        "/labs/" + l.SubjectSlug + "/" + l.Slug,
		Subject:     subjectRef(l.SubjectID, l.SubjectSlug, l.SubjectName, l.SubjectShortName, l.SubjectColor, l.SubjectIcon),
		LabNumber:   l.Number,
		LabID:       l.ID,
	}
}

func eventToItem(e models.Event) models.CalendarItem {
	var sid int64
	if e.SubjectID != nil {
		sid = *e.SubjectID
	}
	return models.CalendarItem{
		ID:          "event-" + strconv.FormatInt(e.ID, 10),
		Source:      "event",
		Kind:        e.Kind,
		Title:       e.Title,
		StartsAt:    e.StartsAt,
		EndsAt:      e.EndsAt,
		AllDay:      e.AllDay,
		Location:    e.Location,
		Description: e.Description,
		URL:         e.URL,
		Subject:     subjectRef(sid, e.SubjectSlug, e.SubjectName, e.SubjectShortName, e.SubjectColor, e.SubjectIcon),
	}
}

func practiceToItem(p models.PracticeSession) models.CalendarItem {
	name := p.SubjectShortName
	if name == "" {
		name = p.SubjectName
	}
	desc := p.Note
	if p.Capacity != nil {
		desc = strings.TrimSpace(desc + "\n" + fmt.Sprintf("Мест: %d, записалось: %d", *p.Capacity, p.SignupsCount))
	}
	title := "Сдача лаб · " + name
	if p.Canceled {
		title = "Отменена: " + title
		desc = strings.TrimSpace(p.CancelReason + "\n" + desc)
	}
	return models.CalendarItem{
		ID:          "practice-" + strconv.FormatInt(p.ID, 10),
		Source:      "practice",
		Kind:        "practice",
		Canceled:    p.Canceled,
		Title:       title,
		StartsAt:    p.StartsAt,
		EndsAt:      p.EndsAt,
		Location:    p.Location,
		Description: desc,
		Path:        "/practice?session=" + strconv.FormatInt(p.ID, 10),
		Subject:     subjectRef(p.SubjectID, p.SubjectSlug, p.SubjectName, p.SubjectShortName, p.SubjectColor, p.SubjectIcon),
	}
}

// calendarScope selects which sources calendarItems merges.
type calendarScope int

const (
	scopeLabs   calendarScope = iota // lab deadlines only (home page deadline blocks)
	scopeEvents                      // events and practice sessions only (home page "События")
	scopeAll                         // everything (public calendar, ICS feed, admin overview)
)

// calendarItems merges lab deadlines, events and practice sessions inside [from, to]
// according to the scope.
// viewerGroup is the ?for= parameter: the group whose content the viewer wants.
// Empty — everything. The site passes the signed-in student's group.
func viewerGroup(r *http.Request) string {
	g := models.NormalizeGroup(r.URL.Query().Get("for"))
	if len([]rune(g)) > 40 {
		return ""
	}
	return g
}

func (h *Handler) calendarItems(ctx context.Context, from, to time.Time, subjectSlug, viewer string, scope calendarScope) ([]models.CalendarItem, error) {
	items := []models.CalendarItem{}
	if scope == scopeLabs || scope == scopeAll {
		labs, err := h.store.ListLabDeadlines(ctx, from, to, subjectSlug, viewer)
		if err != nil {
			return nil, err
		}
		for _, l := range labs {
			items = append(items, labToItem(l))
		}
	}
	if scope == scopeEvents || scope == scopeAll {
		events, err := h.store.ListEvents(ctx, &from, &to, subjectSlug, viewer)
		if err != nil {
			return nil, err
		}
		sessions, err := h.store.ListPracticeSessions(ctx, store.PracticeFilter{SubjectSlug: subjectSlug, From: &from, To: &to, For: viewer})
		if err != nil {
			return nil, err
		}
		for _, e := range events {
			items = append(items, eventToItem(e))
		}
		for _, p := range sessions {
			items = append(items, practiceToItem(p))
		}
	}
	sort.SliceStable(items, func(i, j int) bool { return items[i].StartsAt.Before(items[j].StartsAt) })
	return items, nil
}

func parseTimeParam(raw string, loc *time.Location, def time.Time) time.Time {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return def
	}
	if t, err := time.Parse(time.RFC3339, raw); err == nil {
		return t
	}
	if t, err := time.ParseInLocation("2006-01-02", raw, loc); err == nil {
		return t
	}
	return def
}
