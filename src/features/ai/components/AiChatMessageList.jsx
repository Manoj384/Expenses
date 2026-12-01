import { Bot } from 'lucide-react'
import TransactionConfirmationCard from '../../../components/TransactionConfirmationCard'
import { formatCurrency } from '../../../utils/formatCurrency'

export default function AiChatMessageList({
  chatHistory,
  loading,
  savingProposalId,
  onConfirmProposal,
  onDismissProposal,
  messagesEndRef,
}) {
  return (
    <div className="flex-1 p-3.5 space-y-3.5 overflow-y-auto bg-gray-50/50 dark:bg-slate-950/50 text-xs">
      {chatHistory.map((msg) => (
        <div
          key={msg.id}
          className={`flex gap-2.5 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
        >
          {msg.sender === 'ai' && (
            <div className="h-7 w-7 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white flex-shrink-0 shadow-xs mt-0.5">
              <Bot className="h-4 w-4" />
            </div>
          )}

          <div
            className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 leading-relaxed shadow-xs ${
              msg.sender === 'user'
                ? 'bg-blue-600 text-white rounded-tr-xs'
                : 'bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 border border-gray-100 dark:border-slate-700/80 rounded-tl-xs'
            }`}
          >
            <div className="space-y-1.5 whitespace-pre-wrap">
              {msg.text.split('\n').map((line, idx) => {
                if (!line.trim()) return <div key={idx} className="h-1" />
                const parts = line.split(/(\*\*[^*]+\*\*)/g)
                return (
                  <p key={idx} className="leading-relaxed">
                    {parts.map((part, partIndex) =>
                      part.startsWith('**') && part.endsWith('**')
                        ? <strong key={partIndex}>{part.slice(2, -2)}</strong>
                        : <span key={partIndex}>{part}</span>
                    )}
                  </p>
                )
              })}
            </div>

            {msg.proposal && !msg.proposalConfirmed && !msg.proposalDismissed && (
              <TransactionConfirmationCard
                proposal={msg.proposal}
                onConfirm={(data, actionType) => onConfirmProposal(msg.id, data, actionType)}
                onCancel={() => onDismissProposal(msg.id)}
                loading={savingProposalId === msg.id}
              />
            )}

            {msg.proposalDismissed && (
              <div className="mt-2 text-[11px] text-slate-400 italic">
                Draft cancelled — nothing was saved to database.
              </div>
            )}

            {msg.isAction && msg.transaction && (
              <div className="mt-2.5 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between">
                <div>
                  <div className="font-bold text-[11px] text-emerald-900 dark:text-emerald-200">
                    {msg.transaction.description}
                  </div>
                  <div className="text-[10px] text-emerald-700 dark:text-emerald-300">
                    {formatCurrency(msg.transaction.amount)} • {msg.transaction.category}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-600 text-white">
                  Confirmed &amp; Saved
                </span>
              </div>
            )}

            <div
              className={`text-[9px] mt-1 text-right ${
                msg.sender === 'user' ? 'text-blue-100' : 'text-gray-600 dark:text-slate-400'
              }`}
            >
              {msg.timestamp}
            </div>
          </div>
        </div>
      ))}

      {loading && (
        <div className="flex items-center gap-2 text-gray-500 dark:text-slate-400 text-xs pl-9">
          <div className="flex gap-1">
            <span className="h-2 w-2 bg-blue-600 rounded-full animate-bounce"></span>
            <span className="h-2 w-2 bg-indigo-600 rounded-full animate-bounce [animation-delay:0.2s]"></span>
            <span className="h-2 w-2 bg-purple-600 rounded-full animate-bounce [animation-delay:0.4s]"></span>
          </div>
          <span>Analyzing finance data...</span>
        </div>
      )}

      <div ref={messagesEndRef} />
    </div>
  )
}
