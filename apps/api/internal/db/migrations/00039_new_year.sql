-- +goose Up
-- Новогоднее оформление сайта: включает и выключает админ в настройках.
ALTER TABLE settings ADD COLUMN new_year boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE settings DROP COLUMN new_year;
