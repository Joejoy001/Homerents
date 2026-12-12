alter table public.payments add column request_key uuid unique,
 add column billing_cycle_snapshot public.billing_cycle,
 add column period_start_at timestamptz, add column period_end_at timestamptz,
 add constraint payment_period_pair check ((period_start_at is null and period_end_at is null) or (period_start_at is not null and period_end_at > period_start_at));
revoke insert on public.payments from authenticated;
revoke insert (stay_id,unit_id,amount,total_charged,cycles_covered,method,reference,entered_by) on public.payments from authenticated;
drop policy staff_pending_payment on public.payments;
create sequence private.invoice_sequence;

create table public.invoice_jobs (
 id uuid primary key default gen_random_uuid(), payment_id uuid not null unique references public.payments(id),
 payload jsonb not null, state text not null default 'queued' check (state in ('queued','processing','sending','sent','uncertain','failed')),
 attempts integer not null default 0, available_at timestamptz not null default now(), lease_until timestamptz, lease_token uuid,
 last_error text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.invoice_jobs enable row level security;
revoke all on public.invoice_jobs from public, anon, authenticated, service_role;
create index invoice_jobs_work_idx on public.invoice_jobs(state,available_at,lease_until);
create trigger touch_updated_at before update on public.invoice_jobs for each row execute function private.touch_updated_at();

create function public.record_manual_payment(p_stay uuid,p_cycles integer,p_method public.payment_method,p_bank_reference text,p_request uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor public.app_role := private.current_role(); who uuid := auth.uid(); s public.stays; u public.units; saved public.payments; ref text; rent numeric(14,2);
begin
 if actor is null or actor not in ('manager','admin','agent') or p_method is null or p_method = 'paystack' or (actor = 'agent' and p_method <> 'cash') then raise insufficient_privilege; end if;
 if p_cycles is null or p_cycles not between 1 and 120 or p_request is null then raise check_violation using message='Invalid number of cycles or request ID'; end if;
 if p_method='transfer' then
  if coalesce(length(btrim(p_bank_reference)),0) not between 3 and 80 or btrim(p_bank_reference) !~ '^[A-Za-z0-9][A-Za-z0-9 ./_-]*$' then raise check_violation using message='Invalid bank reference'; end if;
  ref := 'TRANSFER:' || upper(btrim(p_bank_reference));
 else ref := 'CASH:' || p_request::text;
 end if;
 select * into saved from public.payments where request_key=p_request;
 if found then
  if saved.entered_by=who and saved.stay_id=p_stay and saved.cycles_covered=p_cycles and saved.method=p_method and saved.reference=ref then return saved.id; end if;
  raise unique_violation;
 end if;
 select * into s from public.stays where id=p_stay and status in ('active','upcoming');
 if not found then raise check_violation using message='Choose an active or upcoming stay'; end if;
 select * into u from public.units where id=s.unit_id;
 rent := u.amount * p_cycles;
 insert into public.payments(stay_id,unit_id,amount,total_charged,cycles_covered,method,reference,entered_by,request_key,billing_cycle_snapshot)
 values(s.id,u.id,rent,rent,p_cycles,p_method,ref,who,p_request,u.billing_cycle) on conflict (request_key) do nothing returning * into saved;
 if saved.id is null then
  select * into saved from public.payments where request_key=p_request;
  if saved.entered_by is distinct from who or saved.stay_id is distinct from p_stay or saved.cycles_covered is distinct from p_cycles or saved.method is distinct from p_method or saved.reference is distinct from ref then raise unique_violation; end if;
 end if;
 return saved.id;
end $$;

-- Converts the Lagos wall-clock deadline before adding calendar months/years.
create function private.advance_expiry(anchor timestamptz,cycle public.billing_cycle,n integer)
returns timestamptz language sql stable strict set search_path = '' as $$
 select ((anchor at time zone 'Africa/Lagos') + case cycle
  when 'daily' then make_interval(days=>n) when 'weekly' then make_interval(days=>7*n)
  when 'monthly' then make_interval(months=>n) when 'yearly' then make_interval(years=>n) end) at time zone 'Africa/Lagos'
$$;

-- Confirmations and stay mutations for shortlets share the same per-unit lock.
create function private.lock_shortlet_stay_unit() returns trigger language plpgsql security definer set search_path = '' as $$
declare target uuid := coalesce(new.unit_id,old.unit_id);
begin
 perform pg_advisory_xact_lock(hashtextextended(target::text,417));
 if new.status = 'upcoming' and exists (select 1 from public.units u where u.id=target and u.unit_type='shortlet')
   and exists (select 1 from public.stays s where s.unit_id=target and s.id<>new.id and s.status='active' and s.expires_at>=new.start_at) then
   raise check_violation using message='Upcoming shortlet starts before the active stay clears';
 end if;
 return new;
end $$;
-- Lock in a statement-level trigger is not possible with row identities, so confirmation
-- acquires the stay row before the advisory lock, matching UPDATE's row-lock ordering.
create trigger lock_shortlet_stay before insert or update on public.stays for each row execute function private.lock_shortlet_stay_unit();

create function public.confirm_manual_payment(p_payment uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare actor public.app_role := private.current_role(); who uuid := auth.uid(); p public.payments; s public.stays; u public.units;
 next_at timestamptz; expiry timestamptz; stamp timestamptz := statement_timestamp(); inv text; seq text; invoice_payload jsonb;
begin
 if actor is null or actor not in ('manager','admin','agent') then raise insufficient_privilege; end if;
 select * into p from public.payments where id=p_payment for update;
 if not found or p.method='paystack' or (actor='agent' and p.method <> 'cash') then raise insufficient_privilege; end if;
 if p.status='paid' then return p.id; end if;
 if p.status<>'pending' or p.request_key is null or p.billing_cycle_snapshot is null then raise check_violation using message='Only validated pending payments can be confirmed'; end if;
 select * into s from public.stays where id=p.stay_id for update;
 if s.status not in ('active','upcoming') then raise check_violation using message='The stay is no longer active or upcoming'; end if;
 perform pg_advisory_xact_lock(hashtextextended(s.unit_id::text,417));
 select * into u from public.units where id=p.unit_id;
 expiry := private.advance_expiry(s.expires_at,p.billing_cycle_snapshot,p.cycles_covered);
 if u.unit_type='shortlet' then
  select min(start_at) into next_at from public.stays where unit_id=u.id and id<>s.id and status='upcoming' and start_at>=s.start_at;
  if next_at is not null and expiry >= next_at then raise check_violation using message='This extension conflicts with the next shortlet stay'; end if;
 end if;
 seq := nextval('private.invoice_sequence')::text;
 inv := 'INV-' || lpad(seq,greatest(6,length(seq)),'0');
 update public.stays set expires_at=expiry where id=s.id;
 update public.payments set status='paid',paid_at=stamp,confirmed_by=who,confirmed_at=stamp,
  confirmed_by_agent=(actor='agent'),invoice_number=inv,period_start_at=s.expires_at,period_end_at=expiry where id=p.id;
 select jsonb_build_object('invoice_number',inv,'tenant_name',o.full_name,'tenant_email',o.email,'property',pr.name,'unit',u.unit_label,
  'period_start',s.expires_at,'period_end',expiry,'rent',p.amount,'paystack_fee',p.paystack_fee,'total',p.total_charged,
  'method',p.method,'paid_at',stamp,'reference',p.reference,'business',coalesce((select jsonb_object_agg(key,value) from public.settings where key in ('business_name','business_email','business_address')),'{}'))
  into invoice_payload from public.occupants o cross join public.properties pr where o.id=s.occupant_id and pr.id=u.property_id;
 insert into public.invoice_jobs(payment_id,payload) values(p.id,invoice_payload);
 return p.id;
end $$;

create function public.review_agent_payment(p_payment uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare actor public.app_role := private.current_role(); p public.payments;
begin
 if actor is null or actor not in ('manager','admin') then raise insufficient_privilege; end if;
 select * into p from public.payments where id=p_payment for update;
 if not found or not p.confirmed_by_agent or p.status<>'paid' then raise check_violation; end if;
 if p.admin_reviewed_at is null then update public.payments set admin_reviewed_at=statement_timestamp(),admin_reviewed_by=auth.uid() where id=p.id; end if;
 return p.id;
end $$;
revoke all on function public.record_manual_payment(uuid,integer,public.payment_method,text,uuid),public.confirm_manual_payment(uuid),public.review_agent_payment(uuid) from public,anon,authenticated;
grant execute on function public.record_manual_payment(uuid,integer,public.payment_method,text,uuid),public.confirm_manual_payment(uuid),public.review_agent_payment(uuid) to authenticated;

-- n8n uses server credentials. A lease token fences stale executions.
create function public.claim_invoice_jobs() returns table(job_id uuid,payment_id uuid,lease_token uuid,payload jsonb)
language plpgsql security definer set search_path = '' as $$
begin
 update public.invoice_jobs j set state='uncertain',last_error='Email delivery could not be confirmed',lease_until=null
  where j.state='sending' and j.lease_until<statement_timestamp();
 update public.invoice_jobs j set state='failed',last_error='Retry limit reached',lease_until=null
  where j.state='processing' and j.attempts>=5 and j.lease_until<statement_timestamp();
 return query update public.invoice_jobs j set state='processing',attempts=j.attempts+1,lease_until=statement_timestamp()+interval '15 minutes',lease_token=gen_random_uuid()
 where j.id in (select q.id from public.invoice_jobs q where q.attempts<5 and ((q.state='queued' and q.available_at<=statement_timestamp()) or
 (q.state='processing' and q.lease_until<statement_timestamp())) order by q.available_at,q.id limit 10 for update skip locked)
 returning j.id,j.payment_id,j.lease_token,j.payload;
end $$;

create function public.invoice_begin_send(p_job uuid,p_lease uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
 update public.invoice_jobs set state='sending',lease_until=statement_timestamp()+interval '15 minutes'
 where id=p_job and lease_token=p_lease and state='processing' and lease_until>statement_timestamp() returning payment_id into pid;
 if pid is null then return false; end if;
 update public.payments set invoice_pdf_path='payments/'||pid::text||'.pdf' where id=pid;
 return true;
end $$;

create function public.invoice_finish(p_job uuid,p_lease uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
 update public.invoice_jobs set state='sent',lease_until=null,last_error=null
 where id=p_job and lease_token=p_lease and state in ('sending','uncertain') returning payment_id into pid;
 if pid is null then return false; end if;
 update public.payments set invoice_sent_at=statement_timestamp() where id=pid;
 return true;
end $$;

create function public.invoice_fail(p_job uuid,p_lease uuid,p_error text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
 update public.invoice_jobs set state=case when state='sending' then 'uncertain' when attempts>=5 then 'failed' else 'queued' end,
  last_error=left(p_error,180),available_at=statement_timestamp()+interval '2 minutes',lease_until=null
 where id=p_job and lease_token=p_lease and state in ('processing','sending');
 return found;
end $$;
revoke all on function public.claim_invoice_jobs(),public.invoice_begin_send(uuid,uuid),public.invoice_finish(uuid,uuid), public.invoice_fail(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.claim_invoice_jobs(),public.invoice_begin_send(uuid,uuid),public.invoice_finish(uuid,uuid),public.invoice_fail(uuid,uuid,text) to service_role;
