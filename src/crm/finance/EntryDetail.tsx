import { useState } from 'react';
import { Modal } from '../../components/Modal';
import { when } from '../agenda/model';
import { moneyInput } from '../model';
import { FormDialog, LoadState, Pages } from '../shared';
import { EntryForm } from './EntryForm';
import { useFinanceRead, useFinanceWrite } from './FinanceProvider';
import { categories, dateLabel, financeMoney as money, methods, parseMoney, statusLabel, validDate, validateCash } from './model';
import type { FinanceContext, FinanceEntry, Settlement } from './model';

type DetailAction =
  | { mode: 'settle' | 'cancel' | 'restore' }
  | { mode: 'reverse'; settlement: Settlement };

type EntryDetailProps = {
  business: string;
  id: string;
  context: FinanceContext;
  startSettlement?: boolean;
  onChanged: () => void;
  onClose: () => void;
};

export function EntryDetail({ business, id, context, startSettlement = false, onChanged, onClose }: EntryDetailProps) {
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState(false);
  const [cashAction, setCashAction] = useState<DetailAction | null>(startSettlement ? { mode: 'settle' } : null);
  const read = useFinanceRead<FinanceEntry>(business, 'get', { id, history_page: page });
  const entry = read.data;
  const active = entry?.state === 'active';
  const hasHistory = (entry?.settlement_count ?? entry?.settlements?.length ?? 0) > 0;
  const remaining = active && entry.balance_cents > 0;
  const historySize = entry?.page_size ?? 20;
  const historyTotal = Math.max(entry?.settlement_count ?? 0, entry?.history_count ?? entry?.history?.length ?? 0);
  const income = entry?.kind === 'income';

  function refresh() {
    setPage(1);
    read.refresh();
    onChanged();
  }

  function finishEdit() {
    setEdit(false);
    refresh();
  }

  function finishCash() {
    setCashAction(null);
    refresh();
  }

  if (edit && entry) return <EntryForm business={business} context={context} entry={entry}
    onClose={finishEdit} onSaved={finishEdit} />;
  if (cashAction && entry && (cashAction.mode !== 'settle' || remaining)) {
    return <CashAction business={business} context={context} entry={entry} action={cashAction}
      onClose={finishCash} onSaved={finishCash} />;
  }

  return <Modal title="Lançamento financeiro" onClose={onClose}>
    <LoadState {...read} retry={read.refresh} />
    {entry && <>
      <h3 className="finance-detail-title">{entry.description}</h3>
      <span className={`finance-status finance-status--${entry.status}`}>{statusLabel(entry)}</span>
      <dl className="crm-details finance-detail-values">
        <div><dt>Tipo</dt><dd>{income ? 'Receita' : 'Despesa'}</dd></div>
        {entry.category && <div><dt>Categoria</dt><dd>{categories[entry.category]}</dd></div>}
        <div><dt>Valor total</dt><dd>{money(entry.total_cents)}</dd></div>
        <div><dt>{income ? 'Recebido líquido de estornos' : 'Pago líquido de estornos'}</dt><dd>{money(entry.paid_cents)}</dd></div>
        <div><dt>Saldo pendente</dt><dd>{active ? money(entry.balance_cents) : 'Cancelado'}</dd></div>
        <div><dt>Vencimento</dt><dd>{dateLabel(entry.due_date)}</dd></div>
        {entry.client_id && <div><dt>Cliente</dt><dd>{entry.client_name}</dd></div>}
        {entry.order_id && <div><dt>Serviço vinculado</dt><dd>{entry.order_title}</dd></div>}
        {entry.notes && <div><dt>Observações</dt><dd>{entry.notes}</dd></div>}
      </dl>
      <div className="crm-actions finance-detail-actions">
        {active ? <>
          {remaining && <button className="button button--primary" onClick={() => setCashAction({ mode: 'settle' })}>
            {income ? 'Registrar recebimento' : 'Registrar pagamento'}
          </button>}
          {!hasHistory && <button className="button button--secondary" onClick={() => setEdit(true)}>Editar lançamento</button>}
          {entry.paid_cents === 0 && <button className="text-link" onClick={() => setCashAction({ mode: 'cancel' })}>
            Cancelar lançamento
          </button>}
        </> : <button className="button button--secondary" onClick={() => setCashAction({ mode: 'restore' })}>
          Restaurar lançamento
        </button>}
      </div>
      {hasHistory && entry.paid_cents > 0 && <p className="field-help">Estorne as baixas antes de cancelar este lançamento.</p>}
      <h3>Histórico de baixas e estornos</h3>
      {entry.settlements?.length ? <ol className="finance-history">
        {entry.settlements.map(settlement => <li key={settlement.id}>
          <span><strong>{settlement.reversal_of ? 'Estorno manual' : income ? 'Recebimento manual' : 'Pagamento manual'} · {money(settlement.amount_cents)}</strong>
            <small>{dateLabel(settlement.effective_date)} · {methods[settlement.method]}{settlement.reversed ? ' · estornado' : ''}</small>
            {settlement.reason && <small>{settlement.reason}</small>}
          </span>
          {active && !settlement.reversal_of && !settlement.reversed && <button className="text-link"
            onClick={() => setCashAction({ mode: 'reverse', settlement })}>Estornar baixa</button>}
        </li>)}
      </ol> : <p className="field-help">{hasHistory ? 'Nenhuma baixa nesta página.' : 'Nenhum pagamento registrado.'}</p>}
      <details className="finance-audit">
        <summary>Auditoria do lançamento</summary>
        <ol className="finance-history">{entry.history?.map(record => <li key={record.version}>
          <span>{auditLabel(record.action)} · {when(record.created_at, context.timezone)} · versão {record.version}
            {record.reason && <small>{record.reason}</small>}
            {typeof record.before_total_cents === 'number' && typeof record.after_total_cents === 'number'
              && record.before_total_cents !== record.after_total_cents && <small>
              Valor total: {money(record.before_total_cents)} → {money(record.after_total_cents)}
            </small>}
            {typeof record.before_paid_cents === 'number' && typeof record.after_paid_cents === 'number'
              && record.before_paid_cents !== record.after_paid_cents && <small>
              Baixas líquidas: {money(record.before_paid_cents)} → {money(record.after_paid_cents)}
            </small>}
          </span>
        </li>)}</ol>
      </details>
      {historyTotal > historySize && <Pages data={{ items: [], total: historyTotal, page, page_size: historySize }}
        page={page} setPage={setPage} />}
    </>}
  </Modal>;
}

