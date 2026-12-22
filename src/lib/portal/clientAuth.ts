import { randomBytes, randomUUID } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { database, transaction } from "./db";
import {
  findUser,
  hash,
  isNdiEmail,
  PortalError,
  publicUser,
  userById,
} from "./security";
import { gmailConfigured, sendGmail } from "../gmail";

export function safeReturnTo(value: unknown): string {
  if (typeof value !== "string") return "/";
  if (
    /^\/\?view=(?:cases|partners|roles|tool|clients|create)&workspace=(?:ndi|nsc-global|[a-f0-9-]{36})(?:&(?:case|client)=[a-f0-9-]{36})?$/.test(
      value,
    ) ||
    /^\/\?view=models&workspace=(?:ndi|nsc-global|[a-f0-9-]{36})(?:&(?:start=(?:create|upload)|model=[a-f0-9-]{36}(?:&edit=1)?))?$/.test(value) ||
    /^\/\?caseLink=[\w-]{43}$/.test(value) ||
    /^\/\?share=[\w-]{43}$/.test(value) ||
    /^\/\?assessment=[a-f0-9-]{36}$/.test(value)
  )
    return value;
  return "/";
}
export function issueEmailLink(email: string, returnTo: string) {
  const token = randomBytes(32).toString("base64url");
  transaction(() => {
    database()
      .prepare("DELETE FROM email_signins WHERE email=? OR expires<=?")
      .run(email, Date.now());
    database()
      .prepare("INSERT INTO email_signins VALUES(?,?,?,?)")
      .run(
        hash(token),
        email,
        safeReturnTo(returnTo),
        Date.now() + 15 * 60_000,
      );
  });
  return token;
}
export async function requestEmailSignIn(
  emailValue: unknown,
  returnTo: unknown,
) {
  const email = String(emailValue || "")
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    throw new PortalError(400, "Enter a valid email address.");
  if (isNdiEmail(email) || findUser(email)?.role === "analyst")
    throw new PortalError(
      400,
      "NDI colleagues sign in with their NDI Google Workspace account.",
    );
  if (!gmailConfigured())
    throw new PortalError(503, "Email sign-in is temporarily unavailable.");
  const existing = findUser(email);
  if (existing && !existing.active) return;
  const token = issueEmailLink(email, safeReturnTo(returnTo));
  const origin = process.env.APP_ORIGIN;
  if (!origin)
    throw new PortalError(503, "Email sign-in is temporarily unavailable.");
  const link = `${origin}/auth/email#token=${token}`;
  try {
    await sendGmail({
      to: email,
      subject: "Your NDI assessment sign-in link",
      html: `<p>Sign in to continue to Business Case.</p><p><a href="${link}">Sign in to your assessment</a></p><p>This link works once and expires in 15 minutes. Your client account is created automatically if you are new.</p><p>If you did not request this link, you can ignore this email.</p>`,
    });
  } catch {
    database()
      .prepare("DELETE FROM email_signins WHERE hash=?")
      .run(hash(token));
    throw new PortalError(
      503,
      "We could not send the sign-in email. Please try again shortly.",
    );
  }
}
export function consumeEmailLink(token: string) {
  return transaction(() => {
    const row = database()
      .prepare("SELECT * FROM email_signins WHERE hash=? AND expires>?")
      .get(hash(token), Date.now()) as
      { email: string; return_to: string } | undefined;
    if (!row)
      throw new PortalError(
        400,
        "This sign-in link is invalid or expired. Request a new link.",
      );
    let user = findUser(row.email);
    if (isNdiEmail(row.email) || user?.role === "analyst")
      throw new PortalError(403, "Use your NDI Google Workspace account.");
    if (!user) {
      const id = randomUUID();
      database()
        .prepare("INSERT INTO users(id,email,name,role) VALUES(?,?,?,'client')")
        .run(id, row.email, row.email);
      user = userById(id);
    }
    if (!user?.active)
      throw new PortalError(
        403,
        "This account is disabled. Contact your analyst.",
      );
    database()
      .prepare("DELETE FROM email_signins WHERE hash=?")
      .run(hash(token));
    return { user: publicUser(user), returnTo: safeReturnTo(row.return_to) };
  });
}

