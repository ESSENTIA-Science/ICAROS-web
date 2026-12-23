-- Local-only display values for ./dev.sh. Never run this against a deployed database.
-- The production clone has no video IDs, position titles, sponsor list or mission PDF yet,
-- so these screens would be empty locally. Every statement only fills a value that is still empty.
-- psql variable: youtube_id (11 characters, or empty to leave videos out).
\set ON_ERROR_STOP on
begin;

-- Department leads get the "부장" title when they have none.
update icaros.members m set position_title = '부장'
 where m.position_title is null
   and exists (select 1 from icaros.member_departments md where md.member_id = m.id and md.is_lead);

-- Example sponsor list for the Thanks to block.
insert into icaros.site_settings (key, value) values ('donate.thanks', E'로컬 예시 후원 1\n로컬 예시 후원 2\n로컬 예시 후원 3')
on conflict (key) do update set value = excluded.value where icaros.site_settings.value is null or icaros.site_settings.value = '';

-- A placeholder PDF attached to the latest mission. build-web-local.mjs writes the file itself under ICAROS_DEV_SKIP_MEDIA=1.
insert into icaros.media (id, bucket, key, original_filename, mime, size, status, entity_type, entity_id)
select '00000000-0000-4000-8000-00000000d001', 'icaros-dev-placeholder', 'icaros-web/dev-placeholder/mission-report.pdf', 'mission-report.pdf',
       'application/pdf', 1, 'ready', 'mission', x.id::text
  from (select id from icaros.missions where published order by launch_date desc, id limit 1) x
on conflict (id) do nothing;
update icaros.missions x set body_md = x.body_md || E'\n\n[로컬 자리표시 보고서](/api/media/00000000-0000-4000-8000-00000000d001 "icaros:pdf")'
 where x.id::text = (select entity_id from icaros.media where id = '00000000-0000-4000-8000-00000000d001')
   and x.body_md not like '%00000000-0000-4000-8000-00000000d001%';

-- Videos only when an ID was given.
insert into icaros.site_settings (key, value)
select 'home.youtube_id', :'youtube_id' where :'youtube_id' <> ''
on conflict (key) do update set value = excluded.value where icaros.site_settings.value is null or icaros.site_settings.value = '';
update icaros.missions set youtube_id = :'youtube_id'
 where :'youtube_id' <> '' and youtube_id is null
   and id = (select id from icaros.missions where published order by launch_date desc, id limit 1);
update icaros.rockets set youtube_id = :'youtube_id'
 where :'youtube_id' <> '' and youtube_id is null
   and id = (select id from icaros.rockets where published order by sort_order, id limit 1);

commit;
