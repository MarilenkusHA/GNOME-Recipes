-- Schema-only recovery of empty chef_shared_recipes on a compatible isolated base.
-- No data. Never overwrite an existing table. Run with psql -X -1 -v ON_ERROR_STOP=1.
create table public.chef_shared_recipes (
  id uuid not null default gen_random_uuid(),
  family_id uuid not null,
  author_id uuid not null default auth.uid(),
  title text not null,
  recipe jsonb not null,
  created_at timestamp with time zone not null default now(),
  constraint chef_shared_recipes_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint chef_shared_recipes_family_id_fkey FOREIGN KEY (family_id) REFERENCES chef_families(id) ON DELETE CASCADE,
  constraint chef_shared_recipes_pkey PRIMARY KEY (id),
  constraint chef_shared_recipes_recipe_check CHECK (((jsonb_typeof(recipe) = 'object'::text) AND (pg_column_size(recipe) <= 262144))),
  constraint chef_shared_recipes_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 200)))
);
CREATE INDEX chef_shared_recipes_family ON public.chef_shared_recipes USING btree (family_id);
alter table public.chef_shared_recipes enable row level security;
revoke all on public.chef_shared_recipes from public,anon,authenticated,service_role;
grant truncate,references,trigger,maintain on public.chef_shared_recipes to service_role;
grant select,insert,delete on public.chef_shared_recipes to authenticated;
create policy chef_shared_delete on public.chef_shared_recipes for DELETE to authenticated using (chef_private.is_member(family_id) AND ((author_id = ( SELECT auth.uid() AS uid)) OR chef_private.is_owner(family_id)));
create policy chef_shared_insert on public.chef_shared_recipes for INSERT to authenticated with check (chef_private.is_member(family_id) AND (author_id = ( SELECT auth.uid() AS uid)));
create policy chef_shared_read on public.chef_shared_recipes for SELECT to authenticated using (chef_private.is_member(family_id));
