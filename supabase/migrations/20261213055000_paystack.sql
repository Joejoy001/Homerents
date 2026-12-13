-- Nigeria local checkout rates from https://paystack.com/pricing. Rates are
-- editable by the manager through the existing settings boundary.
insert into public.settings(key,value) values
 ('paystack_percent','0.015'),('paystack_flat','100.00'),
 ('paystack_flat_waived_below','2500.00'),('paystack_cap','2000.00') on conflict (key) do nothing;

alter table public.payments
 add column paystack_mode text check (paystack_mode in ('test','live')),
 add column paystack_checkout_url text,
 add column paystack_occupant_id uuid references public.occupants(id),
 add column paystack_due_at timestamptz,
 add constraint paystack_checkout_details check (
  (paystack_mode is null and paystack_checkout_url is null and paystack_occupant_id is null and paystack_due_at is null) or
  (method='paystack' and paystack_mode is not null and paystack_occupant_id is not null and paystack_due_at is not null and
   (paystack_checkout_url is null or paystack_checkout_url ~ '^https://checkout\.paystack\.com/[A-Za-z0-9_-]{1,200}$'))
 );
create index payments_paystack_pending_idx on public.payments(stay_id,paystack_mode,paystack_due_at) where status='pending' and method='paystack';
create index payments_paystack_occupant_idx on public.payments(paystack_occupant_id) where paystack_occupant_id is not null;

-- Solve on whole kobo, separately on either side of the waiver threshold,
-- where net = gross minus the rounded, capped fee is monotonic. Prefer the
-- lowest exact gross if both branches can collect the same net.
create function private.paystack_gross(p_rent numeric,p_percent numeric,p_flat numeric,p_waiver numeric,p_cap numeric)
returns numeric language plpgsql immutable strict set search_path = '' as $$
declare target bigint; hi bigint; lo bigint; mid bigint; maximum bigint; threshold bigint;
 flat_fee bigint; capped_fee bigint; fixed_fee bigint; net bigint; branch integer;
begin
 if p_rent<=0 or p_rent>999999999999.99 or p_percent<0 or p_percent>=1 or p_flat<0 or p_waiver<0 or p_cap<0
  or greatest(p_flat,p_waiver,p_cap)>999999999999.99
  or p_rent<>round(p_rent,2) or p_flat<>round(p_flat,2) or p_waiver<>round(p_waiver,2) or p_cap<>round(p_cap,2) then
  raise check_violation using message='Invalid Paystack fee settings or rent';
 end if;
 target:=(p_rent*100)::bigint; maximum:=least(99999999999999,target+(p_cap*100)::bigint);
 threshold:=(p_waiver*100)::bigint; flat_fee:=(p_flat*100)::bigint; capped_fee:=(p_cap*100)::bigint;
 for branch in 0..1 loop
  if branch=0 then lo:=target; hi:=least(maximum,threshold-1); fixed_fee:=0;
  else lo:=greatest(target,threshold); hi:=maximum; fixed_fee:=flat_fee; end if;
  if lo>hi then continue; end if;
  while lo<hi loop
   mid:=lo+(hi-lo)/2; net:=mid-least(capped_fee,round(mid*p_percent)::bigint+fixed_fee);
   if net<target then lo:=mid+1; else hi:=mid; end if;
  end loop;
  if lo-least(capped_fee,round(lo*p_percent)::bigint+fixed_fee)=target then return round(lo::numeric/100,2); end if;
 end loop;
 raise check_violation using message='Exact Paystack total is not available for these settings';
end $$;
revoke all on function private.paystack_gross(numeric,numeric,numeric,numeric,numeric) from public,anon,authenticated;

create function private.check_paystack_stay(s public.stays,p_cycle public.billing_cycle,p_cycles integer) returns timestamptz
language plpgsql set search_path = '' as $$
declare expiry timestamptz; next_at timestamptz;
begin
 if s.id is null or s.status not in ('active','upcoming') then raise check_violation using message='Choose an active or upcoming stay'; end if;
 perform pg_advisory_xact_lock(hashtextextended(s.unit_id::text,417));
 expiry:=private.advance_expiry(s.expires_at,p_cycle,p_cycles);
 if exists(select 1 from public.units where id=s.unit_id and unit_type='shortlet') then
  select min(start_at) into next_at from public.stays where unit_id=s.unit_id and id<>s.id and status='upcoming' and start_at>=s.start_at;
  if next_at is not null and expiry>=next_at then raise check_violation using message='Paystack extension conflicts with next shortlet stay'; end if;
 end if;
 return expiry;
end $$;
revoke all on function private.check_paystack_stay(public.stays,public.billing_cycle,integer) from public,anon,authenticated;

create function public.prepare_paystack_payment(p_actor uuid,p_stay uuid,p_cycles integer,p_request uuid,p_mode text)
returns table(payment_id uuid,reference text,email text,total_kobo bigint,checkout_url text,initialize boolean)
language plpgsql security definer set search_path = '' as $$
declare s public.stays; u public.units; p public.payments; tenant_email text; rent numeric; gross numeric;
 percent numeric; flat numeric; waiver numeric; cap numeric; ref text;
