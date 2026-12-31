'use client'

import { useState } from 'react'
import { supabase as sb } from '@/lib/supabase'
import { thDate } from '@/lib/date'

type Found = { hn: string; name: string; last_visit: string }

/** ผูก HN คลินิกกับบัญชีคนไข้ — ค้นชื่อจากระบบคลินิกให้ตรวจก่อนยืนยัน */
export function HnLink({ userId, hn, patientName, onSaved }: { userId: string; hn: string | null; patientName: string; onSaved: () => void }) {
  const [edit, setEdit] = useState(false)
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Found | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function lookup(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setMsg(null); setFound(null)
    const { data, error } = await sb.rpc('hw_lookup_hn', { p_hn: q })
    setBusy(false)
    if (error) setMsg('ค้นไม่สำเร็จ ลองใหม่อีกครั้ง')
    else if (!data) setMsg('ไม่พบ HN นี้ในประวัติคลินิก (มีข้อมูลตั้งแต่ 24/8/69)')
    else setFound(data as Found)
  }
  async function save(value: string | null) {
    setBusy(true); setMsg(null)
    if (value) {
      const { data: dup } = await sb.from('hw_users').select('full_name').eq('hn', value).neq('id', userId).limit(1).maybeSingle()
      if (dup) { setBusy(false); setMsg(`HN นี้ผูกกับบัญชี ${dup.full_name ?? 'อื่น'} อยู่แล้ว`); return }
    }
    const { error } = await sb.from('hw_users').update({ hn: value }).eq('id', userId)
    setBusy(false)
    if (error) { setMsg('บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง'); return }
    setEdit(false); setFound(null); setQ(''); onSaved()
  }

  return (
    <div className="rounded-[14px] border border-[var(--border)] bg-[var(--card-bg)] p-4 mb-5">
      <div className="flex items-center gap-3 min-h-9">
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold">{hn ? `HN ${hn.replace(/^0+/, '')}` : 'ยังไม่ได้ผูก HN'}</div>
          <div className="text-xs text-[var(--muted)]">{hn ? 'แพทย์เห็นยาเดิมและสมุดสุขภาพของคนไข้' : 'ผูกแล้วแพทย์จะเห็นยาเดิมที่คลินิกตอนสั่งยา'}</div>
        </div>
        {hn && !edit && <button onClick={() => save(null)} disabled={busy} className="h-9 px-3 rounded-full text-sm text-[var(--muted)] hover:text-red-600">{'ยกเลิกการผูก'}</button>}
        <button onClick={() => { setEdit(v => !v); setFound(null); setMsg(null) }} className="h-9 px-4 rounded-full text-sm font-semibold border border-[var(--hw-field)]">{edit ? 'ปิด' : hn ? 'เปลี่ยน' : 'ผูก HN'}</button>
      </div>
      {edit && (
        <form onSubmit={lookup} className="flex gap-2 mt-3">
          <input value={q} onChange={e => { setQ(e.target.value.replace(/\D/g, '').slice(0, 9)); setFound(null) }} inputMode="numeric" autoFocus aria-label="เลข HN" placeholder="เลข HN"
            className="flex-1 min-w-0 h-10 px-3 text-sm rounded-[10px] border border-[var(--hw-field)] bg-[var(--card-bg)] focus:outline-none focus:border-[var(--hw-accent)]" />
          <button disabled={!q || busy} className="h-10 px-4 rounded-full text-sm font-semibold border border-[var(--hw-field)] disabled:opacity-45">{'ค้นหา'}</button>
        </form>
      )}
      {found && (
        <div className="mt-3 rounded-[10px] bg-[var(--background)] p-3">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-[var(--muted)]">{'ชื่อที่คลินิก'}</dt><dd className="font-semibold">{found.name}</dd>
            <dt className="text-[var(--muted)]">{'ชื่อในเทเลเมด'}</dt><dd className="font-semibold">{patientName}</dd>
            <dt className="text-[var(--muted)]">{'มาล่าสุด'}</dt><dd>{thDate(found.last_visit)}</dd>
          </dl>
          <button onClick={() => save(found.hn)} disabled={busy} className="mt-3 w-full h-10 rounded-full text-sm font-semibold bg-[var(--hw-primary)] text-[var(--hw-on-primary)] disabled:opacity-45">{'เป็นคนเดียวกัน ผูก HN นี้'}</button>
        </div>
      )}
      {msg && <p role="alert" className="mt-2 text-sm text-red-600">{msg}</p>}
    </div>
  )
}
