-- +goose Up
-- Баллы БАРС в рейтинге: за работу считается балл БАРС, а чего там ещё нет —
-- балл из таблицы (store.ratedRows). Рейтинг открыт всем, поэтому студент включает это сам.
ALTER TABLE bars_links ADD COLUMN in_rating boolean NOT NULL DEFAULT false;
-- К моменту миграции привязан один студент — владелец сайта, который это и попросил.
UPDATE bars_links SET in_rating = true;

-- Предмет сайта, которому соответствует дисциплина БАРС; общих номеров у систем
-- нет, поэтому его подбирает по названию bars.matchSubject при каждом чтении.
ALTER TABLE bars_grades ADD COLUMN subject_id bigint REFERENCES subjects (id) ON DELETE SET NULL;
CREATE INDEX bars_grades_subject_idx ON bars_grades (subject_id);
-- Прочитать заново сразу: у сохранённых строк предмет ещё не подобран.
UPDATE bars_links SET attempted_at = NULL;

-- Итог по любому предмету — из 100. У линала и матана стояли 21 и 60, сумма
-- контрольных в таблице: оценки и рейтинг курса считались от них.
UPDATE grade_sources SET max_total = 100 WHERE max_total < 100;

-- Какой работе БАРС соответствует столбец таблицы: названия в системах разные,
-- поэтому связь задана явно (columns[].bars, правится в /admin/grades). Несколько
-- столбцов на одну работу — она оценена в БАРС целиком. Лабы ИСРПО и ОП — по
-- порядку, он совпадает с названиями лаб на сайте.
UPDATE grade_sources g SET columns = (
    SELECT jsonb_agg(CASE WHEN m.work IS NULL THEN e.c ELSE e.c || jsonb_build_object('bars', m.work) END ORDER BY e.n)
    FROM jsonb_array_elements(g.columns) WITH ORDINALITY AS e (c, n)
    LEFT JOIN (VALUES
        ('Инструментальные средства разработки ПО', '^lab1$', 'Системы управления версиями'),
        ('Инструментальные средства разработки ПО', '^lab2$', 'Документирование'),
        ('Инструментальные средства разработки ПО', '^lab3$', 'Среды разработки ПО'),
        ('Инструментальные средства разработки ПО', '^lab4$', 'Написание Unit тестов'),
        ('Инструментальные средства разработки ПО', '^lab5$', 'Знакомство с CI/CD'),
        ('Инструментальные средства разработки ПО', '^lab6$', 'Разработка консольного приложения на C++ для обработки файлов заданного формата с использованием Git/GitHub и CI'),
        ('Инструментальные средства разработки ПО', '^credit$', 'Зачет'),
        ('Основы программирования', '^lab1$', 'Шаблонизатор'),
        ('Основы программирования', '^lab2$', 'int2025_t'),
        ('Основы программирования', '^lab3$', 'Парсер аргументов командной строки'),
        ('Основы программирования', '^lab4$', 'HamArc'),
        ('Основы программирования', '^lab5$', 'ITMO Loops'),
        ('Основы программирования', '^live$', 'Рубежное тестирование'),
        ('Основы программирования', '^exam$', 'Экзамен'),
        ('Алгоритмы и структуры данных', '^lab[0-9]$', 'Лабораторные работы'),
        ('Алгоритмы и структуры данных', '^t[0-9]$', 'Тесты'),
        ('Алгоритмы и структуры данных', '^colloq2$', 'Теормин'),
        ('Алгоритмы и структуры данных', '^colloq1$', 'Командный кейс-чемпионат'),
        ('Алгоритмы и структуры данных', '^live1$', 'Хакатон по алгоритмам и структурам данных'),
        ('Английский язык', '^hw1$', 'Homework 1'),
        ('Английский язык', '^hw2$', 'Homework 2'),
        ('Английский язык', '^hw3$', 'Homework 3'),
        ('Английский язык', '^hw4$', 'Homework 4'),
        ('Английский язык', '^speak1$', 'In-class speaking practice 1'),
        ('Английский язык', '^speak2$', 'In-class speaking practice 2'),
        ('Английский язык', '^module1$', 'Module test (speaking)'),
        ('Английский язык', '^module2$', 'Module test (writing)'),
        ('Английский язык', '^test1$', 'Progress test 1'),
        ('Английский язык', '^test2$', 'Progress test 2'),
        ('Английский язык', '^zachet$', 'Зачет'),
        ('Линейная алгебра', '^sr[0-9]$', 'Решение задач'),
        ('Линейная алгебра', '^kr', 'Контрольная работа'),
        ('Математический анализ', '^kr', 'Контрольная работа')
    ) AS m (subject, key, work) ON m.subject = s.name AND e.c->>'key' ~ m.key
)
FROM subjects s WHERE s.id = g.subject_id AND jsonb_array_length(g.columns) > 0;

-- +goose Down
UPDATE grade_sources g SET columns = (SELECT jsonb_agg(e.c - 'bars' ORDER BY e.n)
    FROM jsonb_array_elements(g.columns) WITH ORDINALITY AS e (c, n)) WHERE jsonb_array_length(g.columns) > 0;
ALTER TABLE bars_grades DROP COLUMN subject_id;
ALTER TABLE bars_links DROP COLUMN in_rating;
