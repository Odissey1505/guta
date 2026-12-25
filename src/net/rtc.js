/* Гра без сервера: браузер ведучого напряму з'єднується з браузерами гравців (WebRTC).
   Знайомить їх безкоштовний відкритий сервер PeerJS: він бачить лише код кімнати, самої гри через нього не йде.
   Два канали: надійний для подій і швидкий без повторів для знімків, щоб одна втрата не гальмувала решту. */
import { Room } from './room.js';
import { PEER } from './config.js';
import { local, cloud } from '../book/book.js';
const PRE = 'guta-sklo-', FAST = { negotiated: true, id: 200, ordered: false, maxRetransmits: 0 };
let lib = null; function load() { return lib || (lib = new Promise((ok, no) => { if (globalThis.Peer) return ok(globalThis.Peer); const s = document.createElement('script'), E = globalThis.__GUTA_EMBED?.peer; if (E) { s.textContent = E; document.head.append(s); return globalThis.Peer ? ok(globalThis.Peer) : no(new Error('x')); } s.src = './lib/peerjs.min.js'; s.onload = () => ok(globalThis.Peer); s.onerror = () => { lib = null; no(new Error('Не вдалося завантажити модуль зв’язку')); }; document.head.append(s); })); }
const why = e => ({ 'peer-unavailable': 'Гри з таким кодом немає', 'browser-incompatible': 'Цей браузер не підтримує прямого зв’язку' }[e?.type] || 'Не вдалося з’єднатися. Перевір інтернет або попроси вчителя запустити класний сервер');
const opt = () => ({ debug: 0, ...(globalThis.__GUTA_PEER || PEER || {}) });
function wrap(conn) { const f = conn.peerConnection.createDataChannel('f', FAST); f.binaryType = 'arraybuffer'; if (conn.dataChannel) conn.dataChannel.binaryType = 'arraybuffer'; return { f, text(s) { if (conn.open) try { conn.send(s); } catch { } }, bin(b) { if (f.readyState === 'open') { if (f.bufferedAmount < 6000) try { f.send(b); } catch { } } else if (conn.open) try { conn.send(b); } catch { } }, close() { setTimeout(() => conn.close(), 150); } }; }
/** Рівний хід часу навіть у згорнутій вкладці: таймер живе в окремому потоці. */
export function ticker(fn) { let last = performance.now(); const go = () => { const n = performance.now(), dt = (n - last) / 1000; last = n; fn(dt); }; try { const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),8)'], { type: 'text/javascript' }))); w.onmessage = go; return () => w.terminate(); } catch { const i = setInterval(go, 8); return () => clearInterval(i); } }

/** Ведучий. h — обробники { text, bin, down } для його власного гравця. */
export async function host(d, h) {
  const Peer = await load(); let room, peer, code; for (let i = 0; ; i++) { code = String(10000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90000)); peer = new Peer(PRE + code, opt()); try { await new Promise((ok, no) => { peer.once('open', ok); peer.once('error', no); setTimeout(() => no({ type: 'network' }), 12000); }); break; } catch (e) { peer.destroy(); if (e?.type === 'unavailable-id' && i < 4) continue; throw new Error(why(e)); } }
  room = new Room(code); if (!cloud()) room.jr = await local(); peer.on('error', () => { }); peer.on('disconnected', () => setTimeout(() => !peer.destroyed && peer.reconnect(), 1500));
  peer.on('connection', conn => { conn.on('open', () => { const c = wrap(conn); const bin = b => b instanceof ArrayBuffer ? room.bin(c, b) : 0; c.f.onmessage = e => bin(e.data); conn.on('data', x => { if (typeof x !== 'string') return bin(x); let m; try { m = JSON.parse(x); } catch { return; } if (m.t === 'join') { m.owner = false; const e = room.join(c, m); if (e) { c.text(JSON.stringify({ t: 'err', m: e, bad: 1 })); c.close(); } } else room.msg(c, m); }); const bye = () => room.leave(c); conn.on('close', bye); conn.on('error', bye); conn.peerConnection.addEventListener('connectionstatechange', () => { if (['failed', 'closed'].includes(conn.peerConnection.connectionState)) bye(); }); }); });
  const me = { text(s) { queueMicrotask(() => h.text(s)); }, bin(b) { queueMicrotask(() => h.bin(b)); }, close() { } }; room.join(me, { ...d, owner: true }); const stop = ticker(dt => room.step(dt));
  return { local: true, text(s) { const m = JSON.parse(s); if (m.t !== 'join') room.msg(me, m); }, bin(b) { room.bin(me, b); }, close() { for (const m of room.online) if (m.c !== me) m.c.text(JSON.stringify({ t: 'err', m: 'Ведучий завершив гру', bad: 1 })); setTimeout(() => { stop(); peer.destroy(); }, 250); } };
}
/** Гравець. */
export async function join(code, d, h) {
  const Peer = await load(), peer = new Peer(undefined, opt()); try { await new Promise((ok, no) => { peer.once('open', ok); peer.once('error', no); setTimeout(() => no({ type: 'network' }), 12000); }); const conn = peer.connect(PRE + code, { serialization: 'raw', reliable: true }); await new Promise((ok, no) => { conn.once('open', ok); peer.once('error', no); conn.once('error', no); setTimeout(() => no({ type: 'network' }), 14000); });
    const c = wrap(conn); c.f.onmessage = e => h.bin(e.data); conn.on('data', x => typeof x === 'string' ? h.text(x) : x instanceof ArrayBuffer && h.bin(x)); let dead = false; const bye = () => { if (dead) return; dead = true; peer.destroy(); h.down(); }; conn.on('close', bye); conn.peerConnection.addEventListener('connectionstatechange', () => conn.peerConnection.connectionState === 'failed' && bye()); peer.on('error', () => { }); c.text(JSON.stringify({ t: 'join', ...d, code })); const cl = () => { dead = true; conn.close(); peer.destroy(); }; return { text: c.text, bin: c.bin, close: cl };
  } catch (e) { peer.destroy(); throw new Error(why(e)); }
}
