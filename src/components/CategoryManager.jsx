import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { DEFAULT_CATEGORIES } from '../utils/defaultData'
import {
  Plus,
  Pencil,
  Trash2,
  ChevronDown,
  ChevronRight,
  Sparkles,
  Search,
  GitMerge,
} from 'lucide-react'
import LoadingSpinner from './LoadingSpinner'
import ConfirmDialog from './ConfirmDialog'

const CATEGORY_TYPES = ['expense', 'income', 'sip', 'debt']

const QUICK_SUGGESTIONS = [
  { name: 'Pet Care & Vet', type: 'expense' },
  { name: 'Childcare & School Fees', type: 'expense' },
  { name: 'EV Charging', type: 'expense' },
  { name: 'Home Services (Urban Company)', type: 'expense' },
  { name: 'Dental & Optical Care', type: 'expense' },
  { name: 'AI & Cloud Software (SaaS)', type: 'expense' },
  { name: 'Side Hustle / Tuition', type: 'income' },
  { name: 'Mid Cap Fund', type: 'sip' },
  { name: 'Sovereign Gold Bond / Gold SIP', type: 'sip' },
  { name: 'Credit Card Outstanding', type: 'debt' },
]

export default function CategoryManager() {
  const { user } = useAuth()
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')

  const [newCat, setNewCat] = useState({ name: '', type: 'expense' })
  const [editCat, setEditCat] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [expanded, setExpanded] = useState({ expense: true, income: true, sip: true, debt: true })

  const fetchCategories = useCallback(async () => {
    if (!user) return
    setLoading(true)
    const { data } = await supabase
      .from('categories')
      .select('*')
      .eq('user_id', user.id)
      .order('type')
      .order('name')
    setCategories(data || [])
    setLoading(false)
  }, [user])

  useEffect(() => {
    fetchCategories()
  }, [fetchCategories])

  const flash = (msg) => {
    setSuccess(msg)
    setTimeout(() => setSuccess(''), 3500)
  }

  const addSingleCategory = async (name, type) => {
    if (!user) return
    const cleanName = name.trim()
    if (!cleanName) {
      setError('Category name is required.')
      return
    }

    const exists = categories.some(
      (c) => c.type === type && c.name.trim().toLowerCase() === cleanName.toLowerCase()
    )
    if (exists) {
      setError(`"${cleanName}" already exists under ${type}.`)
      return
    }

    setError('')
    setSaving(true)
    try {
      const { error: insErr } = await supabase.from('categories').insert({
        user_id: user.id,
        name: cleanName,
        type,
      })
      if (insErr) {
        if (insErr.code === '23505') setError('This category already exists.')
        else throw insErr
      } else {
        setNewCat((prev) => ({ ...prev, name: '' }))
        flash(`Added "${cleanName}" (${type}).`)
        await fetchCategories()
      }
    } catch {
      setError('Unable to add category.')
    } finally {
      setSaving(false)
    }
  }

  const handleAddCategory = async (e) => {
    e.preventDefault()
    await addSingleCategory(newCat.name, newCat.type)
  }

  const handleRename = async (e) => {
    e.preventDefault()
    if (!user || !editCat?.name.trim()) return
    setSaving(true)
    setError('')
    try {
      const { error: updErr } = await supabase
        .from('categories')
        .update({ name: editCat.name.trim() })
        .eq('id', editCat.id)
        .eq('user_id', user.id)
      if (updErr) throw updErr
      setEditCat(null)
      flash('Category renamed.')
      await fetchCategories()
    } catch {
      setError('Unable to rename category.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!user || !deleteTarget) return
    setDeleting(true)
    try {
      const { error: delErr } = await supabase
        .from('categories')
        .delete()
        .eq('id', deleteTarget.id)
        .eq('user_id', user.id)
      if (delErr) throw delErr
      setDeleteTarget(null)
      flash('Category deleted. Existing transactions remain intact.')
      await fetchCategories()
    } catch {
      setError('Unable to delete category.')
    } finally {
      setDeleting(false)
    }
  }

  const handleAddComprehensiveDefaults = async () => {
    if (!user) return
    setSaving(true)
    setError('')
    try {
      const existingKeys = new Set(
        categories.map((c) => `${c.type}::${c.name.trim().toLowerCase()}`)
      )
      const rows = []
      CATEGORY_TYPES.forEach((type) => {
        const list = DEFAULT_CATEGORIES[type] || []
        list.forEach((item) => {
          const key = `${type}::${item.name.trim().toLowerCase()}`
          if (!existingKeys.has(key)) {
            rows.push({
              user_id: user.id,
              name: item.name,
              type,
            })
            existingKeys.add(key)
          }
        })
      })

      if (rows.length === 0) {
        flash('All default categories are already loaded!')
        setSaving(false)
        return
      }

      const { error: upErr } = await supabase.from('categories').upsert(rows, {
        onConflict: 'user_id,name,type',
        ignoreDuplicates: true,
      })
      if (upErr) throw upErr
      flash(`Added ${rows.length} new categories across Expense, Income, SIP, and Debt!`)
      await fetchCategories()
    } catch {
      setError('Unable to load default categories.')
    } finally {
      setSaving(false)
    }
  }

  // Merge duplicate category entries (case-insensitive within same type) and reassign transactions cleanly
  const handleMergeDuplicates = async () => {
    if (!user) return
    setSaving(true)
    setError('')
    try {
      const canonicalMap = new Map()
      const duplicates = []

      for (const cat of categories) {
        const key = `${cat.type}::${cat.name.trim().toLowerCase()}`
        if (!canonicalMap.has(key)) {
          canonicalMap.set(key, cat)
        } else {
          duplicates.push({ dup: cat, canonical: canonicalMap.get(key) })
        }
      }

      if (duplicates.length === 0) {
        flash('No duplicate categories found.')
        setSaving(false)
        return
      }

      for (const { dup, canonical } of duplicates) {
        await supabase
          .from('transactions')
          .update({ category_id: canonical.id })
          .eq('category_id', dup.id)
          .eq('user_id', user.id)

        await supabase
          .from('budgets')
          .update({ category_id: canonical.id })
          .eq('category_id', dup.id)
          .eq('user_id', user.id)

        await supabase
          .from('categories')
          .delete()
          .eq('id', dup.id)
          .eq('user_id', user.id)
      }

      flash(`Merged ${duplicates.length} duplicate categor${duplicates.length === 1 ? 'y' : 'ies'} safely!`)
      await fetchCategories()
    } catch {
      setError('Unable to merge duplicate categories.')
    } finally {
      setSaving(false)
    }
  }

  const visibleTypes = typeFilter === 'all' ? CATEGORY_TYPES : [typeFilter]

  const filteredCategories = categories.filter((c) =>
    c.name.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const grouped = visibleTypes.reduce((acc, type) => {
    acc[type] = filteredCategories.filter((c) => c.type === type)
    return acc
  }, {})

  // Compute remaining quick suggestions not yet present in user's list
  const availableQuickChips = QUICK_SUGGESTIONS.filter(
    (s) => !categories.some((c) => c.type === s.type && c.name.trim().toLowerCase() === s.name.toLowerCase())
  )

  // Check if any duplicates exist
  const duplicateCount = (() => {
    const seen = new Set()
    let count = 0
    for (const c of categories) {
      const k = `${c.type}::${c.name.trim().toLowerCase()}`
      if (seen.has(k)) count++
      else seen.add(k)
    }
    return count
  })()

  if (loading) return <LoadingSpinner text="Loading categories..." />

  return (
    <div className="space-y-5">
      {/* Action Toolbar */}
      <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/80 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <span className="font-semibold text-slate-700 dark:text-slate-200">
          {categories.length} Active Categories
        </span>

        <div className="flex items-center gap-2 flex-wrap">
          {duplicateCount > 0 && (
            <button
              type="button"
              onClick={handleMergeDuplicates}
              disabled={saving}
              className="px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 dark:hover:bg-amber-900 text-amber-800 dark:text-amber-300 font-semibold flex items-center gap-1 transition-colors"
            >
              <GitMerge className="h-3.5 w-3.5" /> Merge {duplicateCount} Duplicate{duplicateCount === 1 ? '' : 's'}
            </button>
          )}
          <button
            type="button"
            onClick={handleAddComprehensiveDefaults}
            disabled={saving}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center gap-1.5 transition-colors shadow-2xs"
          >
            <Sparkles className="h-3.5 w-3.5" /> Load 90+ Comprehensive Categories
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs px-4 py-2.5 rounded-xl font-medium">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs px-4 py-2.5 rounded-xl font-medium">
          {success}
        </div>
      )}

      {/* Add Custom Category Form */}
      <form onSubmit={handleAddCategory} className="space-y-3 p-4 bg-slate-50/70 dark:bg-slate-800/40 rounded-xl border border-slate-200/80 dark:border-slate-700/80">
        <h4 className="font-bold text-xs text-slate-700 dark:text-slate-300 uppercase tracking-wide">
          Add Custom Category
        </h4>
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={newCat.type}
            onChange={(e) => setNewCat((prev) => ({ ...prev, type: e.target.value }))}
            className="input-field sm:w-36 text-sm"
            aria-label="Category type"
          >
            {CATEGORY_TYPES.map((t) => (
              <option key={t} value={t} className="capitalize">
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </option>
            ))}
          </select>
          <input
            type="text"
            className="input-field flex-1 text-sm"
            placeholder="e.g. Pet Care, EV Charging, Childcare, Mid Cap Fund"
            value={newCat.name}
            onChange={(e) => setNewCat((prev) => ({ ...prev, name: e.target.value }))}
            maxLength={60}
          />
          <button type="submit" className="btn-primary flex items-center justify-center gap-1.5 whitespace-nowrap text-xs py-2 px-4" disabled={saving}>
            <Plus className="h-4 w-4" /> Add Category
          </button>
        </div>

        {/* One-Click Quick Add Options */}
        {availableQuickChips.length > 0 && (
          <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
              Quick-Add Popular Options:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {availableQuickChips.slice(0, 8).map((chip) => (
                <button
                  key={`${chip.type}-${chip.name}`}
                  type="button"
                  disabled={saving}
                  onClick={() => addSingleCategory(chip.name, chip.type)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                >
                  <Plus className="h-3 w-3" /> {chip.name}
                  <span className="text-[9px] uppercase text-slate-400 ml-0.5">{chip.type}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </form>

      {/* Search & Type Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
        <div className="relative flex-1">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            className="input-field pl-9 text-sm"
            placeholder="Search categories..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200/70 dark:border-slate-700">
          {['all', ...CATEGORY_TYPES].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize transition-colors ${
                typeFilter === t
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Category Groups */}
      <div className="space-y-4">
        {visibleTypes.map((type) => {
          const items = grouped[type] || []
          return (
            <div key={type} className="border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setExpanded((prev) => ({ ...prev, [type]: !prev[type] }))}
                className="flex items-center justify-between w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200/70 dark:border-slate-800 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors text-left font-semibold text-sm text-slate-800 dark:text-slate-100 capitalize"
              >
                <div className="flex items-center gap-2">
                  {expanded[type] ? <ChevronDown className="h-4 w-4 text-slate-500" /> : <ChevronRight className="h-4 w-4 text-slate-500" />}
                  <span>{type} Categories</span>
                </div>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-200/70 dark:bg-slate-700 px-2 py-0.5 rounded-full tabular-nums">
                  {items.length}
                </span>
              </button>

              {expanded[type] && (
                <div className="p-2.5 divide-y divide-slate-100 dark:divide-slate-800/70 max-h-64 overflow-y-auto bg-white dark:bg-slate-900">
                  {items.length === 0 ? (
                    <p className="text-xs text-slate-600 dark:text-slate-400 py-2 px-2">No categories found. Click &ldquo;Load 90+ Comprehensive Categories&rdquo; above.</p>
                  ) : (
                    items.map((cat) => (
                      <div key={cat.id} className="flex items-center justify-between py-1.5 px-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg transition-colors">
                        {editCat?.id === cat.id ? (
                          <form onSubmit={handleRename} className="flex gap-2 flex-1 items-center">
                            <input
                              autoFocus
                              className="input-field flex-1 py-1 text-sm"
                              value={editCat.name}
                              onChange={(e) => setEditCat((prev) => ({ ...prev, name: e.target.value }))}
                              maxLength={60}
                            />
                            <button type="submit" className="btn-primary text-xs py-1 px-3" disabled={saving}>Save</button>
                            <button type="button" className="btn-secondary text-xs py-1 px-3" onClick={() => setEditCat(null)}>Cancel</button>
                          </form>
                        ) : (
                          <>
                            <span className="text-sm text-slate-700 dark:text-slate-200">{cat.name}</span>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => setEditCat(cat)}
                                className="p-1 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                                aria-label={`Rename ${cat.name}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => setDeleteTarget(cat)}
                                className="p-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                                aria-label={`Delete ${cat.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <ConfirmDialog
        isOpen={!!deleteTarget}
        title="Delete Category"
        message={`Delete "${deleteTarget?.name}"? Existing transactions will lose this category reference but will not be deleted.`}
        confirmText="Delete"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
