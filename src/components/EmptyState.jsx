import { Inbox } from 'lucide-react'

export default function EmptyState({
  icon: Icon = Inbox,
  title = 'Nothing here yet',
  description = '',
  message = '',
  action = null,
}) {
  const body = description || message
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <div className="bg-gray-100 dark:bg-slate-800 rounded-2xl p-4 mb-4 shadow-xs">
        <Icon className="h-8 w-8 text-gray-500 dark:text-slate-400" aria-hidden="true" />
      </div>
      <h3 className="text-base font-bold text-gray-900 dark:text-white mb-1">{title}</h3>
      {body && <p className="text-xs text-gray-600 dark:text-slate-400 max-w-sm">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
