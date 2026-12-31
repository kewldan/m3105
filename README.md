# 🎓 edu3105 — сайт группы М3105

> **[m3105.ru](https://m3105.ru)** — дедлайны, лабы, конспекты, квизы и запись на сдачи в одном месте.

Монорепозиторий: публичный сайт группы и админка, в которой весь контент заполняется через формы.

- 📅 **Неделя и календарь** — чип текущей недели с чётностью, календарь дедлайнов и ICS‑подписка для Google/Apple/Outlook с напоминанием за сутки.
- 🧪 **Лабораторные** — задание, требования, порядок сдачи, варианты, материалы, дедлайн и баллы. Есть нулевая лаба.
- 📝 **Конспекты** — лекции в MDX с формулами, подсветкой кода и компонентами.
- ❓ **Квизы** — самопроверка после лекции, конструктор и импорт JSON.
- 🎓 **Сессия** — ближайшие экзамены с отсчётом на главной, тренажёр теормина, тест по всему предмету с повтором ошибок и расчёт, сколько нужно набрать на экзамене; бот напоминает накануне.
- 🙋 **Аккаунты** — вход через Telegram или пасскей, отметки «сделано» и запись на сдачи.
- 🗣️ **Комментарии** — к конспектам и лабам; пишут студенты, админ модерирует.
- 📎 **Вложения** — фото и PDF в комментариях, картинки и файлы в конспектах и лабах. Фото уменьшаются перед загрузкой, EXIF с координатами вырезается на сервере, а на страницы картинки приходят превью нужной ширины в WebP через imgproxy.
- 🔍 **Поиск по сайту** — ⌘K из любой страницы: полнотекстовый поиск Postgres по конспектам, лабам, квизам и страницам, со словоформами, поиском по мере набора и устойчивостью к опечаткам.
- 🛠️ **Проверка C++** — страница `/cpp` с редактором Monaco: clang-tidy и clang-format проверяют код по Google C++ Style Guide, замечания подсвечиваются в коде и исправляются в один клик.
- 🌳 **КЧ-песочница** — страница `/rbtree`: красно-чёрное дерево, которое можно собирать руками (перетаскивание, повороты, перекраска), пошаговая вставка и удаление с разбором случаев, проверка инварианта и задачи.
- 🎄 **Новогоднее настроение** — снег, гирлянда и отсчёт до Нового года с несданными дедлайнами; включается одним переключателем в админке.
- 📲 **Работает офлайн** — сайт ставится на телефон как приложение, а прочитанные конспекты открываются в метро без связи.
- 💬 **Полезное** — статические страницы в MDX, сгруппированные по разделам на `/p`.

## 🧱 Стек

```
apps/web    Next.js 16 · React 19 · Tailwind 4 · shadcn (Base UI) · MDX · motion
apps/api    Go · chi · PostgreSQL (pgx, goose‑миграции) · Valkey (сессии, рейт‑лимит) · MinIO (вложения, S3) · imgproxy (превью) · clang-tidy/clang-format (проверка C++)
deploy/     nginx‑конфиг, который делит трафик между API и Next
docs/       api.md, quiz-format.md
scripts/    seed.ts — демо‑данные
```

## 🗂 Схема базы

Postgres, миграции — goose (`apps/api/internal/db/migrations`). Диаграмма собирается
из живой схемы командой `bun scripts/erd.ts`, так что она не расходится с миграциями.

<!-- erd:start -->

```mermaid
erDiagram
    comments ||--o{ attachments : "comment_id"
    users ||--o{ attachments : "user_id"
    subjects ||--o{ bars_grades : "subject_id"
    bars_links ||--o{ bars_grades : "user_id"
    users ||--o{ bars_links : "user_id"
    labs ||--o{ bot_announced_labs : "lab_id"
    broadcasts ||--o{ broadcast_deliveries : "broadcast_id"
    users ||--o{ broadcast_deliveries : "user_id"
    users ||--o{ comments : "user_id"
    users ||--o{ editor_roles : "granted_by"
    users ||--o{ editor_roles : "user_id"
    users ||--o{ edits : "actor_id"
    subjects ||--o{ events : "subject_id"
    grade_sources ||--o{ grade_changes : "source_id"
    grade_sources ||--o{ grade_rows : "source_id"
    grade_sources ||--o{ grade_sources : "parent_id"
    subjects ||--o{ grade_sources : "subject_id"
    labs ||--o{ lab_completions : "lab_id"
    users ||--o{ lab_completions : "user_id"
    users ||--o{ labs : "author_id"
    subjects ||--o{ labs : "subject_id"
    users ||--o{ labs : "updated_by"
    users ||--o{ notes : "author_id"
    subjects ||--o{ notes : "subject_id"
    users ||--o{ notes : "updated_by"
    users ||--o{ passkeys : "user_id"
    subjects ||--o{ practice_rules : "subject_id"
    practice_rules ||--o{ practice_sessions : "rule_id"
    subjects ||--o{ practice_sessions : "subject_id"
    labs ||--o{ practice_signups : "lab_id"
    practice_sessions ||--o{ practice_signups : "session_id"
    users ||--o{ practice_signups : "user_id"
    practice_signups ||--o{ practice_swaps : "from_signup_id"
    practice_sessions ||--o{ practice_swaps : "session_id"
    practice_signups ||--o{ practice_swaps : "to_signup_id"
    labs ||--o{ practice_theory_signups : "lab_id"
    practice_sessions ||--o{ practice_theory_signups : "session_id"
    users ||--o{ practice_theory_signups : "user_id"
    notes ||--o{ quizzes : "note_id"
    subjects ||--o{ quizzes : "subject_id"
    attachments ||--o{ users : "avatar_id"
    notes |o..o{ comments : "target_type=note"
    labs |o..o{ comments : "target_type=lab"
    bot_chats {
        int8 chat_id PK
    }
    pages {
        int8 id PK
    }
    search_queries {
        int8 id PK
    }
    settings {
        int2 id PK
    }
    students {
        int8 id PK
    }
```

<details>
<summary>Та же схема с колонками</summary>

```mermaid
erDiagram
    comments ||--o{ attachments : "comment_id"
    users ||--o{ attachments : "user_id"
    subjects ||--o{ bars_grades : "subject_id"
    bars_links ||--o{ bars_grades : "user_id"
    users ||--o{ bars_links : "user_id"
    labs ||--o{ bot_announced_labs : "lab_id"
    broadcasts ||--o{ broadcast_deliveries : "broadcast_id"
    users ||--o{ broadcast_deliveries : "user_id"
    users ||--o{ comments : "user_id"
    users ||--o{ editor_roles : "granted_by"
    users ||--o{ editor_roles : "user_id"
    users ||--o{ edits : "actor_id"
    subjects ||--o{ events : "subject_id"
    grade_sources ||--o{ grade_changes : "source_id"
    grade_sources ||--o{ grade_rows : "source_id"
    grade_sources ||--o{ grade_sources : "parent_id"
    subjects ||--o{ grade_sources : "subject_id"
    labs ||--o{ lab_completions : "lab_id"
    users ||--o{ lab_completions : "user_id"
    users ||--o{ labs : "author_id"
    subjects ||--o{ labs : "subject_id"
    users ||--o{ labs : "updated_by"
    users ||--o{ notes : "author_id"
    subjects ||--o{ notes : "subject_id"
    users ||--o{ notes : "updated_by"
    users ||--o{ passkeys : "user_id"
    subjects ||--o{ practice_rules : "subject_id"
    practice_rules ||--o{ practice_sessions : "rule_id"
    subjects ||--o{ practice_sessions : "subject_id"
    labs ||--o{ practice_signups : "lab_id"
    practice_sessions ||--o{ practice_signups : "session_id"
    users ||--o{ practice_signups : "user_id"
    practice_signups ||--o{ practice_swaps : "from_signup_id"
    practice_sessions ||--o{ practice_swaps : "session_id"
    practice_signups ||--o{ practice_swaps : "to_signup_id"
    labs ||--o{ practice_theory_signups : "lab_id"
    practice_sessions ||--o{ practice_theory_signups : "session_id"
    users ||--o{ practice_theory_signups : "user_id"
    notes ||--o{ quizzes : "note_id"
    subjects ||--o{ quizzes : "subject_id"
    attachments ||--o{ users : "avatar_id"
    notes |o..o{ comments : "target_type=note"
    labs |o..o{ comments : "target_type=lab"
    attachments {
        text id PK
        text name
        text slug
        text content_type
        int8 size
        int4 width "может быть пустым"
        int4 height "может быть пустым"
        text sha256
        text scope
        int8 user_id FK "может быть пустым"
        int8 comment_id FK "может быть пустым"
        int2 position
        timestamptz created_at
    }
    bars_grades {
        int8 user_id PK
        int8 plan_id PK
        int4 position
        text name
        float8 total
        float8 max_total
        text mark
        jsonb columns
        jsonb parts
        timestamptz changed_at "может быть пустым"
        float8 notified_total
        jsonb notified_parts
        text notified_mark
        int8 subject_id FK "может быть пустым"
    }
    bars_links {
        int8 user_id PK
        text isu
        text login
        bytea password
        text period
        timestamptz attempted_at "может быть пустым"
        timestamptz synced_at "может быть пустым"
        text sync_error
        timestamptz created_at
        bool in_rating
    }
    bot_announced_labs {
        int8 lab_id PK
        timestamptz announced_at
    }
    bot_chats {
        int8 chat_id PK
        int8 telegram_id
        text first_name
        text username
        bool subscribed
        text digest_sent_on
        timestamptz created_at
        timestamptz updated_at
    }
    broadcast_deliveries {
        int8 id PK
        int8 broadcast_id FK
        int8 user_id FK "может быть пустым"
        int8 chat_id "может быть пустым"
        text recipient
        text status
        text error
        text text
        jsonb markup "может быть пустым"
        int4 attempts
        timestamptz created_at
        timestamptz updated_at
    }
    broadcasts {
        int8 id PK
        text kind
        text key "может быть пустым"
        text title
        text ref_type
        int8 ref_id "может быть пустым"
        timestamptz created_at
    }
    comments {
        int8 id PK
        text target_type
        int8 target_id
        int8 user_id FK
        text body
        timestamptz created_at
        timestamptz updated_at
    }
    editor_roles {
        int8 id PK
        int8 user_id FK
        text scope
        int8 granted_by FK "может быть пустым"
        timestamptz created_at
    }
    edits {
        int8 id PK
        int8 actor_id FK "может быть пустым"
        text actor_name
        text entity
        int8 entity_id
        text action
        text title
        text_array audience
        jsonb before "может быть пустым"
        jsonb after "может быть пустым"
        timestamptz reverted_at "может быть пустым"
        timestamptz created_at
    }
    events {
        int8 id PK
        text title
        text kind
        int8 subject_id FK "может быть пустым"
        timestamptz starts_at
        timestamptz ends_at "может быть пустым"
        bool all_day
        text location
        text description
        text url
        timestamptz created_at
        timestamptz updated_at
        text_array audience
        timestamptz reminded_for "может быть пустым"
    }
    grade_changes {
        int8 id PK
        int8 source_id FK
        text row_key
        text isu
        text full_name
        text group_name
        text part
        text kind
        timestamptz detected_at
        timestamptz prev_synced_at "может быть пустым"
    }
    grade_rows {
        int8 source_id PK
        text row_key PK
        text isu
        text full_name
        text group_name
        float8 total
        jsonb parts
        timestamptz changed_at
        float8 notified_total "может быть пустым"
        jsonb notified_parts
        jsonb details
        jsonb notified_details
        jsonb pending
    }
    grade_sources {
        int8 id PK
        int8 subject_id FK
        text title
        text spreadsheet_id
        text tab_pattern
        text name_column
        text id_column
        text group_column
        text total_column
        float8 max_total
        jsonb columns
        int4 sync_minutes
        bool enabled
        timestamptz synced_at "может быть пустым"
        text sync_error
        int4 rows_count
        timestamptz created_at
        timestamptz updated_at
        bool members_only
        jsonb scheme
        bool pass_fail
        int8 parent_id FK "может быть пустым"
        timestamptz fast_until "может быть пустым"
        float8 exam_max
        float8 exam_admission
    }
    lab_completions {
        int8 user_id PK
        int8 lab_id PK
        timestamptz completed_at
    }
    labs {
        int8 id PK
        int8 subject_id FK
        int4 number
        text slug
        text title
        text summary
        text content
        text requirements
        text submission
        text variants
        jsonb materials
        timestamptz deadline_at "может быть пустым"
        text deadline_note
        int4 max_score "может быть пустым"
        text teacher
        text status
        timestamptz created_at
        timestamptz updated_at
        tsvector search_vector "может быть пустым"
        text_array audience
        int8 author_id FK "может быть пустым"
        int8 updated_by FK "может быть пустым"
    }
    notes {
        int8 id PK
        int8 subject_id FK
        int4 number
        text slug
        text title
        text summary
        text content
        date lecture_date "может быть пустым"
        text status
        timestamptz created_at
        timestamptz updated_at
        tsvector search_vector "может быть пустым"
        text_array audience
        int8 author_id FK "может быть пустым"
        int8 updated_by FK "может быть пустым"
    }
    pages {
        int8 id PK
        text slug
        text title
        text summary
        text content
        int4 position
        bool show_in_nav
        text status
        timestamptz created_at
        timestamptz updated_at
        tsvector search_vector "может быть пустым"
        text category
    }
    passkeys {
        text id PK
        int8 user_id FK
        text label
        jsonb credential
        timestamptz created_at
        timestamptz last_used_at "может быть пустым"
    }
    practice_rules {
        int8 id PK
        int8 subject_id FK
        int2 weekday
        time start_time
        time end_time "может быть пустым"
        text weeks
        date starts_on
        date ends_on
        text location
        int4 capacity "может быть пустым"
        text note
        text_array audience
        timestamptz created_at
        timestamptz updated_at
    }
    practice_sessions {
        int8 id PK
        int8 subject_id FK
        timestamptz starts_at
        timestamptz ends_at "может быть пустым"
        text location
        int4 capacity "может быть пустым"
        text note
        timestamptz created_at
        timestamptz updated_at
        bool queue_manual
        timestamptz queue_frozen_at "может быть пустым"
        text_array audience
        int8 rule_id FK "может быть пустым"
        date occurs_on "может быть пустым"
        bool overridden
        timestamptz canceled_at "может быть пустым"
        text cancel_reason
    }
    practice_signups {
        int8 id PK
        int8 session_id FK
        int8 user_id FK
        int8 lab_id FK
        timestamptz created_at
        int8 queue_pos
        timestamptz not_reached_at "может быть пустым"
    }
    practice_swaps {
        int8 id PK
        int8 session_id FK
        int8 from_signup_id FK
        int8 to_signup_id FK
        int8 from_pos
        int8 to_pos
        timestamptz created_at
    }
    practice_theory_signups {
        int8 session_id PK
        int8 user_id PK
        int8 lab_id PK
        timestamptz created_at
    }
    quizzes {
        int8 id PK
        int8 subject_id FK "может быть пустым"
        int8 note_id FK "может быть пустым"
        text slug
        text title
        text description
        jsonb questions
        bool shuffle_questions
        bool shuffle_options
        text status
        timestamptz created_at
        timestamptz updated_at
        tsvector search_vector "может быть пустым"
    }
    search_queries {
        int8 id PK
        text query
        int4 results
        timestamptz created_at
    }
    settings {
        int2 id PK
        text site_title
        text group_name
        text description
        date semester_start "может быть пустым"
        date semester_end "может быть пустым"
        text first_week_parity
        text timezone
        jsonb links
        timestamptz updated_at
        bool new_year
        int2 semester
    }
    students {
        int8 id PK
        text isu
        text full_name
        text group_name
        timestamptz created_at
        timestamptz updated_at
        int4 stream
    }
    subjects {
        int8 id PK
        text slug
        text name
        text short_name
        text color
        text lecturer
        text description
        jsonb links
        int4 position
        timestamptz created_at
        timestamptz updated_at
        text icon
        text practice_teacher
        tsvector search_vector "может быть пустым"
        text_array audience
        bool theory_min
        int2 semester
    }
    users {
        int8 id PK
        bytea webauthn_id
        text name
        int8 telegram_id "может быть пустым"
        text telegram_username
        text photo_url
        timestamptz created_at
        timestamptz last_login_at
        text display_name
        text group_name
        timestamptz approved_at "может быть пустым"
        text avatar_id FK "может быть пустым"
        text avatar_source
        text isu "может быть пустым"
    }
```

</details>

<!-- erd:end -->

## 🚀 Локальная разработка

Нужны `bun` и `go`. Docker необязателен.

```bash
bun install

# API на :8080 со встроенным Postgres (скачается один раз)
cd apps/api && go run ./cmd/devapi

# Фронтенд на :3000, /api проксируется на API_URL
cp apps/web/.env.example apps/web/.env.local
bun dev
```

> [!TIP]
> Пароль админки в dev‑режиме — `dev-password-123`. Демо‑контент:
> `bun scripts/seed.ts --api http://localhost:8080 --password dev-password-123`.
> Вложения `devapi` хранит в каталоге рядом с данными Postgres, MinIO для разработки не нужен.

<details>
<summary>🐳 Вариант с Postgres, Valkey и MinIO в Docker</summary>

```bash
make infra              # docker compose -f docker-compose.dev.yml up -d
cp apps/api/.env.example apps/api/.env
make api                # go run ./cmd/api
bun dev
```

</details>

**Проверки:** `make lint` (Biome + go vet) · `make typecheck` · `make test` (Go, включая сквозной тест на встроенном Postgres).

## ☁️ Деплой

Docker Compose за общим Traefik: на сервере уже есть внешняя сеть `virtual-hosts` и cert‑резолвер `myresolver`. Compose поднимает nginx (`proxy`) с Traefik‑лейблами для домена, а nginx разводит трафик: `/api/*` → Go (`api:8080`), остальное → Next.js (`web:3000`). Postgres, Valkey, MinIO и imgproxy живут во внутренней сети и наружу не торчат: файлы вложений отдаёт API с проверкой прав, а превью картинок (`?w=640`) берёт у imgproxy уже после неё. Если imgproxy лежит, отдаются оригиналы. Проверку C++ делает отдельный контейнер `cpplint` (clang-format и clang-tidy, `apps/api/Dockerfile.cpplint`): без секретов, с read-only диском и в своей внутренней сети без выхода наружу, куда ходит только API.

```bash
git clone https://github.com/kewldan/m3105.git edu3105 && cd edu3105
cp .env.example .env      # DOMAIN, POSTGRES_PASSWORD, ADMIN_PASSWORD, S3_*, IMGPROXY_*, TELEGRAM_BOT_*
docker compose up -d --build
```

### Проверки и автодеплой

Ветки и пулл-реквесты прогоняются через [`CI`](.github/workflows/ci.yml), который переиспользует
[`checks.yml`](.github/workflows/checks.yml): Biome, `tsc`, `golangci-lint` и `go test`.
Типы фронтенда генерируются из OpenAPI (`bun run codegen`), а контрактные тесты в `apps/api` следят,
чтобы спека не разошлась ни с роутером, ни с реальными ответами, ни с тегами кеша.
Обновления зависимостей приносит Dependabot раз в неделю одной пачкой на экосистему.

Пуш в `main` запускает workflow [`Deploy`](.github/workflows/deploy.yml):

1. **Проверки** — тот же `checks.yml`: `biome check`, `tsc --noEmit`, `golangci-lint`, `go test` (включая сквозной тест на встроенном Postgres).
2. **Сборка** — образы `web`, `api` и `backup` собираются в Actions с кэшем buildx и уходят в GHCR с тегами `latest` и sha коммита.
3. **Деплой** — по SSH на сервере `git reset --hard` до этого коммита (конфиги, nginx, скрипты), `docker compose pull` и `up -d`, затем проверка `/api/v1/healthz` и главной. Сам прод ничего не собирает.

Для этого в репозитории нужны секреты `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, а на сервере — клон репозитория с заполненным `.env` (он в `.gitignore` и переживает `git reset`).

| Действие | Команда |
| --- | --- |
| Задеплоить | `git push` в `main`, либо `gh workflow run deploy.yml` |
| Срочно, без проверок | `gh workflow run deploy.yml -f skip_checks=true` |
| Применить правки `.env` | на сервере `docker compose up -d` (поднимет образы последнего деплоя: он помечает их `latest`) |
| Откатиться | на сервере `IMAGE_TAG=<sha> docker compose up -d web api` (следующий `up -d` без тега вернёт последний деплой) |
| Собрать на сервере вручную | `docker compose up -d --build` (обходит GHCR) |
| Логи | `make logs` |
| Бэкап вручную | `docker compose run --rm backup once` (архив в Telegram и в томе `backup-data`) |
| Только дамп базы | `docker compose exec postgres pg_dump -U edu edu > backup.sql` |

> [!IMPORTANT]
> Данные лежат в томах `postgres-data`, `minio-data` (вложения) и `valkey-data`. Не удаляйте их вместе со стеком (`docker compose down -v`), если не хотите потерять контент.

> [!NOTE]
> MinIO больше не выпускает сборки community‑версии, поэтому образ закреплён на последнем релизе (`RELEASE.2025-09-07`). Наружу он не открыт, а API говорит с ним по обычному S3: переезд на другое S3‑совместимое хранилище — это смена `S3_ENDPOINT` и перенос бакета.

### 💾 Ежедневные бэкапы

Сервис `backup` (`deploy/backup/`) раз в сутки в `BACKUP_HOUR` по `TZ` делает `pg_dump` базы (без данных `bars_*`: это пароли и баллы БАРС, их подключают заново), кладёт рядом `.env`, `docker-compose.yml` и `deploy/`, собирает `edu3105-<дата>.tar.gz` и отправляет его документом в Telegram на `BACKUP_CHAT_ID` без звука (ошибки бэкапа приходят со звуком). Последние `BACKUP_KEEP` архивов остаются на сервере в томе `backup-data`, так что бэкап есть даже если Telegram недоступен. Если архив не влезает в лимит Bot API (50 МБ), вместо файла приходит предупреждение с путём на сервере.

Внутри архива лежит `MANIFEST.txt` с порядком восстановления: распаковать, вернуть `config/.env` и `config/docker-compose.yml` в каталог проекта на сервере, поднять `postgres`, залить `db.sql` через `psql` и пересобрать стек.

Вложения приезжают вторым архивом, `edu3105-files-<дата>.tar.gz`: это том `minio-data` целиком, и отправляется он, только когда с прошлого раза файлы появились или пропали. Восстанавливается распаковкой обратно в том при остановленном `minio`. Если архив перерастёт лимит Telegram, он останется на сервере, а в чат придёт предупреждение.

> [!CAUTION]
> В архив входит `.env` с паролем админки, токеном бота и паролем Postgres. Он уходит в личный чат с ботом — не пересылайте его в группы.

## 🔐 Аккаунты студентов

Вход без паролей. Аккаунт создаётся при первом входе через **Telegram Login Widget**, затем в профиле можно добавить **пасскей** и входить по Face ID / Touch ID.

1. Создайте бота в [@BotFather](https://t.me/BotFather).
2. Выполните `/setdomain` с доменом сайта.
3. Положите `TELEGRAM_BOT_TOKEN` и `TELEGRAM_BOT_USERNAME` в `.env`.

> [!NOTE]
> Пасскеям нужен HTTPS. Новый аккаунт подтверждается, когда студент находит себя в списке курса: имя, группа и номер ИСУ берутся оттуда, сменить их сам он не может. Список загружается в админке, раздел «Список курса» (таблица со страницы списков групп или сама сохранённая страница).

Что даёт аккаунт: отмечать лабы сделанными (и прятать их из списка) и записываться на сдачу — занятия, которые создаются в админке в разделе «Сдачи».

## 🤖 Telegram‑бот

Тот же бот, что используется для входа, работает и как уведомлялка. Запускается автоматически вместе с API, если задан `TELEGRAM_BOT_TOKEN`.

- 🆕 **Новые лабы** — сообщение всем подписчикам сразу после публикации (проверка раз в минуту).
- ⏰ **Напоминания** — каждый день в `BOT_DIGEST_HOUR` (по умолчанию 10:00 по таймзоне сайта) список несданных лаб с дедлайном в ближайшие 3 дня и просроченных.
- 📅 `/deadlines`, 🧪 `/labs`, 🎓 `/grades` или слово «баллы» (баллы, места и карточка-картинка для друзей), 🔔 `/notify` (вкл/выкл), `/help` — плюс кнопки меню после `/start`.
- 👤 **Новые студенты** — админу в `ADMIN_CHAT_ID` (в docker-compose по умолчанию `BACKUP_CHAT_ID`), когда студент выбрал себя в списке курса: имя в Telegram, @username, кого выбрал, ссылка на «Студентов» и кнопка «↩️ отвязать» на случай чужого выбора (работает только в этом чате и только при `BOT_POLL=true`). Админ должен хотя бы раз написать боту `/start`.

> [!NOTE]
> Если студент вошёл на сайте через Telegram, бот учитывает отметки «сделано» и не напоминает о сданных лабах. Без аккаунта бот шлёт все дедлайны. Пользователь, заблокировавший бота, автоматически отписывается.

## 🛠 Админка

`https://<домен>/admin`, пароль из `ADMIN_PASSWORD`. Сессия живёт 30 дней в Valkey; десять попыток входа за 15 минут с одного IP блокируют вход. Для скриптов есть `ADMIN_API_TOKEN`: с заголовком `Authorization: Bearer <token>` админские эндпоинты работают без входа (так публикует конспекты `scripts/content.ts`).

**Порядок заполнения:** Настройки (дата начала семестра и чётность первой недели) → Предметы → Лабы и события → Сдачи → Конспекты → Квизы → Страницы.

**Файлы:** в любом MDX‑редакторе картинку или документ можно добавить кнопкой «Файл», вставкой из буфера или перетаскиванием, и в текст встанет готовая разметка. Раздел «Файлы» показывает всё загруженное: где файл используется, фото из комментариев студентов, ссылки и разметку для копирования, удаление.

**Модерация:** админ правит любой комментарий целиком — текст и файлы (убрать чужие, добавить свои) — и видит все файлы, включая незаконченные загрузки.

> [!WARNING]
> Лабы, конспекты, квизы и страницы публикуются переключателем статуса. Черновики на сайте не видны.

## ✍️ Контент

- **MDX** в конспектах, лабах и страницах: Markdown + формулы (`$x^2$`, `$$…$$`), подсветка кода (` ```c title="main.c" `), таблицы и компоненты:
  - `<Callout type="info|tip|warning|danger|success" title="…">`
  - `<Spoiler title="…">`
  - `<Steps>` с обычным нумерованным списком внутри
  - `<Badge tone="…">`, `<Level value="2.5" />`, `<Tags items="a, b" />` — цветная плашка, шкала сложности и метки, в строку через `<Meta>`; `<Cards>` с `<Card href title badge tone level tags>` — сетка карточек (со ссылкой или без)
  - `<Matcher data={{ dims, questions, items, … }} />` — анкета-подбор: профиль по ответам сравнивается с профилями вариантов (косинус, сложность, навыки, бонусы тегов), модель — `apps/web/lib/matcher.ts`
  - картинки и файлы: `![подпись](/api/v1/files/…)` вставляет редактор; в `.mdx` для `scripts/content.ts note push` достаточно относительного пути `![Доска](./board.jpg)`, файл зальётся сам
- **Квизы**: формат описан в [docs/quiz-format.md](docs/quiz-format.md); в админке есть конструктор и импорт JSON.
- **Календарь**: дедлайны лаб, контрольные, экзамены, консультации и сдачи; `/api/v1/calendar.ics` — подписка, у дедлайнов, контрольных и экзаменов напоминание за сутки. Ближайшие события дублируются на главной в блоке «События».

📖 **API**: публичная часть описана в OpenAPI 3.1 — спека [`openapi.yaml`](apps/api/internal/api/openapi.yaml), на сайте [`/api/v1/openapi.yaml`](https://m3105.ru/api/v1/openapi.yaml) и интерактивная документация [`/api/v1/docs`](https://m3105.ru/api/v1/docs). Эндпоинты админки и аккаунтов — в [docs/api.md](docs/api.md).
