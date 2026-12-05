import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { App } from '../app/App';
import { crmFixture, crmTenantA, crmTenantB } from '../test/crmFixture';
import { agendaFixture } from '../test/agendaFixture';
import { financeFixture } from '../test/financeFixture';
import { createWorkFixtures } from '../test/workFixtures';
import type { FinanceSummary } from './finance/model';

const base = `/conta/gestao/${crmTenantA}`;

function fixtures(empty = false) {
  const crm = crmFixture({ empty });
  const agenda = agendaFixture({ empty, clients: () => crm.getState().clients });
  const finance = financeFixture({ empty });
  return { crm, agenda, finance };
}

function open(f = fixtures(), path = base) {
  const work = createWorkFixtures(true);
  render(<MemoryRouter initialEntries={[path]}><App authGateway={work.gateway}
    crmRepository={f.crm.repo} agendaRepository={f.agenda.repo} financeRepository={f.finance.repo}
    messageRepository={null} /></MemoryRouter>);
  return f;
}

afterEach(() => vi.useRealTimers());

it('usa o total da agenda filtrada e mantém caixa realizado separado dos saldos em aberto', async () => {
  vi.setSystemTime(new Date('2026-12-04T12:30:00Z'));
  const f = fixtures();
  const agendaRead = vi.spyOn(f.agenda.repo, 'query');
  const financeRead = vi.spyOn(f.finance.repo, 'query');
  open(f);
  const kpis = await screen.findByRole('region', { name: 'Indicadores do negócio' });
  expect(await within(kpis).findByRole('link', { name: /1 Clientes ativos/ })).toBeVisible();
  expect(await within(kpis).findByRole('link', { name: /1 Agendados em 7 dias/ })).toBeVisible();
  expect(agendaRead).toHaveBeenCalledWith(crmTenantA, 'list', {
    from: '2026-12-04T12:30:00.000Z', to: '2026-12-11T04:00:00.000Z', status: 'scheduled', page: 1,
  });
  const attention = screen.getByRole('region', { name: 'Atenção agora' });
  expect(within(attention).getByRole('link', { name: /Visita técnica de demonstração/ })).toHaveAttribute('href', expect.stringContaining('/agenda?atendimento='));
  expect(await within(attention).findByRole('link', { name: /Receita de demonstração/ })).toHaveAttribute('href', expect.stringContaining('/financeiro?lancamento='));
  const summary = screen.getByRole('region', { name: 'Resumo financeiro' });
  for (const [label, amount] of [['Recebido', '50,00'], ['Pago', '10,00'], ['A receber', '100,00'], ['A pagar', '20,00']]) {
    expect(within(summary).getByText(label!).parentElement).toHaveTextContent(new RegExp(amount!));
  }
  expect(financeRead).toHaveBeenCalledWith(crmTenantA, 'summary', { from: '2026-12-01', to: '2026-12-31' });
});

it('sinaliza atrasos com base na data do negócio e preserva valores grandes em centavos', async () => {
  vi.setSystemTime(new Date('2026-12-04T12:30:00Z'));
  const f = fixtures();
  const query = f.finance.repo.query.bind(f.finance.repo);
  f.finance.repo.query = async <T,>(business: string, section: string, payload?: Record<string, unknown>) => {
    if (section !== 'summary') return query<T>(business, section, payload);
    const summary = await query<FinanceSummary>(business, section, payload);
    return {
      ...summary, received_cents: '9007199254740992',
      upcoming: summary.upcoming.map((entry, index) => ({
        ...entry, due_date: index === 0 ? '2026-12-03' : '2026-12-30',
      })),
    } as T;
  };
  open(f);
  const attention = await screen.findByRole('region', { name: 'Atenção agora' });
  expect(await within(attention).findByText(/Em atraso/)).toBeVisible();
  expect(within(attention).queryByText('Material de demonstração')).not.toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Resumo financeiro' })).getByText(/90\.071\.992\.547\.409,92/)).toBeVisible();
});

it('mostra indisponibilidade sem zeros fictícios e permite tentar novamente', async () => {
  const f = fixtures();
  const original = f.crm.repo.query.bind(f.crm.repo);
  f.crm.repo.query = vi.fn().mockRejectedValueOnce({ code: 'TIMEOUT' }).mockImplementation(original);
  f.agenda.repo.query = vi.fn().mockRejectedValue({ code: '42501' });
  f.finance.repo.query = vi.fn().mockRejectedValue({ code: 'PGRST202' });
  open(f);
  const indicators = await screen.findByRole('region', { name: 'Indicadores do negócio' });
  expect(await within(indicators).findByRole('alert')).toBeVisible();
  expect(within(indicators).queryByText('0')).not.toBeInTheDocument();
  expect(within(indicators).getAllByText('Dado indisponível')).toHaveLength(4);
  const finance = screen.getByRole('region', { name: 'Resumo financeiro' });
  expect(await within(finance).findByRole('alert')).toBeVisible();
  expect(within(finance).queryByText(/R\$/)).not.toBeInTheDocument();
  fireEvent.click(within(indicators).getByRole('button', { name: 'Tentar novamente' }));
  expect(await within(indicators).findByRole('link', { name: /1 Clientes ativos/ })).toBeVisible();
});

it.each([
  ['Novo cliente', 'Novo cliente'],
  ['Novo orçamento', 'Novo orçamento'],
  ['Agendar', 'Novo agendamento'],
  ['Novo lançamento', 'Novo lançamento'],
])('atalho %s abre o formulário existente sem escrever dados', async (label, title) => {
  const f = open();
  const write = vi.spyOn(f.crm.repo, 'command');
  const agendaWrite = vi.spyOn(f.agenda.repo, 'command');
  const financeWrite = vi.spyOn(f.finance.repo, 'command');
  const shortcuts = await screen.findByRole('navigation', { name: 'Ações rápidas' });
  fireEvent.click(within(shortcuts).getByRole('link', { name: label }));
  expect(await screen.findByRole('dialog', { name: title })).toBeVisible();
  expect(write).not.toHaveBeenCalled();
  expect(agendaWrite).not.toHaveBeenCalled();
  expect(financeWrite).not.toHaveBeenCalled();
});

it('direciona pendências para ordens e atualiza o resumo após trocar de negócio', async () => {
  const f = fixtures();
  const q = f.crm.repo.query.bind(f.crm.repo);
  f.crm.repo.query = async <T,>(id: string, section: string, query?: Parameters<typeof q>[2]) =>
    section === 'dashboard' && id === crmTenantA
      ? { clients: 1, open_estimates: 1, active_orders: 2, approved_estimates: 0 } as T
      : q<T>(id, section, query);
  open(f);
  const pending = await screen.findByRole('link', { name: /Serviços pendentes/ });
  expect(pending).toHaveTextContent('2');
  fireEvent.click(pending);
  expect(await screen.findByRole('button', { name: 'Ordens de serviço', pressed: true })).toBeVisible();
  fireEvent.change(screen.getByLabelText('Meu negócio'), { target: { value: crmTenantB } });
  const kpis = await screen.findByRole('region', { name: 'Indicadores do negócio' });
  await waitFor(() => expect(within(kpis).getByRole('link', { name: /0 Clientes ativos/ })).toBeVisible());
  expect(screen.queryByRole('link', { name: /Serviços pendentes/ })).not.toBeInTheDocument();
});
