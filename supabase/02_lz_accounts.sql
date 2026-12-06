-- LIVEEZE: bank accounts for payments (applied 2026-12-07). Payments record which account received the money.
create table if not exists lz_accounts (
  id bigint generated always as identity primary key, name text not null,
  currency text not null default 'INR' check (currency in ('INR','AED')), note text,
  active boolean not null default true, created_at timestamptz not null default now());
alter table lz_accounts enable row level security;
insert into lz_accounts (name, currency) select * from (values ('Indian account','INR'), ('Dubai account','AED')) v(n,c) where not exists (select 1 from lz_accounts);
alter table lz_payments add column if not exists account_id bigint references lz_accounts(id);
-- Functions added/replaced in the live project: lz_accounts_json (internal), lz_settings_get (+accounts), lz_account_save (admin),
-- lz_payment_add (requires account_id), lz_order_get (payment account name), lz_enquiry_convert (first payment via lz_payment_add with account),
-- lz_accounts_summary(tok, from, to) (received per account, period + all time). Full definitions: run
--   select pg_get_functiondef(p.oid) from pg_proc p where proname in ('lz_account_save','lz_accounts_summary','lz_payment_add','lz_enquiry_convert','lz_order_get','lz_settings_get');
