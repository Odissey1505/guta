-- «Гута»: профілі, групи, відповіді й поступ в окремих таблицях guta_*.
-- Нічого, крім об'єктів із префіксом guta_, цей файл не створює й не змінює. Його можна виконати повторно.
-- Напряму таблиці закриті для всіх. Гра ходить лише через чотири функції: guta_pub (учень), guta_teach (вхід учителя), guta_adm (кабінет), guta_les (уроки вчителя).

create table if not exists public.guta_settings (
  id int primary key default 1 check (id = 1), jid text not null, setup text, name text, pass text, rec text,
  rev bigint not null default 1, copied timestamptz, at timestamptz not null default now());
create table if not exists public.guta_groups (
  id text primary key, name text not null, code text not null unique, open boolean not null default true, at timestamptz not null default now(), del timestamptz);
create table if not exists public.guta_pupils (
  id text primary key, group_id text not null references public.guta_groups(id) on delete cascade, name text not null, nick text, pin text,
  fails int not null default 0, till timestamptz, self boolean not null default false, note text, sv jsonb, at timestamptz not null default now(), seen timestamptz, del timestamptz);
create index if not exists guta_pupils_group on public.guta_pupils(group_id);
create table if not exists public.guta_sessions (
  hash text primary key, pupil_id text references public.guta_pupils(id) on delete cascade, at timestamptz not null default now(), seen timestamptz not null default now());
create index if not exists guta_sessions_pupil on public.guta_sessions(pupil_id);
create table if not exists public.guta_answers (
  pupil_id text not null references public.guta_pupils(id) on delete cascade, t bigint not null, q text not null, pick smallint not null, ms int not null, src smallint not null,
  seq bigint generated always as identity, primary key (pupil_id, t, q));
create unique index if not exists guta_answers_seq on public.guta_answers(seq);
create table if not exists public.guta_guard (k text primary key, n int not null default 0, till timestamptz, at timestamptz not null default now());

alter table public.guta_settings enable row level security; alter table public.guta_groups enable row level security; alter table public.guta_pupils enable row level security;
alter table public.guta_sessions enable row level security; alter table public.guta_answers enable row level security; alter table public.guta_guard enable row level security;
revoke all on public.guta_settings, public.guta_groups, public.guta_pupils, public.guta_sessions, public.guta_answers, public.guta_guard from public, anon, authenticated;
revoke all on sequence public.guta_answers_seq_seq from public, anon, authenticated;
comment on table public.guta_pupils is 'Гута: постійні профілі учнів. del — у кошику, стирається через 30 днів';

