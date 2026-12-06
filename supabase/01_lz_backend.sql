-- LIVEEZE backend (Supabase project ojshkwpvkzrkiwannqkk, shared with the Skilleaze / muneezahmed.com trackers).
-- Everything is prefixed lz_. Tables have RLS on with no policies: they are reached only through the
-- SECURITY DEFINER functions below. Public site: lz_track, lz_web_enquiry. Admin: token from lz_login.
-- Safe to run twice.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- tables
create table if not exists lz_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  sid text, ev text, path text, ref text, src text, med text, camp text, dev text, tz text,
  value numeric, currency text, tags jsonb, meta jsonb, lat numeric, lon numeric, city text, country text);
create index if not exists lz_events_at on lz_events (at);
create index if not exists lz_events_sid on lz_events (sid);

create table if not exists lz_users (
  id uuid primary key default gen_random_uuid(),
  username text unique not null,
  name text not null,
  role text not null default 'sales' check (role in ('admin','sales','marketing')),
  pass_hash text not null,
  active boolean not null default true,
  must_change_pw boolean not null default false,
  created_at timestamptz not null default now(),
  last_login timestamptz);

create table if not exists lz_sessions (
  token_hash text primary key,
  user_id uuid not null references lz_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days');

create sequence if not exists lz_enq_seq;
create table if not exists lz_enquiries (
  id text primary key default ('E' || lpad(nextval('lz_enq_seq')::text, 4, '0')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text, phone text, email text, city text, country text,
  source text not null default 'Manual',
  campaign text,
  service text,
  project_type text,
  budget text,
  message text,
  status text not null default 'New'
    check (status in ('New','Contacted','Follow-up','Meeting','Quotation sent','Negotiation','Converted','Lost')),
  assigned_to uuid references lz_users(id),
  next_follow_up date,
  lost_reason text,
  order_id text,
  created_by uuid references lz_users(id),
  sid text,
  meta jsonb not null default '{}'::jsonb);
create index if not exists lz_enq_created on lz_enquiries (created_at);
create index if not exists lz_enq_status on lz_enquiries (status);

create table if not exists lz_enquiry_log (
  id bigint generated always as identity primary key,
  enquiry_id text not null references lz_enquiries(id) on delete cascade,
  at timestamptz not null default now(),
  by_user uuid references lz_users(id),
  kind text not null default 'note' check (kind in ('note','call','whatsapp','email','meeting','status','system')),
  status text,
  text text);
create index if not exists lz_enq_log_e on lz_enquiry_log (enquiry_id, at);

create sequence if not exists lz_order_seq;
create table if not exists lz_orders (
  id text primary key default ('LZ-' || lpad(nextval('lz_order_seq')::text, 4, '0')),
  enquiry_id text references lz_enquiries(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  order_date date not null default current_date,
  client_name text not null,
  phone text, email text, city text, country text,
  services text[] not null default '{}',
  package text,
  currency text not null default 'INR' check (currency in ('INR','AED')),
  amount numeric not null default 0,
  discount numeric not null default 0,
  status text not null default 'Confirmed'
    check (status in ('Confirmed','In design','Draft shared','Revisions','Delivered','Completed','On hold','Cancelled')),
  due_date date,
  assigned_to uuid references lz_users(id),
  source text,
  notes text,
  created_by uuid references lz_users(id));
create index if not exists lz_orders_date on lz_orders (order_date);

create table if not exists lz_payments (
  id bigint generated always as identity primary key,
  order_id text not null references lz_orders(id) on delete cascade,
  date date not null default current_date,
  amount numeric not null,
  currency text not null default 'INR' check (currency in ('INR','AED')),
  method text,
  note text,
  created_by uuid references lz_users(id),
  created_at timestamptz not null default now());

create table if not exists lz_order_log (
  id bigint generated always as identity primary key,
  order_id text not null references lz_orders(id) on delete cascade,
  at timestamptz not null default now(),
  by_user uuid references lz_users(id),
  text text);

create table if not exists lz_ad_spend (
  id bigint generated always as identity primary key,
  date date not null,
  platform text not null default 'Meta',
  campaign text,
  currency text not null default 'INR' check (currency in ('INR','AED')),
  amount numeric not null default 0,
  leads integer not null default 0,
  messages integer not null default 0,
  note text,
  created_by uuid references lz_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
create index if not exists lz_ad_date on lz_ad_spend (date);

create table if not exists lz_settings (key text primary key, value jsonb not null, updated_at timestamptz default now());
insert into lz_settings (key, value) values
  ('aed_to_inr', '25.9'::jsonb),
  ('services', '["3D visualisation","Interior design","Exterior design","Space planning","2D plans","3D walkthrough video","Turnkey","Contracting","Consultation"]'::jsonb),
  ('sources', '["Website form","WhatsApp","Instagram","Facebook","Google","Meta Ads","Google Ads","Referral","Walk-in","Phone call","Manual"]'::jsonb)
on conflict (key) do nothing;

alter table lz_events enable row level security;
alter table lz_users enable row level security;
alter table lz_sessions enable row level security;
alter table lz_enquiries enable row level security;
alter table lz_enquiry_log enable row level security;
alter table lz_orders enable row level security;
alter table lz_payments enable row level security;
alter table lz_order_log enable row level security;
alter table lz_ad_spend enable row level security;
alter table lz_settings enable row level security;

-- ---------------------------------------------------------------- auth helpers
create or replace function lz_hash(t text) returns text language sql immutable
set search_path = public, extensions as $fn$ select encode(extensions.digest(t, 'sha256'), 'hex') $fn$;

create or replace function lz_new_token(p_uid uuid) returns text language plpgsql security definer
set search_path = public, extensions as $fn$
declare tok text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  insert into lz_sessions (token_hash, user_id) values (lz_hash(tok), p_uid);
  delete from lz_sessions where expires_at < now();
  update lz_users set last_login = now() where id = p_uid;
  return tok;
end $fn$;

-- returns the signed-in user or raises
create or replace function lz_auth(p_tok text, p_roles text[] default null) returns lz_users language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users;
begin
  select lz_users.* into u from lz_sessions s join lz_users on lz_users.id = s.user_id
   where s.token_hash = lz_hash(coalesce(p_tok,'')) and s.expires_at > now() and lz_users.active;
  if u.id is null then raise exception 'SESSION_EXPIRED'; end if;
  if p_roles is not null and not (u.role = any(p_roles)) then raise exception 'NOT_ALLOWED'; end if;
  return u;
end $fn$;

create or replace function lz_user_json(u lz_users) returns json language sql stable as $fn$
  select json_build_object('id', u.id, 'username', u.username, 'name', u.name, 'role', u.role, 'must_change_pw', u.must_change_pw) $fn$;

create or replace function lz_needs_setup() returns boolean language sql security definer
set search_path = public as $fn$ select not exists (select 1 from lz_users) $fn$;

-- first run only: creates the owner (admin) account with the password the owner types
create or replace function lz_setup(p_user text, p_name text, p_pass text) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users;
begin
  perform pg_advisory_xact_lock(hashtext('lz_setup'));
  if exists (select 1 from lz_users) then raise exception 'ALREADY_SET_UP'; end if;
  if length(coalesce(p_pass,'')) < 8 then raise exception 'PASSWORD_TOO_SHORT'; end if;
  insert into lz_users (username, name, role, pass_hash)
  values (lower(trim(p_user)), trim(p_name), 'admin', extensions.crypt(p_pass, extensions.gen_salt('bf')))
  returning * into u;
  return json_build_object('token', lz_new_token(u.id), 'user', lz_user_json(u));
end $fn$;

create or replace function lz_login(p_user text, p_pass text) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users;
begin
  select * into u from lz_users where username = lower(trim(p_user)) and active;
  if u.id is null or u.pass_hash <> extensions.crypt(p_pass, u.pass_hash) then
    perform pg_sleep(0.6); raise exception 'WRONG_LOGIN';
  end if;
  return json_build_object('token', lz_new_token(u.id), 'user', lz_user_json(u));
end $fn$;

create or replace function lz_logout(p_tok text) returns void language sql security definer
set search_path = public, extensions as $fn$ delete from lz_sessions where token_hash = lz_hash(coalesce(p_tok,'')) $fn$;

create or replace function lz_me(p_tok text) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok);
begin return lz_user_json(u); end $fn$;

create or replace function lz_change_password(p_tok text, p_old text, p_new text) returns void language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok);
begin
  if u.pass_hash <> extensions.crypt(p_old, u.pass_hash) then raise exception 'WRONG_PASSWORD'; end if;
  if length(coalesce(p_new,'')) < 8 then raise exception 'PASSWORD_TOO_SHORT'; end if;
  update lz_users set pass_hash = extensions.crypt(p_new, extensions.gen_salt('bf')), must_change_pw = false where id = u.id;
end $fn$;

-- ---------------------------------------------------------------- public site
create or replace function lz_track(p jsonb) returns void language plpgsql security definer
set search_path = public, extensions as $fn$
begin
  if p is null or length(p::text) > 6000 then return; end if;
  insert into lz_events (sid, ev, path, ref, src, med, camp, dev, tz, value, currency, tags, meta, lat, lon, city, country)
  values (left(p->>'sid',64), left(p->>'ev',40), left(p->>'path',200), left(p->>'ref',200),
          left(p->>'src',80), left(p->>'med',80), left(p->>'camp',120), left(p->>'dev',20), left(p->>'tz',60),
          case when coalesce(p->>'value','') ~ '^-?[0-9]+(\.[0-9]+)?$' then (p->>'value')::numeric end, left(p->>'currency',8),
          case when jsonb_typeof(p->'tags')='object' then p->'tags' end,
          case when jsonb_typeof(p->'meta')='object' then p->'meta' end,
          case when coalesce(p->>'lat','') ~ '^-?[0-9]+(\.[0-9]+)?$' then round((p->>'lat')::numeric,2) end,
          case when coalesce(p->>'lon','') ~ '^-?[0-9]+(\.[0-9]+)?$' then round((p->>'lon')::numeric,2) end,
          left(p->>'city',60), left(p->>'country',60));
end $fn$;

-- website contact form -> CRM enquiry (rate-limited per session)
create or replace function lz_web_enquiry(p jsonb) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare e lz_enquiries; s text := left(coalesce(p->>'sid',''),64);
begin
  if p is null or length(p::text) > 8000 then raise exception 'INVALID'; end if;
  if coalesce(p->>'hp','') <> '' then return json_build_object('ok', true); end if;  -- honeypot
  if length(trim(coalesce(p->>'name',''))) < 2 or (coalesce(p->>'email','') = '' and coalesce(p->>'phone','') = '') then raise exception 'INVALID'; end if;
  if s <> '' and (select count(*) from lz_enquiries where sid = s and created_at > now() - interval '1 hour') >= 5 then raise exception 'TOO_MANY'; end if;
  if (select count(*) from lz_enquiries where source = 'Website form' and created_at > now() - interval '10 minutes') >= 30 then raise exception 'TOO_MANY'; end if;
  insert into lz_enquiries (name, phone, email, city, source, campaign, project_type, message, sid, meta)
  values (left(trim(p->>'name'),120), left(trim(p->>'phone'),40), left(lower(trim(p->>'email')),160), left(trim(p->>'location'),120),
          'Website form', left(nullif(p->>'camp',''),120), left(p->>'type',60), left(p->>'message',3000), nullif(s,''),
          jsonb_build_object('src', left(p->>'src',80), 'med', left(p->>'med',80), 'term', left(p->>'term',120), 'ref', left(p->>'ref',200), 'page', left(p->>'page',200)))
  returning * into e;
  insert into lz_enquiry_log (enquiry_id, kind, text) values (e.id, 'system', 'Enquiry received from the website contact form');
  if s <> '' then
    insert into lz_events (sid, ev, path) values (s, 'enquiry_form', left(p->>'page',200));
  end if;
  return json_build_object('ok', true, 'id', e.id);
end $fn$;

-- ---------------------------------------------------------------- settings & team
create or replace function lz_settings_get(p_tok text) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok);
begin
  return json_build_object(
    'settings', (select json_object_agg(key, value) from lz_settings),
    'users', (select json_agg(json_build_object('id', id, 'name', name, 'username', username, 'role', role, 'active', active) order by name) from lz_users),
    'me', lz_user_json(u));
end $fn$;

create or replace function lz_settings_save(p_tok text, p_key text, p_value jsonb) returns void language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin']);
begin
  if p_key not in ('aed_to_inr','services','sources') then raise exception 'INVALID'; end if;
  insert into lz_settings (key, value, updated_at) values (p_key, p_value, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $fn$;

create or replace function lz_users_list(p_tok text) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin']);
begin
  return coalesce((select json_agg(json_build_object('id', id, 'username', username, 'name', name, 'role', role, 'active', active,
      'created_at', created_at, 'last_login', last_login, 'must_change_pw', must_change_pw) order by created_at) from lz_users), '[]'::json);
end $fn$;

-- create or edit a staff login. p: {id?, username, name, role, active, password?}
create or replace function lz_user_save(p_tok text, p jsonb) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin']); r lz_users; pw text := coalesce(p->>'password','');
begin
  if pw <> '' and length(pw) < 8 then raise exception 'PASSWORD_TOO_SHORT'; end if;
  if coalesce(p->>'id','') = '' then
    if pw = '' then raise exception 'PASSWORD_REQUIRED'; end if;
    insert into lz_users (username, name, role, pass_hash, must_change_pw)
    values (lower(trim(p->>'username')), trim(p->>'name'), coalesce(p->>'role','sales'), extensions.crypt(pw, extensions.gen_salt('bf')), true)
    returning * into r;
  else
    if (p->>'id')::uuid = u.id and (coalesce(p->>'role','admin') <> 'admin' or coalesce((p->>'active')::boolean, true) = false) then
      raise exception 'CANNOT_DEMOTE_SELF'; end if;
    update lz_users set name = coalesce(nullif(trim(p->>'name'),''), name), role = coalesce(p->>'role', role),
      active = coalesce((p->>'active')::boolean, active),
      pass_hash = case when pw <> '' then extensions.crypt(pw, extensions.gen_salt('bf')) else pass_hash end,
      must_change_pw = case when pw <> '' then true else must_change_pw end
    where id = (p->>'id')::uuid returning * into r;
    if pw <> '' or not r.active then delete from lz_sessions where user_id = r.id; end if;
  end if;
  return lz_user_json(r);
end $fn$;

-- ---------------------------------------------------------------- enquiries
create or replace function lz_enq_json(e lz_enquiries) returns jsonb language sql stable
set search_path = public as $fn$
  select to_jsonb(e) || jsonb_build_object(
    'assigned_name', (select name from lz_users where id = e.assigned_to),
    'created_by_name', (select name from lz_users where id = e.created_by),
    'last_update', (select max(at) from lz_enquiry_log where enquiry_id = e.id)) $fn$;

-- p_f: {from, to, status, source, assigned, q}
create or replace function lz_enquiries_list(p_tok text, p_f jsonb default '{}'::jsonb) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin','sales','marketing']);
  f timestamptz := coalesce((p_f->>'from')::date, current_date - 89)::timestamptz;
  t timestamptz := (coalesce((p_f->>'to')::date, current_date) + 1)::timestamptz;
  q text := '%' || lower(coalesce(p_f->>'q','')) || '%';
begin
  return coalesce((select json_agg(lz_enq_json(e) order by e.created_at desc) from lz_enquiries e
    where e.created_at >= f and e.created_at < t
      and (coalesce(p_f->>'status','') = '' or e.status = p_f->>'status' or (p_f->>'status' = 'Open' and e.status not in ('Converted','Lost')))
      and (coalesce(p_f->>'source','') = '' or e.source = p_f->>'source')
      and (coalesce(p_f->>'assigned','') = '' or e.assigned_to::text = p_f->>'assigned')
      and (coalesce(p_f->>'q','') = '' or lower(concat_ws(' ', e.id, e.name, e.phone, e.email, e.city, e.message, e.service)) like q)
      and (coalesce((p_f->>'due')::boolean, false) = false or (e.next_follow_up <= current_date and e.status not in ('Converted','Lost')))
    ), '[]'::json);
end $fn$;

create or replace function lz_enquiry_get(p_tok text, p_id text) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin','sales','marketing']); e lz_enquiries;
begin
  select * into e from lz_enquiries where id = p_id;
  if e.id is null then raise exception 'NOT_FOUND'; end if;
  return json_build_object('enquiry', lz_enq_json(e),
    'log', coalesce((select json_agg(json_build_object('at', l.at, 'kind', l.kind, 'status', l.status, 'text', l.text,
        'by', (select name from lz_users where id = l.by_user)) order by l.at desc) from lz_enquiry_log l where l.enquiry_id = p_id), '[]'::json),
    'journey', case when e.sid is null then null else (select json_agg(x order by x.at) from (
        select at, ev, path, src, med, camp, city, country, dev from lz_events where sid = e.sid order by at limit 60) x) end,
    'order', (select to_json(o) from lz_orders o where o.id = e.order_id));
end $fn$;

-- create / update. p: enquiry fields (+ id to update). Status changes are logged.
create or replace function lz_enquiry_save(p_tok text, p jsonb) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin','sales','marketing']); e lz_enquiries; old lz_enquiries;
begin
  if coalesce(p->>'id','') = '' then
    if length(trim(coalesce(p->>'name',''))) < 1 then raise exception 'NAME_REQUIRED'; end if;
    insert into lz_enquiries (name, phone, email, city, country, source, campaign, service, project_type, budget, message, status,
        assigned_to, next_follow_up, created_by, created_at)
    values (trim(p->>'name'), nullif(trim(p->>'phone'),''), nullif(lower(trim(p->>'email')),''), nullif(trim(p->>'city'),''), nullif(trim(p->>'country'),''),
        coalesce(nullif(p->>'source',''),'Manual'), nullif(p->>'campaign',''), nullif(p->>'service',''), nullif(p->>'project_type',''),
        nullif(p->>'budget',''), nullif(p->>'message',''), coalesce(nullif(p->>'status',''),'New'),
        coalesce(nullif(p->>'assigned_to','')::uuid, u.id), nullif(p->>'next_follow_up','')::date, u.id,
        coalesce(nullif(p->>'created_at','')::timestamptz, now()))
    returning * into e;
    insert into lz_enquiry_log (enquiry_id, by_user, kind, status, text) values (e.id, u.id, 'system', e.status, 'Enquiry added by ' || u.name);
  else
    select * into old from lz_enquiries where id = p->>'id' for update;
    if old.id is null then raise exception 'NOT_FOUND'; end if;
    update lz_enquiries set
      name = coalesce(nullif(trim(p->>'name'),''), name),
      phone = case when p ? 'phone' then nullif(trim(p->>'phone'),'') else phone end,
      email = case when p ? 'email' then nullif(lower(trim(p->>'email')),'') else email end,
      city = case when p ? 'city' then nullif(trim(p->>'city'),'') else city end,
      country = case when p ? 'country' then nullif(trim(p->>'country'),'') else country end,
      source = coalesce(nullif(p->>'source',''), source),
      campaign = case when p ? 'campaign' then nullif(p->>'campaign','') else campaign end,
      service = case when p ? 'service' then nullif(p->>'service','') else service end,
      project_type = case when p ? 'project_type' then nullif(p->>'project_type','') else project_type end,
      budget = case when p ? 'budget' then nullif(p->>'budget','') else budget end,
      message = case when p ? 'message' then nullif(p->>'message','') else message end,
      status = coalesce(nullif(p->>'status',''), status),
      assigned_to = case when p ? 'assigned_to' then nullif(p->>'assigned_to','')::uuid else assigned_to end,
      next_follow_up = case when p ? 'next_follow_up' then nullif(p->>'next_follow_up','')::date else next_follow_up end,
      lost_reason = case when p ? 'lost_reason' then nullif(p->>'lost_reason','') else lost_reason end,
      updated_at = now()
    where id = old.id returning * into e;
    if e.status is distinct from old.status then
      insert into lz_enquiry_log (enquiry_id, by_user, kind, status, text)
      values (e.id, u.id, 'status', e.status, old.status || ' → ' || e.status || coalesce(' · ' || nullif(p->>'lost_reason',''), ''));
    end if;
    if e.assigned_to is distinct from old.assigned_to then
      insert into lz_enquiry_log (enquiry_id, by_user, kind, text)
      values (e.id, u.id, 'system', 'Assigned to ' || coalesce((select name from lz_users where id = e.assigned_to), 'nobody'));
    end if;
  end if;
  return lz_enq_json(e);
end $fn$;

-- add an update (note / call / WhatsApp / meeting), optionally change status and next follow-up
create or replace function lz_enquiry_update(p_tok text, p_id text, p_kind text, p_text text, p_status text default null, p_next date default null)
returns json language plpgsql security definer set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin','sales','marketing']); old lz_enquiries;
begin
  select * into old from lz_enquiries where id = p_id for update;
  if old.id is null then raise exception 'NOT_FOUND'; end if;
  if coalesce(trim(p_text),'') <> '' then
    insert into lz_enquiry_log (enquiry_id, by_user, kind, text) values (p_id, u.id, coalesce(nullif(p_kind,''),'note'), trim(p_text));
  end if;
  update lz_enquiries set updated_at = now(),
    next_follow_up = coalesce(p_next, next_follow_up),
    status = case when coalesce(p_status,'') <> '' then p_status
                  when status = 'New' and p_kind in ('call','whatsapp','email','meeting') then 'Contacted' else status end
  where id = p_id;
  if coalesce(p_status,'') <> '' and p_status <> old.status then
    insert into lz_enquiry_log (enquiry_id, by_user, kind, status, text) values (p_id, u.id, 'status', p_status, old.status || ' → ' || p_status);
  elsif old.status = 'New' and p_kind in ('call','whatsapp','email','meeting') then
    insert into lz_enquiry_log (enquiry_id, by_user, kind, status, text) values (p_id, u.id, 'status', 'Contacted', 'New → Contacted');
  end if;
  return lz_enquiry_get(p_tok, p_id);
end $fn$;

-- convert an enquiry into an order. p: {services[], package, currency, amount, discount, order_date, due_date, notes, advance, method}
create or replace function lz_enquiry_convert(p_tok text, p_id text, p jsonb) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin','sales']); e lz_enquiries; o lz_orders;
begin
  select * into e from lz_enquiries where id = p_id for update;
  if e.id is null then raise exception 'NOT_FOUND'; end if;
  if e.order_id is not null then raise exception 'ALREADY_CONVERTED'; end if;
  insert into lz_orders (enquiry_id, order_date, client_name, phone, email, city, country, services, package, currency, amount, discount,
                         due_date, assigned_to, source, notes, created_by)
  values (e.id, coalesce(nullif(p->>'order_date','')::date, current_date), coalesce(nullif(p->>'client_name',''), e.name, 'Client'), e.phone, e.email, e.city, e.country,
          coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p->'services','[]'::jsonb)) x), case when e.service is null then '{}' else array[e.service] end),
          nullif(p->>'package',''), coalesce(nullif(p->>'currency',''),'INR'), coalesce(nullif(p->>'amount','')::numeric, 0), coalesce(nullif(p->>'discount','')::numeric, 0),
          nullif(p->>'due_date','')::date, coalesce(e.assigned_to, u.id), e.source, nullif(p->>'notes',''), u.id)
  returning * into o;
  if coalesce(nullif(p->>'advance','')::numeric, 0) > 0 then
    insert into lz_payments (order_id, date, amount, currency, method, note, created_by)
    values (o.id, o.order_date, (p->>'advance')::numeric, o.currency, nullif(p->>'method',''), 'Advance at conversion', u.id);
  end if;
  update lz_enquiries set status = 'Converted', order_id = o.id, updated_at = now() where id = e.id;
  insert into lz_enquiry_log (enquiry_id, by_user, kind, status, text) values (e.id, u.id, 'status', 'Converted', e.status || ' → Converted · order ' || o.id);
  insert into lz_order_log (order_id, by_user, text) values (o.id, u.id, 'Order created from enquiry ' || e.id || ' by ' || u.name);
  return json_build_object('order_id', o.id);
