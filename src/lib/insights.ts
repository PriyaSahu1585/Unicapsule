// Pure, offline rule-based helpers for attendance math and teaching suggestions.

export type AttendanceStatus = "present" | "absent" | "late";

/** Late counts as attended. Returns a 0-100 integer, or 0 if no records. */
export function attendancePercent(statuses: AttendanceStatus[]): number {
  if (!statuses.length) return 0;
  const attended = statuses.filter((s) => s !== "absent").length;
  return Math.round((attended / statuses.length) * 100);
}

/** Students below 75% attendance are flagged as at risk. */
export const AT_RISK_THRESHOLD = 75;
export function isAtRisk(percent: number) {
  return percent < AT_RISK_THRESHOLD;
}

export type Suggestion = { title: string; detail: string; tone: "good" | "warn" | "alert" };

export function teachingSuggestions(m: { attendance: number; engagement: number | null }): Suggestion[] {
  const out: Suggestion[] = [];
  if (m.attendance < 60)
    out.push({ title: "Low turnout", detail: "Fewer than 60% attended. Send a reminder and share session notes with absentees.", tone: "alert" });
  else if (m.attendance < AT_RISK_THRESHOLD)
    out.push({ title: "Attendance dipping", detail: "Consider a quick check-in with students who missed recent classes.", tone: "warn" });
  if (m.engagement !== null) {
    if (m.engagement < 50)
      out.push({ title: "Engagement is low", detail: "Take a 5-minute break or switch to an interactive activity like a poll or pair discussion.", tone: "alert" });
    else if (m.engagement < 70)
      out.push({ title: "Mixed engagement", detail: "Add a short quiz or ask open questions to bring participation up.", tone: "warn" });
    else out.push({ title: "Class is engaged", detail: "Great energy — a good moment to introduce harder material.", tone: "good" });
  }
  if (!out.length) out.push({ title: "All good", detail: "Attendance is healthy. Keep the current pace.", tone: "good" });
  return out;
}

