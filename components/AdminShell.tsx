'use client'

import { thDateTime } from '@/lib/date'
import { useEffect, useState, useCallback, useRef } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { createBrowserClient } from '@supabase/ssr'
import { useAuth } from '@/lib/auth-context'
import {
  IconMessageCircle2, IconCalendarClock, IconStethoscope,
  IconPill, IconLogout, IconMenu2, IconX, IconLayoutDashboard,
  IconUsers, IconBell, IconShieldOff,
  IconVaccine, IconTestPipe, IconNotes, IconChevronRight, IconMedicineSyrup,
} from '@tabler/icons-react'

const NAV = [
  { href: '/admin',               label: 'ภาพรวม',  Icon: IconLayoutDashboard, exact: true },
  { href: '/admin/chat',          label: 'แชท',      Icon: IconMessageCircle2 },
  { href: '/admin/appointments',  label: 'นัดหมาย',  Icon: IconCalendarClock  },
  { href: '/admin/doctors',       label: 'แพทย์',    Icon: IconStethoscope   },
  { href: '/admin/prescriptions', label: 'ใบสั่งยา', Icon: IconPill          },
  { href: '/admin/drugs',         label: 'คลังยา',   Icon: IconMedicineSyrup },
  { href: '/admin/patients',      label: 'คนไข้',    Icon: IconUsers         },
]

const sb = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

const LS_KEY = 'hw_admin_dismissed_notifs'

type Notif = {
  key: string        // unique: `${type}-${id}`
  patientId: string
  patientName: string
  type: 'kyc' | 'med' | 'vaccine' | 'lab' | 'history'
  detail: string
  createdAt: string
  href: string
}

const NOTIF_ICON: Record<Notif['type'], React.ElementType> = {
  kyc: IconShieldOff, med: IconPill, vaccine: IconVaccine, lab: IconTestPipe, history: IconNotes,
}
const NOTIF_LABEL: Record<Notif['type'], string> = {
  kyc: 'ยืนยันตัวตน', med: 'ยา', vaccine: 'วัคซีน', lab: 'ผลตรวจ', history: 'ประวัติ',
}

function getDismissed(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(LS_KEY) ?? '[]')) } catch { return new Set() }
}
function saveDismissed(s: Set<string>) {
  localStorage.setItem(LS_KEY, JSON.stringify([...s]))
}

function useUnreadChat(userId: string | undefined) {
  const [unread, setUnread] = useState(0)
  const refresh = useCallback(async () => {
    if (!userId) return
    const { count } = await sb.from('hw_messages')
      .select('id', { count: 'exact', head: true })
      .neq('sender_id', userId).is('read_at', null)
    setUnread(count ?? 0)
  }, [userId])
  useEffect(() => {
    refresh()
    const ch = sb.channel('admin-unread')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hw_messages' }, refresh)
      .subscribe()
    return () => { sb.removeChannel(ch) }
  }, [refresh])
  return unread
}

function usePending() {
  const [allNotifs, setAllNotifs] = useState<Notif[]>([])
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())

  useEffect(() => { setDismissed(getDismissed()) }, [])

  const refresh = useCallback(async () => {
    const [kyc, med, vac, lab, hist] = await Promise.all([
      sb.from('hw_identity_verifications').select('id, submitted_at, user_id').eq('status', 'pending').order('submitted_at', { ascending: false }).limit(20),
      sb.from('hw_medications').select('id, name, created_at, user_id').eq('status', 'pending').order('created_at', { ascending: false }).limit(20),
      sb.from('hw_vaccines').select('id, vaccine_name, created_at, user_id').eq('status', 'pending').order('created_at', { ascending: false }).limit(20),
      sb.from('hw_lab_results').select('id, test_name, created_at, user_id').eq('approval_status', 'pending').order('created_at', { ascending: false }).limit(20),
      sb.from('hw_medical_history').select('id, chief_complaint, created_at, user_id').eq('status', 'pending').order('created_at', { ascending: false }).limit(20),
    ])

    const raw = [
      ...(kyc.data ?? []).map(r => ({ id: r.id, type: 'kyc' as const, detail: 'ยืนยันบัตรประชาชน', createdAt: r.submitted_at, user_id: r.user_id })),
      ...(med.data ?? []).map(r => ({ id: r.id, type: 'med' as const, detail: (r as { name: string }).name, createdAt: r.created_at, user_id: r.user_id })),
      ...(vac.data ?? []).map(r => ({ id: r.id, type: 'vaccine' as const, detail: (r as { vaccine_name: string }).vaccine_name, createdAt: r.created_at, user_id: r.user_id })),
      ...(lab.data ?? []).map(r => ({ id: r.id, type: 'lab' as const, detail: (r as { test_name: string }).test_name, createdAt: r.created_at, user_id: r.user_id })),
      ...(hist.data ?? []).map(r => ({ id: r.id, type: 'history' as const, detail: (r as { chief_complaint: string | null }).chief_complaint ?? 'ประวัติ', createdAt: r.created_at, user_id: r.user_id })),
    ]

    if (raw.length === 0) { setAllNotifs([]); return }

    const uniqueIds = [...new Set(raw.map(r => r.user_id))]
    const { data: users } = await sb.from('hw_users').select('id, full_name, first_name').in('id', uniqueIds)
    const nameMap = Object.fromEntries((users ?? []).map(u => [u.id, u.full_name || u.first_name || '—']))

    const notifs = raw
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 20)
      .map(r => ({
        key: `${r.type}-${r.id}`,
        patientId: r.user_id,
        patientName: nameMap[r.user_id] ?? '—',
        type: r.type,
        detail: r.detail ?? '—',
        createdAt: r.createdAt,
        href: `/admin/patients/${r.user_id}?tab=${r.type}`,
      }))

    setAllNotifs(notifs)

    // clean up dismissed keys that no longer exist in pending
    const existingKeys = new Set(notifs.map(n => n.key))
    setDismissed(prev => {
      const cleaned = new Set([...prev].filter(k => existingKeys.has(k)))
      saveDismissed(cleaned)
      return cleaned
    })
  }, [])

  useEffect(() => {
    refresh()
    const t = setInterval(refresh, 30000)
    return () => clearInterval(t)
  }, [refresh])

  const dismiss = useCallback((key: string) => {
    setDismissed(prev => {
      const next = new Set(prev)
      next.add(key)
      saveDismissed(next)
      return next
    })
  }, [])

  const visible = allNotifs.filter(n => !dismissed.has(n.key))
  return { notifs: visible, count: visible.length, dismiss }
}

