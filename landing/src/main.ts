import './style.css';

const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

if (!motion.matches && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.remove('awaiting-reveal');
        observer.unobserve(entry.target);
      }
    }
  }, { rootMargin: '0px 0px -24px' });

  document.querySelectorAll('.reveal').forEach((item) => {
    item.classList.add('awaiting-reveal');
    observer.observe(item);
  });

  const art = document.querySelector<HTMLElement>('.hero-art');
  if (art && window.matchMedia('(min-width: 1050px)').matches) {
    let pending = false;
    window.addEventListener('scroll', () => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        art.style.setProperty('--depth', `${Math.min(window.scrollY * 0.045, 24)}px`);
        pending = false;
      });
    }, { passive: true });
  }
}

function setupDemo(kind: 'demo' | 'crm', imageId: string, prefix: string, labels: Record<string, string>) {
  const image = document.querySelector<HTMLImageElement>(imageId);
  if (!image) return;
  const controls = document.querySelectorAll<HTMLButtonElement>(`[data-${kind}]`);
  controls.forEach((control) => control.addEventListener('click', () => {
    const key = control.dataset[kind];
    if (!key || !labels[key] || control.getAttribute('aria-pressed') === 'true') return;
    controls.forEach((item) => item.setAttribute('aria-pressed', String(item === control)));
    image.src = `/media/${prefix}-${key}.webp`;
    image.alt = labels[key];
    if (!motion.matches) {
      image.getAnimations().forEach((animation) => animation.cancel());
      image.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 260 });
    }
  }));
}

setupDemo('demo', '#search-image', 'app', {
  busca: 'Tela de busca do Pereirão com filtros por categoria, cidade e tipo de prestador',
  resultado: 'Resultados da busca do Pereirão com prestador de demonstração',
});

setupDemo('crm', '#crm-image', 'crm', {
  clientes: 'Módulo Clientes do Minha Gestão com dados sintéticos',
  servicos: 'Módulo Serviços e orçamentos do Minha Gestão com dados sintéticos',
  agenda: 'Módulo Agenda do Minha Gestão com dados sintéticos',
  financeiro: 'Módulo Financeiro do Minha Gestão com dados sintéticos',
});

const help = document.querySelector('#installation-help');
if (help && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
  help.textContent = 'Para instalar no iPhone ou iPad: abra o aplicativo no Safari, toque em Compartilhar → Adicionar à Tela de Início → Adicionar. Se estiver em outro navegador, copie o endereço do aplicativo e abra no Safari.';
} else if (help) {
  help.textContent = 'No Android, abra o aplicativo no Chrome e escolha Instalar app ou Adicionar à tela inicial. No computador, use a opção Instalar na barra de endereço ou no menu do navegador, quando disponível.';
}