-- ---------- Допоміжне (викликати ззовні не можна) ----------
create or replace function public.guta_x_id() returns text language sql volatile set search_path = '' as $$ select substr(encode(extensions.gen_random_bytes(8), 'hex'), 1, 12) $$;
create or replace function public.guta_x_hash(s text) returns text language sql immutable set search_path = '' as $$ select encode(extensions.digest(convert_to(coalesce(s, ''), 'UTF8'), 'sha256'), 'hex') $$;
create or replace function public.guta_x_code(n int) returns text language sql volatile set search_path = '' as $$ select string_agg(substr('23456789ABCDEFGHJKMNPQRSTUVWXYZ', 1 + (get_byte(extensions.gen_random_bytes(1), 0) % 31), 1), '') from generate_series(1, n) $$;
create or replace function public.guta_x_norm(s text) returns text language sql immutable set search_path = '' as $$ select regexp_replace(upper(coalesce(s, '')), '[^A-Z0-9]', '', 'g') $$;
create or replace function public.guta_x_line(s text, n int) returns text language sql immutable set search_path = '' as $$ select btrim(left(btrim(regexp_replace(regexp_replace(coalesce(s, ''), '[<>\x01-\x1f\x7f]', ' ', 'g'), '\s+', ' ', 'g')), n)) $$;
create or replace function public.guta_x_err(m text) returns jsonb language sql immutable set search_path = '' as $$ select jsonb_build_object('err', m) $$;
create or replace function public.guta_x_bump() returns void language sql volatile set search_path = '' as $$ update public.guta_settings set rev = rev + 1 where id = 1 $$;
create or replace function public.guta_x_ip() returns text language plpgsql stable set search_path = '' as $$
declare h jsonb; begin h := nullif(current_setting('request.headers', true), '')::jsonb; return left(coalesce(h->>'cf-connecting-ip', split_part(h->>'x-forwarded-for', ',', 1), 'тут'), 64); exception when others then return 'тут'; end $$;
/* Поступ із двох пристроїв: числа — більше з двох, списки зливаються. Тож старий пристрій нічого не обнулить. */
create or replace function public.guta_x_max(a jsonb, b jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare ta text := jsonb_typeof(a); tb text := jsonb_typeof(b); begin
  if a is null or ta = 'null' then return b; end if; if b is null or tb = 'null' then return a; end if;
  if ta = 'number' and tb = 'number' then return case when (a#>>'{}')::numeric >= (b#>>'{}')::numeric then a else b end; end if;
  if ta = 'object' and tb = 'object' then return (select coalesce(jsonb_object_agg(k, public.guta_x_max(a->k, b->k)), '{}') from (select jsonb_object_keys(a) k union select jsonb_object_keys(b)) z); end if;
  if ta = 'array' and tb = 'array' then return (select coalesce(jsonb_agg(public.guta_x_max(a->i, b->i) order by i), '[]') from generate_series(0, greatest(jsonb_array_length(a), jsonb_array_length(b)) - 1) i); end if;
  return a; end $$;
create or replace function public.guta_x_merge(a jsonb, b jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select public.guta_x_max(a, coalesce(b, '{}')) || case when a ? 'cos' then jsonb_build_object('cos', a->'cos') else '{}' end
    || jsonb_build_object('tal', (case when jsonb_typeof(b->'tal') = 'object' then b->'tal' else '{}' end) || (case when jsonb_typeof(a->'tal') = 'object' then a->'tal' else '{}' end)) $$;
create or replace function public.guta_x_card(p public.guta_pupils, tok text) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('ok', 1, 'j', (select jid from public.guta_settings where id = 1), 'id', p.id, 'name', p.name, 'nick', p.nick, 'g', g.name, 'code', g.code, 'tok', tok, 'now', floor(extract(epoch from now())), 'sv', p.sv) from public.guta_groups g where g.id = p.group_id $$;
create or replace function public.guta_x_enter(pid text) returns jsonb language plpgsql volatile set search_path = '' as $$
declare k text := encode(extensions.gen_random_bytes(18), 'hex'); p public.guta_pupils; begin
  insert into public.guta_sessions(hash, pupil_id) values (public.guta_x_hash(k), pid);
  delete from public.guta_sessions where pupil_id = pid and hash not in (select hash from public.guta_sessions where pupil_id = pid order by seen desc, at desc limit 8);
  update public.guta_pupils set fails = 0, till = null, seen = now() where id = pid returning * into p; return public.guta_x_card(p, k); end $$;
/* Нові імена у групу: без повторів і порожніх рядків. */
create or replace function public.guta_x_names(gid text, list jsonb) returns int language plpgsql volatile set search_path = '' as $$
declare s text; m text; n int := 0; begin
  for s in select v from (select jsonb_array_elements_text(case jsonb_typeof(list) when 'array' then list when 'string' then to_jsonb(regexp_split_to_array(list#>>'{}', '[\n;]+')) else '[]' end) v) z limit 200 loop
    m := public.guta_x_line(regexp_replace(s, '^\s*\d+[.)]\s*', ''), 28); continue when m = '' or (select count(*) from public.guta_pupils where group_id = gid and del is null) >= 60 or exists (select 1 from public.guta_pupils where group_id = gid and del is null and lower(name) = lower(m));
    insert into public.guta_pupils(id, group_id, name) values (public.guta_x_id(), gid, m); n := n + 1; end loop; return n; end $$;

-- ---------- Учень: лише своє ----------
create or replace function public.guta_pub(op text, x jsonb default '{}') returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare p public.guta_pupils; g public.guta_groups; k text; m text; n int; r jsonb; begin
  if x is null or jsonb_typeof(x) <> 'object' or length(x::text) > 100000 then return public.guta_x_err('Не зрозуміло'); end if;
  if op = 'list' then
    if jsonb_typeof(x->'codes') is distinct from 'array' then return public.guta_x_err('Потрібен код групи'); end if;
    select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'name', q.name, 'open', q.open, 'code', q.code, 'pupils', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'set', z.pin is not null) order by z.name), '[]') from public.guta_pupils z where z.group_id = q.id and z.del is null)) order by q.name), '[]') into r
      from public.guta_groups q where q.del is null and q.code in (select public.guta_x_norm(c) from (select jsonb_array_elements_text(x->'codes') c limit 40) z);
    return jsonb_build_object('ok', 1, 'j', (select jid from public.guta_settings where id = 1), 'L', r); end if;
  if op = 'login' and x ? 'pin' then
    select * into p from public.guta_pupils where id = x->>'id' and del is null for update; select * into g from public.guta_groups where id = p.group_id and del is null;
    if p.id is null or g.id is null or g.code <> public.guta_x_norm(x->>'code') then return public.guta_x_err('Такого профілю вже немає') || '{"gone":1}'; end if;
    if coalesce(x->>'pin', '') !~ '^\d{4}$' then return public.guta_x_err('Потрібні 4 цифри'); end if; if p.till > now() then return public.guta_x_err('Забагато спроб. Зачекай ' || ceil(extract(epoch from p.till - now())) || ' с'); end if;
    if p.pin is null then update public.guta_pupils set pin = extensions.crypt(x->>'pin', extensions.gen_salt('bf', 8)) where id = p.id; return public.guta_x_enter(p.id); end if;
    if extensions.crypt(x->>'pin', p.pin) <> p.pin then update public.guta_pupils set fails = fails + 1, till = case when fails >= 4 then now() + make_interval(secs => least(3600, 30 * power(2, least(fails - 4, 10)))) end where id = p.id; return public.guta_x_err('Цифри не ті. Забув? Учитель може їх скинути'); end if;
    return public.guta_x_enter(p.id); end if;
  if op = 'reg' then
    select * into g from public.guta_groups where id = x->>'g' and code = public.guta_x_norm(x->>'code') and del is null for update; m := public.guta_x_line(x->>'name', 28);
    if g.id is null or not g.open then return public.guta_x_err('У цю групу учнів додає вчитель'); end if; if length(m) < 2 then return public.guta_x_err('Напиши ім’я'); end if; if coalesce(x->>'pin', '') !~ '^\d{4}$' then return public.guta_x_err('Потрібні 4 цифри'); end if;
    if (select count(*) from public.guta_pupils where group_id = g.id and del is null) >= 60 then return public.guta_x_err('Група вже повна'); end if; if exists (select 1 from public.guta_pupils where group_id = g.id and del is null and lower(name) = lower(m)) then return public.guta_x_err('Таке ім’я вже є у списку. Вибери себе там'); end if;
    k := public.guta_x_id(); insert into public.guta_pupils(id, group_id, name, pin, self) values (k, g.id, m, extensions.crypt(x->>'pin', extensions.gen_salt('bf', 8)), true); perform public.guta_x_bump(); return public.guta_x_enter(k); end if;
  -- далі потрібен квиток пристрою
  k := public.guta_x_hash(x->>'tok'); select z.* into p from public.guta_pupils z join public.guta_sessions s on s.pupil_id = z.id where s.hash = k and z.id = x->>'id'; if p.id is null then return public.guta_x_err('Увійди в профіль ще раз') || '{"gone":1}'; end if;
  if op = 'login' then update public.guta_sessions set seen = now() where hash = k; update public.guta_pupils set seen = now() where id = p.id; return public.guta_x_card(p, x->>'tok'); end if;
  if op = 'home' then
    if jsonb_typeof(x->'rows') is distinct from 'array' then return public.guta_x_err('Не зрозуміло'); end if; if (select count(*) from public.guta_answers where pupil_id = p.id and t > extract(epoch from now()) - 86400) > 4000 then return jsonb_build_object('ok', 1, 'n', 0); end if;
    with v as materialized (select e from (select jsonb_array_elements(x->'rows') e limit 150) z where case when jsonb_typeof(e) = 'array' and jsonb_array_length(e) >= 5 then jsonb_typeof(e->0) = 'number' and jsonb_typeof(e->1) = 'string' and jsonb_typeof(e->2) = 'number' and jsonb_typeof(e->3) = 'number' and jsonb_typeof(e->4) = 'number' else false end),
      w as (select least(floor((e->>0)::numeric), floor(extract(epoch from now())) + 60) t, e->>1 q, (e->>2)::numeric pick, least(600000, greatest(0, (e->>3)::numeric)) ms, (e->>4)::numeric src from v)
    insert into public.guta_answers(pupil_id, t, q, pick, ms, src) select p.id, t::bigint, q, pick::smallint, ms::int, src::smallint from w where t > 1600000000 and q ~ '^[a-z0-9.]{1,16}$' and pick in (0, 1, 2, 3) and src in (1, 2, 3, 4, 5) on conflict do nothing;
    get diagnostics n = row_count; if n > 0 then update public.guta_pupils set seen = now() where id = p.id; end if; return jsonb_build_object('ok', 1, 'n', n); end if;
  if op = 'mine' then n := greatest(0, least(100000, case when jsonb_typeof(x->'i') = 'number' then floor((x->>'i')::numeric) else 0 end))::int;
    select jsonb_agg(jsonb_build_array(z.t, z.q, z.pick, z.ms, z.src) order by z.t) into r from (select * from public.guta_answers where pupil_id = p.id order by t desc, q limit 500 offset n) z; return jsonb_build_object('ok', 1, 'rows', coalesce(r, '[]'), 'more', coalesce(jsonb_array_length(r), 0) = 500 and n < 5500); end if;
  if op = 'sv' then if jsonb_typeof(x->'d') is distinct from 'object' or length((x->'d')::text) > 90000 then return public.guta_x_err('Забагато даних'); end if;
    select sv into r from public.guta_pupils where id = p.id for update; r := public.guta_x_merge(x->'d', r); if length(r::text) > 120000 then return public.guta_x_err('Забагато даних'); end if; update public.guta_pupils set sv = r, seen = now() where id = p.id; return jsonb_build_object('ok', 1, 'sv', r); end if;
  if op = 'nick' then m := nullif(public.guta_x_line(x->>'nick', 14), ''); update public.guta_pupils set nick = m, seen = now() where id = p.id; return jsonb_build_object('ok', 1, 'nick', m); end if;
  if op = 'bye' then delete from public.guta_sessions where hash = k; return '{"ok":1}'; end if; return public.guta_x_err('Невідома дія'); end $$;

