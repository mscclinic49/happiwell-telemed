import { IconBook2, IconBrandLine } from '@tabler/icons-react'

export default function HealthBookPage() {
  return (
    <div className="max-w-lg mx-auto px-5 py-10 lg:py-16">
      <section className="hw-hero rounded-[24px] p-7 text-center">
        <span className="w-14 h-14 mx-auto mb-4 rounded-full bg-white/15 flex items-center justify-center"><IconBook2 size={28} /></span>
        <h1 className="hw-title">{'สมุดสุขภาพ'}</h1>
        <p className="text-sm opacity-85 mt-2 mb-6">{'ความดัน น้ำตาล ยา วัคซีน และผลแล็บของคุณ อยู่ใน LINE ของคลินิก'}</p>
        <a href="/api/health-book" target="_blank" rel="noopener noreferrer"
          className="inline-flex w-full items-center justify-center gap-2 h-12 rounded-[14px] font-display font-semibold bg-white text-[#2F3FA8]">
          <IconBrandLine size={20} />{'เปิดสมุดใน LINE'}
        </a>
      </section>
    </div>
  )
}
