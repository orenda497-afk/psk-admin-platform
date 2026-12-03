
-- D14 Booking status distribution (counts only). Shows which statuses actually occur ('overdue' is never written by the app).
select status, count(*) from public.bookings group by 1 order by 1;
-- D15 Open bookings by timing bucket, in Nairobi wall-clock terms (counts only; stored digits are what staff typed, so they are read as local time).
select status,
  count(*) filter (where (pickup_date at time zone 'UTC')::date = (now() at time zone 'Africa/Nairobi')::date) as pickup_today,
  count(*) filter (where (return_date at time zone 'UTC')::date = (now() at time zone 'Africa/Nairobi')::date) as return_today,
  count(*) filter (where (return_date at time zone 'UTC') < (now() at time zone 'Africa/Nairobi')) as return_in_past,
  count(*) filter (where (pickup_date at time zone 'UTC') < (now() at time zone 'Africa/Nairobi')) as pickup_in_past
from public.bookings where status in ('confirmed','active','overdue') group by 1 order by 1;
-- D16 Confirmed bookings that were never started although the pickup time has passed by more than a day (how often staff skip the Start button)
select count(*) as confirmed_pickup_over_1_day_ago from public.bookings where status = 'confirmed' and (pickup_date at time zone 'UTC') < (now() at time zone 'Africa/Nairobi') - interval '1 day';
