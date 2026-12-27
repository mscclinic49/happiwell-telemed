'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { IconAlertTriangle, IconChevronDown, IconHistory, IconPlus, IconTrash } from '@tabler/icons-react'
import { supabase as sb } from '@/lib/supabase'
import { allergyHit, decodeUsage, drugLabel, newItem, unitTh, usageLine, type DrugOption, type RxItem } from '@/lib/rx'
import { RemedPanel } from './RemedPanel'

// รายการยาทั้งคลัง ~200 ตัว โหลดครั้งเดียวแล้วค้นในเครื่อง ไม่ต้องรอเน็ตทุกตัวอักษร
let drugCache: Promise<DrugOption[]> | null = null
function loadDrugs() {
  drugCache ??= Promise.resolve(
    sb.from('hw_drugs').select('id,icode,drug_name,strength,unit,dosage,frequency,duration,instructions').eq('is_active', true).order('drug_name').order('strength')
  ).then(({ data, error }) => {
    if (error) { drugCache = null; return [] }
    return (data ?? []) as DrugOption[]
  })
  return drugCache
}

const field = 'w-full h-10 px-3 text-sm border border-[var(--hw-field)] rounded-[10px] bg-[var(--card-bg)] focus:outline-none focus:border-[var(--hw-green-dk)] focus:ring-2 focus:ring-[var(--hw-green-dk)]/20'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="block text-xs text-[var(--muted)] mb-1">{label}</span>
      {children}
    </label>
  )
}

