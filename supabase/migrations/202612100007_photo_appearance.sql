-- These labels describe the displayed photo, not identity or ethnicity.
update game_private.cards as card
set traits = card.traits || jsonb_strip_nulls(jsonb_build_object(
  'feminine_presentation', reviewed.presentation = 'f',
  'masculine_presentation', reviewed.presentation = 'm',
  'light_skin', reviewed.tone = 'light',
  'medium_skin', reviewed.tone = 'medium',
  'dark_skin', reviewed.tone = 'dark'))
from (values
  ('7ce7626a31d13bed.jpg', 'm', 'medium'),
  ('163852a7e85fa7f9.jpg', 'f', 'light'),
  ('bc927b062caa2cc9.jpg', 'm', 'medium'),
  ('4c07f0156cb4f41e.jpg', 'm', null),
  ('097ffb100ab65c11.jpg', 'm', null),
  ('120f728dae872442.jpg', 'f', 'light'),
  ('6038429f1c910b89.jpg', 'm', 'medium'),
  ('e88e738406d0a0c6.jpg', 'f', 'light'),
  ('ea6a333028c30bd4.jpg', 'm', 'medium'),
  ('54ed8fb2576c537e.jpg', 'm', null),
  ('9641ccf77e3525b0.jpg', 'm', null),
  ('0162508c1c67a714.jpg', 'm', 'medium'),
  ('f196f5e683898f65.jpg', 'm', 'medium'),
  ('c78592eda47e4d56.jpg', 'f', 'light'),
  ('a789abd1b531803b.jpg', 'm', 'medium'),
  ('6d13bdc5b0ebf74e.jpg', 'm', 'medium'),
  ('593bd8b992aac286.jpg', 'm', 'medium'),
  ('32f861b7f7e9fbbe.jpg', 'm', 'medium'),
  ('89908f68559d7950.jpg', 'm', 'medium'),
  ('5f8a01c3d0cdd7e0.jpg', 'm', null),
  ('c856e16d20142d6e.jpg', 'm', null),
  ('740559f60b5ff8e9.jpg', 'm', 'medium'),
  ('1c998dbdddfb6c1e.jpg', 'm', 'medium'),
  ('cee8894c6c6f7fe6.jpg', 'm', 'medium'),
  ('ce35f4761c3e6072.jpg', 'm', 'medium'),
  ('9fea664969d53bba.jpg', 'f', 'light'),
  ('908357658e2b24f5.jpg', 'm', 'medium'),
  ('bdc5cb4bb60cf0e0.jpg', 'm', null)
) as reviewed(portrait, presentation, tone)
where card.portrait = reviewed.portrait;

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
