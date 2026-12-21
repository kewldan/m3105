package main

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"net/http"
	"os"
	"path"
	"strings"
	"time"
)

// Server exposes the catalog and media over HTTP.
type Server struct {
	cat *Catalog
}

// NewServer creates an HTTP server over the catalog.
func NewServer(cat *Catalog) *Server {
	return &Server{cat: cat}
}

// Handler returns the HTTP routes.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = w.Write([]byte("ok\n"))
	})
	mux.HandleFunc("GET /api/series", s.handleSeriesList)
	mux.HandleFunc("GET /api/series/{id}", s.handleSeries)
	mux.HandleFunc("GET /media/{series}/{file}", s.handleMedia)
	return mux
}

func (s *Server) handleSeriesList(w http.ResponseWriter, r *http.Request) {
	list := s.cat.List()
	resp := struct {
		Series []SeriesSummary `json:"series"`
	}{Series: make([]SeriesSummary, 0, len(list))}
	for _, sr := range list {
		resp.Series = append(resp.Series, sr.summary())
	}
	writeJSON(w, r, resp)
}

func (s *Server) handleSeries(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	sr, ok := s.cat.Get(id)
	if !ok {
		writeNotFound(w)
		return
	}
	writeJSON(w, r, sr)
}

func (s *Server) handleMedia(w http.ResponseWriter, r *http.Request) {
	seriesID := r.PathValue("series")
	name := r.PathValue("file")
	ext := path.Ext(name)
	episodeID := strings.TrimSuffix(name, ext)
	ep, ok := s.cat.Episode(seriesID, episodeID)
	if !ok {
		http.NotFound(w, r)
		return
	}
	switch ext {
	case ".mp4":
		serveFile(w, r, ep.video, "video/mp4")
	case ".vtt":
		if ep.subtitle == "" {
			http.NotFound(w, r)
			return
		}
		serveVTT(w, r, ep.subtitle)
	default:
		http.NotFound(w, r)
	}
}

func serveFile(w http.ResponseWriter, r *http.Request, filePath, contentType string) {
	f, err := os.Open(filePath)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Cache-Control", "public, max-age=86400")
	http.ServeContent(w, r, info.Name(), info.ModTime(), f)
}

func serveVTT(w http.ResponseWriter, r *http.Request, filePath string) {
	data, err := os.ReadFile(filePath)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	mod := time.Time{}
	if info, err := os.Stat(filePath); err == nil {
		mod = info.ModTime()
	}
	vtt := srtToVTT(data)
	w.Header().Set("Content-Type", "text/vtt; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=86400")
	http.ServeContent(w, r, "subtitles.vtt", mod, bytes.NewReader(vtt))
}

func writeJSON(w http.ResponseWriter, r *http.Request, v any) {
	data, err := json.Marshal(v)
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=60")
	w.Header().Add("Vary", "Accept-Encoding")
	if strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		w.Header().Set("Content-Encoding", "gzip")
		gz := gzip.NewWriter(w)
		_, _ = gz.Write(data)
		_ = gz.Close()
		return
	}
	_, _ = w.Write(data)
}

func writeNotFound(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusNotFound)
	_, _ = w.Write([]byte(`{"error":"not found"}` + "\n"))
}

func cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Expose-Headers", "Accept-Ranges, Content-Length, Content-Range")
		if r.Method == http.MethodOptions {
			w.Header().Set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Range, Content-Type")
			w.Header().Set("Access-Control-Max-Age", "86400")
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
