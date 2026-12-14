create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key);
insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
create function auth.uid() returns uuid language sql as $$ select current_setting('demo.actor')::uuid $$;
set demo.actor='00000000-0000-0000-0000-000000000001';