export function toCsv(rows: Record<string, string | number | null>[]): string {
  if (!rows.length) return "";
  const first = rows[0];
  if (!first) return "";
  const headers = Object.keys(first);
  const esc = (v: unknown) => {
    let value = String(v ?? "");
    if (typeof v === "string" && /^[\s]*[=+@-]/.test(value)) value = `'${value}`;
    return `"${value.replace(/"/g, '""')}"`;
  };
  return [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
}

export function downloadCsv(filename: string, rows: Record<string, string | number | null>[]) {
  const blob = new Blob([toCsv(rows)], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Consecutive attended (present/late) classes, counting back from the most recent. Input newest-first. */
export function currentStreak(statusesNewestFirst: AttendanceStatus[]): number {
  let n = 0;
  for (const s of statusesNewestFirst) {
    if (s === "absent") break;
    n++;
  }
  return n;
}

/**
 * Bunk planner: how many upcoming classes a student must attend in a row to reach the
 * requirement, or how many they can miss while staying at or above it.
 */
export function attendancePlanner(attended: number, total: number, threshold = AT_RISK_THRESHOLD) {
  if (total === 0) return { mustAttend: 0, canMiss: 0 };
  const t = threshold / 100;
  if (attended / total >= t) {
    return { mustAttend: 0, canMiss: Math.max(0, Math.floor(attended / t - total + 1e-9)) };
  }
  return { mustAttend: Math.ceil((t * total - attended) / (1 - t) - 1e-9), canMiss: 0 };
}

export type Band = "green" | "yellow" | "red";
export const bandClass: Record<Band, string> = { green: "text-success", yellow: "text-warning", red: "text-destructive" };

/** Green at or above the university minimum, yellow within 10 points below it, red otherwise. */
export function attendanceBand(percent: number, threshold: number): Band {
  return percent >= threshold ? "green" : percent >= threshold - 10 ? "yellow" : "red";
}

/** For a subject with a fixed number of sessions: how many more classes the student must attend to meet the minimum. */
export function classesStillNeeded(attended: number, held: number, total: number, threshold: number) {
  const need = Math.max(0, Math.ceil((threshold * total) / 100 - 1e-9) - attended);
  const remaining = Math.max(0, total - held);
  return { need, remaining, reachable: need <= remaining };
}

/** Parses pasted roll numbers (comma, semicolon, whitespace, or newline separated) into normalized unique tokens. */
export function parseRollNoBatch(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

/** Matches parsed roll numbers against a student roster, reporting matched IDs and unknown tokens. */
export function matchStudentsByRollNo<T extends { id: string; roll_no: string | null }>(
  roster: T[],
  rawRollNos: string,
): { matched: T[]; unmatched: string[] } {
  const tokens = parseRollNoBatch(rawRollNos);
  const byRoll = new Map<string, T>();
  for (const student of roster) {
    const key = (student.roll_no ?? "").trim().toLowerCase();
    if (key) byRoll.set(key, student);
  }
  const matched: T[] = [];
  const unmatched: string[] = [];
  for (const tok of tokens) {
    const hit = byRoll.get(tok.toLowerCase());
    if (hit) matched.push(hit);
    else unmatched.push(tok);
  }
  return { matched, unmatched };
}

/** Updates attendance status in-memory for all roster students whose roll numbers match the input batch. */
export function applyStatusToRollNos<T extends { status: AttendanceStatus }>(
  rows: Record<string, T>,
  students: Array<{ id: string; roll_no: string | null }>,
  rawRollNos: string,
  status: AttendanceStatus,
): { nextRows: Record<string, T>; matchedCount: number; unmatched: string[] } {
  const { matched, unmatched } = matchStudentsByRollNo(students, rawRollNos);
  if (!matched.length) return { nextRows: rows, matchedCount: 0, unmatched };
  const nextRows: Record<string, T> = { ...rows };
  for (const s of matched) {
    const current = nextRows[s.id];
    if (current) nextRows[s.id] = { ...current, status };
  }
  return { nextRows, matchedCount: matched.length, unmatched };
}

/** Groups students into sorted categories by their study_year (putting unspecified last). */
export function groupStudentsByStudyYear<T extends { study_year?: string | null }>(
  students: T[],
): Array<{ year: string; students: T[] }> {
  const buckets = new Map<string, T[]>();
  for (const s of students) {
    const label = (s.study_year ?? "").trim() || "Unspecified Year";
    const list = buckets.get(label) ?? [];
    list.push(s);
    buckets.set(label, list);
  }
  return Array.from(buckets.entries())
    .sort(([a], [b]) => {
      if (a === "Unspecified Year") return 1;
      if (b === "Unspecified Year") return -1;
      return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
    })
    .map(([year, list]) => ({ year, students: list }));
}

/** Builds a wide attendance register matrix (one row per student, one column per session) for CSV export. */
export function buildAttendanceRegisterRows(
  students: Array<{ id: string; full_name: string; roll_no: string | null; email: string | null }>,
  sessions: Array<{ id: string; title: string; session_date: string }>,
  attendance: Array<{ session_id: string; student_id: string; status: string }>,
): Record<string, string | number | null>[] {
  const orderedSessions = [...sessions].sort((a, b) => a.session_date.localeCompare(b.session_date));
  const lookup = new Map<string, string>();
  for (const row of attendance) {
    lookup.set(`${row.session_id}:${row.student_id}`, row.status);
  }

  return students.map((student) => {
    const row: Record<string, string | number | null> = {
      roll_no: student.roll_no || "—",
      student_name: student.full_name || "—",
      email: student.email || "",
    };
    const statuses: AttendanceStatus[] = [];
    for (const sess of orderedSessions) {
      const col = `${sess.session_date} (${sess.title.slice(0, 20)})`;
      const st = lookup.get(`${sess.id}:${student.id}`);
      if (st === "present" || st === "late" || st === "absent") {
        statuses.push(st);
        row[col] = st === "present" ? "P" : st === "late" ? "L" : "A";
      } else {
        row[col] = "—";
      }
    }
    row["attended"] = statuses.filter((s) => s !== "absent").length;
    row["held"] = statuses.length;
    row["attendance_percent"] = attendancePercent(statuses);
    return row;
  });
}
