'use client'

import { thDate, thTime } from '@/lib/date'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createBrowserClient } from '@supabase/ssr'
import { useAuth } from '@/lib/auth-context'
import { ConsultChat } from '@/components/ConsultChat'
import { DoctorHealthBook } from '@/components/DoctorHealthBook'
import { RxEditor } from '@/components/RxEditor'
import { newItem, saveRx, type RxItem } from '@/lib/rx'
import {
  IconArrowLeft, IconPill, IconMessage2, IconPrinter, IconBook2,
  IconCheck, IconUser, IconPhone, IconVideo,
} from '@tabler/icons-react'

const sb = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

type Appt = {
  id: string; scheduled_at: string; status: string
  symptoms: string | null; notes: string | null
  hw_users: {
    id: string; full_name: string | null; first_name: string | null
    date_of_birth: string | null; gender: string | null
    phone: string | null; allergies: string | null
    blood_type: string | null; weight: number | null; height: number | null
  } | null
  hw_doctors: { id: string } | null
}

type Vitals = {
  bp_systolic: number | null; bp_diastolic: number | null; pulse: number | null
  rr: number | null; spo2: number | null; temperature: number | null; dtx: number | null
  drug_allergy: string | null; cc: string | null
}

const STATUS_LABEL: Record<string, string> = {
  pending: 'รอยืนยัน', confirmed: 'ยืนยันแล้ว', completed: 'เสร็จสิ้น', cancelled: 'ยกเลิก',
}
const STATUS_CLS: Record<string, string> = {
  pending: 'bg-[var(--hw-yellow-bg)] text-[var(--hw-warn)]', confirmed: 'bg-[var(--hw-accent-bg)] text-[var(--hw-accent)]',
  completed: 'bg-[var(--hw-ok-bg)] text-[var(--hw-ok)]', cancelled: 'bg-[var(--hw-red-bg)] text-red-700',
}
const GENDER: Record<string, string> = { male: 'ชาย', female: 'หญิง', other: 'อื่น' }

function calcAge(dob: string | null) {
  if (!dob) return null
  return Math.floor((Date.now() - new Date(dob).getTime()) / (365.25 * 24 * 3600 * 1000))
}

