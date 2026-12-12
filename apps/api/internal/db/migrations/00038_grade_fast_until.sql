-- +goose Up
-- До этого времени таблица сверяется раз в несколько минут (grades.FastSyncEvery),
-- а не раз в sync_hours: когда баллы вот-вот выложат.
ALTER TABLE grade_sources ADD COLUMN fast_until timestamptz;

-- Лайвкодинг по ОП обещали на выходных 12–13 декабря.
UPDATE grade_sources g SET fast_until = '2026-12-14 00:00:00+03'
FROM subjects s WHERE s.id = g.subject_id AND s.slug = 'osnovy-programmirovaniya' AND g.parent_id IS NULL;

-- +goose Down
ALTER TABLE grade_sources DROP COLUMN fast_until;
