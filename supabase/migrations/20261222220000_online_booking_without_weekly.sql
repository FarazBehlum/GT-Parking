-- Online booking offers daily and monthly stays only (D-085). New holds can't
-- be weekly even if a server sends a weekly rate. NOT VALID keeps any weekly
-- holds already recorded in test databases.
alter table gt_internal.online_bookings
  add constraint online_bookings_online_plans check (plan in ('daily','monthly')) not valid;
