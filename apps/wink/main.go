// Command wink serves the series catalog and streams episodes from a media directory.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

func main() {
	log := slog.New(slog.NewTextHandler(os.Stdout, nil))

	mediaDir := envOr("MEDIA_DIR", "/media")
	addr := envOr("ADDR", ":8080")

	cat := NewCatalog(mediaDir)
	if err := cat.Load(); err != nil {
		log.Error("load catalog", "err", err)
		os.Exit(1)
	}
	seriesCount, episodeCount := cat.Stats()
	log.Info("catalog loaded", "series", seriesCount, "episodes", episodeCount, "media", mediaDir)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	go func() {
		ticker := time.NewTicker(2 * time.Minute)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if err := cat.Load(); err != nil {
					log.Error("reload catalog", "err", err)
				}
			}
		}
	}()

	srv := &http.Server{
		Addr:              addr,
		Handler:           cors(NewServer(cat).Handler()),
		ReadHeaderTimeout: 10 * time.Second,
	}
	go func() {
		log.Info("listening", "addr", addr)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Error("serve", "err", err)
			stop()
		}
	}()

	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Error("shutdown", "err", err)
	}
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
