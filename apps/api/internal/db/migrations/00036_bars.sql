-- +goose Up
-- Личные баллы из БАРС (bars.itmo.ru). Студент выпускает ссылку «для родителей»,
-- сайт заводит по ней отдельный аккаунт БАРС только для чтения и держит его
-- логин с зашифрованным паролем (AES-GCM, ключ BARS_KEY — вне базы). Сам студент
-- отозвать такой аккаунт не может, поэтому данные обеих таблиц не попадают в
-- бэкап (deploy/backup/backup.sh), а отвязка удаляет пароль безвозвратно.
CREATE TABLE bars_links (
    user_id      bigint PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    -- Чьи баллы видит аккаунт по версии БАРС. Разошёлся с users.isu — связь удаляется.
    isu          text NOT NULL,
    login        text NOT NULL,
    password     bytea NOT NULL,
    -- Период, за который лежат баллы: "2026/2027, autumn".
    period       text NOT NULL DEFAULT '',
    attempted_at timestamptz,
    synced_at    timestamptz,
    sync_error   text NOT NULL DEFAULT '',
    created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE bars_grades (
    user_id        bigint NOT NULL REFERENCES bars_links (user_id) ON DELETE CASCADE,
    plan_id        bigint NOT NULL,
    position       int NOT NULL DEFAULT 0,
    name           text NOT NULL,
    total          double precision NOT NULL DEFAULT 0,
    max_total      double precision NOT NULL DEFAULT 100,
    -- Утверждённая оценка словами («Отл., A», «Зачет»); пусто — ещё не утверждена.
    mark           text NOT NULL DEFAULT '',
    columns        jsonb NOT NULL DEFAULT '[]',
    parts          jsonb NOT NULL DEFAULT '{}',
    -- Когда преподаватель последний раз менял отметку, по данным БАРС.
    changed_at     timestamptz,
    -- Что последний раз видел студент в Telegram, как в grade_rows.
    notified_total double precision NOT NULL DEFAULT 0,
    notified_parts jsonb NOT NULL DEFAULT '{}',
    notified_mark  text NOT NULL DEFAULT '',
    PRIMARY KEY (user_id, plan_id)
);

-- +goose Down
DROP TABLE bars_grades;
DROP TABLE bars_links;
