import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { supabase } from '../../../lib/supabaseClient'
import { useAuth } from '../../../context/AuthContext'
import { publishOrSyncSharedGroup, fetchSharedGroupByToken, updateSharedTripData } from '../api/sharedTripService'
import { computeNetBalances, simplifyDebts } from '../utils/splitwiseCalculations'
import { formatCurrency } from '../../../utils/formatCurrency'
import { today } from '../../../utils/dateUtils'
import { SUPPORTED_CURRENCIES, convertToInr } from '../../../utils/currencyConverter'
import { logger } from '../../../utils/logger.js'

const DEFAULT_MEMBERS = [
  { id: 'm-1', name: 'You (Owner)', email: 'you@example.com', phone: '', isOwner: true, avatarBg: 'bg-emerald-600' },
  { id: 'm-2', name: 'Rahul Sharma', email: 'rahul@example.com', phone: '9876543210', isOwner: false, avatarBg: 'bg-blue-600' },
  { id: 'm-3', name: 'Sneha Patel', email: 'sneha@example.com', phone: '9876543211', isOwner: false, avatarBg: 'bg-purple-600' },
  { id: 'm-4', name: 'Amit Kumar', email: 'amit@example.com', phone: '9876543212', isOwner: false, avatarBg: 'bg-amber-600' },
  { id: 'm-5', name: 'Karthik Rao', email: 'karthik@example.com', phone: '9123456780', isOwner: false, avatarBg: 'bg-indigo-600' },
  { id: 'm-6', name: 'Vikas Mishra', email: 'vikas@example.com', phone: '9123456781', isOwner: false, avatarBg: 'bg-rose-600' },
]

const DEFAULT_GROUPS = [
  {
    id: 'grp-seed-1',
    name: '🏖️ Goa Vacation Trip',
    description: 'Flights, Airbnb, beach dinners and scooter rentals',
    icon: '🏖️',
    members: [
      { id: 'm-1', name: 'You (Owner)', phone: '', isOwner: true },
      { id: 'm-2', name: 'Rahul Sharma', phone: '9876543210', isOwner: false },
      { id: 'm-3', name: 'Sneha Patel', phone: '9876543211', isOwner: false },
      { id: 'm-4', name: 'Amit Kumar', phone: '9876543212', isOwner: false },
    ],
    expenses: [
      {
        id: 'exp-1',
        title: 'Villa Stay & Airbnb Booking',
        amount: 24000,
        currency: 'INR',
        payer_mode: 'single',
        paid_by_id: 'm-1',
        date: '2026-09-20',
        split_type: 'equal',
        shares: { 'm-1': 6000, 'm-2': 6000, 'm-3': 6000, 'm-4': 6000 },
        receipt_url: '',
        notes: '3-night stay at Candolim beach villa',
      },
      {
        id: 'exp-2',
        title: 'Seafood Beach Shack Dinner',
        amount: 6800,
        currency: 'INR',
        payer_mode: 'multiple',
        paid_by: { 'm-1': 4000, 'm-2': 2800 },
        date: '2026-09-21',
        split_type: 'exact',
        shares: { 'm-1': 2000, 'm-2': 1800, 'm-3': 1500, 'm-4': 1500 },
        receipt_url: '',
        notes: 'Crab, prawns, drinks and dessert',
      },
      {
        id: 'exp-3',
        title: 'Scooters & Fuel',
        amount: 3600,
        currency: 'INR',
        payer_mode: 'single',
        paid_by_id: 'm-3',
        date: '2026-09-22',
        split_type: 'equal',
        shares: { 'm-1': 900, 'm-2': 900, 'm-3': 900, 'm-4': 900 },
        receipt_url: '',
        notes: '4 Activas rented for 3 days',
      },
    ],
    settlements: [],
  },
  {
    id: 'grp-seed-2',
    name: '🏠 Flat 402 Utilities & Groceries',
    description: 'Rent, WiFi, maid, electricity and daily groceries',
    icon: '🏠',
    members: [
      { id: 'm-1', name: 'You (Owner)', phone: '', isOwner: true },
      { id: 'm-5', name: 'Karthik Rao', phone: '9123456780', isOwner: false },
      { id: 'm-6', name: 'Vikas Mishra', phone: '9123456781', isOwner: false },
    ],
    expenses: [
      {
        id: 'exp-4',
        title: 'High-Speed Broadband WiFi',
        amount: 1499,
        currency: 'INR',
        payer_mode: 'single',
        paid_by_id: 'm-1',
        date: '2026-09-01',
        split_type: 'equal',
        shares: { 'm-1': 499.66, 'm-5': 499.67, 'm-6': 499.67 },
        receipt_url: '',
        notes: 'Airtel Xstream Fiber 300 Mbps',
      },
      {
        id: 'exp-5',
        title: 'Monthly Supermarket Supplies',
        amount: 4500,
        currency: 'INR',
        payer_mode: 'single',
        paid_by_id: 'm-5',
        date: '2026-09-12',
        split_type: 'equal',
        shares: { 'm-1': 1500, 'm-5': 1500, 'm-6': 1500 },
        receipt_url: '',
        notes: 'Rice, oil, spices, cleaning supplies',
      },
    ],
    settlements: [],
  },
]


export const SPLITWISE_GROUP_ICONS = GROUP_ICONS

