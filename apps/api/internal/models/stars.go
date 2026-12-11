package models

import "strings"

// itmoStars are the winners of ITMO.Stars, as «Фамилия Имя»; a list from
// the university's announcement, most of them from other courses.
var itmoStars = []string{
	// Информационные технологии
	"Большаков Владислав", "Деменева Юлия", "Евард Георгий",
	"Климушкин Владимир", "Коротин Максим", "Ледовских Елена",
	"Матвеев Дмитрий", "Смирнова Ника", "Сорока Виктор", "Шматов Илья",
	"Зюриков Андрей",
	// Инновации
	"Динер Андрей",
	// Инженерия
	"Буров Илья", "Капля Елизавета", "Русаков Виктор",
	// Науки о жизни
	"Беляева Олеся", "Пищейко Ясна",
}

var itmoStarSet = func() map[string]bool {
	m := make(map[string]bool, len(itmoStars))
	for _, n := range itmoStars {
		m[surnameName(n)] = true
	}
	return m
}()

// surnameName is «фамилия имя» of a full name: lower case, ё as е, without
// the patronymic, so the sheet's and the list's spellings meet.
func surnameName(fullName string) string {
	f := strings.Fields(strings.ReplaceAll(strings.ToLower(fullName), "ё", "е"))
	if len(f) > 2 {
		f = f[:2]
	}
	return strings.Join(f, " ")
}

// ItmoStar reports whether the person is an ITMO.Stars winner, by name.
func ItmoStar(fullName string) bool {
	return itmoStarSet[surnameName(fullName)]
}
