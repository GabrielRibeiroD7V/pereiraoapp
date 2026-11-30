# Horários opcionais — finalização do PR #87

Revisão em 29/11/2026. Projeto exclusivo `yazdjiwaksamizrbqewq` (pereiraoapp, ACTIVE_HEALTHY). Branch `feat/business-working-hours` sincronizada por merge normal com main `b80eae2589de489a134a44658fbb45bc235ae7f0`, preservando #112 e os ajustes publicados até #119. #111 permanece separado, sem alterações financeiras.

## Comportamento

Empresas e autônomos: cadastro, etapa Contatos → Horários de atendimento (opcional). Negócios existentes: central → Editar perfil → Atendimento → Salvar horários. Salvamento próprio, cancelamento, aviso de alterações não salvas, proteção de revisão contra sobrescrita concorrente. Sobre e Prévia mostram dados persistidos. Sem cadastro: “Horário não informado”. Salvar horários não publica nem muda a disponibilidade manual do negócio.

Até dois intervalos por dia, almoço, madrugada e 24 horas (início=fim). Sobreposição é rejeitada inclusive entre dias e na virada da semana. Fusos IANA America/Campo_Grande (MS) e America/Sao_Paulo (PR). Aberto agora usa o fuso escolhido, fechamento exclusivo, atualização por minuto e retorno à aba; depende do relógio do dispositivo. Contato fora do horário é preferência informativa, sem bloquear mensagens. Calendário especial de feriados não está implementado; a interface avisa que podem variar.

## Migração aplicada exclusivamente

Arquivo `supabase/migrations/20261125181733_business_working_hours.sql`.
SHA-256 `59594c6d455149ebc8a436daa460dbb5a29c50a8b46dfbc0c7f27cfb7525ee34` (inalterado).
Versão efetivamente registrada: `20261125181733`, nome `business_working_hours`.

Cria tabela própria, uma linha por negócio, FK, CHECKs para fuso e intervalos, trigger de timestamp e RPC SECURITY INVOKER com revisão esperada. Sem backfill ou UPDATE de negócios. RLS: proprietário habilitado e não suspenso pode editar seu negócio; outros usuários e moderador sem propriedade não podem editar. Público vê somente horários habilitados de negócio público, respeitando suspensão. Administrador conserva leitura de inspeção. Business_id e updated_at não podem ser atualizados pelo cliente; não há DELETE concedido. Nenhuma informação residencial ou fiscal é copiada para a tabela.

## Preflight remoto

CLI 3.4.0: ajuda consultada antes da execução; alvo explícito e Vault/seed/roles excluídos.

O dry-run direto parou por ausência local das duas migrações já aplicadas do #111 (`20261128052010`, `20261128054927`). Não houve reparo do histórico, renomeação, reaplicação ou inclusão desses arquivos no PR. As 35 migrações remotas foram comparadas com seus arquivos (incluindo os dois arquivos obtidos em leitura da branch financeira); equivalência confirmada desconsiderando comentários/formatação e os separadores de statements do histórico.

Uma pasta temporária fora do repositório reuniu o histórico aplicado e o SQL exato de horários. Por ter timestamp anterior ao último remoto, a CLI exigiu `--include-all`; seu uso foi restrito a essa pasta auditada. Novo dry-run:

```text
supabase db push --dry-run --skip-vault --include-all --remote=yazdjiwaksamizrbqewq --workdir /tmp/pereirao87-preflight
Would push these migrations:
 • 20261125181733_business_working_hours.sql
migrations=["20261125181733_business_working_hours.sql"], seeds=[], roles=[]
```

Aplicação autorizada pelo responsável no pedido de finalização, com as mesmas opções, sem `--dry-run` e com `--yes`. Resultado: exatamente uma migração aplicada. Não havia tabela, RPC, validador ou versão duplicada antes da aplicação.

Pós-aplicação remoto: tabela vazia, RLS ativo, quatro policies corretas, FK/PK/CHECKs corretos, RPC invoker, anon sem EXECUTE nem escrita, authenticated com colunas de escrita limitadas. Os quatro negócios conservaram exatamente seu conteúdo e status (checksum agregado idêntico antes/depois); dois usuários preservados. Nenhum horário fictício gravado remotamente.

Finanças antes/depois: initial_free, checkout_enabled=false, enforcement_enabled=false, zero assinaturas, zero pagamentos Production, zero janelas avulsas abertas. Duas solicitações Sandbox preexistentes preservadas. Nenhuma operação financeira executada.

## Validação

- 1.087 testes unitários/integração aprovados, incluindo cadastro para empresas/autônomos, edição, cancelamento, persistência simulada, falha/conflito, prévia, cliente público separado e fusos.
- Typecheck, build e verificação local do snapshot inicial de migrações aprovados. Não há script lint no projeto. Avisos preexistentes de imports estáticos/dinâmicos no build, sem erro.
- SQL/RLS em PostgreSQL 17 nativo descartável: criação própria, isolamento, leitura pública, suspensão, revisão concorrente, imutabilidade, validação de intervalos e ausência de alteração de publicação. Nenhum teste cria usuários/negócios no projeto remoto.
- Conferência visual local com fixtures identificadas: 320, 360, 393, 430, 768, 1024 e 1440 px; scrollWidth igual à largura em todas. Campos de hora dentro da tela. Salvamento, reabertura, prévia e perfil público conferidos com dois intervalos, madrugada e 24h. Capturas e medidas em `docs/screenshots/working-hours/`.
- Teste da marca atualizado para o recorte oficial já publicado pela main (338), sem modificar a logo ou o painel financeiro.
- CI, Preview e produção são conferidos no GitHub/Vercel após push/merge; identificadores finais constam na entrega do PR.

Limitação: fixtures locais e SQL descartável não equivalem a ensaio físico em Safari/Android. O titular pode conferir seus horários reais no site oficial; não foram inventados horários de negócios operacionais para testar persistência.

## Segurança de senhas

Security Advisor continua indicando proteção contra senhas vazadas desabilitada. Organização pereirao está no plano Free; a documentação oficial limita o recurso nativo ao Pro ou superior: https://supabase.com/docs/guides/auth/password-security . Não houve upgrade, alteração de autenticação ou expiração de sessões. Pendência: quando houver decisão de plano, habilitar a proteção nas configurações de Auth e validar cadastro/troca de senha. O risco remanescente é aceitar senhas presentes em vazamentos conhecidos; o recurso não substitui proteção contra abuso ou MFA.

## Contenção

Clientes antigos ignoram a nova tabela. Reverter código preserva horários; não apagar tabela ou dados para rollback. A migração não modifica regras de publicação, mensagens, cobrança, contratos, assinaturas ou gratuidade indefinida. Noventa dias presentes em configurações legadas de extensão não estabelecem prazo para initial_free.
