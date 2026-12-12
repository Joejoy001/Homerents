create function private.current_role() returns public.app_role
language sql stable security definer set search_path = ''
as $$ select role from public.profiles where id = (select auth.uid()) $$;

create function private.current_owner() returns uuid
language sql stable security definer set search_path = ''
as $$ select owner_id from public.profiles where id = (select auth.uid()) and role = 'owner' $$;

revoke all on function private.current_role(), private.current_owner() from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.current_role(), private.current_owner() to authenticated;

create policy own_profile on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy manager_owners on public.owners for all to authenticated
 using ((select private.current_role()) = 'manager') with check ((select private.current_role()) = 'manager');
create policy staff_or_own_properties on public.properties for select to authenticated
 using ((select private.current_role()) in ('manager','admin','agent') or owner_id = (select private.current_owner()));
create policy staff_or_own_units on public.units for select to authenticated
 using ((select private.current_role()) in ('manager','admin','agent') or exists (
   select 1 from public.properties p where p.id = units.property_id and p.owner_id = (select private.current_owner())
 ));
create policy agent_unit_status on public.units for update to authenticated
 using ((select private.current_role()) = 'agent') with check ((select private.current_role()) = 'agent');

create policy admin_staff_or_own_payouts on public.payouts for select to authenticated
 using ((select private.current_role()) in ('manager','admin') or owner_id = (select private.current_owner()));
create policy admin_staff_or_own_statements on public.statements for select to authenticated
 using ((select private.current_role()) in ('manager','admin') or owner_id = (select private.current_owner()));
create policy record_payout on public.payouts for insert to authenticated
 with check ((select private.current_role()) in ('manager','admin') and recorded_by = (select auth.uid()));
create policy read_notifications on public.notifications for select to authenticated
 using ((select private.current_role()) = 'manager' or recipient_role = (select private.current_role()));
create policy update_read_notifications on public.notifications for update to authenticated
 using ((select private.current_role()) = 'manager' or recipient_role = (select private.current_role()))
 with check ((select private.current_role()) = 'manager' or recipient_role = (select private.current_role()));
create policy add_overdue_note on public.overdue_notes for insert to authenticated
 with check ((select private.current_role()) in ('manager','admin') and created_by = (select auth.uid()));

-- Column-restricted operations still get role checks. Broad UPDATE grants for managers
-- must not inadvertently grant agents the same columns via the common authenticated role.
create function private.guard_unit_update() returns trigger language plpgsql set search_path = '' as $$
begin
 if private.current_role() = 'agent' and (
  (to_jsonb(new) - array['status','available_from','updated_at']) is distinct from
  (to_jsonb(old) - array['status','available_from','updated_at'])
 ) then raise insufficient_privilege using message = 'Agents can change only unit status and availability'; end if;
 return new;
end $$;
create trigger guard_unit_update before update on public.units for each row execute function private.guard_unit_update();

-- Financial state transitions and repair completion stay closed to clients until their
-- transactional RPCs ship. Agents can see cash records, not Paystack or transfers.
create policy staff_payments on public.payments for select to authenticated
 using ((select private.current_role()) in ('manager','admin') or ((select private.current_role()) = 'agent' and method = 'cash'));
create policy staff_pending_payment on public.payments for insert to authenticated
 with check (
  entered_by = (select auth.uid()) and status = 'pending' and
  (((select private.current_role()) in ('manager','admin') and method in ('cash','transfer')) or
   ((select private.current_role()) = 'agent' and method = 'cash'))
 );

do $$ declare t text; begin
 foreach t in array array['properties','units','settings'] loop
   execute format('create policy manager_write on public.%I for all to authenticated using ((select private.current_role()) = ''manager'') with check ((select private.current_role()) = ''manager'')',t);
 end loop;
 foreach t in array array['occupants','stays'] loop
   execute format('create policy staff_records on public.%I for all to authenticated using ((select private.current_role()) in (''manager'',''admin'',''agent'')) with check ((select private.current_role()) in (''manager'',''admin'',''agent''))',t);
 end loop;
 foreach t in array array['reminder_log','overdue_notes'] loop
   execute format('create policy admin_staff_read on public.%I for select to authenticated using ((select private.current_role()) in (''manager'',''admin''))',t);
 end loop;
end $$;
create policy read_repairs on public.repairs for select to authenticated
 using ((select private.current_role()) in ('manager','admin','agent'));
create policy read_audit on public.audit_events for select to authenticated using ((select private.current_role()) = 'manager');

grant select on public.profiles, public.owners, public.properties, public.units, public.occupants,
 public.payments, public.repairs, public.payouts, public.statements, public.reminder_log, public.overdue_notes,
 public.notifications, public.settings, public.audit_events to authenticated;
