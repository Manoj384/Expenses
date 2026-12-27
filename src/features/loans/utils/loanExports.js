import { exportTypedWorkbook } from '../../../utils/spreadsheetIo'
import { formatCurrency } from '../../../utils/formatCurrency'

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export async function exportAmortizationExcel({ loanName, installments }) {
  const rows = (installments || []).map((row) => ({
    'Installment #': row.installment_number,
    'Due Date': row.due_date,
    'Opening Balance': Number(row.opening_balance || 0),
    EMI: Number(row.emi_amount || 0),
    Principal: Number(row.principal_component || 0),
    Interest: Number(row.interest_component || 0),
    'Additional Charges': Number(row.additional_charges || 0),
    'Closing Balance': Number(row.closing_balance || 0),
    'Amount Paid': Number(row.amount_paid_total || 0),
    Status: row.payment_status,
  }))
  const safeSlug = String(loanName || 'loan').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)
  await exportTypedWorkbook({
    fileName: `${safeSlug}-amortization-schedule.xlsx`,
    sheets: [{ name: 'EMI Schedule', objects: rows }],
  })
}

export async function exportLoanReportExcel({ loans, payments, expenses, prepayments }) {
  await exportTypedWorkbook({
    fileName: `loan-management-report-${new Date().toISOString().slice(0, 10)}.xlsx`,
    sheets: [
      {
        name: 'Loans',
        objects: (loans || []).map((l) => ({
          Name: l.loan_name,
          Type: l.loan_type,
          Lender: l.lender_name,
          Sanctioned: Number(l.sanctioned_amount || 0),
          Disbursed: Number(l.disbursed_amount || 0),
          'Current Principal': Number(l.current_principal || 0),
          'Rate %': Number(l.interest_rate || 0),
          'Interest Type': l.interest_type,
          'Tenure (Months)': Number(l.tenure_months || 0),
          EMI: Number(l.emi_amount || 0),
          Status: l.status,
        })),
      },
      {
        name: 'EMI Payments',
        objects: (payments || []).map((p) => ({
          Date: p.payment_date,
          'Amount Paid': Number(p.amount_paid || 0),
          Principal: Number(p.principal_paid || 0),
          Interest: Number(p.interest_paid || 0),
          'Late Fee': Number(p.late_fee || 0),
          Reference: p.payment_reference || '',
          Notes: p.notes || '',
        })),
      },
      {
        name: 'Expenses & Charges',
        objects: (expenses || []).map((e) => ({
          Date: e.expense_date,
          Category: e.expense_category,
          Description: e.description || '',
          Amount: Number(e.amount || 0),
          Tax: Number(e.tax_amount || 0),
          'Paid To': e.paid_to || '',
          Classification: e.payment_source,
          Status: e.payment_status,
        })),
      },
      {
        name: 'Prepayments',
        objects: (prepayments || []).map((p) => ({
          Date: p.payment_date,
          Amount: Number(p.amount || 0),
          Charges: Number(p.charges || 0),
          Strategy: p.adjustment_type,
          'Interest Saved': Number(p.interest_saved || 0),
          'Months Saved': Number(p.tenure_saved || 0),
          Confirmed: Boolean(p.is_lender_confirmed),
        })),
      },
    ],
  })
}

export function exportLoanSummaryPdf({ title, subtitle, metricsRows = [], tableHeaders = [], tableRows = [] }) {
  const win = window.open('', '_blank', 'width=960,height=720')
  if (!win) return false

  const kpiHtml = metricsRows
    .map(
      (m) => `
      <div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;background:#f8fafc;">
        <div style="font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:#64748b;font-weight:700;">${escapeHtml(m.label)}</div>
        <div style="font-size:18px;font-weight:700;color:#0f172a;margin-top:4px;">${escapeHtml(m.value)}</div>
      </div>`
    )
    .join('')

  const headerHtml = tableHeaders
    .map((h) => `<th style="text-align:left;padding:8px 10px;border-bottom:2px solid #cbd5e1;font-size:11px;color:#475569;">${escapeHtml(h)}</th>`)
    .join('')

  const rowsHtml = tableRows
    .map(
      (row) => `<tr>${row
        .map(
          (cell) => `<td style="padding:7px 10px;border-bottom:1px solid #e2e8f0;font-size:11px;color:#0f172a;">${escapeHtml(cell)}</td>`
        )
        .join('')}</tr>`
    )
    .join('')

  win.document.open()
  win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; padding: 28px; margin: 0; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 18px 0 22px; }
    table { width: 100%; border-collapse: collapse; }
    @media print { .no-print { display: none; } body { padding: 12px; } }
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e2e8f0;padding-bottom:12px;">
    <div>
      <h1 style="margin:0;font-size:20px;">${escapeHtml(title)}</h1>
      <p style="margin:4px 0 0;font-size:12px;color:#64748b;">${escapeHtml(subtitle || '')}</p>
    </div>
    <button class="no-print" onclick="window.print()" style="background:#4f46e5;color:white;border:none;padding:8px 16px;border-radius:8px;font-weight:600;cursor:pointer;">Print / Save PDF</button>
  </div>
  <div class="grid">${kpiHtml}</div>
  <table><thead><tr>${headerHtml}</tr></thead><tbody>${rowsHtml}</tbody></table>
  <p style="margin-top:20px;font-size:10px;color:#94a3b8;">Generated on ${escapeHtml(new Date().toLocaleString('en-IN'))} • Calculated projections are estimates unless lender-confirmed.</p>
</body>
</html>`)
  win.document.close()
  return true
}

export function formatScheduleForPdf(installments = []) {
  return installments.map((r) => [
    String(r.installment_number),
    r.due_date,
    formatCurrency(r.opening_balance),
    formatCurrency(r.emi_amount),
    formatCurrency(r.principal_component),
    formatCurrency(r.interest_component),
    formatCurrency(r.closing_balance),
    r.payment_status,
  ])
}
