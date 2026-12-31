-- ยังไม่ได้รันบนฐานจริง · ลบถาวร กู้คืนไม่ได้ · รันหลังเว็บใหม่ขึ้นแล้วและเจ้าของคลินิกยืนยันเท่านั้น
-- สมุดสุขภาพเหลือเล่มเดียวใน DocDesk ตารางเหล่านี้ไม่มีโค้ดใช้แล้ว
-- เก็บไว้: hw_vitals (สัญญาณชีพ/แพ้ยาตอนตรวจ) และ hw_medical_history (hw_complete_appointment เขียน)
begin;
-- ลบเฉพาะเมื่อมีแค่แถวความดันเดิมแถวเดียวที่ตรวจแล้ว ถ้ามีข้อมูลเพิ่มให้หยุด
do $$ begin
  if exists (select 1 from hw_bp_records where id <> 'f6b5cb7c-697c-4d17-a346-a63b8c2390da')
    or exists (select 1 from hw_dtx_records) or exists (select 1 from hw_medications) or exists (select 1 from hw_vaccines)
    or exists (select 1 from hw_lab_results) or exists (select 1 from hw_health_journal)
  then raise exception 'มีข้อมูลใหม่ในสมุดเก่า ต้องย้ายก่อนลบ'; end if;
end $$;
drop table hw_bp_records, hw_dtx_records, hw_medications, hw_vaccines, hw_lab_results, hw_health_journal;
commit;
