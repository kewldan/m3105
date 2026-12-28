-- +goose Up
-- О каком начале экзамена бот уже напомнил: перенесли экзамен — напомнит снова.
ALTER TABLE events ADD COLUMN reminded_for timestamptz;

-- Номер семестра обучения. Всё, что есть сейчас, — первый; когда в настройках
-- текущим станет второй, старые предметы уйдут в «Прошлые семестры».
ALTER TABLE subjects ADD COLUMN semester smallint NOT NULL DEFAULT 1 CHECK (semester BETWEEN 1 AND 12);
ALTER TABLE settings ADD COLUMN semester smallint NOT NULL DEFAULT 1 CHECK (semester BETWEEN 1 AND 12);

-- Сколько даёт экзамен и сколько нужно набрать до него для допуска; 0 — нет.
ALTER TABLE grade_sources ADD COLUMN exam_max double precision NOT NULL DEFAULT 0 CHECK (exam_max >= 0);
ALTER TABLE grade_sources ADD COLUMN exam_admission double precision NOT NULL DEFAULT 0 CHECK (exam_admission >= 0);
-- Где экзамен — столбец таблицы, его максимум уже известен.
UPDATE grade_sources g SET exam_max = COALESCE((
    SELECT (c->>'max')::float8 FROM jsonb_array_elements(g.columns) c WHERE c->>'key' = 'exam' LIMIT 1), 0);

-- +goose Down
ALTER TABLE grade_sources DROP COLUMN exam_admission;
ALTER TABLE grade_sources DROP COLUMN exam_max;
ALTER TABLE settings DROP COLUMN semester;
ALTER TABLE subjects DROP COLUMN semester;
ALTER TABLE events DROP COLUMN reminded_for;
