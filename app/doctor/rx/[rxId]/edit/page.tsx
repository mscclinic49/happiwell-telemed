'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { IconArrowLeft, IconCheck } from '@tabler/icons-react'
import { supabase as sb } from '@/lib/supabase'
import { useAuth } from '@/lib/auth-context'
import { thDate } from '@/lib/date'
import { RxEditor } from '@/components/RxEditor'
import { newItem, saveRx, type RxItem } from '@/lib/rx'

type Row = { icode: string | null; unit: string | null; drug_name: string; dosage: string | null; frequency: string | null; duration: string | null; instructions: string | null; quantity: number | null; sort_order: number }
type Rx = {
  id: string; appointment_id: string; doctor_id: string; diagnosis: string | null; notes: string | null; created_at: string
  hw_rx_items: Row[]
  hw_appointments: { hw_users: { id: string; full_name: string | null; first_name: string | null; allergies: string | null } | null } | null
}

const box = 'w-full px-3 py-2 text-sm border border-[var(--hw-field)] rounded-[10px] bg-[var(--card-bg)] focus:outline-none focus:border-[var(--hw-green-dk)] resize-none'

export default function DoctorRxEditPage() {
  const { rxId } = useParams<{ rxId: string }>()
  const router = useRouter()
  const { user } = useAuth()

  const [rx, setRx] = useState<Rx | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [vitalAllergy, setVitalAllergy] = useState<string | null>(null)
  const [diagnosis, setDiagnosis] = useState('')
  const [notes, setNotes] = useState('')
  const [items, setItems] = useState<RxItem[]>([])
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    let alive = true
    Promise.all([
      sb.from('hw_doctors').select('id').eq('user_id', user.id).single(),
      sb.from('hw_rx').select('id,appointment_id,doctor_id,diagnosis,notes,created_at,hw_rx_items(icode,unit,drug_name,dosage,frequency,duration,instructions,quantity,sort_order),hw_appointments(hw_users(id,full_name,first_name,allergies))').eq('id', rxId).maybeSingle(),
    ]).then(([doc, res]) => {
      if (!alive) return
      if (!doc.data) { router.replace('/doctor'); return }
      const r = res.data as unknown as Rx | null
      if (!r || r.doctor_id !== doc.data.id) { setLoadError('ไม่พบใบสั่งยา หรือไม่ใช่ใบที่คุณสั่ง'); return }
      setDiagnosis(r.diagnosis ?? ''); setNotes(r.notes ?? '')
      setItems([...r.hw_rx_items].sort((a, b) => a.sort_order - b.sort_order).map(i => newItem({
        icode: i.icode, unit: i.unit, drug_name: i.drug_name, dosage: i.dosage ?? '', frequency: i.frequency ?? '',
        duration: i.duration ?? '', instructions: i.instructions ?? '', quantity: i.quantity != null ? String(i.quantity) : '',
      })))
      setRx(r)
      const pid = r.hw_appointments?.hw_users?.id
      if (pid) sb.from('hw_vitals').select('drug_allergy').eq('patient_id', pid).order('recorded_at', { ascending: false }).limit(1).maybeSingle()
        .then(({ data }) => { if (alive) setVitalAllergy(data?.drug_allergy ?? null) })
    })
    return () => { alive = false }
  }, [user, rxId, router])

  async function save() {
    if (!rx) return
    setSaving(true); setError(null)
    try { await saveRx(sb, rx.appointment_id, diagnosis, notes, items); setDirty(false) }
    catch (e) { setError(`บันทึกไม่สำเร็จ: ${e instanceof Error ? e.message : 'ลองใหม่อีกครั้ง'}`) }
    setSaving(false)
  }

  if (loadError) return (
    <div className="max-w-3xl mx-auto px-5 py-16 text-center">
      <p className="text-[var(--muted)]">{loadError}</p>
      <Link href="/doctor/rx" className="text-sm font-semibold text-[var(--hw-green-dk)] mt-4 inline-block">{'กลับหน้าใบสั่งยา'}</Link>
    </div>
  )
  if (!rx) return <div className="flex justify-center py-24"><div className="w-8 h-8 border-4 border-[var(--hw-green-dk)] border-t-transparent rounded-full animate-spin" /></div>

  const patient = rx.hw_appointments?.hw_users ?? null
  const allergy = vitalAllergy || patient?.allergies || ''

  return (
    <div className="max-w-3xl mx-auto px-5 py-6 pb-10">
      <div className="flex items-center gap-2 mb-5">
        <Link href="/doctor/rx" aria-label="กลับ" className="w-10 h-10 -ml-2 flex items-center justify-center rounded-full hover:bg-[var(--border)]"><IconArrowLeft size={20} /></Link>
        <div className="min-w-0">
          <h1 className="font-display text-xl font-semibold leading-tight">{'แก้ไขใบสั่งยา'}</h1>
          <p className="text-sm text-[var(--muted)] truncate">{`${patient?.full_name || patient?.first_name || '—'} · ${thDate(rx.created_at)}`}</p>
        </div>
      </div>
      <div className="rounded-[18px] border border-[var(--border)] bg-[var(--card-bg)] p-5 space-y-5">
        <div className={`rounded-[14px] px-3.5 py-2.5 text-sm ${allergy ? 'bg-[var(--hw-red-bg)] text-red-700 font-semibold' : 'bg-[var(--background)] text-[var(--muted)]'}`}>
          {allergy ? `แพ้ยา: ${allergy}` : 'ไม่มีข้อมูลแพ้ยาในระบบ กรุณาถามคนไข้'}
        </div>
        <div>
          <label htmlFor="dx" className="block text-sm font-semibold mb-1.5">{'วินิจฉัย'}</label>
          <textarea id="dx" rows={2} value={diagnosis} onChange={e => { setDiagnosis(e.target.value); setDirty(true) }} className={box} />
        </div>
        <RxEditor items={items} onChange={v => { setItems(v); setDirty(true) }} patientId={patient?.id ?? null} allergy={allergy} currentRxId={rx.id} />
        <div>
          <label htmlFor="note" className="block text-sm font-semibold mb-1.5">{'หมายเหตุ'}</label>
          <textarea id="note" rows={2} value={notes} onChange={e => { setNotes(e.target.value); setDirty(true) }} className={box} />
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-700 bg-[var(--hw-red-bg)] rounded-[10px] px-3 py-2 mt-3">{error}</p>}
      <div className="grid grid-cols-2 gap-3 mt-4">
        <Link href="/doctor/rx" className="h-11 rounded-full text-sm font-semibold flex items-center justify-center border border-[var(--hw-field)]">{dirty ? 'ไม่บันทึก' : 'กลับ'}</Link>
        <button onClick={save} disabled={saving || !dirty} className="h-11 rounded-full text-sm font-semibold flex items-center justify-center gap-1.5 bg-[var(--hw-primary)] text-[var(--hw-on-primary)] disabled:opacity-45">
          {saving ? 'กำลังบันทึก' : dirty ? 'บันทึก' : <><IconCheck size={16} />{'บันทึกแล้ว'}</>}
        </button>
      </div>
    </div>
  )
}
