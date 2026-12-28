-- Libera o app para usar app_alimentacao.registros, com login e só nas próprias
-- linhas (policies da migração anterior). Sem acesso para anon e sem DELETE.
-- As outras tabelas do esquema continuam fechadas.
--
-- Vai junto com incluir `app_alimentacao` em Settings > API > Exposed schemas.
grant usage on schema app_alimentacao to authenticated;
grant select, insert, update on app_alimentacao.registros to authenticated;
