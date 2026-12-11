package models

import "strconv"

// paidISU are the ISU numbers the university gave to contract students. ISU
// numbers go out in the order of the enrolment orders: in 2026 the priority
// order (olympiad winners and quotas) got 558 0xx–559 1xx, the contract one
// 560 9xx–562 2xx, and older numbers belong to students of earlier years.
var paidISU = []struct{ from, to int }{
	{560_900, 562_299},
}

// PaidISU reports whether the ISU number falls in a contract range. It is a
// guess from the numbering, not data from the university.
func PaidISU(isu string) bool {
	n, err := strconv.Atoi(isu)
	if err != nil {
		return false
	}
	for _, r := range paidISU {
		if n >= r.from && n <= r.to {
			return true
		}
	}
	return false
}
