import {
  admin,
  audit,
  ownerEmail,
  ndiClientCondition,
} from "@/lib/tenancy/access";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { database, transaction } from "@/lib/portal/db";
import {
  apiError,
  findUser,
  isNdiEmail,
  PortalError,
  publicUser,
  readJson,
  requireUser,
  sameOrigin,
  userById,
} from "@/lib/portal/security";

export async function GET(request: Request) {
  try {
    const actor = requireUser(request, true);
    const workspace = new URL(request.url).searchParams.get("workspace");
    if (workspace !== null && workspace !== "ndi")
      throw new PortalError(
        403,
        "Use Workspace administration to assign client users.",
      );
    const users = database()
      .prepare(
        admin(actor) && workspace === null
          ? "SELECT * FROM users ORDER BY name"
          : `SELECT * FROM users u WHERE ${ndiClientCondition} ORDER BY name`,
      )
      .all()
      .map((row: unknown) =>
        publicUser(row as NonNullable<ReturnType<typeof userById>>),
      );
    return NextResponse.json(
      { users },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const body = await readJson(request, 4000);
    const actor = requireUser(request, true);
    if (!admin(actor))
      throw new PortalError(403, "NDI Admin access is required.");
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    const name = String(body.name || "").trim();
    const role = body.role === "analyst" ? "analyst" : "client";
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      !name ||
      name.length > 200
    )
      throw new PortalError(400, "Enter a name and a valid email address.");
    if (role === "analyst" && !isNdiEmail(email))
      throw new PortalError(
        400,
        "The analyst role requires an NDI email address.",
      );
    if (findUser(email))
      throw new PortalError(
        409,
        "This account already exists. The client can request an emailed sign-in link.",
      );
    const id = randomUUID();
    database()
      .prepare("INSERT INTO users(id,email,name,role) VALUES(?,?,?,?)")
      .run(id, email, name, role);
    audit(
      "ndi",
      actor,
      role === "client" ? "Created client account" : "Created analyst",
      email,
    );
    return NextResponse.json({
      user: publicUser(userById(id)!),
    });
  } catch (error) {
    return apiError(error);
  }
}
export async function PATCH(request: Request) {
  try {
    sameOrigin(request);
    const body = await readJson(request, 4000);
    const actor = requireUser(request, true);
    if (!admin(actor))
      throw new PortalError(403, "NDI Admin access is required.");
    const user = userById(String(body.id || ""));
    if (!user) throw new PortalError(404, "Account not found.");
    const role = body.role === undefined ? user.role : body.role;
    const active = body.active === undefined ? !!user.active : body.active;
    if (
      !["analyst", "client"].includes(String(role)) ||
      typeof active !== "boolean"
    )
      throw new PortalError(400, "Invalid role or account status.");
    if (role === "analyst" && !isNdiEmail(user.email))
      throw new PortalError(
        400,
        "The analyst role requires an NDI email address.",
      );
    if (actor.id === user.id && (!active || role !== "analyst"))
      throw new PortalError(
        400,
        "Another analyst must change your own access.",
      );
    if (user.email === ownerEmail() && (!active || role !== "analyst"))
      throw new PortalError(400, "The primary NDI Admin must remain active.");
    transaction(() => {
      if (role !== "analyst" || !active)
        database()
          .prepare(
            "DELETE FROM workspace_roles WHERE email=? AND role='ndi-admin'",
          )
          .run(user.email);
      audit(
        "ndi",
        actor,
        "Account " + role + (active ? " active" : " disabled"),
        user.email,
      );
      database()
        .prepare("UPDATE users SET role=?,active=? WHERE id=?")
        .run(String(role), active ? 1 : 0, user.id);
      database().prepare("DELETE FROM sessions WHERE user_id=?").run(user.id);
      database()
        .prepare("DELETE FROM invitations WHERE user_id=?")
        .run(user.id);
    });
    return NextResponse.json({ user: publicUser(userById(user.id)!) });
  } catch (error) {
    return apiError(error);
  }
}
