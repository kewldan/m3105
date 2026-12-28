package bot

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/kewldan/edu3105/apps/api/internal/models"
	"github.com/kewldan/edu3105/apps/api/internal/store"
)

const (
	// examEveHour is when the reminder about tomorrow's exam goes out.
	examEveHour = 18
	// examMorningHour: an exam added at night is announced not earlier.
	examMorningHour = 7
)

// examWindow tells until when exams are due for a reminder at now: from 18:00
// through the end of tomorrow, in the morning and by day only today's (they
// were added or moved after the evening pass), at night nothing.
func examWindow(now time.Time) (time.Time, bool) {
	endOf := func(days int) time.Time {
		return time.Date(now.Year(), now.Month(), now.Day()+days+1, 0, 0, 0, 0, now.Location()).Add(-time.Second)
	}
	switch {
	case now.Hour() >= examEveHour:
		return endOf(1), true
	case now.Hour() >= examMorningHour:
		return endOf(0), true
	default:
		return time.Time{}, false
	}
}

// remindExams tells students about an exam on the evening before it.
func (b *Bot) remindExams(ctx context.Context) {
	now, loc := b.site(ctx)
	to, ok := examWindow(now)
	if !ok {
		return
	}
	exams, err := b.store.ListExamsToRemind(ctx, now, to)
	if err != nil {
		b.log.Warn("exams to remind", "err", err)
		return
	}
	if len(exams) == 0 {
		return
	}
	prep, err := b.store.ListPrepNotes(ctx, "")
	if err != nil {
		b.log.Warn("prep notes", "err", err)
	}
	for _, e := range exams {
		// Mark first, like lab announcements: a crash must not repeat the message.
		if err := b.store.MarkExamReminded(ctx, e.ID, e.StartsAt); err != nil {
			b.log.Warn("mark exam reminded", "event", e.ID, "err", err)
			continue
		}
		chats, err := b.store.ListBotChatsForEvent(ctx, e.ID)
		if err != nil {
			b.log.Warn("exam chats", "event", e.ID, "err", err)
			continue
		}
		var note *store.PrepNote
		if e.SubjectID != nil {
			if n, ok := prep[*e.SubjectID]; ok {
				note = &n
			}
		}
		eventID := e.ID
		id := b.c.open(ctx, store.NewBroadcast{
			Kind: models.BroadcastExam, Key: "exam:" + strconv.FormatInt(e.ID, 10) + ":" + strconv.FormatInt(e.StartsAt.Unix(), 10),
			Title: "Напоминание: " + examTitle(e), RefType: "event", RefID: &eventID,
		})
		msg := examMessage(b.opts.SiteURL, e, note, now, loc)
		for _, chat := range chats {
			b.send(ctx, id, chat.ChatID, msg)
		}
		b.log.Info("reminded about exam", "event", e.ID, "chats", len(chats))
	}
}

// examTitle is the event's title with the subject, unless it names it already.
func examTitle(e models.Event) string {
	name := e.SubjectShortName
	if name == "" {
		name = e.SubjectName
	}
	low := strings.ToLower(e.Title)
	if name == "" || strings.Contains(low, strings.ToLower(name)) || strings.Contains(low, strings.ToLower(e.SubjectName)) {
		return e.Title
	}
	return name + ": " + e.Title
}

// examMessage reminds about an exam: when, where and what to read.
func examMessage(site string, e models.Event, note *store.PrepNote, now time.Time, loc *time.Location) string {
	site = strings.TrimRight(site, "/")
	start := e.StartsAt.In(loc)
	day := "Завтра"
	if start.YearDay() == now.In(loc).YearDay() && start.Year() == now.In(loc).Year() {
		day = "Сегодня"
	}
	var sb strings.Builder
	fmt.Fprintf(&sb, "🎓 <b>%s экзамен</b>\n%s\n\n", day, esc(examTitle(e)))
	if e.AllDay {
		fmt.Fprintf(&sb, "🕘 %s, %d %s", ruWeekdays[start.Weekday()], start.Day(), ruMonths[start.Month()-1])
	} else {
		sb.WriteString("🕘 " + fmtWhen(start, loc))
	}
	if e.Location != "" {
		sb.WriteString("\n📍 " + esc(e.Location))
	}
	if e.Description != "" {
		sb.WriteString("\n\n" + esc(e.Description))
	}
	if note != nil {
		fmt.Fprintf(&sb, "\n\n📖 <a href=\"%s%s\">%s</a>", site, note.Path, esc(note.Title))
		if note.Trainer {
			fmt.Fprintf(&sb, "\n🎯 <a href=\"%s%s/trainer\">Тренажёр теормина</a>", site, note.Path)
		}
	}
	sb.WriteString("\n\nУдачи!")
	return sb.String()
}
