create function public.resolve_turn(room_code text, player uuid, expected bigint, question text, trait text, guess uuid, visual jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare r public.game_rooms; m game_private.matches; rival uuid; target uuid; candidates uuid[];
  kept uuid[]; answer boolean; champion uuid; event jsonb; visual_answer text;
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
  elsif visual is not null then
    visual_answer:=visual->>target::text;
    if visual_answer is null then
      raise exception '¡La foto no suelta prenda! No puedo confirmar la respuesta. Conservás tu turno.';
    end if;
    select array_agg(id) into kept from unnest(candidates) as id
    where visual->>id::text is null or visual->>id::text=visual_answer;
    if cardinality(kept)=cardinality(candidates) then
      raise exception 'Respuesta: %. No distingue las cartas; conservás tu turno.', visual_answer;
    end if;
    event:=jsonb_build_object('message',question,'visualAnswer',visual_answer,
      'removed',cardinality(candidates)-cardinality(kept));
  else
    if not (trait in ('light_skin', 'medium_skin', 'dark_skin', 'feminine_presentation', 'masculine_presentation')) and exists(select 1 from game_private.cards where id=any(candidates)
      and jsonb_typeof(traits->trait) is distinct from 'boolean') then
      raise exception 'Ese rasgo no está confirmado. Probá otra pregunta.'; end if;
    select (traits->>trait)::boolean into answer from game_private.cards where id=target;
    if answer is null then
      raise exception 'Ese rasgo no está confirmado en la foto. Probá otra pregunta.';
    end if;
    select array_agg(id) into kept from game_private.cards where id=any(candidates)
      and ((traits->>trait)::boolean=answer or (trait in ('light_skin', 'medium_skin', 'dark_skin', 'feminine_presentation', 'masculine_presentation') and traits->>trait is null));
    if coalesce(cardinality(kept),0) not between 1 and cardinality(candidates)-1 then
      raise exception 'Esa pregunta no distingue las cartas. Probá otra sin perder el turno.'; end if;
    event:=jsonb_build_object('message',question,'answer',answer,'removed',cardinality(candidates)-cardinality(kept));
  end if;
  if guess is null and cardinality(kept)=1 then
    champion:=player;
    event:=event||jsonb_build_object('autoGuess',
      (select name from game_private.cards where id=kept[1]));
  end if;
  update game_private.matches set winner=champion,history=history||jsonb_build_array(event),
    host_left=case when player=r.host then kept else host_left end,
    guest_left=case when player=r.guest then kept else guest_left end where room=r.code;
  update public.game_rooms set turn=rival,revision=revision+1 where code=r.code;
end $$;

-- The referee sees only the portraits still in play, never which one is the answer.
create function public.question_portraits(room_code text, player uuid, expected bigint)
returns table(id uuid, portrait text)
language sql stable security definer set search_path='' as $$
  select c.id,c.portrait
  from public.game_rooms r
  join game_private.matches m on m.room=r.code
  join game_private.cards c on c.id=any(case when player=r.host then m.host_left else m.guest_left end)
  where r.code=room_code and r.turn=player and r.revision=expected and m.winner is null
  order by c.id
$$;

create or replace function public.play_turn(room_code text, player uuid, expected bigint, question text, trait text, guess uuid)
returns void language sql security definer set search_path='' as $$
  select public.resolve_turn(room_code, player, expected, question, trait, guess, null)
$$;

revoke all on function public.resolve_turn(text,uuid,bigint,text,text,uuid,jsonb),
  public.question_portraits(text,uuid,bigint) from public,anon,authenticated;
grant execute on function public.resolve_turn(text,uuid,bigint,text,text,uuid,jsonb),
  public.question_portraits(text,uuid,bigint) to service_role;
