-- WONY 팬사이트 · [1단계] 적용 전 현재 권한/정책 백업 (읽기 전용 - 아무것도 바꾸지 않는다)
--
-- Supabase Dashboard > SQL Editor에서 실행하고, 두 결과를 각각 CSV로 내려받아 보관한다
-- (Results 우측 상단 "Download CSV"). 롤백이 필요할 때 이 결과가 실제 원래 상태의 기준이다.
-- 저장소의 lockdown_public_write_rollback.sql은 저장소 SQL 기준 원래 상태라, 대시보드에서
-- 따로 만든 정책이 있었다면 이 백업 결과로 보완한다.

-- (1) 대상 테이블 + storage.objects의 모든 RLS 정책
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where (schemaname = 'public' and tablename in (
         'letters','fan_arts','videos','video_votes',
         'archive_entries','archive_images','archive_comments','timeline_images'))
   or (schemaname = 'storage' and tablename = 'objects')
order by schemaname, tablename, policyname;

-- (2) 대상 테이블에 anon/authenticated/PUBLIC이 가진 테이블 권한
select table_name, grantee, string_agg(privilege_type, ', ' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('letters','fan_arts','videos','video_votes',
                     'archive_entries','archive_images','archive_comments','timeline_images')
  and grantee in ('anon','authenticated','PUBLIC')
group by table_name, grantee
order by table_name, grantee;
