import type { DatabaseSync } from "node:sqlite";
import { nscTool } from "./nscSeed";
import { starter } from "./types";

// Additive migration. Original NDI assessments, identities and links stay intact.
export function setupWorkspaces(db: DatabaseSync) {
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(`
 CREATE TABLE IF NOT EXISTS workspaces(
 id TEXT PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE NOT NULL, active INTEGER NOT NULL DEFAULT 1,
 revision INTEGER NOT NULL DEFAULT 1, tool TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS organisations(
 id TEXT PRIMARY KEY, workspace TEXT NOT NULL REFERENCES workspaces(id),
 name TEXT COLLATE NOCASE NOT NULL, active INTEGER NOT NULL DEFAULT 1, UNIQUE(workspace,name), UNIQUE(workspace,id));
 CREATE TABLE IF NOT EXISTS workspace_roles(
 workspace TEXT NOT NULL REFERENCES workspaces(id), email TEXT NOT NULL, client TEXT NOT NULL,
 role TEXT NOT NULL CHECK(
 (role='ndi-admin' AND workspace='ndi' AND client='') OR
 (role='client-admin' AND workspace!='ndi' AND client='') OR
 (role='client-user' AND client!='')),
 PRIMARY KEY(workspace,email,client));
 CREATE INDEX IF NOT EXISTS memberships_by_email ON workspace_roles(email);
 CREATE TABLE IF NOT EXISTS workspace_cases(
 id TEXT PRIMARY KEY, workspace TEXT NOT NULL, client TEXT NOT NULL,
 title TEXT NOT NULL, version INTEGER NOT NULL, revision INTEGER NOT NULL, tool TEXT NOT NULL,
 token TEXT UNIQUE, updated TEXT NOT NULL, FOREIGN KEY(workspace,client) REFERENCES organisations(workspace,id));
 CREATE INDEX IF NOT EXISTS cases_by_client ON workspace_cases(workspace,client);
 CREATE TABLE IF NOT EXISTS workspace_audit(
 id INTEGER PRIMARY KEY,workspace TEXT NOT NULL REFERENCES workspaces(id), actor TEXT NOT NULL,
 action TEXT NOT NULL,target TEXT NOT NULL,at TEXT NOT NULL);
 `);
    const insert = db.prepare(
      "INSERT INTO workspaces(id,name,tool) VALUES (?,?,?) ON CONFLICT(id) DO NOTHING",
    );
    insert.run("ndi", "NDI", JSON.stringify(starter()));
    const added = insert.run(
      "nsc-global",
      "NSC Global",
      JSON.stringify(nscTool()),
    );
    db.exec("COMMIT");
    if (added.changes)
      console.info(
        "Workspace setup complete. Field service calculator v1 installed.",
      );
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