function DrugSearch({ value, onText, onPick }: { value: string; onText: (v: string) => void; onPick: (d: DrugOption) => void }) {
  const [drugs, setDrugs] = useState<DrugOption[]>([])
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => { loadDrugs().then(setDrugs) }, [])
  useEffect(() => {
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', out)
    return () => document.removeEventListener('pointerdown', out)
  }, [])

  const hits = useMemo(() => {
    const words = value.toUpperCase().split(/\s+/).filter(Boolean)
    if (!words.length) return []
    return drugs
      .map(d => ({ d, name: drugLabel(d.drug_name, d.strength) }))
      .filter(x => words.every(w => x.name.includes(w)))
      .sort((a, b) => Number(b.name.startsWith(words[0])) - Number(a.name.startsWith(words[0])))
      .slice(0, 8)
  }, [drugs, value])

  function pick(d: DrugOption) { onPick(d); setOpen(false) }

  return (
    <div ref={box} className="relative">
      <input
        value={value} role="combobox" aria-expanded={open && hits.length > 0} aria-controls="drug-options" aria-label="ชื่อยา" autoComplete="off"
        onChange={e => { onText(e.target.value.toUpperCase()); setOpen(true); setHi(0) }}
        onFocus={() => setOpen(true)}
        onKeyDown={e => {
          if (!open || !hits.length) return
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => Math.min(h + 1, hits.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)) }
          if (e.key === 'Enter') { e.preventDefault(); pick(hits[hi].d) }
          if (e.key === 'Escape') setOpen(false)
        }}
        placeholder="พิมพ์ชื่อยา เช่น METFORMIN 500" className={`${field} font-semibold placeholder:font-normal`} />
      {open && hits.length > 0 && (
        <ul id="drug-options" role="listbox" className="absolute top-full inset-x-0 mt-1 z-30 max-h-72 overflow-y-auto rounded-[12px] border border-[var(--hw-field)] bg-[var(--card-elevated)] shadow-lg py-1">
          {hits.map(({ d, name }, i) => (
            <li key={d.id} role="option" aria-selected={i === hi}>
              <button type="button" onPointerEnter={() => setHi(i)} onClick={() => pick(d)}
                className={`w-full text-left px-3 py-2 ${i === hi ? 'bg-[var(--hw-green-dk)]/10' : ''}`}>
                <span className="block text-sm font-semibold">{name}</span>
                <span className="block text-xs text-[var(--muted)]">{usageLine(d) || 'ยังไม่มีวิธีใช้ตั้งต้น'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function UsageCode({ unit, onUse }: { unit: string | null; onUse: (u: { dosage: string; frequency: string; instructions: string }) => void }) {
  const [code, setCode] = useState('')
  const bad = code.trim().length >= 3 && !decodeUsage(code, unit)
  return (
    <input value={code} aria-label="รหัสวิธีใช้" aria-invalid={bad} placeholder="13pt, edb4" autoCapitalize="off" autoComplete="off" spellCheck={false}
      onChange={e => { setCode(e.target.value); const u = decodeUsage(e.target.value, unit); if (u) onUse(u) }}
      className={`${field} font-mono placeholder:font-sans ${bad ? '!border-[var(--hw-orange)]' : ''}`} />
  )
}

/** รายการยา: ค้นยา (เติมวิธีใช้ตั้งต้นให้) · รหัสวิธีใช้ · ยาเดิมจากประวัติ */
export function RxEditor({ items, onChange, patientId, allergy, currentRxId }: {
  items: RxItem[]
  onChange: (items: RxItem[]) => void
  patientId: string | null
  allergy?: string | null
  /** ใบที่กำลังแก้: ไม่ต้องแสดงในประวัติ */
  currentRxId?: string | null
}) {
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [remed, setRemed] = useState(false)

  const list = useRef<HTMLOListElement>(null)
  // เปิดแก้รายการไหน เลื่อนให้เห็นทั้งการ์ด ไม่ถูกแถบปุ่มด้านล่างบัง
  useEffect(() => {
    if (openKey) list.current?.querySelector(`[data-key="${openKey}"]`)?.scrollIntoView({ block: 'center' })
  }, [openKey])

  const patch = (key: string, p: Partial<RxItem>) => onChange(items.map(i => (i.key === key ? { ...i, ...p } : i)))
  function add() {
    const blank = items.find(i => !i.drug_name.trim())
    if (blank) return setOpenKey(blank.key)
    const it = newItem()
    onChange([...items, it]); setOpenKey(it.key)
  }

  return (
    <section>
      <div className="flex items-center justify-between gap-2 mb-2">
        <h2 className="text-sm font-semibold">{'รายการยา'}</h2>
        {patientId && (
          <button type="button" onClick={() => setRemed(true)}
            className="h-9 px-3.5 rounded-full text-sm font-semibold flex items-center gap-1.5 bg-[var(--hw-green-dk)]/12 text-[var(--hw-green-dk)] hover:bg-[var(--hw-green-dk)]/20">
            <IconHistory size={16} />{'ยาเดิม (Remed)'}
          </button>
        )}
      </div>

      <ol ref={list} className="space-y-2">
        {items.map((it, idx) => {
          const open = openKey === it.key || !it.drug_name.trim()
          const hit = allergyHit(it.drug_name, allergy)
          const use = usageLine(it)
          const same = items.some((o, j) => j < idx && o.drug_name.trim() && o.drug_name.trim() === it.drug_name.trim())
          return (
            <li key={it.key} data-key={it.key} className={`rounded-[14px] border bg-[var(--background)] ${hit ? 'border-red-500' : 'border-[var(--hw-field)]'}`}>
              <div className="flex items-start">
                {it.drug_name.trim() ? (
                  <button type="button" aria-expanded={open} onClick={() => setOpenKey(open ? null : it.key)} className="flex-1 min-w-0 text-left pl-3 py-2.5 flex gap-2">
                    <span className="text-sm text-[var(--muted)] tabular-nums w-5 flex-shrink-0">{idx + 1}.</span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-baseline gap-2">
                        <span className="flex-1 min-w-0 text-sm font-semibold break-words">{it.drug_name}</span>
                        <span className={`text-sm font-semibold tabular-nums flex-shrink-0 ${it.quantity ? '' : 'text-[var(--hw-warn)]'}`}>
                          {it.quantity ? `${it.quantity} ${unitTh(it.unit)}`.trim() : 'ใส่จำนวน'}
                        </span>
                      </span>
                      <span className={`block text-xs mt-0.5 ${use ? 'text-[var(--muted)]' : 'text-[var(--hw-warn)] font-semibold'}`}>{use || 'ยังไม่ได้ใส่วิธีใช้'}{it.duration ? ` · ${it.duration} วัน` : ''}</span>
                    </span>
                    <IconChevronDown size={16} className={`mt-0.5 flex-shrink-0 text-[var(--muted)] transition-transform ${open ? 'rotate-180' : ''}`} />
                  </button>
                ) : <span className="flex-1 pl-3 py-2.5 text-sm text-[var(--muted)]">{idx + 1}. {'เลือกยา'}</span>}
                <button type="button" aria-label={`ลบ ${it.drug_name || 'รายการนี้'}`} onClick={() => onChange(items.filter(x => x.key !== it.key))}
                  className="w-10 h-10 flex-shrink-0 flex items-center justify-center text-[var(--muted)] hover:text-red-600"><IconTrash size={16} /></button>
              </div>
              {(hit || same) && (
                <p role="alert" className={`mx-3 mb-2 text-xs font-semibold flex items-center gap-1.5 ${hit ? 'text-red-600' : 'text-[var(--hw-warn)]'}`}>
                  <IconAlertTriangle size={14} className="flex-shrink-0" />{hit ? `ชื่อตรงกับยาที่คนไข้แพ้: ${allergy}` : 'ยานี้มีอยู่แล้วในใบ'}
                </p>
              )}
              {open && (
                <div className="px-3 pb-3 space-y-2.5">
                  <DrugSearch value={it.drug_name}
                    onText={v => { patch(it.key, { drug_name: v, icode: null }); setOpenKey(it.key) }}
                    onPick={d => {
                      setOpenKey(it.key)
                      patch(it.key, {
                        drug_name: drugLabel(d.drug_name, d.strength), icode: d.icode, unit: d.unit,
                        dosage: d.dosage ?? '', frequency: d.frequency ?? '', duration: d.duration ?? it.duration, instructions: d.instructions ?? '',
                      })
                    }} />
                  <div className="grid grid-cols-3 gap-2">
                    <Field label="รหัสวิธีใช้"><UsageCode unit={it.unit} onUse={u => patch(it.key, u)} /></Field>
                    <Field label="จำนวนวัน"><input inputMode="numeric" value={it.duration} onChange={e => patch(it.key, { duration: e.target.value })} className={field} /></Field>
                    <Field label={unitTh(it.unit) ? `จำนวน (${unitTh(it.unit)})` : 'จำนวน'}>
                      <input inputMode="numeric" value={it.quantity} onChange={e => patch(it.key, { quantity: e.target.value.replace(/\D/g, '').slice(0, 5) })} className={field} />
                    </Field>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="ขนาด"><input value={it.dosage} onChange={e => patch(it.key, { dosage: e.target.value })} className={field} /></Field>
                    <Field label="ความถี่"><input value={it.frequency} onChange={e => patch(it.key, { frequency: e.target.value })} className={field} /></Field>
                  </div>
                  <Field label="วิธีใช้ / คำแนะนำ"><input value={it.instructions} onChange={e => patch(it.key, { instructions: e.target.value })} className={field} /></Field>
                </div>
              )}
            </li>
          )
        })}
      </ol>

      <button type="button" onClick={add}
        className="mt-2 w-full h-11 rounded-[14px] border border-dashed border-[var(--hw-green-dk)]/60 text-sm font-semibold text-[var(--hw-green-dk)] flex items-center justify-center gap-1.5 hover:bg-[var(--hw-green-dk)]/8">
        <IconPlus size={16} />{'เพิ่มยา'}
      </button>

      {remed && patientId && (
        <RemedPanel patientId={patientId} allergy={allergy} currentRxId={currentRxId} existing={items.map(i => i.drug_name.trim()).filter(Boolean)}
          onClose={() => setRemed(false)}
          onAdd={add => { onChange([...items.filter(i => i.drug_name.trim()), ...add]); setOpenKey(null); setRemed(false) }} />
      )}
    </section>
  )
}
