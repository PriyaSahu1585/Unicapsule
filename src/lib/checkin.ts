// Rotating TOTP-style classroom check-in tokens, Haversine geofencing,
// and structured session metadata codec stored in class_sessions.notes.

export type GeofenceConfig = {
  lat: number;
  lng: number;
  radiusMeters: number;
};

export type CheckInConfig = {
  secret: string;
  active: boolean;
  windowSeconds: number;
  startedAt: string;
  geofence?: GeofenceConfig | null;
};

export type SessionMeta = {
  teacherNote: string;
  checkin?: CheckInConfig | undefined;
  topicSummary?: string | undefined;
};

const META_PREFIX = "__UNICAPSULE_META__:";
const LEGACY_META_PREFIX = "__ATTENDIQ_META__:";

export function parseSessionMeta(notes: string | null | undefined): SessionMeta {
  if (!notes) return { teacherNote: "" };
  const activePrefix = notes.startsWith(META_PREFIX)
    ? META_PREFIX
    : notes.startsWith(LEGACY_META_PREFIX)
      ? LEGACY_META_PREFIX
      : null;
  if (!activePrefix) return { teacherNote: notes };
  try {
    const parsed = JSON.parse(notes.slice(activePrefix.length)) as Partial<SessionMeta>;
    return {
      teacherNote: typeof parsed.teacherNote === "string" ? parsed.teacherNote : "",
      checkin: parsed.checkin,
      topicSummary: typeof parsed.topicSummary === "string" ? parsed.topicSummary : undefined,
    };
  } catch {
    return { teacherNote: notes };
  }
}

export function serializeSessionMeta(meta: SessionMeta): string {
  return `${META_PREFIX}${JSON.stringify(meta)}`;
}

export function generateCheckInSecret(): string {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** Deterministic 32-bit FNV-1a mixer with avalanche for synchronous TOTP token generation. */
function hashTokenInput(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Derives a 6-digit rotating code for a given session secret and timestamp. */
export function computeRotatingCode(
  sessionId: string,
  secret: string,
  nowMs = Date.now(),
  windowSeconds = 30,
): { code: string; counter: number; secondsRemaining: number } {
  const stepMs = Math.max(10, windowSeconds) * 1000;
  const counter = Math.floor(nowMs / stepMs);
  const secondsRemaining = Math.ceil((stepMs - (nowMs % stepMs)) / 1000);
  const raw = hashTokenInput(`${sessionId}:${secret}:${counter}`);
  const code = String(raw % 1_000_000).padStart(6, "0");
  return { code, counter, secondsRemaining };
}

/** Verifies a 6-digit rotating code allowing +/-1 time-step drift for clock skew. */
export function verifyRotatingCode(
  sessionId: string,
  secret: string,
  submittedCode: string,
  nowMs = Date.now(),
  windowSeconds = 30,
): boolean {
  const clean = submittedCode.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  const stepMs = Math.max(10, windowSeconds) * 1000;
  for (const offset of [0, -1, 1]) {
    const { code } = computeRotatingCode(sessionId, secret, nowMs + offset * stepMs, windowSeconds);
    if (code === clean) return true;
  }
  return false;
}

/** Haversine distance in meters between two WGS84 coordinates. */
export function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return Math.round(2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

export function buildCheckInUrl(origin: string, sessionId: string, code: string): string {
  const url = new URL("/student", origin);
  url.searchParams.set("checkin", sessionId);
  url.searchParams.set("code", code);
  return url.toString();
}
