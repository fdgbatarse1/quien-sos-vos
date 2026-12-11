create extension if not exists vector with schema extensions;
insert into storage.buckets(id,name,public) values('portraits','portraits',true)
on conflict (id) do nothing;

-- Load only reviewed portraits. Every trait describes the displayed image.
create table game_private.cards (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  portrait text not null,
  fixed boolean not null default false,
  traits jsonb not null check (jsonb_typeof(traits)='object')
);
create table game_private.matches (
  room text primary key references public.game_rooms(code),
  deck uuid[] not null, host_secret uuid not null, guest_secret uuid not null,
  host_left uuid[] not null, guest_left uuid[] not null,
  winner uuid, history jsonb not null default '[]'
);

create function public.start_match(room_code text)
returns void language plpgsql security definer set search_path='' as $$
declare r public.game_rooms; deck uuid[]; picks uuid[];
begin
  select * into r from public.game_rooms where code=room_code for update;
  if auth.uid() is null or not found or r.guest is null or auth.uid() not in (r.host,r.guest)
    then raise exception 'Se necesitan los dos jugadores.'; end if;
  if exists(select 1 from game_private.matches where room=r.code) then return; end if;
  if (select count(*) from game_private.cards where fixed) <> 7 then
    raise exception 'Faltan las siete cartas fijas revisadas.';
  end if;
  select array_agg(id order by random()) into deck from
    (select id from game_private.cards order by fixed desc,random() limit 24) s;
  if cardinality(deck)<>24 then raise exception 'Se necesitan 24 retratos revisados.'; end if;
  select array_agg(id order by random()) into picks from unnest(deck) id;
  insert into game_private.matches(room,deck,host_secret,guest_secret,host_left,guest_left)
    values(r.code,deck,picks[1],picks[2],deck,deck);
  update public.game_rooms set revision=revision+1 where code=r.code;
end $$;

create function public.match_view(room_code text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r public.game_rooms; m game_private.matches; me uuid:=auth.uid();
begin
  select * into r from public.game_rooms where code=room_code and me in (host,guest);
  if not found then raise exception 'No pertenecés a esta sala.'; end if;
  select * into m from game_private.matches where room=r.code;
  if not found then return null; end if;
  return jsonb_build_object('myTurn',r.turn=me,'revision',r.revision,'winner',m.winner,
    'won',m.winner=me,'history',m.history,
    'secret',case when me=r.host then m.host_secret else m.guest_secret end,
    'remaining',case when me=r.host then m.host_left else m.guest_left end,
    'cards',(select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'photo',c.portrait) order by s.pos)
      from unnest(m.deck) with ordinality s(id,pos) join game_private.cards c on c.id=s.id));
end $$;

-- Only the Edge Function can issue moves. It verifies the user's JWT before passing player.
create function public.play_turn(room_code text, player uuid, expected bigint, question text, trait text, guess uuid)
returns void language plpgsql security definer set search_path='' as $$
declare r public.game_rooms; m game_private.matches; rival uuid; target uuid; candidates uuid[];
  kept uuid[]; answer boolean; champion uuid; event jsonb;
begin
  select * into r from public.game_rooms where code=room_code for update;
  if not found or player is distinct from r.turn or expected is distinct from r.revision then
    raise exception 'La sala cambió. Revisá tu turno.'; end if;
  select * into strict m from game_private.matches where room=r.code;
  if m.winner is not null then raise exception 'La partida terminó.'; end if;
  if player=r.host then rival:=r.guest; target:=m.guest_secret; candidates:=m.host_left;
  else rival:=r.host; target:=m.host_secret; candidates:=m.guest_left; end if;
  if guess is not null then
    if not guess=any(candidates) then raise exception 'Elegí una carta en pie.'; end if;
    champion:=case when guess=target then player else rival end;
    kept:=candidates;
    event:=jsonb_build_object('message','Terminó la partida.');
  else
    if exists(select 1 from game_private.cards where id=any(candidates)
      and jsonb_typeof(traits->trait) is distinct from 'boolean') then
      raise exception 'Ese rasgo no está confirmado. Probá otra pregunta.'; end if;
    select (traits->>trait)::boolean into answer from game_private.cards where id=target;
    select array_agg(id) into kept from game_private.cards where id=any(candidates) and (traits->>trait)::boolean=answer;
    if coalesce(cardinality(kept),0) not between 1 and cardinality(candidates)-1 then
      raise exception 'Esa pregunta no distingue las cartas. Probá otra sin perder el turno.'; end if;
    event:=jsonb_build_object('message',question,'answer',answer,'removed',cardinality(candidates)-cardinality(kept));
  end if;
  update game_private.matches set winner=champion,history=history||jsonb_build_array(event),
    host_left=case when player=r.host then kept else host_left end,
    guest_left=case when player=r.guest then kept else guest_left end where room=r.code;
  update public.game_rooms set turn=rival,revision=revision+1 where code=r.code;
end $$;
revoke all on function public.start_match(text),public.match_view(text),public.play_turn(text,uuid,bigint,text,text,uuid) from public,anon,authenticated;
grant execute on function public.start_match(text),public.match_view(text) to authenticated;
grant execute on function public.play_turn(text,uuid,bigint,text,text,uuid) to service_role;
