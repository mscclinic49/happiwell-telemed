// การสั่งยา: ช่องของรายการยา, รหัสวิธีใช้ (13pt, edb4 …), ค่าว่าง และการเตือนแพ้ยา — ใช้ร่วมกันทุกหน้าที่สั่ง/แก้ใบสั่งยา

export type RxItem = {
  key: string
  icode: string | null
  unit: string | null
  drug_name: string
  dosage: string
  frequency: string
  duration: string
  instructions: string
  quantity: string
}

export type Usage = { dosage: string; frequency: string; instructions: string }

export type DrugOption = {
  id: string; icode: string | null; drug_name: string; strength: string | null; unit: string | null
  dosage: string | null; frequency: string | null; duration: string | null; instructions: string | null
}

let seq = 0
export const newItem = (p: Partial<RxItem> = {}): RxItem => ({
  icode: null, unit: null, drug_name: '', dosage: '', frequency: '', duration: '', instructions: '', quantity: '',
  ...p, key: `i${++seq}`,
})

/** ชื่อยาแสดงเป็นตัวพิมพ์ใหญ่เสมอ */
export const drugLabel = (name: string, strength?: string | null) =>
  [name, strength].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().toUpperCase()

const UNIT_TH: Record<string, string> = {
  TAB: 'เม็ด', CAP: 'แคปซูล', BOT: 'ขวด', TUBE: 'หลอด', JAR: 'กระปุก', SAC: 'ซอง', SACHET: 'ซอง', PACK: 'ซอง',
  AMP: 'แอมป์', VIAL: 'ขวด', SUB: 'แท่ง', DOSE: 'โดส',
}
export const unitTh = (u: string | null | undefined) => {
  const k = (u ?? '').replace(/[^A-Za-z]/g, '').toUpperCase()
  return UNIT_TH[k] ?? ''
}
/** ยาฉีด/วัคซีน — ให้ที่คลินิก ไม่ใช่ยาที่กินต่อที่บ้าน */
export const isInjection = (u: string | null | undefined) =>
  ['AMP', 'VIAL', 'DOSE', 'PREFILLEDSYRINGE'].includes((u ?? '').replace(/[^A-Za-z]/g, '').toUpperCase())

const TIMES = ['', 'เช้า', 'เช้า-เย็น', 'เช้า-กลางวัน-เย็น', 'เช้า-กลางวัน-เย็น-ก่อนนอน']
const sched = (n: number, bed = false) => (bed ? 'ก่อนนอน' : TIMES[n] ?? '')
const per = (n: number) => `วันละ ${n} ครั้ง`
const join = (...p: (string | false | undefined)[]) => p.filter(Boolean).join(' ')

/**
 * รหัสวิธีใช้ → วิธีใช้ · อ่านไม่ออก = null (กติกาเดียวกับ DocDesk)
 * 13pt = 1 เม็ด วันละ 3 หลังอาหาร · 1/21a = ครึ่งเม็ดก่อนอาหารเช้า · 11h = ก่อนนอน · 11pad = วันเว้นวัน · 23ps = 2 ช้อนชา
 * edb4 หยอดตา · edeq2 หยอดตาทุก 2 ชม. · ea หยอดหู · ep ป้ายตา · ap2 ทา · apm3 ป้ายแผลในปาก · ns22 พ่นจมูก
 * mdi2x2 สูดพ่น · troche อม · drp จิบ · 11vg สอดช่องคลอด · 1prn เมื่อมีอาการ
 */
