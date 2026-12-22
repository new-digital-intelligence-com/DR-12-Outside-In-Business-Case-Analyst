import { setupWorkspaces } from "../tenancy/schema";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";

// SQLite transactions protect simultaneous saves; the Railway volume keeps them across releases.
const databases = ((
  globalThis as unknown as { portalDatabases?: Map<string, DatabaseSync> }
).portalDatabases ??= new Map());
export function database(): DatabaseSync {
  const dir =
    process.env.PORTAL_DATA_DIR ||
    process.env.RAILWAY_VOLUME_MOUNT_PATH ||
    path.join(process.cwd(), ".data");
  if (
    process.env.RAILWAY_ENVIRONMENT_ID &&
    !process.env.PORTAL_DATA_DIR &&
    !process.env.RAILWAY_VOLUME_MOUNT_PATH
  ) {
    throw new Error(
      "Persistent assessment storage is not configured. Attach a Railway volume before using accounts.",
    );
  }
  const filename = path.join(dir, "assessments.sqlite");
  let db = databases.get(filename);
  if (db) return db;
  mkdirSync(dir, { recursive: true });
  db = new DatabaseSync(filename);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('analyst','client')), active INTEGER NOT NULL DEFAULT 1, google_sub TEXT UNIQUE, password_hash TEXT);
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS invitations (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS assessments (id TEXT PRIMARY KEY, data TEXT NOT NULL, baseline TEXT, client_id TEXT REFERENCES users(id), logo TEXT, status TEXT NOT NULL DEFAULT 'draft', version INTEGER NOT NULL DEFAULT 1, created_by TEXT NOT NULL REFERENCES users(id), updated_by TEXT NOT NULL REFERENCES users(id), updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS revisions (assessment_id TEXT NOT NULL REFERENCES assessments(id), version INTEGER NOT NULL, data TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, PRIMARY KEY(assessment_id, version));
    CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS share_links (token TEXT PRIMARY KEY, assessment_id TEXT UNIQUE NOT NULL REFERENCES assessments(id));
    CREATE TABLE IF NOT EXISTS client_settings (assessment_id TEXT NOT NULL, user_id TEXT NOT NULL, data TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(assessment_id,user_id));
    CREATE TABLE IF NOT EXISTS email_signins (hash TEXT PRIMARY KEY, email TEXT NOT NULL, return_to TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_states (hash TEXT PRIMARY KEY, browser_hash TEXT NOT NULL, verifier TEXT NOT NULL, nonce TEXT NOT NULL, return_to TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS microsoft_identities (subject TEXT PRIMARY KEY, user_id TEXT UNIQUE NOT NULL REFERENCES users(id));
    CREATE TABLE IF NOT EXISTS business_models (
      id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id),
      version INTEGER NOT NULL, updated_at TEXT NOT NULL,
      source TEXT NOT NULL, active TEXT, draft TEXT, CHECK(active IS NOT NULL OR draft IS NOT NULL)
    );
    CREATE INDEX IF NOT EXISTS models_by_owner ON business_models(owner_id, updated_at DESC);
  `);
  setupWorkspaces(db);
  databases.set(filename, db);
  return db;
}

export function transaction<T>(work: () => T): T {
  const db = database();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