-- ---------- Учитель: профіль і вхід ----------
create or replace function public.guta_x_boss(tk text) returns boolean language sql stable set search_path = '' as $$ select coalesce(tk, '') <> '' and exists (select 1 from public.guta_sessions where hash = public.guta_x_hash(tk) and pupil_id is null and seen > now() - interval '60 days') $$;
create or replace function public.guta_x_key() returns text language plpgsql volatile set search_path = '' as $$ declare k text := encode(extensions.gen_random_bytes(24), 'hex'); begin insert into public.guta_sessions(hash) values (public.guta_x_hash(k)); delete from public.guta_sessions where pupil_id is null and hash not in (select hash from public.guta_sessions where pupil_id is null order by seen desc, at desc limit 8); return k; end $$;
create or replace function public.guta_x_miss(who text, m text) returns jsonb language plpgsql volatile set search_path = '' as $$ begin
  insert into public.guta_guard as z (k, n) values (who, 1) on conflict (k) do update set n = case when z.at < now() - interval '1 day' then 1 else z.n + 1 end, at = now(), till = case when z.n >= 4 then now() + make_interval(secs => least(3600, 60 * power(2, least(z.n - 4, 8)))) end;
  delete from public.guta_guard where at < now() - interval '2 days'; return public.guta_x_err(m); end $$;
