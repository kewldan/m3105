package main

import (
	"regexp"
	"strings"
)

var (
	blockSepRe = regexp.MustCompile(`\n{2,}`)
	tsRe       = regexp.MustCompile(`(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})`)
	alignTagRe = regexp.MustCompile(`\{\\[^}]*\}`)
)

// srtToVTT converts SubRip subtitles into WebVTT for the <track> element.
func srtToVTT(data []byte) []byte {
	s := strings.TrimPrefix(string(data), "\ufeff")
	s = strings.ReplaceAll(s, "\r\n", "\n")
	s = strings.ReplaceAll(s, "\r", "\n")

	var out strings.Builder
	out.WriteString("WEBVTT\n\n")

	for _, block := range blockSepRe.Split(strings.TrimSpace(s), -1) {
		lines := strings.Split(block, "\n")
		// Drop the numeric cue counter: in WebVTT that line is a cue id.
		if len(lines) > 1 && isDigits(strings.TrimSpace(lines[0])) {
			lines = lines[1:]
		}
		for i, line := range lines {
			line = alignTagRe.ReplaceAllString(strings.TrimRight(line, " \t"), "")
			if i == 0 && strings.Contains(line, "-->") {
				line = tsRe.ReplaceAllStringFunc(line, func(m string) string {
					parts := tsRe.FindStringSubmatch(m)
					hour := pad2(parts[1])
					ms := parts[4]
					for len(ms) < 3 {
						ms += "0"
					}
					return hour + ":" + parts[2] + ":" + parts[3] + "." + ms
				})
			}
			lines[i] = line
		}
		if len(lines) == 0 || !strings.Contains(lines[0], "-->") {
			continue
		}
		out.WriteString(strings.Join(lines, "\n"))
		out.WriteString("\n\n")
	}
	return []byte(out.String())
}

func isDigits(s string) bool {
	if s == "" {
		return false
	}
	for _, r := range s {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

func pad2(s string) string {
	if len(s) == 1 {
		return "0" + s
	}
	return s
}
