import { routes } from '../app/routes';

export function safeReturnPath(value: string | null) {
  const edit =
    /^\/conta\/profissional\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(perfil|editar|previa|servicos|trabalhos|publicacoes|assinatura)$/i;
  const post =
    /^\/conta\/profissional\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(?:previa\/)?publicacoes\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const chat =
    /^\/mensagens\/(?:(?:iniciar|pessoa|projeto)\/)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const management =
    /^\/conta\/gestao\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\/(clientes|servicos|agenda|financeiro))?$/i;
  return value &&
    ([
      "/admin",
      "/admin/",
      "/admin/painel",
      "/admin/instalar",
      "/conta",
      routes.management,
      "/conta/publicacoes",
      "/conta/assinaturas",
      "/conta/dados",
      "/conta/seguranca",
      "/conta/configuracoes",
      "/conta/configuracoes/notificacoes",
      "/conta/profissional",
      "/conta/profissional/cadastro",
      "/mensagens",
    ].includes(value) ||
      /^\/(publicacoes|pessoas)\/[0-9a-f-]{36}$/i.test(value) ||
      edit.test(value) ||
      post.test(value) ||
      chat.test(value) ||
      management.test(value))
    ? value
    : "/conta";
}
