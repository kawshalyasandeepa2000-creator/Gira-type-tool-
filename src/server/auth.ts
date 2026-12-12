import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";
import { jwtVerify, SignJWT } from "jose";
import bcrypt from "bcryptjs";
import { d1, prisma } from "./db";

const SESSION = "velora_session";
const WORKSPACE = "velora_workspace";

function secret() {
  const value = process.env.AUTH_SECRET;
  if (!value || Buffer.byteLength(value) < 32) throw new Error("AUTH_SECRET must contain at least 32 bytes");
  return new TextEncoder().encode(value);
}

export function newToken() {
  const raw = randomBytes(32).toString("base64url");
  return { raw, hash: hashToken(raw) };
}

export function hashToken(raw: string) {
  return createHash("sha256").update(raw).digest("hex");
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export async function rateLimit(key: string, limit = 8, windowMs = 10 * 60 * 1000) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + windowMs);
  const id = hashToken(key);
  const db = d1();
  const result = await db.prepare(`INSERT INTO AuthThrottle (id, hits, expiresAt)
    VALUES (?1, 1, ?2)
    ON CONFLICT(id) DO UPDATE SET
      hits = CASE WHEN julianday(expiresAt) <= julianday(?3) THEN 1 ELSE min(hits + 1, ?4) END,
      expiresAt = CASE WHEN julianday(expiresAt) <= julianday(?3) THEN excluded.expiresAt ELSE expiresAt END
    RETURNING hits`).bind(id, expiresAt.toISOString(), now.toISOString(), limit + 1).first<{hits: number}>();
  if (Math.random() < 0.01) await db.prepare("DELETE FROM AuthThrottle WHERE julianday(expiresAt) < julianday(?)").bind(now.toISOString()).run();
  return result !== null && result.hits <= limit;
}

export async function createSession(userId: string, userAgent?: string | null) {
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  const signingKey = secret();
  const session = await prisma.session.create({
    data: { userId, expiresAt, userAgent: userAgent ?? undefined },
  });
  const token = await new SignJWT({ sid: session.id, uid: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("14d")
    .sign(signingKey);
  const jar = await cookies();
  jar.set(SESSION, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSession() {
  const jar = await cookies();
  const token = jar.get(SESSION)?.value;
  if (token) {
    try {
      const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
      if (typeof payload.sid === "string") {
        await prisma.session.deleteMany({ where: { id: payload.sid } });
      }
    } catch {
      /* expired cookies still need to be cleared */
    }
  }
  jar.delete(SESSION);
  jar.delete(WORKSPACE);
}

export async function getCurrentUser() {
  const jar = await cookies();
  const token = jar.get(SESSION)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (typeof payload.sid !== "string" || typeof payload.uid !== "string") return null;
    const session = await prisma.session.findUnique({
      where: { id: payload.sid },
      include: { user: true },
    });
    if (!session || session.userId !== payload.uid || session.expiresAt <= new Date() || !session.user.active) return null;
    return session.user;
  } catch {
    return null;
  }
}

export async function getWorkspaceId() {
  const jar = await cookies();
  return jar.get(WORKSPACE)?.value ?? null;
}

export async function setWorkspaceId(id: string) {
  const jar = await cookies();
  jar.set(WORKSPACE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}