grant select (id,unit_id,occupant_id,status,start_at,expires_at,ended_at,created_at,updated_at) on public.stays to authenticated;
grant insert (name,email,phone,commission_rate,statement_frequency), update (name,email,phone,commission_rate,statement_frequency)
 on public.owners to authenticated;
grant insert (owner_id,name,address), update (name,address) on public.properties to authenticated;
grant insert (property_id,unit_label,unit_type,billing_cycle,amount,status,available_from),
 update (unit_label,unit_type,billing_cycle,amount,status,available_from) on public.units to authenticated;
grant insert (full_name,email,phone), update (full_name,email,phone) on public.occupants to authenticated;
grant insert (unit_id,occupant_id,status,start_at,expires_at,ended_at), update (occupant_id,status,start_at,expires_at,ended_at)
 on public.stays to authenticated;
grant insert (stay_id,unit_id,amount,total_charged,cycles_covered,method,reference,entered_by) on public.payments to authenticated;
grant insert (owner_id,type,amount,paid_at,method,reference,recorded_by) on public.payouts to authenticated;
grant insert (stay_id,note,follow_up_on,created_by) on public.overdue_notes to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant insert (key,value), update (value) on public.settings to authenticated;

-- RLS controls rows, not fields. Owners use narrow projections rather than base
-- table policies that could expose contact details, checkout references or tokens.
create function public.owner_tenant_names()
returns table (stay_id uuid, unit_id uuid, tenant_name text)
language sql stable security definer set search_path = '' as $$
 select s.id, s.unit_id, o.full_name from public.stays s
 join public.occupants o on o.id = s.occupant_id
 join public.units u on u.id = s.unit_id join public.properties p on p.id = u.property_id
 where p.owner_id = (select private.current_owner()) and s.status = 'active'
$$;
create function public.owner_paid_rent()
returns table (unit_id uuid, amount numeric, paid_at timestamptz)
language sql stable security definer set search_path = '' as $$
 select pay.unit_id, pay.amount, pay.paid_at from public.payments pay
 join public.units u on u.id = pay.unit_id join public.properties p on p.id = u.property_id
 where p.owner_id = (select private.current_owner()) and pay.status = 'paid'
$$;
create function public.owner_repairs()
returns table (id uuid, unit_id uuid, description text, status public.repair_status, reported_at timestamptz, fixed_at timestamptz, total_cost numeric)
language sql stable security definer set search_path = '' as $$
 select r.id, r.unit_id, r.description, r.status, r.reported_at, r.fixed_at, r.total_cost
 from public.repairs r join public.units u on u.id = r.unit_id join public.properties p on p.id = u.property_id
 where p.owner_id = (select private.current_owner())
$$;
revoke all on function public.owner_tenant_names(), public.owner_paid_rent(), public.owner_repairs() from public, anon, authenticated;
grant execute on function public.owner_tenant_names(), public.owner_paid_rent(), public.owner_repairs() to authenticated;

create function private.retained_financial_record() returns trigger language plpgsql set search_path = '' as $$
begin raise insufficient_privilege using message = 'Financial records cannot be hard deleted'; end $$;
create function private.audit_row() returns trigger language plpgsql security definer set search_path = '' as $$
declare old_row jsonb := to_jsonb(old); new_row jsonb := to_jsonb(new); changed text[];
begin
 select coalesce(array_agg(k order by k), '{}'::text[]) into changed
 from jsonb_object_keys(coalesce(new_row,old_row) - array['created_at','updated_at']) as v(k)
 where old_row -> k is distinct from new_row -> k;
 insert into public.audit_events(actor_id,actor_role,entity_table,entity_id,action,changed_fields)
 values ((select id from public.profiles where id = (select auth.uid())),private.current_role(),tg_table_name,
  coalesce(new.id,old.id),tg_op,changed);
 return null;
end $$;
do $$ declare t text; begin
 foreach t in array array['payments','payouts','statements'] loop
  execute format('create trigger retain_financial_row before delete on public.%I for each row execute function private.retained_financial_record()',t);
  execute format('create trigger retain_financial_table before truncate on public.%I for each statement execute function private.retained_financial_record()',t);
 end loop;
 foreach t in array array['profiles','owners','properties','units','occupants','stays','payments','repairs','payouts','statements','overdue_notes','notifications','settings'] loop
  execute format('create trigger audit_row after insert or update or delete on public.%I for each row execute function private.audit_row()',t);
 end loop;
end $$;
revoke insert,update,delete,truncate on public.audit_events from service_role;
