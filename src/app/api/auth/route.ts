import { withAccess } from "@/lib/tenancy/access";
import { NextResponse } from "next/server";
import {
  apiError,
  authRateLimit,
  COOKIE,
  currentUser,
  googleLogin,
  logout,
  readJson,
  sameOrigin,
  sessionResponse,
} from "@/lib/portal/security";
import {
  consumeEmailLink,
  microsoftLogin,
  requestEmailSignIn,
} from "@/lib/portal/clientAuth";

export async function GET(request: Request) {
  try {
    return NextResponse.json(
      {
        user: withAccess(currentUser(request)),
        microsoftClientId: process.env.MICROSOFT_CLIENT_ID || null,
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
    if (body.action === "email-link") {
      await requestEmailSignIn(body.email, body.returnTo);
      return NextResponse.json(
        { ok: true },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    if (body.action === "email-complete") {
      const result = consumeEmailLink(String(body.token || ""));
      return sessionResponse(result.user, { returnTo: result.returnTo });
    }
    const browser =
      request.headers
        .get("cookie")
        ?.split(";")
        .map((v) => v.trim())
        .find((v) => v.startsWith("oia_ms="))
        ?.slice(7) || "";
    const user =
      body.action === "google"
        ? await googleLogin(body.credential)
        : body.action === "microsoft"
          ? await microsoftLogin(body.credential, browser)
          : null;
    if (!user)
      return NextResponse.json(
        { error: "Use Google, Microsoft or an emailed sign-in link." },
        { status: 400 },
      );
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
