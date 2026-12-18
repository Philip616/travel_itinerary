-- ============================================================
-- Migration: Allow Custom Categories on spot_items
-- ============================================================

do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select c.conname
    from pg_constraint c
    join pg_class t on c.conrelid = t.oid
    join pg_namespace n on t.relnamespace = n.oid
    where n.nspname = 'public'
      and t.relname = 'spot_items'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%category%'
  loop
    execute format('alter table public.spot_items drop constraint if exists %I', constraint_name);
  end loop;
end $$;

alter table public.spot_items
  alter column category set default 'ATTRACTION',
  alter column category set not null;
