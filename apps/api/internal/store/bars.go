package store

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/kewldan/edu3105/apps/api/internal/models"
)

const barsLinkCols = `b.user_id, b.isu, b.login, b.password, b.period, b.synced_at, b.sync_error, b.in_rating, b.created_at`

// barsSource is the rating of a BARS subject: the first shown source of it.
const barsSource = `SELECT s.id FROM grade_sources s
	WHERE s.subject_id = g.subject_id AND s.parent_id IS NULL AND s.enabled ORDER BY s.id LIMIT 1`

// GetBarsLink returns the student's BARS account. An account left from another
// student (the admin unlinked the user since) counts as missing.
func (s *Store) GetBarsLink(ctx context.Context, userID int64) (models.BarsLink, error) {
	return one[models.BarsLink](ctx, s.db, `SELECT `+barsLinkCols+` FROM bars_links b
		JOIN users u ON u.id = b.user_id AND u.isu = b.isu WHERE b.user_id = $1`, userID)
}

// SaveBarsLink stores a new BARS account, dropping the previous one with its
// scores. It counts as just tried: the caller reads the scores itself.
func (s *Store) SaveBarsLink(ctx context.Context, l models.BarsLink) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM bars_links WHERE user_id = $1`, l.UserID); err != nil {
			return wrap(err)
		}
		_, err := tx.Exec(ctx, `INSERT INTO bars_links (user_id, isu, login, password, attempted_at) VALUES ($1, $2, $3, $4, now())`,
			l.UserID, l.ISU, l.Login, l.Password)
		return wrap(err)
	})
}

// DeleteBarsLink forgets the BARS account and every score read with it.
func (s *Store) DeleteBarsLink(ctx context.Context, userID int64) error {
	return s.exec(ctx, `DELETE FROM bars_links WHERE user_id = $1`, userID)
}

// SetBarsInRating lets the student's BARS scores into the public rating or
// takes them out.
func (s *Store) SetBarsInRating(ctx context.Context, userID int64, on bool) error {
	return s.exec(ctx, `UPDATE bars_links SET in_rating = $2 WHERE user_id = $1`, userID, on)
}

// PurgeBarsLinks deletes the accounts of users who are no longer the student
// the account belongs to.
func (s *Store) PurgeBarsLinks(ctx context.Context) error {
	_, err := s.db.Exec(ctx, `DELETE FROM bars_links b USING users u
		WHERE u.id = b.user_id AND u.isu IS DISTINCT FROM b.isu`)
	return wrap(err)
}

// ClaimDueBarsLinks returns the accounts of these students (nil — of all) to read now — never
// tried, read longer than every ago, or failed longer than retry ago — and
// marks them as tried, so that a slow or crashed read does not repeat at once.
func (s *Store) ClaimDueBarsLinks(ctx context.Context, isus []string, now time.Time, every, retry time.Duration) ([]models.BarsLink, error) {
	return many[models.BarsLink](ctx, s.db, `UPDATE bars_links b SET attempted_at = $2::timestamptz FROM users u
		WHERE u.id = b.user_id AND u.isu = b.isu AND ($1::text[] IS NULL OR b.isu = ANY($1)) AND (b.attempted_at IS NULL
			OR b.attempted_at <= $2::timestamptz - make_interval(secs => CASE WHEN b.synced_at IS NOT NULL AND b.sync_error = '' THEN $3::float8 ELSE $4::float8 END))
		RETURNING `+barsLinkCols, isus, now, every.Seconds(), retry.Seconds())
}

// MarkBarsSyncFailed keeps the old scores and stores the message for the
// student. login guards against an account replaced during the read.
func (s *Store) MarkBarsSyncFailed(ctx context.Context, userID int64, login, msg string) error {
	_, err := s.db.Exec(ctx, `UPDATE bars_links SET sync_error = $3 WHERE user_id = $1 AND login = $2`, userID, login, msg)
	return wrap(err)
}

// ReplaceBarsGrades makes the student's BARS scores exactly grades. Subjects
// seen for the first time start as already notified; the rest keep notified_*
// for the bot to report the difference. An account removed or replaced during
// the read is left alone.
func (s *Store) ReplaceBarsGrades(ctx context.Context, userID int64, login, period string, grades []models.BarsGrade) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE bars_links SET synced_at = now(), sync_error = '', period = $3
			WHERE user_id = $1 AND login = $2`, userID, login, period)
		if err != nil || tag.RowsAffected() == 0 {
			return wrap(err)
		}
		ids := make([]int64, len(grades))
		batch := &pgx.Batch{}
		for i, g := range grades {
			ids[i] = g.PlanID
			batch.Queue(`INSERT INTO bars_grades (user_id, plan_id, position, name, total, max_total, mark, columns, parts, changed_at, subject_id,
					notified_total, notified_mark, notified_parts)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$5,$7,$9)
				ON CONFLICT (user_id, plan_id) DO UPDATE SET position = EXCLUDED.position, name = EXCLUDED.name,
					total = EXCLUDED.total, max_total = EXCLUDED.max_total, mark = EXCLUDED.mark,
					columns = EXCLUDED.columns, parts = EXCLUDED.parts, changed_at = EXCLUDED.changed_at,
					subject_id = EXCLUDED.subject_id`,
				userID, g.PlanID, i, g.Name, g.Total, g.MaxTotal, g.Mark, g.Columns, g.Parts, g.ChangedAt, g.SubjectID)
		}
		if err := tx.SendBatch(ctx, batch).Close(); err != nil {
			return wrap(err)
		}
		_, err = tx.Exec(ctx, `DELETE FROM bars_grades WHERE user_id = $1 AND NOT (plan_id = ANY($2))`, userID, ids)
		return wrap(err)
	})
}