create or replace function public.guta_teach(op text, x jsonb default '{}', tk text default null) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare s public.guta_settings; who text := 't:' || public.guta_x_ip(); v timestamptz; pw text := x->>'pass'; c text; m text; begin
  select * into s from public.guta_settings where id = 1; if s.id is null then return public.guta_x_err('Базу ще не налаштовано'); end if; if length(coalesce(x::text, '')) > 4000 then return public.guta_x_err('Не зрозуміло'); end if;
  if op = 'who' then return jsonb_build_object('ok', 1, 'has', s.pass is not null, 'in', public.guta_x_boss(tk), 'name', case when public.guta_x_boss(tk) then s.name end); end if;
  if op in ('new', 'in', 'reset', 'pass') then select till into v from public.guta_guard where k = who; if v > now() then return public.guta_x_err('Забагато спроб. Зачекай ' || ceil(extract(epoch from v - now())) || ' с'); end if; end if;
  if op in ('new', 'reset', 'pass') and (length(coalesce(pw, '')) < 8 or octet_length(pw) > 72) then return public.guta_x_err('Пароль має бути від 8 знаків, але не довший за 36'); end if; m := public.guta_x_line(x->>'name', 28);
  if op = 'new' then if s.pass is not null then return public.guta_x_err('Профіль учителя вже створено'); end if; if s.setup is null or public.guta_x_hash(public.guta_x_norm(x->>'code')) <> s.setup then return public.guta_x_miss(who, 'Код запуску не підійшов'); end if; if length(m) < 2 then return public.guta_x_err('Напиши ім’я'); end if;
    c := public.guta_x_code(12); update public.guta_settings set name = m, pass = extensions.crypt(pw, extensions.gen_salt('bf', 10)), rec = public.guta_x_hash(c), setup = null, rev = rev + 1 where id = 1; end if;
  if s.pass is null and op <> 'new' then return public.guta_x_err('Профілю вчителя ще немає'); end if;
  if op = 'in' then if extensions.crypt(coalesce(pw, ''), s.pass) <> s.pass then return public.guta_x_miss(who, 'Пароль не підійшов'); end if; delete from public.guta_guard where k = who; return jsonb_build_object('ok', 1, 'tk', public.guta_x_key(), 'name', s.name); end if;
  if op = 'reset' then if s.rec is null or public.guta_x_hash(public.guta_x_norm(x->>'code')) <> s.rec then return public.guta_x_miss(who, 'Код відновлення не підійшов'); end if; end if;
  if op in ('pass', 'name', 'out') and not public.guta_x_boss(tk) then return public.guta_x_err('Увійди як учитель') || '{"login":1}'; end if;
  if op = 'pass' and extensions.crypt(coalesce(x->>'old', ''), s.pass) <> s.pass then return public.guta_x_miss(who, 'Старий пароль не підійшов'); end if;
  if op in ('reset', 'pass') then c := public.guta_x_code(12); delete from public.guta_sessions where pupil_id is null; update public.guta_settings set pass = extensions.crypt(pw, extensions.gen_salt('bf', 10)), rec = public.guta_x_hash(c) where id = 1; end if;
  if op in ('new', 'reset', 'pass') then delete from public.guta_guard where k = who; return jsonb_build_object('ok', 1, 'tk', public.guta_x_key(), 'name', coalesce(s.name, m), 'rec', substr(c, 1, 4) || '-' || substr(c, 5, 4) || '-' || substr(c, 9, 4)); end if;
  if op = 'out' then delete from public.guta_sessions where hash = public.guta_x_hash(tk); return '{"ok":1}'; end if;
  if op = 'name' then if length(m) < 2 then return public.guta_x_err('Напиши ім’я'); end if; update public.guta_settings set name = m where id = 1; return jsonb_build_object('ok', 1, 'name', m); end if; return public.guta_x_err('Невідома дія'); end $$;