export function issueMicrosoftChallenge() {
  const browser = randomBytes(32).toString("base64url");
  const nonce = randomBytes(32).toString("base64url");
  transaction(() => {
    database()
      .prepare("DELETE FROM oauth_states WHERE expires<=?")
      .run(Date.now());
    database()
      .prepare("INSERT INTO oauth_states VALUES(?,?,?,?,?,?)")
      .run(
        hash(browser),
        hash(browser),
        "",
        nonce,
        "/",
        Date.now() + 15 * 60_000,
      );
  });
  return { browser, nonce };
}
const keys = createRemoteJWKSet(
  new URL("https://login.microsoftonline.com/common/discovery/v2.0/keys"),
);
export async function verifyMicrosoftToken(credential: string, nonce: string) {
  const audience = process.env.MICROSOFT_CLIENT_ID;
  if (!audience)
    throw new PortalError(503, "Microsoft sign-in is not configured.");
  try {
    const { payload } = await jwtVerify(credential, keys, {
      audience,
      algorithms: ["RS256"],
      requiredClaims: ["iss", "sub", "exp", "iat", "nonce", "tid", "oid"],
    });
    assertMicrosoftClaims(payload, nonce);
    return payload;
  } catch {
    throw new PortalError(
      401,
      "Microsoft sign-in could not be verified. Please try again.",
    );
  }
}
export function assertMicrosoftClaims(payload: JWTPayload, nonce: string) {
  if (
    typeof payload.tid !== "string" ||
    !/^[a-f0-9-]{36}$/i.test(payload.tid) ||
    typeof payload.oid !== "string" ||
    !/^[a-f0-9-]{36}$/i.test(payload.oid) ||
    payload.iss !== `https://login.microsoftonline.com/${payload.tid}/v2.0` ||
    payload.nonce !== nonce
  )
    throw new PortalError(401, "Invalid Microsoft identity.");
}
export function acceptMicrosoftIdentity(payload: JWTPayload) {
  // Never link accounts or grant NDI access using Microsoft's mutable email claim.
  const subject = `${payload.tid}:${payload.oid}`;
  return transaction(() => {
    const linked = database()
      .prepare("SELECT user_id FROM microsoft_identities WHERE subject=?")
      .get(subject) as { user_id: string } | undefined;
    let user = linked && userById(linked.user_id);
    if (!user) {
      const id = randomUUID();
      database()
        .prepare("INSERT INTO users(id,email,name,role) VALUES(?,?,?,'client')")
        .run(
          id,
          `microsoft-${hash(subject)}@identity.invalid`,
          String(payload.name || "Microsoft client").slice(0, 200),
        );
      database()
        .prepare("INSERT INTO microsoft_identities VALUES(?,?)")
        .run(subject, id);
      user = userById(id);
    }
    if (!user?.active || user.role !== "client")
      throw new PortalError(
        403,
        "This account is disabled. Contact your analyst.",
      );
    return publicUser(user);
  });
}
export async function microsoftLogin(credential: unknown, browser: string) {
  if (typeof credential !== "string" || credential.length > 20_000 || !browser)
    throw new PortalError(401, "Start Microsoft sign-in again.");
  const challenge = database()
    .prepare("SELECT nonce FROM oauth_states WHERE hash=? AND expires>?")
    .get(hash(browser), Date.now()) as { nonce: string } | undefined;
  if (!challenge) throw new PortalError(401, "Start Microsoft sign-in again.");
  const payload = await verifyMicrosoftToken(credential, challenge.nonce);
  const deleted = database()
    .prepare("DELETE FROM oauth_states WHERE hash=? AND expires>?")
    .run(hash(browser), Date.now());
  if (!deleted.changes)
    throw new PortalError(401, "Start Microsoft sign-in again.");
  return acceptMicrosoftIdentity(payload);
}
