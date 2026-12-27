'use client'

import { useCallback, useSyncExternalStore } from 'react'

// ภาษาของหน้าที่คนไข้เข้าจากลิงก์ DocDesk: ?lang=en (แชทของคนไข้ไม่ใช่ภาษาไทย) จำไว้ตลอดแท็บนี้
const KEY = 'hw_lang'
function current(): 'th' | 'en' {
  try {
    const q = new URLSearchParams(window.location.search).get('lang')
    if (q === 'en' || q === 'th') sessionStorage.setItem(KEY, q)
    return sessionStorage.getItem(KEY) === 'en' ? 'en' : 'th'
  } catch { return 'th' }
}
const none = () => () => {}

export function useT() {
  const lang = useSyncExternalStore(none, current, () => 'th' as const)
  const t = useCallback((th: string, en: string) => (lang === 'en' ? en : th), [lang])
  return { lang, t }
}
