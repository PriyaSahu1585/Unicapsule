import { checked } from "@/lib/query-result";
import { QueryError } from "@/components/QueryError";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, CheckCheck, Hash, MapPin, QrCode, Radio, Search, ShieldCheck, Square, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/lib/auth-context";
import { applyStatusToRollNos, matchStudentsByRollNo, type AttendanceStatus } from "@/lib/insights";
import {
  buildCheckInUrl,
  computeRotatingCode,
  generateCheckInSecret,
  parseSessionMeta,
  serializeSessionMeta,
  verifyRotatingCode,
  type GeofenceConfig,
} from "@/lib/checkin";
import { encodeQrMatrix, qrSvgPath } from "@/lib/qr";

export const Route = createFileRoute("/_authenticated/admin/session/$sessionId")({
  head: () => ({
    meta: [
      { title: "Mark attendance — UniCapsule" },
      { name: "description", content: "Mark attendance and run Live Classroom QR check-in in UniCapsule." },
      { property: "og:title", content: "Mark attendance — UniCapsule" },
      { property: "og:description", content: "Mark attendance and run Live Classroom QR check-in in UniCapsule." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MarkAttendance,
});

type Row = { status: AttendanceStatus; engagement: number };

function MarkAttendance() {
  const { sessionId } = Route.useParams();
  const { role } = useAuth();
  const isTeacher = role === "teacher";
  const qc = useQueryClient();
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [saving, setSaving] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [geofenceRadius, setGeofenceRadius] = useState(150);
  const [kioskStudentId, setKioskStudentId] = useState("");
  const [kioskRollNo, setKioskRollNo] = useState("");
  const [kioskCode, setKioskCode] = useState("");
  const [teacherNote, setTeacherNote] = useState("");
  const [rollInput, setRollInput] = useState("");
  const [rollStatus, setRollStatus] = useState<AttendanceStatus>("present");
  const [rosterSearch, setRosterSearch] = useState("");
  const [yearFilter, setYearFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"name" | "roll">("roll");

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["mark", sessionId],
    enabled: isTeacher,
    queryFn: async () => {
      const [{ data: session }, { data: roles }, { data: att }] = await Promise.all([
        checked(supabase.from("class_sessions").select("*").eq("id", sessionId).maybeSingle()),
        checked(supabase.from("user_roles").select("user_id").eq("role", "student")),
        checked(supabase.from("attendance").select("student_id,status,engagement").eq("session_id", sessionId)),
      ]);
      const { data: links } = session?.subject_id
        ? await checked(supabase.from("subject_students").select("student_id").eq("subject_id", session.subject_id))
        : { data: null };
      const ids = links ? links.map((l) => l.student_id) : (roles ?? []).map((r) => r.user_id);
      const { data: students } = ids.length
        ? await checked(supabase.from("profiles").select("id,full_name,roll_no,email,study_year").in("id", ids).order("full_name"))
        : { data: [] };
      return { session, students: students ?? [], att: att ?? [] };
    },
  });

  useEffect(() => {
    if (!data) return undefined;
    const init: Record<string, Row> = {};
    for (const s of data.students) {
      const a = data.att.find((x) => x.student_id === s.id);
      init[s.id] = { status: (a?.status as AttendanceStatus) ?? "present", engagement: a?.engagement ?? 70 };
    }
    setRows(init);
    setTeacherNote(parseSessionMeta(data.session?.notes).teacherNote);
    return undefined;
  }, [data]);

  const sessionMeta = useMemo(() => parseSessionMeta(data?.session?.notes), [data?.session?.notes]);
  const checkin = sessionMeta.checkin;

  useEffect(() => {
    if (!checkin?.active) return undefined;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [checkin?.active]);

  const rotating = useMemo(() => {
    if (!checkin?.active) return null;
    return computeRotatingCode(sessionId, checkin.secret, nowMs, checkin.windowSeconds);
  }, [checkin, sessionId, nowMs]);

  const qrSvg = useMemo(() => {
    if (!rotating || typeof window === "undefined") return null;
    const url = buildCheckInUrl(window.location.origin, sessionId, rotating.code);
    return qrSvgPath(encodeQrMatrix(url));
  }, [rotating, sessionId]);

  if (!isTeacher) {
    return (
      <div className="max-w-xl space-y-4 rounded-2xl border bg-card p-6">
        <h1 className="text-2xl font-semibold">Subject teachers only</h1>
        <p className="text-sm text-muted-foreground">
          Administrators cannot mark attendance or run classroom check-ins. Only the subject teacher can manage session attendance.
        </p>
        <Button asChild variant="outline">
          <Link to="/admin">Back to Dashboard</Link>
        </Button>
      </div>
    );
  }
  if (error) return <QueryError error={error} retry={refetch} />;
  if (isLoading || !data) return <div className="text-muted-foreground">Loading…</div>;
  if (!data.session) return <div>Session not found.</div>;

  const updateMeta = async (nextMeta: typeof sessionMeta, successMessage: string) => {
    setSaving(true);
    try {
      await checked(
        supabase
          .from("class_sessions")
          .update({ notes: serializeSessionMeta(nextMeta) })
          .eq("id", sessionId),
      );
      toast.success(successMessage);
      await qc.invalidateQueries({ queryKey: ["mark", sessionId] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update live classroom.");
    } finally {
      setSaving(false);
    }
  };

  const startLiveCheckIn = async (withGeofence: boolean) => {
    let geofence: GeofenceConfig | null = null;
    if (withGeofence) {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        toast.error("Geolocation is unavailable in this browser.");
        return;
      }
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 8000 }),
        );
        geofence = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          radiusMeters: geofenceRadius,
        };
      } catch {
        toast.error("Could not read your classroom location. Starting without geofence or allow location access.");
        return;
      }
    }

    await updateMeta(
      {
        ...sessionMeta,
        teacherNote,
        checkin: {
          secret: generateCheckInSecret(),
          active: true,
          windowSeconds: 30,
          startedAt: new Date().toISOString(),
          geofence,
        },
      },
      withGeofence ? `Live check-in started (${geofenceRadius}m geofence)` : "Live rotating check-in started",
    );
  };

  const stopLiveCheckIn = async () => {
    if (!checkin) return;
    await updateMeta(
      {
        ...sessionMeta,
        teacherNote,
        checkin: { ...checkin, active: false },
      },
      "Live check-in closed",
    );
  };

  const save = async () => {
    setSaving(true);
    try {
      const payload = Object.entries(rows).map(([student_id, r]) => ({
        session_id: sessionId,
        student_id,
        status: r.status,
        engagement: r.status === "absent" ? null : r.engagement,
      }));
      await checked(supabase.from("attendance").upsert(payload, { onConflict: "session_id,student_id" }));
      toast.success("Attendance saved");
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save attendance. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const submitKioskCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkin?.active) {
      toast.error("Start Live Check-In first.");
      return;
    }
    const resolvedByRoll = kioskRollNo.trim()
      ? matchStudentsByRollNo(data.students, kioskRollNo.trim()).matched[0]?.id ?? ""
      : "";
    const targetStudentId = kioskStudentId || resolvedByRoll;
    if (!targetStudentId) {
      toast.error(kioskRollNo.trim() ? `No enrolled student with roll number "${kioskRollNo.trim()}".` : "Enter a roll number or select a student.");
      return;
    }
    if (!verifyRotatingCode(sessionId, checkin.secret, kioskCode, Date.now(), checkin.windowSeconds)) {
      toast.error("Invalid or expired 6-digit code.");
      return;
    }

    const elapsedMinutes = (Date.now() - new Date(checkin.startedAt).getTime()) / 60_000;
    const status: AttendanceStatus = elapsedMinutes > 15 ? "late" : "present";

    setSaving(true);
    try {
      await checked(
        supabase
          .from("attendance")
          .upsert({ session_id: sessionId, student_id: targetStudentId, status, engagement: 80 }, { onConflict: "session_id,student_id" }),
      );
      const student = data.students.find((s) => s.id === targetStudentId);
      toast.success(`${student?.full_name || "Student"} checked in (${status})`);
      setKioskCode("");
      setKioskStudentId("");
      setKioskRollNo("");
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Kiosk check-in failed");
    } finally {
      setSaving(false);
    }
  };

  const setAll = (status: AttendanceStatus) =>
    setRows((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { ...v, status }])));

  const rollPreview = rollInput.trim() ? matchStudentsByRollNo(data.students, rollInput) : null;

  const applyRollNumbers = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rollInput.trim()) return;
    const res = applyStatusToRollNos(rows, data.students, rollInput, rollStatus);
    if (res.matchedCount === 0) {
      toast.error("No matching roll numbers found in this subject.");
      return;
    }
    setRows(res.nextRows);
    toast.success(
      `Marked ${res.matchedCount} student(s) ${rollStatus}${
        res.unmatched.length ? ` (unknown: ${res.unmatched.join(", ")})` : ""
      } — click Save attendance to commit`,
    );
    setRollInput("");
  };

  const studyYears = Array.from(
    new Set(data.students.map((s) => s.study_year.trim()).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));

  const visibleStudents = [...data.students]
    .filter((s) => {
      const textOk = `${s.roll_no ?? ""} ${s.full_name} ${s.email ?? ""} ${s.study_year}`.toLowerCase().includes(rosterSearch.toLowerCase());
      const yearOk = yearFilter === "all" || (s.study_year.trim() || "Unspecified Year") === yearFilter;
      return textOk && yearOk;
    })
    .sort((a, b) => {
      if (sortBy === "roll") {
        const ra = (a.roll_no ?? "").trim();
        const rb = (b.roll_no ?? "").trim();
        if (ra && rb) return ra.localeCompare(rb, undefined, { numeric: true, sensitivity: "base" });
        if (ra) return -1;
        if (rb) return 1;
      }
      return (a.full_name || a.email || "").localeCompare(b.full_name || b.email || "");
    });

  return (
    <div className="space-y-6">
      <Link to="/admin/sessions" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> All sessions
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-3xl font-semibold">{data.session.title}</h1>
            {checkin?.active && (
              <Badge className="gap-1 bg-success text-primary-foreground">
                <Radio className="size-3 animate-pulse" /> Live Check-In Active
              </Badge>
            )}
          </div>
          <p className="text-muted-foreground">
            {data.session.subject || "General"} · {new Date(data.session.session_date).toDateString()}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={saving} onClick={() => setAll("present")}>
            <CheckCheck className="size-4" /> All present
          </Button>
          <Button variant="outline" disabled={saving} onClick={() => setAll("absent")}>
            <XCircle className="size-4" /> All absent
          </Button>
          <Button variant="hero" onClick={save} disabled={saving || !data.students.length}>
            {saving ? "Saving…" : "Save attendance"}
          </Button>
        </div>
      </div>

      <Tabs defaultValue="rollcall" className="space-y-4">
        <TabsList>
          <TabsTrigger value="rollcall">Manual Roll Call</TabsTrigger>
          <TabsTrigger value="live">
            <QrCode className="mr-1.5 size-4" /> Live Classroom QR & Kiosk
          </TabsTrigger>
        </TabsList>

        <TabsContent value="rollcall" className="space-y-4">
          {data.students.length > 0 && (
            <div className="space-y-3 rounded-2xl border bg-card p-4">
              <form onSubmit={applyRollNumbers} className="flex flex-wrap items-end gap-3">
                <div className="min-w-[240px] flex-1 space-y-1.5">
                  <Label htmlFor="roll-batch" className="flex items-center gap-1.5">
                    <Hash className="size-3.5 text-primary" /> Mark by roll numbers
                  </Label>
                  <Input
                    id="roll-batch"
                    placeholder="Enter roll numbers (e.g. CS101, CS104, 21)"
                    value={rollInput}
                    onChange={(e) => setRollInput(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="roll-status">Set status</Label>
                  <select
                    id="roll-status"
                    value={rollStatus}
                    onChange={(e) => setRollStatus(e.target.value as AttendanceStatus)}
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm capitalize"
                  >
                    <option value="present">Present</option>
                    <option value="late">Late</option>
                    <option value="absent">Absent</option>
                  </select>
                </div>
                <Button type="submit" variant="secondary" disabled={saving || !rollInput.trim()}>
                  Apply to roll numbers
                </Button>
              </form>
              {rollPreview && (
                <div className="flex flex-wrap gap-3 text-xs">
                  <span className="font-medium text-success">{rollPreview.matched.length} matched</span>
                  {rollPreview.unmatched.length > 0 && (
                    <span className="text-destructive">Not found: {rollPreview.unmatched.join(", ")}</span>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                <div className="relative max-w-xs flex-1 min-w-[200px]">
                  <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                  <Input
                    className="pl-9"
                    aria-label="Filter by roll number or name"
                    placeholder="Filter by roll no or name"
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {studyYears.length > 0 && (
                    <select
                      aria-label="Filter roster by study year"
                      value={yearFilter}
                      onChange={(e) => setYearFilter(e.target.value)}
                      className="h-8 rounded-md border border-input bg-background px-2.5 text-xs"
                    >
                      <option value="all">All years</option>
                      {studyYears.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  )}
                  <span className="text-muted-foreground">Sort:</span>
                  <Button
                    type="button"
                    size="sm"
                    variant={sortBy === "roll" ? "default" : "outline"}
                    onClick={() => setSortBy("roll")}
                  >
                    Roll No
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={sortBy === "name" ? "default" : "outline"}
                    onClick={() => setSortBy("name")}
                  >
                    Name
                  </Button>
                </div>
              </div>
            </div>
          )}

          {data.students.length === 0 ? (
            <div className="rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
              No students have been added to this subject yet. Add registered students under Subjects.
            </div>
          ) : visibleStudents.length === 0 ? (
            <div className="rounded-2xl border border-dashed p-8 text-center text-muted-foreground">
              No enrolled students match &ldquo;{rosterSearch}&rdquo;.
            </div>
          ) : (
            <div className="divide-y rounded-2xl border bg-card">
              {visibleStudents.map((s) => {
                const r = rows[s.id];
                if (!r) return null;
                return (
                  <div key={s.id} className="grid items-center gap-4 p-4 md:grid-cols-[1fr_auto_220px]">
                    <div>
                      <div className="font-medium">{s.full_name || s.email}</div>
                      <div className="text-xs text-muted-foreground">
                        {s.roll_no ? `Roll ${s.roll_no}` : s.email}
                        {s.study_year ? ` · ${s.study_year}` : ""}
                      </div>
                    </div>
                    <div className="flex gap-1 rounded-lg bg-muted p-1">
                      {(["present", "late", "absent"] as const).map((st) => (
                        <Button
                          type="button"
                          size="sm"
                          variant={r.status === st ? "default" : "ghost"}
                          disabled={saving}
                          aria-pressed={r.status === st}
                          key={st}
                          onClick={() => setRows((p) => ({ ...p, [s.id]: { ...r, status: st } }))}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition ${
                            r.status === st
                              ? st === "present"
                                ? "bg-success text-background"
                                : st === "late"
                                  ? "bg-warning text-background"
                                  : "bg-destructive text-destructive-foreground"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {st}
                        </Button>
                      ))}
                    </div>
                    <div className={r.status === "absent" ? "pointer-events-none opacity-30" : ""}>
                      <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                        <span>Engagement</span>
                        <span>{r.engagement}%</span>
                      </div>
                      <Slider
                        value={[r.engagement]}
                        max={100}
                        step={5}
                        onValueChange={([v]) => setRows((p) => ({ ...p, [s.id]: { ...r, engagement: v ?? r.engagement } }))}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Engagement is your own approximate rating of participation, not an automatic measurement.
          </p>
        </TabsContent>

        <TabsContent value="live" className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border bg-card p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">Rotating QR & TOTP Pass</h2>
                  <p className="text-xs text-muted-foreground">
                    Code rotates every 30 seconds to prevent proxy sharing across messaging apps.
                  </p>
                </div>
                {checkin?.geofence && (
                  <Badge variant="outline" className="gap-1">
                    <MapPin className="size-3" /> {checkin.geofence.radiusMeters}m geofence
                  </Badge>
                )}
              </div>

              {checkin?.active && rotating && qrSvg ? (
                <div className="flex flex-col items-center gap-4 rounded-2xl border bg-background p-6 text-center">
                  <div className="rounded-xl bg-white p-3 shadow-sm">
                    <svg viewBox={qrSvg.viewBox} className="size-48 text-neutral-900" aria-label="Rotating attendance QR code">
                      <path d={qrSvg.path} fill="currentColor" />
                    </svg>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wider text-muted-foreground">Live 6-digit pass</div>
                    <div className="font-mono text-4xl font-bold tracking-[0.25em] text-primary">{rotating.code}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Refreshes in <span className="font-semibold text-foreground">{rotating.secondsRemaining}s</span>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" disabled={saving} onClick={stopLiveCheckIn}>
                    <Square className="size-3.5" /> Close Check-In
                  </Button>
                </div>
              ) : (
                <div className="space-y-4 rounded-2xl border border-dashed p-6">
                  <p className="text-sm text-muted-foreground">
                    Start a live session pass so students can scan or enter the rotating 6-digit code.
                  </p>
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="radius">Geofence radius (meters)</Label>
                      <Input
                        id="radius"
                        type="number"
                        min={25}
                        max={2000}
                        value={geofenceRadius}
                        onChange={(e) => setGeofenceRadius(Number(e.target.value) || 150)}
                        className="w-36"
                      />
                    </div>
                    <Button variant="hero" disabled={saving} onClick={() => startLiveCheckIn(false)}>
                      <QrCode className="size-4" /> Start Rotating QR
                    </Button>
                    <Button variant="outline" disabled={saving} onClick={() => startLiveCheckIn(true)}>
                      <MapPin className="size-4" /> Start with GPS Geofence
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-6">
              <form onSubmit={submitKioskCheckIn} className="rounded-2xl border bg-card p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-5 text-primary" />
                  <h2 className="text-lg font-semibold">Classroom Kiosk Verification</h2>
                </div>
                <p className="text-xs text-muted-foreground">
                  Verify a student&apos;s rotating 6-digit code directly from the classroom terminal (commits immediately under teacher permissions).
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="kiosk-roll">Roll number (or select student below)</Label>
                  <Input
                    id="kiosk-roll"
                    placeholder="e.g. CS101"
                    value={kioskRollNo}
                    onChange={(e) => {
                      const val = e.target.value;
                      setKioskRollNo(val);
                      const hit = val.trim() ? matchStudentsByRollNo(data.students, val.trim()).matched[0] : undefined;
                      setKioskStudentId(hit?.id ?? "");
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="kiosk-student">Student</Label>
                  <select
                    id="kiosk-student"
                    value={kioskStudentId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setKioskStudentId(id);
                      const picked = data.students.find((s) => s.id === id);
                      setKioskRollNo(picked?.roll_no ?? "");
                    }}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Select enrolled student…</option>
                    {data.students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.roll_no ? `[${s.roll_no}] ` : ""}{s.full_name || s.email}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="kiosk-code">6-digit rotating code</Label>
                  <Input
                    id="kiosk-code"
                    placeholder="e.g. 482910"
                    maxLength={6}
                    value={kioskCode}
                    onChange={(e) => setKioskCode(e.target.value.replace(/\D/g, ""))}
                    className="font-mono tracking-widest"
                  />
                </div>
                <Button className="w-full" disabled={saving || !checkin?.active}>
                  Verify & Record Attendance
                </Button>
              </form>

              <div className="rounded-2xl border bg-card p-6 space-y-3">
                <Label htmlFor="teacher-note">Session Notes & Topic Summary</Label>
                <textarea
                  id="teacher-note"
                  rows={3}
                  value={teacherNote}
                  onChange={(e) => setTeacherNote(e.target.value)}
                  placeholder="Topics covered, homework reminders, or engagement observations…"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() => updateMeta({ ...sessionMeta, teacherNote }, "Session notes saved")}
                >
                  Save Notes
                </Button>
              </div>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
