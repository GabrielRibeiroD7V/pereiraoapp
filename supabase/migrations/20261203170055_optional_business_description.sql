begin;
set local lock_timeout = '5s';

-- Bio é opcional na publicação e na retirada de suspensão administrativa.
-- Mantém as condições de acesso e a definição vigente de cada comando.
do $migration$
declare
  owner_definition text := pg_get_functiondef('public.owner_business_command(uuid,text,text)'::regprocedure);
  admin_definition text := pg_get_functiondef('private.admin_action(text,uuid,text,text,text)'::regprocedure);
  description_check constant text := $check$ or char_length(btrim(coalesce(b.description,'')))<2$check$;
begin
  if strpos(owner_definition, description_check) = 0 or strpos(admin_definition, description_check) = 0 then
    raise exception 'Business publication validation differs from the expected schema';
  end if;
  execute replace(owner_definition, description_check, '');
  execute replace(admin_definition, description_check, '');
end;
$migration$;

commit;
