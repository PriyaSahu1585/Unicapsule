import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { haversineMeters, parseSessionMeta, verifyRotatingCode } from "./checkin";

const studentCheckInSchema = z.object({
  sessionId: z.string().uuid(),
  code: z.string().trim().min(6).max(12),
  lat: z.number().optional(),
  lng: z.number().optional(),
});

export type StudentCheckInResponse = {
  ok: boolean;
  mode: "recorded" | "kiosk_required" | "rejected";
  status?: "present" | "late";
  message: string;
};

export const submitStudentCheckIn = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => studentCheckInSchema.parse(raw))
  .handler(async ({ data }): Promise<StudentCheckInResponse> => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { createClient } = await import("@supabase/supabase-js");
    const { getServerSupabaseConfig } = await import("./server-env");

    const { url, publishableKey, serviceRoleKey } = getServerSupabaseConfig();
    if (!url || !publishableKey) {
      return { ok: false, mode: "rejected", message: "Supabase configuration is unavailable on the server." };
    }

    const request = getRequest();
    const authHeader = request?.headers?.get("authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) {
      return { ok: false, mode: "rejected", message: "Sign in again before checking in." };
    }

    const userClient = createClient(url, publishableKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser(token);
    if (userErr || !userData.user) {
      return { ok: false, mode: "rejected", message: "Session expired. Please sign in again." };
    }

    if (!serviceRoleKey) {
      return {
        ok: false,
        mode: "kiosk_required",
        message:
          "Direct student writes require SUPABASE_SERVICE_ROLE_KEY on the server. Use the teacher's Classroom Kiosk tab to verify and commit this 6-digit code.",
      };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const studentId = userData.user.id;

    const { data: roleRows } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", studentId);
    if (!roleRows?.some((r) => r.role === "student")) {
      return { ok: false, mode: "rejected", message: "Only verified students can check in." };
    }

    const { data: sessionRow, error: sessErr } = await supabaseAdmin
      .from("class_sessions")
      .select("id, subject_id, created_by, notes")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (sessErr || !sessionRow) {
      return { ok: false, mode: "rejected", message: "Class session not found." };
    }

    const meta = parseSessionMeta(sessionRow.notes);
    if (!meta.checkin || !meta.checkin.active) {
      return { ok: false, mode: "rejected", message: "Check-in is currently closed for this session." };
    }

    if (!verifyRotatingCode(sessionRow.id, meta.checkin.secret, data.code, Date.now(), meta.checkin.windowSeconds)) {
      return { ok: false, mode: "rejected", message: "Invalid or expired rotating code. Scan the live screen again." };
    }

    const [{ data: studentProfile }, { data: creatorProfile }] = await Promise.all([
      supabaseAdmin.from("profiles").select("college_name").eq("id", studentId).maybeSingle(),
      sessionRow.created_by
        ? supabaseAdmin.from("profiles").select("college_name").eq("id", sessionRow.created_by).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const sCollege = (studentProfile?.college_name ?? "").trim().toLowerCase();
    const cCollege = (creatorProfile?.college_name ?? "").trim().toLowerCase();
    if (!sCollege || (cCollege && sCollege !== cCollege)) {
      return { ok: false, mode: "rejected", message: "University mismatch for this session." };
    }

    if (sessionRow.subject_id) {
      const { data: enrolled } = await supabaseAdmin
        .from("subject_students")
        .select("student_id")
        .eq("subject_id", sessionRow.subject_id)
        .eq("student_id", studentId)
        .maybeSingle();
      if (!enrolled) {
        return { ok: false, mode: "rejected", message: "You are not enrolled in this subject." };
      }
    }

    if (meta.checkin.geofence) {
      if (typeof data.lat !== "number" || typeof data.lng !== "number") {
        return {
          ok: false,
          mode: "rejected",
          message: "Location permission is required to verify classroom proximity.",
        };
      }
      const dist = haversineMeters(
        { lat: data.lat, lng: data.lng },
        { lat: meta.checkin.geofence.lat, lng: meta.checkin.geofence.lng },
      );
      if (dist > meta.checkin.geofence.radiusMeters) {
        return {
          ok: false,
          mode: "rejected",
          message: `Outside classroom geofence (${dist}m away, max ${meta.checkin.geofence.radiusMeters}m).`,
        };
      }
    }

    const elapsedMinutes = (Date.now() - new Date(meta.checkin.startedAt).getTime()) / 60_000;
    const status: "present" | "late" = elapsedMinutes > 15 ? "late" : "present";

    const { error: upsertErr } = await supabaseAdmin
      .from("attendance")
      .upsert(
        { session_id: sessionRow.id, student_id: studentId, status, engagement: 75 },
        { onConflict: "session_id,student_id" },
      );

    if (upsertErr) {
      return { ok: false, mode: "rejected", message: upsertErr.message };
    }

    return {
      ok: true,
      mode: "recorded",
      status,
      message: `Checked in as ${status.toUpperCase()}!`,
    };
  });
