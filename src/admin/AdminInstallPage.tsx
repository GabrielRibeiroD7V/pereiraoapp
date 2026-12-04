import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Brand } from '../components/Brand';
import { PageHeader } from '../components/PageHeader';
import { usePwa } from '../pwa/PwaProvider';

export function AdminInstallPage() {
  const { controller, state } = usePwa();

  useEffect(() => {
    const current = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const previous = current?.getAttribute('href') ?? null;
    const manifest = current ?? document.createElement('link');
    manifest.rel = 'manifest';
    manifest.setAttribute('href', '/admin.webmanifest');
    if (!current) document.head.append(manifest);
    return () => {
      if (previous) manifest.setAttribute('href', previous);
      else manifest.remove();
    };
  }, []);

  return <div className="admin-app">
    <header className="admin-header"><Brand inverse /><span>Administração</span><Link to="/admin/painel">Abrir painel</Link></header>
    <main className="admin-main admin-install">
      <PageHeader title="Instalar Pereirão Admin">
        Acesse o painel pelo ícone na tela inicial. Entre com a sua conta administrativa para continuar.
      </PageHeader>
      {state.canInstall && !state.installed && <button type="button" className="button button--primary"
        disabled={state.installing} onClick={() => void controller?.install()}>
        {state.installing ? 'Abrindo instalação…' : 'Instalar Pereirão Admin'}
      </button>}
      {state.installError && <p role="alert">O navegador não abriu a instalação. Use o menu do navegador.</p>}
      {state.ios ? <ol>
        <li>{state.chromeOnIos ? 'No Chrome, toque em Compartilhar ao lado do endereço.' : 'No Safari, toque em Compartilhar. Se o botão estiver dentro do menu da página, abra o menu primeiro.'}</li>
        <li>Escolha <strong>Adicionar à Tela de Início</strong>.</li>
        <li>Mantenha <strong>Abrir como App</strong> ativado se aparecer e toque em <strong>Adicionar</strong>.</li>
      </ol> : <p className="field-help">Use <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong> no menu do navegador, quando disponível.</p>}
      <Link to="/admin/painel" className="button button--secondary">Acessar o painel</Link>
    </main>
  </div>;
}
