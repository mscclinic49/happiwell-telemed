'use client'

import { thDate } from '@/lib/date'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { useAuth } from '@/lib/auth-context'
import { supabase } from '@/lib/supabase'
import {
  IconCalendarClock, IconPill, IconVideo, IconMessageCircle2, IconStethoscope,
  IconBook2, IconChevronRight, IconHistory,
  IconMapPin, IconPhone, IconBrandLine,
} from '@tabler/icons-react'
import { AppointmentTicket, type TicketAppointment } from '@/components/AppointmentTicket'
import { LineNotifyButton } from '@/components/LineNotifyButton'
import { bkkDate, bkkTime, dateLabel, DAY_LONG, dayOfWeek, CANCEL_LEAD_MINUTES, JOIN_EARLY_MINUTES } from '@/lib/slots'

type Prescription = { id: string; issued_at: string; hw_doctors: { full_name: string } | null }
function minutesUntil(iso: string, now: number) {
  return Math.round((new Date(iso).getTime() - now) / 60_000)
}

function untilLabel(mins: number) {
  if (mins <= 0) return 'ถึงเวลานัดแล้ว'
  if (mins < 60) return `อีก ${mins} นาที`
  const h = Math.floor(mins / 60)
  if (h < 24) return `อีก ${h} ชั่วโมง`
  return `อีก ${Math.round(h / 24)} วัน`
}

function NextAppointment({ appt, live, now, onCancelled }: {
  appt: TicketAppointment; live: boolean; now: number; onCancelled: (id: string) => void
}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mins = minutesUntil(appt.scheduled_at, now)
  const canJoin = live || mins <= JOIN_EARLY_MINUTES
  const canCancel = mins >= CANCEL_LEAD_MINUTES

  async function cancel() {
    setBusy(true); setError(null)
    const res = await fetch('/api/appointments/cancel', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appointmentId: appt.id }),
    })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setError(data.error ?? 'ยกเลิกไม่สำเร็จ'); return }
    onCancelled(appt.id)
  }

  return (
    <AppointmentTicket appt={appt} live={live}>
      {canJoin ? (
        <Link href={`/consult/${appt.id}`}
          className="flex items-center justify-center gap-2 w-full py-3 rounded-full font-semibold text-[var(--hw-on-primary)] bg-[var(--hw-primary)] hover:opacity-90 transition-opacity">
          <IconVideo size={18} />{live ? 'เข้าห้องปรึกษาเลย' : 'เข้าห้องรอแพทย์'}
        </Link>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-[12px] bg-[var(--background)] px-4 py-3">
          <div>
            <div className="text-sm font-semibold">{untilLabel(mins)}</div>
            <div className="text-xs text-[var(--muted)]">{`ปุ่มเข้าห้องจะเปิด ${JOIN_EARLY_MINUTES} นาทีก่อนเวลานัด`}</div>
          </div>
          <IconVideo size={22} className="text-[var(--muted)] flex-shrink-0" />
        </div>
      )}

      {!canJoin && appt.source !== 'docdesk' && (
        <div className="mt-3"><LineNotifyButton appointmentId={appt.id} compact /></div>
      )}

      {canCancel && !confirming && (
        <button onClick={() => setConfirming(true)}
          className="mt-3 w-full text-center text-xs font-medium text-[var(--muted)] hover:text-red-600">
          {'ยกเลิกนัดนี้'}
        </button>
      )}
      {confirming && (
        <div className="mt-3 rounded-[12px] bg-[var(--hw-red-bg)] p-3">
          <p className="text-sm mb-2.5">{'ยืนยันยกเลิกนัดนี้? ช่วงเวลานี้จะเปิดให้คนอื่นจองได้'}</p>
          {error && <p role="alert" className="text-xs text-red-700 mb-2">{error}</p>}
          <div className="flex gap-2">
            <button onClick={cancel} disabled={busy}
              className="flex-1 py-2 rounded-full text-sm font-semibold text-white bg-red-600 disabled:opacity-60">
              {busy ? 'กำลังยกเลิก' : 'ยกเลิกนัด'}
            </button>
            <button onClick={() => { setConfirming(false); setError(null) }}
              className="flex-1 py-2 rounded-full text-sm font-semibold border border-[var(--border)] bg-[var(--card-bg)]">
              {'เก็บนัดไว้'}
            </button>
          </div>
        </div>
      )}
    </AppointmentTicket>
  )
}

