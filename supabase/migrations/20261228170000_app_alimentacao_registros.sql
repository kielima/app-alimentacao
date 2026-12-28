-- Dados do app de alimentação, no lugar das coleções do Firestore.
-- Uma linha por documento: `colecao` + `id` + o documento em `dados` (sem o id).
--
-- A tabela app_alimentacao.documentos (backup exportado em 28/12/2026) não é
-- tocada. Depois de aplicar, `app_alimentacao` precisa entrar em
-- Settings > API > Exposed schemas para o app conseguir usar a tabela.

create schema if not exists app_alimentacao;

create table app_alimentacao.registros (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  colecao text not null check (colecao in (
    'userIngredients', 'householdItems', 'markets', 'userRecipes', 'recipeCategories',
    'userMeals', 'mealPlans', 'userProfile', 'offContributions',
    'hiddenIngredients', 'hiddenRecipes', 'meta'
  )),
  id text not null,
  dados jsonb not null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  excluido_em timestamptz,
  primary key (user_id, colecao, id)
);

comment on table app_alimentacao.registros is
  'Dados do app de alimentação. Excluir no app só preenche excluido_em: nenhuma linha é apagada.';

create function app_alimentacao.tocar_atualizado() returns trigger
language plpgsql set search_path to '' as $$
begin
  new.atualizado_em = now();
  return new;
end $$;

create trigger tocar_atualizado before update on app_alimentacao.registros
  for each row execute function app_alimentacao.tocar_atualizado();

alter table app_alimentacao.registros enable row level security;

create policy ler on app_alimentacao.registros for select to authenticated
  using (user_id = (select auth.uid()));
create policy criar on app_alimentacao.registros for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy alterar on app_alimentacao.registros for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Sem acesso para anon e sem DELETE para ninguém do app.
revoke all on app_alimentacao.registros from anon, authenticated;
revoke all on function app_alimentacao.tocar_atualizado() from public;
grant usage on schema app_alimentacao to authenticated;
grant select, insert, update on app_alimentacao.registros to authenticated;
