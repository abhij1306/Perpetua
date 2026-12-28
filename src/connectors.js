// Finds the connectors this Sprite may use. The Sprites gateway adds each key, so no key is read or stored here.
const GATEWAY = process.env.GATEWAY_URL || 'http://sprite.internal/v1/gateway';
export async function discover() {
  const res = await fetch(`${GATEWAY}/list`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`The Sprites gateway answered ${res.status}`);
  const map = {};
  for (const c of (await res.json()).connections ?? []) if (c.gateway_base_url) map[c.provider === 'custom_api' || /dataforseo/i.test(JSON.stringify(c)) ? (/dataforseo/i.test(JSON.stringify(c)) ? 'dataforseo' : /workos/i.test(JSON.stringify(c)) ? 'workos' : `custom:${c.id}`) : c.provider] ??= c.gateway_base_url.replace(/\/$/, '');
  return map;
}

/** JSON over HTTP. A brief gateway failure is tried once more. */
export async function call(url, { body, method = body ? 'POST' : 'GET', headers = {}, ms = 60_000 } = {}, again = false) {
  const res = await fetch(url, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  if (res.ok) return res.json();
  const text = (await res.text()).slice(0, 600);
  if ([502, 503].includes(res.status) && !again) { await new Promise((r) => setTimeout(r, 2500)); return call(url, { body, method, headers, ms }, true); }
  let why = text; try { const j = JSON.parse(text); why = j.error?.message ?? j.message ?? text; } catch { why = /"message":\s*"([^"]{4,300})/.exec(text)?.[1] ?? text; }
  throw Object.assign(new Error(`${new URL(url).pathname.split('/')[3] ?? 'Service'} answered ${res.status}: ${why}`), { status: res.status });
}
