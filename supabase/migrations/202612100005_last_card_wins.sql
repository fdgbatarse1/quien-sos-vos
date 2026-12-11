create or replace function public.play_turn(room_code text, player uuid, expected bigint, question text, trait text, guess uuid)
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
    if cardinality(kept)=1 then
      champion:=player;
      event:=event||jsonb_build_object('autoGuess',
        (select name from game_private.cards where id=kept[1]));
    end if;
  end if;
  update game_private.matches set winner=champion,history=history||jsonb_build_array(event),
    host_left=case when player=r.host then kept else host_left end,
    guest_left=case when player=r.guest then kept else guest_left end where room=r.code;
  update public.game_rooms set turn=rival,revision=revision+1 where code=r.code;
end $$;
