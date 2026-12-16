export type Handler = (url: string, init?: RequestInit) => Response | object | Promise<Response | object>;
/** Minimal fetch fake: routes match on "METHOD url-substring", first match wins. Records calls. */
export function fakeFetch(routes: [string, Handler][]) {
  const calls: { method: string; url: string; init?: RequestInit }[] = [];
  const fn = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ method, url, init });
    const hit = routes.find(([k]) => `${method} ${url}`.includes(k));
    if (!hit) return new Response(`no route: ${method} ${url}`, { status: 500 });
    const out = await hit[1](url, init);
    return out instanceof Response ? out : new Response(JSON.stringify(out), { status: 200 });
  }) as unknown as typeof fetch;
  return { fn, calls };
}
export const status = (code: number, body = "") => new Response(body, { status: code });
