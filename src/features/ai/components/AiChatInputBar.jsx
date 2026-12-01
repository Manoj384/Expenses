import { Mic, MicOff, Send } from 'lucide-react'

export default function AiChatInputBar({
  quickPrompts,
  inputMessage,
  setInputMessage,
  loading,
  isListening,
  onToggleMic,
  onSendMessage,
}) {
  return (
    <>
      <div className="px-3 py-1.5 bg-gray-100/80 dark:bg-slate-850 border-t border-gray-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-shrink-0">
        {quickPrompts.map((qp, i) => (
          <button
            key={i}
            onClick={() => onSendMessage(qp.prompt)}
            disabled={loading}
            className="whitespace-nowrap px-2.5 py-1 rounded-full text-[10px] font-medium bg-white dark:bg-slate-800 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-slate-700 border border-gray-200 dark:border-slate-700 text-gray-700 dark:text-slate-300 transition-colors shadow-2xs"
          >
            {qp.label}
          </button>
        ))}
      </div>

      <div className="p-3 bg-white dark:bg-slate-900 border-t border-gray-200 dark:border-slate-800 flex-shrink-0">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            onSendMessage()
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1">
            <input
              type="text"
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              placeholder="Ask a question or type 'Spent ₹350 on fuel'..."
              disabled={loading}
              className="w-full pl-3 pr-9 py-2 rounded-xl text-xs bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
            />

            <button
              type="button"
              onClick={onToggleMic}
              className={`absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg transition-colors ${
                isListening
                  ? 'bg-rose-500 text-white animate-pulse'
                  : 'text-gray-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400'
              }`}
              title={isListening ? 'Listening... click to stop' : 'Voice Dictate'}
              aria-label={isListening ? 'Stop voice dictation' : 'Start voice dictation'}
            >
              {isListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            </button>
          </div>

          <button
            type="submit"
            disabled={!inputMessage.trim() || loading}
            className="p-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white shadow-xs transition-colors"
            title="Send Message"
            aria-label="Send message"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </>
  )
}
