import { NextResponse } from 'next/server'
import { bookLink } from '@/lib/health-book'

export const dynamic = 'force-dynamic'

/** คนไข้กดสมุดสุขภาพ → เปิดเล่มเดียวกันใน LINE (LINE เป็นคนตรวจว่าเป็นใคร) */
export async function GET() {
  return NextResponse.redirect(await bookLink(), { status: 302, headers: { 'Cache-Control': 'no-store' } })
}
