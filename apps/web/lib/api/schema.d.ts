// Сгенерировано из apps/api/internal/api/openapi.yaml.
// Не редактировать руками: правится спека, потом `bun run codegen` (в apps/web).
// Генератор — scripts/openapi-types.ts.

/** Формат всех ошибок API */
export type Error = {
  /** Сообщение для пользователя */
  error: string;
  code:
    | "validation"
    | "not_found"
    | "conflict"
    | "unauthorized"
    | "bad_password"
    | "rate_limited"
    | "internal";
  /** Ошибки валидации по полям (только для `validation`) */
  fields?: Record<string, string>;
};

/** RFC 3339 с таймзоной */
export type DateTime = string;

/** `YYYY-MM-DD` */
export type Date = string;

export type Parity = "odd" | "even";

/** В публичных ответах всегда `published` */
export type Status = "draft" | "published";

export type SubjectColor =
  | "blue"
  | "indigo"
  | "violet"
  | "cyan"
  | "teal"
  | "emerald"
  | "amber"
  | "orange"
  | "rose"
  | "slate";

export type Link = {
  title: string;
  url: string;
};

export type Settings = {
  siteTitle: string;
  groupName: string;
  description: string;
  semesterStart: Date | null;
  semesterEnd: Date | null;
  firstWeekParity: Parity;
  timezone: string;
  links: Link[];
  /** Новогоднее оформление сайта включено */
  newYear: boolean;
  /** Текущий семестр обучения, 1–12; предметы остальных — архив */
  semester: number;
  updatedAt: DateTime;
};

/** Текущая учебная неделя, считается от начала семестра */
export type Week = {
  /** Номер недели; 0, если семестр не настроен */
  number: number;
  parity: Parity;
  start: DateTime;
  /** Сейчас идёт семестр */
  inRange: boolean;
  /** Дата начала семестра задана */
  configured: boolean;
};

export type AuthInfo = {
  /** Username бота; пусто, если вход через Telegram не настроен */
  telegramBot: string;
  telegramBotId: string;
  /** Доступен вход по имени (только вне production) */
  devLogin: boolean;
};

/** Для кого материал — метки `stream:<номер>` и `group:<группа>`; пустой список — для всех */
export type Audience = string[];

export type SubjectRef = {
  id: number;
  slug: string;
  name: string;
  shortName: string;
  color: SubjectColor;
  /** Ключ иконки; пусто = иконка по умолчанию */
  icon: string;
};

export type Subject = SubjectRef & {
  /** Лектор */
  lecturer: string;
  /** Преподаватель практики */
  practiceTeacher: string;
  /** На сдачах можно отметиться на теормин по лабе */
  theoryMin: boolean;
  /** MDX */
  description: string;
  links: Link[];
  position: number;
  /** В каком семестре предмет, 1–12 */
  semester: number;
  createdAt: DateTime;
  updatedAt: DateTime;
  audience: Audience;
};

export type SubjectWithCounts = Subject & {
  labsCount: number;
  notesCount: number;
  quizzesCount: number;
};

/** Денормализованные поля предмета у дочерних сущностей */
export type SubjectJoin = {
  subjectSlug: string;
  subjectName: string;
  subjectShortName: string;
  subjectColor: SubjectColor | "";
  subjectIcon: string;
};

export type Lab = SubjectJoin & {
  id: number;
  subjectId: number;
  /** Ноль допустим для необязательной вводной лабы */
  number: number;
  slug: string;
  title: string;
  summary: string;
  /** Задание, MDX */
  content: string;
  /** Требования, MDX */
  requirements: string;
  /** Как сдавать, MDX */
  submission: string;
  /** Варианты, MDX */
  variants: string;
  materials: Link[];
  deadlineAt: DateTime | null;
  deadlineNote: string;
  maxScore: number | null;
  /** Свой преподаватель лабы; пусто = преподаватель практики предмета */
  teacher: string;
  /** Преподаватель практики предмета */
  subjectPracticeTeacher: string;
  status: Status;
  createdAt: DateTime;
  updatedAt: DateTime;
  audience: Audience;
  /** Автор — студент-ответственный; `null` — админ */
  authorId: number | null;
  /** Имя автора; пусто, если автора нет */
  authorName: string;
};

export type Note = SubjectJoin & {
  id: number;
  subjectId: number;
  number: number;
  slug: string;
  title: string;
  summary: string;
  /** MDX с формулами и кодом */
  content: string;
  lectureDate: Date | null;
  status: Status;
  createdAt: DateTime;
  updatedAt: DateTime;
  /** Опубликованные квизы, привязанные к конспекту */
  quizzesCount: number;
  audience: Audience;
  /** Автор — студент-ответственный; `null` — админ */
  authorId: number | null;
  /** Имя автора; пусто, если автора нет */
  authorName: string;
};

