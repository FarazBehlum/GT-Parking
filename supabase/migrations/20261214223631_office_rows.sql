-- Only relocate unchanged markers from the original diagonal edge.
-- Coordinates use the diagram's 1520 by 1480 reference frame.
update public.spaces
set x = (1104 + 54 * ((id - 117) % 7)) / 1520.0,
    y = (case when id <= 123 then 1270 else 1350 end) / 1480.0
where id between 117 and 130
  and x = (1328 + 9.1 * (id - 117)) / 1520.0
  and y = (906 + 39 * (id - 117)) / 1480.0
  and angle = 0;
