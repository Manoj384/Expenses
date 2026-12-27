import { lazy, Suspense } from 'react'
import Modal from '../../../components/Modal'
import ConfirmDialog from '../../../components/ConfirmDialog'
const SplitwiseStatementModal = lazy(() => import('../../../components/SplitwiseStatementModal'))
const SplitwisePrintableSummaryModal = lazy(() => import('../../../components/SplitwisePrintableSummaryModal'))
const ReceiptScannerModal = lazy(() => import('../../../components/ReceiptScannerModal'))
const ReceiptPreviewModal = lazy(() => import('../../../components/ReceiptPreviewModal'))
const ShareTripModal = lazy(() => import('../../../components/ShareTripModal'))
import { formatCurrency } from '../../../utils/formatCurrency'
import { SUPPORTED_CURRENCIES, convertToInr } from '../../../utils/currencyConverter'
import { publishOrSyncSharedGroup } from '../api/sharedTripService'
import {
  Users,
  User,
  Plus,
  CheckCircle2,
  Receipt,
  DollarSign,
  Sparkles,
  Percent,
  Sliders,
  Scale,
  Paperclip,
  Check,
  X,
} from 'lucide-react'

export default function SplitwiseModals({ state }) {
  const {
    user,
    groups,
    friends,
    showGroupModal,
    setShowGroupModal,
    showExpenseModal,
    setShowExpenseModal,
    showFriendModal,
    setShowFriendModal,
    showAddMemberModal,
    setShowAddMemberModal,
    showSettleModal,
    setShowSettleModal,
    showStatementModal,
    setShowStatementModal,
    showPrintableSummaryModal,
    setShowPrintableSummaryModal,
    editingGroupMember,
    setEditingGroupMember,
    showEditGroupMemberModal,
    setShowEditGroupMemberModal,
    showAiScannerModal,
    setShowAiScannerModal,
    previewReceiptUrl,
    setPreviewReceiptUrl,
    editGroupTarget,
    deleteGroupTarget,
    setDeleteGroupTarget,
    editExpenseTarget,
    setEditExpenseTarget,
    deleteExpenseTarget,
    setDeleteExpenseTarget,
    editFriendTarget,
    setEditFriendTarget,
    deleteFriendTarget,
    setDeleteFriendTarget,
    showShareModal,
    setShowShareModal,
    activeShareGroup,
    setActiveShareGroup,
    groupForm,
    setGroupForm,
    friendForm,
    setFriendForm,
    settleForm,
    setSettleForm,
    expenseForm,
    setExpenseForm,
    billFileInputRef,
    lastLocalEditRef,
    flash,
    saveGroups,
    activeGroup,
    handleSaveGroup,
    handleDeleteGroup,
    handleSaveGroupMemberEdit,
    handleSaveFriend,
    handleDeleteFriend,
    handleBillFileUpload,
    handleApplyAiScan,
    activeExpenseParticipants,
    calculatedSplitShares,
    handleSaveExpense,
    handleDeleteExpense,
    handleSettleUp
  } = state

  return (
    <>
      {/* --- ADD / EDIT EXPENSE MODAL WITH BILL ATTACHMENT & AI BILL SCAN --- */}
      <Modal
        isOpen={showExpenseModal}
        onClose={() => {
          setShowExpenseModal(false)
          setEditExpenseTarget(null)
        }}
        title={editExpenseTarget ? `Edit Expense: ${editExpenseTarget.title}` : "Add an Expense"}
        size="lg"
      >
        <form onSubmit={handleSaveExpense} className="space-y-4 text-xs max-h-[82vh] overflow-y-auto pr-1">
          {/* Target Split Mode Switcher: Group vs 1-on-1 Friend */}
          <div className="flex items-center gap-2 p-1 bg-gray-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => {
                const targetGrp = groups.find(g => g.id === expenseForm.group_id) || activeGroup || groups[0]
                const mList = targetGrp?.members || []
                setExpenseForm(prev => ({
                  ...prev,
                  split_target_type: 'group',
                  group_id: targetGrp?.id || '',
                  paid_by_id: mList[0]?.id || 'm-1',
                  selected_members: mList.map(m => m.id),
                }))
              }}
              className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                expenseForm.split_target_type === 'group'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>With a Group</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const fId = expenseForm.friend_id || friends[0]?.id || ''
                setExpenseForm(prev => ({
                  ...prev,
                  split_target_type: 'friend',
                  friend_id: fId,
                  selected_members: ['m-1', fId].filter(Boolean),
                }))
              }}
              className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                expenseForm.split_target_type === 'friend'
                  ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                  : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <User className="h-3.5 w-3.5" />
              <span>1-on-1 with a Friend</span>
            </button>
          </div>

          {/* Group or Friend Selector */}
          {expenseForm.split_target_type === 'group' ? (
            <div>
              <label className="label">Group *</label>
              <select
                value={expenseForm.group_id}
                onChange={(e) => {
                  const newGid = e.target.value
                  const targetGrp = groups.find(g => g.id === newGid)
                  const newMembers = targetGrp?.members || []
                  setExpenseForm(prev => ({
                    ...prev,
                    group_id: newGid,
                    paid_by_id: newMembers[0]?.id || 'm-1',
                    selected_members: newMembers.map(m => m.id),
                  }))
                }}
                className="input-field text-xs font-bold"
              >
                {groups.map(g => (
                  <option key={g.id} value={g.id}>{g.icon} {g.name}</option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="label">Friend to Split With *</label>
              <select
                value={expenseForm.friend_id || friends[0]?.id}
                onChange={(e) => {
                  const fId = e.target.value
                  setExpenseForm(prev => ({
                    ...prev,
                    friend_id: fId,
                    selected_members: ['m-1', fId],
                  }))
                }}
                className="input-field text-xs font-bold text-emerald-600 dark:text-emerald-400"
              >
                {friends.map(f => (
                  <option key={f.id} value={f.id}>👤 {f.name} {f.phone ? `(${f.phone})` : ''}</option>
                ))}
              </select>
            </div>
          )}

          {/* AI Bill Scanner One-Click Trigger Button */}
          <div className="p-3 bg-gradient-to-r from-blue-50 via-indigo-50 to-purple-50 dark:from-slate-800 dark:to-indigo-950/60 rounded-xl border border-blue-200 dark:border-blue-900/60 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-blue-600 text-white shadow-xs">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h4 className="font-bold text-gray-900 dark:text-white">AI Bill & Receipt Vision Scanner</h4>
                <p className="text-[11px] text-gray-500 dark:text-slate-300">
                  Snap or upload an invoice. Gemini AI vision will extract amount, title, date & attach the bill!
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowAiScannerModal(true)}
              className="px-3 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-extrabold rounded-xl shadow-xs text-xs flex items-center gap-1.5 shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Scan Bill</span>
            </button>
          </div>

          {/* Description & Amount */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Description / Title *</label>
              <input
                type="text"
                placeholder="e.g. Seafood Dinner, Uber Ride, Villa Rent"
                value={expenseForm.title}
                onChange={(e) => setExpenseForm(prev => ({ ...prev, title: e.target.value }))}
                className="input-field text-xs font-semibold"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="label mb-0">Total Amount *</label>
                {expenseForm.currency !== 'INR' && expenseForm.amount && (
                  <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400">
                    ≈ ₹{Math.round(convertToInr(expenseForm.amount, expenseForm.currency)).toLocaleString('en-IN')}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  value={expenseForm.currency}
                  onChange={(e) => setExpenseForm(prev => ({ ...prev, currency: e.target.value }))}
                  className="input-field text-xs font-bold w-24 flex-shrink-0 bg-gray-50 dark:bg-slate-800"
                >
                  {SUPPORTED_CURRENCIES.map(c => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  placeholder="0.00"
                  value={expenseForm.amount}
                  onChange={(e) => setExpenseForm(prev => ({ ...prev, amount: e.target.value }))}
                  className="input-field text-xs font-bold text-emerald-600 flex-1"
                  required
                  step="any"
                />
              </div>
            </div>
          </div>

          {/* Date & Bill Attachment */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Expense Date</label>
              <input
                type="date"
                value={expenseForm.date}
                onChange={(e) => setExpenseForm(prev => ({ ...prev, date: e.target.value }))}
                className="input-field text-xs"
              />
            </div>

            {/* Bill / Receipt Attachment Upload */}
            <div>
              <label className="label">Attach Bill / Receipt Photo</label>
              <input
                type="file"
                ref={billFileInputRef}
                accept="image/*,.pdf"
                onChange={handleBillFileUpload}
                className="hidden"
              />
              {expenseForm.receipt_url ? (
                <div className="flex items-center gap-2 p-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl">
                  <Paperclip className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span className="truncate flex-1 font-semibold text-emerald-800 dark:text-emerald-300">
                    {expenseForm.receipt_name || 'Bill Attached'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setExpenseForm(prev => ({ ...prev, receipt_url: '', receipt_name: '' }))}
                    className="p-1 hover:bg-emerald-100 rounded text-rose-500"
                    title="Remove bill"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => billFileInputRef.current?.click()}
                  className="w-full border border-dashed border-gray-300 dark:border-slate-700 hover:border-emerald-500 p-2 rounded-xl text-center flex items-center justify-center gap-1.5 text-gray-500 hover:text-emerald-600 transition-colors"
                >
                  <Paperclip className="h-3.5 w-3.5" />
                  <span>Attach Bill Receipt (JPG/PNG/PDF)</span>
                </button>
              )}
            </div>
          </div>

          {/* 1. Who Paid Upfront? */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-gray-800 dark:text-white uppercase tracking-wider text-[11px]">
                1. Paid By
              </span>
              <div className="flex items-center gap-1 bg-white dark:bg-slate-700 p-0.5 rounded-lg border border-gray-200 dark:border-slate-600">
                <button
                  type="button"
                  onClick={() => setExpenseForm(prev => ({ ...prev, payer_mode: 'single' }))}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold ${
                    expenseForm.payer_mode === 'single' ? 'bg-blue-600 text-white' : 'text-gray-500'
                  }`}
                >
                  Single Payer
                </button>
                <button
                  type="button"
                  onClick={() => setExpenseForm(prev => ({ ...prev, payer_mode: 'multiple' }))}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold ${
                    expenseForm.payer_mode === 'multiple' ? 'bg-blue-600 text-white' : 'text-gray-500'
                  }`}
                >
                  Multiple Payers
                </button>
              </div>
            </div>

            {expenseForm.payer_mode === 'single' ? (
              <select
                value={expenseForm.paid_by_id}
                onChange={(e) => setExpenseForm(prev => ({ ...prev, paid_by_id: e.target.value }))}
                className="input-field text-xs font-semibold"
              >
                {activeExpenseParticipants.map(m => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {activeExpenseParticipants.map(m => (
                  <div key={m.id} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800">
                    <span className="font-semibold truncate">{m.name}</span>
                    <input
                      type="number"
                      placeholder="0"
                      value={expenseForm.paid_by?.[m.id] || ''}
                      onChange={(e) => {
                        const val = e.target.value
                        setExpenseForm(prev => ({
                          ...prev,
                          paid_by: { ...prev.paid_by, [m.id]: val },
                        }))
                      }}
                      className="input-field text-xs py-1 px-2 text-right font-bold w-24"
                      step="any"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2. Split Strategy */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-gray-800 dark:text-white uppercase tracking-wider text-[11px]">
                2. Split Strategy
              </span>
              <div className="flex items-center gap-1 bg-white dark:bg-slate-700 p-0.5 rounded-lg border border-gray-200 dark:border-slate-600 flex-wrap">
                {[
                  { id: 'equal', label: 'Equal', icon: Scale },
                  { id: 'exact', label: 'Exact ₹', icon: DollarSign },
                  { id: 'percent', label: 'Percent %', icon: Percent },
                  { id: 'shares', label: 'Shares', icon: Sliders },
                ].map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setExpenseForm(prev => ({ ...prev, split_type: id }))}
                    className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 ${
                      expenseForm.split_type === id ? 'bg-blue-600 text-white' : 'text-gray-500'
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Member Participation Checkboxes */}
            <div className="space-y-1.5 pt-1">
              {activeExpenseParticipants.map(m => {
                const isSelected = expenseForm.selected_members.includes(m.id)
                return (
                  <div
                    key={m.id}
                    className={`p-2 rounded-xl border flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-white dark:bg-slate-900 border-blue-200 dark:border-blue-900 shadow-2xs'
                        : 'bg-gray-100/60 dark:bg-slate-800/40 border-gray-200 dark:border-slate-800 opacity-60'
                    }`}
                  >
                    <label className="flex items-center gap-2 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={(e) => {
                          const checked = e.target.checked
                          setExpenseForm(prev => ({
                            ...prev,
                            selected_members: checked
                              ? [...prev.selected_members, m.id]
                              : prev.selected_members.filter(id => id !== m.id),
                          }))
                        }}
                        className="rounded text-blue-600 focus:ring-blue-500 h-4 w-4"
                      />
                      <span className="font-semibold text-xs text-gray-900 dark:text-white">{m.name}</span>
                    </label>

                    {isSelected && (
                      <div className="flex items-center gap-1.5">
                        {expenseForm.split_type === 'exact' && (
                          <input
                            type="number"
                            placeholder="0"
                            value={expenseForm.exact_shares?.[m.id] || ''}
                            onChange={(e) => {
                              const val = e.target.value
                              setExpenseForm(prev => ({
                                ...prev,
                                exact_shares: { ...prev.exact_shares, [m.id]: val },
                              }))
                            }}
                            className="input-field text-xs py-1 px-2 text-right font-bold w-24 text-emerald-600"
                            step="any"
                          />
                        )}

                        {expenseForm.split_type === 'percent' && (
                          <div className="flex items-center gap-1 w-20">
                            <input
                              type="number"
                              placeholder="0"
                              value={expenseForm.percent_shares?.[m.id] || ''}
                              onChange={(e) => {
                                const val = e.target.value
                                setExpenseForm(prev => ({
                                  ...prev,
                                  percent_shares: { ...prev.percent_shares, [m.id]: val },
                                }))
                              }}
                              className="input-field text-xs py-1 px-2 text-right font-bold"
                              step="any"
                            />
                            <span className="text-gray-400 font-bold">%</span>
                          </div>
                        )}

                        {expenseForm.split_type === 'shares' && (
                          <input
                            type="number"
                            placeholder="1"
                            value={expenseForm.ratio_shares?.[m.id] || ''}
                            onChange={(e) => {
                              const val = e.target.value
                              setExpenseForm(prev => ({
                                ...prev,
                                ratio_shares: { ...prev.ratio_shares, [m.id]: val },
                              }))
                            }}
                            className="input-field text-xs py-1 px-2 text-right font-bold w-16"
                            step="any"
                          />
                        )}

                        <span className="text-[11px] font-bold min-w-16 text-right">
                          {formatCurrency(calculatedSplitShares.shares?.[m.id] || 0)}
                        </span>
                      </div>
                    )}
                  </div>
                )
              })}

              {/* Quick Add Other Friends to Group Split */}
              {expenseForm.split_target_type === 'group' && friends.filter(f => !activeExpenseParticipants.some(m => m.id === f.id)).length > 0 && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-700/60">
                  <span className="text-[10px] font-bold text-gray-500 dark:text-slate-400 block mb-1.5">
                    + Include other friends from your account into this split:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {friends.filter(f => !activeExpenseParticipants.some(m => m.id === f.id)).map(f => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          const newMember = { id: f.id, name: f.name, phone: f.phone || '', isOwner: false }
                          const currentGid = expenseForm.group_id || activeGroup?.id
                          const updated = groups.map(g => g.id === currentGid ? { ...g, members: [...(g.members || []), newMember] } : g)
                          saveGroups(updated)
                          lastLocalEditRef.current = Date.now()
                          setExpenseForm(prev => ({
                            ...prev,
                            selected_members: [...prev.selected_members, f.id],
                          }))
                        }}
                        className="text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 rounded-lg px-2.5 py-1 flex items-center gap-1 hover:bg-emerald-100 dark:hover:bg-emerald-900 transition-colors"
                      >
                        <Plus className="h-3 w-3" />
                        <span>{f.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className={`p-2.5 rounded-xl text-xs flex items-center justify-between ${
              calculatedSplitShares.isValid
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border border-rose-200'
            }`}>
              <span>{calculatedSplitShares.message}</span>
              {calculatedSplitShares.isValid && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setShowExpenseModal(false)
                setEditExpenseTarget(null)
              }}
              className="btn-secondary text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!calculatedSplitShares.isValid}
              className="btn-primary text-xs bg-[#ff652f] hover:bg-[#e8531f] border-none font-bold"
            >
              {editExpenseTarget ? 'Save Changes' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>

      {/* --- AI RECEIPT SCANNER MODAL --- */}
      <Suspense fallback={null}>{showAiScannerModal && <ReceiptScannerModal
        isOpen={showAiScannerModal}
        onClose={() => setShowAiScannerModal(false)}
        onApplyExtracted={handleApplyAiScan}
      />}</Suspense>

      {/* --- BILL RECEIPT FULL HIGH-RES PREVIEW MODAL --- */}
      <Suspense fallback={null}>{Boolean(previewReceiptUrl) && <ReceiptPreviewModal
        isOpen={Boolean(previewReceiptUrl)}
        onClose={() => setPreviewReceiptUrl('')}
        receiptUrl={previewReceiptUrl}
        title="Attached Bill / Invoice"
      />}</Suspense>

      {/* --- SETTLE UP MODAL --- */}
      <Modal
        isOpen={showSettleModal}
        onClose={() => setShowSettleModal(false)}
        title="Settle Up Debt"
      >
        <form onSubmit={handleSettleUp} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Payer (Who paid?)</label>
              <select
                value={settleForm.from_id}
                onChange={(e) => setSettleForm(prev => ({ ...prev, from_id: e.target.value }))}
                className="input-field text-xs font-semibold"
                required
              >
                <option value="">Select Payer</option>
                {Array.from(new Map([
                  ['m-1', { id: 'm-1', name: 'You (Owner)' }],
                  ...((activeGroup?.members || []).map(m => [m.id, m])),
                  ...friends.map(f => [f.id, f]),
                ]).values()).map(m => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="label">Receiver (Paid to?)</label>
              <select
                value={settleForm.to_id}
                onChange={(e) => setSettleForm(prev => ({ ...prev, to_id: e.target.value }))}
                className="input-field text-xs font-semibold"
                required
              >
                <option value="">Select Receiver</option>
                {Array.from(new Map([
                  ['m-1', { id: 'm-1', name: 'You (Owner)' }],
                  ...((activeGroup?.members || []).map(m => [m.id, m])),
                  ...friends.map(f => [f.id, f]),
                ]).values()).map(m => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label">Amount (₹) *</label>
            <input
              type="number"
              placeholder="0.00"
              value={settleForm.amount}
              onChange={(e) => setSettleForm(prev => ({ ...prev, amount: e.target.value }))}
              className="input-field text-xs font-bold text-emerald-600"
              required
              step="any"
            />
          </div>

          <div>
            <label className="label">Payment Notes (Optional)</label>
            <input
              type="text"
              placeholder="e.g. Paid via Google Pay / PhonePe UPI"
              value={settleForm.notes}
              onChange={(e) => setSettleForm(prev => ({ ...prev, notes: e.target.value }))}
              className="input-field text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowSettleModal(false)} className="btn-secondary text-xs">Cancel</button>
            <button type="submit" className="btn-primary text-xs bg-[#5bc5a7] hover:bg-[#48b294] border-none font-bold">
              Record Payment
            </button>
          </div>
        </form>
      </Modal>

      {/* --- CREATE / EDIT GROUP MODAL --- */}
      <Modal
        isOpen={showGroupModal}
        onClose={() => setShowGroupModal(false)}
        title={editGroupTarget ? 'Edit Group' : 'Create New Group'}
      >
        <form onSubmit={handleSaveGroup} className="space-y-4 text-xs">
          <div className="grid grid-cols-4 gap-2">
            <div className="col-span-1">
              <label className="label">Icon</label>
              <input
                type="text"
                value={groupForm.icon}
                onChange={(e) => setGroupForm(prev => ({ ...prev, icon: e.target.value }))}
                className="input-field text-center text-lg"
              />
            </div>
            <div className="col-span-3">
              <label className="label">Group Name *</label>
              <input
                type="text"
                placeholder="e.g. 🏖️ Manali Trip, 🏠 Flat 301"
                value={groupForm.name}
                onChange={(e) => setGroupForm(prev => ({ ...prev, name: e.target.value }))}
                className="input-field text-xs font-semibold"
                required
              />
            </div>
          </div>

          <div>
            <label className="label">Description (Optional)</label>
            <input
              type="text"
              placeholder="e.g. Hotel, food, fuel and tickets"
              value={groupForm.description}
              onChange={(e) => setGroupForm(prev => ({ ...prev, description: e.target.value }))}
              className="input-field text-xs"
            />
          </div>

          <div>
            <label className="label">Group Members ({friends.length + 1})</label>
            <div className="max-h-36 overflow-y-auto space-y-1 p-2 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700">
              <div className="text-xs font-bold text-gray-700 dark:text-slate-300 flex items-center gap-1.5 p-1">
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                <span>You (Owner)</span>
              </div>
              {friends.map(f => (
                <div key={f.id} className="text-xs font-semibold text-gray-700 dark:text-slate-300 flex items-center gap-1.5 p-1">
                  <Check className="h-3.5 w-3.5 text-blue-600" />
                  <span>{f.name}</span>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-gray-400 mt-1">
              All friends in your account are automatically available to split expenses in this group.
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowGroupModal(false)} className="btn-secondary text-xs">Cancel</button>
            <button type="submit" className="btn-primary text-xs">{editGroupTarget ? 'Save Changes' : 'Create Group'}</button>
          </div>
        </form>
      </Modal>

      {/* --- ADD / EDIT FRIEND MODAL --- */}
      <Modal
        isOpen={showFriendModal}
        onClose={() => {
          setShowFriendModal(false)
          setEditFriendTarget(null)
          setFriendForm({ name: '', phone: '', email: '' })
        }}
        title={editFriendTarget ? `Edit Friend: ${editFriendTarget.name}` : "Add a Friend to Splitwise"}
      >
        <form onSubmit={handleSaveFriend} className="space-y-4 text-xs">
          <div>
            <label className="label">Friend's Name *</label>
            <input
              type="text"
              placeholder="e.g. Priya Sharma"
              value={friendForm.name}
              onChange={(e) => setFriendForm(prev => ({ ...prev, name: e.target.value }))}
              className="input-field text-xs font-semibold"
              required
            />
          </div>

          <div>
            <label className="label">Phone Number (Optional for WhatsApp)</label>
            <input
              type="tel"
              placeholder="e.g. 9876543210"
              value={friendForm.phone}
              onChange={(e) => setFriendForm(prev => ({ ...prev, phone: e.target.value }))}
              className="input-field text-xs"
            />
          </div>

          <div>
            <label className="label">Email Address (Optional)</label>
            <input
              type="email"
              placeholder="e.g. priya@example.com"
              value={friendForm.email}
              onChange={(e) => setFriendForm(prev => ({ ...prev, email: e.target.value }))}
              className="input-field text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setShowFriendModal(false)
                setEditFriendTarget(null)
                setFriendForm({ name: '', phone: '', email: '' })
              }}
              className="btn-secondary text-xs"
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary text-xs font-bold">
              {editFriendTarget ? 'Save Changes' : 'Add Friend'}
            </button>
          </div>
        </form>
      </Modal>

      {/* --- ADD MEMBER TO ACTIVE GROUP MODAL --- */}
      <Modal
        isOpen={showAddMemberModal}
        onClose={() => setShowAddMemberModal(false)}
        title={`Add Member to ${activeGroup?.name || 'Group'}`}
      >
        <div className="space-y-4 text-xs">
          <p className="text-gray-500 dark:text-slate-400">
            Select a friend from your list to add into <strong>{activeGroup?.name}</strong>:
          </p>

          <div className="space-y-1.5 max-h-60 overflow-y-auto">
            {friends.filter(f => !(activeGroup?.members || []).some(m => m.id === f.id)).length === 0 ? (
              <div className="py-6 text-center space-y-2">
                <p className="text-xs text-gray-400">All your friends are already in this group!</p>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddMemberModal(false)
                    setFriendForm({ name: '', phone: '', email: '' })
                    setShowFriendModal(true)
                  }}
                  className="btn-primary text-xs mx-auto flex items-center gap-1"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add New Friend to Splitwise</span>
                </button>
              </div>
            ) : (
              friends.filter(f => !(activeGroup?.members || []).some(m => m.id === f.id)).map(f => (
                <div key={f.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-2.5">
                    <div className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-[11px] font-bold ${f.avatarBg || 'bg-emerald-600'}`}>
                      {f.name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <span className="font-bold text-gray-900 dark:text-white block">{f.name}</span>
                      {f.phone && <span className="text-[10px] text-gray-400">{f.phone}</span>}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const newMember = { id: f.id, name: f.name, phone: f.phone || '', isOwner: false }
                      const updated = groups.map(g => g.id === activeGroup.id ? { ...g, members: [...(g.members || []), newMember] } : g)
                      saveGroups(updated)
                      lastLocalEditRef.current = Date.now()
                      if (activeGroup?.share_token) {
                        updateSharedTripData(activeGroup.share_token, {
                          members: [...(activeGroup.members || []), newMember],
                        })
                      }
                      setShowAddMemberModal(false)
                      flash(`Added ${f.name} to ${activeGroup.name}!`)
                    }}
                    className="btn-primary text-xs py-1 px-3 flex items-center gap-1"
                  >
                    <Plus className="h-3 w-3" /> Add
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="flex justify-end pt-2 border-t border-gray-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowAddMemberModal(false)}
              className="btn-secondary text-xs"
            >
              Close
            </button>
          </div>
        </div>
      </Modal>

      {/* --- EDIT GROUP MEMBER MODAL --- */}
      <Modal
        isOpen={showEditGroupMemberModal}
        onClose={() => {
          setShowEditGroupMemberModal(false)
          setEditingGroupMember(null)
        }}
        title="Edit Group Member Name"
      >
        <form onSubmit={handleSaveGroupMemberEdit} className="space-y-4 text-xs">
          <div>
            <label className="label">Member Name *</label>
            <input
              type="text"
              placeholder="e.g. Aarav Kumar"
              value={editingGroupMember?.name || ''}
              onChange={(e) => setEditingGroupMember(prev => ({ ...prev, name: e.target.value }))}
              className="input-field text-xs font-semibold"
              required
            />
          </div>

          <div>
            <label className="label">Phone Number (Optional for WhatsApp reminders)</label>
            <input
              type="tel"
              placeholder="e.g. 9876543210"
              value={editingGroupMember?.phone || ''}
              onChange={(e) => setEditingGroupMember(prev => ({ ...prev, phone: e.target.value }))}
              className="input-field text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setShowEditGroupMemberModal(false)
                setEditingGroupMember(null)
              }}
              className="btn-secondary text-xs"
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary text-xs font-bold bg-emerald-600 hover:bg-emerald-700">
              Save Member
            </button>
          </div>
        </form>
      </Modal>

      {/* --- STATEMENT & PRINTABLE SUMMARY MODAL (PDF LAYOUT) --- */}
      <Suspense fallback={null}>{showPrintableSummaryModal && <SplitwisePrintableSummaryModal
        isOpen={showPrintableSummaryModal || showStatementModal}
        onClose={() => {
          setShowPrintableSummaryModal(false)
          setShowStatementModal(false)
        }}
        group={activeGroup}
      />}</Suspense>

      {/* --- CONFIRM DIALOGS --- */}
      <ConfirmDialog
        isOpen={Boolean(deleteGroupTarget)}
        title="Delete Group?"
        message={`Are you sure you want to delete "${deleteGroupTarget?.name}"?`}
        confirmText="Delete Group"
        confirmVariant="danger"
        onConfirm={handleDeleteGroup}
        onCancel={() => setDeleteGroupTarget(null)}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteFriendTarget)}
        title="Delete Friend?"
        message={`Remove "${deleteFriendTarget?.name}" from your Splitwise friends list? Historical expense records will be preserved.`}
        confirmText="Delete Friend"
        confirmVariant="danger"
        onConfirm={handleDeleteFriend}
        onCancel={() => setDeleteFriendTarget(null)}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteExpenseTarget)}
        title="Delete Expense?"
        message={`Remove "${deleteExpenseTarget?.title}" from group expenses?`}
        confirmText="Delete"
        confirmVariant="danger"
        onConfirm={handleDeleteExpense}
        onCancel={() => setDeleteExpenseTarget(null)}
      />

      {/* --- SHARE TRIP / GROUP MODAL --- */}
      <Suspense fallback={null}>{showShareModal && <ShareTripModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        group={activeShareGroup || activeGroup}
        onUpdateBudget={async (newBudget) => {
          if (activeGroup) {
            const updated = groups.map(g => g.id === activeGroup.id ? { ...g, budget: newBudget } : g)
            saveGroups(updated)
            await publishOrSyncSharedGroup({ ...activeGroup, budget: newBudget }, user?.id)
            flash(`Trip budget set to ${formatCurrency(newBudget)}!`)
          }
        }}
        onTokenRotated={async (rotatedGroup, previousToken) => {
          const targetId = rotatedGroup?.id || (activeShareGroup || activeGroup)?.id
          const updated = groups.map(g =>
            (g.id === targetId || (previousToken && g.share_token === previousToken))
              ? { ...g, share_token: rotatedGroup.share_token }
              : g
          )
          saveGroups(updated)
          setActiveShareGroup(prev =>
            prev && (prev.id === targetId || (previousToken && prev.share_token === previousToken))
              ? { ...prev, share_token: rotatedGroup.share_token }
              : prev
          )
          flash('Share link rotated! Previous link is now revoked.')
        }}
      />}</Suspense>
    </>
  )
}
