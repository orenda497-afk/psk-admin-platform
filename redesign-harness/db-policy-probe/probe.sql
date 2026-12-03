-- Synthetic users, one per role. SYNTHETIC DATA ONLY.
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000000a1','owner@synthetic.test'),
 ('00000000-0000-0000-0000-0000000000a2','finance@synthetic.test'),
 ('00000000-0000-0000-0000-0000000000a3','manager-kisumu@synthetic.test'),
 ('00000000-0000-0000-0000-0000000000a4','ops-eldoret@synthetic.test'),
 ('00000000-0000-0000-0000-0000000000a5','intern@synthetic.test');
insert into public.profiles(id,email,name,role,branch) values
 ('00000000-0000-0000-0000-0000000000a1','owner@synthetic.test','Owner','owner','eldoret'),
 ('00000000-0000-0000-0000-0000000000a2','finance@synthetic.test','Finance','finance','eldoret'),
 ('00000000-0000-0000-0000-0000000000a3','manager-kisumu@synthetic.test','Manager','manager','kisumu'),
 ('00000000-0000-0000-0000-0000000000a4','ops-eldoret@synthetic.test','Ops','ops','eldoret'),
 ('00000000-0000-0000-0000-0000000000a5','intern@synthetic.test','Intern','intern','eldoret');
insert into public.bookings(branch,pickup_date,return_date,amount,status) values ('eldoret',now(),now(),1000,'confirmed'),('kisumu',now(),now(),2000,'confirmed');
insert into public.expenses(date,category,description,amount,branch) values (current_date,'Fuel','synthetic',500,'eldoret'),(current_date,'Fuel','synthetic',700,'kisumu');
insert into public.owner_payouts(owner_name,period) values ('Synthetic Owner','2026-01');
insert into public.mpesa_transactions(date,mpesa_ref,amount,name) values (current_date,'SYN1',100,'Synthetic');
