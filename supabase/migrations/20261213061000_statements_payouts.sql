-- Monthly and quarterly statement periods use an exclusive end date in Lagos.
alter table public.payouts add column fee_quarter date;
alter table public.payouts add constraint fee_quarter_valid check (fee_quarter is null or
 (type='management_fee' and fee_quarter=date_trunc('quarter',fee_quarter::timestamp)::date));
create index payout_fee_quarter_idx on public.payouts(fee_quarter,paid_at) where type='management_fee';
create index statements_period_idx on public.statements(period_start,period_end);
create index payments_paid_time_idx on public.payments(paid_at,unit_id) where status='paid';
revoke insert on public.payouts from authenticated;
revoke insert (owner_id,type,amount,paid_at,method,reference,recorded_by) on public.payouts from authenticated;
drop policy record_payout on public.payouts;

create function public.record_business_payout(p_owner uuid,p_type public.payout_type,p_amount numeric,
 p_paid_at timestamptz,p_method public.payment_method,p_reference text,p_quarter date) returns uuid
language plpgsql security definer set search_path='' as $$
declare role public.app_role:=private.current_role(); result uuid; ref text:=upper(btrim(p_reference));
begin
 if role is null or role not in ('manager','admin') then raise insufficient_privilege; end if;
 if p_type is null or p_amount is null or p_amount<=0 or p_amount>999999999999.99 or p_amount<>round(p_amount,2) or
  p_paid_at is null or p_paid_at>statement_timestamp() or p_method is null or p_method not in ('cash','transfer') or
  ref is null or ref !~ '^[A-Z0-9][A-Z0-9 ./_:-]{2,79}$' then raise check_violation using message='Enter a valid amount, paid time, method and reference'; end if;
 if (p_type='owner_payout' and (p_owner is null or p_quarter is not null)) or
  (p_type='management_fee' and (p_owner is not null or p_quarter is null or p_quarter<>date_trunc('quarter',p_quarter::timestamp)::date or
    p_quarter>date_trunc('quarter',p_paid_at at time zone 'Africa/Lagos')::date)) then
  raise check_violation using message='Choose an owner or a valid management fee quarter'; end if;
 if p_owner is not null and not exists(select 1 from public.owners where id=p_owner) then raise foreign_key_violation; end if;
 perform pg_advisory_xact_lock(hashtextextended(ref,520));
 if exists(select 1 from public.payouts where upper(btrim(reference))=ref) then raise unique_violation using message='Payout reference is already recorded'; end if;
 insert into public.payouts(owner_id,type,amount,paid_at,method,reference,recorded_by,fee_quarter)
 values(p_owner,p_type,p_amount,p_paid_at,p_method,ref,auth.uid(),p_quarter) returning id into result;
 return result;
end $$;
create index payouts_reference_ci_idx on public.payouts(upper(btrim(reference)));
create function public.payout_owner_labels() returns table(owner_id uuid,owner_name text)
language sql stable security definer set search_path='' as $$
 select o.id,o.name from public.owners o where (select private.current_role()) in ('manager','admin')
$$;

