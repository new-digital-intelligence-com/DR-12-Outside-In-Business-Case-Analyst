import { NextResponse } from "next/server";
import {
  activate,
  apiError,
  authRateLimit,
  COOKIE,
  currentUser,
  googleLogin,
  logout,
  passwordLogin,
  readJson,
  sameOrigin,
  sessionResponse,
} from "@/lib/portal/security";

export async function GET(request: Request) {
  try {
    return NextResponse.json(
      {
        user: currentUser(request),
        googleClientId:
          process.env.GOOGLE_CLIENT_ID ||
          process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
          null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const body = await readJson(request, 30_000);
    authRateLimit(
      request,
      String(body.email || body.token || body.credential || "invalid"),
    );
    const user =
      body.action === "google"
        ? await googleLogin(body.credential)
        : body.action === "activate"
          ? await activate(String(body.token || ""), body.password)
          : await passwordLogin(String(body.email || ""), body.password);
    return sessionResponse(user);
  } catch (error) {
    return apiError(error);
  }
}
export async function DELETE(request: Request) {
  try {
    sameOrigin(request);
    logout(request);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(COOKIE, "", { path: "/", maxAge: 0 });
    return response;
  } catch (error) {
    return apiError(error);
  }
}
