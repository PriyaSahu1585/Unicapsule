import { describe, expect, it } from "vitest";
import {
  applyStatusToRollNos,
  attendanceBand,
  attendancePercent,
  buildAttendanceRegisterRows,
  classesStillNeeded,
  groupStudentsByStudyYear,
  isAtRisk,
  matchStudentsByRollNo,
  parseRollNoBatch,
  teachingSuggestions,
  toCsv,
} from "@/lib/insights";

describe("attendance rules", () => {
  it("counts late as attended", () => {
    expect(attendancePercent(["present", "late", "absent", "absent"])).toBe(50);
  });
  it("returns 0 with no records", () => {
    expect(attendancePercent([])).toBe(0);
  });
  it("flags below 75% as at risk", () => {
    expect(isAtRisk(74)).toBe(true);
    expect(isAtRisk(75)).toBe(false);
  });
  it("suggests a break when engagement is under 50", () => {
    expect(teachingSuggestions({ attendance: 90, engagement: 40 })[0]?.title).toBe("Engagement is low");
  });
  it("escapes CSV quotes", () => {
    expect(toCsv([{ a: 'x"y' }])).toBe('a\n"x""y"');
  });
  it("prevents spreadsheet formulas in exported student values", () => {
    expect(toCsv([{ name: '=HYPERLINK("example")' }])).toBe('name\n"\'=HYPERLINK(""example"")"');
  });
});

describe("university minimum attendance", () => {
  it("marks green at the minimum, yellow just below, red far below", () => {
    expect(attendanceBand(80, 80)).toBe("green");
    expect(attendanceBand(72, 80)).toBe("yellow");
    expect(attendanceBand(69, 80)).toBe("red");
  });
  it("suggests how many more classes to attend out of a fixed total", () => {
    expect(classesStillNeeded(10, 15, 40, 75)).toEqual({ need: 20, remaining: 25, reachable: true });
    expect(classesStillNeeded(30, 35, 40, 75)).toEqual({ need: 0, remaining: 5, reachable: true });
    expect(classesStillNeeded(5, 30, 40, 75)).toEqual({ need: 25, remaining: 10, reachable: false });
  });
});

describe("batch roll-number matching & register export", () => {
  it("parses and deduplicates batch roll numbers case-insensitively", () => {
    expect(parseRollNoBatch("CS101, cs101; CS102\nCS103")).toEqual(["CS101", "CS102", "CS103"]);
  });

  it("matches roster students by roll number and flags unknown tokens", () => {
    const roster = [
      { id: "1", roll_no: "CS101" },
      { id: "2", roll_no: "CS102" },
    ];
    const res = matchStudentsByRollNo(roster, "cs101, CS999");
    expect(res.matched.map((s) => s.id)).toEqual(["1"]);
    expect(res.unmatched).toEqual(["CS999"]);
  });

  it("applies attendance status to matched roll numbers while preserving others", () => {
    const rows = {
      "1": { status: "absent" as const, engagement: 70 },
      "2": { status: "absent" as const, engagement: 70 },
    };
    const roster = [
      { id: "1", roll_no: "CS101" },
      { id: "2", roll_no: "CS102" },
    ];
    const out = applyStatusToRollNos(rows, roster, "cs101, UNKNOWN", "present");
    expect(out.matchedCount).toBe(1);
    expect(out.unmatched).toEqual(["UNKNOWN"]);
    expect(out.nextRows["1"]?.status).toBe("present");
    expect(out.nextRows["2"]?.status).toBe("absent");
  });

  it("categorizes students by study year with unspecified last", () => {
    const groups = groupStudentsByStudyYear([
      { id: "a", study_year: "3rd Year" },
      { id: "b", study_year: "" },
      { id: "c", study_year: "1st Year" },
      { id: "d", study_year: "2nd Year" },
    ]);
    expect(groups.map((g) => g.year)).toEqual(["1st Year", "2nd Year", "3rd Year", "Unspecified Year"]);
  });

  it("builds formatted wide register rows ordered chronologically", () => {
    const rows = buildAttendanceRegisterRows(
      [{ id: "s1", full_name: "Priya", roll_no: "01", email: "p@uni.edu" }],
      [
        { id: "c2", title: "Lec 2", session_date: "2026-09-03" },
        { id: "c1", title: "Lec 1", session_date: "2026-09-01" },
      ],
      [
        { session_id: "c1", student_id: "s1", status: "present" },
        { session_id: "c2", student_id: "s1", status: "absent" },
      ],
    );
    expect(rows[0]).toMatchObject({
      roll_no: "01",
      student_name: "Priya",
      "2026-09-01 (Lec 1)": "P",
      "2026-09-03 (Lec 2)": "A",
      attended: 1,
      held: 2,
      attendance_percent: 50,
    });
  });
});
