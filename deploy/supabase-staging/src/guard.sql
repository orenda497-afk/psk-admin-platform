do $guard$ declare m record; begin
 if to_regclass('public.psk_environment') is null then raise exception 'Refusing to run: this database has no staging marker. Run 00-mark-staging.sql first (STAGING projects only).'; end if;
 select * into m from public.psk_environment;
 if m.name is distinct from 'staging' or m.project_ref = 'svijjousbophivmgsftm' then raise exception 'Refusing to run: this database is not marked as the staging project.'; end if;
end $guard$;