export default function ConsultationPage() {
  const { id: apptId } = useParams<{ id: string }>()
  const router = useRouter()
  const { user } = useAuth()

  const [appt, setAppt] = useState<Appt | null>(null)
  const [doctorId, setDoctorId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [updatingStatus, setUpdatingStatus] = useState(false)

  // Video call
  const [roomUrl, setRoomUrl] = useState<string | null>(null)
  const [roomExists, setRoomExists] = useState(false)
  const [identityConfirmed, setIdentityConfirmed] = useState(false)
  const [startingCall, setStartingCall] = useState(false)
  const [callError, setCallError] = useState<string | null>(null)

  // Rx
  const [diagnosis, setDiagnosis] = useState('')
  const [rxNotes, setRxNotes] = useState('')
  const [rxItems, setItemsRaw] = useState<RxItem[]>([])
  const [dirty, setDirty] = useState(false)
  const [rxError, setRxError] = useState<string | null>(null)
  const [askCancel, setAskCancel] = useState(false)
  const setRxItems = (v: RxItem[]) => { setItemsRaw(v); setDirty(true) }
  const [savingRx, setSavingRx] = useState(false)
  const [rxSaved, setRxSaved] = useState(false)
  const [existingRxId, setExistingRxId] = useState<string | null>(null)

  const [tab, setTab] = useState<'video' | 'rx'>('video')
  const [side, setSide] = useState<'rx' | 'book' | 'chat'>('rx')
  const [vitals, setVitals] = useState<Vitals | null>(null)

  // Load appointment + doctor
  useEffect(() => {
    if (!user) return
    Promise.all([
      sb.from('hw_doctors').select('id').eq('user_id', user.id).single(),
      sb.from('hw_appointments')
        .select('id, scheduled_at, status, symptoms, notes, hw_users(id,full_name,first_name,date_of_birth,gender,phone,allergies,blood_type,weight,height), hw_doctors(id)')
        .eq('id', apptId).single(),
    ]).then(([doc, apptRes]) => {
      if (doc.data) setDoctorId(doc.data.id)
      if (apptRes.data) {
        setAppt(apptRes.data as unknown as Appt)
        const patientId = (apptRes.data as unknown as Appt).hw_users?.id
        if (patientId) {
          sb.from('hw_vitals')
            .select('bp_systolic,bp_diastolic,pulse,rr,spo2,temperature,dtx,drug_allergy,cc')
            .eq('patient_id', patientId)
            .order('recorded_at', { ascending: false }).limit(1).maybeSingle()
            .then(({ data }) => { if (data) setVitals(data as Vitals) })
        }
      }
      setLoading(false)
    })
  }, [user, apptId])

  // Load existing room URL
  useEffect(() => {
    if (!apptId) return
    // ห้องเป็น private — ไม่ฝัง URL ตรง ๆ แต่จำไว้ว่าเคยเปิดห้องแล้ว (กดเพื่อรับ token ใหม่)
    sb.from('hw_consultations').select('room_url, identity_verified_at').eq('appointment_id', apptId)
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => {
        if (data?.room_url) setRoomExists(true)
        if (data?.identity_verified_at) setIdentityConfirmed(true)
      })
  }, [apptId])

  // Load existing Rx
  useEffect(() => {
    if (!doctorId || !apptId) return
    sb.from('hw_rx')
      .select('id, diagnosis, notes, hw_rx_items(icode, unit, drug_name, dosage, frequency, duration, instructions, quantity, sort_order)')
      .eq('appointment_id', apptId).eq('doctor_id', doctorId).maybeSingle()
      .then(({ data }) => {
        if (!data) return
        setExistingRxId(data.id)
        setDiagnosis(data.diagnosis ?? '')
        setRxNotes(data.notes ?? '')
        type Row = { [K in keyof RxItem]?: string | null } & { quantity: number | null; sort_order: number }
        const rows = (data as unknown as { hw_rx_items: Row[] }).hw_rx_items ?? []
        setItemsRaw([...rows].sort((a, b) => a.sort_order - b.sort_order).map(i => newItem({
          icode: i.icode ?? null, unit: i.unit ?? null, drug_name: i.drug_name ?? '', dosage: i.dosage ?? '', frequency: i.frequency ?? '',
          duration: i.duration ?? '', instructions: i.instructions ?? '', quantity: i.quantity != null ? String(i.quantity) : '',
        })))
      })
  }, [doctorId, apptId])

  async function startCall() {
    if (!identityConfirmed) { setCallError('กรุณายืนยันตัวตนคนไข้ก่อนเริ่มวิดีโอคอล'); return }
    setStartingCall(true)
    setCallError(null)
    try {
      const res = await fetch('/api/video/create-room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appointmentId: apptId }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'เกิดข้อผิดพลาด')

      // บันทึกว่าแพทย์ยืนยันตัวตนคนไข้แล้ว (หลังมีห้อง)
      const vr = await fetch('/api/consultation/verify-identity', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appointmentId: apptId }),
      })
      if (!vr.ok) { const d = await vr.json().catch(() => ({})); throw new Error(d.error ?? 'บันทึกการยืนยันตัวตนไม่สำเร็จ') }

      // ไม่ต้องรอ — ให้สถานะเป็น "ยืนยันแล้ว" เมื่อเริ่มคอล
      if (appt?.status === 'pending') {
        sb.from('hw_appointments').update({ status: 'confirmed' }).eq('id', apptId).then(() => {})
        setAppt(prev => prev ? { ...prev, status: 'confirmed' } : prev)
      }

      setRoomExists(true)
      setRoomUrl(`${json.roomUrl}?t=${json.token}`)
    } catch (e) {
      setCallError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด')
    }
    setStartingCall(false)
  }

  /** บันทึกใบสั่งยา — คืน false ถ้าไม่สำเร็จ (ข้อมูลเดิมในระบบยังอยู่ครบ) */
  async function handleSaveRx(): Promise<boolean> {
    setSavingRx(true); setRxError(null)
    try {
      setExistingRxId(await saveRx(sb, apptId, diagnosis, rxNotes, rxItems))
      setDirty(false); setRxSaved(true)
      setTimeout(() => setRxSaved(false), 2500)
      return true
    } catch (e) {
      setRxError(`บันทึกไม่สำเร็จ: ${e instanceof Error ? e.message : 'ลองใหม่อีกครั้ง'}`)
      return false
    } finally { setSavingRx(false) }
  }

  async function complete() {
    // มีของที่ยังไม่บันทึก: บันทึกก่อนเสมอ ใบสั่งยาจะได้ไม่หาย
    if (dirty && !(await handleSaveRx())) return
    setUpdatingStatus(true)
    const { error } = await sb.rpc('hw_complete_appointment', { p_appt: apptId })
    setUpdatingStatus(false)
    if (error) { setRxError(error.message); return }
    router.push('/doctor/appointments')
  }

  async function cancelAppt() {
    setUpdatingStatus(true)
    const { data, error } = await sb.from('hw_appointments').update({ status: 'cancelled', cancelled_reason: 'แพทย์ยกเลิกนัด', updated_at: new Date().toISOString() })
      .eq('id', apptId).in('status', ['pending', 'confirmed']).select('id')
    setUpdatingStatus(false); setAskCancel(false)
    if (error || !data?.length) { setRxError('ยกเลิกนัดไม่สำเร็จ ลองใหม่อีกครั้ง'); return }
    setAppt(prev => prev ? { ...prev, status: 'cancelled' } : prev)
  }

  if (loading) return (
    <div className="flex items-center justify-center py-20">
      <div className="w-8 h-8 border-4 border-[var(--hw-accent)] border-t-transparent rounded-full animate-spin" />
    </div>
  )
  if (!appt) return <div className="p-8 text-center text-[var(--muted)]">{'ไม่พบนัดหมาย'}</div>

  const patient = appt.hw_users
  const patientName = patient?.full_name || patient?.first_name || '—'
  const age = calcAge(patient?.date_of_birth ?? null)
  const dt = new Date(appt.scheduled_at)
  const active = appt.status === 'pending' || appt.status === 'confirmed'
  const allergy = vitals?.drug_allergy || patient?.allergies || ''

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 bg-[var(--card-bg)] border-b border-[var(--border)] flex-shrink-0">
        <button onClick={() => router.back()} className="p-1.5 -ml-1 text-[var(--muted)] hover:text-[var(--foreground)]">
          <IconArrowLeft size={20} />
        </button>
        <div className="flex-1 min-w-0">
          <div className="font-bold text-base truncate text-[var(--foreground)]">{patientName}</div>
          <div className="text-xs text-[var(--muted)]">
            {thDate(dt)} · {thTime(dt)}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {active && (askCancel ? (
            <>
              <button onClick={() => setAskCancel(false)} className="h-9 px-3 rounded-full text-sm text-[var(--muted)]">{'ไม่ยกเลิก'}</button>
              <button onClick={cancelAppt} disabled={updatingStatus} className="h-9 px-3.5 rounded-full text-sm font-semibold bg-red-600 !text-white disabled:opacity-50">{'ยืนยันยกเลิกนัด'}</button>
            </>
          ) : <button onClick={() => setAskCancel(true)} className="h-9 px-3 rounded-full text-sm text-[var(--muted)] hover:text-red-600">{'ยกเลิกนัด'}</button>)}
          {!askCancel && <span className={`text-xs font-semibold px-3 py-1.5 rounded-full ${STATUS_CLS[appt.status] ?? ''}`}>{STATUS_LABEL[appt.status]}</span>}
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden min-h-0">

        {/* LEFT: Patient info */}
        <aside className="hidden lg:flex flex-col w-64 flex-shrink-0 border-r border-[var(--border)] overflow-y-auto bg-[var(--card-bg)]">
          <div className="p-4 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-[var(--hw-accent)]/15 flex items-center justify-center flex-shrink-0">
                <IconUser size={22} className="text-[var(--hw-accent)]" />
              </div>
              <div className="min-w-0">
                <div className="font-semibold text-sm truncate text-[var(--foreground)]">{patientName}</div>
                <div className="text-xs text-[var(--muted)]">
                  {GENDER[patient?.gender ?? ''] ?? '—'}{age !== null ? ` · ${age} ปี` : ''}
                </div>
              </div>
            </div>

            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              {([
                ['เบอร์โทร', patient?.phone],
                ['กรุ๊ปเลือด', patient?.blood_type],
                ['น้ำหนัก', patient?.weight ? `${patient.weight} กก.` : null],
                ['ส่วนสูง', patient?.height ? `${patient.height} ซม.` : null],
              ] as const).filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className="contents"><dt className="text-[var(--muted)]">{k}</dt><dd className="font-medium text-right tabular-nums">{v}</dd></div>
              ))}
            </dl>

            {appt.symptoms && (
              <div className="bg-[var(--background)] rounded-[10px] p-3">
                <div className="text-xs font-semibold text-[var(--muted)] mb-1 uppercase tracking-wide">{'อาการ'}</div>
                <div className="text-xs text-[var(--foreground)]">{appt.symptoms}</div>
              </div>
            )}

            {/* Vitals */}
            {vitals && (
              <div className="border-t border-[var(--border)] pt-3 space-y-1.5">
                <div className="text-xs font-semibold text-[var(--muted)] mb-2">{'สัญญาณชีพ'}</div>
                {[
                  vitals.bp_systolic && vitals.bp_diastolic ? { label: 'ความดัน', value: `${vitals.bp_systolic}/${vitals.bp_diastolic}`, unit: 'mmHg' } : null,
                  vitals.pulse   ? { label: 'ชีพจร',    value: vitals.pulse,       unit: 'bpm'   } : null,
                  vitals.rr      ? { label: 'RR',        value: vitals.rr,          unit: '/min'  } : null,
                  vitals.spo2    ? { label: 'SpO2',      value: vitals.spo2,        unit: '%'     } : null,
                  vitals.temperature ? { label: 'อุณหภูมิ', value: vitals.temperature, unit: '°C' } : null,
                  vitals.dtx     ? { label: 'Dtx',       value: vitals.dtx,         unit: 'mg/dL' } : null,
                ].filter(Boolean).map(r => (
                  <div key={r!.label} className="flex justify-between items-baseline">
                    <span className="text-xs text-[var(--muted)]">{r!.label}</span>
                    <span className="text-xs font-semibold">{r!.value} <span className="text-[var(--muted)] font-normal">{r!.unit}</span></span>
                  </div>
                ))}
                {vitals.cc && (
                  <div className="bg-[var(--background)] rounded-[10px] p-2.5 mt-2">
                    <div className="text-xs font-semibold text-[var(--muted)] mb-1">{'อาการสำคัญ'}</div>
                    <div className="text-xs text-[var(--foreground)]">{vitals.cc}</div>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>

        {/* CENTER: Video call */}
        <div className={`flex flex-col flex-1 overflow-hidden min-w-0 ${tab === 'rx' ? 'hidden lg:flex' : 'flex'}`}>
          {/* Mobile patient info strip */}
          <div className="lg:hidden px-4 py-2 bg-[var(--background)] border-b border-[var(--border)] text-xs text-[var(--muted)] flex gap-4">
            {patient?.phone && <span className="flex items-center gap-1"><IconPhone size={11} />{patient.phone}</span>}
            {allergy && <span className="text-red-600 font-semibold truncate">{`แพ้ยา: ${allergy}`}</span>}
          </div>

          {roomUrl ? (
            <iframe
              src={roomUrl}
              allow="camera; microphone; fullscreen; display-capture"
              className="flex-1 w-full border-0"
            />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8">
              <div className="w-20 h-20 rounded-full bg-[var(--hw-accent)]/10 flex items-center justify-center">
                <IconVideo size={36} className="text-[var(--hw-accent)]" />
              </div>
              <div className="text-center">
                <div className="font-semibold text-[var(--foreground)] mb-1">{'วิดีโอคอล'}</div>
                <div className="text-sm text-[var(--muted)]">{'กดเริ่มเพื่อเปิดห้องวิดีโอกับคนไข้'}</div>
              </div>
              <label className="flex items-start gap-3 max-w-sm text-sm cursor-pointer bg-[var(--card-bg)] border border-[var(--border)] rounded-xl p-3">
                <input type="checkbox" checked={identityConfirmed}
                  onChange={e => setIdentityConfirmed(e.target.checked)}
                  className="mt-0.5 w-4 h-4 flex-shrink-0" />
                <span>{'ข้าพเจ้าได้ตรวจสอบยืนยันตัวตนคนไข้แล้ว โดยข้อมูลตรงกับที่ลงทะเบียนไว้ในระบบ'}</span>
              </label>
              {callError && (
                <div className="text-xs text-red-400 bg-red-500/10 px-4 py-2 rounded-[10px]">{callError}</div>
              )}
              <button onClick={startCall} disabled={startingCall || !identityConfirmed}
                className="flex items-center gap-2 px-6 py-3 rounded-full font-semibold bg-[var(--hw-primary)] text-[var(--hw-on-primary)] text-sm hover:opacity-90 disabled:opacity-50 transition-opacity">
                <IconVideo size={18} />
                {startingCall ? 'กำลังเปิดห้อง...' : roomExists ? 'กลับเข้าห้องวิดีโอ' : 'เริ่มวิดีโอคอล'}
              </button>
            </div>
          )}
        </div>

        {/* RIGHT: Rx form */}
        <div className={`relative flex flex-col w-full lg:w-[440px] flex-shrink-0 border-l border-[var(--border)] ${side !== 'rx' ? 'overflow-hidden' : 'overflow-y-auto'} bg-[var(--card-bg)] ${tab === 'video' ? 'hidden lg:flex' : 'flex'}`}>
          <div className="px-4 pt-3 pb-2 border-b border-[var(--border)] bg-[var(--card-bg)] sticky top-0 z-20">
            <div className="flex gap-1 mb-2" role="tablist">
              {([['rx', 'ใบสั่งยา', IconPill], ['book', 'สมุดสุขภาพ', IconBook2], ['chat', 'แชทกับคนไข้', IconMessage2]] as const).map(([k, label, Icon]) => (
                <button key={k} role="tab" aria-selected={side === k} onClick={() => setSide(k)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${side === k ? 'bg-[var(--hw-primary)] text-[var(--hw-on-primary)]' : 'text-[var(--muted)] hover:bg-[var(--background)]'}`}>
                  <Icon size={14} />{label}
                </button>
              ))}
            </div>
          </div>
          {side === 'book' && (
            <div className="absolute inset-x-0 bottom-0 top-[52px] z-10 bg-[var(--card-bg)] overflow-y-auto">
              <DoctorHealthBook appointmentId={apptId} />
            </div>
          )}
          {side === 'chat' && user && (
            <div className="absolute inset-x-0 bottom-0 top-[52px] z-10 bg-[var(--card-bg)]">
              <ConsultChat appointmentId={apptId} me={user.id} />
            </div>
          )}

          <div className="p-4 space-y-5 flex-1">
            <div className={`rounded-[14px] px-3.5 py-2.5 text-sm ${allergy ? 'bg-[var(--hw-red-bg)] text-red-700 font-semibold' : 'bg-[var(--background)] text-[var(--muted)]'}`}>
              {allergy ? `แพ้ยา: ${allergy}` : 'ไม่มีข้อมูลแพ้ยาในระบบ กรุณาถามคนไข้'}
            </div>
            <div>
              <label htmlFor="dx" className="block text-sm font-semibold mb-1.5">{'วินิจฉัย'}</label>
              <textarea id="dx" value={diagnosis} onChange={e => { setDiagnosis(e.target.value); setDirty(true) }} rows={2}
                className="w-full px-3 py-2 text-sm border border-[var(--hw-field)] rounded-[10px] bg-[var(--card-bg)] focus:outline-none focus:border-[var(--hw-accent)] resize-none" />
            </div>
            <RxEditor items={rxItems} onChange={setRxItems} patientId={patient?.id ?? null} allergy={allergy} currentRxId={existingRxId} />
            <div>
              <label htmlFor="rxnote" className="block text-sm font-semibold mb-1.5">{'หมายเหตุ'}</label>
              <textarea id="rxnote" value={rxNotes} onChange={e => { setRxNotes(e.target.value); setDirty(true) }} rows={2}
                className="w-full px-3 py-2 text-sm border border-[var(--hw-field)] rounded-[10px] bg-[var(--card-bg)] focus:outline-none focus:border-[var(--hw-accent)] resize-none" />
            </div>
          </div>

          <div className="sticky bottom-0 z-10 px-4 py-3 border-t border-[var(--hw-field)] bg-[var(--card-bg)]">
            {rxError && <p role="alert" className="text-sm text-red-700 bg-[var(--hw-red-bg)] rounded-[10px] px-3 py-2 mb-2">{rxError}</p>}
            <div className="grid grid-cols-2 gap-2">
              <button onClick={handleSaveRx} disabled={savingRx || !dirty || appt.status === 'cancelled'}
                className="h-11 rounded-full font-semibold text-sm flex items-center justify-center gap-1.5 bg-[var(--hw-primary)] text-[var(--hw-on-primary)] disabled:opacity-45">
                {savingRx ? 'กำลังบันทึก' : rxSaved || (existingRxId && !dirty) ? <><IconCheck size={16} />{'บันทึกแล้ว'}</> : 'บันทึกใบสั่งยา'}
              </button>
              <button onClick={() => window.open(`/rx/${existingRxId}/print`, '_blank')} disabled={!existingRxId || dirty}
                className="h-11 rounded-full font-semibold text-sm flex items-center justify-center gap-1.5 border border-[var(--hw-field)] disabled:opacity-45">
                <IconPrinter size={16} />{'พิมพ์ใบสั่งยา'}
              </button>
              <button onClick={complete} disabled={updatingStatus || savingRx || !active}
                className="col-span-2 h-11 rounded-full font-semibold text-sm flex items-center justify-center gap-1.5 border-2 border-[var(--hw-accent)] text-[var(--hw-accent)] hover:bg-[var(--hw-accent)]/10 disabled:opacity-45">
                <IconCheck size={16} />{appt.status === 'completed' ? 'ตรวจเสร็จแล้ว' : dirty ? 'บันทึกและจบการตรวจ' : 'จบการตรวจ'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile bottom tabs */}
      <div className="lg:hidden flex border-t border-[var(--border)] bg-[var(--card-bg)] flex-shrink-0">
        {[
          { key: 'video' as const, label: 'วิดีโอคอล', Icon: IconVideo },
          { key: 'rx'    as const, label: 'ใบสั่งยา',  Icon: IconPill },
        ].map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`flex-1 flex flex-col items-center gap-0.5 py-2.5 text-xs font-medium transition-colors ${
              tab === t.key ? 'text-[var(--hw-accent)]' : 'text-[var(--muted)]'
            }`}>
            <t.Icon size={20} strokeWidth={tab === t.key ? 2.2 : 1.6} />
            {t.label}
          </button>
        ))}
      </div>
    </div>
  )
}
