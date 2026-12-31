/** ตัวย่อในรูปแพทย์: คำนำหน้า (พญ./นพ.) เหมือนหน้าแรก */
export function doctorInitials(name: string | null | undefined) {
  const n = (name ?? '').trim()
  return n.match(/^(พญ\.|นพ\.|ทพญ\.|ทพ\.)/)?.[1] ?? (n.slice(0, 2) || 'พ.')
}