export type NoteResponse = Note & {
  quizzes: QuizSummary[];
  prev: Note | null;
  next: Note | null;
};

export type QuizOption = {
  id: string;
  /** Markdown */
  text: string;
  correct: boolean;
};

export type QuizQuestion = {
  id: string;
  type: "single" | "multiple" | "text";
  /** Markdown с формулами */
  prompt: string;
  /** Для `single` и `multiple` */
  options?: QuizOption[];
  /** Принимаемые ответы для `text`, сравнение без учёта регистра, пробелов и ё/е */
  answers?: string[];
  /** Показывается после ответа */
  explanation?: string;
  points?: number;
  tags?: string[];
};

export type Quiz = SubjectJoin & {
  id: number;
  subjectId: number | null;
  noteId: number | null;
  slug: string;
  title: string;
  description: string;
  questions: QuizQuestion[];
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  status: Status;
  createdAt: DateTime;
  updatedAt: DateTime;
  noteSlug: string;
  noteTitle: string;
};

export type QuizSummary = Quiz & {
  questionsCount: number;
};

export type Page = {
  id: number;
  slug: string;
  title: string;
  summary: string;
  /** MDX */
  content: string;
  /** Раздел на странице «Полезное» (`/p`); пусто — «Разное» */
  category: string;
  position: number;
  /** Показывать в меню сайта */
  showInNav: boolean;
  status: Status;
  createdAt: DateTime;
  updatedAt: DateTime;
};

export type CalendarItem = {
  id: string;
  source: "lab" | "event" | "practice";
  kind: "deadline" | "test" | "exam" | "consultation" | "other" | "practice";
  title: string;
  startsAt: DateTime;
  endsAt: DateTime | null;
  allDay: boolean;
  location: string;
  description: string;
  /** Путь на сайте, например `/labs/prog/lab-1` */
  path: string;
  /** Внешняя ссылка события, если есть */
  url: string;
  subject: SubjectRef | null;
  /** Только для `source: lab` */
  labNumber?: number;
  /** Только для `source: lab` */
  labId?: number;
  /** Только для `source: practice`: занятие отменено (в ICS — `STATUS:CANCELLED`) */
  canceled?: boolean;
};

/** Экзамен из календаря и конспект для подготовки к нему */
export type ExamItem = CalendarItem & {
  prep: PrepNote | null;
};

/** Конспект предмета «Подготовка к экзамену» */
export type PrepNote = {
  title: string;
  /** Путь на сайте */
  path: string;
  /** В конспекте есть раздел «Теормин»: по адресу `path` + `/trainer` — тренажёр */
  trainer: boolean;
};

export type SearchResult = {
  /** `person` — студент из открытого рейтинга, найден по началу фамилии или имени; ссылка ведёт на его строку */
  kind: "lab" | "note" | "quiz" | "page" | "subject" | "person";
  title: string;
  subtitle: string;
  /** Путь на сайте */
  path: string;
  /** Фрагмент текста, совпадения обёрнуты в <mark>; может быть пустым */
  snippet: string;
};

export type SettingsResponse = {
  settings: Settings;
  week: Week;
  now: DateTime;
  /** Страницы с `showInNav`, без `content` */
  navPages: Page[];
  auth: AuthInfo;
};

export type HomeResponse = {
  settings: Settings;
  week: Week;
  now: DateTime;
  /** Только дедлайны лаб */
  upcomingDeadlines: CalendarItem[];
  overdueDeadlines: CalendarItem[];
  /** Контрольные, экзамены, консультации и сдачи */
  upcomingEvents: CalendarItem[];
  /** Экзамены на 45 дней вперёд, включая идущий сейчас; пусто вне сессии */
  exams: ExamItem[];
  recentNotes: Note[];
  /** Предметы текущего семестра */
  subjects: SubjectWithCounts[];
};

export type SubjectResponse = {
  subject: Subject;
  labs: Lab[];
  notes: Note[];
  quizzes: QuizSummary[];
};

export type CalendarResponse = {
  items: CalendarItem[];
  from: DateTime;
  to: DateTime;
  now: DateTime;
};

export type PublicUser = {
  id: number;
  name: string;
  photoUrl: string;
  /** Группа, например `М3105`; пусто до подтверждения аккаунта */
  group: string;
};

export type LabRef = {
  id: number;
  number: number;
  title: string;
  slug: string;
  subjectSlug: string;
};

export type Participant = {
  user: PublicUser;
  labs: LabRef[];
};

