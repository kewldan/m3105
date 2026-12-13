"use client";

import { GraduationCapIcon, LinkIcon, UnlinkIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { PartBars } from "@/components/site/grades/part-bars";
import { ScoreRing } from "@/components/site/grades/score-ring";
import { ProfileCard as Card } from "@/components/site/me/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { ApiError } from "@/lib/api/client";
import type { BarsGrade, BarsState, MyGrade } from "@/lib/api/types";
import { userApi } from "@/lib/api/user";
import { fmtRelative } from "@/lib/format";
import { fmtScore } from "@/lib/grades";

/** The first read takes BARS about ten seconds; ask until it is done. */
const POLL_MS = 3000;

const PARENTS_URL = "https://bars.itmo.ru/bars/parents";

function ConnectForm({ onDone }: { onDone: (next: BarsState) => void }) {
  const [own, setOwn] = useState(false);
  const [link, setLink] = useState("");
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = async () => {
    setBusy(true);
    setErrors({});
    try {
      onDone(
        await userApi.barsConnect(
          own ? { login: login.trim(), password } : { link: link.trim() },
        ),
      );
      toast.success("БАРС подключён, читаем журналы");
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length > 0) {
        setErrors(err.fields);
      } else {
        toast.error(
          err instanceof ApiError ? err.message : "Не удалось подключить БАРС",
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="max-w-prose text-sm text-muted-foreground text-pretty">
        Баллы из БАРС появятся здесь, а бот напишет, когда добавятся новые.
        Видите их только вы, пока сами не включите их в рейтинг. Пароль от ITMO
        ID не нужен.
      </p>

      {own ? (
        <div className="grid max-w-xl gap-4 sm:grid-cols-2">
          <Field data-invalid={!!errors.login}>
            <FieldLabel htmlFor="bars-login">Логин</FieldLabel>
            <Input
              id="bars-login"
              value={login}
              onChange={(e) => setLogin(e.target.value)}
              autoComplete="off"
              aria-invalid={!!errors.login}
              required
            />
            <FieldError>{errors.login}</FieldError>
          </Field>
          <Field data-invalid={!!errors.password}>
            <FieldLabel htmlFor="bars-password">Пароль</FieldLabel>
            <Input
              id="bars-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="off"
              aria-invalid={!!errors.password}
              required
            />
            <FieldError>{errors.password}</FieldError>
          </Field>
          <FieldDescription className="sm:col-span-2">
            От родительского аккаунта БАРС, не от ITMO ID.
          </FieldDescription>
        </div>
      ) : (
        <Field data-invalid={!!errors.link} className="max-w-xl">
          <FieldLabel htmlFor="bars-link">Ссылка из БАРС</FieldLabel>
          <Input
            id="bars-link"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://bars.itmo.ru/register/…"
            autoComplete="off"
            aria-invalid={!!errors.link}
            required
          />
          <FieldError>{errors.link}</FieldError>
          <FieldDescription>
            Создайте её в разделе{" "}
            <a href={PARENTS_URL} target="_blank" rel="noopener noreferrer">
              «Родители» в БАРС
            </a>{" "}
            и вставьте сюда, сами по ней не регистрируйтесь.
          </FieldDescription>
        </Field>
      )}

      <p className="max-w-prose rounded-xl bg-amber-500/10 px-3 py-2.5 text-sm text-pretty">
        Сайт заведёт в БАРС отдельный аккаунт, который видит все ваши баллы, но
        ничего не может менять. Отключить его в самом БАРС нельзя, даже если
        удалить ссылку. Когда вы отвяжете БАРС здесь, сайт сотрёт пароль и
        больше не сможет войти.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? <Spinner /> : <LinkIcon data-icon="inline-start" />}
          Подключить
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setOwn(!own);
            setErrors({});
          }}
        >
          {own ? "Подключить по ссылке" : "Родительский аккаунт уже есть"}
        </Button>
      </div>
    </form>
  );
}