// ListBarsGrades returns the student's BARS scores in the journal's order.
func (s *Store) ListBarsGrades(ctx context.Context, userID int64) ([]models.BarsGrade, error) {
	return many[models.BarsGrade](ctx, s.db, `SELECT g.plan_id, g.name, g.total, g.max_total, g.mark, g.columns, g.parts,
		g.changed_at, (`+barsSource+`) AS source_id
		FROM bars_grades g WHERE g.user_id = $1 ORDER BY g.position, g.plan_id`, userID)
}

// BarsChange is a BARS score the student has not been told about.
type BarsChange struct {
	models.BarsGrade
	ChatID        int64               `db:"chat_id"`
	UserID        int64               `db:"user_id"`
	NotifiedTotal float64             `db:"notified_total"`
	NotifiedMark  string              `db:"notified_mark"`
	NotifiedParts map[string]*float64 `db:"notified_parts"`
}

// ListBarsChanges returns changed BARS scores of accounts with a subscribed bot chat.
func (s *Store) ListBarsChanges(ctx context.Context) ([]BarsChange, error) {
	return many[BarsChange](ctx, s.db, `SELECT c.chat_id, g.user_id, g.plan_id, g.name, g.total, g.max_total, g.mark,
			g.columns, g.parts, g.changed_at, g.notified_total, g.notified_mark, g.notified_parts
		FROM bars_grades g
		JOIN bars_links b ON b.user_id = g.user_id
		JOIN users u ON u.id = g.user_id AND u.isu = b.isu
		JOIN bot_chats c ON c.telegram_id = u.telegram_id AND c.subscribed
		WHERE g.notified_total <> g.total OR g.notified_mark <> g.mark
			OR jsonb_strip_nulls(g.notified_parts) <> jsonb_strip_nulls(g.parts)
		ORDER BY c.chat_id, g.position, g.plan_id`)
}

// MarkBarsNotified records what the student has now seen.
func (s *Store) MarkBarsNotified(ctx context.Context, c BarsChange) error {
	return s.exec(ctx, `UPDATE bars_grades SET notified_total = $3, notified_mark = $4, notified_parts = $5
		WHERE user_id = $1 AND plan_id = $2`, c.UserID, c.PlanID, c.Total, c.Mark, c.Parts)
}
