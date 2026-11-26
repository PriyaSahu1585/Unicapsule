import { describe, expect, it } from "vitest";
import {
  buildCheckInUrl,
  computeRotatingCode,
  haversineMeters,
  parseSessionMeta,
  serializeSessionMeta,
  verifyRotatingCode,
} from "@/lib/checkin";
import { encodeQrMatrix, gfMul, rsEncode, qrSvgPath } from "@/lib/qr";

describe("rotating check-in & session metadata", () => {
  it("preserves legacy plain-text notes and round-trips structured metadata", () => {
    expect(parseSessionMeta("Bring calculators")).toEqual({ teacherNote: "Bring calculators" });
    const serialized = serializeSessionMeta({
      teacherNote: "Midterm review",
      checkin: {
        secret: "abc123",
        active: true,
        windowSeconds: 30,
        startedAt: "2026-09-10T09:00:00.000Z",
        geofence: { lat: 28.6139, lng: 77.209, radiusMeters: 150 },
      },
    });
    const parsed = parseSessionMeta(serialized);
    expect(parsed.teacherNote).toBe("Midterm review");
    expect(parsed.checkin?.geofence?.radiusMeters).toBe(150);
  });

  it("verifies rotating TOTP codes within +/-1 time window and rejects expired codes", () => {
    const baseMs = 1_700_000_000_000;
    const { code } = computeRotatingCode("sess-1", "secret-xyz", baseMs, 30);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyRotatingCode("sess-1", "secret-xyz", code, baseMs, 30)).toBe(true);
    expect(verifyRotatingCode("sess-1", "secret-xyz", code, baseMs + 30_000, 30)).toBe(true);
    expect(verifyRotatingCode("sess-1", "secret-xyz", code, baseMs + 95_000, 30)).toBe(false);
    expect(verifyRotatingCode("sess-1", "secret-xyz", "12ab56", baseMs, 30)).toBe(false);
  });

  it("computes Haversine geofence distances accurately", () => {
    expect(haversineMeters({ lat: 28.6139, lng: 77.209 }, { lat: 28.6139, lng: 77.209 })).toBe(0);
    const dist = haversineMeters({ lat: 28.6139, lng: 77.209 }, { lat: 28.6148, lng: 77.209 });
    expect(dist).toBeGreaterThan(90);
    expect(dist).toBeLessThan(110);
  });

  it("builds valid student check-in URLs", () => {
    const url = buildCheckInUrl("https://unicapsule.example", "sess-42", "654321");
    expect(url).toBe("https://unicapsule.example/student?checkin=sess-42&code=654321");
  });
});

describe("ISO 18004 QR code & Reed-Solomon encoder", () => {
  it("generates Reed-Solomon codewords divisible by generator roots in GF(256)", () => {
    const data = [0x40, 0xd2, 0x75, 0x47, 0x76, 0x17, 0x32, 0x06, 0x27, 0x26, 0x96, 0xc6, 0xc6, 0x96, 0x70, 0xec];
    const ec = rsEncode(data, 10);
    const codeword = [...data, ...ec];
    // Evaluate codeword polynomial at alpha^0 .. alpha^9 (must be 0 for every root)
    let alpha = 1;
    for (let rootIdx = 0; rootIdx < 10; rootIdx++) {
      let acc = 0;
      for (const coef of codeword) {
        acc = gfMul(acc, alpha) ^ coef;
      }
      expect(acc).toBe(0);
      alpha = gfMul(alpha, 2);
    }
  });

  it("produces square QR matrix with intact finder patterns and SVG path", () => {
    const matrix = encodeQrMatrix("https://unicapsule.test/student?checkin=1&code=123456");
    expect(matrix.length).toBeGreaterThanOrEqual(25);
    expect(matrix[0]?.length).toBe(matrix.length);
    // Top-left finder corners must be dark
    expect(matrix[0]?.[0]).toBe(true);
    expect(matrix[0]?.[6]).toBe(true);
    expect(matrix[6]?.[0]).toBe(true);
    expect(matrix[3]?.[3]).toBe(true);
    const svg = qrSvgPath(matrix);
    expect(svg.viewBox).toContain(`0 0 ${matrix.length + 4}`);
    expect(svg.path.length).toBeGreaterThan(50);
  });
});