export default function Dashboard() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const [firstName, setFirstName] = useState('')
  const [upcoming, setUpcoming] = useState<TicketAppointment[]>([])
  const [activeRooms, setActiveRooms] = useState<Set<string>>(new Set())
  const [doctorFaces, setDoctorFaces] = useState<string[]>([])
  const [latestRx, setLatestRx] = useState<Prescription | null>(null)
  const [loadingData, setLoadingData] = useState(true)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (authLoading) return
    if (!user) { router.push('/welcome'); return }

    async function load() {
      const since = new Date(Date.now() - 60 * 60_000).toISOString()
      const [profileRes, apptRes, rxRes, docRes] = await Promise.all([
        supabase.from('hw_users').select('first_name').eq('id', user!.id).single(),
        supabase.from('hw_appointments')
          .select('id, scheduled_at, status, symptoms, duration_minutes, source, hw_doctors(full_name, specialty, avatar_url)')
          .eq('user_id', user!.id)
          .in('status', ['pending', 'confirmed'])
          .gte('scheduled_at', since)
          .order('scheduled_at', { ascending: true }).limit(5),
        supabase.from('hw_rx')
          .select('id, issued_at:created_at, hw_doctors(full_name)')
          .eq('patient_id', user!.id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('hw_doctors').select('avatar_url').eq('is_active', true).not('avatar_url', 'is', null).limit(3),
      ])

      const profile = profileRes.data as { first_name: string | null } | null
      if (profile?.first_name) setFirstName(profile.first_name)
      const appts = (apptRes.data as unknown as TicketAppointment[]) || []
      setUpcoming(appts)
      setDoctorFaces(((docRes.data ?? []) as { avatar_url: string }[]).map(d => d.avatar_url))

      if (appts.length > 0) {
        const { data: rooms } = await supabase
          .from('hw_consultations')
          .select('appointment_id')
          .in('appointment_id', appts.map(a => a.id))
          .not('room_url', 'is', null)
        if (rooms?.length) setActiveRooms(new Set(rooms.map(r => r.appointment_id)))
      }
      if (rxRes.data) setLatestRx(rxRes.data as unknown as Prescription)

      setLoadingData(false)
    }
    load()

    // แพทย์เปิดห้อง → การ์ดเปลี่ยนเป็น "แพทย์รออยู่ในห้อง" ทันที
    const ch = supabase.channel('patient-consult-watch')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'hw_consultations' }, payload => {
        const apptId = (payload.new as { appointment_id: string }).appointment_id
        setActiveRooms(prev => new Set([...prev, apptId]))
      })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [user, authLoading, router])

  if (authLoading || loadingData) {
    return (
      <div className="max-w-lg mx-auto px-5 py-6 space-y-4">
        <div className="h-12 w-48 rounded-[10px] bg-[var(--card-bg)] animate-pulse" />
        <div className="h-64 rounded-[18px] bg-[var(--card-bg)] border border-[var(--border)] animate-pulse" />
        <div className="h-28 rounded-[14px] bg-[var(--card-bg)] border border-[var(--border)] animate-pulse" />
      </div>
    )
  }

  const today = bkkDate(new Date(now))
  const [next, ...later] = upcoming

  return (
    <div className="max-w-lg lg:max-w-5xl mx-auto px-5 py-6 lg:py-8 pb-10 space-y-6">

      {/* Greeting */}
      <header>
        <h1 className="hw-title">{'สวัสดี '}{firstName && <span className="hw-grad-text">{`คุณ${firstName}`}</span>}</h1>
        <p className="text-sm text-[var(--muted)]">{`วัน${DAY_LONG[dayOfWeek(today)]} ${thDate(today)}`}</p>
      </header>

      {/* คอม: นัดซ้าย สุขภาพขวา · มือถือ: เรียงลงมา */}
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-8 items-start">
      <div className="space-y-6 min-w-0">
      {/* ── นัดถัดไป หรือชวนนัด ── */}
      {next ? (
        <section aria-labelledby="next-appt">
          <h2 id="next-appt" className="sr-only">{'นัดหมายถัดไป'}</h2>
          <NextAppointment appt={next} live={activeRooms.has(next.id)} now={now}
            onCancelled={id => setUpcoming(prev => prev.filter(a => a.id !== id))} />
        </section>
      ) : (
        <section className="rounded-[24px] hw-hero p-6 overflow-hidden relative">
          <div className="flex -space-x-3 mb-4">
            {doctorFaces.map((src, i) => (
              <Image key={i} src={src} alt="" width={44} height={44}
                className="rounded-full object-cover object-top border-2 border-white" style={{ width: 44, height: 44 }} />
            ))}
          </div>
          <h2 className="font-display text-xl font-semibold mb-1">{'ปรึกษาแพทย์ผ่านวิดีโอ จากที่บ้าน'}</h2>
          <p className="text-sm opacity-85 mb-5">{'เลือกแพทย์ วัน และเวลาที่สะดวก ใช้เวลาจองไม่ถึงนาที'}</p>
          <div className="flex gap-2">
            <Link href="/doctors" className="flex-1 flex items-center justify-center gap-2 py-3 rounded-[14px] font-display bg-white text-[#2F3FA8] font-semibold text-sm">
              <IconStethoscope size={18} />{'นัดแพทย์'}
            </Link>
            <Link href="/chat" className="flex items-center justify-center gap-2 px-4 py-3 rounded-[14px] font-display border border-white/40 font-semibold text-sm">
              <IconMessageCircle2 size={18} />{'ถามคลินิก'}
            </Link>
          </div>
        </section>
      )}

      {/* ── นัดอื่นที่กำลังจะถึง ── */}
      {later.length > 0 && (
        <section>
          <h2 className="font-semibold text-base mb-2.5">{'นัดอื่นที่กำลังจะถึง'}</h2>
          <ul className="rounded-[14px] border border-[var(--border)] bg-[var(--card-bg)] divide-y divide-[var(--border)]">
            {later.map(a => {
              const d = bkkDate(new Date(a.scheduled_at))
              return (
                <li key={a.id} className="flex items-center gap-3 px-4 py-3">
                  <IconCalendarClock size={18} className="text-[var(--hw-accent)] flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold">{`${dateLabel(d)} ${bkkTime(a.scheduled_at)} น.`}</div>
                    <div className="text-xs text-[var(--muted)] truncate">{a.hw_doctors?.full_name}</div>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {next && (
        <Link href="/doctors" className="flex items-center gap-3 rounded-[14px] border border-[var(--border)] bg-[var(--card-bg)] px-4 py-3.5 hover:border-[var(--hw-accent)] transition-colors">
          <IconStethoscope size={20} className="text-[var(--hw-accent)]" />
          <span className="flex-1 text-sm font-semibold">{'นัดแพทย์เพิ่ม'}</span>
          <IconChevronRight size={16} className="text-[var(--muted)]" />
        </Link>
      )}

      </div>
      <div className="space-y-6 min-w-0">
      {/* ── สมุดสุขภาพ (เล่มเดียวกับใน LINE) ── */}
      <Link href="/health-book" className="flex items-center gap-4 rounded-[20px] border border-[var(--border)] bg-[var(--card-bg)] p-5 hover:border-[var(--hw-accent)] transition-colors">
        <span className="w-12 h-12 rounded-full bg-[var(--hw-accent-bg)] text-[var(--hw-accent)] flex items-center justify-center flex-shrink-0"><IconBook2 size={24} /></span>
        <span className="flex-1 min-w-0">
          <span className="block font-semibold">{'สมุดสุขภาพ'}</span>
          <span className="block text-sm text-[var(--muted)]">{'ความดัน น้ำตาล ยา วัคซีน ผลแล็บ'}</span>
        </span>
        <IconChevronRight size={18} className="text-[var(--muted)]" />
      </Link>

      {/* ── ใบสั่งยาล่าสุด ── */}
      {latestRx && (
        <section>
          <div className="flex items-center gap-2 mb-3">
            <IconPill size={16} className="text-[var(--hw-accent)]" />
            <h2 className="font-semibold text-base">{'ใบสั่งยาล่าสุด'}</h2>
          </div>
          <Link href="/prescriptions"
            className="flex items-center gap-4 bg-[var(--card-bg)] border border-[var(--border)] rounded-[14px] p-4 hover:border-[var(--hw-accent)]/30 transition-colors">
            <div className="w-10 h-10 rounded-full bg-[var(--hw-peach-bg)] flex items-center justify-center flex-shrink-0">
              <IconPill size={18} className="text-[var(--hw-orange)]" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold">{'ใบสั่งยา'}</div>
              <div className="text-xs text-[var(--muted)]">
                {latestRx.hw_doctors?.full_name} · {thDate(latestRx.issued_at)}
              </div>
            </div>
            <span className="text-xs text-[var(--hw-accent)] font-medium flex-shrink-0">{'ดู →'}</span>
          </Link>
        </section>
      )}

      <Link href="/history" className="flex items-center gap-3 rounded-[14px] border border-[var(--border)] bg-[var(--card-bg)] px-4 py-3.5 text-sm font-semibold hover:border-[var(--hw-accent)] transition-colors">
        <IconHistory size={20} className="text-[var(--hw-accent)]" />{'ดูประวัติการปรึกษาทั้งหมด'}<IconChevronRight size={14} className="ml-auto" />
      </Link>

      </div>
      </div>

      {/* ── คลินิก ── */}
      <footer className="border-t border-[var(--border)] pt-5 text-xs text-[var(--muted)] space-y-2">
        <div className="font-semibold text-sm text-[var(--foreground)]">{'แฮปปี้เวลล์ คลินิกเวชกรรม'}</div>
        <div>{'ใบอนุญาตประกอบกิจการ 10101035068'}</div>
        <div>{'จ.–ศ. 08:00–18:00 น. (พัก 12:00–13:00) ส.–อา. 08:00–12:00 น.'}</div>
        <div className="flex flex-wrap gap-2 pt-1">
          <a href="tel:020004586" className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--border)] text-[var(--foreground)]"><IconPhone size={14} />{'02-000-4586'}</a>
          <a href="https://line.me/R/ti/p/@p49clinic" target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--border)] text-[var(--foreground)]"><IconBrandLine size={14} />{'@p49clinic'}</a>
          <a href="https://maps.app.goo.gl/vyo3zyNqkSrcYMmC8" target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--border)] text-[var(--foreground)]"><IconMapPin size={14} />{'แผนที่คลินิก'}</a>
        </div>
      </footer>
    </div>
  )
}
