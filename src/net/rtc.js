/* Гра без сервера: браузер ведучого напряму з'єднується з браузерами гравців (WebRTC).
   Знайомить їх безкоштовний відкритий сервер PeerJS: він бачить лише код кімнати, самої гри через нього не йде.
   Якщо мережа прямого зв'язку не пускає, гравець сам переходить на запасний шлях (relay.js).
   Два канали: надійний для подій і швидкий без повторів для знімків, щоб одна втрата не гальмувала решту. */
import { Room } from './room.js';
import { PEER } from './config.js';
import { local, cloud } from '../book/book.js';
import { relayHost, relayJoin } from './relay.js';
const PRE = 'guta-sklo-', FAST = { negotiated: true, id: 200, ordered: false, maxRetransmits: 0 };
let lib = null; function load() { return lib || (lib = new Promise((ok, no) => { if (globalThis.Peer) return ok(globalThis.Peer); const s = document.createElement('script'), E = globalThis.__GUTA_EMBED?.peer; if (E) { s.textContent = E; document.head.append(s); return globalThis.Peer ? ok(globalThis.Peer) : no(new Error('x')); } s.src = './lib/peerjs.min.js'; s.onload = () => ok(globalThis.Peer); s.onerror = () => { lib = null; no(new Error('Не вдалося завантажити модуль зв’язку')); }; document.head.append(s); })); }
const why = e => e?.type === 'full' ? e.m : { 'peer-unavailable': 'Гри з таким кодом немає. Перевір код і чи відкрита вона у ведучого', 'browser-incompatible': 'Цей браузер не підтримує прямого зв’язку' }[e?.type] || 'Не вдалося з’єднатися. Перевір інтернет, вимкни VPN і спробуй ще раз';
/* STUN підказує пристрою його адресу ззовні: два різні сервери, щоб один недоступний не заважав. */
const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }], sdpSemantics: 'unified-plan' };
/* TURN — посередник на випадок, коли мережа не пускає прямого зв'язку: ті самі канали й той самий темп.
   Тимчасовий пароль дає функція guta-turn у Supabase. Не дала за 4 с — граємо без неї, лишається запасний шлях. */
