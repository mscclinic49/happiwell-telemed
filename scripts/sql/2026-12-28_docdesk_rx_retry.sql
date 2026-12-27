-- เชื่อม DocDesk ให้ครบ: ส่งใบสั่งยาไปกับ "ตรวจเสร็จ", ส่งใหม่เมื่อแก้ใบทีหลัง, ส่งซ้ำเมื่อ DocDesk ไม่ตอบ
-- รันตอนขึ้นเว็บจริง (หลัง 2026-12-28_rx_preset_remed.sql)
-- รันหลัง 2026-12-28_rx_preset_remed.sql

create or replace function public.hw_docdesk_emit(p_appt uuid, p_event text)
returns void language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text; v_payload jsonb; v_req bigint;
begin
  select jsonb_build_object(
    'event', p_event,
    'sent_at', now(),
    'appointment', jsonb_build_object(
      'telemed_id', a.id,
      'status', a.status,
      'scheduled_at', a.scheduled_at,
      'duration_minutes', coalesce(a.duration_minutes, 15),
      'source', a.source,
      'docdesk_appointment_id', a.docdesk_appointment_id,
      'docdesk_conversation_id', a.docdesk_conversation_id,
      'doctor_name', d.full_name,
      'patient_id', u.id,
      'patient_name', coalesce(nullif(trim(coalesce(u.title, '') || coalesce(u.first_name, '') || ' ' || coalesce(u.last_name, '')), ''), u.full_name),
      'phone', u.phone,
      'hn', u.hn,
      'join_url', public.hw_join_url(a.id),
      'cancelled_reason', a.cancelled_reason,
      -- ใบสั่งยา: เฉพาะตอนตรวจเสร็จหรือแก้ใบหลังตรวจเสร็จ (การวินิจฉัยและแชทกับแพทย์ไม่ส่งออก)
      'rx', case when p_event in ('completed', 'rx') then (
        select coalesce(jsonb_agg(jsonb_build_object('icode', i.icode, 'drug_name', i.drug_name, 'unit', i.unit, 'quantity', i.quantity,
          'dosage', i.dosage, 'frequency', i.frequency, 'duration', i.duration, 'instructions', i.instructions) order by i.sort_order), '[]'::jsonb)
        from hw_rx r join hw_rx_items i on i.rx_id = r.id where r.appointment_id = a.id) end
    )
  ) into v_payload
  from hw_appointments a
  left join hw_doctors d on d.id = a.doctor_id
  left join hw_users u on u.id = a.user_id
  where a.id = p_appt;
  if v_payload is null then return; end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'docdesk_events_url' limit 1;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'docdesk_integration_secret' limit 1;
  if v_url is not null and v_secret is not null then
    v_req := net.http_post(url := v_url, body := v_payload,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-telemed-secret', v_secret), timeout_milliseconds := 20000);
  end if;
  insert into hw_docdesk_events (appointment_id, event, payload, request_id) values (p_appt, p_event, v_payload, v_req);
exception when others then
  -- ส่งไม่ได้ต้องไม่ทำให้การจอง/ยกเลิก/เปิดห้องพัง
  raise warning 'hw_docdesk_emit(%, %) failed: %', p_appt, p_event, sqlerrm;
end $$;
revoke all on function public.hw_docdesk_emit(uuid, text) from public, anon, authenticated;

-- แก้ใบสั่งยาหลังตรวจเสร็จ → ส่งใบใหม่ (รอจนบันทึกครบทั้งใบ)
create or replace function public.trg_hw_rx_docdesk()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from hw_appointments where id = new.appointment_id and status = 'completed') then
    perform public.hw_docdesk_emit(new.appointment_id, 'rx');
  end if;
  return null;
end $$;
drop trigger if exists trg_hw_rx_docdesk on public.hw_rx;
create constraint trigger trg_hw_rx_docdesk after insert or update on public.hw_rx
  deferrable initially deferred for each row execute function public.trg_hw_rx_docdesk();

-- ส่งซ้ำ: DocDesk ตอบไม่ใช่ 2xx หรือไม่ตอบ ลองใหม่ทุก 5 นาที ไม่เกิน 6 ครั้ง ภายใน 24 ชม. (DocDesk รับซ้ำได้โดยไม่เกิดผลซ้ำ)
alter table public.hw_docdesk_events
  add column if not exists attempts int not null default 1,
  add column if not exists delivered_at timestamptz,
  add column if not exists last_status int;
create index if not exists hw_docdesk_events_open_idx on public.hw_docdesk_events (created_at) where delivered_at is null;

create or replace function public.hw_docdesk_retry()
returns void language plpgsql security definer set search_path = public as $$
declare r record; v_url text; v_secret text; v_req bigint;
begin
  update hw_docdesk_events e set delivered_at = now(), last_status = h.status_code
  from net._http_response h where h.id = e.request_id and e.delivered_at is null and h.status_code between 200 and 299;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'docdesk_events_url' limit 1;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'docdesk_integration_secret' limit 1;
  if v_url is null or v_secret is null then return; end if;
  for r in
    select e.id, e.payload, e.event, h.status_code from hw_docdesk_events e left join net._http_response h on h.id = e.request_id
    where e.delivered_at is null and e.attempts < 6 and e.created_at > now() - interval '24 hours' and e.created_at < now() - interval '1 minute'
      -- "แพทย์พร้อมแล้ว" ที่ช้าไปไม่มีประโยชน์ · มีเหตุการณ์ใหม่กว่าของนัดเดียวกันชนิดเดียวกัน = ไม่ต้องส่งอันเก่า
      and (e.event <> 'room_open' or e.created_at > now() - interval '10 minutes')
      and not exists (select 1 from hw_docdesk_events n where n.appointment_id = e.appointment_id and n.id > e.id
        and n.event = e.event)
    order by e.id limit 50
  loop
    v_req := net.http_post(url := v_url, body := r.payload,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-telemed-secret', v_secret), timeout_milliseconds := 20000);
    update hw_docdesk_events set request_id = v_req, attempts = attempts + 1, last_status = r.status_code where id = r.id;
  end loop;
end $$;
revoke all on function public.hw_docdesk_retry() from public, anon, authenticated;
select cron.schedule('telemed-docdesk-retry', '*/5 * * * *', 'select public.hw_docdesk_retry()');
