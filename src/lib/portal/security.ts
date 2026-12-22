import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { OAuth2Client, type TokenPayload } from "google-auth-library";
import { NextResponse } from "next/server";
import { withAccess } from "../tenancy/access";
import { database, transaction } from "./db";
import type { PortalUser } from "./types";

export class PortalError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const COOKIE = "oia_session";
export const SESSION_SECONDS = 60 * 60 * 24 * 7;
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const token = () => randomBytes(32).toString("base64url");
const scryptAsync = promisify(scrypt);
export const ndiDomains = () =>
  (process.env.NDI_EMAIL_DOMAINS || "new-digital-intelligence.com")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
export const isNdiEmail = (email: string) =>
  ndiDomains().includes(email.toLowerCase().split("@")[1]);

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: "analyst" | "client";
  active: number;
  google_sub: string | null;
  password_hash: string | null;
}
export function publicUser(row: UserRow): PortalUser {
  return {
    id: row.id,
    email: row.email.endsWith("@identity.invalid")
      ? "Microsoft account"
      : row.email,
    name: row.name,
    role: row.role,
    active: !!row.active,
  };
}
export function findUser(email: string): UserRow | undefined {
  return database()
    .prepare("SELECT * FROM users WHERE email = ?")
    .get(email.trim().toLowerCase()) as unknown as UserRow | undefined;
}
export function userById(id: string): UserRow | undefined {
  return database()
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(id) as unknown as UserRow | undefined;
}

