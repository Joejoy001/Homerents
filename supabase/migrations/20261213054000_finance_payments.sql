-- Count contractual cycle starts, anchored at the original Lagos wall-clock deadline.
create function private.overdue_cycles(p_deadline timestamptz,p_cycle public.billing_cycle,p_now timestamptz)
returns integer language sql stable strict set search_path = '' as $$
 with wall as (select p_deadline at time zone 'Africa/Lagos' as a, p_now at time zone 'Africa/Lagos' as b),
 steps as (select case p_cycle
  when 'daily' then floor(extract(epoch from b-a)/86400)::integer
  when 'weekly' then floor(extract(epoch from b-a)/604800)::integer
  when 'monthly' then ((extract(year from b)-extract(year from a))*12+extract(month from b)-extract(month from a))::integer
  when 'yearly' then (extract(year from b)-extract(year from a))::integer end as n from wall)
 select case when p_now<=p_deadline then 0 else greatest(1,n+1-
   case when private.advance_expiry(p_deadline,p_cycle,n)>p_now then 1 else 0 end) end from steps
$$;
revoke all on function private.overdue_cycles(timestamptz,public.billing_cycle,timestamptz) from public,anon,authenticated;

create function public.staff_stay_amounts_owed()
returns table(stay_id uuid,cycles_owed integer,amount_owed numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
 if (select private.current_role()) is null or (select private.current_role()) not in ('manager','admin','agent') then raise insufficient_privilege; end if;
 return query select s.id,cycles.n,u.amount*cycles.n from public.stays s join public.units u on u.id=s.unit_id
 cross join lateral (select private.overdue_cycles(s.expires_at,u.billing_cycle,statement_timestamp()) as n) cycles
 where s.status='active' and s.start_at<=statement_timestamp() and s.expires_at<statement_timestamp();
end $$;
revoke all on function public.staff_stay_amounts_owed() from public,anon,authenticated;
grant execute on function public.staff_stay_amounts_owed() to authenticated;

-- Agents may file transfer claims but read only their own transfers (and staff cash).
-- Confirmation remains independently protected by confirm_manual_payment().
alter policy staff_payments on public.payments using (
 (select private.current_role()) in ('manager','admin') or
 ((select private.current_role())='agent' and (method='cash' or (method='transfer' and entered_by=(select auth.uid()))))
);

create or replace function public.record_manual_payment(p_stay uuid,p_cycles integer,p_method public.payment_method,p_bank_reference text,p_request uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor public.app_role := private.current_role(); who uuid := auth.uid(); s public.stays; u public.units; saved public.payments; ref text; rent numeric(14,2);
begin
 if actor is null or actor not in ('manager','admin','agent') or p_method is null or p_method = 'paystack' then raise insufficient_privilege; end if;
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

-- Preserve original delivery, invoice number, PDF path and payment audit history.
-- A resend is a new job; an unresolved send blocks another resend.
alter table public.invoice_jobs add column resend_requested_by uuid references public.profiles(id);
create index invoice_jobs_resend_actor_idx on public.invoice_jobs(resend_requested_by) where resend_requested_by is not null;
create unique index invoice_jobs_original_idx on public.invoice_jobs(payment_id) where resend_requested_by is null;
create unique index invoice_jobs_open_resend_idx on public.invoice_jobs(payment_id)
 where resend_requested_by is not null and state in ('queued','processing','sending','uncertain');
create index invoice_jobs_payment_idx on public.invoice_jobs(payment_id);
alter table public.invoice_jobs drop constraint invoice_jobs_payment_id_key;
create trigger audit_invoice_resend after insert on public.invoice_jobs for each row
 when (new.resend_requested_by is not null) execute function private.audit_row();

create function public.request_invoice_resend(p_payment uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare actor public.app_role := private.current_role(); p public.payments; original public.invoice_jobs; job uuid;
begin
 if actor is null or actor not in ('manager','admin') then raise insufficient_privilege; end if;
 select * into p from public.payments where id=p_payment for update;
 if not found or p.status<>'paid' or p.invoice_sent_at is null or p.invoice_number is null
  or p.invoice_pdf_path is distinct from 'payments/'||p_payment::text||'.pdf' then
  raise check_violation using message='The original invoice must be sent and saved before it can be resent';
 end if;
 select * into original from public.invoice_jobs where payment_id=p.id and resend_requested_by is null and state='sent';
 if not found then raise check_violation using message='The original invoice delivery was not recorded'; end if;
 select id into job from public.invoice_jobs where payment_id=p.id and resend_requested_by is not null and state in ('queued','processing','sending','uncertain');
 if found then raise check_violation using message='A resend is already queued or its delivery needs to be checked'; end if;
 if exists (select 1 from public.invoice_jobs where payment_id=p.id and resend_requested_by is not null and created_at>statement_timestamp()-interval '5 minutes') then
  raise check_violation using message='A resend was requested recently. Check delivery before trying again';
 end if;
 insert into public.invoice_jobs(payment_id,payload,resend_requested_by) values(p.id,original.payload,auth.uid()) returning id into job;
 return job;
end $$;
revoke all on function public.request_invoice_resend(uuid) from public,anon,authenticated;
grant execute on function public.request_invoice_resend(uuid) to authenticated;

create function private.claim_invoice_batch(include_resends boolean)
returns table(job_id uuid,payment_id uuid,lease_token uuid,payload jsonb)
language plpgsql set search_path = '' as $$
begin
 update public.invoice_jobs j set state='uncertain',last_error='Email delivery could not be confirmed',lease_until=null
  where j.state='sending' and j.lease_until<statement_timestamp() and (include_resends or j.resend_requested_by is null);
 update public.invoice_jobs j set state='failed',last_error='Retry limit reached',lease_until=null
  where j.state='processing' and j.attempts>=5 and j.lease_until<statement_timestamp() and (include_resends or j.resend_requested_by is null);
 return query update public.invoice_jobs j set state='processing',attempts=j.attempts+1,lease_until=statement_timestamp()+interval '15 minutes',lease_token=gen_random_uuid()
 where j.id in (select q.id from public.invoice_jobs q where (include_resends or q.resend_requested_by is null) and q.attempts<5 and
  ((q.state='queued' and q.available_at<=statement_timestamp()) or (q.state='processing' and q.lease_until<statement_timestamp()))
  order by q.available_at,q.id limit 10 for update skip locked)
 returning j.id,j.payment_id,j.lease_token,
  case when j.resend_requested_by is null then j.payload else j.payload||'{"resend":true}'::jsonb end;
end $$;
revoke all on function private.claim_invoice_batch(boolean) from public,anon,authenticated;

-- Old imports cannot accidentally regenerate or send a resend job.
create or replace function public.claim_invoice_jobs() returns table(job_id uuid,payment_id uuid,lease_token uuid,payload jsonb)
language sql security definer set search_path = '' as $$ select * from private.claim_invoice_batch(false) $$;
create function public.claim_invoice_jobs_v2() returns table(job_id uuid,payment_id uuid,lease_token uuid,payload jsonb)
language sql security definer set search_path = '' as $$ select * from private.claim_invoice_batch(true) $$;
revoke all on function public.claim_invoice_jobs_v2() from public,anon,authenticated;
grant execute on function public.claim_invoice_jobs_v2() to service_role;

create or replace function public.invoice_begin_send(p_job uuid,p_lease uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare pid uuid; resend_actor uuid;
begin
 update public.invoice_jobs set state='sending',lease_until=statement_timestamp()+interval '15 minutes'
 where id=p_job and lease_token=p_lease and state='processing' and lease_until>statement_timestamp() returning payment_id,resend_requested_by into pid,resend_actor;
 if pid is null then return false; end if;
 if resend_actor is null then update public.payments set invoice_pdf_path='payments/'||pid::text||'.pdf' where id=pid; end if;
 return true;
end $$;
create or replace function public.invoice_finish(p_job uuid,p_lease uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare pid uuid; resend_actor uuid;
begin
 update public.invoice_jobs set state='sent',lease_until=null,last_error=null
 where id=p_job and lease_token=p_lease and state in ('sending','uncertain') returning payment_id,resend_requested_by into pid,resend_actor;
 if pid is null then return false; end if;
 if resend_actor is null then update public.payments set invoice_sent_at=statement_timestamp() where id=pid; end if;
 return true;
end $$;
