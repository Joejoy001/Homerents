-- Apartment specifications are optional for existing records and CSV imports.
alter table public.units
  add column bedrooms smallint check (bedrooms between 0 and 30),
  add column dwelling_type text check (dwelling_type in ('flat','studio','duplex','bungalow','house','room','other'));
grant insert (bedrooms,dwelling_type), update (bedrooms,dwelling_type) on public.units to authenticated;
-- The existing unit-update guard denies these new columns to agents.

create function public.manager_collection_snapshot()
returns table(month_rent numeric,month_count bigint,pending_rent numeric,pending_count bigint)
language plpgsql stable security invoker set search_path = '' as $$
declare
 lagos_month timestamp := date_trunc('month', statement_timestamp() at time zone 'Africa/Lagos');
begin
 if (select private.current_role()) is distinct from 'manager'::public.app_role then raise insufficient_privilege; end if;
 return query select
  coalesce(sum(p.amount) filter (where p.status='paid'),0), count(*) filter (where p.status='paid'),
  coalesce(sum(p.amount) filter (where p.status='pending'),0), count(*) filter (where p.status='pending')
 from public.payments p where p.status='pending' or
  (p.status='paid' and p.paid_at >= (lagos_month at time zone 'Africa/Lagos')
   and p.paid_at < ((lagos_month + interval '1 month') at time zone 'Africa/Lagos')
   and p.paid_at <= statement_timestamp());
end $$;
revoke all on function public.manager_collection_snapshot() from public,anon,authenticated;
grant execute on function public.manager_collection_snapshot() to authenticated;