function BellDropdown({
  count, notifs, onNavigate,
}: {
  count: number; notifs: Notif[]; onNavigate: (key: string, href: string) => void
}) {
  return (
    <div className="absolute right-0 top-full mt-2 w-80 bg-[var(--card-bg)] border border-[var(--border)] rounded-[16px] shadow-xl z-50 overflow-hidden">
      <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
        <span className="font-bold text-sm">{'การแจ้งเตือน'}</span>
        {count > 0 && <span className="text-xs bg-red-500 text-white px-2 py-0.5 rounded-full">{count} รายการ</span>}
      </div>
      <div className="overflow-y-auto max-h-80">
        {notifs.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-[var(--muted)]">{'ไม่มีการแจ้งเตือน'}</div>
        ) : notifs.map(n => {
          const Icon = NOTIF_ICON[n.type]
          return (
            <button key={n.key} type="button"
              onClick={() => onNavigate(n.key, n.href)}
              className="w-full flex items-start gap-3 px-4 py-3 hover:bg-[var(--background)] transition-colors border-b border-[var(--border)] last:border-0 text-left">
              <div className="w-7 h-7 rounded-full bg-[var(--hw-warn-bg)] flex items-center justify-center flex-shrink-0 mt-0.5">
                <Icon size={13} className="text-[var(--hw-warn)]" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold truncate text-[var(--foreground)]">{n.patientName}</div>
                <div className="text-xs text-[var(--muted)] truncate">
                  <span className="text-[var(--hw-warn)] font-medium">{NOTIF_LABEL[n.type]}</span>{' · '}{n.detail}
                </div>
                <div className="text-xs text-[var(--muted)] mt-0.5">
                  {thDateTime(n.createdAt)}
                </div>
              </div>
              <IconChevronRight size={13} className="text-[var(--muted)] mt-1 flex-shrink-0" />
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const [checking, setChecking] = useState(true)
  const [adminName, setAdminName] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [bellOpen, setBellOpen] = useState(false)
  const bellRef = useRef<HTMLDivElement>(null)
  const { count: pendingCount, notifs, dismiss } = usePending()
  const unreadChat = useUnreadChat(user?.id)

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (bellOpen && bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setBellOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [bellOpen])

  useEffect(() => {
    if (loading) return
    if (!user) { router.replace('/login'); return }
    sb.from('hw_users').select('role, first_name, full_name').eq('id', user.id).single()
      .then(({ data }) => {
        if (data?.role !== 'admin' && data?.role !== 'superadmin') { router.replace('/'); return }
        setAdminName(data.full_name || data.first_name || 'Admin')
        setChecking(false)
      })
  }, [user, loading])

  async function signOut() { await sb.auth.signOut(); router.replace('/login') }

  if (loading || checking) return (
    <div className="h-screen flex items-center justify-center bg-[var(--background)]">
      <div className="w-8 h-8 border-4 border-[var(--hw-accent)] border-t-transparent rounded-full animate-spin" />
    </div>
  )

  const bellJsx = (
    <div ref={bellRef} className="relative">
      <button onClick={() => setBellOpen(v => !v)}
        className="relative p-2.5 rounded-[10px] text-[var(--muted)] hover:text-[var(--hw-accent)] hover:bg-[var(--hw-accent-bg)] transition-colors flex items-center justify-center">
        <IconBell size={24} />
        {pendingCount > 0 && (
          <span className="absolute top-1 right-1 w-5 h-5 bg-red-500 text-white text-xs font-bold rounded-full flex items-center justify-center animate-pulse">
            {pendingCount > 9 ? '9+' : pendingCount}
          </span>
        )}
      </button>
      {bellOpen && (
        <BellDropdown
          count={pendingCount} notifs={notifs}
          onNavigate={(key, href) => {
            dismiss(key)
            setBellOpen(false)
            router.push(href)
          }}
        />
      )}
    </div>
  )

  const navLinks = (onClick?: () => void) => (
    <>
      {NAV.map(({ href, label, Icon, exact }) => {
        const active = exact ? pathname === href : pathname.startsWith(href)
        return (
          <Link key={href} href={href} onClick={onClick}
            className={`font-display flex items-center gap-3 px-4 py-3 rounded-[10px] text-sm font-medium transition-colors
              ${active ? 'bg-[var(--hw-accent-bg)] text-[var(--hw-accent)] font-semibold' : 'text-[var(--muted)] hover:bg-[var(--hw-accent-bg)] hover:text-[var(--foreground)]'}`}>
            <Icon size={19} />
            {label}
            {href === '/admin/patients' && pendingCount > 0 && (
              <span className="ml-auto text-xs bg-red-500 text-white rounded-full px-1.5 py-0.5 min-w-[18px] text-center leading-none">
                {pendingCount}
              </span>
            )}
            {href === '/admin/chat' && unreadChat > 0 && (
              <span className="ml-auto text-xs bg-red-500 text-white rounded-full px-1.5 py-0.5 min-w-[18px] text-center leading-none animate-pulse">
                {unreadChat}
              </span>
            )}
          </Link>
        )
      })}
    </>
  )

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--background)]">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex flex-col w-60 flex-shrink-0 bg-[var(--card-bg)] border-r border-[var(--border)]">
        <div className="px-5 pt-4 pb-3 border-b border-[var(--border)]">
          <Image src="/logo-hc.png" alt="HappiWell Clinic" width={148} height={58} className="object-contain" priority />
          <div className="text-xs text-[var(--muted)] mt-1">{'แผงควบคุมแอดมิน'}</div>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navLinks()}
        </nav>
        <div className="px-4 py-4 border-t border-[var(--border)]">
          <div className="text-xs text-[var(--muted)] mb-3 truncate">{adminName}</div>
          <button onClick={signOut} className="flex items-center gap-2 text-xs text-[var(--muted)] hover:text-red-500 transition-colors">
            <IconLogout size={15} />{'ออกจากระบบ'}
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="md:hidden fixed top-0 inset-x-0 z-30 bg-[var(--card-bg)] border-b border-[var(--border)] flex items-center px-4 h-14">
        <button onClick={() => setSidebarOpen(true)} className="p-1.5 -ml-1.5 mr-3">
          <IconMenu2 size={22} className="text-[var(--muted)]" />
        </button>
        <span className="flex-1 flex items-center gap-2">
          <Image src="/logo-hc.png" alt="HappiWell Clinic" width={104} height={41} className="object-contain" priority />
          <span className="text-[var(--muted)] text-xs">{'แอดมิน'}</span>
        </span>
        <div className="mr-1">{bellJsx}</div>
        <button onClick={signOut} className="text-[var(--muted)] hover:text-red-500 ml-1">
          <IconLogout size={18} />
        </button>
      </div>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <>
          <div className="md:hidden fixed inset-0 z-40 bg-black/50" onClick={() => setSidebarOpen(false)} />
          <aside className="md:hidden fixed left-0 top-0 bottom-0 z-50 w-64 bg-[var(--card-bg)] border-r border-[var(--border)] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]">
              <div>
                <Image src="/logo-hc.png" alt="HappiWell Clinic" width={128} height={50} className="object-contain" />
                <div className="text-xs text-[var(--muted)]">{'แผงควบคุมแอดมิน'}</div>
              </div>
              <button onClick={() => setSidebarOpen(false)} className="p-1.5 text-[var(--muted)]"><IconX size={18} /></button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">{navLinks(() => setSidebarOpen(false))}</nav>
            <div className="px-4 py-4 border-t border-[var(--border)]">
              <div className="text-xs text-[var(--muted)] mb-3 truncate">{adminName}</div>
              <button onClick={signOut} className="flex items-center gap-2 text-xs text-[var(--muted)] hover:text-red-500 transition-colors">
                <IconLogout size={15} />{'ออกจากระบบ'}
              </button>
            </div>
          </aside>
        </>
      )}

      {/* Floating bell — desktop only */}
      <div className="hidden md:block fixed top-4 right-4 z-40">
        {bellJsx}
      </div>

      <main className="flex-1 overflow-y-auto pt-14 md:pt-0">{children}</main>
    </div>
  )
}