begin
 if not exists(select 1 from public.profiles where id=p_actor and role in ('manager','admin')) then raise insufficient_privilege; end if;
 if p_stay is null or p_cycles is null or p_cycles not between 1 and 120 or p_request is null or p_mode is null or p_mode not in ('test','live') then raise check_violation; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request::text,425));
 select * into p from public.payments where request_key=p_request;
 if found then
  if p.method<>'paystack' or p.entered_by is distinct from p_actor or p.stay_id is distinct from p_stay or p.cycles_covered is distinct from p_cycles or p.paystack_mode is distinct from p_mode then raise unique_violation; end if;
  if p.status<>'pending' then raise check_violation using message='This payment is no longer pending'; end if;
  return query select p.id,p.reference,null::text,(p.total_charged*100)::bigint,p.paystack_checkout_url,false;
  return;
 end if;
 select * into s from public.stays where id=p_stay for update;
 select * into u from public.units where id=s.unit_id;
 if exists(select 1 from public.payments where stay_id=p_stay and method='paystack' and status='pending' and paystack_mode=p_mode and paystack_due_at=s.expires_at) then
  raise check_violation using message='A Paystack link is already pending for this deadline';
 end if;
 perform private.check_paystack_stay(s,u.billing_cycle,p_cycles);
 select o.email into tenant_email from public.occupants o where id=s.occupant_id;
 if tenant_email is null or length(tenant_email)>254 or tenant_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise check_violation using message='A valid tenant email is required'; end if;
 select max(value) filter(where key='paystack_percent')::numeric,max(value) filter(where key='paystack_flat')::numeric,
  max(value) filter(where key='paystack_flat_waived_below')::numeric,max(value) filter(where key='paystack_cap')::numeric
 into percent,flat,waiver,cap from public.settings where key in ('paystack_percent','paystack_flat','paystack_flat_waived_below','paystack_cap');
 rent:=u.amount*p_cycles; gross:=private.paystack_gross(rent,percent,flat,waiver,cap);
 if gross is null then raise check_violation using message='Complete the Paystack fee settings first'; end if;
 ref:='HR-'||replace(gen_random_uuid()::text,'-','');
 insert into public.payments(stay_id,unit_id,amount,paystack_fee,total_charged,cycles_covered,method,reference,entered_by,request_key,billing_cycle_snapshot,paystack_mode,paystack_occupant_id,paystack_due_at)
 values(s.id,u.id,rent,gross-rent,gross,p_cycles,'paystack',ref,p_actor,p_request,u.billing_cycle,p_mode,s.occupant_id,s.expires_at) returning * into p;
 return query select p.id,p.reference,tenant_email,(p.total_charged*100)::bigint,null::text,true;
end $$;

create function public.save_paystack_checkout(p_payment uuid,p_reference text,p_url text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
 if p_url is null or p_url !~ '^https://checkout\.paystack\.com/[A-Za-z0-9_-]{1,200}$' then raise check_violation; end if;
 update public.payments set paystack_checkout_url=p_url where id=p_payment and reference=p_reference and method='paystack' and status='pending'
 and (paystack_checkout_url is null or paystack_checkout_url=p_url);
 return found;
end $$;

create function public.confirm_verified_paystack(p_reference text,p_payment uuid,p_kobo bigint,p_currency text,p_mode text,p_paid_at timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare p public.payments; s public.stays; u public.units; expiry timestamptz; stamp timestamptz:=statement_timestamp(); inv text; seq text; invoice_payload jsonb;
begin
 select * into p from public.payments where reference=p_reference for update;
 if not found or p.method<>'paystack' or p.paystack_mode is null or p.id is distinct from p_payment or p.paystack_mode is distinct from p_mode or p_currency is distinct from 'NGN'
  or p_kobo is distinct from (p.total_charged*100)::bigint or p_paid_at is null or p_paid_at>stamp+interval '5 minutes' then
  raise check_violation using message='Verified payment does not match the saved Paystack charge';
 end if;
 if p.status='paid' then return p.id; end if;
 if p.status<>'pending' or p.billing_cycle_snapshot is null then raise check_violation; end if;
 select * into s from public.stays where id=p.stay_id for update;
 if s.occupant_id is distinct from p.paystack_occupant_id or s.expires_at is distinct from p.paystack_due_at then
  raise check_violation using message='Stay changed since the link was created; reconcile the verified charge';
 end if;
 expiry:=private.check_paystack_stay(s,p.billing_cycle_snapshot,p.cycles_covered);
 select * into u from public.units where id=p.unit_id;
 seq:=nextval('private.invoice_sequence')::text; inv:='INV-'||lpad(seq,greatest(6,length(seq)),'0');
 update public.stays set expires_at=expiry where id=s.id;
 update public.payments set status='paid',paid_at=p_paid_at,confirmed_at=stamp,invoice_number=inv,period_start_at=s.expires_at,period_end_at=expiry where id=p.id;
 select jsonb_build_object('invoice_number',inv,'tenant_name',o.full_name,'tenant_email',o.email,'property',pr.name,'unit',u.unit_label,
  'period_start',s.expires_at,'period_end',expiry,'rent',p.amount,'paystack_fee',p.paystack_fee,'total',p.total_charged,
  'method',p.method,'paid_at',p_paid_at,'reference',p.reference,'business',coalesce((select jsonb_object_agg(key,value) from public.settings where key in ('business_name','business_email','business_address')),'{}'))
 into invoice_payload from public.occupants o cross join public.properties pr where o.id=s.occupant_id and pr.id=u.property_id;
 insert into public.invoice_jobs(payment_id,payload) values (p.id,invoice_payload);
 return p.id;
end $$;

revoke all on function public.prepare_paystack_payment(uuid,uuid,integer,uuid,text), public.save_paystack_checkout(uuid,text,text), public.confirm_verified_paystack(text,uuid,bigint,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.prepare_paystack_payment(uuid,uuid,integer,uuid,text), public.save_paystack_checkout(uuid,text,text), public.confirm_verified_paystack(text,uuid,bigint,text,text,timestamptz) to service_role;