end $fn$;

create or replace function lz_enquiry_delete(p_tok text, p_id text) returns void language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin']);
begin
  if exists (select 1 from lz_orders where enquiry_id = p_id) then raise exception 'HAS_ORDER'; end if;
  delete from lz_enquiries where id = p_id;
end $fn$;

-- ---------------------------------------------------------------- orders & payments
create or replace function lz_order_json(o lz_orders) returns jsonb language sql stable
set search_path = public as $fn$
  select to_jsonb(o) || jsonb_build_object(
    'paid', coalesce((select sum(amount) from lz_payments where order_id = o.id and currency = o.currency), 0),
    'net', o.amount - o.discount,
    'balance', (o.amount - o.discount) - coalesce((select sum(amount) from lz_payments where order_id = o.id and currency = o.currency), 0),
    'assigned_name', (select name from lz_users where id = o.assigned_to),
    'created_by_name', (select name from lz_users where id = o.created_by)) $fn$;

create or replace function lz_orders_list(p_tok text, p_f jsonb default '{}'::jsonb) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin','sales','marketing']);
  f date := coalesce((p_f->>'from')::date, current_date - 364); t date := coalesce((p_f->>'to')::date, current_date);
  q text := '%' || lower(coalesce(p_f->>'q','')) || '%';
