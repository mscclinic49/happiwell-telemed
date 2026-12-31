'use client'

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconX } from '@tabler/icons-react'
import { supabase as sb } from '@/lib/supabase'
import { thDate } from '@/lib/date'
import { allergyHit, isInjection, newItem, unitTh, usageLine, type RxItem } from '@/lib/rx'

type HistItem = {
  icode: string | null; drug_name: string; unit: string | null; quantity: number | null
  dosage: string | null; frequency: string | null; duration: string | null; instructions: string | null; preset: boolean
}
type Visit = { source: 'telemed' | 'clinic'; ref: string; date: string; doctor: string | null; diagnosis: string | null; items: HistItem[] }
type History = { hn: string | null; his_name: string | null; visits: Visit[] }

/** ยาเดิมจากประวัติ: ใบสั่งยาเทเลเมด + ยาที่คลินิกจ่ายตาม HN → เลือกแล้วใส่ใบสั่งยา */
export function RemedPanel({ patientId, allergy, currentRxId, existing, onClose, onAdd }: {
  patientId: string; allergy?: string | null; currentRxId?: string | null; existing: string[]
  onClose: () => void; onAdd: (items: RxItem[]) => void
}) {
  const [data, setData] = useState<History | null>(null)
  const [error, setError] = useState(false)
  const [picked, setPicked] = useState<Map<string, HistItem>>(new Map())

  useEffect(() => {
    let alive = true
    sb.rpc('hw_patient_med_history', { p_patient: patientId, p_limit: 12 }).then(({ data, error }) => {
      if (!alive) return
      if (error || !data) setError(true); else setData(data as History)
    })
    return () => { alive = false }
  }, [patientId])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])

  const have = useMemo(() => new Set(existing), [existing])
  const visits = (data?.visits ?? []).filter(v => v.ref !== currentRxId)
  const usable = (i: HistItem) => !have.has(i.drug_name)

  // เลือกตามชื่อยา: ยาเดียวกันจากหลายครั้ง ใช้ของครั้งที่กดล่าสุด
  function set(list: HistItem[], on: boolean) {
    setPicked(prev => {
      const next = new Map(prev)
      for (const i of list) { if (on) next.set(i.drug_name, i); else next.delete(i.drug_name) }
      return next
    })
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] flex justify-end">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="ยาเดิมจากประวัติ" className="relative w-full max-w-[460px] h-full flex flex-col bg-[var(--card-bg)] text-[var(--foreground)] shadow-2xl">
        <header className="flex items-start gap-3 px-5 py-4 border-b border-[var(--hw-field)]">
          <div className="flex-1 min-w-0">
            <h2 className="font-display text-lg font-semibold leading-tight">{'ยาเดิมจากประวัติ'}</h2>
            {data && (
              <p className="text-xs text-[var(--muted)] mt-1">
                {data.hn ? `HN ${data.hn.replace(/^0+/, '')}${data.his_name ? ` · ชื่อที่คลินิก ${data.his_name}` : ' · ไม่พบประวัติรับยาที่คลินิก'}`
                  : 'ยังไม่ได้ผูก HN จึงเห็นเฉพาะยาจากเทเลเมด (แอดมินผูกได้ที่หน้าคนไข้)'}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="ปิด" className="w-10 h-10 -mr-2 -mt-1 flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)]"><IconX size={20} /></button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {error ? <p role="alert" className="text-sm text-red-600">{'โหลดประวัติยาไม่สำเร็จ ปิดแล้วเปิดใหม่อีกครั้ง'}</p>
            : !data ? [0, 1, 2].map(i => <div key={i} className="h-28 rounded-[14px] bg-[var(--background)] animate-pulse" />)
            : visits.length === 0 ? <p className="text-sm text-[var(--muted)] text-center py-16">{'ยังไม่มีประวัติรับยา'}</p>
            : visits.map(v => {
              const pickable = v.items.filter(i => usable(i) && !isInjection(i.unit))
              const all = pickable.length > 0 && pickable.every(i => picked.get(i.drug_name) === i)
              return (
                <section key={`${v.source}${v.ref}`} className="rounded-[14px] border border-[var(--hw-field)] overflow-hidden">
                  <div className="flex items-center gap-2 px-3.5 py-2.5 bg-[var(--background)]">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold tabular-nums">{thDate(v.date)}</span>
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${v.source === 'clinic' ? 'bg-[var(--hw-accent-bg)] text-[var(--hw-accent)]' : 'bg-[var(--hw-accent-bg)] text-[var(--hw-ok)]'}`}>{v.source === 'clinic' ? 'คลินิก' : 'เทเลเมด'}</span>
                      </div>
                      <div className="text-xs text-[var(--muted)] truncate">{[v.doctor, v.diagnosis].filter(Boolean).join(' · ')}</div>
                    </div>
                    <button type="button" disabled={!pickable.length} onClick={() => set(pickable, !all)}
                      className="h-9 px-3 rounded-full text-xs font-semibold text-[var(--hw-accent)] hover:bg-[var(--hw-accent)]/10 disabled:opacity-40">{all ? 'ไม่เลือก' : 'เลือกทั้งหมด'}</button>
                  </div>
                  <ul className="divide-y divide-[var(--hw-field)]">
                    {v.items.map((i, n) => {
                      const ok = usable(i), on = picked.get(i.drug_name) === i, hit = allergyHit(i.drug_name, allergy)
                      return (
                        <li key={n}>
                          <label className={`flex items-start gap-3 px-3.5 py-2.5 ${ok ? 'cursor-pointer hover:bg-[var(--hw-accent)]/5' : 'opacity-50'}`}>
                            <input type="checkbox" checked={on} disabled={!ok} onChange={e => set([i], e.target.checked)} className="mt-0.5 w-[18px] h-[18px] flex-shrink-0 accent-[var(--hw-accent)]" />
                            <span className="flex-1 min-w-0">
                              <span className="flex items-baseline gap-2">
                                <span className="flex-1 min-w-0 text-sm font-semibold break-words">{i.drug_name}</span>
                                <span className="text-sm tabular-nums flex-shrink-0">{i.quantity != null ? `${Math.round(i.quantity)} ${unitTh(i.unit)}`.trim() : ''}</span>
                              </span>
                              <span className="block text-xs text-[var(--muted)] mt-0.5">{!ok ? 'มีในใบสั่งยาแล้ว' : usageLine(i) || (isInjection(i.unit) ? 'ยาฉีด ให้ที่คลินิก' : 'ไม่มีวิธีใช้ ต้องใส่เอง')}</span>
                              {hit && <span className="block text-xs font-semibold text-red-600 mt-0.5">{`ชื่อตรงกับยาที่แพ้: ${allergy}`}</span>}
                            </span>
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )
            })}
        </div>

        <footer className="px-5 py-4 border-t border-[var(--hw-field)]">
          {visits.some(v => v.source === 'clinic') && <p className="text-xs text-[var(--muted)] mb-2.5">{'ยาจากคลินิก: จำนวนเป็นของครั้งนั้น ส่วนวิธีใช้เป็นค่าตั้งต้น กรุณาตรวจก่อนบันทึก'}</p>}
          <button type="button" disabled={!picked.size}
            onClick={() => onAdd([...picked.values()].map(i => newItem({
              icode: i.icode, unit: i.unit, drug_name: i.drug_name, dosage: i.dosage ?? '', frequency: i.frequency ?? '',
              duration: i.duration ?? '', instructions: i.instructions ?? '', quantity: i.quantity != null ? String(Math.round(i.quantity)) : '',
            })))}
            className="w-full h-12 rounded-full font-semibold bg-[var(--hw-primary)] text-[var(--hw-on-primary)] disabled:opacity-40">
            {picked.size ? `ใส่ ${picked.size} รายการในใบสั่งยา` : 'เลือกยาที่ต้องการ'}
          </button>
        </footer>
      </div>
    </div>, document.body)
}
