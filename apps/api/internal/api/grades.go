package api

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strconv"

	"github.com/go-chi/chi/v5"

	"github.com/kewldan/edu3105/apps/api/internal/httpx"
	"github.com/kewldan/edu3105/apps/api/internal/models"
	"github.com/kewldan/edu3105/apps/api/internal/userauth"
)

// RunGradeSync syncs score sheets on schedule until ctx ends.
func (h *Handler) RunGradeSync(ctx context.Context) { h.grades.Run(ctx) }

// linkGradesLater matches unlinked accounts to sheet rows by name after a
// name, group or approval change, without holding up the response.
func (h *Handler) linkGradesLater(ctx context.Context) {
	go func() {
		if _, err := h.grades.LinkByName(context.WithoutCancel(ctx)); err != nil {
			slog.Warn("link grades by name", "err", err)
		}
	}()
}

// myGrades returns the student's results in every enabled source.
func (h *Handler) myGrades(ctx context.Context, isu string) ([]models.MyGrade, error) {
	out := []models.MyGrade{}
	if isu == "" {
		return out, nil
	}
	rows, err := h.store.ListGradesByISU(ctx, isu)
	if err != nil || len(rows) == 0 {
		return out, err
	}
	sources, err := h.store.ListShownGradeSources(ctx)
	if err != nil {
		return nil, err
	}
	byID := map[int64]models.GradeSource{}
	for _, s := range sources {
		byID[s.ID] = s
	}
	for _, r := range rows {
		src, ok := byID[r.SourceID]
		if !ok {
			continue
		}
		out = append(out, models.MyGrade{
			Source:    src.Summary(),
			Group:     r.Group,
			Total:     r.Total,
			Parts:     r.Parts,
			Pending:   nonNilPending(r.Pending),
			Labs:      src.Scheme.Labs(src.Columns, r.Details),
			Course:    models.Place{Rank: r.CourseRank, Size: r.CourseSize},
			InGroup:   models.Place{Rank: r.GroupRank, Size: r.GroupSize},
			Site:      models.Place{Rank: r.SiteRank, Size: r.SiteSize},
			ChangedAt: r.ChangedAt,
			Bars:      r.Bars,
		})
	}
	return out, nil
}

// getGrades is the rating page: every row of one source. Open to everyone;
// with a student session the own row is marked and the account's group opens first.
func (h *Handler) getGrades(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var user models.User
	if userID, ok := userauth.UserID(ctx); ok {
		u, err := h.store.GetUser(ctx, userID)
		switch {
		case err == nil:
			user = u
		case !errors.Is(err, httpx.ErrNotFound):
			httpx.Fail(w, err)
			return
		}
	}
	sc, err := h.site(ctx)
	if err != nil {
		httpx.Fail(w, err)
		return
	}
	all, err := h.store.ListShownGradeSources(ctx)
	if err != nil {
		httpx.Fail(w, err)
		return
	}
	mine, err := h.store.ListGradeSourceIDsByISU(ctx, user.ISU)
	if err != nil {
		httpx.Fail(w, err)
		return
	}
	// Таблицы одной группы (английский) видят только те, кто в них есть.
	sources := make([]models.GradeSource, 0, len(all))
	for _, s := range all {
		if !s.MembersOnly || mine[s.ID] {
			sources = append(sources, s)
		}
	}
	// Сначала предметы текущего семестра, прошлые — после них.
	slices.SortStableFunc(sources, func(a, b models.GradeSource) int {
		return pastSemester(a, sc.Settings.Semester) - pastSemester(b, sc.Settings.Semester)
	})
	myGroup := user.GroupName
	if myGroup == "" {
		myGroup = sc.Settings.GroupName
	}
	resp := models.GradesResponse{
		Sources: make([]models.GradeSourceSummary, len(sources)),
		Rows:    []models.GradeEntry{},
		MyGroup: models.NormalizeGroup(myGroup),
		Linked:  user.ISU != "",
	}
	for i, s := range sources {
		resp.Sources[i] = s.Summary()
	}
	// Рейтинг курса по всем предметам — последней вкладкой.
	board := newCourseBoard(currentSources(sources, sc.Settings.Semester))
	if board != nil {
		resp.Sources = append(resp.Sources, board.summary)
	}
	if len(resp.Sources) == 0 {
		httpx.JSON(w, http.StatusOK, resp)
		return
	}
	selected := 0
	if id, err := strconv.ParseInt(r.URL.Query().Get("source"), 10, 64); err == nil {
		for i, s := range resp.Sources {
			if s.ID == id {
				selected = i
			}
		}
	}
	resp.Source = &resp.Sources[selected]
	if selected >= len(sources) {
		rows, err := board.rows(ctx, h, user.ISU)
		if err != nil {
			httpx.Fail(w, err)
			return
		}
		resp.Rows = rows
		for _, e := range rows {
			if e.Me {
				resp.MyGroup = e.Group
			}
		}
		httpx.JSON(w, http.StatusOK, resp)
		return
	}
	rows, err := h.store.ListGradeRows(ctx, sources[selected].ID)
	if err != nil {
		httpx.Fail(w, err)
		return
	}
	for _, row := range rows {
		e := models.GradeEntry{
			Name:      models.ShortName(row.FullName),
			Group:     row.Group,
			Total:     row.Total,
			Parts:     row.Parts,
			Pending:   nonNilPending(row.Pending),
			Labs:      sources[selected].Scheme.Labs(sources[selected].Columns, row.Details),
			ChangedAt: row.ChangedAt,
			Bars:      row.Bars,
			Me:        user.ISU != "" && row.ISU == user.ISU,
			Paid:      models.PaidISU(row.ISU),
			Star:      models.ItmoStar(row.FullName),
		}
		if row.UserID != nil {
			e.User = &models.PublicUser{ID: *row.UserID, Name: deref(row.UserName), PhotoURL: deref(row.UserPhoto), Group: deref(row.UserGroup)}
		}
		if e.Me {
			resp.MyGroup = row.Group
		}
		resp.Rows = append(resp.Rows, e)
	}
	httpx.JSON(w, http.StatusOK, resp)
}

