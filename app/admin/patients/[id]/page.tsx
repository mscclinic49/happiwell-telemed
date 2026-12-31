'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { createBrowserClient } from '@supabase/ssr'
import {
  IconArrowLeft, IconShieldCheck, IconShieldOff,
  IconPill, IconVaccine, IconTestPipe, IconNotes,
  IconCheck, IconX, IconUser, IconId, IconClock, IconExternalLink, IconUpload,
} from '@tabler/icons-react'
import { useAuth } from '@/lib/auth-context'
import { HnLink } from '@/components/HnLink'
import { ageFromDob, thDate } from '@/lib/date'

const sb = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

type Patient = {
  id: string; full_name: string | null; first_name: string | null; last_name: string | null
  title: string | null; phone: string | null; date_of_birth: string | null
  gender: string | null; blood_type: string | null; weight: number | null
  height: number | null; allergies: string | null; identity_verified: boolean
  email: string | null; hn: string | null
}

type KycRecord = {
  id: string; id_type: string; id_number: string; storage_path: string
  status: string; rejection_reason: string | null; submitted_at: string
}

type Medication   = { id: string; name: string; dosage: string | null; frequency: string | null; start_date: string | null; hospital: string | null; status: string }
type Vaccine      = { id: string; vaccine_name: string; dose_number: number | null; vaccinated_date: string | null; hospital: string | null; status: string }
type LabResult    = { id: string; test_name: string; test_date: string | null; value: number | null; unit: string | null; hospital: string | null; approval_status: string; storage_path: string | null }
type MedHistory   = { id: string; visit_date: string | null; hospital: string | null; chief_complaint: string | null; diagnosis: string | null; status: string }

const TABS = [
  { key: 'kyc',     label: 'ยืนยันตัวตน',   Icon: IconId },
  { key: 'info',    label: 'ข้อมูลส่วนตัว', Icon: IconUser },
  { key: 'med',     label: 'ยา',            Icon: IconPill },
  { key: 'vaccine', label: 'วัคซีน',         Icon: IconVaccine },
  { key: 'lab',     label: 'ผลตรวจ',         Icon: IconTestPipe },
  { key: 'history', label: 'ประวัติ',         Icon: IconNotes },
]
const GENDER: Record<string, string> = { male: 'ชาย', female: 'หญิง', other: 'อื่น' }

const VALID_TABS = new Set(['kyc', 'info', 'med', 'vaccine', 'lab', 'history'])

