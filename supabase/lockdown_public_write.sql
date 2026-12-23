-- WONY 팬사이트 · [2단계] 비로그인(anon)·authenticated의 수정/삭제 권한 차단 (2026-12 정식 공개 전)
--
-- 유지: 조회(SELECT), 등록(INSERT) - 편지·팬아트·영상 등록, 영상 투표, 관리자 화면의 아카이브/타임라인 등록,
--       Storage 업로드(fan-art / archive-images / timeline-images / video-thumbnails, 모두 upsert:false).
-- 차단: 모든 대상 테이블의 UPDATE / DELETE(+ TRUNCATE·REFERENCES·TRIGGER) 권한,
--       Storage 객체의 UPDATE / DELETE 정책.
-- 관리자 수정·삭제는 Supabase Dashboard(Table Editor / Storage)에서 한다 - Dashboard는 이 권한과 무관하다.
--
-- 한 트랜잭션으로 실행되어 중간에 실패하면 아무것도 바뀌지 않는다. 데이터는 건드리지 않는다.
-- 반드시 lockdown_0_backup_current.sql 결과를 먼저 저장한 뒤 실행한다.

begin;

-- 1. 테이블 권한: 수정/삭제 계열을 회수한다. 정책 이름과 무관하게(대시보드에서 만든 정책이 있어도) 확실히 막힌다.
revoke update, delete, truncate, references, trigger
  on public.letters, public.fan_arts, public.videos, public.video_votes,
     public.archive_entries, public.archive_images, public.archive_comments, public.timeline_images
  from anon, authenticated;

-- 2. 더 이상 쓰이지 않는 전체 허용(using true) 수정/삭제 정책 정리
drop policy if exists "letters_update_public" on public.letters;
drop policy if exists "letters_delete_public" on public.letters;
drop policy if exists "fan_arts_delete_public" on public.fan_arts;
drop policy if exists "videos_delete_public" on public.videos;
drop policy if exists "videos_update_public" on public.videos;
drop policy if exists "videos_update_thumbnail_backfill_temp" on public.videos;
drop policy if exists "archive_entries_update_all" on public.archive_entries;
drop policy if exists "archive_entries_delete_all" on public.archive_entries;
drop policy if exists "archive_images_update_all" on public.archive_images;
drop policy if exists "archive_images_delete_all" on public.archive_images;
drop policy if exists "archive_comments_update_all" on public.archive_comments;
drop policy if exists "archive_comments_delete_all" on public.archive_comments;
drop policy if exists "timeline_images_update_all" on public.timeline_images;
drop policy if exists "timeline_images_delete_all" on public.timeline_images;

-- 3. Storage: 파일 덮어쓰기/삭제 정책 제거(조회·업로드 정책은 그대로)
drop policy if exists "fan_art_storage_delete_public" on storage.objects;
drop policy if exists "fan_art_storage_delete_recent" on storage.objects;
drop policy if exists "archive_images_storage_update" on storage.objects;
drop policy if exists "archive_images_storage_delete" on storage.objects;
drop policy if exists "timeline_images_storage_update" on storage.objects;
drop policy if exists "timeline_images_storage_delete" on storage.objects;

-- 4. 삭제(soft delete)된 아카이브 기록은 공개 API로도 읽히지 않게 한다(사이트는 원래 deleted_at is null만 읽는다).
drop policy if exists "archive_entries_select_all" on public.archive_entries;
create policy "archive_entries_select_all"
  on public.archive_entries
  for select
  using (deleted_at is null);

commit;

-- [확인] 실행 후 아래 두 쿼리가 모두 0행이어야 한다(읽기 전용).
-- (a) anon/authenticated/PUBLIC에 남은 수정·삭제 계열 테이블 권한
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('letters','fan_arts','videos','video_votes',
                     'archive_entries','archive_images','archive_comments','timeline_images')
  and grantee in ('anon','authenticated','PUBLIC')
  and privilege_type in ('UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER');
-- (b) 비로그인 사용자에게 열린 Storage 수정·삭제 정책(대시보드에서 따로 만든 것이 있으면 여기 나온다)
select policyname, roles, cmd, qual
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and cmd in ('UPDATE','DELETE','ALL')
  and (roles && array['anon','authenticated','public']::name[]);