let turn = null, turnAt = -1e12;
async function ice(fresh = 9e6) {
  const C = cloud(), now = Date.now(); if (!C || globalThis.__GUTA_TURN === null) return null; if (turn && now - turnAt < fresh) return turn;
  const a = new AbortController(), t = setTimeout(() => a.abort(), 4000); try { const r = await fetch(C.url + '/functions/v1/guta-turn', { method: 'POST', headers: { apikey: C.key }, signal: a.signal }), d = r.ok ? await r.json() : null; if (Array.isArray(d?.ice)) { turn = d.ice; turnAt = Date.now(); } } catch { } finally { clearTimeout(t); } return turn && Date.now() - turnAt < 13e6 ? turn : null;
}
const conf = L => ({ ...(L ? { ...ICE, iceServers: L } : ICE), ...(L && globalThis.__GUTA_TURN ? { iceTransportPolicy: 'relay' } : {}) });
const opt = L => { const o = globalThis.__GUTA_PEER || PEER || {}; return { debug: 0, ...o, config: L ? { ...o.config, ...conf(L) } : o.config || ICE }; };
/** Яким шляхом пішли дані: напряму чи через TURN. */
async function route(conn) { try { const S = await conn.peerConnection.getStats(); let r = null; S.forEach(s => { if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') r = [S.get(s.localCandidateId)?.candidateType, S.get(s.remoteCandidateId)?.candidateType]; }); return r && (r.includes('relay') ? 'turn' : 'direct'); } catch { return null; } }
/** Текст від гравця: перше повідомлення — вхід у кімнату. */
const take = room => (c, x) => { let m; try { m = JSON.parse(x); } catch { return; } if (!m || typeof m !== 'object') return; if (m.t === 'join') { m.owner = false; const e = room.join(c, m); if (e) { c.text(JSON.stringify({ t: 'err', m: e, bad: 1 })); c.close(); } } else room.msg(c, m); };
let via = null; // яким шляхом вдалося минулого разу: після обриву не гаємо часу на закритий
function wrap(conn) { const f = conn.peerConnection.createDataChannel('f', FAST); f.binaryType = 'arraybuffer'; if (conn.dataChannel) conn.dataChannel.binaryType = 'arraybuffer'; return { f, text(s) { if (conn.open) try { conn.send(s); } catch { } }, bin(b) { if (f.readyState === 'open') { if (f.bufferedAmount < 6000) try { f.send(b); } catch { } } else if (conn.open) try { conn.send(b); } catch { } }, close() { setTimeout(() => conn.close(), 150); } }; }
/** Рівний хід часу навіть у згорнутій вкладці: таймер живе в окремому потоці. */
export function ticker(fn) { let last = performance.now(); const go = () => { const n = performance.now(), dt = (n - last) / 1000; last = n; fn(dt); }; try { const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),8)'], { type: 'text/javascript' }))); w.onmessage = go; return () => w.terminate(); } catch { const i = setInterval(go, 8); return () => clearInterval(i); } }

/** Ведучий. h — обробники { text, bin, down } для його власного гравця. */
export async function host(d, h) {
  let room, peer = null, code, bad = null; const num = () => String(10000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90000));
  try { const [Peer, L] = await Promise.all([load(), ice()]); for (let i = 0; ; i++) { code = num(); peer = new Peer(PRE + code, opt(L)); try { await new Promise((ok, no) => { peer.once('open', ok); peer.once('error', no); setTimeout(() => no({ type: 'network' }), 12000); }); break; } catch (e) { peer.destroy(); peer = null; if (e?.type === 'unavailable-id' && i < 4) continue; throw e; } } } catch (e) { bad = e; code = num(); if (!cloud()) throw new Error(why(e)); }
  room = new Room(code); if (!cloud()) room.jr = await local(); const say = take(room), relay = cloud() ? relayHost(code, room, say) : null;
  if (!peer) { const up = await Promise.race([relay.ready().then(() => 1), new Promise(r => setTimeout(r, 9000))]); if (!up) { relay.close(); throw new Error(why(bad)); } }
  const re = setInterval(async () => { const L = await ice(54e5); if (L && peer && !peer.destroyed) peer.options.config = opt(L).config; }, 6e5); // пароль діє 4 год, кімната може жити довше
  peer?.on('error', () => { }); peer?.on('disconnected', () => setTimeout(() => !peer.destroyed && peer.reconnect(), 1500));
  peer?.on('connection', conn => { conn.on('open', () => { const c = wrap(conn); const bin = b => b instanceof ArrayBuffer ? room.bin(c, b) : 0; c.f.onmessage = e => bin(e.data); conn.on('data', x => { typeof x === 'string' ? say(c, x) : bin(x); }); const bye = () => room.leave(c); conn.on('close', bye); conn.on('error', bye); conn.peerConnection.addEventListener('connectionstatechange', () => { if (['failed', 'closed'].includes(conn.peerConnection.connectionState)) bye(); }); }); });
  const me = { text(s) { queueMicrotask(() => h.text(s)); }, bin(b) { queueMicrotask(() => h.bin(b)); }, close() { } }; room.join(me, { ...d, owner: true }); const stop = ticker(dt => { room.step(dt); relay?.step(dt); });
  return { local: true, text(s) { const m = JSON.parse(s); if (m.t !== 'join') room.msg(me, m); }, bin(b) { room.bin(me, b); }, close() { for (const m of room.online) if (m.c !== me) m.c.text(JSON.stringify({ t: 'err', m: 'Ведучий завершив гру', bad: 1 })); relay?.step(1); clearInterval(re); setTimeout(() => { stop(); relay?.close(); peer?.destroy(); }, 250); } };
}
/** Прямий зв'язок: лише з'єднання, без входу в кімнату. */
async function dial(code, h, ctl) {
  const [Peer, L] = await Promise.all([load(), ice()]); if (ctl.off) throw { type: 'stop' }; ctl.turn = !!L; const peer = new Peer(undefined, opt(L)); let no = () => { }; ctl.kill = () => { peer.destroy(); no({ type: 'stop' }); };
  try {
    await new Promise((ok, n) => { no = n; peer.once('open', ok); peer.once('error', n); setTimeout(() => n({ type: 'network' }), 12000); }); const conn = peer.connect(PRE + code, { serialization: 'raw', reliable: true }); await new Promise((ok, n) => { no = n; conn.once('open', ok); peer.once('error', n); conn.once('error', n); setTimeout(() => n({ type: 'network' }), 14000); });
    const c = wrap(conn); c.f.onmessage = e => h.bin(e.data); conn.on('data', x => typeof x === 'string' ? h.text(x) : x instanceof ArrayBuffer && h.bin(x)); let dead = false; const bye = () => { if (dead) return; dead = true; peer.destroy(); h.down(); }; conn.on('close', bye); conn.peerConnection.addEventListener('connectionstatechange', () => conn.peerConnection.connectionState === 'failed' && bye()); peer.on('error', () => { });
    return { conn, text: c.text, bin: c.bin, close: () => { dead = true; conn.close(); peer.destroy(); } };
  } catch (e) { peer.destroy(); throw e; }
}
/** Гравець. Спершу напряму або через TURN. Не вийшло або минуло 5 с (з TURN — 8) — паралельно пробуємо запасний шлях, грає той, хто встиг першим. */
export async function join(code, d, h) {
  const go = c => { c.text(JSON.stringify({ t: 'join', ...d, code })); if (c.conn) setTimeout(() => route(c.conn).then(r => c.way = r), 1500); else c.way = 'relay'; return c; }, only = globalThis.__GUTA_RELAY || via === 'relay', A = {}, B = {}; let ea = { type: 'network' };
  const a = only && cloud() ? Promise.reject({ type: 'skip' }) : dial(code, h, A); a.catch(e => { ea = e || ea; if (ea.type === 'peer-unavailable') setTimeout(() => B.kill?.(), 2500); }); if (!cloud()) { try { return go(await a); } catch (e) { throw new Error(why(e)); } }
  const w = await Promise.race([a.then(c => c, () => null), new Promise(r => setTimeout(() => A.turn ? setTimeout(r, 3000, null) : r(null), 5000))]); if (w) { via = 'direct'; return go(w); }
  const b = relayJoin(code, h, B, ea.type === 'peer-unavailable' ? 6000 : 11000);
  try { const c = await Promise.any([a, b]); if (c.slow) { A.off = true; A.kill?.(); a.then(x => x.close(), () => { }); via = 'relay'; } else { B.kill?.(); b.then(x => x.close(), () => { }); via = 'direct'; } return go(c); }
  catch { via = null; const eb = await b.catch(e => e); throw new Error(why(eb?.type === 'full' ? eb : ea)); }
}