/** Одна защита в очереди — студент с одной лабой */
export type QueueEntry = {
  user: PublicUser;
  lab: LabRef;
  /** За пределами `capacity`: примут, если останется время */
  reserve: boolean;
  /** Осталась в резерве прошлой сдачи, поэтому идёт первой */
  carried: boolean;
  /** Сколько сдач подряд защита оставалась в резерве; больше — раньше */
  missed: number;
  /** Запись после заморозки, поэтому в конце */
  late: boolean;
  /** Студент не успел сдать эту лабу на прошлой сдаче и перенёс защиту в начало */
  notReached: boolean;
};

export type PracticeSession = SubjectJoin & {
  id: number;
  subjectId: number;
  startsAt: DateTime;
  endsAt: DateTime | null;
  location: string;
  /** Сколько защит примут за пару; остальные — резерв. `null` = без резерва */
  capacity: number | null;
  note: string;
  createdAt: DateTime;
  updatedAt: DateTime;
  /** Число студентов, записавшихся на защиту лаб (теормин — в `theoryCount`) */
  signupsCount: number;
  /** У предмета есть теормин: можно отметиться на теормин по лабе */
  theoryMin: boolean;
  /** Сколько отметок на теормин (студент × лаба) */
  theoryCount: number;
  audience: Audience;
  /** Регулярное правило, по которому создано занятие; `null` — разовая сдача */
  ruleId: number | null;
  /** Занятие правила поменяли вручную (перенос, другая аудитория): правка правила его не трогает */
  overridden: boolean;
  /** Занятие отменено: записаться нельзя, выйти из записи можно */
  canceled: boolean;
  /** Причина отмены; пусто, если не указана */
  cancelReason: string;
};

export type PracticeSessionView = PracticeSession & {
  /** Защиты в порядке сдачи */
  queue: QueueEntry[];
  freezesAt: DateTime;
  /** Порядок сохранён (заморожен в 20:00 накануне или выставлен админом): новые записи встают в конец, можно пропустить всех и меняться местами */
  frozen: boolean;
  /** Студенты в порядке их первой защиты */
  participants: Participant[];
  myLabIds: number[];
  /** Кто придёт на теормин и по каким лабам, в порядке записи. Это не очередь, а подсчёт — сколько нужно менторов */
  theory: Participant[];
  myTheoryLabIds: number[];
  /** Основной список заполнен, новые защиты идут в резерв */
  full: boolean;
  /** Занятие уже прошло */
  past: boolean;
  /** Вошедший студент может записаться: сдача общая, для его группы или потока. У гостей всегда true */
  forMe: boolean;
  /** Опубликованные лабы предмета, только для вошедших */
  availableLabs: LabRef[];
  /** Ждущие ответа запросы на обмен местами, которые вошедший студент отправил или получил */
  swaps: PracticeSwap[];
};

export type Health = {
  status: "ok";
  /** Коммит, из которого собран API; пусто, если неизвестен */
  commit: string;
};

/** Запрос на обмен местами в очереди — защита отправителя на защиту получателя */
export type PracticeSwap = {
  id: number;
  fromUserId: number;
  fromLabId: number;
  toUserId: number;
  toLabId: number;
  createdAt: DateTime;
  /** Запрос адресован вошедшему студенту */
  incoming: boolean;
};

export type GradeColumn = {
  /** Ключ части в `GradeEntry.parts` */
  key: string;
  label: string;
  /** Сколько часть даёт максимум; 0 — неизвестно */
  max: number;
  /** Только у рейтинга курса: таблица предмета, чей итог в этом столбце */
  sourceId?: number;
};

export type GradeSourceSummary = {
  id: number;
  title: string;
  subjectSlug: string;
  subjectName: string;
  subjectColor: SubjectColor;
  subjectIcon: string;
  maxTotal: number;
  columns: GradeColumn[];
  syncedAt: DateTime | null;
  /** Таблица одной группы (английский): места внутри неё, без учебных групп */
  membersOnly: boolean;
  /** Зачётный предмет: буквенных оценок нет, от 60% максимума — зачёт */
  passFail: boolean;
  /** Только у рейтинга курса (id = −1): столбцы — итоги по предметам (ключ — слаг предмета), итог — их сумма, строки — все студенты курса, `labs` пустые */
  combined?: boolean;
  /** Семестр предмета; 0 — у рейтинга курса */
  semester: number;
  /** Что ещё даёт экзамен; `null` — экзамена нет или он не настроен */
  exam: GradeExam | null;
};

export type GradeExam = {
  /** Сколько баллов даёт экзамен */
  max: number;
  /** Сколько нужно набрать для допуска; 0 — допуска нет */
  admission: number;
  /** Ключ столбца с баллом за экзамен; пусто — отдельного столбца нет */
  column: string;
};