create table public.statement_jobs(
 id uuid primary key default gen_random_uuid(), statement_id uuid not null references public.statements(id),
 payload jsonb not null, requested_by uuid references public.profiles(id), is_resend boolean not null default false,
 state text not null default 'queued' check(state in ('queued','processing','sending','sent','failed','uncertain')),
 attempts integer not null default 0, available_at timestamptz not null default now(), lease_token uuid, lease_until timestamptz,
 last_error text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.statement_jobs enable row level security;
revoke all on public.statement_jobs from public,anon,authenticated,service_role;
create index statement_jobs_statement_idx on public.statement_jobs(statement_id);
create index statement_jobs_actor_idx on public.statement_jobs(requested_by) where requested_by is not null;
create index statement_jobs_work_idx on public.statement_jobs(state,available_at,lease_until);
create unique index statement_jobs_original_idx on public.statement_jobs(statement_id) where not is_resend;
create unique index statement_jobs_resend_idx on public.statement_jobs(statement_id) where is_resend and state in ('queued','processing','sending','uncertain');
create trigger touch_updated_at before update on public.statement_jobs for each row execute function private.touch_updated_at();
create trigger audit_statement_job after insert on public.statement_jobs for each row execute function private.audit_row();

create function private.generate_owner_statement(p_owner uuid,p_start date,p_frequency public.statement_frequency,p_actor uuid)
returns uuid language plpgsql set search_path='' as $$
declare o public.owners; saved public.statements; last_day date; a timestamptz; b timestamptz; rent numeric; repairs numeric; fee numeric;
begin
 if p_start is null or p_frequency is null or p_start<>date_trunc('month',p_start::timestamp)::date or
  (p_frequency='quarterly' and p_start<>date_trunc('quarter',p_start::timestamp)::date) then
  raise check_violation using message='Choose the first day of a calendar month or quarter'; end if;
 last_day:=(p_start+case when p_frequency='monthly' then interval '1 month' else interval '3 months' end)::date;
 if last_day>(statement_timestamp() at time zone 'Africa/Lagos')::date then raise check_violation using message='Only completed periods can be closed'; end if;
 select * into o from public.owners where id=p_owner for update;
 if not found then raise check_violation using message='Owner not found'; end if;
 select * into saved from public.statements where owner_id=o.id and period_start=p_start and period_end=last_day;
 if found then return saved.id; end if;
 if exists(select 1 from public.statements s where s.owner_id=o.id and s.period_start<last_day and s.period_end>p_start) then
  raise check_violation using message='This period overlaps a saved statement'; end if;
 a:=p_start::timestamp at time zone 'Africa/Lagos'; b:=last_day::timestamp at time zone 'Africa/Lagos';
 select coalesce(sum(p.amount),0) into rent from public.payments p join public.units u on u.id=p.unit_id join public.properties pr on pr.id=u.property_id
  where pr.owner_id=o.id and p.status='paid' and p.paid_at>=a and p.paid_at<b;
 select coalesce(sum(r.total_cost),0) into repairs from public.repairs r join public.units u on u.id=r.unit_id join public.properties pr on pr.id=u.property_id
  where pr.owner_id=o.id and r.status='fixed' and r.fixed_at>=a and r.fixed_at<b;
 fee:=round(rent*o.commission_rate,2);
 insert into public.statements(owner_id,period_start,period_end,rent_collected,commission_rate,commission_amount,repairs_total,amount_owed)
 values(o.id,p_start,last_day,rent,o.commission_rate,fee,repairs,rent-fee-repairs) returning * into saved;
 insert into public.statement_jobs(statement_id,requested_by,payload) values(saved.id,p_actor,jsonb_build_object(
  'owner_name',o.name,'owner_email',o.email,'period_start',p_start,'period_end',last_day,'rent_collected',rent,'commission_rate',o.commission_rate,
  'commission_amount',fee,'repairs_total',repairs,'amount_owed',saved.amount_owed,'generated_at',saved.generated_at,
  'business',coalesce((select jsonb_object_agg(key,value) from public.settings where key in ('business_name','business_email','business_address')),'{}'::jsonb)));
 return saved.id;
end $$;
revoke all on function private.generate_owner_statement(uuid,date,public.statement_frequency,uuid) from public,anon,authenticated;

create function public.generate_owner_statement(p_owner uuid,p_start date,p_frequency public.statement_frequency) returns uuid
language plpgsql security definer set search_path='' as $$
begin
 if (select private.current_role()) is distinct from 'manager'::public.app_role then raise insufficient_privilege; end if;
 return private.generate_owner_statement(p_owner,p_start,p_frequency,auth.uid());
end $$;

-- Only the last closed period is scheduled; managers explicitly backfill older periods.
-- The worker reports skipped owners separately so another owner's schedule still runs.
create function public.schedule_owner_statements() returns jsonb
language plpgsql security definer set search_path='' as $$
declare o record; a date; b date; n integer:=0; failures integer:=0; month_start date; quarter_start date;
begin
 month_start:=date_trunc('month',statement_timestamp() at time zone 'Africa/Lagos')::date;
 quarter_start:=date_trunc('quarter',statement_timestamp() at time zone 'Africa/Lagos')::date;
 for o in select id,statement_frequency from public.owners order by id loop
  if o.statement_frequency='monthly' then b:=month_start;a:=(b-interval '1 month')::date;
  else b:=quarter_start;a:=(b-interval '3 months')::date; end if;
  begin
   if not exists(select 1 from public.statements where owner_id=o.id and period_start=a and period_end=b) then
    perform private.generate_owner_statement(o.id,a,o.statement_frequency,null);n:=n+1;
   end if;
  exception when check_violation or numeric_value_out_of_range then failures:=failures+1;
  end;
 end loop;
 return jsonb_build_object('queued',n,'failed',failures);
end $$;

create function public.request_statement_resend(p_statement uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare s public.statements; j public.statement_jobs; result uuid;
begin
 if (select private.current_role()) is distinct from 'manager'::public.app_role then raise insufficient_privilege; end if;
 select * into s from public.statements where id=p_statement for update;
 if not found or s.sent_at is null or s.pdf_path is distinct from ('owners/'||s.id::text||'.pdf') then raise check_violation using message='The original statement must be sent before it can be resent'; end if;
 select * into j from public.statement_jobs where statement_id=s.id and not is_resend and state='sent';
 if not found then raise check_violation using message='Original statement delivery could not be verified'; end if;
 if exists(select 1 from public.statement_jobs where statement_id=s.id and is_resend and
  (state in ('queued','processing','sending','uncertain') or created_at>statement_timestamp()-interval '5 minutes')) then
  raise check_violation using message='A resend is already pending, uncertain or too recent'; end if;
 insert into public.statement_jobs(statement_id,requested_by,is_resend,payload) values(s.id,auth.uid(),true,j.payload) returning id into result;
 return result;
end $$;

create function public.claim_statement_jobs() returns table(job_id uuid,statement_id uuid,lease_token uuid,payload jsonb)
language plpgsql security definer set search_path='' as $$
begin
 update public.statement_jobs j set state='uncertain',last_error='Delivery not recorded',lease_until=null where j.state='sending' and j.lease_until<statement_timestamp();
 update public.statement_jobs j set state='failed',last_error='Retry limit reached',lease_until=null where j.state='processing' and j.lease_until<statement_timestamp() and j.attempts>=5;
 return query update public.statement_jobs j set state='processing',attempts=j.attempts+1,lease_until=statement_timestamp()+interval '15 minutes',lease_token=gen_random_uuid()
 where j.id in (select q.id from public.statement_jobs q where q.attempts<5 and ((q.state='queued' and q.available_at<=statement_timestamp()) or
  (q.state='processing' and q.lease_until<statement_timestamp())) order by q.available_at,q.id limit 10 for update skip locked)
 returning j.id,j.statement_id,j.lease_token,j.payload||jsonb_build_object('resend',j.is_resend);
end $$;
create function public.statement_begin_send(p_job uuid,p_lease uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare sid uuid; resend boolean;
begin
 update public.statement_jobs set state='sending',lease_until=statement_timestamp()+interval '15 minutes'
 where id=p_job and lease_token=p_lease and state='processing' and lease_until>statement_timestamp()
 and exists(select 1 from storage.objects so where so.bucket_id='statements' and so.name='owners/'||statement_jobs.statement_id::text||'.pdf'
  and so.metadata->>'mimetype'='application/pdf' and so.metadata->>'size' ~ '^[1-9][0-9]*$')
 returning statement_id,is_resend into sid,resend;
 if sid is null then return false; end if;
 if not resend then update public.statements set pdf_path='owners/'||sid::text||'.pdf' where id=sid;end if;
 return true;
end $$;
create function public.statement_finish(p_job uuid,p_lease uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare sid uuid; resend boolean;
begin
 update public.statement_jobs set state='sent',lease_until=null,last_error=null where id=p_job and lease_token=p_lease and state in ('sending','uncertain') returning statement_id,is_resend into sid,resend;
 if sid is null then return false; end if;
 if not resend then update public.statements set sent_at=statement_timestamp() where id=sid;end if;
 return true;
end $$;
create function public.statement_fail(p_job uuid,p_lease uuid,p_error text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 update public.statement_jobs set state=case when state='sending' then 'uncertain' when attempts>=5 then 'failed' else 'queued' end,
 last_error=left(p_error,180),available_at=statement_timestamp()+interval '2 minutes',lease_until=null
 where id=p_job and lease_token=p_lease and state in ('processing','sending');return found;
end $$;

revoke all on function public.record_business_payout(uuid,public.payout_type,numeric,timestamptz,public.payment_method,text,date),public.payout_owner_labels(),public.generate_owner_statement(uuid,date,public.statement_frequency),public.request_statement_resend(uuid) from public,anon,authenticated;
grant execute on function public.record_business_payout(uuid,public.payout_type,numeric,timestamptz,public.payment_method,text,date),public.payout_owner_labels(),public.generate_owner_statement(uuid,date,public.statement_frequency),public.request_statement_resend(uuid) to authenticated;
revoke all on function public.schedule_owner_statements(),public.claim_statement_jobs(),public.statement_begin_send(uuid,uuid),public.statement_finish(uuid,uuid),public.statement_fail(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.schedule_owner_statements(),public.claim_statement_jobs(),public.statement_begin_send(uuid,uuid),public.statement_finish(uuid,uuid),public.statement_fail(uuid,uuid,text) to service_role;

create function public.manager_quarter_finance(p_start date)
returns table(rent_collected numeric,repairs_total numeric,commission_earned numeric,fee_withdrawn numeric,fee_remaining numeric,statement_count bigint)
language plpgsql stable security definer set search_path='' as $$
declare b date; x timestamptz;y timestamptz; rent numeric; repairs numeric; earned numeric; withdrawn numeric; n bigint;
begin
 if (select private.current_role()) is distinct from 'manager'::public.app_role then raise insufficient_privilege; end if;
 if p_start is null or p_start<>date_trunc('quarter',p_start::timestamp)::date or p_start>date_trunc('quarter',statement_timestamp() at time zone 'Africa/Lagos')::date then
  raise check_violation using message='Choose a current or past Lagos quarter';end if;
 b:=(p_start+interval '3 months')::date;x:=p_start::timestamp at time zone 'Africa/Lagos';y:=b::timestamp at time zone 'Africa/Lagos';
 select coalesce(sum(p.amount),0) into rent from public.payments p where p.status='paid' and p.paid_at>=x and p.paid_at<y and p.paid_at<=statement_timestamp();
 select coalesce(sum(r.total_cost),0) into repairs from public.repairs r where r.status='fixed' and r.fixed_at>=x and r.fixed_at<y and r.fixed_at<=statement_timestamp();
 select coalesce(sum(s.commission_amount),0),count(*) into earned,n from public.statements s where s.period_start>=p_start and s.period_end<=b;
 select coalesce(sum(p.amount),0) into withdrawn from public.payouts p where p.type='management_fee' and p.paid_at<=statement_timestamp()
  and coalesce(p.fee_quarter,date_trunc('quarter',p.paid_at at time zone 'Africa/Lagos')::date)=p_start;
 return query select rent,repairs,earned,withdrawn,earned-withdrawn,n;
end $$;
revoke all on function public.manager_quarter_finance(date) from public,anon,authenticated;
grant execute on function public.manager_quarter_finance(date) to authenticated;

-- Staff see delivery state without access to the queued recipient or payload.
create function public.statement_delivery_status() returns table(statement_id uuid, state text, is_resend boolean)
language plpgsql stable security definer set search_path='' as $$
begin
 if coalesce((select private.current_role()) in ('manager','admin'),false) is false then raise insufficient_privilege; end if;
 return query select distinct on(j.statement_id) j.statement_id,
 case when j.state='sending' and j.lease_until<statement_timestamp() then 'uncertain' else j.state end,j.is_resend
 from public.statement_jobs j order by j.statement_id,j.created_at desc,j.is_resend desc,j.id desc;
end $$;
revoke all on function public.statement_delivery_status() from public,anon,authenticated;
grant execute on function public.statement_delivery_status() to authenticated;
