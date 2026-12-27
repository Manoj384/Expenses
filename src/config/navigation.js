import {
  LayoutDashboard,
  ArrowLeftRight,
  Landmark,
  StickyNote,
  CalendarCheck2,
  LineChart,
  BarChart2,
  Bot,
  Settings,
} from 'lucide-react'

/**
 * Single Centralized Navigation Configuration
 * Shared identically by Desktop Sidebar and Mobile Bottom Navigation.
 */
export const PRIMARY_NAVIGATION = [
  {
    id: 'overview',
    to: '/',
    label: 'Overview',
    mobileLabel: 'Overview',
    subtitle: 'Complete financial position',
    icon: LayoutDashboard,
    showInMobile: true,
    aliases: ['/dashboard'],
  },
  {
    id: 'transactions',
    to: '/transactions',
    label: 'Transactions',
    mobileLabel: 'Txns',
    subtitle: 'Ledger, imports & history',
    icon: ArrowLeftRight,
    showInMobile: true,
    aliases: ['/past-expenses', '/statements'],
  },
  {
    id: 'loans',
    to: '/loans',
    label: 'Loan Management',
    mobileLabel: 'Loans',
    subtitle: 'Loans, EMIs, charges & prepayments',
    icon: Landmark,
    showInMobile: false,
    aliases: [],
  },
  {
    id: 'notes',
    to: '/notes',
    label: 'Notes & Files',
    mobileLabel: 'Notes',
    subtitle: 'PDFs, images, docs, PPTs & notes',
    icon: StickyNote,
    showInMobile: false,
    aliases: [],
  },
  {
    id: 'planning',
    to: '/planning',
    label: 'Planning',
    mobileLabel: 'Planning',
    subtitle: 'Budgets, goals, debts & bills',
    icon: CalendarCheck2,
    showInMobile: true,
    aliases: ['/budgets', '/goals', '/debts', '/bills', '/reminders', '/splitwise'],
  },
  {
    id: 'investments',
    to: '/investments',
    label: 'Investments & Wealth',
    mobileLabel: 'Wealth',
    subtitle: 'Portfolio, SIPs & net worth',
    icon: LineChart,
    showInMobile: true,
    aliases: ['/mutual-funds', '/sips', '/net-worth'],
  },
  {
    id: 'reports',
    to: '/reports',
    label: 'Reports & Insights',
    mobileLabel: 'Reports',
    subtitle: 'Analytics, forecast & tax',
    icon: BarChart2,
    showInMobile: false,
    aliases: ['/financial-planning'],
  },
  {
    id: 'ai-assistant',
    to: '/ai-copilot',
    label: 'AI Assistant',
    mobileLabel: 'AI',
    subtitle: 'Ask finances & scan',
    icon: Bot,
    showInMobile: true,
    aliases: [],
  },
]

export const SECONDARY_NAVIGATION = [
  {
    id: 'settings',
    to: '/settings',
    label: 'Settings',
    subtitle: 'Categories, security & backup',
    icon: Settings,
    aliases: [],
  },
]

export function isNavItemActive(item, pathname) {
  if (item.to === '/') {
    return pathname === '/' || pathname === '/dashboard'
  }
  if (pathname === item.to || pathname.startsWith(`${item.to}/`)) {
    return true
  }
  return Array.isArray(item.aliases) && item.aliases.some((alias) => pathname === alias || pathname.startsWith(`${alias}/`))
}
