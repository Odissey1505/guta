/* Де лежить журнал: у базі в інтернеті, на класному сервері або в цьому браузері. Екрани питають лише pub(), teach() та adm(). */
import { CLOUD } from '../net/config.js';
import { Journal } from './journal.js';
import { WebDisk } from './disk-web.js';
let J = null;
/** Журнал цього браузера. Його ж бере кімната, коли гра йде без сервера. */
export function local() { return J || (J = (async () => { const d = new WebDisk(), j = await new Journal(d).open(); if (!d.db) j.temp = true; d.onother = () => j.again(); return j; })()); }
/** База або null. Сервер, запущений із --local, вимикає її через __GUTA_CLOUD. */
export const cloud = () => globalThis.__GUTA_CLOUD !== undefined ? globalThis.__GUTA_CLOUD : CLOUD;
async function rpc(fn, body, quick, wait = 15000) { const C = cloud(), a = new AbortController(), t = setTimeout(() => a.abort(), wait); try { const r = await fetch(`${C.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: C.key }, body: JSON.stringify(body), signal: a.signal, keepalive: !!quick }); const j = await r.json(); return r.ok && j ? j : { err: 'База не впоралася із запитом', off: 1 }; } catch { return { err: /claude/.test(location.hostname + document.referrer) ? 'Сторінка claude.ai не пускає гру до бази. Відкрий гру на GitHub Pages або файлом guta-odnym-faylom.html' : 'Немає зв’язку з базою. Перевір інтернет', off: 1 }; } finally { clearTimeout(t); } }
export const lan = () => globalThis.__GUTA_LAN || null;
const KEY = 'guta.key'; export const key = { get v() { try { return sessionStorage[KEY] || ''; } catch { return this._ || ''; } }, set v(k) { this._ = k; try { sessionStorage[KEY] = k; } catch { } } };
/** Квиток учителя: до закриття вкладки або, якщо попросити, на цьому пристрої. */
const TK = 'guta.teacher'; export const tk = { get v() { try { return sessionStorage[TK] || localStorage[TK] || ''; } catch { return this._ || ''; } }, set(k, keep) { this._ = k; try { delete sessionStorage[TK]; delete localStorage[TK]; if (k) (keep ? localStorage : sessionStorage)[TK] = k; } catch { } }, get kept() { try { return !!localStorage[TK]; } catch { return false; } } };
async function post(op, x, adm) { try { const r = await fetch('./book', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-guta': (adm && key.v) || '1', ...(adm && tk.v ? { 'x-guta-t': tk.v } : {}) }, body: JSON.stringify({ op, x, adm }) }); return await r.json(); } catch { return { err: 'Класний сервер не відповідає', off: 1 }; } }
export const adm = async (op, x) => cloud() ? rpc('guta_adm', { op, x: x || {}, tk: tk.v || '' }) : lan() ? post(op, x, 1) : (await local()).adm(op, x, tk.v);
export const teach = async (op, x) => cloud() ? rpc('guta_teach', { op, x: x || {}, tk: tk.v || '' }) : lan() ? post(op, x, 2) : (await local()).teach(op, x, { tk: tk.v });
export const pub = async (op, x, quick) => cloud() ? rpc('guta_pub', { op, x: x || {} }, quick) : lan() ? post(op, x) : (await local()).pub(op, x);
/** Уроки вчителя. boss — дія вчителя, інакше лише читання. */
export const lesson = (op, x, boss) => cloud() ? rpc('guta_les', { op, x: x || {}, tk: boss ? tk.v || '' : '' }, false, op === 'put' || op === 'pic' ? 45000 : 15000) : boss ? adm('les.' + op, x) : pub('les.' + op, x);
/** Сезони й нагороди. */
export const season = (op, x, boss) => cloud() ? rpc('guta_sea', { op, x: x || {}, tk: boss ? tk.v || '' : '' }) : boss ? adm('sea.' + op, x) : pub('sea.' + op, x);
/** Попросити браузер не прибирати журнал, коли бракує місця. */
export const keep = () => { try { if (!lan() && !cloud()) navigator.storage?.persist?.(); } catch { } };
export const temp = async () => !cloud() && !lan() && !!(await local()).temp;
