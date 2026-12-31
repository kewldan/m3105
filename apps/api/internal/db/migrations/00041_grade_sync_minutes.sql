-- +goose Up
-- Интервал сверки в минутах вместо часов: на сессии баллы меняются весь день,
-- поэтому все таблицы сверяются раз в 15 минут, каждая в своё время
-- (store.ListDueGradeSources).
ALTER TABLE grade_sources DROP CONSTRAINT grade_sources_sync_hours_check;
ALTER TABLE grade_sources RENAME COLUMN sync_hours TO sync_minutes;
UPDATE grade_sources SET sync_minutes = 15;
ALTER TABLE grade_sources ALTER COLUMN sync_minutes SET DEFAULT 15,
    ADD CONSTRAINT grade_sources_sync_minutes_check CHECK (sync_minutes BETWEEN 5 AND 10080);

-- +goose Down
ALTER TABLE grade_sources DROP CONSTRAINT grade_sources_sync_minutes_check;
ALTER TABLE grade_sources RENAME COLUMN sync_minutes TO sync_hours;
UPDATE grade_sources SET sync_hours = GREATEST(1, sync_hours / 60);
ALTER TABLE grade_sources ALTER COLUMN sync_hours SET DEFAULT 3,
    ADD CONSTRAINT grade_sources_sync_hours_check CHECK (sync_hours BETWEEN 1 AND 168);
