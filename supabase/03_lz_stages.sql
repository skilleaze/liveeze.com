-- LIVEEZE: editable enquiry stages (applied 2026-12-07).
alter table lz_enquiries drop constraint if exists lz_enquiries_status_check;
insert into lz_settings (key, value) values ('enq_statuses',
 '["New","No answer","Call back later","Contacted","Hot lead","Warm lead","Cold lead","Follow-up","Meeting fixed","Site visit","Quotation sent","Negotiation","Converted","Not interested","Wrong number","Lost"]'::jsonb)
on conflict (key) do nothing;
-- In the live project: closed stages = Converted, Lost, Not interested, Wrong number, Junk (lz_enquiries_list, lz_overview);
-- lz_settings_save accepts 'enq_statuses'; lz_enquiry_update moves New / No answer to Contacted after a call, WhatsApp, email or meeting.