begin
  return coalesce((select json_agg(lz_order_json(o) order by o.order_date desc, o.created_at desc) from lz_orders o
    where o.order_date between f and t
      and (coalesce(p_f->>'status','') = '' or o.status = p_f->>'status' or (p_f->>'status' = 'Active' and o.status not in ('Completed','Cancelled')))
      and (coalesce(p_f->>'q','') = '' or lower(concat_ws(' ', o.id, o.client_name, o.phone, o.email, o.city, array_to_string(o.services,' '), o.package)) like q)), '[]'::json);
end $fn$;

create or replace function lz_order_get(p_tok text, p_id text) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin','sales','marketing']); o lz_orders;
begin
  select * into o from lz_orders where id = p_id;
  if o.id is null then raise exception 'NOT_FOUND'; end if;
  return json_build_object('order', lz_order_json(o),
    'payments', coalesce((select json_agg(json_build_object('id', p.id, 'date', p.date, 'amount', p.amount, 'currency', p.currency, 'method', p.method,
        'note', p.note, 'by', (select name from lz_users where id = p.created_by)) order by p.date, p.id) from lz_payments p where p.order_id = p_id), '[]'::json),
    'log', coalesce((select json_agg(json_build_object('at', l.at, 'text', l.text, 'by', (select name from lz_users where id = l.by_user)) order by l.at desc)
        from lz_order_log l where l.order_id = p_id), '[]'::json));