export type GradeEntry = {
  /** «Фамилия Имя» из таблицы */
  name: string;
  group: string;
  total: number;
  /** Баллы по столбцам `columns`; столбца нет на вкладке — ключа нет, пустая ячейка — `null` */
  parts: Record<string, number | null>;
  /** Предварительные баллы по ключам `columns`: работа проверена (на вкладке задания), но преподаватель ещё не засчитал её в сводную таблицу, например до защиты. Только те, что больше засчитанного; в `total` не входят */
  pending: Record<string, number>;
  /** Лабы с модификаторами по ключам `columns` (теормин, плюсы, минусы, ступень просрочки из блока столбцов слева от итога лабы); пусто, если у источника нет схемы лаб. Баллы за лабу — в `parts` */
  labs: Record<string, GradeLab>;
  changedAt: DateTime;
  /** Аккаунт на сайте, к которому привязана строка */
  user: PublicUser | null;
  /** Строка текущего студента */
  me: boolean;
  /** Только в рейтинге курса: поток группы по списку курса; нет — неизвестен */
  stream?: number;
  /** Номер ИСУ из диапазона платного приказа — догадка по нумерации, не данные университета; нет — не платник или неизвестно */
  paid?: boolean;
  /** Победитель ITMO.Stars — по фамилии и имени из списка победителей */
  star?: boolean;
  /** Что посчитано по БАРС, а не по таблице, и максимум за это в БАРС: в рейтинге предмета — `total` и ключи работ из `columns`, в рейтинге курса — ключи предметов. Максимум работы в БАРС бывает не таким, как в `columns`. Поля нет, если всё взято из таблиц */
  bars?: Record<string, number>;
};

/** Нулевые и пустые поля не передаются */
export type GradeLab = {
  /** `accepted` — лаба принята, но теормин не сдан и баллов она пока не даёт; `done` — теормин сдан */
  status: "none" | "accepted" | "done";
  /** Ячейка теормина: после зачёта — баллы за лабу без модификаторов */
  theory?: number;
  /** Плюсики (бывают дробными) */
  plus?: number;
  minus?: number;
  /** Ступень просрочки; 0 — в срок */
  stage?: number;
  /** Коэффициент ступени */
  factor?: number;
  /** Баллы по схеме (`done`) */
  points?: number;
  /** Сколько лаба даст после зачёта по теормину (`accepted`) */
  potential?: number;
  /** Сколько добавили плюсы и отняли минусы (`done`) */
  bonus?: number;
  /** Сколько отняла просрочка (`done`) */
  lateLoss?: number;
};

export type GradesResponse = {
  sources: GradeSourceSummary[];
  /** Выбранный источник; `null`, если источников нет */
  source: GradeSourceSummary | null;
  rows: GradeEntry[];
  /** Группа, с которой открыть рейтинг */
  myGroup: string;
  /** У аккаунта указан номер ИСУ */
  linked: boolean;
};

export type PracticeListResponse = {
  sessions: PracticeSessionView[];
  now: DateTime;
  signedIn: boolean;
};

export type Comment = {
  id: number;
  targetType: "note" | "lab";
  targetId: number;
  body: string;
  createdAt: DateTime;
  updatedAt: DateTime;
  authorId: number;
  authorName: string;
  authorPhotoUrl: string;
  /** Группа автора, например `М3105`; пусто до подтверждения */
  authorGroup: string;
  attachments: Attachment[];
  /** Комментарий текущего студента */
  mine: boolean;
};

export type CppCheckInput = {
  code: string;
};

export type CppCheckResult = {
  /** Код после clang-format --style=Google */
  formatted: string;
  /** Замечания по порядку строк */
  diagnostics: CppDiagnostic[];
  /** Версия clang-tidy, например `LLVM version 19.1.7` */
  version: string;
};

/** Замечание. Строки и столбцы с 1, столбцы в UTF-16, как в редакторе браузера */
export type CppDiagnostic = {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  severity: "error" | "warning" | "info";
  /** Текст clang-tidy (на английском) */
  message: string;
  /** Имя проверки clang-tidy, `clang-format` или пусто у ошибки компиляции */
  check: string;
  /** Исправление, которое предлагает clang-tidy; пусто, если его нет */
  fixes: CppEdit[];
};

export type CppEdit = {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  text: string;
};

/** Вложение — картинка или файл */
export type Attachment = {
  id: string;
  /** Адрес от корня сайта: /api/v1/files/{id}/{name} */
  url: string;
  /** Исходное имя файла */
  name: string;
  contentType: string;
  /** Размер в байтах */
  size: number;
  /** Ширина картинки с учётом поворота из EXIF */
  width: number | null;
  height: number | null;
  createdAt: DateTime;
};
