import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { database, transaction } from "@/lib/portal/db";
import {
  apiError,
  findUser,
  inviteUser,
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
    requireUser(request, true);
    const users = database()
      .prepare("SELECT * FROM users ORDER BY name")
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
    requireUser(request, true);
    const body = await readJson(request, 4000);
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
        "This account already exists. Use its activation link action if needed.",
      );
    const id = randomUUID();
    database()
      .prepare("INSERT INTO users(id,email,name,role) VALUES(?,?,?,?)")
      .run(id, email, name, role);
    return NextResponse.json({
      user: publicUser(userById(id)!),
      activationToken: inviteUser(id),
    });
  } catch (error) {
    return apiError(error);
  }
}
export async function PATCH(request: Request) {
  try {
    sameOrigin(request);
    const actor = requireUser(request, true);
    const body = await readJson(request, 4000);
    const user = userById(String(body.id || ""));
    if (!user) throw new PortalError(404, "Account not found.");
    if (body.action === "invite") {
      if (!user.active)
        throw new PortalError(
          400,
          "Enable this account before creating an activation link.",
        );
      return NextResponse.json({ activationToken: inviteUser(user.id) });
    }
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
    transaction(() => {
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