function BarsRow({ g, sheet }: { g: BarsGrade; sheet?: MyGrade }) {
  const empty = Object.values(g.parts).every((v) => v == null);
  const color = sheet?.source.subjectColor ?? "";
  return (
    <li className="flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-start">
      <ScoreRing
        total={g.total}
        max={g.maxTotal}
        color={color}
        size={72}
        className="self-center sm:self-start"
      />
      <div className="min-w-0 flex-1 space-y-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-pretty">{g.name}</h3>
            {g.mark ? (
              <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                {g.mark}
              </span>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            {empty ? "В БАРС баллов пока нет" : null}
            {empty && sheet ? " · " : null}
            {sheet
              ? sheet.bars
                ? sheet.total === g.total
                  ? "в рейтинге этот балл"
                  : `в рейтинге ${fmtScore(sheet.total)}: с работами, которых ещё нет в БАРС`
                : `в таблице преподавателя ${fmtScore(sheet.total)}`
              : null}
            {!empty && g.changedAt
              ? `${sheet ? " · " : ""}менялись ${fmtRelative(g.changedAt)}`
              : null}
          </p>
        </div>
        {empty ? null : (
          <PartBars
            columns={g.columns}
            parts={g.parts}
            color={color}
            className="sm:grid-cols-1"
          />
        )}
      </div>
    </li>
  );
}

/**
 * Personal scores from BARS next to the sheets' ones. Renders nothing while
 * the integration is closed to the student.
 */
export function BarsCard({
  grades,
  onChange,
}: {
  grades: MyGrade[];
  /** The scores in the rating changed: places and totals are to be reloaded. */
  onChange: () => void;
}) {
  const [state, setState] = useState<BarsState | null>(null);
  const [unlinking, setUnlinking] = useState(false);
  const [switching, setSwitching] = useState(false);

  const waiting = !!state?.linked && !state.syncedAt && !state.syncError;

  useEffect(() => {
    let stale = false;
    userApi.bars().then(
      (next) => {
        if (!stale) setState(next);
      },
      () => {},
    );
    return () => {
      stale = true;
    };
  }, []);

  useEffect(() => {
    if (!waiting) return;
    let stale = false;
    const timer = setInterval(() => {
      userApi.bars().then(
        (next) => {
          if (!stale) setState(next);
        },
        () => {},
      );
    }, POLL_MS);
    return () => {
      stale = true;
      clearInterval(timer);
    };
  }, [waiting]);

  if (!state?.enabled) return null;

  const unlink = async () => {
    setUnlinking(true);
    try {
      setState(await userApi.barsDisconnect());
      onChange();
      toast.success("БАРС отвязан, пароль и баллы удалены");
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Не удалось отвязать БАРС",
      );
    } finally {
      setUnlinking(false);
    }
  };

  const rate = async (inRating: boolean) => {
    setSwitching(true);
    try {
      setState(await userApi.barsRating(inRating));
      onChange();
      toast.success(
        inRating
          ? "Баллы БАРС идут в рейтинг"
          : "Баллы БАРС убраны из рейтинга",
      );
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Не удалось сохранить",
      );
    } finally {
      setSwitching(false);
    }
  };

  return (
    <Card
      title="Баллы из БАРС"
      icon={GraduationCapIcon}
      className="mt-4"
      action={
        state.linked ? (
          <AlertDialog>
            <AlertDialogTrigger
              render={<Button variant="ghost" size="sm" disabled={unlinking} />}
            >
              <UnlinkIcon data-icon="inline-start" />
              Отвязать
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Отвязать БАРС?</AlertDialogTitle>
                <AlertDialogDescription>
                  Сайт навсегда сотрёт пароль и баллы из БАРС. Сам аккаунт в
                  БАРС останется. Чтобы подключиться снова, понадобится новая
                  ссылка.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Оставить</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={unlink}>
                  Отвязать
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : null
      }
    >
      {!state.linked ? (
        <ConnectForm onDone={setState} />
      ) : (
        <div className="space-y-3" aria-live="polite">
          {state.syncError ? (
            <p className="rounded-xl bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
              Не удалось обновить: {state.syncError}. Попробуем ещё раз в
              течение часа.
            </p>
          ) : null}
          {waiting ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner /> Читаем журналы БАРС, это около десяти секунд…
            </p>
          ) : null}
          {state.grades.length > 0 ? (
            <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {state.grades.map((g) => (
                <BarsRow
                  key={g.planId}
                  g={g}
                  sheet={grades.find((x) => x.source.id === g.sourceId)}
                />
              ))}
            </ul>
          ) : state.syncedAt ? (
            <p className="text-sm text-muted-foreground">
              В этом семестре журналов в БАРС пока нет.
            </p>
          ) : null}
          <Field orientation="horizontal" className="rounded-xl border p-4">
            <div className="min-w-0 flex-1 space-y-1">
              <FieldLabel htmlFor="bars-rating">
                Учитывать в рейтинге
              </FieldLabel>
              <FieldDescription>
                За работу считается балл из БАРС, а если там его ещё нет — из
                таблицы преподавателя. Итоги и баллы за работы из таблицы увидят
                все, остальные работы БАРС — только вы.
              </FieldDescription>
            </div>
            <Switch
              id="bars-rating"
              checked={state.inRating}
              disabled={switching}
              onCheckedChange={rate}
            />
          </Field>
          {state.syncedAt ? (
            <p className="text-xs text-muted-foreground">
              Обновлено {fmtRelative(state.syncedAt)}, сверяем раз в три часа.
            </p>
          ) : null}
        </div>
      )}
    </Card>
  );
}
