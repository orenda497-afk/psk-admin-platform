do $guard$ declare m record; begin
 if to_regclass('public.psk_environment') is null then raise exception 'Refusing to run: this database has no production marker. Run 00-mark-production.sql first (LIVE project only, after technical sign-off).'; end if;
 select * into m from public.psk_environment;
 if m.name is distinct from 'production' or m.project_ref is distinct from 'svijjousbophivmgsftm' then raise exception 'Refusing to run: this database is not marked as the live production project.'; end if;
end $guard$;
