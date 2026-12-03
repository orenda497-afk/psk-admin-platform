-- SYNTHETIC DATA ONLY.
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000000a1','owner@synthetic.test'),('00000000-0000-0000-0000-0000000000a2','finance@synthetic.test'),
 ('00000000-0000-0000-0000-0000000000a3','manager-kisumu@synthetic.test'),('00000000-0000-0000-0000-0000000000a4','ops-eldoret@synthetic.test'),
 ('00000000-0000-0000-0000-0000000000a5','intern@synthetic.test'),('00000000-0000-0000-0000-0000000000a6','social@synthetic.test') on conflict do nothing;

alter table public.profiles drop constraint if exists profiles_role_check;
insert into public.profiles(id,email,name,role,branch) values
 ('00000000-0000-0000-0000-0000000000a1','owner@synthetic.test','Owner','owner','eldoret'),('00000000-0000-0000-0000-0000000000a2','finance@synthetic.test','Finance','finance','eldoret'),
 ('00000000-0000-0000-0000-0000000000a3','manager-kisumu@synthetic.test','Manager','manager','kisumu'),('00000000-0000-0000-0000-0000000000a4','ops-eldoret@synthetic.test','Ops','ops','eldoret'),
 ('00000000-0000-0000-0000-0000000000a5','intern@synthetic.test','Intern','intern','eldoret'),('00000000-0000-0000-0000-0000000000a6','social@synthetic.test','Social','social_media','eldoret');
insert into public.vehicles(id,reg,make,model,year,branch) values ('11111111-1111-1111-1111-111111111111','SYN 001A','Syn','M1',2020,'eldoret'),('22222222-2222-2222-2222-222222222222','SYN 002B','Syn','M2',2021,'kisumu');
insert into public.bookings(branch,pickup_date,return_date,status) values ('eldoret',now(),now(),'confirmed'),('kisumu',now(),now(),'confirmed');
insert into public.maintenance_logs(vehicle_id) values ('11111111-1111-1111-1111-111111111111'),('22222222-2222-2222-2222-222222222222');
insert into public.expenses(date,category,description,amount,branch) values (current_date,'Fuel','syn',500,'eldoret'),(current_date,'Fuel','syn',700,'kisumu');
insert into public.owner_payouts(owner_name,period) values ('Synthetic Owner','2026-01');
insert into public.mpesa_transactions(date,mpesa_ref,amount,name) values (current_date,'SYN1',100,'Synthetic');
