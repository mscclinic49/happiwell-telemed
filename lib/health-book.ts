// สมุดสุขภาพมีเล่มเดียวใน DocDesk — เทเลเมดอ่านอย่างเดียว ไม่เก็บสำเนา
import { callDocdesk } from '@/lib/integration'

export type Level = string
export type HealthBook = {
  hn: string
  name: string | null
  bp: { at: string; sys: number; dia: number; pulse: number | null; source: string; level: Level; label: string }[]
  sugar: { at: string; value: number; meal: 'before' | 'after' | null; source: string; level: Level; label: string }[]
  meds: { name: string; usage: string; start: string; end: string | null; self: boolean }[]
  labs: {
    id: string; date: string | null; status: 'done' | 'wait'; told: boolean; hold: boolean
    values: { name: string; text: string; unit: string; ref: string; level: Level; prev: { date: string; text: string }[] }[]
  }[]
  visits: { total: number; list: { date: string; time: string | null; doctor: string | null; diagnosis: string | null; drugs: { name: string; qty: number | null; unit: string | null; usage: string | null }[] }[] }
  vaccines: { name: string; doseNo: number; doseTotal: number | null; givenOn: string; nextDue: string | null; self: boolean }[]
}

const PATH = '/api/integrations/telemed/book'
/** ใช้เมื่อ DocDesk ไม่ตอบ: เมนูใน LINE ของคลินิกมีปุ่มสมุดสุขภาพ */
const LINE_OA = 'https://line.me/R/ti/p/@p49clinic'

export const fetchBook = async (hn: string) => (await callDocdesk<{ book: HealthBook }>(PATH, { hn })).book

export async function bookLink(): Promise<string> {
  try {
    const { url } = await callDocdesk<{ url: string | null }>(PATH, {})
    return url?.startsWith('https://liff.line.me/') ? url : LINE_OA
  } catch { return LINE_OA }
}

const bare = (s: string) => s.replace(/^(นาย|นางสาว|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.|เด็กชาย|เด็กหญิง|mr\.?|mrs\.?|ms\.?|miss)\s*/i, '').replace(/\s+/g, '').toLowerCase()
/** ชื่อในเทเลเมดกับชื่อของ HN ในคลินิก ไม่ตรงกัน = อาจผูก HN ผิดคน */
export const sameName = (a: string | null | undefined, b: string | null | undefined) => !a || !b || bare(a.trim()) === bare(b.trim())
