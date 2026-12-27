-- HappiWell Telemed (2026-12-28): preset วิธีใช้ยา + remed + บันทึกใบสั่งยาแบบครั้งเดียวจบ + ผูก HN
-- รันตอนขึ้นเว็บจริง: ยังไม่ได้รันกับฐานข้อมูลจริง ณ วันที่ commit

-- 1) รายการยา: ผูกรหัสยาคลินิก (icode) กับ proc_drugs แล้วทำให้ตรงกับรายการยาปัจจุบัน
alter table public.hw_drugs add column if not exists icode text;
create unique index if not exists hw_drugs_icode_key on public.hw_drugs (icode);

with k as (select id, upper(regexp_replace(drug_name || coalesce(strength, ''), '[^A-Za-z0-9ก-๙%/+]', '', 'g')) key from public.hw_drugs),
p as (
  select icode, upper(regexp_replace(drug_name, '[^A-Za-z0-9ก-๙%/+]', '', 'g')) key from public.proc_drugs
  union select icode, upper(regexp_replace(drug_name || coalesce(strength, ''), '[^A-Za-z0-9ก-๙%/+]', '', 'g')) from public.proc_drugs
),
m as (select k.id, min(p.icode) icode from k join p using (key) group by k.id having count(distinct p.icode) = 1),
one as (select min(id::text)::uuid id, icode from m group by icode)
update public.hw_drugs d set icode = one.icode from one where one.id = d.id and d.icode is null;

insert into public.hw_drugs (icode, drug_name, strength, unit, price, category, is_active)
select p.icode,
  case when p.st is not null and right(upper(p.nm), length(p.st)) = upper(p.st) and length(p.nm) > length(p.st)
    then btrim(left(p.nm, length(p.nm) - length(p.st))) else p.nm end,
  p.st, p.unit, p.sale_price, p.category, true
from (select *, btrim(regexp_replace(drug_name, '\s+', ' ', 'g')) nm, nullif(btrim(regexp_replace(strength, '\s+', ' ', 'g')), '') st from public.proc_drugs) p
where p.is_active and not exists (select 1 from public.hw_drugs d where d.icode = p.icode);

-- ยาที่คลินิกไม่มีในรายการปัจจุบันแล้ว: ซ่อนจากช่องค้นหา (ไม่ลบ)
update public.hw_drugs d set is_active = false, updated_at = now()
where d.is_active and (d.icode is null or not exists (select 1 from public.proc_drugs p where p.icode = d.icode and p.is_active));
update public.hw_drugs set strength = null where strength in ('.', '-', '1');
update public.hw_drugs set drug_name = regexp_replace(btrim(drug_name), '\s+', ' ', 'g') where drug_name ~ '\s\s|^\s|\s$';

