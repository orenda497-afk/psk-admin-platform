insert into reservation_private.contacts(request_id,name,email) values('10000000-0000-0000-0000-000000000001','Test Customer','test@example.invalid');
insert into reservation_private.acceptance_links(digest,request_id,version,expires_at) values(repeat('a',64),'10000000-0000-0000-0000-000000000001',1,now()+interval '5 minutes');
select reservation_private.accept_quote(repeat('a',64));
do $$ begin
 if (select count(*) from reservation_private.payment_orders)<>1 then raise exception 'Missing order'; end if;
 if (select amount_minor from reservation_private.payment_orders)<>600000 then raise exception 'Wrong amount'; end if;
 if (select count(*) from reservation_private.notification_outbox)<>3 then raise exception 'Missing notifications'; end if;
 begin perform reservation_private.accept_quote(repeat('a',64)); raise exception 'Replay allowed'; exception when raise_exception then if sqlerrm<>'Invalid acceptance' then raise; end if; end;
 if has_function_privilege('authenticated','reservation_private.accept_quote(text)','execute') then raise exception 'Public grant'; end if;
end $$;