end $fn$;

-- create (manual order without enquiry) or update
create or replace function lz_order_save(p_tok text, p jsonb) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin','sales']); o lz_orders; old lz_orders;
  sv text[] := case when p ? 'services' then (select coalesce(array_agg(x), '{}') from jsonb_array_elements_text(p->'services') x) end;
begin
  if coalesce(p->>'id','') = '' then
    insert into lz_orders (order_date, client_name, phone, email, city, country, services, package, currency, amount, discount, status, due_date,
                           assigned_to, source, notes, created_by)
    values (coalesce(nullif(p->>'order_date','')::date, current_date), coalesce(nullif(trim(p->>'client_name'),''),'Client'), nullif(p->>'phone',''),
            nullif(lower(p->>'email'),''), nullif(p->>'city',''), nullif(p->>'country',''), coalesce(sv,'{}'), nullif(p->>'package',''),
            coalesce(nullif(p->>'currency',''),'INR'), coalesce(nullif(p->>'amount','')::numeric,0), coalesce(nullif(p->>'discount','')::numeric,0),
            coalesce(nullif(p->>'status',''),'Confirmed'), nullif(p->>'due_date','')::date, coalesce(nullif(p->>'assigned_to','')::uuid, u.id),
            nullif(p->>'source',''), nullif(p->>'notes',''), u.id)
    returning * into o;
    insert into lz_order_log (order_id, by_user, text) values (o.id, u.id, 'Order added manually by ' || u.name);
  else
    select * into old from lz_orders where id = p->>'id' for update;
    if old.id is null then raise exception 'NOT_FOUND'; end if;
    update lz_orders set
      order_date = coalesce(nullif(p->>'order_date','')::date, order_date),
      client_name = coalesce(nullif(trim(p->>'client_name'),''), client_name),
      phone = case when p ? 'phone' then nullif(p->>'phone','') else phone end,
      email = case when p ? 'email' then nullif(lower(p->>'email'),'') else email end,
      city = case when p ? 'city' then nullif(p->>'city','') else city end,
      country = case when p ? 'country' then nullif(p->>'country','') else country end,
      services = coalesce(sv, services),
      package = case when p ? 'package' then nullif(p->>'package','') else package end,
      currency = coalesce(nullif(p->>'currency',''), currency),
      amount = coalesce(nullif(p->>'amount','')::numeric, amount),
      discount = coalesce(nullif(p->>'discount','')::numeric, discount),
      status = coalesce(nullif(p->>'status',''), status),
      due_date = case when p ? 'due_date' then nullif(p->>'due_date','')::date else due_date end,
      assigned_to = case when p ? 'assigned_to' then nullif(p->>'assigned_to','')::uuid else assigned_to end,
      notes = case when p ? 'notes' then nullif(p->>'notes','') else notes end,
      updated_at = now()
    where id = old.id returning * into o;
    if o.status is distinct from old.status then
      insert into lz_order_log (order_id, by_user, text) values (o.id, u.id, 'Status: ' || old.status || ' → ' || o.status);
    end if;
    if o.amount is distinct from old.amount or o.discount is distinct from old.discount then
      insert into lz_order_log (order_id, by_user, text) values (o.id, u.id, 'Price changed: ' || old.amount || ' − ' || old.discount || ' → ' || o.amount || ' − ' || o.discount || ' ' || o.currency);
    end if;
  end if;
  return lz_order_json(o);
