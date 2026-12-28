package bars

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"sync"
	"time"

	"github.com/kewldan/go-itmo/bars"

	"github.com/kewldan/edu3105/apps/api/internal/models"
	"github.com/kewldan/edu3105/apps/api/internal/store"
)

const (
	// syncEvery is how often a student's scores are read again.
	syncEvery = 3 * time.Hour
	// retryAfter is the pause after a failed read.
	retryAfter = time.Hour
	// readTimeout bounds one student's read: about twenty requests.
	readTimeout = 3 * time.Minute
	// connectLimit is how many times a student may try to connect within
	// connectWindow: the site must not be a way to guess BARS passwords.
	connectLimit  = 10
	connectWindow = time.Hour
)

// ErrOtherStudent: the account shows another student's scores.
var ErrOtherStudent = errors.New("это ссылка другого студента: в БАРС у неё другой номер ИСУ")

// ErrTooMany: the student keeps trying to connect.
var ErrTooMany = errors.New("слишком много попыток, попробуйте через час")

// Config turns the integration on.
type Config struct {
	// URL is the REST root of BARS; empty — the real one.
	URL string
	// Key encrypts the passwords (32 bytes in hex). Empty — the integration is off.
	Key string
	// Students are the ISU numbers it is open to; Everyone — to all of them.
	Students []string
}

// Everyone in Config.Students opens the integration to every student.
const Everyone = "*"

// Service connects BARS accounts and keeps their scores fresh. A nil Service
// is an integration that is off.
type Service struct {
	store    *store.Store
	cipher   *Cipher
	students []string
	baseURL  string
	http     *http.Client
	log      *slog.Logger

	mu sync.Mutex
	// attempts are the recent tries to connect by user.
	attempts map[int64][]time.Time
}

// New returns nil without a key.
func New(st *store.Store, cfg Config) (*Service, error) {
	if cfg.Key == "" {
		return nil, nil
	}
	c, err := NewCipher(cfg.Key)
	if err != nil {
		return nil, err
	}
	if cfg.URL == "" {
		cfg.URL = bars.DefaultBaseURL
	}
	return &Service{store: st, cipher: c, students: cfg.Students, baseURL: cfg.URL,
		http: &http.Client{Timeout: 20 * time.Second}, log: slog.Default().With("component", "bars"), attempts: map[int64][]time.Time{}}, nil
}

// Open reports whether the student may connect BARS.
func (s *Service) Open(isu string) bool {
	return s != nil && isu != "" && (s.everyone() || slices.Contains(s.students, isu))
}

func (s *Service) everyone() bool { return slices.Contains(s.students, Everyone) }

// allow counts a try to connect and tells whether it is within the limit.
func (s *Service) allow(userID int64, now time.Time) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	for id, tries := range s.attempts {
		if now.Sub(tries[len(tries)-1]) >= connectWindow {
			delete(s.attempts, id)
		}
	}
	recent := slices.DeleteFunc(s.attempts[userID], func(t time.Time) bool { return now.Sub(t) >= connectWindow })
	if len(recent) < connectLimit {
		recent = append(recent, now)
		s.attempts[userID] = recent
		return true
	}
	s.attempts[userID] = recent
	return false
}

// Connect signs in — by a new account registered with the invitation token,
// or with the given login — makes sure BARS shows the scores of this very
// student and stores the account. The scores arrive in the background.
func (s *Service) Connect(ctx context.Context, userID int64, isu string, in models.BarsConnectInput) error {
	if !s.allow(userID, time.Now()) {
		return ErrTooMany
	}
	login, password := in.Login, in.Password
	if in.Token != "" {
		login, password = "m3105-"+random(8), random(24)
		if err := s.client().RegisterParent(ctx, in.Token, login, password); err != nil {
			return failure(err, ErrLink)
		}
	}
	sess, err := s.signIn(ctx, login, password)
	if err != nil {
		return err
	}
	if sess.isu != isu {
		return ErrOtherStudent
	}
	sealed, err := s.cipher.Seal(userID, password)
	if err != nil {
		return err
	}
	link := models.BarsLink{UserID: userID, ISU: isu, Login: login, Password: sealed}
	if err := s.store.SaveBarsLink(ctx, link); err != nil {
		return err
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), readTimeout)
		defer cancel()
		s.finish(ctx, link, s.save(ctx, link, sess))
	}()
	return nil
}

// Run reads due accounts every minute until ctx ends, one at a time: BARS is
// someone else's server.
func (s *Service) Run(ctx context.Context) {
	if s == nil {
		return
	}
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for {
		s.syncDue(ctx)
		select {
		case <-ticker.C:
		case <-ctx.Done():
			return
		}
	}
}

func (s *Service) syncDue(ctx context.Context) {
	if err := s.store.PurgeBarsLinks(ctx); err != nil {
		s.log.Warn("purge links", "err", err)
	}
	students := s.students
	if s.everyone() {
		students = nil
	}
	due, err := s.store.ClaimDueBarsLinks(ctx, students, time.Now(), syncEvery, retryAfter)
	if err != nil {
		s.log.Warn("due links", "err", err)
		return
	}
	for _, link := range due {
		if ctx.Err() != nil {
			return
		}
		s.sync(ctx, link)
	}
}

func (s *Service) sync(ctx context.Context, link models.BarsLink) {
	ctx, cancel := context.WithTimeout(ctx, readTimeout)
	defer cancel()
	s.finish(ctx, link, func() error {
		password, err := s.cipher.Open(link.UserID, link.Password)
		if err != nil {
			return err
		}
		sess, err := s.signIn(ctx, link.Login, password)
		if err != nil {
			return err
		}
		if sess.isu != link.ISU {
			return ErrOtherStudent
		}
		return s.save(ctx, link, sess)
	}())
}

// save reads the scores and replaces the stored ones.
func (s *Service) save(ctx context.Context, link models.BarsLink, sess *session) error {
	grades, err := sess.grades(ctx)
	if err != nil {
		return err
	}
	subjects, err := s.store.ListSubjectsCurrentFirst(ctx)
	if err != nil {
		return err
	}
	for i := range grades {
		grades[i].SubjectID = matchSubject(grades[i].Name, subjects)
	}
	return s.store.ReplaceBarsGrades(ctx, link.UserID, link.Login, sess.period, grades)
}

// finish logs the outcome and leaves a message for the student on failure.
func (s *Service) finish(ctx context.Context, link models.BarsLink, err error) {
	if err == nil {
		s.log.Info("synced", "user", link.UserID)
		return
	}
	s.log.Warn("sync failed", "user", link.UserID, "err", err)
	msg := ErrUnavailable.Error()
	for _, known := range []error{ErrRejected, ErrNoStudent, ErrOtherStudent} {
		if errors.Is(err, known) {
			msg = known.Error()
		}
	}
	if e := s.store.MarkBarsSyncFailed(context.WithoutCancel(ctx), link.UserID, link.Login, msg); e != nil {
		s.log.Warn("store sync error", "user", link.UserID, "err", e)
	}
}

func random(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b) // never fails since Go 1.24
	return hex.EncodeToString(b)
}
