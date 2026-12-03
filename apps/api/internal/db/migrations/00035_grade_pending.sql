-- +goose Up
-- Предварительные баллы: преподаватель проверил работу, но в сводную вкладку
-- балл попадёт только после защиты. Ключ — ключ столбца разбивки.
ALTER TABLE grade_rows ADD COLUMN pending jsonb NOT NULL DEFAULT '{}';

-- +goose Down
ALTER TABLE grade_rows DROP COLUMN pending;
