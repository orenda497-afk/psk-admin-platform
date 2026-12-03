insert into digital_private.memberships values ('00000000-0000-0000-0000-000000000001','technical_admin',true,now()+interval '1 hour');
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false);
select set_config('test.aal','aal1',false);
do $$ begin if public.digital_can('system.maintain') then raise exception 'MFA required'; end if; end $$;
select set_config('test.aal','aal2',false);
do $$ begin
 if not public.digital_can('system.maintain') or public.digital_can('finance.read') or public.digital_can('staff.manage') or public.digital_can('unknown') then raise exception 'Technical permissions incorrect'; end if;
 if has_schema_privilege('authenticated','digital_private','USAGE') or has_function_privilege('anon','public.digital_can(text)','EXECUTE') then raise exception 'Unexpected grants'; end if;
end $$;
update digital_private.memberships set expires_at=now()-interval '1 minute';
do $$ begin if public.digital_can('system.maintain') then raise exception 'Expired grant accepted'; end if; end $$;
update digital_private.memberships set role='owner',expires_at=null;
do $$ begin if not public.digital_can('staff.manage') or public.digital_can('system.maintain') then raise exception 'Owner permissions incorrect'; end if; end $$;
update digital_private.memberships set active=false;
do $$ begin if public.digital_can('staff.manage') then raise exception 'Inactive grant accepted'; end if; end $$;

-- routine vs sensitive step-up
update digital_private.memberships set active=true;
select set_config('test.aal','aal1',false);
do $$ begin if not public.digital_can('dashboard.read') or public.digital_can('finance.read') or public.digital_can('staff.manage') then raise exception 'step-up rule'; end if; end $$;