export default function PatientDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user } = useAuth()
  const initialTab = searchParams.get('tab') ?? 'kyc'
  const [tab, setTab] = useState(VALID_TABS.has(initialTab) ? initialTab : 'kyc')
  const [patient, setPatient] = useState<Patient | null>(null)
  const [kyc, setKyc] = useState<KycRecord | null | undefined>(undefined)
  const [idCardUrl, setIdCardUrl] = useState<string | null>(null)
  const [meds, setMeds] = useState<Medication[]>([])
  const [vaccines, setVaccines] = useState<Vaccine[]>([])
  const [labs, setLabs] = useState<LabResult[]>([])
  const [history, setHistory] = useState<MedHistory[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [showRejectInput, setShowRejectInput] = useState(false)

  const load = useCallback(async () => {
    const [p, k, m, v, l, h] = await Promise.all([
      sb.from('hw_users').select('id,full_name,first_name,last_name,title,phone,date_of_birth,gender,blood_type,weight,height,allergies,identity_verified,email,hn').eq('id', id).single(),
      sb.from('hw_identity_verifications').select('id,id_type,id_number,storage_path,status,rejection_reason,submitted_at').eq('user_id', id).order('submitted_at', { ascending: false }).limit(1).maybeSingle(),
      sb.from('hw_medications').select('id,name,dosage,frequency,start_date,hospital,status').eq('user_id', id).order('created_at', { ascending: false }),
      sb.from('hw_vaccines').select('id,vaccine_name,dose_number,vaccinated_date,hospital,status').eq('user_id', id).order('created_at', { ascending: false }),
      sb.from('hw_lab_results').select('id,test_name,test_date,value,unit,hospital,approval_status,storage_path').eq('user_id', id).order('created_at', { ascending: false }),
      sb.from('hw_medical_history').select('id,visit_date,hospital,chief_complaint,diagnosis,status').eq('user_id', id).order('created_at', { ascending: false }),
    ])
    setPatient(p.data as Patient)
    const kycData = k.data as KycRecord | null
    setKyc(kycData)
    if (kycData?.storage_path) {
      const { data: signed } = await sb.storage.from('identity-docs').createSignedUrl(kycData.storage_path, 3600)
      setIdCardUrl(signed?.signedUrl ?? null)
    }
    setMeds((m.data as Medication[]) ?? [])
    setVaccines((v.data as Vaccine[]) ?? [])
    setLabs((l.data as LabResult[]) ?? [])
    setHistory((h.data as MedHistory[]) ?? [])
    setLoading(false)
  }, [id])

  useEffect(() => { load() }, [load])

  async function approveKyc() {
    if (!kyc || !user) return
    setSaving('kyc')
    await Promise.all([
      sb.from('hw_identity_verifications').update({ status: 'verified', reviewed_by: user.id, reviewed_at: new Date().toISOString() }).eq('id', kyc.id),
      sb.from('hw_users').update({ identity_verified: true }).eq('id', id),
    ])
    await load()
    setSaving(null)
  }

  async function rejectKyc() {
    if (!kyc || !user) return
    setSaving('kyc-reject')
    await sb.from('hw_identity_verifications').update({
      status: 'rejected',
      rejection_reason: rejectReason || 'เอกสารไม่ถูกต้อง',
      reviewed_by: user.id,
      reviewed_at: new Date().toISOString(),
    }).eq('id', kyc.id)
    await load()
    setSaving(null)
    setShowRejectInput(false)
    setRejectReason('')
  }

  async function approveItem(table: string, itemId: string, approved: boolean) {
    setSaving(itemId)
    const col = table === 'hw_lab_results' ? 'approval_status' : 'status'
    await sb.from(table).update({ [col]: approved ? 'approved' : 'rejected' }).eq('id', itemId)
    await load()
    setSaving(null)
  }

  if (loading) return (
    <div className="flex items-center justify-center py-20">
      <div className="w-8 h-8 border-4 border-[var(--hw-accent)] border-t-transparent rounded-full animate-spin" />
    </div>
  )
  if (!patient) return <div className="p-8 text-center text-[var(--muted)]">{'ไม่พบข้อมูลคนไข้'}</div>

  const displayName = patient.full_name || `${patient.title ?? ''}${patient.first_name ?? ''} ${patient.last_name ?? ''}`.trim()
  const age = ageFromDob(patient.date_of_birth)

  return (
    <div className="max-w-3xl mx-auto px-5 py-6 pb-12">
      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <button onClick={() => router.back()} className="p-1.5 -ml-1 text-[var(--muted)] hover:text-[var(--foreground)]">
          <IconArrowLeft size={20} />
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="font-bold text-lg truncate">{displayName || '(ไม่ระบุชื่อ)'}</h1>
            {patient.identity_verified
              ? <IconShieldCheck size={18} className="text-[var(--hw-ok)] flex-shrink-0" />
              : <IconShieldOff size={18} className="text-[var(--hw-orange)] flex-shrink-0" />}
          </div>
          {age !== null && <p className="text-xs text-[var(--muted)]">{GENDER[patient.gender ?? ''] ?? ''} · {age} ปี</p>}
        </div>
      </div>

      <HnLink userId={patient.id} hn={patient.hn} patientName={displayName || '(ไม่ระบุชื่อ)'} onSaved={load} />

      {/* Tabs */}
      <div className="flex gap-1 mb-5 overflow-x-auto pb-1">
        {TABS.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-[10px] text-xs font-medium whitespace-nowrap transition-colors flex-shrink-0
              ${tab === t.key ? 'bg-[var(--hw-primary)] text-[var(--hw-on-primary)]' : 'bg-[var(--card-bg)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]'}`}>
            <t.Icon size={14} />{t.label}
          </button>
        ))}
      </div>

      {/* KYC Tab */}
      {tab === 'kyc' && (
        <div>
          {kyc === undefined ? (
            <div className="h-32 rounded-[14px] bg-[var(--card-bg)] border border-[var(--border)] animate-pulse" />
          ) : !kyc ? (
            <div className="bg-[var(--card-bg)] border border-[var(--border)] rounded-[14px] p-8 text-center">
              <IconShieldOff size={36} className="mx-auto text-[var(--muted)] opacity-30 mb-3" />
              <p className="text-sm font-medium">{'คนไข้ยังไม่ส่งเอกสารยืนยันตัวตน'}</p>
              <p className="text-xs text-[var(--muted)] mt-1">{'แจ้งคนไข้ให้อัปโหลดบัตรประชาชนผ่านแอป'}</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Status banner */}
              <div className={`rounded-[14px] p-4 flex items-center gap-3 ${
                kyc.status === 'verified' ? 'bg-[var(--hw-ok)]/10 border border-[var(--hw-ok)]/30' :
                kyc.status === 'pending'  ? 'bg-[#ef9f27]/10 border border-[#ef9f27]/30' :
                                            'bg-red-500/10 border border-red-500/30'}`}>
                {kyc.status === 'verified' ? <IconShieldCheck size={20} className="text-[var(--hw-ok)]" /> :
                 kyc.status === 'pending'  ? <IconClock size={20} className="text-[var(--hw-warn)]" /> :
                                             <IconX size={20} className="text-red-500" />}
                <div>
                  <div className="font-semibold text-sm">
                    {kyc.status === 'verified' ? 'ยืนยันตัวตนแล้ว' : kyc.status === 'pending' ? 'รอตรวจสอบ' : 'ปฏิเสธแล้ว'}
                  </div>
                  <div className="text-xs text-[var(--muted)]">
                    {'ส่งเมื่อ '}{thDate(kyc.submitted_at)}
                  </div>
                </div>
              </div>

              {/* ID info */}
              <div className="bg-[var(--card-bg)] border border-[var(--border)] rounded-[14px] divide-y divide-[var(--border)]">
                <div className="flex items-center px-4 py-3 gap-4">
                  <span className="text-xs text-[var(--muted)] w-28 flex-shrink-0">{'ประเภทเอกสาร'}</span>
                  <span className="text-sm font-medium">{kyc.id_type === 'national_id' ? 'บัตรประชาชน' : 'พาสปอร์ต'}</span>
                </div>
                <div className="flex items-center px-4 py-3 gap-4">
                  <span className="text-xs text-[var(--muted)] w-28 flex-shrink-0">{'เลขที่'}</span>
                  <span className="text-sm tabular-nums">{kyc.id_number}</span>
                </div>
                {kyc.rejection_reason && (
                  <div className="flex items-center px-4 py-3 gap-4">
                    <span className="text-xs text-[var(--muted)] w-28 flex-shrink-0">{'เหตุผล'}</span>
                    <span className="text-sm text-red-500">{kyc.rejection_reason}</span>
                  </div>
                )}
              </div>

              {/* ID card image */}
              <div className="bg-[var(--card-bg)] border border-[var(--border)] rounded-[14px] p-4">
                <p className="text-xs font-semibold text-[var(--muted)] mb-3 uppercase tracking-wider">{'รูปเอกสาร'}</p>
                {idCardUrl ? (
                  <a href={idCardUrl} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={idCardUrl} alt="บัตรประชาชน"
                      className="w-full rounded-[10px] object-contain border border-[var(--border)] hover:opacity-95 transition-opacity cursor-zoom-in" />
                  </a>
                ) : (
                  <div className="w-full aspect-[1.586/1] rounded-[10px] bg-[var(--background)] flex items-center justify-center">
                    <p className="text-xs text-[var(--muted)]">{'ไม่พบรูปเอกสาร'}</p>
                  </div>
                )}
              </div>

              {/* Approve/Reject — only for pending */}
              {kyc.status === 'pending' && (
                <div className="space-y-2">
                  {!showRejectInput ? (
                    <div className="flex gap-2">
                      <button onClick={approveKyc} disabled={saving === 'kyc' || !idCardUrl}
                        className="flex-1 flex items-center justify-center gap-2 py-3 rounded-[12px] bg-[var(--hw-primary)] text-[var(--hw-on-primary)] text-sm font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity">
                        <IconShieldCheck size={16} />
                        {saving === 'kyc' ? 'กำลังบันทึก...' : 'ยืนยันตัวตน'}
                      </button>
                      <button onClick={() => setShowRejectInput(true)}
                        className="flex-1 flex items-center justify-center gap-2 py-3 rounded-[12px] border border-red-500/40 text-red-400 text-sm font-semibold hover:bg-red-500/10 transition-colors">
                        <IconX size={16} />{'ปฏิเสธ'}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <input
                        type="text" value={rejectReason} onChange={e => setRejectReason(e.target.value)}
                        placeholder={'ระบุเหตุผล (เช่น รูปไม่ชัด / เลขบัตรไม่ตรง)'}
                        className="w-full px-4 py-2.5 rounded-[10px] border border-red-300 text-sm focus:outline-none focus:border-red-500"
                      />
                      <div className="flex gap-2">
                        <button onClick={rejectKyc} disabled={saving === 'kyc-reject'}
                          className="flex-1 py-2.5 rounded-[12px] bg-red-500 text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity">
                          {saving === 'kyc-reject' ? 'กำลังบันทึก...' : 'ยืนยันการปฏิเสธ'}
                        </button>
                        <button onClick={() => setShowRejectInput(false)}
                          className="px-4 py-2.5 rounded-[12px] border border-[var(--border)] text-sm text-[var(--muted)] hover:text-[var(--foreground)] transition-colors">
                          {'ยกเลิก'}
                        </button>
                      </div>
                    </div>
                  )}
                  {!idCardUrl && (
                    <p className="text-xs text-center text-[var(--muted)]">{'ต้องเห็นรูปเอกสารก่อนจึงจะยืนยันได้'}</p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'info' && <InfoTab patient={patient} />}
      {tab === 'med' && <HealthTab items={meds} statusKey="status" renderRow={(m: Medication) => (
        <><span className="font-medium text-sm">{m.name}</span>
          <span className="text-xs text-[var(--muted)]">{[m.dosage, m.frequency, m.hospital].filter(Boolean).join(' · ')}</span></>
      )} onApprove={(id, ok) => approveItem('hw_medications', id, ok)} saving={saving} />}
      {tab === 'vaccine' && <HealthTab items={vaccines} statusKey="status" renderRow={(v: Vaccine) => (
        <><span className="font-medium text-sm">{v.vaccine_name}</span>
          <span className="text-xs text-[var(--muted)]">{[v.vaccinated_date, v.hospital].filter(Boolean).join(' · ')}</span></>
      )} onApprove={(id, ok) => approveItem('hw_vaccines', id, ok)} saving={saving} />}
      {tab === 'lab' && <LabTab labs={labs} patientId={id} onApprove={(lid, ok) => approveItem('hw_lab_results', lid, ok)} onUploaded={load} saving={saving} />}
      {tab === 'history' && <HealthTab items={history} statusKey="status" renderRow={(h: MedHistory) => (
        <><span className="font-medium text-sm">{h.chief_complaint || h.diagnosis || '—'}</span>
          <span className="text-xs text-[var(--muted)]">{[h.visit_date, h.hospital].filter(Boolean).join(' · ')}</span></>
      )} onApprove={(id, ok) => approveItem('hw_medical_history', id, ok)} saving={saving} />}
    </div>
  )
}

function InfoTab({ patient }: { patient: Patient }) {
  const rows = [
    { label: 'อีเมล', value: patient.email },
    { label: 'เบอร์โทร', value: patient.phone },
    { label: 'วันเกิด', value: patient.date_of_birth },
    { label: 'กรุ๊ปเลือด', value: patient.blood_type },
    { label: 'น้ำหนัก', value: patient.weight ? `${patient.weight} กก.` : null },
    { label: 'ส่วนสูง', value: patient.height ? `${patient.height} ซม.` : null },
    { label: 'การแพ้ยา', value: patient.allergies },
  ]
  return (
    <div className="bg-[var(--card-bg)] border border-[var(--border)] rounded-[14px] divide-y divide-[var(--border)]">
      {rows.map(r => (
        <div key={r.label} className="flex items-center px-4 py-3 gap-4">
          <span className="text-xs text-[var(--muted)] w-24 flex-shrink-0">{r.label}</span>
          <span className="text-sm">{r.value || '—'}</span>
        </div>
      ))}
    </div>
  )
}

function LabTab({ labs, patientId, onApprove, onUploaded, saving }: {
  labs: LabResult[]; patientId: string
  onApprove: (id: string, ok: boolean) => void
  onUploaded: () => void
  saving: string | null
}) {
  const { user } = useAuth()
  const sb2 = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
  const [fileUrls, setFileUrls] = useState<Record<string, string>>({})
  const [showForm, setShowForm] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadErr, setUploadErr] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [hospital, setHospital] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const withFile = labs.filter(l => l.storage_path)
    if (withFile.length === 0) return
    Promise.all(withFile.map(async l => {
      const { data } = await sb2.storage.from('lab-results').createSignedUrl(l.storage_path!, 3600)
      return [l.id, data?.signedUrl ?? null] as [string, string | null]
    })).then(pairs => {
      setFileUrls(Object.fromEntries(pairs.filter(([, url]) => url !== null) as [string, string][]))
    })
  }, [labs])

  async function handleUpload() {
    if (!file || !user) return
    setUploading(true); setUploadErr(null)
    try {
      const ext = file.name.split('.').pop() ?? 'pdf'
      const path = `${patientId}/${Date.now()}.${ext}`
      const { data: sd, error: se } = await sb2.storage.from('lab-results').upload(path, file, { contentType: file.type })
      if (se) throw new Error(se.message)
      const { error: ie } = await sb2.from('hw_lab_results').insert({
        user_id: patientId,
        test_date: date,
        hospital: hospital || null,
        test_name: file.name,
        approval_status: 'approved',
        source: 'clinic',
        storage_path: sd.path,
      })
      if (ie) throw new Error(ie.message)
      setFile(null); setHospital(''); setShowForm(false)
      onUploaded()
    } catch (e) {
      setUploadErr(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด')
    } finally {
      setUploading(false)
    }
  }

  const ic = 'w-full border border-[var(--border)] rounded-[10px] px-3 py-2.5 text-sm bg-[var(--background)] focus:outline-none focus:border-[var(--hw-accent)]'
  const S: Record<string, string> = { approved: 'bg-[var(--hw-ok-bg)] text-[var(--hw-ok)]', rejected: 'bg-[var(--hw-red-bg)] text-[var(--hw-danger)]', pending: 'bg-[var(--hw-warn-bg)] text-[var(--hw-warn)]' }
  const L: Record<string, string> = { approved: 'อนุมัติแล้ว', rejected: 'ปฏิเสธ', pending: 'รออนุมัติ' }

  return (
    <div className="space-y-3">
      {/* Admin upload button */}
      <button onClick={() => { setShowForm(v => !v); setUploadErr(null) }}
        className="w-full flex items-center justify-center gap-2 py-2.5 rounded-[10px] border border-dashed border-[var(--hw-accent)]/50 text-[var(--hw-accent)] text-sm font-medium hover:bg-[var(--hw-accent)]/5 transition-colors">
        <IconUpload size={15} />{'อัพโหลดผลตรวจให้คนไข้'}
      </button>

      {showForm && (
        <div className="bg-[var(--card-bg)] border border-[var(--border)] rounded-[14px] p-4 space-y-3">
          <p className="text-xs font-semibold text-[var(--muted)]">{'อัพโหลดผลตรวจ (อนุมัติอัตโนมัติ)'}</p>
          <div>
            <label className="text-xs text-[var(--muted)] mb-1 block">{'วันที่ตรวจ'}</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} className={ic} />
          </div>
          <div>
            <label className="text-xs text-[var(--muted)] mb-1 block">{'สถานที่'}</label>
            <input value={hospital} onChange={e => setHospital(e.target.value)} placeholder="เช่น HappiWell Clinic" className={ic} />
          </div>
          <div>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden"
              onChange={e => setFile(e.target.files?.[0] ?? null)} />
            <label onClick={() => fileRef.current?.click()}
              className={"flex items-center gap-3 border-2 border-dashed rounded-[10px] p-3 cursor-pointer transition-colors " + (file ? 'border-[var(--hw-accent)] bg-[var(--hw-accent)]/5' : 'border-[var(--border)] hover:border-[var(--hw-accent)]')}>
              <span className="text-xl">{file ? '📄' : '📂'}</span>
              <span className="text-xs text-[var(--muted)] flex-1 min-w-0 truncate">{file ? file.name : 'เลือกไฟล์ PDF หรือรูปภาพ'}</span>
            </label>
          </div>
          {uploadErr && <p className="text-xs text-red-400">{uploadErr}</p>}
          <div className="flex gap-2">
            <button onClick={() => { setShowForm(false); setFile(null); setUploadErr(null) }}
              className="flex-1 py-2 rounded-[8px] border border-[var(--border)] text-xs text-[var(--muted)]">{'ยกเลิก'}</button>
            <button onClick={handleUpload} disabled={!file || uploading}
              className="flex-1 py-2 rounded-[8px] bg-[var(--hw-primary)] text-[var(--hw-on-primary)] text-xs font-medium disabled:opacity-40 hover:opacity-90">
              {uploading ? 'กำลังอัพโหลด...' : 'อัพโหลด'}
            </button>
          </div>
        </div>
      )}

      {labs.length === 0 && !showForm && (
        <div className="text-center py-8 text-sm text-[var(--muted)]">{'ไม่มีข้อมูล'}</div>
      )}

      {labs.map(l => {
        const status = l.approval_status
        const url = fileUrls[l.id]
        return (
          <div key={l.id} className="bg-[var(--card-bg)] border border-[var(--border)] rounded-[14px] p-4">
            <div className="flex items-start gap-3">
              <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                <span className="font-medium text-sm">{l.test_name}</span>
                <span className="text-xs text-[var(--muted)]">
                  {[l.test_date, l.value != null ? `${l.value} ${l.unit ?? ''}` : null, l.hospital].filter(Boolean).join(' · ')}
                </span>
                {url && (
                  <a href={url} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[var(--hw-accent)] hover:underline mt-1">
                    <IconExternalLink size={12} />{'ดูไฟล์ผลตรวจ'}
                  </a>
                )}
              </div>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${S[status] ?? ''}`}>{L[status] ?? status}</span>
            </div>
            {status === 'pending' && (
              <div className="flex gap-2 mt-3">
                <button onClick={() => onApprove(l.id, true)} disabled={saving === l.id}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-[8px] bg-[var(--hw-primary)] text-[var(--hw-on-primary)] text-xs font-medium hover:opacity-90 disabled:opacity-50">
                  <IconCheck size={13} />{'อนุมัติ'}
                </button>
                <button onClick={() => onApprove(l.id, false)} disabled={saving === l.id}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-[8px] border border-red-500/40 text-red-400 text-xs font-medium hover:bg-red-500/10 disabled:opacity-50">
                  <IconX size={13} />{'ปฏิเสธ'}
                </button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function HealthTab<T extends { id: string; status: string }>({
  items, renderRow, onApprove, saving,
}: {
  items: T[]; statusKey: string
  renderRow: (item: T) => React.ReactNode
  onApprove: (id: string, approved: boolean) => void
  saving: string | null
}) {
  const S: Record<string, string> = { approved: 'bg-[var(--hw-ok-bg)] text-[var(--hw-ok)]', rejected: 'bg-[var(--hw-red-bg)] text-[var(--hw-danger)]', pending: 'bg-[var(--hw-warn-bg)] text-[var(--hw-warn)]' }
  const L: Record<string, string> = { approved: 'อนุมัติแล้ว', rejected: 'ปฏิเสธ', pending: 'รออนุมัติ' }
  if (items.length === 0) return <div className="text-center py-12 text-sm text-[var(--muted)]">{'ไม่มีข้อมูล'}</div>
  return (
    <div className="space-y-2">
      {items.map(item => (
        <div key={item.id} className="bg-[var(--card-bg)] border border-[var(--border)] rounded-[14px] p-4">
          <div className="flex items-start gap-3">
            <div className="flex-1 min-w-0 flex flex-col gap-0.5">{renderRow(item)}</div>
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${S[item.status] ?? 'bg-gray-100 text-gray-600'}`}>{L[item.status] ?? item.status}</span>
          </div>
          {item.status === 'pending' && (
            <div className="flex gap-2 mt-3">
              <button onClick={() => onApprove(item.id, true)} disabled={saving === item.id}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-[8px] bg-[var(--hw-primary)] text-[var(--hw-on-primary)] text-xs font-medium hover:opacity-90 disabled:opacity-50 transition-opacity">
                <IconCheck size={13} />{'อนุมัติ'}
              </button>
              <button onClick={() => onApprove(item.id, false)} disabled={saving === item.id}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-[8px] border border-red-500/40 text-red-400 text-xs font-medium hover:bg-red-500/10 disabled:opacity-50 transition-colors">
                <IconX size={13} />{'ปฏิเสธ'}
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
