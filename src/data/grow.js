/* Розвиток звірів. Досвід дають насамперед знання: правильна відповідь варта більше за розбитого суперника.
   Рівень додає сили лише проти ботів. У грі разом сили рівні, а хист — це вибір стилю: щось краще, щось гірше.
   Хист: [назва, що змінює, множники]. hp і speed — тіло звіра, решта — його постріл. */
import { BEASTS, ORDER } from '../sim/beasts.js';
import { wear } from './seasons.js';
export const TOP = 10, TAL_AT = [3, 5, 8], STAGE_AT = [4, 7, 10], STAGES = ['Просте скло', 'Огранений', 'Сяйний', 'Зоряний'], POW = .015;
export const XP = { ok: 6, hard: 9, again: 1, match: 8, win: 10, ko: 2, koMax: 10, lesson: 20, mission: 15 };
export const need = l => 40 + 25 * (l - 1);
export const beastLv = xp => { let l = 1, r = Math.max(0, Math.floor(+xp || 0)); while (l < TOP && r >= need(l)) { r -= need(l); l++; } return { l, r: l >= TOP ? 0 : r, n: l >= TOP ? 0 : need(l) }; };
export const stageOf = l => STAGE_AT.filter(a => l >= a).length;
export const TAL = {
  fox: [['Тонкі стінки', 'Бігає швидше, але міцність менша', { speed: 1.07, hp: .93 }], ['Гострий кут', 'Рикошет сильніший, прямий постріл слабший', { bounceUp: 1.6, dmg: .96 }], ['Довгий промінь', 'Стріляє далі, але трохи рідше', { range: 1.2, rate: 1.06 }]],
  bear: [['Вузький сніп', 'Пучок щільніший і дальший, але слабший', { spread: .7, range: 1.12, dmg: .92 }], ['Товсте скло', 'Міцніший, але повільніший', { hp: 1.1, speed: .95 }], ['Швидкий спалах', 'Стріляє частіше, але слабше', { rate: .87, dmg: .89 }]],
  owl: [['Легка оправа', 'Літає швидше, але міцність менша', { speed: 1.08, hp: .93 }], ['Подвійний фокус', 'Стріляє частіше, але слабше', { rate: .84, dmg: .86 }], ['Широка лінза', 'Влучити легше, але дальність менша', { size: 1.7, range: .88 }]],
  stag: [['Щільний спектр', 'Кольори йдуть ближче, але кожен слабший', { spread: .7, dmg: .96 }], ['Легкі роги', 'Бігає швидше, але міцність менша', { speed: 1.07, hp: .93 }], ['Сильна грань', 'Б’є сильніше, але рідше', { dmg: 1.13, rate: 1.1 }]],
  hog: [['Гладка голка', 'Постріли швидші, але слабші', { pulse: 1.2, dmg: .94 }], ['Зайвий рикошет', 'Ще одне відбивання від стін, але постріл слабший', { allB: 1, dmg: .95 }], ['Міцна мідь', 'Міцніший, але повільніший', { hp: 1.06, speed: .95 }]],
  snail: [['Тепле серце', 'Лікує сильніше, ранить слабше', { heal: 1.25, dmg: .93 }], ['Далекий фокус', 'Дістає далі, але стріляє рідше', { range: 1.18, rate: 1.06 }], ['Прудка мушля', 'Повзе швидше, але міцність менша', { speed: 1.08, hp: .93 }]]
};
/** Хист i (1–3) доступний від рівня TAL_AT[i-1]. 0 — без хисту. */
export const talOk = (b, i, l = TOP) => Number.isInteger(i) && i >= 1 && i <= 3 && !!TAL[b] && l >= TAL_AT[i - 1] ? i : 0;
export function tune(b, tal = 0, pow = 0) {
  const s = BEASTS[b], t = talOk(b, tal), m = t ? TAL[b][t - 1][2] : {}, k = 1 + POW * Math.max(0, Math.min(TOP, pow | 0) - 1); if (!t && k === 1) return s; const a = { ...s.atk }, mul = (f, v) => { if (a[f] != null && v) a[f] *= v; };
  for (const f of ['range', 'rate', 'spread', 'size', 'heal', 'bounceUp']) mul(f, m[f]); mul('speed', m.pulse); mul('dmg', (m.dmg || 1) * k); mul('plain', (m.dmg || 1) * k); if (m.allB) a.allB = (a.allB || 0) + m.allB; return { ...s, hp: Math.round(s.hp * (m.hp || 1) * k), speed: s.speed * (m.speed || 1), atk: a };
}
/* ---------- Поступ у профілі ---------- */
const MAP = { stars: 0, missions: 0, atlas: 0, seen: 0, topics: 0, beasts: 0, ach: 0, tot: 0, q: 0, lessons: 0, bx: 0 }, NUM = ['xp', 'matches', 'wins', 'warm'], num = v => typeof v === 'number' && isFinite(v) && v >= 0 ? Math.min(v, 1e7) : 0, key = k => /^[a-z0-9_.]{1,16}$/i.test(k) && !/^(__proto__|constructor|prototype)$/.test(k);
const leaf = v => typeof v === 'number' || typeof v === 'boolean' ? num(+v) : Array.isArray(v) ? v.slice(0, 4).map(num) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => key(k)).slice(0, 6).map(([k, x]) => [k, num(+x)])) : 0;
/** Лише відомі поля й лише числа: поступ приходить з пристрою учня, тож довіряти йому не можна. */
export function cleanP(o) { const r = {}; if (!o || typeof o !== 'object') return r; for (const k of NUM) if (o[k] != null) r[k] = num(+o[k]); for (const k in MAP) if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) r[k] = Object.fromEntries(Object.entries(o[k]).filter(([x]) => key(x)).slice(0, k === 'q' ? 3000 : 400).map(([x, v]) => [x, leaf(v)])); r.beast = ORDER.includes(o.beast) ? o.beast : 'fox'; r.cos = { scarf: num(+o.cos?.scarf) | 0, tint: num(+o.cos?.tint) | 0, gl: wear(o.cos?.gl, 'gl'), ex: wear(o.cos?.ex, 'ex'), sf: wear(o.cos?.sf, 'sf') }; r.tal = Object.fromEntries(ORDER.map(b => [b, talOk(b, o.tal?.[b])]).filter(([, v]) => v)); r.intro = !!o.intro; return r; }
const up = (a, b) => a == null ? b : b == null ? a : typeof a === 'number' && typeof b === 'number' ? Math.max(a, b) : Array.isArray(a) && Array.isArray(b) ? Array.from({ length: Math.max(a.length, b.length) }, (_, i) => Math.max(a[i] || 0, b[i] || 0)) : typeof a === 'object' && typeof b === 'object' ? Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map(k => [k, up(a[k], b[k])])) : a;
/** Поступ із двох пристроїв: нічого не губиться, усюди береться більше. Вибір (звір, хист, вигляд) — з a. */
export function mergeP(a, b) { const x = cleanP(a), y = cleanP(b), r = {}; for (const k of [...NUM, ...Object.keys(MAP)]) { const v = up(x[k], y[k]); if (v != null) r[k] = v; } return { ...r, beast: x.beast, cos: x.cos, tal: { ...y.tal, ...x.tal }, intro: x.intro || y.intro }; }
/* ---------- Імена ---------- */
export const BOT_NAMES = ['Кварц', 'Сода', 'Поташ', 'Шамот', 'Тигель', 'Сепія', 'Флюс', 'Бісер', 'Смальта', 'Емаль', 'Друза', 'Штоф', 'Карафа', 'Поливка', 'Бутель'];
/** Ім'я з профілю для таблички в бою: «Олександр Петренко» → «Олександр П.» */
export const short = s => { s = String(s); if (s.length <= 14) return s; const [a, ...b] = s.split(' '); return (b.length ? `${a.slice(0, 11)} ${b.at(-1)[0]}.` : a).slice(0, 14); };
