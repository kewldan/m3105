package store

import (
	"context"
	"time"

	"github.com/kewldan/edu3105/apps/api/internal/models"
)

// PrepNote is a subject's exam preparation note.
type PrepNote struct {
	SubjectID int64  `db:"subject_id" json:"-"`
	Title     string `db:"title" json:"title"`
	Path      string `db:"path" json:"path"`
	// Trainer: the note lists the questions («## Теормин»), so the site has
	// flash cards for it at path + "/trainer".
	Trainer bool `db:"trainer" json:"trainer"`
}

// ListPrepNotes returns the published «Подготовка к экзамену…» note of every
// subject that has one, by subject id; the latest wins.
func (s *Store) ListPrepNotes(ctx context.Context, viewerGroup string) (map[int64]PrepNote, error) {
	args := []any{}
	q := `SELECT DISTINCT ON (n.subject_id) n.subject_id, n.title, '/notes/' || s.slug || '/' || n.slug AS path,
			n.content ~ '(^|\n)## Теормин' AS trainer
		FROM notes n JOIN subjects s ON s.id = n.subject_id
		WHERE n.status = 'published' AND n.title ILIKE 'подготовка к экзамену%'` + audienceIn("n", viewerGroup, &args) + `
		ORDER BY n.subject_id, n.number DESC, n.id DESC`
	list, err := many[PrepNote](ctx, s.db, q, args...)
	if err != nil {
		return nil, err
	}
	out := make(map[int64]PrepNote, len(list))
	for _, n := range list {
		out[n.SubjectID] = n
	}
	return out, nil
}

// ListExamsToRemind returns exams starting in (from, to] the bot has not
// reminded about; a moved exam counts as not reminded.
func (s *Store) ListExamsToRemind(ctx context.Context, from, to time.Time) ([]models.Event, error) {
	return many[models.Event](ctx, s.db, `SELECT `+eventCols+` FROM events e LEFT JOIN subjects s ON s.id = e.subject_id
		WHERE e.kind = 'exam' AND e.starts_at > $1 AND e.starts_at <= $2 AND e.reminded_for IS DISTINCT FROM e.starts_at
		ORDER BY e.starts_at, e.id`, from, to)
}

// MarkExamReminded remembers which start time the reminder was about.
func (s *Store) MarkExamReminded(ctx context.Context, id int64, startsAt time.Time) error {
	return s.exec(ctx, `UPDATE events SET reminded_for = $2 WHERE id = $1`, id, startsAt)
}

// ListBotChatsForEvent returns subscribed chats the event is meant for. An
// event of some groups goes only to accounts known to be in them: exams are
// entered per group, and a chat without a group would get every one.
func (s *Store) ListBotChatsForEvent(ctx context.Context, eventID int64) ([]BotChat, error) {
	return many[BotChat](ctx, s.db, `SELECT `+botChatCols+` FROM bot_chats c WHERE c.subscribed AND EXISTS (
		SELECT 1 FROM events e WHERE e.id = $1 AND (e.audience = '{}'
			OR e.audience && audience_scope((SELECT u.group_name FROM users u WHERE u.telegram_id = c.telegram_id AND u.group_name <> ''))))
		ORDER BY c.chat_id`, eventID)
}