-- 2) วิธีใช้ตั้งต้น 80 ตัว (ชุดเดียวกับ DocDesk) — แก้ต่อได้ที่ แอดมิน → คลังยา
update public.hw_drugs d set dosage = v.dosage, frequency = v.frequency, instructions = v.instructions, updated_at = now()
from (values
    ('1001227', '1-2 เม็ด', 'เมื่อมีอาการ', 'ทุก 4–6 ชั่วโมง เมื่อมีไข้หรือปวด ไม่เกิน 8 เม็ดต่อวัน'),
    ('1003638', '1 เม็ด', 'วันละ 3 ครั้ง', 'หลังอาหาร เช้า-กลางวัน-เย็น'),
    ('1001455', '1 เม็ด', 'วันละ 1 ครั้ง', 'ก่อนนอน'),
    ('1003658', '1 เม็ด', 'วันละ 3 ครั้ง', 'ก่อนอาหาร เช้า-กลางวัน-เย็น · รับประทานก่อนอาหาร 15–30 นาที'),
    ('1000093', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1003688', '1 เม็ด', 'วันละ 2 ครั้ง', 'หลังอาหาร เช้า-เย็น'),
    ('1000327', '1 เม็ด', 'วันละ 3 ครั้ง', 'หลังอาหาร เช้า-กลางวัน-เย็น · อาจทำให้ง่วงซึม'),
    ('1003632', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1003662', '1 เม็ด', 'วันละ 3 ครั้ง', 'หลังอาหาร เช้า-กลางวัน-เย็น'),
    ('1000314', '1 เม็ด', 'วันละ 1 ครั้ง', 'ก่อนนอน · อาจทำให้ง่วงซึม'),
    ('1003708', '1 เม็ด', 'วันละ 3 ครั้ง', 'หลังอาหาร เช้า-กลางวัน-เย็น'),
    ('1001178', '1 เม็ด', 'วันละ 1 ครั้ง', 'ก่อนอาหาร เช้า · รับประทานก่อนอาหารเช้า 30 นาที'),
    ('1000097', '1 เม็ด', 'วันละ 3 ครั้ง', 'หลังอาหาร เช้า-กลางวัน-เย็น · รับประทานจนหมด'),
    ('1001456', '1 เม็ด', 'วันละ 1 ครั้ง', 'ก่อนนอน'),
    ('1003687', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1003635', '1 เม็ด', 'วันละ 3 ครั้ง', 'หลังอาหาร เช้า-กลางวัน-เย็น · เคี้ยวก่อนกลืน'),
    ('1003696', '1 ซอง', 'เมื่อมีอาการ', 'ละลายน้ำสะอาดตามปริมาณข้างซอง จิบบ่อยๆ เมื่อถ่ายเหลว'),
    ('1000152', '1 เม็ด', 'วันละ 1 ครั้ง', 'ก่อนนอน'),
    ('1003637', '1 เม็ด', 'เมื่อมีอาการ', 'เมื่อปวดท้อง วันละไม่เกิน 3 ครั้ง'),
    ('1000118', '1-2 ช้อนโต๊ะ', 'วันละ 4 ครั้ง', 'หลังอาหาร เช้า-กลางวัน-เย็น-ก่อนนอน · เขย่าขวดก่อนใช้'),
    ('1003716', '1-2 เม็ด', 'เมื่อมีอาการ', 'อม · อมเวลาไอหรือเจ็บคอ'),
    ('1000145', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1003659', '1 เม็ด', 'วันละ 3 ครั้ง', 'หลังอาหาร เช้า-กลางวัน-เย็น · รับประทานหลังอาหารทันที'),
    ('1003771', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1003703', '1 เม็ด', 'วันละ 1 ครั้ง', 'ก่อนนอน'),
    ('1003661', '1 เม็ด', 'เมื่อมีอาการ', 'เมื่อคลื่นไส้ เวียนศีรษะ ทุก 4–6 ชั่วโมง อาจทำให้ง่วงซึม'),
    ('1003656', '1 เม็ด', 'วันละ 4 ครั้ง', 'ก่อนอาหาร เช้า-กลางวัน-เย็น-ก่อนนอน · รับประทานก่อนอาหาร 1 ชั่วโมง · รับประทานจนหมด'),
    ('1001099', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1003828', '1-2 เม็ด', 'วันละ 4 ครั้ง', 'หลังอาหาร เช้า-กลางวัน-เย็น-ก่อนนอน · เคี้ยวก่อนกลืน'),
    ('1000795', '1 เม็ด', 'เมื่อมีอาการ', 'เมื่อคัน อาจทำให้ง่วงซึม'),
    ('1000087', '1 เม็ด', 'วันละ 1 ครั้ง', 'ก่อนนอน · อาจทำให้ง่วงซึม'),
    ('1003674', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1001143', '1 เม็ด', 'วันละ 2 ครั้ง', 'ก่อนอาหาร เช้า-เย็น · รับประทานก่อนอาหาร 1 ชั่วโมง · รับประทานจนหมด'),
    ('1003718', '1-2 ช้อนชา', 'เมื่อมีอาการ', 'จิบ · จิบเวลาไอ'),
    ('1001527', null, 'วันละ 2 ครั้ง', 'ทาบางๆ เฉพาะที่ เช้า-เย็น'),
    ('1003650', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1001403', '1 เม็ด', 'วันละ 2 ครั้ง', 'ก่อนอาหาร เช้า-เย็น · รับประทานก่อนอาหาร 15 นาที · รับประทานจนหมด'),
    ('1003654', '1 เม็ด', 'วันละ 1 ครั้ง', 'ก่อนนอน'),
    ('1003639', '1 เม็ด', 'วันละ 3 ครั้ง', 'หลังอาหาร เช้า-กลางวัน-เย็น'),
    ('1003793', null, 'วันละ 2 ครั้ง', 'ทาบางๆ เฉพาะที่ เช้า-เย็น · เขย่าขวดก่อนใช้'),
    ('1001116', '1 เม็ด', 'วันละ 2 ครั้ง', 'หลังอาหาร เช้า-เย็น · รับประทานหลังอาหารทันที'),
    ('1001032', '1 เม็ด', 'วันละ 3 ครั้ง', 'ก่อนอาหาร เช้า-กลางวัน-เย็น · รับประทานก่อนอาหาร 30 นาที'),
    ('1003653', '1 เม็ด', 'วันละ 1 ครั้ง', 'ก่อนนอน'),
    ('1003676', '1 เม็ด', 'วันละ 2 ครั้ง', 'ก่อนอาหาร เช้า-เย็น · รับประทานก่อนอาหาร 30 นาที'),
    ('1003697', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1003686', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1003733', '1-2 หยด', 'วันละ 4 ครั้ง', 'หยอดตาทั้ง 2 ข้าง เช้า-กลางวัน-เย็น-ก่อนนอน'),
    ('1003755', '1 เม็ด', 'วันละ 3 ครั้ง', 'หลังอาหาร เช้า-กลางวัน-เย็น'),
    ('1003642', '1 เม็ด', 'วันละ 2 ครั้ง', 'หลังอาหาร เช้า-เย็น · รับประทานจนหมด'),
    ('1003736', '1-2 หยด', 'เมื่อมีอาการ', 'หยอดตาทั้ง 2 ข้าง · หยอดเมื่อตาแห้ง ระคายเคือง'),
    ('1001528', null, 'วันละ 2 ครั้ง', 'ทาบางๆ เฉพาะที่ เช้า-เย็น'),
    ('1003636', null, 'วันละ 5 ครั้ง', 'ทาบางๆ เฉพาะที่ · ทุก 4 ชั่วโมง ขณะตื่น'),
    ('1000254', null, 'เมื่อมีอาการ', 'ทาบางๆ เฉพาะที่ · ทาเวลาคัน เขย่าขวดก่อนใช้'),
    ('1003707', null, 'วันละ 2 ครั้ง', 'ทาบางๆ เฉพาะที่ เช้า-เย็น'),
    ('1001037', '1 เม็ด', 'วันละ 3 ครั้ง', 'หลังอาหาร เช้า-กลางวัน-เย็น · ห้ามดื่มสุรา · รับประทานจนหมด'),
    ('1003794', null, 'วันละ 2 ครั้ง', 'ทาบางๆ เฉพาะที่ เช้า-เย็น'),
    ('1001532', null, 'วันละ 4 ครั้ง', 'ป้ายแผลในปาก เช้า-กลางวัน-เย็น-ก่อนนอน · หลังอาหารและก่อนนอน'),
    ('1003735', '1-2 หยด', 'วันละ 4 ครั้ง', 'หยอดตาข้างที่เป็น เช้า-กลางวัน-เย็น-ก่อนนอน · ใช้จนครบตามแพทย์สั่ง'),
    ('1000736', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1003700', '1 เม็ด', 'วันละ 1 ครั้ง', 'ก่อนนอน'),
    ('1003802', '1-2 เม็ด', 'วันละ 1 ครั้ง', 'ก่อนนอน · กลืนทั้งเม็ด ห้ามเคี้ยว'),
    ('1003773', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1003648', '1 เม็ด', 'วันละ 2 ครั้ง', 'หลังอาหาร เช้า-เย็น'),
    ('1003698', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1003839', '1 เม็ด', 'วันละ 3 ครั้ง', 'หลังอาหาร เช้า-กลางวัน-เย็น'),
    ('1003669', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1000799', '1 เม็ด', 'เมื่อมีอาการ', 'เมื่อปวดท้อง วันละไม่เกิน 3 ครั้ง'),
    ('1000526', '1 เม็ด', 'วันละ 2 ครั้ง', 'หลังอาหาร เช้า-เย็น · ดื่มน้ำตามมากๆ ห้ามนอนทันทีหลังกินยา · รับประทานจนหมด'),
    ('1003652', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1000287', '1 เม็ด', 'วันละ 2 ครั้ง', 'หลังอาหาร เช้า-เย็น'),
    ('1003644', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1003831', '1 เม็ด', 'วันละ 3 ครั้ง', 'หลังอาหาร เช้า-กลางวัน-เย็น'),
    ('1003714', null, 'วันละ 3 ครั้ง', 'ทาบางๆ เฉพาะที่ เช้า-กลางวัน-เย็น'),
    ('1001408', '2 ที', 'เมื่อมีอาการ', 'สูดพ่น · เมื่อหอบหรือหายใจไม่สะดวก'),
    ('1003629', '1 เม็ด', 'วันละ 2 ครั้ง', 'หลังอาหาร เช้า-เย็น · รับประทานจนหมด'),
    ('1001006', '1 เม็ด', 'วันละ 2 ครั้ง', 'หลังอาหาร เช้า-เย็น'),
    ('1003692', '1 เม็ด', 'วันละ 1 ครั้ง', 'ก่อนนอน'),
    ('1003751', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1003753', '1 เม็ด', 'วันละ 1 ครั้ง', 'หลังอาหาร เช้า'),
    ('1003809', null, 'วันละ 2 ครั้ง', 'ทาบางๆ เฉพาะที่ เช้า-เย็น')
) v(icode, dosage, frequency, instructions)
where d.icode = v.icode and d.dosage is null and d.frequency is null and d.instructions is null;

-- 3) ใบสั่งยา: 1 นัด 1 ใบ, เก็บรหัสยาและหน่วย
alter table public.hw_rx_items add column if not exists icode text, add column if not exists unit text;
create unique index if not exists hw_rx_appointment_uniq on public.hw_rx (appointment_id);
create index if not exists hw_rx_patient_idx on public.hw_rx (patient_id, created_at desc);
create index if not exists hw_rx_items_rx_idx on public.hw_rx_items (rx_id);

-- บันทึกทั้งใบในครั้งเดียว: พลาดตรงไหน ของเดิมยังอยู่ครบ (สิทธิ์ตาม RLS ของผู้เรียก)
create or replace function public.hw_save_rx(p_appt uuid, p_diagnosis text, p_notes text, p_items jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare a record; v_rx uuid;
begin
  select ap.id, ap.user_id, ap.doctor_id, ap.status into a from hw_appointments ap
    join hw_doctors d on d.id = ap.doctor_id where ap.id = p_appt and d.user_id = auth.uid();
  if a.id is null then raise exception 'ไม่มีสิทธิ์สั่งยาในนัดนี้' using errcode = '42501'; end if;
  if a.status = 'cancelled' then raise exception 'นัดนี้ถูกยกเลิกแล้ว' using errcode = 'P0001'; end if;
  insert into hw_rx (appointment_id, patient_id, doctor_id, diagnosis, notes)
  values (p_appt, a.user_id, a.doctor_id, nullif(btrim(p_diagnosis), ''), nullif(btrim(p_notes), ''))
  on conflict (appointment_id) do update set diagnosis = excluded.diagnosis, notes = excluded.notes
  returning id into v_rx;
  delete from hw_rx_items where rx_id = v_rx;
  insert into hw_rx_items (rx_id, icode, unit, drug_name, dosage, frequency, duration, instructions, quantity, sort_order)
  select v_rx, nullif(i->>'icode', ''), nullif(i->>'unit', ''), upper(btrim(i->>'drug_name')), nullif(btrim(i->>'dosage'), ''),
    nullif(btrim(i->>'frequency'), ''), nullif(btrim(i->>'duration'), ''), nullif(btrim(i->>'instructions'), ''),
    nullif(i->>'quantity', '')::int, ord - 1
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) with ordinality t(i, ord)
  where btrim(coalesce(i->>'drug_name', '')) <> '';
  return v_rx;
end $$;
revoke all on function public.hw_save_rx(uuid, text, text, jsonb) from public, anon;
grant execute on function public.hw_save_rx(uuid, text, text, jsonb) to authenticated;

-- จบการตรวจ + ลงประวัติการรักษา พร้อมกัน (ลงครั้งเดียว)
create or replace function public.hw_complete_appointment(p_appt uuid)
returns void language plpgsql security invoker set search_path = public as $$
declare a record;
begin
  update hw_appointments ap set status = 'completed', updated_at = now()
  from hw_doctors d where ap.id = p_appt and d.id = ap.doctor_id and d.user_id = auth.uid() and ap.status in ('pending', 'confirmed')
  returning ap.user_id, ap.scheduled_at, ap.symptoms, d.full_name into a;
  if a.user_id is null then raise exception 'จบการตรวจไม่ได้ นัดนี้เสร็จสิ้นหรือถูกยกเลิกแล้ว' using errcode = 'P0001'; end if;
  insert into hw_medical_history (user_id, visit_date, hospital, doctor, chief_complaint, diagnosis, status, source)
  values (a.user_id, (a.scheduled_at at time zone 'Asia/Bangkok')::date, 'HappiWell Clinic', a.full_name, a.symptoms,
    (select r.diagnosis from hw_rx r where r.appointment_id = p_appt), 'approved', 'clinic');
end $$;
revoke all on function public.hw_complete_appointment(uuid) from public, anon;
grant execute on function public.hw_complete_appointment(uuid) to authenticated;

-- 4) Remed: ยาเดิมจากใบสั่งยาเทเลเมด + ยาที่คลินิกจ่ายตาม HN — แพทย์ที่มีนัดกับคนไข้คนนี้เท่านั้น
create or replace function public.hw_patient_med_history(p_patient uuid, p_limit int default 12)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_hn text; v_bare text; v_out jsonb; v_name text;
begin
  if auth.uid() is null or not public.is_my_patient(p_patient) then
    raise exception 'ไม่มีสิทธิ์ดูประวัติยาของคนไข้คนนี้' using errcode = '42501';
  end if;
  select nullif(btrim(hn), '') into v_hn from hw_users where id = p_patient;
  v_bare := coalesce(nullif(ltrim(v_hn, '0'), ''), v_hn);
  if v_hn is not null then
    select btrim(patient_name) into v_name from rcpt_receipts where ltrim(hn, '0') = v_bare order by visit_date desc, created_at desc limit 1;
  end if;
  with tele as (
    select 'telemed' source, r.id::text ref, (ap.scheduled_at at time zone 'Asia/Bangkok')::date d, doc.full_name doctor, r.diagnosis,
      jsonb_agg(jsonb_build_object('icode', i.icode, 'drug_name', i.drug_name, 'unit', i.unit, 'quantity', i.quantity, 'dosage', i.dosage,
        'frequency', i.frequency, 'duration', i.duration, 'instructions', i.instructions, 'preset', false) order by i.sort_order) items
    from hw_rx r join hw_appointments ap on ap.id = r.appointment_id left join hw_doctors doc on doc.id = r.doctor_id join hw_rx_items i on i.rx_id = r.id
    where r.patient_id = p_patient group by r.id, ap.scheduled_at, doc.full_name
  ), vis as (
    select distinct on (vn) vn, visit_date, doctor_name from rcpt_receipts
    where v_bare is not null and ltrim(hn, '0') = v_bare order by vn, voided, created_at desc
  ), clinic as (
    select 'clinic' source, v.vn ref, v.visit_date d, v.doctor_name doctor, null::text diagnosis,
      jsonb_agg(jsonb_build_object('icode', u.icode, 'drug_name', coalesce(upper(btrim(hd.drug_name || ' ' || coalesce(hd.strength, ''))), upper(pd.drug_name)),
        'unit', pd.unit, 'quantity', u.qty, 'dosage', hd.dosage, 'frequency', hd.frequency, 'duration', null, 'instructions', hd.instructions,
        'preset', true) order by pd.drug_name) items
    from vis v join proc_usage_log u on u.vn = v.vn and u.qty > 0 join proc_drugs pd on pd.icode = u.icode left join hw_drugs hd on hd.icode = u.icode
    group by v.vn, v.visit_date, v.doctor_name
  ), allv as (
    select * from (select * from tele union all select * from clinic) x order by d desc, source desc limit greatest(1, least(p_limit, 50))
  )
  select coalesce(jsonb_agg(jsonb_build_object('source', source, 'ref', ref, 'date', d, 'doctor', doctor, 'diagnosis', diagnosis, 'items', items) order by d desc, source desc), '[]'::jsonb)
  into v_out from allv;
  return jsonb_build_object('hn', v_hn, 'his_name', v_name, 'visits', v_out);
end $$;
revoke all on function public.hw_patient_med_history(uuid, int) from public, anon;
grant execute on function public.hw_patient_med_history(uuid, int) to authenticated;

-- 5) แอดมินค้นชื่อจาก HN ก่อนผูกกับบัญชีคนไข้
create or replace function public.hw_lookup_hn(p_hn text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb; b text := ltrim(btrim(p_hn), '0');
begin
  if not public.is_admin() then raise exception 'ไม่มีสิทธิ์' using errcode = '42501'; end if;
  if b !~ '^\d{1,9}$' then return null; end if;
  select jsonb_build_object('hn', lpad(b, 9, '0'), 'name', btrim(patient_name), 'last_visit', visit_date) into v
  from rcpt_receipts where ltrim(hn, '0') = b order by visit_date desc, created_at desc limit 1;
  return v;
end $$;
revoke all on function public.hw_lookup_hn(text) from public, anon;
grant execute on function public.hw_lookup_hn(text) to authenticated;

-- 6) เบอร์เดียวกันใช้ได้หลายคน (แม่กับลูก) — เดิมห้ามซ้ำ ทำให้สร้างบัญชีคนที่สองไม่ได้
drop index if exists public.idx_hw_users_phone;
create index if not exists idx_hw_users_phone_lookup on public.hw_users (phone) where phone is not null;