export function sessionToken(request: Request) {
  return (
    request.headers
      .get("cookie")
      ?.split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${COOKIE}=`))
      ?.slice(COOKIE.length + 1) || ""
  );
}
export function currentUser(request: Request): PortalUser | null {
  const value = sessionToken(request);
  if (!value) return null;
  const row = database()
    .prepare(
      "SELECT u.* FROM users u JOIN sessions s ON s.user_id = u.id WHERE s.hash = ? AND s.expires > ? AND u.active = 1",
    )
    .get(hash(value), Date.now()) as unknown as UserRow | undefined;
  return row ? publicUser(row) : null;
}
export function requireUser(request: Request, analyst = false): PortalUser {
  const user = currentUser(request);
  if (!user) throw new PortalError(401, "Please sign in to continue.");
  if (analyst && user.role !== "analyst")
    throw new PortalError(403, "NDI Sales Analyst access is required.");
  return user;
}
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const expected = process.env.APP_ORIGIN || new URL(request.url).origin;
  if (
    origin !== expected ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    throw new PortalError(
      403,
      "Please submit this request from the assessment app.",
    );
}
export async function readJson(
  request: Request,
  limit = 1_600_000,
): Promise<Record<string, unknown>> {
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    throw new PortalError(415, "JSON is required.");
  const reader = request.body?.getReader();
  if (!reader) throw new PortalError(400, "A request body is required.");
  let size = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new PortalError(413, "The upload is too large.");
    }
    chunks.push(value);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new Error();
    return body;
  } catch {
    throw new PortalError(400, "Invalid JSON.");
  }
}
export function rateLimit(key: string, maximum = 20, windowMs = 900_000) {
  const allowed = transaction(() => {
    const db = database();
    db.prepare("DELETE FROM rate_limits WHERE expires <= ?").run(Date.now());
    db.prepare(
      "INSERT INTO rate_limits(key,hits,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET hits=hits+1",
    ).run(hash(key), Date.now() + windowMs);
    const row = db
      .prepare("SELECT hits FROM rate_limits WHERE key=?")
      .get(hash(key)) as { hits: number };
    // Commit the attempt, including denied attempts.
    if (row.hits > maximum) return false;
    return true;
  });
  if (!allowed)
    throw new PortalError(429, "Too many attempts. Please try again later.");
}
export function authRateLimit(request: Request, identifier: string) {
  const ip =
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0] ||
    "local";
  rateLimit(`auth-ip:${ip}`, 60);
  rateLimit(`auth-account:${identifier.toLowerCase()}`, 15);
}
export function newSession(user: PortalUser) {
  const value = token();
  const db = database();
  db.prepare("DELETE FROM sessions WHERE expires <= ?").run(Date.now());
  db.prepare("INSERT INTO sessions VALUES (?,?,?)").run(
    hash(value),
    user.id,
    Date.now() + SESSION_SECONDS * 1000,
  );
  return value;
}
export function sessionResponse(
  user: PortalUser,
  extra: Record<string, unknown> = {},
) {
  const response = NextResponse.json(
    { ...extra, user: withAccess(user) },
    { headers: { "Cache-Control": "no-store" } },
  );
  response.cookies.set(COOKIE, newSession(user), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  return response;
}
export function logout(request: Request) {
  database()
    .prepare("DELETE FROM sessions WHERE hash=?")
    .run(hash(sessionToken(request)));
}
export function inviteUser(userId: string) {
  const value = token();
  transaction(() => {
    database()
      .prepare("DELETE FROM invitations WHERE user_id=? OR expires <= ?")
      .run(userId, Date.now());
    database()
      .prepare("INSERT INTO invitations VALUES(?,?,?)")
      .run(hash(value), userId, Date.now() + 7 * 86400_000);
  });
  return value;
}
export async function passwordHash(password: unknown) {
  if (
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128
  )
    throw new PortalError(400, "Choose a password with 12–128 characters.");
  const salt = randomBytes(16).toString("hex");
  const key = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${key.toString("hex")}`;
}
export async function passwordLogin(email: string, password: unknown) {
  const row = findUser(email);
  if (typeof password !== "string" || password.length > 128)
    throw new PortalError(401, "Email or password is incorrect.");
  const [salt, expected] = (
    row?.password_hash || `${"0".repeat(32)}:${"0".repeat(128)}`
  ).split(":");
  const key = (await scryptAsync(password, salt, 64)) as Buffer;
  if (!timingSafeEqual(key, Buffer.from(expected, "hex")) || !row?.active)
    throw new PortalError(401, "Email or password is incorrect.");
  return publicUser(row);
}
export async function activate(value: string, password: unknown) {
  const passwordValue = await passwordHash(password);
  return transaction(() => {
    const db = database();
    const invitation = db
      .prepare("SELECT user_id FROM invitations WHERE hash=? AND expires>?")
      .get(hash(value), Date.now()) as { user_id: string } | undefined;
    const user = invitation && userById(invitation.user_id);
    if (!user?.active)
      throw new PortalError(
        400,
        "This activation link is invalid or expired. Ask your analyst for a new one.",
      );
    db.prepare("UPDATE users SET password_hash=? WHERE id=?").run(
      passwordValue,
      user.id,
    );
    db.prepare("DELETE FROM invitations WHERE user_id=?").run(user.id);
    db.prepare("DELETE FROM sessions WHERE user_id=?").run(user.id);
    return publicUser(user);
  });
}

// Only verified Workspace membership can automatically create an NDI analyst account.
// External clients can register with an authoritative Google email identity.
export function acceptGoogleIdentity(payload: TokenPayload): PortalUser {
  const email = payload.email?.toLowerCase();
  if (!email || !payload.email_verified || !payload.sub)
    throw new PortalError(401, "Google could not verify this email address.");
  return transaction(() => {
    const db = database();
    const linked = db
      .prepare("SELECT * FROM users WHERE google_sub=?")
      .get(payload.sub) as unknown as UserRow | undefined;
    if (linked && linked.email !== email)
      throw new PortalError(
        403,
        "Your Google email has changed. Ask your administrator to review your account before signing in.",
      );
    let user = linked || findUser(email);
    const ndi =
      isNdiEmail(email) &&
      !!payload.hd &&
      ndiDomains().includes(payload.hd.toLowerCase());
    if (isNdiEmail(email) && !ndi)
      throw new PortalError(
        403,
        "Use your verified NDI Google Workspace account.",
      );
    if (!payload.hd && !email.endsWith("@gmail.com"))
      throw new PortalError(
        403,
        "Use an emailed sign-in link to verify this email address.",
      );
    if (!user) {
      const id = randomUUID();
      db.prepare(
        "INSERT INTO users(id,email,name,role,google_sub) VALUES(?,?,?,?,?)",
      ).run(
        id,
        email,
        payload.name || email,
        ndi ? "analyst" : "client",
        payload.sub,
      );
      user = userById(id);
    }
    if (!user?.active)
      throw new PortalError(
        403,
        "This account is disabled. Contact your NDI analyst.",
      );
    if (user.role === "analyst" && !ndi)
      throw new PortalError(
        403,
        "Use your verified NDI Google Workspace account.",
      );
    if (user.google_sub && user.google_sub !== payload.sub)
      throw new PortalError(
        403,
        "This account is linked to a different Google identity.",
      );
    if (!user.google_sub && !payload.hd && !email.endsWith("@gmail.com"))
      throw new PortalError(
        403,
        "Please use your invitation to set a password for this email address.",
      );
    if (!user.google_sub)
      db.prepare("UPDATE users SET google_sub=? WHERE id=?").run(
        payload.sub,
        user.id,
      );
    return publicUser(user);
  });
}
export async function googleLogin(credential: unknown) {
  if (typeof credential !== "string" || credential.length > 20_000)
    throw new PortalError(400, "A Google credential is required.");
  const audience =
    process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  if (!audience)
    throw new PortalError(503, "Google sign-in is not configured.");
  let payload: TokenPayload | undefined;
  try {
    payload = (
      await new OAuth2Client().verifyIdToken({ idToken: credential, audience })
    ).getPayload();
  } catch {
    throw new PortalError(
      401,
      "Google sign-in could not be verified. Please try again.",
    );
  }
  if (!payload) throw new PortalError(401, "Invalid Google credential.");
  return acceptGoogleIdentity(payload);
}
export function apiError(error: unknown) {
  if (error instanceof PortalError)
    return NextResponse.json(
      { error: error.message },
      { status: error.status, headers: { "Cache-Control": "no-store" } },
    );
  console.error(
    "Portal request failed",
    error instanceof Error ? error.message : "Unknown error",
  );
  return NextResponse.json(
    { error: "The request could not be completed. Please try again." },
    { status: 500 },
  );
}