export function useSplitwiseState() {
  const { user } = useAuth()
  const storageGroupsKey = `ft_splitwise_groups_${user?.id || 'guest'}`
  const storageFriendsKey = `ft_splitwise_friends_${user?.id || 'guest'}`
  const storageActivitiesKey = `ft_splitwise_activities_${user?.id || 'guest'}`

  // --- Core Persistence States ---
  const [groups, setGroups] = useState(() => {
    try {
      const saved = localStorage.getItem(storageGroupsKey)
      return saved ? JSON.parse(saved) : DEFAULT_GROUPS
    } catch {
      return DEFAULT_GROUPS
    }
  })

  const [friends, setFriends] = useState(() => {
    try {
      const saved = localStorage.getItem(storageFriendsKey)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) return parsed
      }
      return DEFAULT_MEMBERS.filter(m => !m.isOwner)
    } catch {
      return DEFAULT_MEMBERS.filter(m => !m.isOwner)
    }
  })

  const [activities, setActivities] = useState(() => {
    try {
      const saved = localStorage.getItem(storageActivitiesKey)
      return saved ? JSON.parse(saved) : [
        { id: 'act-1', text: 'You added "Villa Stay & Airbnb Booking" in 🏖️ Goa Vacation Trip', date: '2026-09-20', time: '14:30' },
        { id: 'act-2', text: 'Sneha Patel added "Scooters & Fuel" in 🏖️ Goa Vacation Trip', date: '2026-09-22', time: '11:15' },
        { id: 'act-3', text: 'Karthik Rao added "Monthly Supermarket Supplies" in 🏠 Flat 402 Utilities & Groceries', date: '2026-09-12', time: '18:40' },
      ]
    } catch {
      return []
    }
  })

  // --- Supabase Cloud Sync for Groups & Friends ---
  const loadSupabaseGroups = useCallback(async () => {
    try {
      if (!user?.id) return
      const { data, error: fetchErr } = await supabase
        .from('shared_splitwise_groups')
        .select('*')
        .eq('owner_id', user.id)
      if (!fetchErr && data && data.length > 0) {
        setGroups(prevLocal => {
          const map = new Map()
          // Start with remote groups
          data.forEach(remote => map.set(remote.id, remote))
          // Keep local groups if not in remote
          prevLocal.forEach(local => {
            if (!map.has(local.id)) {
              map.set(local.id, local)
            }
          })
          const merged = Array.from(map.values())
          try {
            localStorage.setItem(storageGroupsKey, JSON.stringify(merged))
          } catch {}
          return merged
        })

        // Enrich friends list from all members across all Supabase groups
        const allExtractedMembers = []
        data.forEach(g => {
          (g.members || []).forEach(m => {
            if (!m.isOwner && m.name && !allExtractedMembers.some(x => x.name.toLowerCase() === m.name.toLowerCase())) {
              allExtractedMembers.push({
                id: m.id || `f-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
                name: m.name,
                phone: m.phone || '',
                email: m.email || '',
              })
            }
          })
        })

        if (allExtractedMembers.length > 0) {
          setFriends(prevFriends => {
            const fMap = new Map()
            prevFriends.forEach(f => fMap.set(f.name.toLowerCase(), f))
            allExtractedMembers.forEach(f => {
              if (!fMap.has(f.name.toLowerCase())) {
                fMap.set(f.name.toLowerCase(), f)
              }
            })
            const mergedFriends = Array.from(fMap.values())
            try {
              localStorage.setItem(storageFriendsKey, JSON.stringify(mergedFriends))
            } catch {}
            return mergedFriends
          })
        }
      }
    } catch (err) {
      logger.warn('[Splitwise] Remote load fallback:', err)
    }
  }, [user?.id, storageGroupsKey, storageFriendsKey])

  // Reload groups, friends, and activities when authenticated user resolves
  useEffect(() => {
    if (!user?.id) return
    try {
      const userGroupsKey = `ft_splitwise_groups_${user.id}`
      const userFriendsKey = `ft_splitwise_friends_${user.id}`
      const userActivitiesKey = `ft_splitwise_activities_${user.id}`

      const savedGroups = localStorage.getItem(userGroupsKey)
      const guestGroups = localStorage.getItem('ft_splitwise_groups_guest')
      if (savedGroups) {
        setGroups(JSON.parse(savedGroups))
      } else if (guestGroups) {
        setGroups(JSON.parse(guestGroups))
        localStorage.setItem(userGroupsKey, guestGroups)
      }

      const savedFriends = localStorage.getItem(userFriendsKey)
      const guestFriends = localStorage.getItem('ft_splitwise_friends_guest')
      if (savedFriends) {
        setFriends(JSON.parse(savedFriends))
      } else if (guestFriends) {
        setFriends(JSON.parse(guestFriends))
        localStorage.setItem(userFriendsKey, guestFriends)
      }

      const savedActivities = localStorage.getItem(userActivitiesKey)
      if (savedActivities) {
        setActivities(JSON.parse(savedActivities))
      }
    } catch {}
  }, [user?.id])

  // Owner-only RLS protects these records. Refresh when the authenticated user changes.
  useEffect(() => {
    loadSupabaseGroups()
  }, [loadSupabaseGroups])

  // --- Navigation & View Mode State ---
  // view: 'dashboard' | 'recent_activity' | 'all_expenses' | 'group' | 'friend'
  const [currentView, setCurrentView] = useState('dashboard')
  const [activeGroupId, setActiveGroupId] = useState(() => groups[0]?.id || null)
  const [activeFriendId, setActiveFriendId] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedExpenseId, setExpandedExpenseId] = useState(null)

  // Ensure activeGroupId points to a valid group once groups load from Supabase
  useEffect(() => {
    if ((!activeGroupId || !groups.some(g => g.id === activeGroupId)) && groups.length > 0) {
      setActiveGroupId(groups[0].id)
    }
  }, [groups, activeGroupId])

  // Handle Splitwise URL hash navigation (#/friends/:id, #/groups/:id, #/dashboard, etc.)
  useEffect(() => {
    const handleHash = () => {
      const hash = window.location.hash || ''
      const friendMatch = hash.match(/friends\/([a-zA-Z0-9_-]+)/)
      const groupMatch = hash.match(/groups\/([a-zA-Z0-9_-]+)/)

      if (friendMatch) {
        const targetId = friendMatch[1]
        let match = friends.find(f => f.id === targetId || String(f.id).includes(targetId) || (f.phone && f.phone.includes(targetId)))
        if (!match && friends.length > 0) {
          match = friends[0]
        }
        if (match) {
          setActiveFriendId(match.id)
          setCurrentView('friend')
        }
      } else if (groupMatch) {
        const targetId = groupMatch[1]
        const match = groups.find(g => g.id === targetId || g.share_token === targetId)
        if (match) {
          setActiveGroupId(match.id)
          setCurrentView('group')
        }
      } else if (hash.includes('recent_activity')) {
        setCurrentView('recent_activity')
      } else if (hash.includes('all_expenses')) {
        setCurrentView('all_expenses')
      } else if (hash.includes('dashboard')) {
        setCurrentView('dashboard')
      }
    }

    handleHash()
    window.addEventListener('hashchange', handleHash)
    return () => window.removeEventListener('hashchange', handleHash)
  }, [friends, groups])

  // Feedback states
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Modals
  const [showGroupModal, setShowGroupModal] = useState(false)
  const [showExpenseModal, setShowExpenseModal] = useState(false)
  const [showFriendModal, setShowFriendModal] = useState(false)
  const [showAddMemberModal, setShowAddMemberModal] = useState(false)
  const [showSettleModal, setShowSettleModal] = useState(false)
  const [showStatementModal, setShowStatementModal] = useState(false)
  const [showPrintableSummaryModal, setShowPrintableSummaryModal] = useState(false)
  const [editingGroupMember, setEditingGroupMember] = useState(null)
  const [showEditGroupMemberModal, setShowEditGroupMemberModal] = useState(false)
  const [showAiScannerModal, setShowAiScannerModal] = useState(false)
  const [previewReceiptUrl, setPreviewReceiptUrl] = useState('')
  const [editGroupTarget, setEditGroupTarget] = useState(null)
  const [deleteGroupTarget, setDeleteGroupTarget] = useState(null)
  const [editExpenseTarget, setEditExpenseTarget] = useState(null)
  const [deleteExpenseTarget, setDeleteExpenseTarget] = useState(null)
  const [editFriendTarget, setEditFriendTarget] = useState(null)
  const [deleteFriendTarget, setDeleteFriendTarget] = useState(null)
  const [showShareModal, setShowShareModal] = useState(false)
  const [activeShareGroup, setActiveShareGroup] = useState(null)
  const [groupCategoryFilter, setGroupCategoryFilter] = useState('all')

  // Forms
  const [groupForm, setGroupForm] = useState({ name: '', description: '', icon: '👥' })
  const [friendForm, setFriendForm] = useState({ name: '', phone: '', email: '' })
  const [settleForm, setSettleForm] = useState({ from_id: '', to_id: '', amount: '', notes: '' })

  // Expense Form with Receipt / Bill Attachment State
  const [expenseForm, setExpenseForm] = useState({
    split_target_type: 'group', // 'group' | 'friend'
    friend_id: '',
    group_id: '',
    title: '',
    amount: '',
    currency: 'INR',
    date: today(),
    notes: '',
    receipt_url: '',
    receipt_name: '',
    payer_mode: 'single', // 'single' | 'multiple'
    paid_by_id: 'm-1',
    paid_by: {},
    split_type: 'equal', // 'equal' | 'exact' | 'percent' | 'shares'
    selected_members: [],
    exact_shares: {},
    percent_shares: {},
    ratio_shares: {},
  })

  const billFileInputRef = useRef(null)
  const lastLocalEditRef = useRef(0)

  const flash = (msg) => {
    setSuccess(msg)
    setTimeout(() => setSuccess(''), 4000)
  }

  // --- Persistence Handlers ---
  const saveGroups = useCallback((newGroups) => {
    setGroups(newGroups)
    try {
      localStorage.setItem(storageGroupsKey, JSON.stringify(newGroups))
    } catch {}

    // Cloud sync to Supabase shared_splitwise_groups
    try {
      newGroups.forEach(g => {
        publishOrSyncSharedGroup(g, user?.id).catch(() => {})
      })
    } catch {}
  }, [storageGroupsKey, user?.id])

  const saveFriends = useCallback((newFriends) => {
    setFriends(newFriends)
    try {
      localStorage.setItem(storageFriendsKey, JSON.stringify(newFriends))
    } catch {}
  }, [storageFriendsKey])

  const logActivity = useCallback((text) => {
    const act = {
      id: `act_${Date.now()}`,
      text,
      date: today(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }
    setActivities(prev => {
      const next = [act, ...prev].slice(0, 50)
      try {
        localStorage.setItem(storageActivitiesKey, JSON.stringify(next))
      } catch {}
      return next
    })
  }, [storageActivitiesKey])

  // Current active group
  const activeGroup = useMemo(() => {
    return groups.find(g => g.id === activeGroupId) || groups[0] || null
  }, [groups, activeGroupId])

  // Current active friend
  const activeFriend = useMemo(() => {
    return friends.find(f => f.id === activeFriendId) || null
  }, [friends, activeFriendId])

  // --- Global Balance Calculations across ALL Groups & Friends ---
  const globalBalances = useMemo(() => {
    // You are considered m-1 or member with isOwner: true
    const youIds = new Set(['m-1'])

    // Person net balance map: { [personId]: number }
    const friendNetBalances = {}
    friends.forEach(f => { friendNetBalances[f.id] = 0 })

    // Track detailed debts per group
    const allDebts = []

    groups.forEach(grp => {
      const members = grp.members || []
      const expenses = grp.expenses || []
      const settlements = grp.settlements || []

      const groupNet = {}
      members.forEach(m => {
        groupNet[m.id] = 0
        if (m.isOwner) youIds.add(m.id)
      })

      // 1. Process Expenses
      expenses.forEach(exp => {
        const amt = parseFloat(exp.amount) || 0
        if (exp.payer_mode === 'multiple' && exp.paid_by && typeof exp.paid_by === 'object') {
          Object.entries(exp.paid_by).forEach(([pId, pAmt]) => {
            if (groupNet[pId] !== undefined) groupNet[pId] += parseFloat(pAmt) || 0
          })
        } else if (exp.paid_by_id && groupNet[exp.paid_by_id] !== undefined) {
          groupNet[exp.paid_by_id] += amt
        }

        Object.entries(exp.shares || {}).forEach(([mId, share]) => {
          if (groupNet[mId] !== undefined) groupNet[mId] -= parseFloat(share) || 0
        })
      })

      // 2. Process Settlements
      settlements.forEach(s => {
        const amt = parseFloat(s.amount) || 0
        if (groupNet[s.from_id] !== undefined) groupNet[s.from_id] += amt
        if (groupNet[s.to_id] !== undefined) groupNet[s.to_id] -= amt
      })

      // 3. Compute simplified debts for this group (Greedy algorithm)
      const creditors = []
      const debtors = []

      Object.entries(groupNet).forEach(([mId, bal]) => {
        const rounded = Math.round(bal * 100) / 100
        if (rounded > 0.5) creditors.push({ id: mId, amount: rounded })
        else if (rounded < -0.5) debtors.push({ id: mId, amount: -rounded })
      })

      creditors.sort((a, b) => b.amount - a.amount)
      debtors.sort((a, b) => b.amount - a.amount)

      let i = 0, j = 0
      while (i < debtors.length && j < creditors.length) {
        const d = debtors[i]
        const c = creditors[j]
        const settle = Math.min(d.amount, c.amount)

        if (settle > 0.5) {
          const fromMember = members.find(m => m.id === d.id) || { id: d.id, name: 'Someone' }
          const toMember = members.find(m => m.id === c.id) || { id: c.id, name: 'Someone' }

          allDebts.push({
            group: grp,
            from: fromMember,
            to: toMember,
            amount: Math.round(settle * 100) / 100,
          })

          // Add to friend net balances
          if (youIds.has(fromMember.id)) {
            // You owe someone
            friendNetBalances[toMember.id] = (friendNetBalances[toMember.id] || 0) - settle
          } else if (youIds.has(toMember.id)) {
            // Someone owes you
            friendNetBalances[fromMember.id] = (friendNetBalances[fromMember.id] || 0) + settle
          }
        }

        d.amount -= settle
        c.amount -= settle
        if (d.amount < 0.5) i++
        if (c.amount < 0.5) j++
      }
    })

    // Compute splitwise signature 3-box numbers
    let youOweTotal = 0
    let youAreOwedTotal = 0

    const youOweList = []
    const youAreOwedList = []

    Object.entries(friendNetBalances).forEach(([fId, bal]) => {
      const friendObj = friends.find(f => f.id === fId) || { id: fId, name: 'Friend' }
      const rounded = Math.round(bal * 100) / 100

      if (rounded > 0.5) {
        youAreOwedTotal += rounded
        youAreOwedList.push({ friend: friendObj, amount: rounded })
      } else if (rounded < -0.5) {
        const oweAmt = Math.abs(rounded)
        youOweTotal += oweAmt
        youOweList.push({ friend: friendObj, amount: oweAmt })
      }
    })

    const totalBalance = Math.round((youAreOwedTotal - youOweTotal) * 100) / 100

    return {
      totalBalance,
      youOweTotal: Math.round(youOweTotal * 100) / 100,
      youAreOwedTotal: Math.round(youAreOwedTotal * 100) / 100,
      youOweList,
      youAreOwedList,
      allDebts,
      friendNetBalances,
    }
  }, [groups, friends])

  // Active Group specific calculation (delegates to shared splitwiseCalculations)
  const activeGroupBalanceDetails = useMemo(() => {
    if (!activeGroup) return { totalSpend: 0, netBalances: {}, debts: [] }

    const members = activeGroup.members || []
    const expenses = activeGroup.expenses || []
    const settlements = activeGroup.settlements || []
    const { netBalances, totalSpend } = computeNetBalances(members, expenses, settlements)
    const debts = simplifyDebts(netBalances, members, 0.5)

    return { totalSpend, netBalances, debts }
  }, [activeGroup])

  // WhatsApp Reminder Link Generator
  const getWhatsAppLink = (debt) => {
    const phone = (debt.from?.phone || '').replace(/\D/g, '')
    const groupName = debt.group?.name || activeGroup?.name || 'our shared expense'
    const msg = encodeURIComponent(
      `Hi ${debt.from?.name || 'Friend'}! Friendly reminder: your Splitwise share for "${groupName}" is ${formatCurrency(debt.amount)}. You can pay via UPI whenever convenient!`
    )
    return phone ? `https://wa.me/${phone}?text=${msg}` : `https://wa.me/?text=${msg}`
  }

  // --- Group Handlers ---
  const handleSaveGroup = (e) => {
    e.preventDefault()
    if (!groupForm.name.trim()) return

    if (editGroupTarget) {
      const updated = groups.map(g =>
        g.id === editGroupTarget.id
          ? { ...g, name: groupForm.name.trim(), description: groupForm.description.trim(), icon: groupForm.icon || '👥' }
          : g
      )
      saveGroups(updated)
      flash('Group updated!')
      logActivity(`You updated the group details for "${groupForm.name.trim()}"`)
    } else {
      const newGroup = {
        id: `grp_${Date.now()}`,
        name: groupForm.name.trim(),
        description: groupForm.description.trim(),
        icon: groupForm.icon || '👥',
        members: [
          { id: 'm-1', name: 'You (Owner)', phone: '', isOwner: true },
          ...friends.map(f => ({ id: f.id, name: f.name, phone: f.phone || '', isOwner: false })),
        ],
        expenses: [],
        settlements: [],
      }
      const updated = [newGroup, ...groups]
      saveGroups(updated)
      setActiveGroupId(newGroup.id)
      setCurrentView('group')
      flash(`Group "${newGroup.name}" created!`)
      logActivity(`You created group "${newGroup.name}"`)
    }

    setShowGroupModal(false)
    setEditGroupTarget(null)
    setGroupForm({ name: '', description: '', icon: '👥' })
  }

  const handleDeleteGroup = () => {
    if (!deleteGroupTarget) return
    const updated = groups.filter(g => g.id !== deleteGroupTarget.id)
    saveGroups(updated)
    setActiveGroupId(updated[0]?.id || null)
    setDeleteGroupTarget(null)
    flash('Group deleted.')
    logActivity(`You deleted group "${deleteGroupTarget.name}"`)
  }

  // --- Group Member Edit Handler ---
  const handleSaveGroupMemberEdit = (e) => {
    e.preventDefault()
    if (!editingGroupMember || !editingGroupMember.name.trim() || !activeGroup) return
    const trimmedName = editingGroupMember.name.trim()
    const trimmedPhone = (editingGroupMember.phone || '').trim()

    const updatedGroups = groups.map(g => {
      if (g.id !== activeGroup.id) return g
      const updatedMembers = (g.members || []).map(m =>
        m.id === editingGroupMember.id ? { ...m, name: trimmedName, phone: trimmedPhone } : m
      )
      return { ...g, members: updatedMembers }
    })

    saveGroups(updatedGroups)

    if (activeGroup.share_token) {
      updateSharedTripData(activeGroup.share_token, {
        members: (activeGroup.members || []).map(m =>
          m.id === editingGroupMember.id ? { ...m, name: trimmedName, phone: trimmedPhone } : m
        )
      })
    }

    setShowEditGroupMemberModal(false)
    setEditingGroupMember(null)
    flash(`Updated member name: ${trimmedName}`)
  }

  // --- Share Trip Handler ---
  const handleOpenShareTrip = async (grp = null) => {
    const targetGroup = grp || activeGroup
    if (!targetGroup) return
    try {
      const synced = await publishOrSyncSharedGroup(targetGroup, user?.id)
      const updated = groups.map(g => g.id === targetGroup.id ? { ...g, share_token: synced.share_token, is_shared: true, budget: synced.budget } : g)
      saveGroups(updated)
      setActiveShareGroup({ ...targetGroup, share_token: synced.share_token, budget: synced.budget })
      setShowShareModal(true)
      flash(`Trip link ready for "${targetGroup.name}"! Anyone with the link can edit.`)
    } catch {
      setActiveShareGroup(targetGroup)
      setShowShareModal(true)
    }
  }

  // Real-time synchronization check for active shared trip
  useEffect(() => {
    if (!activeGroup?.share_token || !activeGroup?.is_shared) return

    const syncSharedTrip = async () => {
      // 1. Guard: Never overwrite local data if user made changes in the last 15 seconds
      if (Date.now() - lastLocalEditRef.current < 15000) {
        return
      }

      try {
        const { group: remoteGroup } = await fetchSharedGroupByToken(activeGroup.share_token)
        if (!remoteGroup) return

        const localExpenses = activeGroup.expenses || []
        const remoteExpenses = remoteGroup.expenses || []

        // 2. Guard: If remote has fewer expenses than local, remote is behind! Push local to remote, never delete local!
        if (remoteExpenses.length < localExpenses.length) {
          updateSharedTripData(activeGroup.share_token, {
            expenses: localExpenses,
            members: activeGroup.members || [],
            budget: activeGroup.budget || 0,
          })
          return
        }

        // 3. Check for genuine new remote items (e.g. friend added an expense from their phone)
        const localIds = new Set(localExpenses.map(e => e.id))
        const hasNewRemoteExpenses = remoteExpenses.some(e => !localIds.has(e.id))
        const hasDifferentMembers = (remoteGroup.members || []).length !== (activeGroup.members || []).length

        if (hasNewRemoteExpenses || hasDifferentMembers) {
          // Merge safely: preserve all local expenses and append new remote expenses
          const mergedExpenses = [...localExpenses]
          remoteExpenses.forEach(re => {
            if (!localIds.has(re.id)) {
              mergedExpenses.push(re)
            }
          })
          const updated = groups.map(g =>
            g.id === activeGroup.id
              ? {
                  ...g,
                  expenses: mergedExpenses,
                  members: remoteGroup.members || g.members,
                  budget: remoteGroup.budget ?? g.budget,
                }
              : g
          )
          saveGroups(updated)
        }
      } catch {}
    }

    const interval = setInterval(syncSharedTrip, 6000)
    return () => clearInterval(interval)
  }, [activeGroup, groups, saveGroups])

  // --- Friend Handlers ---
  const handleSaveFriend = (e) => {
    e.preventDefault()
    if (!friendForm.name.trim()) return

    if (editFriendTarget) {
      const updatedFriend = {
        ...editFriendTarget,
        name: friendForm.name.trim(),
        phone: friendForm.phone.trim(),
        email: friendForm.email.trim(),
      }

      const updatedFriends = friends.map(f => f.id === editFriendTarget.id ? updatedFriend : f)
      saveFriends(updatedFriends)

      // Also update member name and phone in all groups
      const updatedGroups = groups.map(g => ({
        ...g,
        members: (g.members || []).map(m => m.id === editFriendTarget.id ? { ...m, name: updatedFriend.name, phone: updatedFriend.phone } : m),
      }))
      saveGroups(updatedGroups)

      setShowFriendModal(false)
      setEditFriendTarget(null)
      setFriendForm({ name: '', phone: '', email: '' })
      flash(`Updated details for ${updatedFriend.name}!`)
      logActivity(`You updated friend "${updatedFriend.name}"`)
      return
    }

    const bgColors = ['bg-blue-600', 'bg-emerald-600', 'bg-purple-600', 'bg-rose-600', 'bg-amber-600', 'bg-indigo-600']
    const newFriend = {
      id: `m_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      name: friendForm.name.trim(),
      phone: friendForm.phone.trim(),
      email: friendForm.email.trim(),
      isOwner: false,
      avatarBg: bgColors[Math.floor(Math.random() * bgColors.length)],
    }

    const updatedFriends = [...friends, newFriend]
    saveFriends(updatedFriends)

    // Also add to active group if currently in group view
    if (activeGroup && currentView === 'group') {
      const updatedGroups = groups.map(g =>
        g.id === activeGroup.id
          ? { ...g, members: [...(g.members || []), { id: newFriend.id, name: newFriend.name, phone: newFriend.phone, isOwner: false }] }
          : g
      )
      saveGroups(updatedGroups)
    }

    setShowFriendModal(false)
    setFriendForm({ name: '', phone: '', email: '' })
    flash(`Added ${newFriend.name} as a friend!`)
    logActivity(`You added ${newFriend.name} to your Splitwise friends`)
  }

  const handleDeleteFriend = () => {
    if (!deleteFriendTarget) return

    const friendId = deleteFriendTarget.id
    const updatedFriends = friends.filter(f => f.id !== friendId)
    saveFriends(updatedFriends)

    const updatedGroups = groups.map(g => ({
      ...g,
      members: (g.members || []).filter(m => m.id !== friendId),
    }))
    saveGroups(updatedGroups)

    if (activeFriendId === friendId) {
      setActiveFriendId(null)
      setCurrentView('dashboard')
    }

    flash(`Friend "${deleteFriendTarget.name}" removed.`)
    logActivity(`You removed friend "${deleteFriendTarget.name}"`)
    setDeleteFriendTarget(null)
  }

  // --- Open Add Expense Modal with Smart Defaults ---
  const openNewExpenseModal = (targetGroupId = null, targetFriendId = null) => {
    // 1. Direct friend split request
    if (targetFriendId || (currentView === 'friend' && activeFriendId)) {
      const fId = targetFriendId || activeFriendId
      const targetFriend = friends.find(f => f.id === fId) || friends[0]
      const participants = [
        { id: 'm-1', name: 'You (Owner)', isOwner: true },
        targetFriend,
      ].filter(Boolean)

      const initialExact = {}
      const initialPercent = {}
      const initialShares = {}
      const initialPaidBy = {}
      participants.forEach(m => {
        initialExact[m.id] = ''
        initialPercent[m.id] = (100 / (participants.length || 1)).toFixed(1)
        initialShares[m.id] = 1
        initialPaidBy[m.id] = ''
      })

      setEditExpenseTarget(null)
      setExpenseForm({
        split_target_type: 'friend',
        friend_id: targetFriend?.id || '',
        group_id: '',
        title: '',
        amount: '',
        currency: 'INR',
        date: today(),
        notes: '',
        receipt_url: '',
        receipt_name: '',
        payer_mode: 'single',
        paid_by_id: 'm-1',
        paid_by: initialPaidBy,
        split_type: 'equal',
        selected_members: participants.map(m => m.id),
        exact_shares: initialExact,
        percent_shares: initialPercent,
        ratio_shares: initialShares,
      })
      setShowExpenseModal(true)
      return
    }

    // 2. Group split
    const targetGroup = groups.find(g => g.id === (targetGroupId || activeGroupId)) || groups[0]
    if (!targetGroup) return

    // Auto-enrich: If the group only has You (Owner), pull in friends from friends list so friends always appear!
    let members = [...(targetGroup.members || [])]
    if (members.length <= 1 && friends.length > 0) {
      const missingFriends = friends.filter(f => !members.some(m => m.id === f.id)).slice(0, 4)
      members = [...members, ...missingFriends.map(f => ({ id: f.id, name: f.name, phone: f.phone || '', isOwner: false }))]
      const updated = groups.map(g => g.id === targetGroup.id ? { ...g, members } : g)
      saveGroups(updated)
    }

    const defaultSelected = members.map(m => m.id)
    const initialExact = {}
    const initialPercent = {}
    const initialShares = {}
    const initialPaidBy = {}

    members.forEach(m => {
      initialExact[m.id] = ''
      initialPercent[m.id] = (100 / (members.length || 1)).toFixed(1)
      initialShares[m.id] = 1
      initialPaidBy[m.id] = ''
    })

    setEditExpenseTarget(null)
    setExpenseForm({
      split_target_type: 'group',
      friend_id: '',
      group_id: targetGroup.id,
      title: '',
      amount: '',
      currency: 'INR',
      date: today(),
      notes: '',
      receipt_url: '',
      receipt_name: '',
      payer_mode: 'single',
      paid_by_id: 'm-1',
      paid_by: initialPaidBy,
      split_type: 'equal',
      selected_members: defaultSelected,
      exact_shares: initialExact,
      percent_shares: initialPercent,
      ratio_shares: initialShares,
    })
    setShowExpenseModal(true)
  }

  // --- Open Edit Expense Modal with Existing Details ---
  const openEditExpenseModal = (exp, targetGroup = null) => {
    const parentGroup = targetGroup || groups.find(g => (g.expenses || []).some(e => e.id === exp.id)) || activeGroup
    if (!parentGroup) return

    const members = parentGroup.members || []
    const initialExact = {}
    const initialPercent = {}
    const initialShares = {}
    const initialPaidBy = {}

    members.forEach(m => {
      initialExact[m.id] = exp.shares?.[m.id] !== undefined ? String(exp.shares[m.id]) : ''
      initialPercent[m.id] = exp.shares?.[m.id] && exp.amount > 0
        ? ((exp.shares[m.id] / exp.amount) * 100).toFixed(1)
        : (100 / (members.length || 1)).toFixed(1)
      initialShares[m.id] = 1
      initialPaidBy[m.id] = exp.paid_by?.[m.id] !== undefined ? String(exp.paid_by[m.id]) : ''
    })

    const selectedMembers = exp.shares && Object.keys(exp.shares).length > 0
      ? Object.keys(exp.shares)
      : members.map(m => m.id)

    setEditExpenseTarget(exp)
    setExpenseForm({
      split_target_type: parentGroup.direct_friend_id ? 'friend' : 'group',
      friend_id: parentGroup.direct_friend_id || '',
      group_id: parentGroup.id,
      title: exp.title || '',
      amount: String(exp.amount || ''),
      currency: exp.currency || 'INR',
      date: exp.date || today(),
      notes: exp.notes || '',
      receipt_url: exp.receipt_url || '',
      receipt_name: exp.receipt_name || (exp.receipt_url ? 'Attached Receipt' : ''),
      payer_mode: exp.payer_mode || (exp.paid_by && Object.keys(exp.paid_by).length > 0 ? 'multiple' : 'single'),
      paid_by_id: exp.paid_by_id || 'm-1',
      paid_by: exp.paid_by || initialPaidBy,
      split_type: exp.split_type || 'equal',
      selected_members: selectedMembers,
      exact_shares: exp.exact_shares || initialExact,
      percent_shares: exp.percent_shares || initialPercent,
      ratio_shares: exp.ratio_shares || initialShares,
    })
    setShowExpenseModal(true)
  }

  // Handle Bill Receipt File Upload
  const handleBillFileUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 8 * 1024 * 1024) {
      setError('Bill file size must be less than 8MB.')
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      setExpenseForm(prev => ({
        ...prev,
        receipt_url: reader.result,
        receipt_name: file.name,
      }))
    }
    reader.readAsDataURL(file)
  }

  // Handle AI Scan Result Extracted
  const handleApplyAiScan = ({ amount, date, note, previewUrl, file }) => {
    setExpenseForm(prev => ({
      ...prev,
      amount: amount ? String(amount) : prev.amount,
      date: date || prev.date,
      title: note || prev.title || 'Restaurant / Bill',
      receipt_url: previewUrl || prev.receipt_url,
      receipt_name: file?.name || 'Scanned_Bill_Receipt.jpg',
    }))
    flash('✨ Bill scanned successfully! Amount, store & date auto-populated.')
  }

  // Calculate Multi-Payer Allocated Total
  const multiPayerAllocatedTotal = useMemo(() => {
    if (expenseForm.payer_mode !== 'multiple') return Number(expenseForm.amount) || 0
    return Object.values(expenseForm.paid_by || {}).reduce((sum, v) => sum + (parseFloat(v) || 0), 0)
  }, [expenseForm.payer_mode, expenseForm.paid_by, expenseForm.amount])

  // Active Expense Participants (resolves group members or direct friend)
  const activeExpenseParticipants = useMemo(() => {
    if (expenseForm.split_target_type === 'friend') {
      const selectedFriend = friends.find(f => f.id === expenseForm.friend_id) || friends[0]
      const ownerMember = { id: 'm-1', name: 'You (Owner)', isOwner: true }
      return selectedFriend ? [ownerMember, selectedFriend] : [ownerMember]
    }
    const targetGroup = groups.find(g => g.id === expenseForm.group_id) || activeGroup
    return targetGroup?.members || []
  }, [expenseForm.split_target_type, expenseForm.friend_id, expenseForm.group_id, groups, activeGroup, friends])

  // Calculate Split Shares Dynamically
  const calculatedSplitShares = useMemo(() => {
    const total = parseFloat(expenseForm.amount) || 0
    const activeMembers = activeExpenseParticipants
    const selectedIds = (expenseForm.selected_members || []).filter(id => activeMembers.some(m => m.id === id))
    const shares = {}

    if (total <= 0 || selectedIds.length === 0) {
      return { shares: {}, isValid: false, message: 'Enter a valid amount and select participants.' }
    }

    if (expenseForm.split_type === 'equal') {
      const perHead = Math.round((total / selectedIds.length) * 100) / 100
      let allocated = 0
      selectedIds.forEach((id, idx) => {
        if (idx === selectedIds.length - 1) {
          shares[id] = Math.round((total - allocated) * 100) / 100
        } else {
          shares[id] = perHead
          allocated += perHead
        }
      })
      return { shares, isValid: true, message: `Split equally (${formatCurrency(perHead)} / person)` }
    }

    if (expenseForm.split_type === 'exact') {
      let sum = 0
      selectedIds.forEach(id => {
        const val = parseFloat(expenseForm.exact_shares?.[id]) || 0
        shares[id] = val
        sum += val
      })
      const diff = Math.round((total - sum) * 100) / 100
      const isValid = Math.abs(diff) < 0.05
      return {
        shares,
        isValid,
        allocatedSum: sum,
        diff,
        message: isValid ? 'Exact amounts match total bill.' : `Remaining to allocate: ${formatCurrency(diff)}`
      }
    }

    if (expenseForm.split_type === 'percent') {
      let sumPct = 0
      selectedIds.forEach(id => {
        const pct = parseFloat(expenseForm.percent_shares?.[id]) || 0
        sumPct += pct
        shares[id] = Math.round(((pct / 100) * total) * 100) / 100
      })
      const diffPct = Math.round((100 - sumPct) * 10) / 10
      const isValid = Math.abs(diffPct) < 0.1
      return {
        shares,
        isValid,
        sumPct,
        diffPct,
        message: isValid ? 'Percentages add up to 100%.' : `Remaining percent: ${diffPct}%`
      }
    }

    if (expenseForm.split_type === 'shares') {
      let totalUnits = 0
      selectedIds.forEach(id => {
        const u = parseFloat(expenseForm.ratio_shares?.[id]) || 0
        totalUnits += u
      })

      if (totalUnits <= 0) return { shares: {}, isValid: false, message: 'Total shares must be greater than 0.' }

      let allocated = 0
      selectedIds.forEach((id, idx) => {
        const u = parseFloat(expenseForm.ratio_shares?.[id]) || 0
        if (idx === selectedIds.length - 1) {
          shares[id] = Math.round((total - allocated) * 100) / 100
        } else {
          const personShare = Math.round(((u / totalUnits) * total) * 100) / 100
          shares[id] = personShare
          allocated += personShare
        }
      })
      return { shares, isValid: true, totalUnits, message: `Allocated across ${totalUnits} total shares.` }
    }

    return { shares: {}, isValid: false, message: '' }
  }, [expenseForm, activeExpenseParticipants])

  // --- Save Expense Handler ---
  const handleSaveExpense = (e) => {
    e.preventDefault()
    let rawAmt = parseFloat(expenseForm.amount)
    if (!expenseForm.title.trim() || !rawAmt || rawAmt <= 0) return

    let targetGroup = null
    let workingGroups = [...groups]

    if (expenseForm.split_target_type === 'friend') {
      const friendObj = friends.find(f => f.id === expenseForm.friend_id) || friends[0]
      if (!friendObj) {
        setError('Please select a valid friend to split with.')
        return
      }
      targetGroup = groups.find(g => g.direct_friend_id === friendObj.id || (g.members?.length === 2 && g.members.some(m => m.id === friendObj.id)))
      if (!targetGroup) {
        targetGroup = {
          id: `grp_direct_${friendObj.id}`,
          direct_friend_id: friendObj.id,
          name: `🤝 ${friendObj.name}`,
          description: `Direct 1-on-1 expenses with ${friendObj.name}`,
          icon: '🤝',
          members: [
            { id: 'm-1', name: 'You (Owner)', isOwner: true },
            { id: friendObj.id, name: friendObj.name, phone: friendObj.phone || '', isOwner: false },
          ],
          expenses: [],
          settlements: [],
        }
        workingGroups = [targetGroup, ...groups]
      }
    } else {
      targetGroup = groups.find(g => g.id === expenseForm.group_id) || activeGroup
      if (!targetGroup) {
        setError('Please select a valid group.')
        return
      }
    }

    const isForeign = expenseForm.currency && expenseForm.currency !== 'INR'
    const finalInrAmt = isForeign ? Math.round(convertToInr(rawAmt, expenseForm.currency)) : rawAmt

    if (expenseForm.payer_mode === 'multiple') {
      const diffPaid = Math.abs(rawAmt - multiPayerAllocatedTotal)
      if (diffPaid > 0.05) {
        setError(`Upfront contributions do not match total bill amount.`)
        return
      }
    }

    if (!calculatedSplitShares.isValid) {
      setError(calculatedSplitShares.message || 'Please check split allocations.')
      return
    }

    let finalShares = calculatedSplitShares.shares
    if (isForeign) {
      finalShares = {}
      Object.entries(calculatedSplitShares.shares).forEach(([k, v]) => {
        finalShares[k] = Math.round(convertToInr(v, expenseForm.currency))
      })
    }

    if (editExpenseTarget) {
      // Editing existing expense
      const updatedExpense = {
        ...editExpenseTarget,
        title: isForeign
          ? `${expenseForm.title.trim()} (${expenseForm.amount} ${expenseForm.currency})`
          : expenseForm.title.trim(),
        amount: finalInrAmt,
        currency: expenseForm.currency,
        date: expenseForm.date || today(),
        notes: expenseForm.notes || '',
        receipt_url: expenseForm.receipt_url || '',
        receipt_name: expenseForm.receipt_name || '',
        payer_mode: expenseForm.payer_mode,
        paid_by_id: expenseForm.payer_mode === 'single' ? expenseForm.paid_by_id : null,
        paid_by: expenseForm.payer_mode === 'multiple' ? expenseForm.paid_by : null,
        split_type: expenseForm.split_type,
        shares: finalShares,
        exact_shares: expenseForm.exact_shares,
        percent_shares: expenseForm.percent_shares,
        ratio_shares: expenseForm.ratio_shares,
      }

      const updated = workingGroups.map(g => {
        if (g.id === targetGroup.id) {
          const exists = (g.expenses || []).some(e => e.id === editExpenseTarget.id)
          return {
            ...g,
            expenses: exists
              ? g.expenses.map(e => e.id === editExpenseTarget.id ? updatedExpense : e)
              : [updatedExpense, ...(g.expenses || [])],
          }
        }
        return {
          ...g,
          expenses: (g.expenses || []).filter(e => e.id !== editExpenseTarget.id),
        }
      })
      saveGroups(updated)
      lastLocalEditRef.current = Date.now()
      const postGroup = updated.find(g => g.id === targetGroup.id)
      if (postGroup?.share_token) {
        updateSharedTripData(postGroup.share_token, {
          expenses: postGroup.expenses,
          members: postGroup.members,
          budget: postGroup.budget,
        })
      }
      setEditExpenseTarget(null)
      setShowExpenseModal(false)
      flash(`Expense "${updatedExpense.title}" updated!`)
      logActivity(`You edited expense "${updatedExpense.title}" in ${targetGroup.name}`)
      return
    }

    // Adding new expense
    const newExpense = {
      id: `exp_${Date.now()}`,
      title: isForeign
        ? `${expenseForm.title.trim()} (${expenseForm.amount} ${expenseForm.currency})`
        : expenseForm.title.trim(),
      amount: finalInrAmt,
      currency: expenseForm.currency,
      date: expenseForm.date || today(),
      notes: expenseForm.notes || '',
      receipt_url: expenseForm.receipt_url || '',
      receipt_name: expenseForm.receipt_name || '',
      payer_mode: expenseForm.payer_mode,
      paid_by_id: expenseForm.payer_mode === 'single' ? expenseForm.paid_by_id : null,
      paid_by: expenseForm.payer_mode === 'multiple' ? expenseForm.paid_by : null,
      split_type: expenseForm.split_type,
      shares: finalShares,
      exact_shares: expenseForm.exact_shares,
      percent_shares: expenseForm.percent_shares,
      ratio_shares: expenseForm.ratio_shares,
    }

    const updated = workingGroups.map(g =>
      g.id === targetGroup.id
        ? { ...g, expenses: [newExpense, ...(g.expenses || [])] }
        : g
    )
    saveGroups(updated)
    lastLocalEditRef.current = Date.now()
    const postGroup = updated.find(g => g.id === targetGroup.id)
    if (postGroup?.share_token) {
      updateSharedTripData(postGroup.share_token, {
        expenses: postGroup.expenses,
        members: postGroup.members,
        budget: postGroup.budget,
      })
    }
    setShowExpenseModal(false)
    flash(`Expense "${newExpense.title}" (${formatCurrency(finalInrAmt)}) added!`)
    logActivity(`You added "${newExpense.title}" in ${targetGroup.name}`)
  }

  // Delete Expense Handler
  const handleDeleteExpense = () => {
    if (!deleteExpenseTarget) return
    const updated = groups.map(g => ({
      ...g,
      expenses: (g.expenses || []).filter(e => e.id !== deleteExpenseTarget.id),
    }))
    saveGroups(updated)
    lastLocalEditRef.current = Date.now()
    if (activeGroup?.share_token) {
      const remainingExpenses = (activeGroup.expenses || []).filter(e => e.id !== deleteExpenseTarget.id)
      updateSharedTripData(activeGroup.share_token, {
        expenses: remainingExpenses,
      })
    }
    setDeleteExpenseTarget(null)
    flash('Expense deleted.')
    logActivity(`You deleted expense "${deleteExpenseTarget.title}"`)
  }

  // --- Settle Up Handler ---
  const handleSettleUp = (e) => {
    e.preventDefault()
    const amt = parseFloat(settleForm.amount)
    if (!settleForm.from_id || !settleForm.to_id || !amt || amt <= 0) return

    const targetGroup = activeGroup || groups[0]
    if (!targetGroup) return

    const newSettlement = {
      id: `set_${Date.now()}`,
      from_id: settleForm.from_id,
      to_id: settleForm.to_id,
      amount: amt,
      date: today(),
      notes: settleForm.notes || '',
    }

    const updated = groups.map(g =>
      g.id === targetGroup.id
        ? { ...g, settlements: [newSettlement, ...(g.settlements || [])] }
        : g
    )
    saveGroups(updated)
    lastLocalEditRef.current = Date.now()
    const postGroup = updated.find(g => g.id === targetGroup.id)
    if (postGroup?.share_token) {
      updateSharedTripData(postGroup.share_token, {
        expenses: postGroup.expenses,
      })
    }
    setShowSettleModal(false)

    const fromPerson = targetGroup.members?.find(m => m.id === settleForm.from_id)?.name || 'Someone'
    const toPerson = targetGroup.members?.find(m => m.id === settleForm.to_id)?.name || 'Someone'

    setSettleForm({ from_id: '', to_id: '', amount: '', notes: '' })
    flash(`Payment of ${formatCurrency(amt)} recorded between ${fromPerson} and ${toPerson}!`)
    logActivity(`${fromPerson} settled up with ${toPerson} for ${formatCurrency(amt)}`)
  }

  const quickSettle = (debt) => {
    setSettleForm({
      from_id: debt.from.id,
      to_id: debt.to.id,
      amount: String(debt.amount),
      notes: 'Recorded via Splitwise Quick Settle',
    })
    setShowSettleModal(true)
  }

  // All Expenses unified collection including settlements
  const allExpensesList = useMemo(() => {
    const list = []
    groups.forEach(g => {
      (g.expenses || []).forEach(e => {
        list.push({ ...e, groupName: g.name, groupIcon: g.icon, groupId: g.id })
      })
      ;(g.settlements || []).forEach(s => {
        list.push({
          id: s.id || `stl-${s.date}-${Math.random()}`,
          title: 'Settlement Payment',
          amount: parseFloat(s.amount || 0),
          date: s.date || today(),
          is_settlement: true,
          from_id: s.from_id,
          to_id: s.to_id,
          notes: s.notes || 'Settled up',
          groupName: g.name,
          groupIcon: g.icon,
          groupId: g.id,
        })
      })
    })
    list.sort((a, b) => new Date(b.date) - new Date(a.date))
    return list
  }, [groups])

  // Filtered expenses based on search
  const filteredAllExpenses = useMemo(() => {
    if (!searchQuery.trim()) return allExpensesList
    const q = searchQuery.toLowerCase()
    return allExpensesList.filter(e =>
      e.title.toLowerCase().includes(q) ||
      e.groupName.toLowerCase().includes(q) ||
      (e.notes || '').toLowerCase().includes(q)
    )
  }, [allExpensesList, searchQuery])

  // Expenses for the active friend view (direct + shared groups + settlements)
  const activeFriendExpenses = useMemo(() => {
    if (!activeFriend) return []
    return allExpensesList.filter(e => {
      if (e.is_settlement) {
        return (
          (e.from_id === activeFriend.id && e.to_id === 'm-1') ||
          (e.from_id === 'm-1' && e.to_id === activeFriend.id)
        )
      }
      return (
        (e.shares && e.shares[activeFriend.id] !== undefined) ||
        e.paid_by_id === activeFriend.id ||
        (e.paid_by && e.paid_by[activeFriend.id] !== undefined)
      )
    })
  }, [allExpensesList, activeFriend])

  // Shared groups with active friend
  const sharedGroupsWithFriend = useMemo(() => {
    if (!activeFriend) return []
    return groups.filter(g =>
      !g.is_direct && (g.members || []).some(m => m.id === activeFriend.id)
    )
  }, [groups, activeFriend])

  // Breakdown of balances per shared group with active friend
  const friendGroupBreakdown = useMemo(() => {
    if (!activeFriend) return []
    return sharedGroupsWithFriend.map(g => {
      let friendOwesYou = 0
      let youOweFriend = 0
      ;(g.expenses || []).forEach(e => {
        if (e.payer_mode === 'single' && e.paid_by_id === 'm-1') {
          friendOwesYou += (e.shares?.[activeFriend.id] || 0)
        } else if (e.paid_by && e.paid_by['m-1']) {
          const youRatio = e.paid_by['m-1'] / (e.amount || 1)
          friendOwesYou += (e.shares?.[activeFriend.id] || 0) * youRatio
        }

        if (e.payer_mode === 'single' && e.paid_by_id === activeFriend.id) {
          youOweFriend += (e.shares?.['m-1'] || 0)
        } else if (e.paid_by && e.paid_by[activeFriend.id]) {
          const fRatio = e.paid_by[activeFriend.id] / (e.amount || 1)
          youOweFriend += (e.shares?.['m-1'] || 0) * fRatio
        }
      })
      ;(g.settlements || []).forEach(s => {
        if (s.from_id === 'm-1' && s.to_id === activeFriend.id) {
          youOweFriend -= parseFloat(s.amount || 0)
        } else if (s.from_id === activeFriend.id && s.to_id === 'm-1') {
          friendOwesYou -= parseFloat(s.amount || 0)
        }
      })
      const net = friendOwesYou - youOweFriend
      return { group: g, net }
    })
  }, [sharedGroupsWithFriend, activeFriend])

  const getFriendExpenseImpact = useCallback((exp, friend) => {
    if (!friend) return { type: 'neutral', text: 'not involved', amount: 0, color: 'text-gray-400' }
    if (exp.is_settlement) {
      if (exp.from_id === 'm-1' && exp.to_id === friend.id) {
        return { type: 'settlement', text: `you paid ${friend.name}`, amount: exp.amount, color: 'text-teal-600 dark:text-teal-400' }
      }
      if (exp.from_id === friend.id && exp.to_id === 'm-1') {
        return { type: 'settlement', text: `${friend.name} paid you`, amount: exp.amount, color: 'text-teal-600 dark:text-teal-400' }
      }
      return { type: 'settlement', text: 'settlement', amount: exp.amount, color: 'text-teal-600' }
    }

    const isYouPayer = exp.payer_mode === 'single' ? exp.paid_by_id === 'm-1' : (exp.paid_by?.['m-1'] > 0)
    const isFriendPayer = exp.payer_mode === 'single' ? exp.paid_by_id === friend.id : (exp.paid_by?.[friend.id] > 0)

    const friendShare = exp.shares?.[friend.id] || 0
    const yourShare = exp.shares?.['m-1'] || 0

    if (isYouPayer && friendShare > 0) {
      return { type: 'lent', text: `you lent ${formatCurrency(friendShare)}`, amount: friendShare, color: 'text-[#1cc29f]' }
    }
    if (isFriendPayer && yourShare > 0) {
      return { type: 'borrowed', text: `you borrowed ${formatCurrency(yourShare)}`, amount: yourShare, color: 'text-[#ff652f]' }
    }

    return { type: 'neutral', text: 'not involved', amount: 0, color: 'text-gray-400' }
  }, [])

  return {
    GROUP_ICONS,
    user,
    storageGroupsKey,
    storageFriendsKey,
    storageActivitiesKey,
    groups,
    setGroups,
    friends,
    setFriends,
    activities,
    setActivities,
    loadSupabaseGroups,
    currentView,
    setCurrentView,
    activeGroupId,
    setActiveGroupId,
    activeFriendId,
    setActiveFriendId,
    searchQuery,
    setSearchQuery,
    expandedExpenseId,
    setExpandedExpenseId,
    error,
    setError,
    success,
    setSuccess,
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
    setEditGroupTarget,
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
    groupCategoryFilter,
    setGroupCategoryFilter,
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
    saveFriends,
    logActivity,
    activeGroup,
    activeFriend,
    globalBalances,
    activeGroupBalanceDetails,
    getWhatsAppLink,
    handleSaveGroup,
    handleDeleteGroup,
    handleSaveGroupMemberEdit,
    handleOpenShareTrip,
    handleSaveFriend,
    handleDeleteFriend,
    openNewExpenseModal,
    openEditExpenseModal,
    handleBillFileUpload,
    handleApplyAiScan,
    multiPayerAllocatedTotal,
    activeExpenseParticipants,
    calculatedSplitShares,
    handleSaveExpense,
    handleDeleteExpense,
    handleSettleUp,
    quickSettle,
    allExpensesList,
    filteredAllExpenses,
    activeFriendExpenses,
    sharedGroupsWithFriend,
    friendGroupBreakdown,
    getFriendExpenseImpact
  }
}
