-- Repair actions are transactional. Clients still have no direct writes on repairs.
alter table public.repairs add column fixed_by uuid references public.profiles(id);
create index repairs_fixed_by_idx on public.repairs(fixed_by);
create unique index repairs_one_open_per_unit_idx on public.repairs(unit_id) where status='reported';
create index repairs_fixed_date_idx on public.repairs(fixed_at,unit_id) where status='fixed';

-- Staff updates on the normal records path cannot change a unit's status while
-- a tracked repair is open. Owner-privileged RPCs maintain the status snapshot.
create or replace function private.guard_unit_update() returns trigger language plpgsql set search_path = '' as $$
begin
 if current_user='authenticated' then
  if private.current_role()='agent' and
   ((to_jsonb(new)-array['status','available_from','updated_at']) is distinct from (to_jsonb(old)-array['status','available_from','updated_at'])) then
   raise insufficient_privilege using message='Agents can change only unit status and availability';
  end if;
  if new.status is distinct from old.status and exists(select 1 from public.repairs r where r.unit_id=old.id and r.status='reported') then
   raise check_violation using message='Close the open repair before changing apartment status';
  end if;
 end if;
 return new;
end $$;

create function public.report_unit_repair(p_unit uuid,p_description text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare role public.app_role := private.current_role(); u public.units; result uuid;
begin
 if role is null or role not in ('manager','agent') then raise insufficient_privilege; end if;
 if coalesce(length(btrim(p_description)),0) not between 3 and 600 or p_description ~ '[[:cntrl:]]' then
  raise check_violation using message='Enter a repair description of 3 to 600 characters';
 end if;
 select * into u from public.units where id=p_unit for update;
 if not found then raise check_violation using message='Choose an existing apartment'; end if;
 if exists(select 1 from public.repairs where unit_id=u.id and status='reported') then
  raise check_violation using message='This apartment already has an open repair';
 end if;
 if u.status='under_fixing' then raise check_violation using message='Set the correct starting apartment status before opening a repair'; end if;
 insert into public.repairs(unit_id,description,reported_by) values(u.id,btrim(p_description),auth.uid()) returning id into result;
 update public.units set previous_status=u.status,status='under_fixing' where id=u.id;
 return result;
end $$;

create function public.finish_unit_repair(p_repair uuid,p_cost numeric,p_fixed_on date,p_receipt_path text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare role public.app_role := private.current_role(); r public.repairs; u public.units; actor uuid:=auth.uid(); stamp timestamptz;
begin
 if role is null or role not in ('manager','agent') then raise insufficient_privilege; end if;
 if p_cost is null or p_cost<0 or p_cost>999999999999.99 or p_cost<>round(p_cost,2) then
  raise check_violation using message='Enter a valid repair cost in naira';
 end if;
 if p_cost>0 and p_receipt_path is null then raise check_violation using message='Attach a receipt photo for a paid repair'; end if;
 if p_receipt_path is not null then
  if p_receipt_path !~ ('^repairs/'||p_repair::text||'/'||actor::text||'/[0-9a-f-]{36}\.(jpg|png|webp)$') or
    not exists(select 1 from storage.objects o where o.bucket_id='receipts' and o.name=p_receipt_path) then
   raise check_violation using message='Receipt does not belong to this repair or was not uploaded';
  end if;
 end if;
 -- Lock the unit before the repair; report/finish and normal status edits
 -- serialize on the same unit row. Only the first finisher records the cost.
 select * into r from public.repairs where id=p_repair;
 if not found then raise check_violation using message='Repair not found'; end if;
 select * into u from public.units where id=r.unit_id for update;
 select * into r from public.repairs where id=p_repair for update;
 if r.status<>'reported' then raise check_violation using message='This repair is already fixed'; end if;
 if p_fixed_on is null or p_fixed_on < (r.reported_at at time zone 'Africa/Lagos')::date
  or p_fixed_on > (statement_timestamp() at time zone 'Africa/Lagos')::date then
  raise check_violation using message='Fixed date must be between the report date and today in Lagos';
 end if;
 stamp:=greatest(r.reported_at,p_fixed_on::timestamp at time zone 'Africa/Lagos');
 update public.repairs set status='fixed',fixed_at=stamp,total_cost=p_cost,receipt_path=p_receipt_path,fixed_by=actor where id=r.id;
 if u.status='under_fixing' and u.previous_status is not null and u.previous_status<>'under_fixing' then
  update public.units set status=u.previous_status,previous_status=null where id=u.id;
 end if;
 return r.id;
end $$;

-- Admins may group costs by owner without exposing owner contact information,
-- commission rates or owner portal links through the owners base table.
create function public.repair_owner_labels()
returns table(owner_id uuid,owner_name text)
language sql stable security definer set search_path = '' as $$
 select distinct o.id,o.name from public.repairs r join public.units u on u.id=r.unit_id
 join public.properties p on p.id=u.property_id join public.owners o on o.id=p.owner_id
 where (select private.current_role()) in ('manager','admin')
$$;
revoke all on function public.report_unit_repair(uuid,text),public.finish_unit_repair(uuid,numeric,date,text),public.repair_owner_labels() from public,anon,authenticated;
grant execute on function public.report_unit_repair(uuid,text),public.finish_unit_repair(uuid,numeric,date,text),public.repair_owner_labels() to authenticated;
