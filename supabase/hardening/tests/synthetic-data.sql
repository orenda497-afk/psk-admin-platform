-- SYNTHETIC DATA ONLY.
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000000a1','owner@synthetic.test'),('00000000-0000-0000-0000-0000000000a2','finance@synthetic.test'),
 ('00000000-0000-0000-0000-0000000000a3','manager-kisumu@synthetic.test'),('00000000-0000-0000-0000-0000000000a4','ops-eldoret@synthetic.test'),
 ('00000000-0000-0000-0000-0000000000a5','intern@synthetic.test'),('00000000-0000-0000-0000-0000000000a6','social@synthetic.test'),
 ('00000000-0000-0000-0000-0000000000a7','techadmin@synthetic.test'),('00000000-0000-0000-0000-0000000000a8','newstaff@synthetic.test') on conflict do nothing;
alter table public.profiles drop constraint if exists profiles_role_check;
insert into public.profiles(id,email,name,role,branch,must_change_pw) values
 ('00000000-0000-0000-0000-0000000000a1','owner@synthetic.test','Owner','owner','eldoret',false),('00000000-0000-0000-0000-0000000000a2','finance@synthetic.test','Finance','finance','eldoret',false),
 ('00000000-0000-0000-0000-0000000000a3','manager-kisumu@synthetic.test','Manager','manager','kisumu',false),('00000000-0000-0000-0000-0000000000a4','ops-eldoret@synthetic.test','Ops','ops','eldoret',false),
 ('00000000-0000-0000-0000-0000000000a5','intern@synthetic.test','Intern','intern','eldoret',false),('00000000-0000-0000-0000-0000000000a6','social@synthetic.test','Social','social_media','eldoret',false),
 ('00000000-0000-0000-0000-0000000000a7','techadmin@synthetic.test','Tech Admin','tech_admin','eldoret',false),('00000000-0000-0000-0000-0000000000a8','newstaff@synthetic.test','New Staff','ops','eldoret',true);
insert into public.vehicles(id,reg,make,model,year,branch) values ('11111111-1111-1111-1111-111111111111','SYN 001A','Syn','M1',2020,'eldoret'),('22222222-2222-2222-2222-222222222222','SYN 002B','Syn','M2',2021,'kisumu');
insert into public.clients(id,name,phone,type,branch) values ('c1111111-1111-1111-1111-111111111111','Synthetic Client 1','0710000000','individual','eldoret'),('c2222222-2222-2222-2222-222222222222','Synthetic Client 2','0720000000','individual','kisumu');
insert into public.bookings(id,client_id,vehicle_id,branch,pickup_date,return_date,status) values
 ('b1111111-1111-1111-1111-111111111111','c1111111-1111-1111-1111-111111111111','11111111-1111-1111-1111-111111111111','eldoret',now(),now(),'confirmed'),
 ('b2222222-2222-2222-2222-222222222222','c2222222-2222-2222-2222-222222222222','22222222-2222-2222-2222-222222222222','kisumu',now(),now(),'confirmed');
insert into public.maintenance_logs(vehicle_id) values ('11111111-1111-1111-1111-111111111111'),('22222222-2222-2222-2222-222222222222');
insert into public.expenses(date,category,description,amount,branch) values (current_date,'Fuel','syn',500,'eldoret'),(current_date,'Fuel','syn',700,'kisumu'),(current_date,'Fuel','no-branch',100,null);
insert into public.owner_payouts(owner_name,period) values ('Synthetic Owner','2026-01');
insert into public.mpesa_transactions(date,mpesa_ref,amount,name) values (current_date,'SYN1',100,'Synthetic');
insert into public.psk_documents(branch,doc_type,doc_ref,status) values ('eldoret','quotation','SYN-Q-1','draft'),('eldoret','invoice','SYN-I-1','sent'),('kisumu','receipt','SYN-R-1','paid');
insert into public.record_assignments(user_id,entity_type,entity_id) values ('00000000-0000-0000-0000-0000000000a5','booking','b1111111-1111-1111-1111-111111111111');