end $fn$;

create or replace function lz_order_note(p_tok text, p_id text, p_text text) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin','sales']);
begin
  insert into lz_order_log (order_id, by_user, text) values (p_id, u.id, trim(p_text));
  return lz_order_get(p_tok, p_id);
end $fn$;

create or replace function lz_payment_add(p_tok text, p_order text, p jsonb) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin','sales']); o lz_orders;
begin
  select * into o from lz_orders where id = p_order;
  if o.id is null then raise exception 'NOT_FOUND'; end if;
  if coalesce(nullif(p->>'amount','')::numeric, 0) <= 0 then raise exception 'AMOUNT_REQUIRED'; end if;
  insert into lz_payments (order_id, date, amount, currency, method, note, created_by)
  values (o.id, coalesce(nullif(p->>'date','')::date, current_date), (p->>'amount')::numeric, o.currency, nullif(p->>'method',''), nullif(p->>'note',''), u.id);
  insert into lz_order_log (order_id, by_user, text) values (o.id, u.id, 'Payment received: ' || (p->>'amount') || ' ' || o.currency || coalesce(' via ' || nullif(p->>'method',''), ''));
  return lz_order_get(p_tok, p_order);
end $fn$;

create or replace function lz_payment_delete(p_tok text, p_payment bigint) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin']); pm lz_payments;
begin
  delete from lz_payments where id = p_payment returning * into pm;
  if pm.id is null then raise exception 'NOT_FOUND'; end if;
  insert into lz_order_log (order_id, by_user, text) values (pm.order_id, u.id, 'Payment removed: ' || pm.amount || ' ' || pm.currency || ' of ' || pm.date);
  return lz_order_get(p_tok, pm.order_id);
end $fn$;

create or replace function lz_order_delete(p_tok text, p_id text) returns void language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin']); o lz_orders;
begin
  delete from lz_orders where id = p_id returning * into o;
  if o.enquiry_id is not null then
    update lz_enquiries set order_id = null, status = 'Negotiation', updated_at = now() where id = o.enquiry_id;
    insert into lz_enquiry_log (enquiry_id, by_user, kind, status, text) values (o.enquiry_id, u.id, 'status', 'Negotiation', 'Order ' || o.id || ' deleted by ' || u.name);
  end if;
end $fn$;

-- ---------------------------------------------------------------- ad spend
create or replace function lz_ads_list(p_tok text, p_from date, p_to date) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin','marketing','sales']);
begin
  return coalesce((select json_agg(to_jsonb(a) || jsonb_build_object('by', (select name from lz_users where id = a.created_by)) order by a.date desc, a.id desc)
    from lz_ad_spend a where a.date between coalesce(p_from, current_date - 89) and coalesce(p_to, current_date)), '[]'::json);
