package api

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"unicode"
	"unicode/utf8"

	"github.com/kewldan/edu3105/apps/api/internal/bars"
	"github.com/kewldan/edu3105/apps/api/internal/httpx"
	"github.com/kewldan/edu3105/apps/api/internal/models"
	"github.com/kewldan/edu3105/apps/api/internal/userauth"
)

// RunBarsSync keeps the BARS scores fresh until ctx ends.
func (h *Handler) RunBarsSync(ctx context.Context) { h.bars.Run(ctx) }

// barsState is what the student sees about their own BARS account. The scores
// are personal: others see only a subject's total, in the rating, and only
// when the student lets them in.
func (h *Handler) barsState(ctx context.Context, user models.User) (models.BarsState, error) {
	st := models.BarsState{Enabled: h.bars.Open(user.ISU), Grades: []models.BarsGrade{}}
	if !st.Enabled {
		return st, nil
	}
	link, err := h.store.GetBarsLink(ctx, user.ID)
	if errors.Is(err, httpx.ErrNotFound) {
		return st, nil
	}
	if err != nil {
		return st, err
	}
	st.Linked, st.SyncedAt, st.SyncError, st.InRating = true, link.SyncedAt, link.SyncError, link.InRating
	st.Grades, err = h.store.ListBarsGrades(ctx, user.ID)
	return st, err
}

func (h *Handler) respondBars(w http.ResponseWriter, r *http.Request, user models.User) {
	st, err := h.barsState(r.Context(), user)
	if err != nil {
		httpx.Fail(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, st)
}

// barsUser returns the signed-in student; it answers the request itself on failure.
func (h *Handler) barsUser(w http.ResponseWriter, r *http.Request) (models.User, bool) {
	id, _ := userauth.UserID(r.Context())
	user, err := h.store.GetUser(r.Context(), id)
	if err != nil {
		httpx.Fail(w, err)
		return user, false
	}
	return user, true
}

func (h *Handler) getMyBars(w http.ResponseWriter, r *http.Request) {
	if user, ok := h.barsUser(w, r); ok {
		h.respondBars(w, r, user)
	}
}

// connectBars makes or takes a parent account of BARS and stores it encrypted.
func (h *Handler) connectBars(w http.ResponseWriter, r *http.Request) {
	user, ok := h.barsUser(w, r)
	if !ok {
		return
	}
	if !h.bars.Open(user.ISU) {
		httpx.Error(w, http.StatusForbidden, "bars_closed", "Баллы из БАРС пока доступны не всем")
		return
	}
	var in models.BarsConnectInput
	if err := httpx.Decode(r, &in); err != nil {
		httpx.Fail(w, err)
		return
	}
	if err := in.Validate(); err != nil {
		httpx.Fail(w, err)
		return
	}
	err := h.bars.Connect(r.Context(), user.ID, user.ISU, in)
	field := "link"
	if in.Token == "" {
		field = "login"
	}
	for _, known := range []error{bars.ErrRejected, bars.ErrLink, bars.ErrNoStudent, bars.ErrOtherStudent} {
		if errors.Is(err, known) {
			httpx.Fail(w, &httpx.ValidationError{Fields: map[string]string{field: upperFirst(known.Error())}})
			return
		}
	}
	if errors.Is(err, bars.ErrTooMany) {
		httpx.Error(w, http.StatusTooManyRequests, "rate_limited", upperFirst(bars.ErrTooMany.Error()))
		return
	}
	if errors.Is(err, bars.ErrUnavailable) {
		slog.Warn("bars connect", "user", user.ID, "err", err)
		httpx.Error(w, http.StatusBadGateway, "bars_unavailable", upperFirst(bars.ErrUnavailable.Error()))
		return
	}
	if err != nil {
		httpx.Fail(w, err)
		return
	}
	h.respondBars(w, r, user)
}

// rateBars lets the student's BARS scores into the public rating or takes them out.
func (h *Handler) rateBars(w http.ResponseWriter, r *http.Request) {
	user, ok := h.barsUser(w, r)
	if !ok {
		return
	}
	var in models.BarsRatingInput
	if err := httpx.Decode(r, &in); err != nil {
		httpx.Fail(w, err)
		return
	}
	if err := h.store.SetBarsInRating(r.Context(), user.ID, in.InRating); err != nil {
		httpx.Fail(w, err)
		return
	}
	h.respondBars(w, r, user)
}

// disconnectBars deletes the password and the scores for good.
func (h *Handler) disconnectBars(w http.ResponseWriter, r *http.Request) {
	user, ok := h.barsUser(w, r)
	if !ok {
		return
	}
	if err := h.store.DeleteBarsLink(r.Context(), user.ID); err != nil && !errors.Is(err, httpx.ErrNotFound) {
		httpx.Fail(w, err)
		return
	}
	h.respondBars(w, r, user)
}

func upperFirst(s string) string {
	r, n := utf8.DecodeRuneInString(s)
	return string(unicode.ToUpper(r)) + s[n:]
}
