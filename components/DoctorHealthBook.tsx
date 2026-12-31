'use client'

import { useCallback, useEffect, useState } from 'react'
import { thDate, thDateTime } from '@/lib/date'
import type { HealthBook, Level } from '@/lib/health-book'

type State = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'no_hn' } | { kind: 'ok'; book: HealthBook; nameMatch: boolean }

const TONE: Record<string, string> = {
  ok: 'text-[var(--hw-ok)]', high: 'text-[var(--hw-warn)]', low: 'text-[var(--hw-warn)]', abn: 'text-[var(--hw-warn)]',
}
const tone = (l: Level) => TONE[l] ?? 'text-[var(--hw-danger)]'
const MEAL = { before: 'ก่อนอาหาร', after: 'หลังอาหาร' } as const
const sourceOf = (s: string) => (s === 'clinic' ? 'วัดที่คลินิก' : s === 'cgm' ? 'เครื่องวัดต่อเนื่อง' : 'คนไข้วัดเอง')

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section><h3 className="font-semibold text-sm mb-2">{title}</h3>{children}</section>
}
const Empty = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-[var(--muted)]">{children}</p>
const List = ({ children }: { children: React.ReactNode }) => <ul className="rounded-[14px] border border-[var(--border)] divide-y divide-[var(--border)]">{children}</ul>

/** ค่าล่าสุดตัวใหญ่ + ค่าก่อนหน้า */
function Readings({ rows, unit }: { rows: { at: string; text: string; sub: string; level: Level; label: string }[]; unit: string }) {
  const [all, setAll] = useState(false)
  const [last, ...older] = rows
  return (
    <div className="rounded-[14px] border border-[var(--border)] p-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className={`text-2xl font-bold tabular-nums ${tone(last.level)}`}>{last.text}<span className="text-xs font-normal text-[var(--muted)] ml-1">{unit}</span></span>
        <span className={`text-sm font-semibold ${tone(last.level)}`}>{last.label}</span>
      </div>
      <p className="text-xs text-[var(--muted)] mt-0.5">{`${thDateTime(last.at)} · ${last.sub}`}</p>
      {older.length > 0 && (
        <ul className="mt-2.5 pt-2.5 border-t border-[var(--border)] space-y-1">
          {(all ? older : older.slice(0, 3)).map(r => (
            <li key={r.at} className="flex justify-between text-sm">
              <span className="text-[var(--muted)] tabular-nums">{thDateTime(r.at)}</span>
              <span className={`font-semibold tabular-nums ${tone(r.level)}`}>{r.text}</span>
            </li>
          ))}
        </ul>
      )}
      {older.length > 3 && !all && <button onClick={() => setAll(true)} className="mt-2 text-xs font-semibold text-[var(--hw-accent)]">{`ดูย้อนหลังอีก ${older.length - 3} ครั้ง`}</button>}
    </div>
  )
}

function LabCard({ lab, open: startOpen }: { lab: HealthBook['labs'][number]; open: boolean }) {
  const [open, setOpen] = useState(startOpen)
  const abnormal = lab.values.filter(v => v.level !== 'ok').length
  return (
    <div className="rounded-[14px] border border-[var(--border)]">
      <button onClick={() => setOpen(v => !v)} aria-expanded={open} className="w-full flex items-center justify-between gap-2 px-3.5 py-3 text-left">
        <span className="text-sm font-semibold tabular-nums">{thDate(lab.date) || 'ไม่ระบุวันที่'}</span>
        <span className="flex items-center gap-2 text-xs">
          {!lab.told && <span className="px-2 py-0.5 rounded-full font-semibold bg-[var(--hw-warn-bg)] text-[var(--hw-warn)]">{lab.hold ? 'รอแพทย์แจ้งผล' : 'ยังไม่แจ้งคนไข้'}</span>}
          <span className={abnormal ? 'font-semibold text-[var(--hw-warn)]' : 'text-[var(--muted)]'}>
            {lab.status === 'wait' ? 'ยังไม่ได้อ่านค่า' : abnormal ? `ผิดปกติ ${abnormal}` : 'ปกติ'}
          </span>
        </span>
      </button>
      {open && (
        <div className="border-t border-[var(--border)] px-3.5 py-2">
          {lab.status === 'wait' || lab.values.length === 0
            ? <Empty>{'มีไฟล์ผลแล็บใน DocDesk แต่ยังไม่ได้อ่านค่าออกมา'}</Empty>
            : lab.values.map((v, i) => (
              <div key={`${v.name}${i}`} className="flex justify-between gap-3 py-1.5 text-sm">
                <div className="min-w-0">
                  <div>{v.name}</div>
                  <div className="text-xs text-[var(--muted)]">{[v.ref && `ค่าปกติ ${v.ref}`, v.prev[0] && `ครั้งก่อน ${v.prev[0].text} (${thDate(v.prev[0].date)})`].filter(Boolean).join(' · ')}</div>
                </div>
                <div className={`text-right font-semibold tabular-nums flex-shrink-0 ${v.level === 'ok' ? '' : tone(v.level)}`}>{v.text}{v.unit && <span className="text-xs font-normal text-[var(--muted)] ml-1">{v.unit}</span>}</div>
              </div>
            ))}
        </div>
      )}
    </div>
  )
}