function CashAction({ business, context, entry, action, onClose, onSaved }: {
  business: string; context: FinanceContext; entry: FinanceEntry; action: DetailAction;
  onClose: () => void; onSaved: () => void;
}) {
  const { mode } = action;
  const [amount, setAmount] = useState(moneyInput(entry.balance_cents));
  const [day, setDay] = useState(context.today);
  const [method, setMethod] = useState<keyof typeof methods>('pix');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const write = useFinanceWrite(business);
  const income = entry.kind === 'income';
  const title = {
    settle: income ? 'Registrar recebimento' : 'Registrar pagamento',
    reverse: 'Estornar baixa manual', cancel: 'Cancelar lançamento', restore: 'Restaurar lançamento',
  }[mode];
  const confirm = {
    settle: income ? 'Confirmar recebimento' : 'Confirmar pagamento',
    reverse: 'Confirmar estorno', cancel: 'Confirmar cancelamento', restore: 'Confirmar restauração',
  }[mode];
  const dirty = amount !== moneyInput(entry.balance_cents) || day !== context.today || method !== 'pix' || reason !== '';

  return <FormDialog title={title} dirty={dirty || write.uncertain} pending={write.pending} onClose={onClose}>
    <form className="crm-form finance-form" onSubmit={async event => {
      event.preventDefault();
      let validation = '';
      if (mode === 'settle') validation = validateCash(amount, day, context.today, entry.balance_cents);
      else if (reason.trim().length < 5) validation = 'Informe o motivo (pelo menos 5 caracteres).';
      else if (mode === 'reverse' && (!validDate(day) || day > context.today || day < action.settlement.effective_date)) {
        validation = 'Confira a data efetiva do estorno.';
      }
      setError(validation);
      if (validation) return;
      const payload = mode === 'settle' ? { amount_cents: parseMoney(amount), effective_date: day, method }
        : mode === 'reverse' ? { settlement_id: action.settlement.id, effective_date: day, reason: reason.trim() }
          : { reason: reason.trim() };
      if (await write.execute(mode, entry.id, entry.version, payload)) onSaved();
    }}>
      <fieldset disabled={write.pending || write.uncertain}>
        {mode === 'settle' && <>
          <p className="finance-cash-balance">Saldo pendente <strong>{money(entry.balance_cents)}</strong></p>
          <label>Valor da baixa (R$)<input required inputMode="decimal" value={amount}
            onChange={event => setAmount(event.target.value)} /></label>
          <button type="button" className="text-link" onClick={() => setAmount(moneyInput(entry.balance_cents))}>
            Usar saldo total
          </button>
          <label>Forma de pagamento<select value={method} onChange={event => setMethod(event.target.value as keyof typeof methods)}>
            {Object.entries(methods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
        </>}
        {mode === 'reverse' && <p>Estorne a baixa de <strong>{money(action.settlement.amount_cents)}</strong>.
          A baixa original fica no histórico.</p>}
        {(mode === 'settle' || mode === 'reverse') && <label>Data efetiva
          <input required type="date" min={mode === 'reverse' ? action.settlement.effective_date : '2000-01-01'}
            max={context.today} value={day} onChange={event => setDay(event.target.value)} />
        </label>}
        {mode !== 'settle' && <label>Motivo<textarea required minLength={5} maxLength={1000} rows={3}
          value={reason} onChange={event => setReason(event.target.value)} /></label>}
      </fieldset>
      {(error || write.error) && <p role="alert" className="form-error">{error || write.error}</p>}
      <button className="button button--primary" disabled={write.pending}>
        {write.pending ? 'Confirmando…' : write.uncertain ? 'Tentar confirmar novamente' : confirm}
      </button>
    </form>
  </FormDialog>;
}

const auditLabel = (action: string) => ({
  finance_create: 'Lançamento criado', finance_edit: 'Lançamento editado', finance_settle: 'Baixa registrada',
  finance_reverse: 'Baixa estornada', finance_cancel: 'Lançamento cancelado', finance_restore: 'Lançamento restaurado',
}[action] ?? 'Alteração registrada');
