create schema if not exists game_private;
revoke all on schema game_private from public, anon, authenticated;

create table public.game_rooms (
  code text primary key,
  host uuid not null,
  guest uuid check (guest <> host),
  turn uuid not null,
  revision bigint not null default 0
);
alter table public.game_rooms enable row level security;
revoke all on public.game_rooms from public, anon, authenticated;
grant select on public.game_rooms to authenticated;
create policy participants on public.game_rooms for select to authenticated
using ((select auth.uid()) in (host, guest));
alter publication supabase_realtime add table public.game_rooms;

create function public.open_game_room()
returns text language plpgsql security definer set search_path = '' as $$
declare player uuid := auth.uid(); room_code text;
begin
  if player is null then raise exception 'Ingresá primero.'; end if;
  loop
    room_code := upper(left(replace(gen_random_uuid()::text,'-',''),6));
    insert into public.game_rooms(code,host,turn) values(room_code,player,player)
      on conflict do nothing;
    exit when found;
  end loop;
  return room_code;
end $$;

create function public.join_game_room(room_code text)
returns text language plpgsql security definer set search_path = '' as $$
declare player uuid := auth.uid(); room public.game_rooms;
begin
  select * into room from public.game_rooms where code=upper(trim(room_code)) for update;
  if not found or player is null then raise exception 'No encontré esa sala.'; end if;
  if player=room.host or player=room.guest then return room.code; end if;
  if room.guest is not null then raise exception 'Esta sala ya tiene dos jugadores.'; end if;
  update public.game_rooms set guest=player,revision=revision+1 where code=room.code;
  return room.code;
end $$;
revoke all on function public.open_game_room(), public.join_game_room(text) from public, anon;
grant execute on function public.open_game_room(), public.join_game_room(text) to authenticated;