end $fn$;

create or replace function lz_ad_save(p_tok text, p jsonb) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin','marketing']); a lz_ad_spend;
begin
  if coalesce(nullif(p->>'amount','')::numeric, -1) < 0 then raise exception 'AMOUNT_REQUIRED'; end if;
  if coalesce(p->>'id','') = '' then
    insert into lz_ad_spend (date, platform, campaign, currency, amount, leads, messages, note, created_by)
    values (coalesce(nullif(p->>'date','')::date, current_date), coalesce(nullif(p->>'platform',''),'Meta'), nullif(p->>'campaign',''),
            coalesce(nullif(p->>'currency',''),'INR'), (p->>'amount')::numeric, coalesce(nullif(p->>'leads','')::int,0),
            coalesce(nullif(p->>'messages','')::int,0), nullif(p->>'note',''), u.id)
    returning * into a;
  else
    update lz_ad_spend set date = coalesce(nullif(p->>'date','')::date, date), platform = coalesce(nullif(p->>'platform',''), platform),
      campaign = nullif(p->>'campaign',''), currency = coalesce(nullif(p->>'currency',''), currency), amount = (p->>'amount')::numeric,
      leads = coalesce(nullif(p->>'leads','')::int,0), messages = coalesce(nullif(p->>'messages','')::int,0), note = nullif(p->>'note',''), updated_at = now()
    where id = (p->>'id')::bigint returning * into a;
  end if;
  return to_json(a);
end $fn$;

create or replace function lz_ad_delete(p_tok text, p_id bigint) returns void language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok, array['admin','marketing']);
begin delete from lz_ad_spend where id = p_id; end $fn$;

