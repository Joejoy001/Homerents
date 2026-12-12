-- Atomic create-only import. Runs with the caller's privileges, not service-role rights.
create function public.import_property_units(input_rows jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare item jsonb; pid uuid; total integer := 0; prop_name text; prop_address text; prior_address text;
begin
 if (select private.current_role()) is distinct from 'manager'::public.app_role then
  raise insufficient_privilege using message = 'Only a manager can import property records';
 end if;
 if jsonb_typeof(input_rows) is distinct from 'array' then raise check_violation using message = 'Expected an array of rows'; end if;
 if jsonb_array_length(input_rows) not between 1 and 500 then raise check_violation using message = 'Import must contain 1 to 500 rows'; end if;
 -- Serialises concurrent imports so the same property is resolved consistently.
 perform pg_advisory_xact_lock(6121203);
 for item in select value from jsonb_array_elements(input_rows) loop
  prop_name := btrim(item->>'property_name'); prop_address := btrim(item->>'property_address');
  if coalesce(length(prop_name),0) not between 1 and 140 or coalesce(length(prop_address),0) not between 1 and 250
     or coalesce(length(btrim(item->>'unit_label')),0) not between 1 and 60
     or coalesce(item->>'amount','') !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$' then
    raise check_violation using message = 'A row contains missing or invalid property, unit or amount fields';
  end if;
  select p.id,p.address into pid,prior_address from public.properties p
    where p.owner_id=(item->>'owner_id')::uuid and lower(p.name)=lower(prop_name) order by p.id limit 1;
  if pid is null then
   insert into public.properties(owner_id,name,address) values ((item->>'owner_id')::uuid,prop_name,prop_address) returning id into pid;
  elsif lower(btrim(prior_address)) <> lower(prop_address) then
   raise check_violation using message = 'A property already exists with a different address';
  end if;
  if exists (select 1 from public.units u where u.property_id=pid and lower(u.unit_label)=lower(btrim(item->>'unit_label'))) then
   raise unique_violation using message = 'A unit label already exists for this property';
  end if;
  insert into public.units(property_id,unit_label,unit_type,billing_cycle,amount,status,available_from) values (
   pid,btrim(item->>'unit_label'),(item->>'unit_type')::public.unit_type,(item->>'billing_cycle')::public.billing_cycle,
   (item->>'amount')::numeric,coalesce(nullif(item->>'status',''),'available')::public.unit_status,nullif(item->>'available_from','')::date
  );
  total := total + 1;
 end loop;
 return total;
end $$;
revoke all on function public.import_property_units(jsonb) from public, anon, authenticated;
grant execute on function public.import_property_units(jsonb) to authenticated;

-- Match the import key in normal data entry; units and properties are unique
-- within their parent regardless of case.
create unique index properties_owner_name_ci on public.properties(owner_id,lower(btrim(name)));
create unique index units_property_label_ci on public.units(property_id,lower(btrim(unit_label)));

-- An ended stay cannot be reopened by a direct Data API update.
create function private.guard_stay_lifecycle() returns trigger language plpgsql set search_path = '' as $$
begin
 if old.status = 'ended' and new.status <> 'ended' then
  raise check_violation using message = 'An ended stay cannot be reopened';
 end if;
 if new.status = 'ended' and new.ended_at > statement_timestamp() then
  raise check_violation using message = 'The end time cannot be in the future';
 end if;
 return new;
end $$;
create trigger guard_stay_lifecycle before update on public.stays for each row execute function private.guard_stay_lifecycle();

create function public.end_active_stay(stay_uuid uuid) returns uuid
language sql security invoker set search_path = '' as $$
 update public.stays set status='ended',ended_at=statement_timestamp()
  where id=stay_uuid and status='active' and (select private.current_role()) in ('manager','admin','agent')
 returning id
$$;
revoke all on function public.end_active_stay(uuid) from public, anon, authenticated;
grant execute on function public.end_active_stay(uuid) to authenticated;
