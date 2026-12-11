-- Only catalog descriptions are stored, never chat text or player embeddings.
create table game_private.question_catalog (
  trait text primary key,
  embedding extensions.vector(256) not null
);

create function public.find_question_traits(query_embedding extensions.vector)
returns table(trait text)
language sql stable security definer set search_path = '' as $$
  select c.trait from game_private.question_catalog c
  order by c.embedding operator(extensions.<=>) query_embedding limit 4
$$;

create function public.seed_question_traits(items jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into game_private.question_catalog(trait, embedding)
    select value->>'trait', (value->>'embedding')::extensions.vector
    from jsonb_array_elements(items)
  on conflict (trait) do nothing
$$;

revoke all on function public.find_question_traits(extensions.vector),
  public.seed_question_traits(jsonb) from public, anon, authenticated;
grant execute on function public.find_question_traits(extensions.vector),
  public.seed_question_traits(jsonb) to service_role;