/** ตรวจ 1 ครั้งที่คลินิก กดดูยาที่ได้ */
function VisitCard({ visit: v, open: startOpen }: { visit: HealthBook['visits']['list'][number]; open: boolean }) {
  const [open, setOpen] = useState(startOpen)
  return (
    <div className="rounded-[14px] border border-[var(--border)]">
      <button onClick={() => setOpen(x => !x)} aria-expanded={open} className="w-full px-3.5 py-3 text-left">
        <span className="flex justify-between gap-2 text-sm">
          <span className="font-semibold tabular-nums">{[thDate(v.date), v.time?.slice(0, 5)].filter(Boolean).join(' ')}</span>
          <span className="text-xs text-[var(--muted)]">{v.drugs.length ? `ยา ${v.drugs.length} รายการ` : 'ไม่มียา'}</span>
        </span>
        <span className="block text-sm mt-0.5">{v.diagnosis || 'ไม่ระบุวินิจฉัย'}</span>
        {v.doctor && <span className="block text-xs text-[var(--muted)]">{v.doctor}</span>}
      </button>
      {open && v.drugs.length > 0 && (
        <ul className="border-t border-[var(--border)] px-3.5 py-2">
          {v.drugs.map((d, i) => (
            <li key={i} className="flex justify-between gap-3 py-1.5 text-sm">
              <span className="min-w-0"><span className="block font-semibold">{d.name}</span>{d.usage && <span className="block text-xs text-[var(--muted)]">{d.usage}</span>}</span>
              {d.qty != null && <span className="tabular-nums flex-shrink-0">{`${d.qty} ${d.unit ?? ''}`}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** สมุดสุขภาพของคนไข้จาก DocDesk (อ่านอย่างเดียว) */
export function DoctorHealthBook({ appointmentId }: { appointmentId: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/health-book/doctor', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appointmentId }) })
      const d = await res.json()
      setState(!res.ok ? { kind: 'error', message: d.error ?? 'เปิดสมุดสุขภาพไม่สำเร็จ' } : d.book ? { kind: 'ok', book: d.book, nameMatch: d.nameMatch } : { kind: 'no_hn' })
    } catch { setState({ kind: 'error', message: 'เปิดสมุดสุขภาพไม่สำเร็จ' }) }
  }, [appointmentId])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load() }, [load])

  if (state.kind === 'loading') return <div className="p-4 space-y-3">{[0, 1, 2].map(i => <div key={i} className="h-24 rounded-[14px] bg-[var(--background)] animate-pulse" />)}</div>
  if (state.kind === 'no_hn') return <div className="p-8 text-center"><p className="font-semibold text-sm">{'ยังไม่ผูก HN'}</p><p className="text-sm text-[var(--muted)] mt-1">{'ให้แอดมินผูก HN ที่หน้าคนไข้ก่อน จึงจะเห็นสมุดสุขภาพ'}</p></div>
  if (state.kind === 'error') return (
    <div className="p-8 text-center">
      <p role="alert" className="text-sm mb-3">{`${state.message} ตรวจและสั่งยาต่อได้ตามปกติ`}</p>
      <button onClick={() => { setState({ kind: 'loading' }); load() }} className="h-10 px-5 rounded-full text-sm font-semibold border border-[var(--hw-field)]">{'ลองใหม่'}</button>
    </div>
  )

  const { book, nameMatch } = state
  return (
    <div className="p-4 space-y-5">
      <p className="text-sm text-[var(--muted)]">{`HN ${book.hn.replace(/^0+/, '')}${book.name ? ` · ${book.name}` : ''}`}</p>
      {!nameMatch && <p role="alert" className="rounded-[14px] px-3.5 py-2.5 text-sm font-semibold bg-[var(--hw-red-bg)] text-[var(--hw-danger)]">{'ชื่อของ HN นี้ไม่ตรงกับชื่อคนไข้ในนัด ตรวจสอบก่อนใช้ข้อมูล'}</p>}
      <Section title="ความดัน">
        {book.bp.length ? <Readings unit="mmHg" rows={book.bp.map(b => ({ at: b.at, text: `${b.sys}/${b.dia}`, sub: [b.pulse && `ชีพจร ${b.pulse}`, sourceOf(b.source)].filter(Boolean).join(' · '), level: b.level, label: b.label }))} /> : <Empty>{'ยังไม่มีค่าความดัน'}</Empty>}
      </Section>
      <Section title="น้ำตาล">
        {book.sugar.length ? <Readings unit="mg/dL" rows={book.sugar.map(b => ({ at: b.at, text: String(b.value), sub: [b.meal && MEAL[b.meal], sourceOf(b.source)].filter(Boolean).join(' · '), level: b.level, label: b.label }))} /> : <Empty>{'ยังไม่มีค่าน้ำตาล'}</Empty>}
      </Section>
      <Section title="ยาที่ใช้อยู่">
        {book.meds.length ? <List>{book.meds.map((m, i) => (
          <li key={i} className="px-3.5 py-2.5">
            <div className="text-sm font-semibold">{m.name.toUpperCase()}</div>
            <div className="text-xs text-[var(--muted)]">{[m.usage, m.end && `ถึง ${thDate(m.end)}`, m.self && 'คนไข้บันทึกเอง'].filter(Boolean).join(' · ')}</div>
          </li>))}</List> : <Empty>{'ไม่มียาในสมุด'}</Empty>}
      </Section>
      <Section title={book.visits.total > book.visits.list.length ? `ประวัติการตรวจ ${book.visits.list.length} ครั้งล่าสุด จาก ${book.visits.total}` : 'ประวัติการตรวจ'}>
        {book.visits.list.length ? <div className="space-y-2">{book.visits.list.map((v, i) => <VisitCard key={i} visit={v} open={i === 0} />)}</div> : <Empty>{'ไม่มีประวัติตรวจที่คลินิก'}</Empty>}
      </Section>
      <Section title="ผลแล็บ">
        {book.labs.length ? <div className="space-y-2">{book.labs.map((l, i) => <LabCard key={l.id} lab={l} open={i === 0} />)}</div> : <Empty>{'ไม่มีผลแล็บ'}</Empty>}
      </Section>
      <Section title="วัคซีน">
        {book.vaccines.length ? <List>{book.vaccines.map((v, i) => (
          <li key={i} className="flex justify-between gap-3 px-3.5 py-2.5 text-sm">
            <span className="min-w-0">{`${v.name} เข็ม ${v.doseNo}${v.doseTotal ? `/${v.doseTotal}` : ''}`}{v.self && <span className="text-xs text-[var(--muted)]">{' · คนไข้บันทึกเอง'}</span>}</span>
            <span className="text-[var(--muted)] tabular-nums flex-shrink-0">{thDate(v.givenOn)}</span>
          </li>))}</List> : <Empty>{'ไม่มีประวัติวัคซีน'}</Empty>}
      </Section>
    </div>
  )
}
