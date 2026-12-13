create function private.owner_balance_values(p_owner uuid)
returns table(rent numeric,repairs numeric,commission numeric,owed numeric,payouts numeric,balance numeric)
language sql stable set search_path='' as $$
 select s.rent,s.repairs,s.commission,s.owed,p.payouts,s.owed-p.payouts from
 (select coalesce(sum(rent_collected),0) rent,coalesce(sum(repairs_total),0) repairs,coalesce(sum(commission_amount),0) commission,coalesce(sum(amount_owed),0) owed
    from public.statements where owner_id=p_owner) s
 cross join (select coalesce(sum(amount),0) payouts from public.payouts where owner_id=p_owner and type='owner_payout' and paid_at<=statement_timestamp()) p
$$;
revoke all on function private.owner_balance_values(uuid) from public,anon,authenticated;

create function public.manager_owner_balances()
returns table(owner_id uuid,owner_name text,total_owed numeric,total_paid numeric,balance numeric)
language sql stable security definer set search_path='' as $$
 select o.id,o.name,b.owed,b.payouts,b.balance from public.owners o cross join lateral private.owner_balance_values(o.id) b
 where (select private.current_role())='manager'
$$;

create function public.owner_portal_summary()
returns table(owner_name text,rent numeric,repairs numeric,commission numeric,owed numeric,payouts numeric,balance numeric)
language sql stable security definer set search_path='' as $$
 select o.name,b.rent,b.repairs,b.commission,b.owed,b.payouts,b.balance from public.owners o cross join lateral private.owner_balance_values(o.id) b
 where o.id=(select private.current_owner())
$$;

create function public.owner_property_collections()
returns table(property_id uuid,rent numeric,repairs numeric)
language sql stable security definer set search_path='' as $$
 select pr.id,
  (select coalesce(sum(p.amount),0) from public.units u join public.payments p on p.unit_id=u.id where u.property_id=pr.id and p.status='paid'),
  (select coalesce(sum(r.total_cost),0) from public.units u join public.repairs r on r.unit_id=u.id where u.property_id=pr.id and r.status='fixed')
 from public.properties pr where pr.owner_id=(select private.current_owner())
$$;
revoke all on function public.manager_owner_balances(),public.owner_portal_summary(),public.owner_property_collections() from public,anon,authenticated;
grant execute on function public.manager_owner_balances(),public.owner_portal_summary(),public.owner_property_collections() to authenticated;

-- Finance settings are written through one typed, validated manager RPC.
revoke insert (key,value), update (value) on public.settings from authenticated;
create function public.save_business_settings(p_values jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare k text; v text; percent numeric; flat numeric; waiver numeric; cap numeric;
begin
 if (select private.current_role()) is distinct from 'manager'::public.app_role then raise insufficient_privilege; end if;
 if jsonb_typeof(p_values) is distinct from 'object' then raise check_violation;end if;
 foreach k in array array['business_name','business_email','business_address','bank_name','bank_account_name','bank_account_number','paystack_percent','paystack_flat','paystack_flat_waived_below','paystack_cap'] loop
  if jsonb_typeof(p_values->k) is distinct from 'string' then raise check_violation using message='Supply all business and fee settings';end if;
  v:=btrim(p_values->>k);
  if length(v)>250 or v~'[[:cntrl:]]' or (k='business_name' and length(v)=0) or
   (k='business_email' and v<>'' and v!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') or
   (k='bank_account_number' and v<>'' and v!~'^[0-9]{10}$') or
   (k='paystack_percent' and v!~'^0(\.[0-9]{1,8})?$') or
   (k in ('paystack_flat','paystack_flat_waived_below','paystack_cap') and v!~'^[0-9]{1,12}(\.[0-9]{1,2})?$') then
   raise check_violation using message='One or more business or Paystack values are invalid';end if;
  insert into public.settings(key,value) values(k,v) on conflict(key) do update set value=excluded.value;
 end loop;
 percent:=(p_values->>'paystack_percent')::numeric;flat:=(p_values->>'paystack_flat')::numeric;
 waiver:=(p_values->>'paystack_flat_waived_below')::numeric;cap:=(p_values->>'paystack_cap')::numeric;
 perform private.paystack_gross(1,percent,flat,waiver,cap);
 return true;
end $$;
revoke all on function public.save_business_settings(jsonb) from public,anon,authenticated;
grant execute on function public.save_business_settings(jsonb) to authenticated;

-- One portal login per owner by default. Staff accounts are not converted, and
-- account creation never accepts a manager-supplied password or role.
create unique index profiles_owner_login_idx on public.profiles(owner_id) where role='owner';
create function public.manager_owner_login_exists(p_owner uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
 if (select private.current_role()) is distinct from 'manager'::public.app_role then raise insufficient_privilege; end if;
 return exists(select 1 from public.profiles where role='owner' and owner_id=p_owner);
end $$;
create function public.link_owner_portal_account(p_actor uuid,p_owner uuid,p_account uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare o public.owners;
begin
 if not exists(select 1 from public.profiles where id=p_actor and role='manager') then raise insufficient_privilege;end if;
 select * into o from public.owners where id=p_owner for update;
 if not found or not exists(select 1 from auth.users where id=p_account and lower(btrim(email))=lower(btrim(o.email))) then raise check_violation;end if;
 if exists(select 1 from public.profiles where id=p_account or (role='owner' and owner_id=o.id)) then raise unique_violation;end if;
 perform set_config('request.jwt.claim.sub',p_actor::text,true);
 insert into public.profiles(id,full_name,email,role,owner_id) values(p_account,o.name,o.email,'owner',o.id);
 return p_account;
end $$;
revoke all on function public.manager_owner_login_exists(uuid), public.link_owner_portal_account(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.manager_owner_login_exists(uuid) to authenticated;
grant execute on function public.link_owner_portal_account(uuid,uuid,uuid) to service_role;
