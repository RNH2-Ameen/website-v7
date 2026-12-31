import { env } from "cloudflare:workers";
import { createQuizmasterCookie, verifyQuizmasterPassword } from "../../../../lib/quizmaster-auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) {
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  }
  if (!env.QUIZMASTER_PASSWORD || !env.QUIZMASTER_SESSION_SECRET) {
    return Response.json({ error: "Quizmaster login is not configured yet. Ask the site administrator to add the two Worker secrets." }, { status: 503 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Enter your quizmaster password." }, { status: 400 });
  }
  const password = body && typeof body === "object" ? (body as { password?: unknown }).password : undefined;
  if (!await verifyQuizmasterPassword(password, env.QUIZMASTER_PASSWORD)) {
    return Response.json({ error: "Incorrect password." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json(
    { ok: true },
    {
      headers: {
        "Cache-Control": "no-store",
        "Set-Cookie": await createQuizmasterCookie(env.QUIZMASTER_SESSION_SECRET),
      },
    },
  );
}
