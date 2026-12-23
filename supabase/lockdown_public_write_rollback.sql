-- WONY 팬사이트 · [롤백 - 예비용] 저장소 SQL 기준 원래 정책으로 되돌린다.
-- ★ 우선 lockdown_0_backup_current.sql (H)로 적용 직전 운영 상태에서 생성한 롤백 SQL을 쓴다(운영 스키마가
--   저장소 SQL과 다를 수 있어 그쪽이 정확하다). 이 파일은 (H) 결과를 잃어버렸을 때만 쓴다.
-- TRUNCATE/REFERENCES/TRIGGER는 백업 결과에 있었던 경우에만 다시 부여한다(앱은 쓰지 않음).

begin;

grant update, delete on public.letters to anon, authenticated;
grant delete on public.fan_arts to anon, authenticated;
grant update, delete on public.videos to anon, authenticated;
grant update, delete on public.archive_entries, public.archive_images,
                       public.archive_comments, public.timeline_images to anon, authenticated;

create policy "letters_update_public" on public.letters for update using (true) with check (is_approved = true);
create policy "letters_delete_public" on public.letters for delete using (true);
create policy "fan_arts_delete_public" on public.fan_arts for delete using (true);
create policy "videos_delete_public" on public.videos for delete using (true);
create policy "videos_update_public" on public.videos for update using (true) with check (is_approved = true);
create policy "archive_entries_update_all" on public.archive_entries for update using (true) with check (true);
create policy "archive_entries_delete_all" on public.archive_entries for delete using (true);
create policy "archive_images_update_all" on public.archive_images for update using (true) with check (true);
create policy "archive_images_delete_all" on public.archive_images for delete using (true);
create policy "archive_comments_update_all" on public.archive_comments for update using (true) with check (true);
create policy "archive_comments_delete_all" on public.archive_comments for delete using (true);
create policy "timeline_images_update_all" on public.timeline_images for update using (true) with check (true);
create policy "timeline_images_delete_all" on public.timeline_images for delete using (true);

create policy "fan_art_storage_delete_public" on storage.objects for delete to anon, authenticated
  using (bucket_id = 'fan-art');
create policy "archive_images_storage_update" on storage.objects for update to anon, authenticated
  using (bucket_id = 'archive-images') with check (bucket_id = 'archive-images');
create policy "archive_images_storage_delete" on storage.objects for delete to anon, authenticated
  using (bucket_id = 'archive-images');
create policy "timeline_images_storage_update" on storage.objects for update to anon, authenticated
  using (bucket_id = 'timeline-images') with check (bucket_id = 'timeline-images');
create policy "timeline_images_storage_delete" on storage.objects for delete to anon, authenticated
  using (bucket_id = 'timeline-images');

commit;