export function decodeUsage(raw: string, unit?: string | null): Usage | null {
  const c = raw.trim().toLowerCase().replace(/\s+/g, '')
  if (!c) return null
  const SIDE: Record<string, string> = { r: 'ขวา', l: 'ซ้าย', b: 'ทั้ง 2 ข้าง', q: 'ข้างที่เป็น', '': 'ข้างที่เป็น' }
  const u = (dosage: string, frequency: string, instructions: string): Usage => ({ dosage, frequency, instructions })

  if (c === 'troche') return u('1 เม็ด', 'ทุก 6 ชั่วโมง', 'อม เวลามีอาการเจ็บคอ')
  if (c === 'drp') return u('', 'เมื่อมีอาการ', 'จิบ เวลาไอ')
  if (c === 'rect') return u('1 เม็ด', 'ตามแพทย์สั่ง', 'เหน็บทวาร')

  let m = c.match(/^edeq(\d+)$/)
  if (m) return u('1-2 หยด', `ทุก ${m[1]} ชั่วโมง`, 'หยอดตาข้างที่เป็น')
  m = c.match(/^ed([rblq]?)([1-4])(hs|h)?$/)
  if (m) return u('1-2 หยด', per(+m[2]), join(`หยอดตา${SIDE[m[1]]}`, sched(+m[2], !!m[3])))
  m = c.match(/^ea([rbl]?)([1-4])$/)
  if (m) return u('1-2 หยด', per(+m[2]), join(`หยอดหู${SIDE[m[1]]}`, sched(+m[2])))
  m = c.match(/^ep([rbl]?)([1-4])$/)
  if (m) return u('', per(+m[2]), join(`ป้ายตา${SIDE[m[1]]}`, sched(+m[2])))
  m = c.match(/^apm([1-4])$/)
  if (m) return u('', per(+m[1]), join('ป้ายแผลในปาก', sched(+m[1])))
  m = c.match(/^ap([1-4])$/)
  if (m) return u('', per(+m[1]), join('ทาบางๆ เฉพาะที่', sched(+m[1])))
  m = c.match(/^ns([12])([1-4])$/)
  if (m) return u('', per(+m[2]), join(`พ่นจมูก ${m[1]} ข้าง`, sched(+m[2])))
  m = c.match(/^mdi(\d)x([1-4])$/)
  if (m) return u(`${m[1]} ที`, per(+m[2]), join('สูดพ่น', sched(+m[2])))
  m = c.match(/^(\d)([1-4])vg(sp?)?$/)
  if (m) return u(`${m[1]} เม็ด`, per(+m[2]), join('สอดช่องคลอด', sched(+m[2], +m[2] === 1)))
  m = c.match(/^(im|iv|sc)$/)
  if (m) return u('', '', { im: 'ฉีดเข้ากล้ามเนื้อ', iv: 'ฉีดเข้าหลอดเลือดดำ', sc: 'ฉีดเข้าใต้ผิวหนัง' }[m[1]]!)

  const qty = (s: string) => (s.includes('/') ? (s === '1/2' ? 0.5 : NaN) : Number(s))
  const qtyTh = (q: number) => (q === 0.5 ? 'ครึ่ง' : q === 1.5 ? '1 ครึ่ง' : String(q))
  m = c.match(/^(\d\/\d|[\d.]+)(prn|prs)$/)
  if (m) {
    const q = qty(m[1]); if (!(q > 0)) return null
    const liquid = m[2] === 'prs' || (!!unit && !['เม็ด', 'แคปซูล'].includes(unitTh(unit)))
    return u(`${qtyTh(q)} ${liquid ? 'ช้อนชา' : 'เม็ด'}`, 'เมื่อมีอาการ', '')
  }
  m = c.match(/^(\d\/\d|[\d.]+)([1-4])(hs|h|a|p)?(ad)?(hs|h|a|p)?([tsjz])?$/)
  if (m) {
    const q = qty(m[1]); if (!(q > 0)) return null
    const n = +m[2], t = m[3] || m[5]
    const bed = t === 'h' || t === 'hs'
    const form = { t: 'เม็ด', s: 'ช้อนชา', j: 'ช้อนโต๊ะ', z: 'ซีซี' }[m[6] ?? 't']
    return u(`${qtyTh(q)} ${form}`, m[4] ? `วันเว้นวัน วันละ ${n} ครั้ง` : per(n),
      join(t === 'a' && 'ก่อนอาหาร', t === 'p' && 'หลังอาหาร', sched(n, bed)))
  }
  return null
}

/** ข้อความวิธีใช้บรรทัดเดียว */
export const usageLine = (i: { dosage?: string | null; frequency?: string | null; instructions?: string | null }) =>
  [i.dosage, i.frequency, i.instructions].filter(x => x && x.trim()).join(' · ')

const IGNORE = new Set(['ACID', 'CREAM', 'SYRUP', 'SODIUM', 'TABLET', 'VITAMIN', 'CALCIUM', 'VACCINE', 'INJECTION', 'HYDROCHLORIDE', 'MALEATE', 'LOTION', 'POWDER', 'SOLUTION'])
/** ชื่อยาตรงกับข้อความแพ้ยาที่บันทึกไว้ (เทียบชื่อเท่านั้น ไม่ใช่กลุ่มยา) */
export function allergyHit(drugName: string, allergy: string | null | undefined): boolean {
  if (!allergy) return false
  const words = (s: string) => s.toUpperCase().match(/[A-Z]{5,}|[ก-๙]{5,}/g) ?? []
  const a = words(allergy).filter(w => !IGNORE.has(w))
  return words(drugName).filter(w => !IGNORE.has(w)).some(d => a.some(x => x.startsWith(d) || d.startsWith(x)))
}

type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> }
/** บันทึกใบสั่งยาทั้งใบในครั้งเดียว — คืนรหัสใบสั่งยา หรือ throw พร้อมข้อความให้แพทย์เห็น */
export async function saveRx(sb: Rpc, apptId: string, diagnosis: string, notes: string, items: RxItem[]): Promise<string> {
  const { data, error } = await sb.rpc('hw_save_rx', {
    p_appt: apptId, p_diagnosis: diagnosis, p_notes: notes,
    p_items: items.filter(i => i.drug_name.trim()).map(({ icode, unit, drug_name, dosage, frequency, duration, instructions, quantity }) =>
      ({ icode, unit, drug_name, dosage, frequency, duration, instructions, quantity: quantity.replace(/\D/g, '') })),
  })
  if (error || !data) throw new Error(error?.message || 'บันทึกใบสั่งยาไม่สำเร็จ')
  return data as string
}
