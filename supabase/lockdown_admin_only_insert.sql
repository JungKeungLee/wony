-- WONY 팬사이트 · [선택] 아카이브·타임라인 "등록"까지 비로그인 사용자에게서 막는다.
--
-- 아카이브 기록/대표 이미지/MEMORY NOTE와 타임라인 사진은 운영자만 만드는 콘텐츠인데, 지금은 공개 키만 있으면
-- 누구나 새 행과 파일을 추가할 수 있다(사이트 버튼은 관리자 화면에만 있지만 DB는 열려 있음).
-- 이 파일을 적용하면 이후 추가도 Supabase Dashboard에서만 할 수 있다(사이트의 관리자용 추가 버튼은 실패한다).
-- 편지·팬아트·영상 등록, 영상 투표, 영상 썸네일 업로드는 영향 없음.
-- 롤백은 lockdown_0_backup_current.sql (H) 결과에 이 정책들과 INSERT 권한이 함께 들어 있다.

begin;

revoke insert on public.archive_entries, public.archive_images, public.archive_comments, public.timeline_images
  from anon, authenticated;

drop policy if exists "archive_entries_insert_all" on public.archive_entries;
drop policy if exists "archive_images_insert_all" on public.archive_images;
drop policy if exists "archive_comments_insert_all" on public.archive_comments;
drop policy if exists "timeline_images_insert_all" on public.timeline_images;

drop policy if exists "archive_images_storage_insert" on storage.objects;
drop policy if exists "timeline_images_storage_insert" on storage.objects;

commit;
