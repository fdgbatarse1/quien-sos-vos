-- The Edge Function checks the caller's turn before it asks OpenAI.
grant select (code, turn, revision) on public.game_rooms to service_role;