-- ---------- Кабінет учителя ----------
create or replace function public.guta_adm(op text, x jsonb default '{}', tk text default null) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare s public.guta_settings; g public.guta_groups; p public.guta_pupils; m text; c text; n int; n2 int; r jsonb; e jsonb; f bigint; begin
  if not public.guta_x_boss(tk) then return public.guta_x_err('Увійди як учитель') || '{"login":1}'; end if; x := coalesce(x, '{}'); select * into s from public.guta_settings where id = 1; m := public.guta_x_line(x->>'name', 28);
  if op = 'rev' then return jsonb_build_object('ok', 1, 'rev', s.rev, 'seq', (select coalesce(max(seq), 0) from public.guta_answers), 'seen', (select floor(extract(epoch from max(seen))) from public.guta_pupils)); end if;
  if op = 'state' then update public.guta_sessions set seen = now() where hash = public.guta_x_hash(tk) and seen < now() - interval '1 hour'; delete from public.guta_groups where del < now() - interval '30 days'; delete from public.guta_pupils where del < now() - interval '30 days';
    return jsonb_build_object('ok', 1, 'id', s.jid, 'rev', s.rev, 'copied', floor(extract(epoch from s.copied)), 'now', floor(extract(epoch from now())),
      'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'open', open, 'code', code, 'at', floor(extract(epoch from at)))), '[]') from public.guta_groups where del is null),
      'pupils', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'g', z.group_id, 'name', z.name, 'nick', z.nick, 'self', z.self, 'set', z.pin is not null, 'note', z.note, 'at', floor(extract(epoch from z.at)), 'dev', (select count(*) from public.guta_sessions d where d.pupil_id = z.id), 'sv', z.sv - array['q', 'seen', 'tot', 'topics', 'beasts', 'stars', 'atlas'])), '[]') from public.guta_pupils z join public.guta_groups q on q.id = z.group_id where z.del is null and q.del is null),
      'trash', (select coalesce(jsonb_agg(v order by v->>'del' desc), '[]') from (select jsonb_build_object('k', 'g', 'id', id, 'name', name, 'n', (select count(*) from public.guta_pupils z where z.group_id = q.id), 'del', floor(extract(epoch from del))) v from public.guta_groups q where del is not null union all select jsonb_build_object('k', 'p', 'id', z.id, 'name', z.name, 'gn', q.name, 'del', floor(extract(epoch from z.del))) from public.guta_pupils z join public.guta_groups q on q.id = z.group_id where z.del is not null and q.del is null) t)); end if;
  if op = 'rows' then f := coalesce((x->>'from')::bigint, 0); select jsonb_agg(jsonb_build_array(z.pupil_id, z.t, z.q, z.pick, z.ms, z.src) order by z.seq), max(z.seq) into r, f from (select * from public.guta_answers where seq > f order by seq limit 10000) z; return jsonb_build_object('ok', 1, 'a', coalesce(r, '[]'), 'seq', f, 'more', coalesce(jsonb_array_length(r), 0) = 10000); end if;
  if op = 'copy' then return jsonb_build_object('ok', 1, 'd', jsonb_build_object('v', 2, 'id', s.jid, 'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'open', open, 'code', code, 'at', floor(extract(epoch from at)))), '[]') from public.guta_groups where del is null), 'pupils', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', z.id, 'g', z.group_id, 'name', z.name, 'nick', z.nick, 'ph', z.pin, 'note', z.note, 'at', floor(extract(epoch from z.at)))) || case when z.sv is null then '{}' else jsonb_build_object('sv', z.sv) end), '[]') from public.guta_pupils z join public.guta_groups q on q.id = z.group_id where z.del is null and q.del is null))); end if;
  if op = 'copied' then update public.guta_settings set copied = now() where id = 1; return '{"ok":1}'; end if;
  if x ? 'g' then select * into g from public.guta_groups where id = x->>'g'; if g.id is null and op not in ('load', 'addrows') then return public.guta_x_err('Групи немає'); end if; end if; if x ? 'p' then select * into p from public.guta_pupils where id = x->>'p'; if p.id is null then return public.guta_x_err('Учня немає'); end if; end if;
  if op in ('group', 'gname') then if m = '' then return public.guta_x_err('Дай групі назву'); end if; if exists (select 1 from public.guta_groups where del is null and lower(name) = lower(m) and id is distinct from g.id) then return public.guta_x_err('Група з такою назвою вже є'); end if; end if;
  case op
    when 'group' then if (select count(*) from public.guta_groups where del is null) >= 40 then return public.guta_x_err('Забагато груп'); end if; c := public.guta_x_id(); insert into public.guta_groups(id, name, code, open) values (c, m, public.guta_x_code(8), coalesce(x->>'open', 'true') <> 'false'); n := public.guta_x_names(c, x->'names'); r := jsonb_build_object('g', c, 'n', n);
    when 'gname' then update public.guta_groups set name = m where id = g.id;
    when 'gopen' then update public.guta_groups set open = coalesce(x->>'on', '') = 'true' where id = g.id;
    when 'gcode' then update public.guta_groups set code = public.guta_x_code(8) where id = g.id;
    when 'gdel' then update public.guta_groups set del = now() where id = g.id;
    when 'names' then r := jsonb_build_object('n', public.guta_x_names(g.id, x->'names'));
    when 'pname' then if m = '' then return public.guta_x_err('Напиши ім’я'); end if; update public.guta_pupils set name = m where id = p.id;
    when 'pnote' then update public.guta_pupils set note = nullif(btrim(left(coalesce(x->>'note', ''), 1000)), '') where id = p.id;
    when 'pmove' then update public.guta_pupils set group_id = g.id where id = p.id;
    when 'ppin' then update public.guta_pupils set pin = null, fails = 0, till = null where id = p.id; delete from public.guta_sessions where pupil_id = p.id;
    when 'pdel' then update public.guta_pupils set del = now() where id = p.id;
    when 'back' then if x ? 'g' then if exists (select 1 from public.guta_groups where del is null and lower(name) = lower(g.name)) then return public.guta_x_err('Група з такою назвою вже є. Перейменуй її й повтори'); end if; update public.guta_groups set del = null where id = g.id; else update public.guta_pupils set del = null where id = p.id; end if;
    when 'perm' then if x ? 'g' then delete from public.guta_groups where id = g.id and del is not null; else delete from public.guta_pupils where id = p.id and del is not null; end if;
    when 'load' then n := 0; -- групи та профілі з копії: наявні не чіпаємо, лише доповнюємо поступ
      for e in select jsonb_array_elements(case when jsonb_typeof(x->'groups') = 'array' then x->'groups' else '[]' end) loop c := public.guta_x_norm(e->>'code'); if coalesce(e->>'id', '') ~ '^[a-z0-9]{1,20}$' then insert into public.guta_groups(id, name, code, open, at) values (e->>'id', coalesce(nullif(public.guta_x_line(e->>'name', 28), ''), 'Група'), case when c ~ '^[A-Z0-9]{8}$' and not exists (select 1 from public.guta_groups where code = c) then c else public.guta_x_code(8) end, coalesce(e->>'open', 'true') <> 'false', to_timestamp(coalesce((e->>'at')::numeric, extract(epoch from now()))::double precision)) on conflict (id) do nothing; end if; end loop;
      for e in select jsonb_array_elements(case when jsonb_typeof(x->'pupils') = 'array' then x->'pupils' else '[]' end) loop if coalesce(e->>'id', '') ~ '^[a-z0-9]{1,20}$' and exists (select 1 from public.guta_groups where id = e->>'g') then
        insert into public.guta_pupils(id, group_id, name, nick, pin, self, note, sv, at) values (e->>'id', e->>'g', coalesce(nullif(public.guta_x_line(e->>'name', 28), ''), 'Учень'), nullif(public.guta_x_line(e->>'nick', 14), ''), case when e->>'ph' ~ '^\$2[abxy]?\$\d\d\$.{53}$' then e->>'ph' end, false, nullif(left(e->>'note', 1000), ''), case when jsonb_typeof(e->'sv') = 'object' then e->'sv' end, to_timestamp(coalesce((e->>'at')::numeric, extract(epoch from now()))::double precision)) on conflict (id) do nothing; get diagnostics n2 = row_count; n := n + n2;
        if n2 = 0 and jsonb_typeof(e->'sv') = 'object' then update public.guta_pupils set sv = public.guta_x_merge(coalesce(sv, '{}'), e->'sv') where id = e->>'id'; end if; end if; end loop; r := jsonb_build_object('pupils', n);
    when 'addrows' then insert into public.guta_answers(pupil_id, t, q, pick, ms, src) select e2->>0, (e2->>1)::bigint, e2->>2, (e2->>3)::smallint, least(600000, greatest(0, round((e2->>4)::numeric)))::int, (e2->>5)::smallint from jsonb_array_elements(x->'rows') e2 where (e2->>1)::numeric between 1600000000 and extract(epoch from now()) + 86400 and e2->>2 ~ '^[a-z0-9.]{1,16}$' and (e2->>3) in ('0', '1', '2', '3') and (e2->>5) in ('1', '2', '3', '4', '5') and exists (select 1 from public.guta_pupils z where z.id = e2->>0) on conflict do nothing; get diagnostics n = row_count; r := jsonb_build_object('rows', n);
    else return public.guta_x_err('Невідома дія'); end case;
  perform public.guta_x_bump(); return '{"ok":1}'::jsonb || coalesce(r, '{}'); end $$;

