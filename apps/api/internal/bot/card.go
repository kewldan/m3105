package bot

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/kewldan/edu3105/apps/api/internal/models"
)

// cardTimeout bounds drawing a card: the bot answers one message at a time,
// so a stuck web app must not hold up everyone else's.
const cardTimeout = 10 * time.Second

// gradesCard is the picture with all of a student's scores, made to be
// forwarded to friends: the same subjects and numbers as in the /grades text,
// no ISU number. GradesCard in apps/web/lib/report/grades-card.tsx mirrors it.
type gradesCard struct {
	UserID   int64         `json:"userId"`
	Name     string        `json:"name"`
	Group    string        `json:"group"`
	PhotoURL string        `json:"photoUrl"`
	Date     string        `json:"date"`
	Site     string        `json:"site"`
	Subjects []cardSubject `json:"subjects"`
}

type cardSubject struct {
	Name    string               `json:"name"`
	Color   string               `json:"color"`
	Icon    string               `json:"icon"`
	Total   float64              `json:"total"`
	Max     float64              `json:"max"`
	Mark    string               `json:"mark"`
	Places  []string             `json:"places"`
	Columns []models.GradeColumn `json:"columns"`
	Parts   map[string]*float64  `json:"parts"`
}

func newGradesCard(site string, user models.User, lines []gradeLine, now time.Time) gradesCard {
	_, host, ok := strings.Cut(strings.TrimRight(site, "/"), "://")
	if !ok {
		host = strings.TrimRight(site, "/")
	}
	card := gradesCard{
		UserID: user.ID, Name: user.Name, Group: models.NormalizeGroup(user.GroupName), PhotoURL: user.PhotoURL,
		Date: fmt.Sprintf("%d %s %d", now.Day(), ruMonthsFull[now.Month()-1], now.Year()),
		Site: host, Subjects: make([]cardSubject, 0, len(lines)),
	}
	for _, l := range lines {
		places := []string{}
		// В таблице одной группы (английский) учебных групп нет: место одно.
		if l.Source.MembersOnly {
			places = addPlace(places, l.Row.CourseRank, l.Row.CourseSize, "в группе")
		} else {
			places = addPlace(places, l.Row.GroupRank, l.Row.GroupSize, "в группе")
			places = addPlace(places, l.Row.CourseRank, l.Row.CourseSize, "на курсе")
		}
		card.Subjects = append(card.Subjects, cardSubject{
			Name: l.Source.Label(), Color: l.Source.SubjectColor, Icon: l.Source.SubjectIcon,
			Total: l.Row.Total, Max: l.Source.MaxTotal,
			Mark:   models.Mark(l.Row.Total, l.Source.MaxTotal, l.Source.PassFail),
			Places: places, Columns: l.Source.Columns, Parts: l.Row.Parts,
		})
	}
	return card
}

// addPlace adds "3-е из 28 в группе"; a place among one says nothing.
func addPlace(places []string, rank, size int, where string) []string {
	if size < 2 {
		return places
	}
	return append(places, fmt.Sprintf("%d-е из %d %s", rank, size, where))
}

// GradesCard returns the PNG of a score card. The scores go in the body: they
// are personal and must not end up in access logs.
func (r *Reports) GradesCard(ctx context.Context, card gradesCard) ([]byte, error) {
	body, err := json.Marshal(card)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, r.url+"/api/grades-card", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	return r.fetch(req)
}

// sendGradesCard follows the /grades text with the picture. The caption
// travels with a forwarded photo, so it is written for the friends.
func (b *Bot) sendGradesCard(ctx context.Context, chatID int64, user models.User, lines []gradeLine) error {
	now, _ := b.site(ctx)
	renderCtx, cancel := context.WithTimeout(ctx, cardTimeout)
	defer cancel()
	png, err := b.opts.Reports.GradesCard(renderCtx, newGradesCard(b.opts.SiteURL, user, lines, now))
	if err != nil {
		b.log.Warn("grades card", "user", user.ID, "err", err)
		return b.api.SendHTML(ctx, chatID, "Карточку с баллами нарисовать не получилось, попробуй позже.", SendOptions{ReplyMarkup: menu})
	}
	caption := "🎓 Мои баллы · <a href=\"" + strings.TrimRight(b.opts.SiteURL, "/") + "/grades\">рейтинг на сайте</a>"
	return b.api.SendPhoto(ctx, chatID, png, caption, nil)
}
