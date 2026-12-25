/* «Гута»: тимчасовий пароль до TURN-сервера Cloudflare. Ключ лежить у секретах GUTA_TURN_ID і GUTA_TURN_TOKEN, у браузер він не потрапляє.
   Пароль діє 4 години. Скільки їх видавати, рахує база (guta_x_turn): до 150 на годину з однієї мережі та до 1500 на добу разом.
   POST — пароль, GET — лише перевірка, чи все налаштовано. */
const E = (k: string) => (Deno.env.get(k) || '').trim();
const secret = () => { try { const k = JSON.parse(E('SUPABASE_SECRET_KEYS')).default; if (k) return { apikey: k }; } catch { /* старі ключі нижче */ } const k = E('SUPABASE_SERVICE_ROLE_KEY'); return { apikey: k, Authorization: 'Bearer ' + k }; };
const mine = (o: string | null) => !o || o === 'null' || /^https:\/\/odissey1505\.github\.io$/.test(o) || /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(o);
Deno.serve(async (q: Request) => {
  const from = q.headers.get('origin'), H = { 'Access-Control-Allow-Origin': from && mine(from) ? from : 'null', 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'apikey, content-type', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };
  const out = (c: number, o: unknown) => new Response(JSON.stringify(o), { status: c, headers: H });
  if (q.method === 'OPTIONS') return new Response(null, { status: 204, headers: H }); if (!mine(from)) return out(403, { err: 'origin' }); if (q.method !== 'POST' && q.method !== 'GET') return out(405, { err: 'method' });
  const id = E('GUTA_TURN_ID'), tok = E('GUTA_TURN_TOKEN'); if (!id || !tok) return out(503, { err: 'keys' });
  try {
    const ip = (q.headers.get('cf-connecting-ip') || q.headers.get('x-forwarded-for') || '').split(',')[0].trim(), l = await fetch(E('SUPABASE_URL') + '/rest/v1/rpc/guta_x_turn', { method: 'POST', headers: { ...secret(), 'Content-Type': 'application/json' }, body: JSON.stringify({ ip }) });
    if (!l.ok) { console.error('limit', l.status, await l.text()); return out(500, { err: 'limit' }); } if (await l.json() !== true) return out(429, { err: 'many' });
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(id)}/credentials/generate-ice-servers`, { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 14400, customIdentifier: 'guta' }) });
    if (!r.ok) { console.error('turn', r.status); return out(502, { err: 'turn', code: r.status }); }
    const s = [(await r.json()).iceServers].flat(), t = s.find((x: { username?: string }) => x?.username); if (!t) return out(502, { err: 'shape' }); if (q.method === 'GET') return out(200, { ok: 1 });
    // Досить трьох шляхів: зайві адреси лише сповільнюють з'єднання
    const want = [':3478?transport=udp', ':80?transport=tcp', ':443?transport=tcp'], urls = [t.urls].flat().filter((u: string) => want.some(w => u.endsWith(w))); return out(200, { ok: 1, ttl: 14400, ice: [{ urls: ['stun:stun.cloudflare.com:3478'] }, { urls: urls.length ? urls : t.urls, username: t.username, credential: t.credential }] });
  } catch (e) { console.error(e); return out(500, { err: 'net' }); }
});