-- ---------------------------------------------------------------- dashboards
-- business + website summary for the dates
create or replace function lz_overview(p_tok text, p_from date, p_to date) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok);
  fd date := coalesce(p_from, current_date - 29); td date := coalesce(p_to, current_date);
  f timestamptz := fd::timestamptz; t timestamptz := (td + 1)::timestamptz;
  rate numeric := coalesce((select (value #>> '{}')::numeric from lz_settings where key = 'aed_to_inr'), 25.9);
  r json;
begin
  with ev as (select * from lz_events where at >= f and at < t and coalesce(meta->>'bot','0') <> '1'),
  enq as (select * from lz_enquiries where created_at >= f and created_at < t),
  ord as (select o.*, (o.amount - o.discount) net from lz_orders o where o.order_date between fd and td and o.status <> 'Cancelled'),
  pay as (select p.* from lz_payments p join lz_orders o on o.id = p.order_id where p.date between fd and td and o.status <> 'Cancelled'),
  ads as (select * from lz_ad_spend where date between fd and td)
  select json_build_object(
    'rate', rate,
    'web', (select json_build_object(
        'visitors', count(distinct sid) filter (where ev = 'page_view'),
        'users', count(distinct coalesce(meta->>'vid', sid)) filter (where ev = 'page_view'),
        'pageviews', count(*) filter (where ev = 'page_view'),
        'whatsapp', count(*) filter (where ev = 'whatsapp'),
        'calls', count(*) filter (where ev = 'call'),
        'emails', count(*) filter (where ev = 'email'),
        'forms', count(*) filter (where ev = 'enquiry_form'),
        'portfolio_pdf', count(*) filter (where ev = 'portfolio_pdf')) from ev),
    'crm', json_build_object(
        'enquiries', (select count(*) from enq),
        'open', (select count(*) from lz_enquiries where status not in ('Converted','Lost')),
        'due_followups', (select count(*) from lz_enquiries where status not in ('Converted','Lost') and next_follow_up <= current_date),
        'converted', (select count(*) from enq where status = 'Converted'),
        'lost', (select count(*) from enq where status = 'Lost'),
        'by_status', coalesce((select json_agg(x) from (select status, count(*) n from enq group by 1 order by 2 desc) x), '[]'::json),
        'by_source', coalesce((select json_agg(x) from (select source, count(*) n, count(*) filter (where status = 'Converted') conv from enq group by 1 order by 2 desc) x), '[]'::json)),
    'sales', json_build_object(
        'orders', (select count(*) from ord),
        'value_inr', (select coalesce(sum(net) filter (where currency = 'INR'),0) from ord),
        'value_aed', (select coalesce(sum(net) filter (where currency = 'AED'),0) from ord),
        'collected_inr', (select coalesce(sum(amount) filter (where currency = 'INR'),0) from pay),
        'collected_aed', (select coalesce(sum(amount) filter (where currency = 'AED'),0) from pay),
        'outstanding_inr', (select coalesce(sum((o.amount - o.discount) - coalesce((select sum(amount) from lz_payments where order_id = o.id and currency = o.currency),0)),0)
                            from lz_orders o where o.status <> 'Cancelled' and o.currency = 'INR'),
        'outstanding_aed', (select coalesce(sum((o.amount - o.discount) - coalesce((select sum(amount) from lz_payments where order_id = o.id and currency = o.currency),0)),0)
                            from lz_orders o where o.status <> 'Cancelled' and o.currency = 'AED'),
        'by_service', coalesce((select json_agg(x) from (select s service, count(*) n,
            sum(case when currency = 'INR' then net else net * rate end / greatest(cardinality(services),1)) value_inr from ord, unnest(case when services = '{}' then array['Unspecified'] else services end) s group by 1 order by 3 desc) x), '[]'::json)),
    'ads', json_build_object(
        'spend_inr', (select coalesce(sum(amount) filter (where currency = 'INR'),0) from ads),
        'spend_aed', (select coalesce(sum(amount) filter (where currency = 'AED'),0) from ads),
        'leads', (select coalesce(sum(leads),0) from ads),
        'messages', (select coalesce(sum(messages),0) from ads),
        'by_platform', coalesce((select json_agg(x) from (select platform, sum(case when currency = 'INR' then amount else amount * rate end) spend_inr,
            sum(leads) leads, sum(messages) messages from ads group by 1 order by 2 desc) x), '[]'::json),
        'by_campaign', coalesce((select json_agg(x) from (select platform, coalesce(campaign,'—') campaign, sum(case when currency = 'INR' then amount else amount * rate end) spend_inr,
            sum(leads) leads, sum(messages) messages from ads group by 1, 2 order by 3 desc limit 30) x), '[]'::json)),
    'daily', coalesce((select json_agg(x order by x.d) from (
        select g::date d,
          (select count(distinct sid) from ev where ev.ev = 'page_view' and (ev.at at time zone 'Asia/Dubai')::date = g::date) visitors,
          (select count(*) from enq where (enq.created_at at time zone 'Asia/Dubai')::date = g::date) enquiries,
          (select count(*) from ord where ord.order_date = g::date) orders,
          (select coalesce(sum(case when currency = 'INR' then amount else amount * rate end),0) from ads where ads.date = g::date) spend_inr
        from generate_series(fd, td, interval '1 day') g) x), '[]'::json)
  ) into r;
  return r;
end $fn$;

-- live map + countries (website)
create or replace function lz_geo(p_tok text, p_from date, p_to date) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok); f timestamptz; t timestamptz; r json;
begin
  f := coalesce(p_from, current_date - 29)::timestamptz; t := (coalesce(p_to, current_date) + 1)::timestamptz;
  select json_build_object(
    'points', coalesce((select json_agg(x) from (select round(lat,1) lat, round(lon,1) lon, max(city) city, max(country) country, count(distinct sid) n
        from lz_events where at >= f and at < t and lat is not null and lon is not null group by 1, 2 order by 5 desc limit 600) x), '[]'::json),
    'live', coalesce((select json_agg(x) from (select round(lat,1) lat, round(lon,1) lon, max(city) city, max(country) country, count(distinct sid) n,
        (array_agg(path order by at desc))[1] path from lz_events where at > now() - interval '5 minutes' and lat is not null and lon is not null
        group by 1, 2 order by 5 desc limit 200) x), '[]'::json),
    'live_count', (select count(distinct sid) from lz_events where at > now() - interval '5 minutes'),
    'live_list', coalesce((select json_agg(x) from (select sid, max(at) last, (array_agg(path order by at desc))[1] path, max(city) city, max(country) country, max(dev) dev,
        max(coalesce(nullif(src,''), regexp_replace(coalesce(ref,''), '^https?://(www\.)?([^/]+).*$', '\2'))) source
        from lz_events where at > now() - interval '5 minutes' group by sid order by 2 desc limit 40) x), '[]'::json)
  ) into r;
  return r;
end $fn$;

-- full website insights (sessions, channels, landing pages, UTM keywords, audience, hours) — same model as ma_insights
create or replace function lz_insights(p_tok text, p_from date, p_to date) returns json language plpgsql security definer
set search_path = public, extensions as $fn$
declare u lz_users := lz_auth(p_tok); f timestamptz; t timestamptz; r json; acts text[] := array['whatsapp','call','email','enquiry_form'];
begin
  f := coalesce(p_from, current_date - 29)::timestamptz; t := (coalesce(p_to, current_date) + 1)::timestamptz;
  drop table if exists _ie; drop table if exists _is;
  create temp table _ie on commit drop as
    select at, sid, ev, coalesce(nullif(path,''),'/') path, coalesce(ref,'') ref, lower(coalesce(src,'')) src, lower(coalesce(med,'')) med,
           coalesce(camp,'') camp, coalesce(nullif(dev,''),'unknown') dev, coalesce(meta,'{}'::jsonb) m, coalesce(city,'') city, coalesce(country,'') country
    from lz_events where at >= f and at < t and sid is not null and ev <> 'tags' and coalesce(meta->>'bot','0') <> '1';
  create temp table _is on commit drop as
  with fv as (select distinct on (sid) sid, at st, path land, ref, src, med, camp, dev, m, city, country from _ie where ev = 'page_view' order by sid, at),
  ag as (select sid, max(at) en, count(*) filter (where ev = 'page_view') pages,
           coalesce(sum(case when ev = 'ping' and (m->>'sec') ~ '^[0-9]+$' then least((m->>'sec')::int, 120) end), 0) sec,
           count(*) filter (where ev = any(acts)) conv,
           max(case when ev = 'scroll' and (m->>'d') ~ '^[0-9]+$' then (m->>'d')::int end) depth,
           (array_agg(path order by at desc) filter (where ev = 'page_view'))[1] exitp
         from _ie group by sid)
  select fv.*, ag.en, ag.pages, ag.sec, ag.conv, coalesce(ag.depth, 0) depth, ag.exitp,
    (ag.sec >= 10 or ag.pages >= 2 or ag.conv > 0) engaged,
    coalesce(nullif(fv.m->>'vid',''), fv.sid) vid, coalesce(fv.m->>'new','') isnew,
    case
      when coalesce(fv.m->>'clid','') in ('gclid','gbraid','wbraid','dclid','msclkid') then 'Paid search'
      when fv.med ~ '^(cpc|ppc|paid|paid[_ -]?search|sem)$' and fv.src ~ '(google|bing|yahoo|duckduckgo|adwords)' then 'Paid search'
      when coalesce(fv.m->>'clid','') in ('ttclid','li_fat_id','twclid','sccid','epik')
        or (fv.med ~ '(cpc|ppc|paid|ads|sponsored|social[_ -]?paid|paid[_ -]?social)' and fv.src ~ '(facebook|instagram|meta|^fb$|^ig$|tiktok|linkedin|twitter|^x$|snapchat|youtube|pinterest)') then 'Paid social'
      when fv.med ~ '(cpc|ppc|paid|display|banner|ads|cpm|affiliate)' then 'Paid other'
      when fv.med ~ '(email|newsletter|mail)' then 'Email'
      when fv.ref ~* '(chatgpt\.com|chat\.openai|perplexity\.ai|gemini\.google|copilot\.microsoft|claude\.ai|meta\.ai|deepseek)' then 'AI assistants'
      when fv.ref ~* '^https?://([a-z0-9-]+\.)*(google|bing|yahoo|duckduckgo|baidu|yandex|ecosia|brave)\.' then 'Organic search'
      when fv.ref ~* '(facebook\.com|instagram\.com|//t\.co|twitter\.com|//(www\.)?x\.com|linkedin\.com|lnkd\.in|youtube\.com|youtu\.be|pinterest\.|reddit\.com|whatsapp\.com|wa\.me|threads\.net)'
        or fv.src ~ '(facebook|instagram|^fb$|^ig$|linkedin|youtube|whatsapp|threads)' or coalesce(fv.m->>'clid','') = 'fbclid' then 'Organic social'
      when fv.src <> '' then 'Other campaigns'
      when fv.ref <> '' then 'Referral'
      else 'Direct' end ch,
    case when fv.src <> '' then fv.src when fv.ref = '' then 'direct'
      else lower(regexp_replace(regexp_replace(fv.ref, '^https?://(www\.|m\.|l\.|lm\.|mobile\.|web\.)?([^/:?#]+).*$', '\2'), '\.(com|co\.in|co\.uk|ae|in|net|org|ai)$', '')) end plat
  from fv join ag using (sid);
  select json_build_object(
    'kpi', (select json_build_object('sessions', count(*), 'users', count(distinct vid), 'new_users', count(distinct vid) filter (where isnew = '1'),
        'engaged', count(*) filter (where engaged), 'sec', coalesce(sum(sec),0), 'pages', coalesce(sum(pages),0),
        'conv_sessions', count(*) filter (where conv > 0), 'conv', coalesce(sum(conv),0)) from _is),
    'channels', coalesce((select json_agg(x order by x.sessions desc) from (select ch, count(*) sessions, count(distinct vid) users,
        count(*) filter (where engaged) engaged, round(avg(sec)) avg_sec, count(*) filter (where conv > 0) conv from _is group by ch) x), '[]'::json),
    'platforms', coalesce((select json_agg(x order by x.sessions desc) from (select ch, plat, count(*) sessions, count(*) filter (where engaged) engaged,
        count(*) filter (where conv > 0) conv from _is group by ch, plat order by 3 desc limit 40) x), '[]'::json),
    'landing', coalesce((select json_agg(x order by x.sessions desc) from (select land, count(*) sessions, count(*) filter (where engaged) engaged,
        count(*) filter (where conv > 0) conv from _is group by land order by 2 desc limit 40) x), '[]'::json),
    'campaigns', coalesce((select json_agg(x order by x.sessions desc) from (select src, med, camp, count(*) sessions, count(*) filter (where engaged) engaged,
        count(*) filter (where conv > 0) conv from _is where camp <> '' or med <> '' group by 1,2,3 order by 4 desc limit 30) x), '[]'::json),
    'keywords', coalesce((select json_agg(x order by x.sessions desc) from (select m->>'term' term, src, count(*) sessions, count(*) filter (where conv > 0) conv
        from _is where coalesce(m->>'term','') <> '' group by 1,2 order by 3 desc limit 50) x), '[]'::json),
    'pages', coalesce((select json_agg(x order by x.views desc) from (
        with pv as (select path, count(*) views, count(distinct sid) sess from _ie where ev = 'page_view' group by path),
             pt as (select path, sum(least((m->>'sec')::int,120)) sec from _ie where ev = 'ping' and (m->>'sec') ~ '^[0-9]+$' group by path),
             sc as (select path, avg(d) d from (select sid, path, max((m->>'d')::int) d from _ie where ev = 'scroll' and (m->>'d') ~ '^[0-9]+$' group by sid, path) z group by path),
             ex as (select exitp path, count(*) exits from _is group by exitp),
             cp as (select path, count(*) conv from _ie where ev = any(acts) group by path)
        select pv.path, pv.views, pv.sess, round(coalesce(pt.sec,0)::numeric / greatest(pv.views,1)) avg_sec, round(coalesce(sc.d,0)) scroll,
               coalesce(ex.exits,0) exits, coalesce(cp.conv,0) conv
        from pv left join pt using (path) left join sc using (path) left join ex using (path) left join cp using (path) order by pv.views desc limit 40) x), '[]'::json),
    'audience', json_build_object(
        'newret', coalesce((select json_agg(x) from (select case when isnew = '1' then 'New' else 'Returning' end k, count(*) n from _is group by 1 order by 2 desc) x), '[]'::json),
        'devices', coalesce((select json_agg(x) from (select dev k, count(*) n from _is group by 1 order by 2 desc) x), '[]'::json),
        'browsers', coalesce((select json_agg(x) from (select coalesce(nullif(m->>'br',''),'Unknown') k, count(*) n from _is group by 1 order by 2 desc limit 8) x), '[]'::json),
        'os', coalesce((select json_agg(x) from (select coalesce(nullif(m->>'os',''),'Unknown') k, count(*) n from _is group by 1 order by 2 desc limit 8) x), '[]'::json),
        'cities', coalesce((select json_agg(x) from (select coalesce(nullif(concat_ws(', ', nullif(city,''), nullif(country,'')),''),'Unknown') k, count(*) n from _is group by 1 order by 2 desc limit 12) x), '[]'::json),
        'countries', coalesce((select json_agg(x) from (select coalesce(nullif(country,''),'Unknown') k, count(*) n from _is group by 1 order by 2 desc limit 12) x), '[]'::json)),
    'hours', coalesce((select json_agg(x) from (select extract(isodow from st at time zone 'Asia/Dubai')::int d,
        extract(hour from st at time zone 'Asia/Dubai')::int h, count(*) n from _is group by 1, 2) x), '[]'::json),
    'sessions', coalesce((select json_agg(x order by x.st desc) from (
        select s.sid, s.st, s.pages, s.sec, s.conv, s.depth, s.ch, s.plat, s.land, s.city, s.country, s.dev, s.m->>'br' br, s.isnew,
          (select string_agg(z.path, '  →  ' order by z.at) from (select e.path, e.at from _ie e where e.sid = s.sid and e.ev = 'page_view' order by e.at limit 12) z) journey,
          (select string_agg(distinct e.ev, ', ') from _ie e where e.sid = s.sid and e.ev = any(acts)) acts
        from _is s order by s.st desc limit 150) x), '[]'::json)
  ) into r;
  return r;
end $fn$;

-- ---------------------------------------------------------------- grants
revoke all on function lz_auth(text, text[]) from public, anon, authenticated;
revoke all on function lz_new_token(uuid) from public, anon, authenticated;
grant execute on function lz_track(jsonb), lz_web_enquiry(jsonb), lz_needs_setup(), lz_setup(text, text, text), lz_login(text, text),
  lz_logout(text), lz_me(text), lz_change_password(text, text, text), lz_settings_get(text), lz_settings_save(text, text, jsonb),
  lz_users_list(text), lz_user_save(text, jsonb), lz_enquiries_list(text, jsonb), lz_enquiry_get(text, text), lz_enquiry_save(text, jsonb),
  lz_enquiry_update(text, text, text, text, text, date), lz_enquiry_convert(text, text, jsonb), lz_enquiry_delete(text, text),
  lz_orders_list(text, jsonb), lz_order_get(text, text), lz_order_save(text, jsonb), lz_order_note(text, text, text),
  lz_payment_add(text, text, jsonb), lz_payment_delete(text, bigint), lz_order_delete(text, text),
  lz_ads_list(text, date, date), lz_ad_save(text, jsonb), lz_ad_delete(text, bigint),
  lz_overview(text, date, date), lz_geo(text, date, date), lz_insights(text, date, date) to anon, authenticated;

revoke all on function lz_hash(text) from public, anon, authenticated;
revoke all on function lz_user_json(lz_users) from public, anon, authenticated;
revoke all on function lz_enq_json(lz_enquiries) from public, anon, authenticated;
revoke all on function lz_order_json(lz_orders) from public, anon, authenticated;
