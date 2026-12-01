import { Settings, AlertTriangle, RefreshCw, Terminal } from 'lucide-react'

export default function ConfigErrorScreen({ missingVars = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'] }) {
  const varsToShow = missingVars.length > 0 ? missingVars : ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-lg p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="p-3 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 shrink-0">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              App is not configured
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
              Required Supabase environment variables are missing, so the backend client could not initialize.
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
            <Settings className="h-3.5 w-3.5" /> Missing Environment Variables
          </p>
          <ul className="space-y-1.5">
            {varsToShow.map((varName) => (
              <li
                key={varName}
                className="font-mono text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-rose-700 dark:text-rose-300"
              >
                {varName}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 p-4 space-y-2 text-xs text-slate-700 dark:text-slate-300">
          <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Terminal className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" /> How to configure
          </p>
          <ol className="list-decimal list-inside space-y-1">
            <li>
              For local development, add <code className="font-mono font-semibold">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono font-semibold">VITE_SUPABASE_ANON_KEY</code> to your <code className="font-mono">.env</code> file and restart Vite.
            </li>
            <li>
              For production hosting (Render / Vercel / Netlify), set both variable names in your project Environment settings and redeploy.
            </li>
          </ol>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-primary text-xs px-4 py-2.5 inline-flex items-center gap-2"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Reload Application</span>
          </button>
        </div>
      </div>
    </div>
  )
}
