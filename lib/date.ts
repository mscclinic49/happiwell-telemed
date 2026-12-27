// วันเวลาแบบ Bangkok (UTC+7) และตัวช่วยคำนวณ — ใช้ร่วมกันทั้งแอป
const YEAR_MS = 1000 * 60 * 60 * 24 * 365.25

/** อายุเต็มปีจากวันเกิด (null ถ้าไม่มีวันเกิด) */
export function ageFromDob(dob: string | null | undefined): number | null {
  if (!dob) return null
  return Math.floor((Date.now() - new Date(dob).getTime()) / YEAR_MS)
}

/** จำนวนมิลลิวินาทีจากตอนนี้ถึงวันที่ที่ให้ (ติดลบถ้าผ่านไปแล้ว) */
export function msUntil(date: string | Date): number {
  return new Date(date).getTime() - Date.now()
}

const p2 = (n: number) => String(n).padStart(2, '0')
/** ส่วนของวันเวลาไทย — สตริง 'YYYY-MM-DD' คือวันที่ล้วน ไม่แปลงโซนเวลา */
function parts(v: string | number | Date) {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(`${v}T00:00:00Z`)
  return new Date(new Date(v).getTime() + 7 * 3600_000)
}
/** วันที่รูปแบบเดียวทั้งระบบ เช่น 17/12/69 */
export function thDate(v: string | number | Date | null | undefined): string {
  if (!v) return ''
  const d = parts(v)
  return Number.isNaN(d.getTime()) ? '' : `${d.getUTCDate()}/${d.getUTCMonth() + 1}/${p2((d.getUTCFullYear() + 543) % 100)}`
}
/** เวลาไทย เช่น 09:15 */
export function thTime(v: string | number | Date): string {
  const d = parts(v)
  return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`
}
export const thDateTime = (v: string | number | Date) => `${thDate(v)} ${thTime(v)}`
