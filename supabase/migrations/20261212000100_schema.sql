create schema private;
revoke all on schema private from public;
create type public.app_role as enum ('manager','admin','agent','owner');
create type public.billing_cycle as enum ('daily','weekly','monthly','yearly');
create type public.statement_frequency as enum ('quarterly','monthly');
create type public.unit_type as enum ('regular','shortlet');
create type public.unit_status as enum ('available','rented','under_renovation','under_fixing');
create type public.stay_status as enum ('upcoming','active','ended');
create type public.payment_method as enum ('paystack','transfer','cash');
create type public.payment_status as enum ('pending','paid','failed');
create type public.repair_status as enum ('reported','fixed');
create type public.payout_type as enum ('owner_payout','management_fee');

create table public.owners (
 id uuid primary key default gen_random_uuid(), name text not null,
 email text not null, phone text, commission_rate numeric(7,6) not null default 0.09 check (commission_rate between 0 and 1),
 statement_frequency public.statement_frequency not null default 'quarterly'
);
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade, full_name text not null, email text not null,
 role public.app_role not null, owner_id uuid references public.owners(id),
 check ((role = 'owner') = (owner_id is not null))
);
create index on public.profiles(owner_id);
create table public.properties (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.owners(id), name text not null, address text not null
);
create index on public.properties(owner_id);
create table public.units (
 id uuid primary key default gen_random_uuid(), property_id uuid not null references public.properties(id),
 unit_label text not null, unit_type public.unit_type not null, billing_cycle public.billing_cycle not null,
 amount numeric(14,2) not null check (amount > 0), status public.unit_status not null default 'available',
 previous_status public.unit_status, available_from date, unique (property_id, unit_label)
);
create table public.occupants (
 id uuid primary key default gen_random_uuid(), full_name text not null, email text not null, phone text not null
);
create table public.stays (
 id uuid primary key default gen_random_uuid(), unit_id uuid not null references public.units(id), occupant_id uuid not null references public.occupants(id),
 status public.stay_status not null default 'upcoming', start_at timestamptz not null, expires_at timestamptz not null, ended_at timestamptz,
 pay_token text not null unique default (replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','')),
 check (expires_at > start_at), check ((expires_at at time zone 'Africa/Lagos')::time = time '12:00'),
 check ((status = 'ended') = (ended_at is not null)), check (ended_at is null or ended_at >= start_at),
 check (pay_token ~ '^[0-9a-f]{64}$'), unique(id,unit_id)
);
create index on public.stays(unit_id);
create index on public.stays(occupant_id);
create unique index one_active_stay_per_unit on public.stays(unit_id) where status = 'active';
create index stays_next_booking_idx on public.stays(unit_id,start_at) where status = 'upcoming';
create index stays_active_expiry_idx on public.stays(expires_at,id) where status = 'active';
create table public.payments (
 id uuid primary key default gen_random_uuid(), stay_id uuid not null, unit_id uuid not null references public.units(id),
 foreign key (stay_id,unit_id) references public.stays(id,unit_id),
 amount numeric(14,2) not null check (amount > 0), paystack_fee numeric(14,2) not null default 0 check (paystack_fee >= 0),
 total_charged numeric(14,2) not null check (total_charged = amount + paystack_fee), cycles_covered integer not null default 1 check(cycles_covered > 0),
 method public.payment_method not null, status public.payment_status not null default 'pending', reference text not null unique,
 entered_by uuid references public.profiles(id), confirmed_by uuid references public.profiles(id), confirmed_at timestamptz,
 confirmed_by_agent boolean not null default false, admin_reviewed_at timestamptz, admin_reviewed_by uuid references public.profiles(id),
 invoice_number text unique, invoice_sent_at timestamptz, invoice_pdf_path text, paid_at timestamptz,
 check (method = 'paystack' or paystack_fee = 0), check (not confirmed_by_agent or method = 'cash'),
 check ((status = 'paid') = (paid_at is not null)), check ((status = 'paid') = (confirmed_at is not null)),
 check ((admin_reviewed_at is null) = (admin_reviewed_by is null)), check (admin_reviewed_at is null or confirmed_by_agent)
);
create index on public.payments(stay_id,unit_id);
create index on public.payments(unit_id,paid_at) where status = 'paid';
create index on public.payments(unit_id);
create index on public.payments(entered_by);
create index on public.payments(confirmed_by);
create index on public.payments(admin_reviewed_by);
create index on public.payments(status,confirmed_by_agent,admin_reviewed_at);
create table public.repairs (
 id uuid primary key default gen_random_uuid(), unit_id uuid not null references public.units(id), description text not null,
 status public.repair_status not null default 'reported', reported_by uuid not null references public.profiles(id), reported_at timestamptz not null default now(),
 fixed_at timestamptz, total_cost numeric(14,2) check (total_cost >= 0), receipt_path text,
 check ((status = 'fixed' and fixed_at is not null and total_cost is not null) or (status = 'reported' and fixed_at is null and total_cost is null))
);
create index on public.repairs(unit_id,fixed_at);
create index on public.repairs(reported_by);
create table public.payouts (
 id uuid primary key default gen_random_uuid(), owner_id uuid references public.owners(id),
 type public.payout_type not null, amount numeric(14,2) not null check (amount > 0), paid_at timestamptz not null,
 method public.payment_method not null check (method <> 'paystack'), reference text not null unique, recorded_by uuid not null references public.profiles(id),
 check ((type = 'owner_payout') = (owner_id is not null))
);
create index on public.payouts(owner_id,paid_at);
create index on public.payouts(recorded_by);
create table public.statements (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.owners(id), period_start date not null, period_end date not null,
 rent_collected numeric(14,2) not null check (rent_collected >= 0), commission_rate numeric(7,6) not null check (commission_rate between 0 and 1),
 commission_amount numeric(14,2) not null, repairs_total numeric(14,2) not null check (repairs_total >= 0),
 amount_owed numeric(14,2) not null, pdf_path text, generated_at timestamptz not null default now(), sent_at timestamptz,
 check (period_end > period_start), check (commission_amount = round(rent_collected * commission_rate, 2)),
 check (amount_owed = rent_collected - commission_amount - repairs_total), unique (owner_id,period_start,period_end)
);
create table public.reminder_log (
 id uuid primary key default gen_random_uuid(), stay_id uuid not null references public.stays(id),
 expires_at timestamptz not null, reminder_key text not null, sent_at timestamptz not null default now(), unique (stay_id,expires_at,reminder_key)
);
create index on public.reminder_log(expires_at);
create table public.overdue_notes (
 id uuid primary key default gen_random_uuid(), stay_id uuid not null references public.stays(id), note text not null,
 follow_up_on date, created_by uuid not null references public.profiles(id)
);
create index on public.overdue_notes(stay_id);
create index on public.overdue_notes(created_by);
create index on public.overdue_notes(follow_up_on) where follow_up_on is not null;
create table public.notifications (
 id uuid primary key default gen_random_uuid(), recipient_role public.app_role not null check (recipient_role in ('manager','admin','agent')),
 message text not null, related_stay_id uuid references public.stays(id), read_at timestamptz
);
create index on public.notifications(related_stay_id);
create index on public.notifications(recipient_role) where read_at is null;
create table public.settings (
 id uuid primary key default gen_random_uuid(), key text not null unique, value text not null
);
create table public.audit_events (
 id uuid primary key default gen_random_uuid(), actor_id uuid references public.profiles(id), actor_role public.app_role,
 entity_table text not null, entity_id uuid not null, action text not null check (action in ('INSERT','UPDATE','DELETE')),
 changed_fields text[] not null default '{}'
);
create index on public.audit_events(actor_id);
create index on public.audit_events(entity_table,entity_id);

create function private.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := statement_timestamp(); return new; end $$;

do $$ declare t text; begin
 foreach t in array array['owners','profiles','properties','units','occupants','stays','payments','repairs','payouts','statements','reminder_log','overdue_notes','notifications','settings','audit_events'] loop
  execute format('alter table public.%I add column created_at timestamptz not null default now(), add column updated_at timestamptz not null default now(), enable row level security',t);
  execute format('revoke all on public.%I from public, anon, authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to service_role',t);
  execute format('create trigger touch_updated_at before update on public.%I for each row execute function private.touch_updated_at()',t);
 end loop;
end $$;

insert into public.settings (key,value) values
 ('business_name','Homerents'),('business_email',''),('business_address',''),('bank_name',''),('bank_account_name',''),('bank_account_number',''),('admin_notification_email','');

insert into storage.buckets (id,name,public) values ('receipts','receipts',false), ('invoices','invoices',false), ('statements','statements',false);