-- ---------- Уроки вчителя: власні запитання й малюнки ----------
-- Ідентифікатор уроку довгий і випадковий: хто його знає (кімната, список групи), той може відкрити урок. Список усіх уроків бачить лише вчитель.
create table if not exists public.guta_lessons (
  id text primary key, name text not null, topic text, bank jsonb not null default '[]', qs jsonb not null default '[]', groups jsonb, home boolean not null default true,
  at timestamptz not null default now(), upd timestamptz not null default now(), del timestamptz);
create table if not exists public.guta_pics (id text primary key, data text not null, at timestamptz not null default now());
alter table public.guta_lessons enable row level security; alter table public.guta_pics enable row level security;
revoke all on public.guta_lessons, public.guta_pics from public, anon, authenticated;
comment on table public.guta_lessons is 'Гута: уроки вчителя. bank — запитання з гри, qs — власні, groups — кому видно вдома (null — усім), del — у кошику 30 днів';
comment on table public.guta_pics is 'Гута: малюнки до запитань, стиснуті в браузері вчителя. Нічиї прибираються самі';
create or replace function public.guta_x_ms(t timestamptz) returns bigint language sql immutable set search_path = '' as $$ select floor(extract(epoch from t) * 1000)::bigint $$;
create or replace function public.guta_x_les(l public.guta_lessons, boss boolean) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', l.id, 'name', l.name, 'topic', l.topic, 'bank', l.bank, 'upd', public.guta_x_ms(l.upd), 'qs', case when boss then l.qs else (select coalesce(jsonb_agg(e order by i), '[]') from jsonb_array_elements(l.qs) with ordinality z(e, i) where not (e ? 'x')) end)
    || case when boss then jsonb_build_object('groups', l.groups, 'home', l.home, 'at', floor(extract(epoch from l.at)), 'del', floor(extract(epoch from l.del))) else '{}' end $$;
