import { Download, Plus, Upload } from 'lucide-react'
import { formatCurrency } from '../../../utils/formatCurrency'

export default function SipOverviewBanner({
  totalMonthlyCommitment,
  activeCount,
  linkedCount,
  onOpenAdd,
  onOpenImport,
  onExportExcel,
  exporting,
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
      <div className="card p-5">
        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] font-medium">Total Monthly SIP Inflow</p>
        <p className="text-2xl sm:text-3xl font-bold mt-1 text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
          {formatCurrency(totalMonthlyCommitment)}
        </p>
        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">{activeCount} active running schemes</p>
      </div>

      <div className="card p-5">
        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] font-medium">Linked Mutual Funds</p>
        <p className="text-2xl sm:text-3xl font-bold mt-1 text-[#15803D] dark:text-emerald-400 tabular-nums">
          {linkedCount} Linked
        </p>
        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">Auto-credit units on mark paid</p>
      </div>

      <div className="card p-5 flex flex-col justify-between">
        <div>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] font-medium">Actions &amp; Excel Sync</p>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">Upload Groww Excel report or schedule SIP</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <button
            type="button"
            onClick={onOpenAdd}
            className="btn-primary text-xs py-1.5 px-3 inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="h-3.5 w-3.5" /> Add SIP
          </button>
          <button
            type="button"
            onClick={onOpenImport}
            className="btn-secondary text-xs py-1.5 px-3 inline-flex items-center justify-center gap-1.5"
            title="Upload your downloaded Groww Excel or CSV file to sync all folios"
          >
            <Upload className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" /> Upload Excel
          </button>
          <button
            type="button"
            onClick={onExportExcel}
            disabled={exporting}
            className="btn-secondary text-xs py-1.5 px-3 inline-flex items-center justify-center gap-1.5"
            title="Download full Excel report with SIPs, mutual fund folios, and payment history"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? 'Exporting...' : 'Export'}
          </button>
        </div>
      </div>
    </div>
  )
}
