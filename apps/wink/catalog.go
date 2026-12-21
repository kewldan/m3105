package main

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"
)

// Episode is one video file with its optional subtitles.
type Episode struct {
	ID        string `json:"id"`
	Number    int    `json:"number"`
	Title     string `json:"title"`
	Video     string `json:"video"`
	Subtitles string `json:"subtitles,omitempty"`

	videoPath string
	subPath   string
}

// Season groups episodes by their season number.
type Season struct {
	Number   int       `json:"number"`
	Episodes []Episode `json:"episodes"`
}

// Series is one folder on disk with all its seasons.
type Series struct {
	ID           string   `json:"id"`
	Title        string   `json:"title"`
	Collection   string   `json:"collection"`
	EpisodeCount int      `json:"episodeCount"`
	Seasons      []Season `json:"seasons"`
}

// SeasonSummary is a lightweight season description for the catalog list.
type SeasonSummary struct {
	Number       int `json:"number"`
	EpisodeCount int `json:"episodeCount"`
}

// SeriesSummary is a series without its episode list.
type SeriesSummary struct {
	ID           string          `json:"id"`
	Title        string          `json:"title"`
	Collection   string          `json:"collection"`
	EpisodeCount int             `json:"episodeCount"`
	Seasons      []SeasonSummary `json:"seasons"`
}

func (s *Series) summary() SeriesSummary {
	out := SeriesSummary{
		ID:           s.ID,
		Title:        s.Title,
		Collection:   s.Collection,
		EpisodeCount: s.EpisodeCount,
		Seasons:      make([]SeasonSummary, 0, len(s.Seasons)),
	}
	for _, se := range s.Seasons {
		out.Seasons = append(out.Seasons, SeasonSummary{
			Number:       se.Number,
			EpisodeCount: len(se.Episodes),
		})
	}
	return out
}

type episodeFile struct {
	video    string
	subtitle string
}

// Catalog indexes the media directory and can be reloaded while serving.
type Catalog struct {
	root string

	mu       sync.RWMutex
	series   []*Series
	byID     map[string]*Series
	episodes map[string]episodeFile // key: seriesID + "/" + episodeID
}

// NewCatalog creates an empty catalog rooted at root.
func NewCatalog(root string) *Catalog {
	return &Catalog{
		root:     root,
		byID:     map[string]*Series{},
		episodes: map[string]episodeFile{},
	}
}

var (
	seasonEpRe = regexp.MustCompile(`(?i)^(.+?)\.\s*сезон\s+(\d+)\s*\.\s*серия\s+(\d+)(.*)\.mp4$`)
	rangeEpRe  = regexp.MustCompile(`(?i)^серия\s+(\d+)\s*[-–—]\s*(\d+)(.*)\.mp4$`)
	leadNumRe  = regexp.MustCompile(`^\d+[\s._-]+`)
)

// Load rescans the media directory and swaps the catalog atomically.
func (c *Catalog) Load() error {
	entries, err := os.ReadDir(c.root)
	if err != nil {
		return err
	}
	var all []*Series
	byID := map[string]*Series{}
	episodes := map[string]episodeFile{}

	for _, coll := range entries {
		if !coll.IsDir() {
			continue
		}
		collPath := filepath.Join(c.root, coll.Name())
		subdirs, err := os.ReadDir(collPath)
		if err != nil {
			continue
		}
		for _, sd := range subdirs {
			if !sd.IsDir() {
				continue
			}
			s := buildSeries(c.root, coll.Name(), sd.Name())
			if s == nil || s.EpisodeCount == 0 {
				continue
			}
			all = append(all, s)
			byID[s.ID] = s
			for si := range s.Seasons {
				for ei := range s.Seasons[si].Episodes {
					ep := &s.Seasons[si].Episodes[ei]
					key := s.ID + "/" + ep.ID
					episodes[key] = episodeFile{video: ep.videoPath, subtitle: ep.subPath}
				}
			}
		}
	}

	sort.Slice(all, func(i, j int) bool {
		if all[i].Title != all[j].Title {
			return naturalLess(all[i].Title, all[j].Title)
		}
		return all[i].Collection < all[j].Collection
	})

	c.mu.Lock()
	c.series = all
	c.byID = byID
	c.episodes = episodes
	c.mu.Unlock()
	return nil
}

// List returns all series sorted by title.
func (c *Catalog) List() []*Series {
	c.mu.RLock()
	defer c.mu.RUnlock()
	out := make([]*Series, len(c.series))
	copy(out, c.series)
	return out
}

// Get returns one series by id.
func (c *Catalog) Get(id string) (*Series, bool) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	s, ok := c.byID[id]
	return s, ok
}

// Episode returns the file paths of an episode belonging to seriesID.
func (c *Catalog) Episode(seriesID, episodeID string) (episodeFile, bool) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	ep, ok := c.episodes[seriesID+"/"+episodeID]
	return ep, ok
}

// Stats reports how many series and episodes the catalog has.
func (c *Catalog) Stats() (series, episodes int) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	for _, s := range c.series {
		episodes += s.EpisodeCount
	}
	return len(c.series), episodes
}

type parsedEpisode struct {
	season int
	number int
	title  string
	file   string
}

