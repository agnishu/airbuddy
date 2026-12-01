/**
 * Every call to an outside service (SMS, maps, flights, bot check) goes through here. In the end-to-end
 * tests, E2E_MOCK_URL points them at a local stand-in (e2e/mock-server.ts) so tests never spend money or
 * depend on someone else's servers. It is ignored on Vercel, so the live site always calls the real services.
 */
export function externalUrl(url: string | URL, env: Record<string, string | undefined> = process.env): string {
  const mock = env.E2E_MOCK_URL;
  if (!mock || env.VERCEL) return String(url);
  const u = new URL(url);
  return `${mock.replace(/\/$/, "")}/${u.hostname}${u.pathname}${u.search}`;
}
