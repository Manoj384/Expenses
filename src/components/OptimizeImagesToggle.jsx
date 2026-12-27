import { useState, useEffect } from 'react'
import { IMAGE_OPTIMIZE_PREF_KEY, getOptimizeImagesPref, setOptimizeImagesPref } from '../utils/imageOptimizer'

/**
 * Shared optional toggle synced across Notes & Files, Loan Notes, Loan Expenses,
 * and Loan Documents via localStorage (`ft_optimize_images_before_upload`).
 * Defaults to OFF so RAW originals are preserved unless the user opts in.
 */
export default function OptimizeImagesToggle({ className = '' }) {
  const [enabled, setEnabled] = useState(() => getOptimizeImagesPref())

  useEffect(() => {
    const sync = (e) => {
      if (!e?.key || e.key === IMAGE_OPTIMIZE_PREF_KEY) {
        setEnabled(getOptimizeImagesPref())
      }
    }
    window.addEventListener('storage', sync)
    window.addEventListener('ft-optimize-images-changed', sync)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener('ft-optimize-images-changed', sync)
    }
  }, [])

  const handleToggle = (e) => {
    const next = e.target.checked
    setEnabled(next)
    setOptimizeImagesPref(next)
    window.dispatchEvent(new Event('ft-optimize-images-changed'))
  }

  return (
    <label
      data-testid="optimize-images-toggle-label"
      className={`inline-flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer select-none ${className}`}
    >
      <input
        type="checkbox"
        data-testid="optimize-images-toggle"
        checked={enabled}
        onChange={handleToggle}
        className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
      />
      <span>
        <strong className="font-semibold text-slate-800 dark:text-slate-100">
          Optimize images before upload
        </strong>{' '}
        <span className="text-slate-500 dark:text-slate-400">
          (max 1600px, ~80% WebP/JPEG · PDFs &amp; Office docs stay original)
        </span>
      </span>
    </label>
  )
}
