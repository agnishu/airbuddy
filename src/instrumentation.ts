import type { Instrumentation } from "next";

/**
 * Any crash on the server (a page, an API route, a form action) is saved for the admin
 * dashboard as well as the Vercel logs. Only the path is kept, never the query string or headers.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logError } = await import("@/lib/errorLog");
  const message = err instanceof Error ? err.message : String(err);
  const digest = typeof err === "object" && err !== null && "digest" in err ? ` (digest ${String(err.digest)})` : "";
  const path = request.path.split("?")[0];
  await logError(`[crash] ${request.method} ${path} (${context.routeType}): ${message}${digest}`);
};