/* Малюнки, яких уже немає в жодному уроці. День запасу: малюнок надходить раніше за урок. */
create or replace function public.guta_x_pics() returns void language sql volatile set search_path = '' as $$ delete from public.guta_pics p where p.at < now() - interval '1 day' and not exists (select 1 from public.guta_lessons l where position(p.id in l.qs::text) > 0) $$;
create or replace function public.guta_les(op text, x jsonb default '{}', tk text default null) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare l public.guta_lessons; gid text; r jsonb; v text; m text; n int; begin
  if x is null or jsonb_typeof(x) <> 'object' or length(x::text) > 400000 then return public.guta_x_err('Забагато даних'); end if;
  if op = 'get' then select * into l from public.guta_lessons where id = x->>'id' and del is null; if l.id is null then return public.guta_x_err('Такого уроку вже немає') || '{"gone":1}'; end if; return jsonb_build_object('ok', 1, 'l', public.guta_x_les(l, false)); end if;
  if op = 'pic' then if jsonb_typeof(x->'ids') is distinct from 'array' then return public.guta_x_err('Не зрозуміло'); end if;
    select coalesce(jsonb_object_agg(id, data), '{}') into r from public.guta_pics where id in (select jsonb_array_elements_text(x->'ids') limit 6); return jsonb_build_object('ok', 1, 'p', r); end if;
  if op = 'mine' then select z.group_id into gid from public.guta_pupils z join public.guta_sessions s on s.pupil_id = z.id where s.hash = public.guta_x_hash(x->>'tok') and z.id = x->>'id' and z.del is null; if gid is null then return public.guta_x_err('Увійди в профіль ще раз') || '{"gone":1}'; end if;
    select coalesce(jsonb_agg(public.guta_x_les(z, false) order by z.at desc), '[]') into r from (select * from public.guta_lessons q where q.del is null and q.home and (q.groups is null or q.groups ? gid) order by q.at desc limit 60) z; return jsonb_build_object('ok', 1, 'L', r); end if;
  if not public.guta_x_boss(tk) then return public.guta_x_err('Увійди як учитель') || '{"login":1}'; end if;
  if op = 'all' then delete from public.guta_lessons where del < now() - interval '30 days'; select md5(coalesce(string_agg(id || public.guta_x_ms(upd) || coalesce(public.guta_x_ms(del)::text, ''), ',' order by id), '')) into v from public.guta_lessons; if v = x->>'v' then return jsonb_build_object('ok', 1, 'v', v, 'same', 1); end if;
    select coalesce(jsonb_agg(public.guta_x_les(z, true) order by z.at desc), '[]') into r from public.guta_lessons z; return jsonb_build_object('ok', 1, 'v', v, 'L', r); end if;
  if op in ('put', 'add') then v := x->>'data'; if coalesce(v, '') !~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$' or length(v) > 260000 then return public.guta_x_err('Малюнок не підійшов: завеликий або незнайомий формат'); end if;
    if (select coalesce(sum(length(data)), 0) from public.guta_pics) > 80000000 then return public.guta_x_err('Місце для малюнків закінчилося. Видали старі уроки'); end if; m := case when op = 'add' and x->>'id' ~ '^[a-f0-9]{12}$' then x->>'id' else public.guta_x_id() end; insert into public.guta_pics(id, data) values (m, v) on conflict (id) do nothing; return jsonb_build_object('ok', 1, 'id', m); end if;
  if x ? 'id' and op <> 'load' then select * into l from public.guta_lessons where id = x->>'id' for update; if l.id is null then return public.guta_x_err('Такого уроку вже немає'); end if; end if;
  if op in ('save', 'load') then m := public.guta_x_line(x->>'name', 60); if length(m) < 2 then return public.guta_x_err('Дай уроку назву'); end if; if x->>'topic' is not null and x->>'topic' not in ('nature', 'shadow', 'mirror', 'refract', 'wave', 'color') then return public.guta_x_err('Не зрозуміло'); end if;
    if jsonb_typeof(x->'bank') is distinct from 'array' or jsonb_typeof(x->'qs') is distinct from 'array' or coalesce(jsonb_typeof(x->'groups'), 'null') not in ('null', 'array') then return public.guta_x_err('Не зрозуміло'); end if;
    if jsonb_array_length(x->'bank') > 300 or jsonb_array_length(x->'qs') > 200 or (select count(*) from jsonb_array_elements(x->'qs') e where not e ? 'x') > 80 or length((x->'qs')::text) > 200000 then return public.guta_x_err('В уроці вже забагато завдань. Створи ще один'); end if;
    if exists (select 1 from jsonb_array_elements(x->'bank') e where jsonb_typeof(e) <> 'string' or e#>>'{}' !~ '^[a-z0-9.]{1,16}$') or exists (select 1 from jsonb_array_elements(x->'qs') e where jsonb_typeof(e) <> 'object' or coalesce(e->>'id', '') !~ '^u\.[a-z0-9]{6,12}$') then return public.guta_x_err('Не зрозуміло'); end if;
    if l.id is not null and x->>'upd' is not null and (x->>'upd')::numeric <> public.guta_x_ms(l.upd) then return public.guta_x_err('Урок щойно змінили в іншому вікні. Відкрий його ще раз') || '{"old":1}'; end if;
    if l.id is null then if (select count(*) from public.guta_lessons) >= 300 then return public.guta_x_err('Забагато уроків. Видали старі'); end if; m := case when op = 'load' and x->>'id' ~ '^[a-z0-9]{6,20}$' then x->>'id' else public.guta_x_id() end;
      insert into public.guta_lessons(id, name, topic, bank, qs, groups, home) values (m, public.guta_x_line(x->>'name', 60), x->>'topic', x->'bank', x->'qs', nullif(x->'groups', 'null'), coalesce(x->>'home', 'true') <> 'false') on conflict (id) do nothing; select * into l from public.guta_lessons where id = m;
    else update public.guta_lessons set name = m, topic = x->>'topic', bank = x->'bank', qs = x->'qs', groups = nullif(x->'groups', 'null'), home = coalesce(x->>'home', 'true') <> 'false', upd = greatest(clock_timestamp(), upd + interval '2 milliseconds') where id = l.id returning * into l; perform public.guta_x_pics(); end if;
  elsif op = 'del' then update public.guta_lessons set del = now() where id = l.id returning * into l;
  elsif op = 'back' then update public.guta_lessons set del = null where id = l.id returning * into l;
  elsif op = 'perm' then delete from public.guta_lessons where id = l.id and del is not null; perform public.guta_x_pics();
  else return public.guta_x_err('Невідома дія'); end if;
  perform public.guta_x_bump(); return jsonb_build_object('ok', 1, 'l', public.guta_x_les(l, true)); end $$;

-- ---------- Обмеження для функції guta-turn (викликає лише сама функція, із секретним ключем) ----------
create or replace function public.guta_x_turn(ip text) returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare h text := 'v:' || to_char(now(), 'MMDDHH24') || ':' || left(public.guta_x_hash(ip), 16); d text := 'v:' || to_char(now(), 'MMDD'); a int; b int; begin
  insert into public.guta_guard as z (k, n) values (h, 1) on conflict (k) do update set n = z.n + 1, at = now() returning n into a; if a > 150 then return false; end if;
  insert into public.guta_guard as z (k, n) values (d, 1) on conflict (k) do update set n = z.n + 1, at = now() returning n into b;
  if b % 50 = 1 then delete from public.guta_guard where at < now() - interval '2 days'; end if; return b <= 1500; end $$;

-- ---------- Сезони й нагороди ----------
/* Розділ для кожної групи свій: коли завершено, коли вручено, які теми вже були на уроках. snap — трійка й місця для учнів. */
create table if not exists public.guta_seasons (
  group_id text not null references public.guta_groups(id) on delete cascade, ch text not null, start timestamptz, stop timestamptz, done timestamptz, snap jsonb, tps jsonb not null default '{}', primary key (group_id, ch));
create table if not exists public.guta_awards (
  pupil_id text not null references public.guta_pupils(id) on delete cascade, ch text not null, kind text not null, place smallint, pts smallint, at timestamptz not null default now(), primary key (pupil_id, ch, kind));
alter table public.guta_seasons enable row level security; alter table public.guta_awards enable row level security;
revoke all on public.guta_seasons, public.guta_awards from public, anon, authenticated;
comment on table public.guta_seasons is 'Гута: перебіг розділів по групах'; comment on table public.guta_awards is 'Гута: нагороди учнів. Їх вручає лише вчитель';
create or replace function public.guta_x_sea(s public.guta_seasons) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('g', s.group_id, 'ch', s.ch, 'start', floor(extract(epoch from s.start)), 'stop', floor(extract(epoch from s.stop)), 'done', floor(extract(epoch from s.done)), 'snap', s.snap, 'tps', s.tps) $$;
create or replace function public.guta_sea(op text, x jsonb default '{}', tk text default null) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare p public.guta_pupils; s public.guta_seasons; r jsonb; a jsonb; c text; k text; f numeric; begin
  if x is null or jsonb_typeof(x) <> 'object' or length(x::text) > 200000 then return public.guta_x_err('Не зрозуміло'); end if; c := x->>'ch';
  if op = 'mine' then select z.* into p from public.guta_pupils z join public.guta_sessions q on q.pupil_id = z.id where q.hash = public.guta_x_hash(x->>'tok') and z.id = x->>'id' and z.del is null; if p.id is null then return public.guta_x_err('Увійди в профіль ще раз') || '{"gone":1}'; end if;
    select coalesce(jsonb_agg((public.guta_x_sea(z) - array['g', 'snap']) || jsonb_build_object('n', z.snap->'n', 'top', z.snap->'top', 'at', z.snap->'at', 'me', z.snap->'r'->p.id)), '[]') into r from public.guta_seasons z where z.group_id = p.group_id;
    select coalesce(jsonb_agg(jsonb_build_object('ch', z.ch, 'k', z.kind, 'place', z.place, 'pts', z.pts, 'at', floor(extract(epoch from z.at))) order by z.at), '[]') into a from public.guta_awards z where z.pupil_id = p.id; return jsonb_build_object('ok', 1, 'S', r, 'A', a); end if;
  if not public.guta_x_boss(tk) then return public.guta_x_err('Увійди як учитель') || '{"login":1}'; end if;
  if op = 'all' then select coalesce(jsonb_agg(public.guta_x_sea(z)), '[]') into r from public.guta_seasons z; select coalesce(jsonb_agg(jsonb_build_object('p', z.pupil_id, 'ch', z.ch, 'k', z.kind, 'place', z.place, 'pts', z.pts, 'at', floor(extract(epoch from z.at)))), '[]') into a from public.guta_awards z; return jsonb_build_object('ok', 1, 'S', r, 'A', a); end if;
  if op = 'load' then
    insert into public.guta_seasons(group_id, ch, start, stop, done, snap, tps) select e->>'g', e->>'ch', to_timestamp((e->>'start')::double precision), to_timestamp((e->>'stop')::double precision), to_timestamp((e->>'done')::double precision), nullif(e->'snap', 'null'), case when jsonb_typeof(e->'tps') = 'object' then e->'tps' else '{}' end from jsonb_array_elements(case when jsonb_typeof(x->'S') = 'array' then x->'S' else '[]' end) e where e->>'ch' ~ '^r[a-z0-9]{1,5}$' and exists (select 1 from public.guta_groups where id = e->>'g') on conflict do nothing;
    insert into public.guta_awards(pupil_id, ch, kind, place, pts, at) select e->>'p', e->>'ch', e->>'k', (e->>'place')::smallint, (e->>'pts')::smallint, to_timestamp(coalesce((e->>'at')::double precision, extract(epoch from now()))) from jsonb_array_elements(case when jsonb_typeof(x->'A') = 'array' then x->'A' else '[]' end) e where e->>'ch' ~ '^r[a-z0-9]{1,5}$' and e->>'k' ~ '^[a-z]$' and exists (select 1 from public.guta_pupils where id = e->>'p') on conflict do nothing; perform public.guta_x_bump(); return '{"ok":1}'; end if;
  if coalesce(c, '') !~ '^r[a-z0-9]{1,5}$' or not exists (select 1 from public.guta_groups where id = x->>'g' and del is null) then return public.guta_x_err('Групи немає'); end if;
  insert into public.guta_seasons(group_id, ch) values (x->>'g', c) on conflict do nothing; select * into s from public.guta_seasons where group_id = x->>'g' and ch = c for update;
  if op = 'topic' then k := x->>'tp'; if coalesce(k, '') !~ '^(all|[a-z]{3,10}|l:[a-z0-9]{6,20})$' then return public.guta_x_err('Не зрозуміло'); end if; if (select count(*) from jsonb_object_keys(s.tps)) > 200 then s.tps := '{}'; end if; f := floor(extract(epoch from now())); update public.guta_seasons set tps = s.tps || jsonb_build_object(k, f) where group_id = s.group_id and ch = c returning * into s;
  elsif op = 'snap' then if jsonb_typeof(x->'snap') is distinct from 'object' or length((x->'snap')::text) > 20000 then return public.guta_x_err('Не зрозуміло'); end if; update public.guta_seasons set snap = (x->'snap') || jsonb_build_object('at', floor(extract(epoch from now()))) where group_id = s.group_id and ch = c returning * into s; return jsonb_build_object('ok', 1, 's', public.guta_x_sea(s)); -- лічильник змін не чіпаємо: інакше кабінет оновлював би себе без кінця
  elsif op = 'stop' then update public.guta_seasons set stop = coalesce(stop, now()) where group_id = s.group_id and ch = c returning * into s;
  elsif op = 'back' then if s.done is not null then return public.guta_x_err('Нагороди вже вручено. Спершу скасуй вручення'); end if; update public.guta_seasons set stop = null where group_id = s.group_id and ch = c returning * into s;
  elsif op = 'give' then if jsonb_typeof(x->'L') is distinct from 'array' then return public.guta_x_err('Не зрозуміло'); end if;
    insert into public.guta_awards(pupil_id, ch, kind, place, pts) select e->>0, c, e->>1, (e->>2)::smallint, (e->>3)::smallint from jsonb_array_elements(x->'L') e where jsonb_typeof(e) = 'array' and e->>1 ~ '^[a-z]$' and e->>2 ~ '^\d{1,3}$' and e->>3 ~ '^\d{1,3}$' and exists (select 1 from public.guta_pupils z where z.id = e->>0 and z.group_id = s.group_id) on conflict do nothing; update public.guta_seasons set stop = coalesce(stop, now()), done = coalesce(done, now()) where group_id = s.group_id and ch = c returning * into s;
  elsif op = 'take' then delete from public.guta_awards where ch = c and pupil_id in (select id from public.guta_pupils where group_id = s.group_id); update public.guta_seasons set done = null where group_id = s.group_id and ch = c returning * into s;
  else return public.guta_x_err('Невідома дія'); end if; perform public.guta_x_bump(); return jsonb_build_object('ok', 1, 's', public.guta_x_sea(s)); end $$;

-- ---------- Права: ззовні доступні лише п'ять функцій ----------
do $$ declare f record; begin for f in select p.oid::regprocedure::text sig, p.proname from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'guta\_%' loop
  execute format('revoke all on function %s from public, anon, authenticated', f.sig); if f.proname in ('guta_pub', 'guta_teach', 'guta_adm', 'guta_les', 'guta_sea') then execute format('grant execute on function %s to anon, authenticated', f.sig); end if; end loop; end $$;
insert into public.guta_settings(id, jid) values (1, public.guta_x_id()) on conflict (id) do nothing;
grant execute on function public.guta_x_turn(text) to service_role;
