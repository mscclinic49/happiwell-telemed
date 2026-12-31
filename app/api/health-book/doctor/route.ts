import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerClient, createSupabaseServiceClient } from '@/lib/supabase-server'
import { fetchBook, sameName } from '@/lib/health-book'

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

/** แพทย์เปิดสมุดของคนไข้ได้เฉพาะนัดของตัวเองที่ไม่ได้ยกเลิก */
export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createSupabaseServerClient()).auth.getUser()
  if (!user) return json({ error: 'กรุณาเข้าสู่ระบบ' }, 401)
  const { appointmentId } = await req.json().catch(() => ({}))
  if (typeof appointmentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(appointmentId)) return json({ error: 'ไม่พบนัดหมาย' }, 400)

  const { data } = await createSupabaseServiceClient().from('hw_appointments')
    .select('status, hw_doctors(user_id), hw_users(hn, full_name)').eq('id', appointmentId).maybeSingle()
  const appt = data as unknown as { status: string; hw_doctors: { user_id: string | null } | null; hw_users: { hn: string | null; full_name: string | null } | null } | null
  if (!appt || appt.hw_doctors?.user_id !== user.id || appt.status === 'cancelled') return json({ error: 'ไม่มีสิทธิ์ดูสมุดของคนไข้คนนี้' }, 403)

  const hn = appt.hw_users?.hn?.trim()
  if (!hn) return json({ book: null })
  try {
    const book = await fetchBook(hn)
    return json({ book, nameMatch: sameName(appt.hw_users?.full_name, book.name) })
  } catch (e) {
    console.error('[health-book]', e instanceof Error ? e.message : e)
    return json({ error: 'เปิดสมุดสุขภาพไม่สำเร็จ' }, 502)
  }
}