func pastSemester(s models.GradeSource, current int) int {
	if s.Semester == current {
		return 0
	}
	return 1
}

// currentSources are what the course rating sums: the current semester's
// subjects, or all of them until its sheets appear.
func currentSources(sources []models.GradeSource, current int) []models.GradeSource {
	out := slices.DeleteFunc(slices.Clone(sources), func(s models.GradeSource) bool { return s.Semester != current })
	if len(out) == 0 {
		return sources
	}
	return out
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// mountGradeSources is the admin side: sheet settings and a manual sync.
func (h *Handler) mountGradeSources(r chi.Router) {
	st := h.store
	r.Post("/{id}/sync", func(w http.ResponseWriter, r *http.Request) {
		id, err := httpx.IDParam(r)
		if err != nil {
			httpx.Fail(w, err)
			return
		}
		src, err := st.GetGradeSource(r.Context(), id)
		if err != nil {
			httpx.Fail(w, err)
			return
		}
		res, err := h.grades.Sync(r.Context(), src)
		if err != nil {
			httpx.Error(w, http.StatusBadGateway, "sync_failed", err.Error())
			return
		}
		httpx.JSON(w, http.StatusOK, res)
	})
	mount[models.GradeSource, models.GradeSourceInput](h, r, crud[models.GradeSource, models.GradeSourceInput]{
		list: func(ctx context.Context, _ *http.Request) (any, error) { return st.ListGradeSources(ctx) },
		get:  st.GetGradeSource,
		create: func(ctx context.Context, in *models.GradeSourceInput) (models.GradeSource, error) {
			if err := st.CheckGradeParent(ctx, 0, in); err != nil {
				return models.GradeSource{}, err
			}
			return st.CreateGradeSource(ctx, in)
		},
		update: func(ctx context.Context, id int64, in *models.GradeSourceInput) (models.GradeSource, error) {
			if err := st.CheckGradeParent(ctx, id, in); err != nil {
				return models.GradeSource{}, err
			}
			return st.UpdateGradeSource(ctx, id, in)
		},
		del: st.DeleteGradeSource,
	})
}

// nonNilPending keeps "pending" an object in JSON for rows synced before it existed.
func nonNilPending(m map[string]float64) map[string]float64 {
	if m == nil {
		return map[string]float64{}
	}
	return m
}
