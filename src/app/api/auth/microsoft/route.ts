import { NextResponse } from "next/server";
import { issueMicrosoftChallenge } from "@/lib/portal/clientAuth";
import {
  apiError,
  rateLimit,
  PortalError,
  sameOrigin,
} from "@/lib/portal/security";
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    rateLimit(
      `microsoft-start:${request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown"}`,
      30,
    );
    if (!process.env.MICROSOFT_CLIENT_ID)
      throw new PortalError(503, "Microsoft sign-in is not configured.");
    const challenge = issueMicrosoftChallenge();
    const response = NextResponse.json(
      { nonce: challenge.nonce },
      { headers: { "Cache-Control": "no-store" } },
    );
    response.cookies.set("oia_ms", challenge.browser, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 900,
    });
    return response;
  } catch (error) {
    return apiError(error);
  }
}