func buildSeries(root, collection, dir string) *Series {
	dirPath := filepath.Join(root, collection, dir)
	entries, err := os.ReadDir(dirPath)
	if err != nil {
		return nil
	}

	var matched []parsedEpisode
	var unmatched []string
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		name := e.Name()
		ext := filepath.Ext(name)
		if !strings.EqualFold(ext, ".mp4") {
			continue
		}
		base := strings.TrimSuffix(name, ext)
		if m := seasonEpRe.FindStringSubmatch(name); m != nil {
			season, _ := strconv.Atoi(m[2])
			number, _ := strconv.Atoi(m[3])
			title := "Серия " + strconv.Itoa(number)
			if suffix := strings.TrimSpace(m[4]); suffix != "" {
				title += " " + suffix
			}
			matched = append(matched, parsedEpisode{season, number, title, name})
			continue
		}
		if m := rangeEpRe.FindStringSubmatch(name); m != nil {
			number, _ := strconv.Atoi(m[1])
			matched = append(matched, parsedEpisode{1, number, base, name})
			continue
		}
		unmatched = append(unmatched, name)
	}

	// Files without «Сезон N. Серия M» in the name are episodes of season 1:
	// number them in natural filename order after the numbered episodes.
	if len(unmatched) > 0 {
		sort.Slice(unmatched, func(i, j int) bool {
			return naturalLess(unmatched[i], unmatched[j])
		})
		next := map[int]int{}
		for _, p := range matched {
			if p.number >= next[p.season] {
				next[p.season] = p.number + 1
			}
		}
		if next[1] == 0 {
			next[1] = 1
		}
		for _, name := range unmatched {
			base := strings.TrimSuffix(name, filepath.Ext(name))
			n := next[1]
			next[1]++
			matched = append(matched, parsedEpisode{1, n, base, name})
		}
	}
	if len(matched) == 0 {
		return nil
	}

	relDir := collection + "/" + dir
	seriesID := encodeID(relDir)
	s := &Series{
		ID:         seriesID,
		Title:      seriesTitle(dir),
		Collection: collection,
	}

	bySeason := map[int][]Episode{}
	for _, p := range matched {
		relFile := relDir + "/" + p.file
		epID := encodeID(relFile)
		videoPath := filepath.Join(root, collection, dir, p.file)
		ep := Episode{
			ID:        epID,
			Number:    p.number,
			Title:     p.title,
			Video:     "/media/" + seriesID + "/" + epID + ".mp4",
			videoPath: videoPath,
		}
		srtPath := strings.TrimSuffix(videoPath, filepath.Ext(videoPath)) + ".srt"
		if _, err := os.Stat(srtPath); err == nil {
			ep.Subtitles = "/media/" + seriesID + "/" + epID + ".vtt"
			ep.subPath = srtPath
		}
		bySeason[p.season] = append(bySeason[p.season], ep)
	}

	seasonNums := make([]int, 0, len(bySeason))
	for n := range bySeason {
		seasonNums = append(seasonNums, n)
	}
	sort.Ints(seasonNums)
	for _, n := range seasonNums {
		eps := bySeason[n]
		sort.SliceStable(eps, func(i, j int) bool {
			if eps[i].Number != eps[j].Number {
				return eps[i].Number < eps[j].Number
			}
			return naturalLess(eps[i].Title, eps[j].Title)
		})
		// Keep the paths in the slice: the episode structs were copied by value.
		s.Seasons = append(s.Seasons, Season{Number: n, Episodes: eps})
		s.EpisodeCount += len(eps)
	}
	return s
}

func seriesTitle(dir string) string {
	t := strings.TrimSpace(leadNumRe.ReplaceAllString(dir, ""))
	if t == "" {
		return dir
	}
	return t
}

// encodeID turns a relative path into a URL-safe opaque identifier.
func encodeID(rel string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(rel))
}

// naturalLess compares strings with digit runs ordered numerically.
func naturalLess(a, b string) bool {
	ia, ib := 0, 0
	for ia < len(a) && ib < len(b) {
		ra, sa := utf8.DecodeRuneInString(a[ia:])
		rb, sb := utf8.DecodeRuneInString(b[ib:])
		if unicode.IsDigit(ra) && unicode.IsDigit(rb) {
			ja := ia
			for ja < len(a) {
				r, sz := utf8.DecodeRuneInString(a[ja:])
				if !unicode.IsDigit(r) {
					break
				}
				ja += sz
			}
			jb := ib
			for jb < len(b) {
				r, sz := utf8.DecodeRuneInString(b[jb:])
				if !unicode.IsDigit(r) {
					break
				}
				jb += sz
			}
			na := strings.TrimLeft(a[ia:ja], "0")
			nb := strings.TrimLeft(b[ib:jb], "0")
			if len(na) != len(nb) {
				return len(na) < len(nb)
			}
			if na != nb {
				return na < nb
			}
			ia, ib = ja, jb
			continue
		}
		la, lb := unicode.ToLower(ra), unicode.ToLower(rb)
		if la != lb {
			return la < lb
		}
		if ra != rb {
			return ra < rb
		}
		ia += sa
		ib += sb
	}
	return len(a)-ia < len(b)-ib
}
