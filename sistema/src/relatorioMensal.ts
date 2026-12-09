import * as Print from 'expo-print';
import { Platform } from 'react-native';
import { fmtBR } from './config';
import { MonthlyReport, WEEKDAYS, brl } from './lib/data';

const esc = (t: unknown) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
const monthTitle = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  const n = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });
  return `${n.charAt(0).toUpperCase()}${n.slice(1)} de ${y}`;
};
const STATUS: Record<string, string> = { paid: 'Pago', pending: 'A receber', overdue: 'Atrasado' };

// Relatório em versão clara (identidade Lyrics): pronto para imprimir ou salvar em PDF.
export function buildReportHtml(r: MonthlyReport): string {
  const pct = r.room.capacity > 0 ? Math.round((r.room.occupied / r.room.capacity) * 100) : 0;
  const table = (head: string[], rows: (string | number)[][], empty: string) =>
    rows.length === 0
      ? `<p class="muted">${esc(empty)}</p>`
      : `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${
          rows.map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/>
<title>Relatório da sala · ${esc(monthTitle(r.month))}</title>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;700&family=Unbounded:wght@800;900&display=swap" rel="stylesheet"/>
<style>
  @page { margin: 18mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Space Grotesk', Arial, sans-serif; color: #14091F; margin: 0; font-size: 13px; line-height: 1.45; }
  h1 { font-family: 'Unbounded', Arial Black, sans-serif; font-weight: 900; font-size: 30px; line-height: 1.05; margin: 6px 0 0; text-transform: uppercase; letter-spacing: -0.5px; }
  h1 span { color: #672A82; }
  h2 { font-family: 'Unbounded', Arial Black, sans-serif; font-weight: 800; font-size: 14px; text-transform: uppercase; margin: 28px 0 10px; color: #672A82; letter-spacing: 0.5px; }
  .top { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 4px solid #672A82; padding-bottom: 14px; }
  .tag { font-size: 11px; letter-spacing: 2.4px; text-transform: uppercase; color: #5A4D66; font-weight: 700; }
  .grid { display: flex; gap: 10px; flex-wrap: wrap; }
  .kpi { flex: 1; min-width: 120px; background: #F4EEFA; border-radius: 12px 12px 12px 30px; padding: 12px 14px; }
  .kpi b { display: block; font-family: 'Unbounded', Arial Black, sans-serif; font-size: 20px; color: #14091F; margin-top: 2px; }
  .kpi small { color: #5A4D66; text-transform: uppercase; letter-spacing: 1.6px; font-size: 10px; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; background: #672A82; color: #F0C98A; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; padding: 8px 10px; }
  td { padding: 8px 10px; border-bottom: 1px solid #E5DAF0; }
  .muted { color: #5A4D66; }
  .foot { margin-top: 32px; font-size: 11px; color: #5A4D66; border-top: 1px solid #E5DAF0; padding-top: 10px; }
  tr { page-break-inside: avoid; }
</style></head><body>
<div class="top"><div><div class="tag">Lyrics · Relatório da sala</div><h1>${esc(monthTitle(r.month).split(' de ')[0])} <span>${esc(monthTitle(r.month).split(' de ')[1])}</span></h1></div>
<div class="tag" style="text-align:right">Gerado em<br/>${esc(new Date(r.generated_at).toLocaleString('pt-BR'))}</div></div>

<h2>Resumo</h2>
<div class="grid">
  <div class="kpi"><small>Ocupação</small><b>${pct}%</b>${r.room.occupied} de ${r.room.capacity} horários</div>
  <div class="kpi"><small>Aulas dadas</small><b>${r.lessons.done}</b>${r.lessons.missed} faltas</div>
  <div class="kpi"><small>Recebido</small><b>${esc(brl(r.finance.received_cents))}</b></div>
  <div class="kpi"><small>A receber</small><b>${esc(brl(r.finance.pending_cents))}</b></div>
</div>

<h2>Uso da sala por dia da semana</h2>
${table(['Dia', 'Horários fixos'], [1, 2, 3, 4, 5, 6].map((d) => [WEEKDAYS[d], r.room.by_weekday[d] ?? 0]), '')}

<h2>Professores e aulas</h2>
${table(['Professor', 'Horários', 'Aulas dadas', 'Faltas', 'Plano até'],
  r.lessons.by_teacher.map((t) => {
    const pt = r.teachers.find((x) => x.name === t.teacher);
    return [t.teacher, t.slots, t.done, t.missed, pt?.plan_until ? fmtBR(pt.plan_until) : '—'];
  }), 'Nenhum professor com horários neste mês.')}

<h2>Financeiro</h2>
${table(['Quem', 'Descrição', 'Valor', 'Situação', 'Vencimento'],
  r.finance.charges.map((x) => [x.teacher, x.note ?? 'Plano de 4 semanas', brl(x.cents),
    (STATUS[x.status] ?? x.status) + (x.method ? ` · ${x.method === 'pix' ? 'Pix' : 'Máquina'}` : ''), fmtBR(x.due)]),
  'Nenhuma cobrança neste mês.')}

<h2>Caixa da sala</h2>
<div class="grid">
  <div class="kpi"><small>Saldo no início</small><b>${esc(brl(r.cash.opening_cents))}</b></div>
  <div class="kpi"><small>Entrou</small><b>${esc(brl(r.cash.in_teachers_cents + r.cash.in_students_cents + r.cash.in_plan_cents))}</b></div>
  <div class="kpi"><small>Saiu (despesas)</small><b>${esc(brl(r.cash.out_expenses_cents))}</b></div>
  <div class="kpi"><small>Saldo no fim</small><b>${esc(brl(r.cash.closing_cents))}</b></div>
</div>
${table(['Entradas do caixa no mês', 'Valor'], [
  ['Planos pagos pelos professores', brl(r.cash.in_teachers_cents)],
  ['Entradas do administrador (100% para o caixa)', brl(r.cash.in_students_cents)],
  ['Plano do administrador depositado', brl(r.cash.in_plan_cents)],
  ['Total que entrou', brl(r.cash.in_teachers_cents + r.cash.in_students_cents + r.cash.in_plan_cents)],
], '')}
<h2>Despesas da sala</h2>
${table(['Data', 'Despesa', 'Valor'],
  r.cash.entries.filter((e) => e.kind === 'despesa').map((e) => [new Date(e.at).toLocaleDateString('pt-BR'), e.note ?? '', brl(e.amount_cents)]),
  'Nenhuma despesa neste mês.')}
<h2>Administrador (entradas)</h2>
${table(['Item', 'Valor'], [
  ['Ficou com o administrador neste mês', brl(r.cash.admin_kept_cents)],
  ['Retiradas no mês', brl(r.cash.admin_withdrawn_cents)],
  ['Saldo do administrador a retirar (acumulado)', brl(r.cash.admin_balance_cents)],
], '')}
${table(['Data', 'Lançamento do administrador', 'Valor'],
  r.cash.entries.filter((e) => e.kind !== 'despesa').map((e) => [new Date(e.at).toLocaleDateString('pt-BR'),
    ({ aluno_caixa: 'Entrada · foi para o caixa', aluno_meu: 'Entrada · ficou com o administrador', plano: 'Plano do administrador depositado', retirada: 'Retirada' } as Record<string, string>)[e.kind] + (e.note ? ` · ${e.note}` : ''),
    brl(e.amount_cents)]),
  'Nenhum lançamento neste mês.')}

<h2>Horários avulsos (ensaios e aluguéis de um dia)</h2>
${table(['Data', 'Horário', 'Quem', 'Observação', 'Valor'],
  r.avulsos.map((a) => [fmtBR(a.date), a.start, a.who, a.note ?? '', brl(a.cents)]), 'Nenhum horário avulso neste mês.')}

<h2>Cupons usados</h2>
${table(['Cupom', 'Usos', 'Desconto dado'], r.coupons.map((k) => [k.code, k.uses, brl(k.discount_cents)]), 'Nenhum cupom usado neste mês.')}

<div class="foot">Lyrics · controle da sala. Cada plano contratado vale 4 semanas (4 aulas por horário), contadas a partir da confirmação do pagamento.</div>
</body></html>`;
}

// Abre a impressão do relatório: no diálogo, escolha "Salvar como PDF".
export async function printReport(r: MonthlyReport) {
  const html = buildReportHtml(r);
  if (Platform.OS === 'web') {
    // iframe escondido (não depende de pop-up): abre o diálogo de impressão com o relatório.
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    frame.srcdoc = html;
    frame.onload = () => {
      setTimeout(() => {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
        setTimeout(() => frame.remove(), 60000);
      }, 700); // dá tempo de carregar as fontes
    };
    document.body.appendChild(frame);
    return;
  }
  await Print.printAsync({ html });
}
