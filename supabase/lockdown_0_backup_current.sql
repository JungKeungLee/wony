-- WONY 팬사이트 · [1단계] 운영 DB 점검 + 롤백 SQL 생성 (모두 읽기 전용 - 아무것도 바꾸지 않는다)
--
-- Supabase Dashboard > SQL Editor에서 쿼리를 하나씩 실행하고, 각 결과를 CSV로 내려받아 보관한다.
-- 저장소 SQL과 운영 스키마가 다를 수 있으므로(예: 운영 letters.id는 bigint), 적용·롤백은 이 결과를 기준으로 한다.

-- (A) 대상 테이블의 RLS 활성화 여부 - 모두 rls_enabled = true여야 한다.
select c.relname as table_name, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by c.relname;

-- (B) public 스키마 전체 + storage.objects의 RLS 정책
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public' or (schemaname = 'storage' and tablename in ('objects', 'buckets'))
order by schemaname, tablename, cmd, policyname;

-- (C) anon/authenticated/PUBLIC의 테이블·뷰 권한(public 스키마 전체)
select table_name, grantee, string_agg(privilege_type, ', ' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon', 'authenticated', 'PUBLIC')
group by table_name, grantee
order by table_name, grantee;

-- (D) 비로그인 사용자가 실행할 수 있는 public 함수(RPC로 호출 가능) - security_definer = true면 RLS를 우회하므로 특히 확인
select p.proname as function_name, pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer, has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
order by p.proname;

-- (E) public 스키마의 뷰 - security_invoker가 아니면 만든 사람 권한으로 RLS 없이 읽힌다
select c.relname as view_name, coalesce(c.reloptions::text, '') as options
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('v', 'm');

-- (F) Storage 버킷 설정
select id, public, file_size_limit, allowed_mime_types from storage.buckets order by id;

-- (G) 대상 테이블의 기본 키·고유 제약(스키마 차이 확인용)
select conrelid::regclass as table_name, conname, contype, pg_get_constraintdef(oid) as definition
from pg_constraint
where connamespace = 'public'::regnamespace and contype in ('p', 'u')
order by 1, 2;

-- (H) ★ 롤백 SQL 생성 (archive_entries_select_all은 "drop policy if exists ..." 후 다시 만들어야 한다 - 적용 SQL이 같은 이름으로 다시 만들기 때문) - lockdown_public_write.sql이 지우는 정책과 회수하는 권한을 "지금 운영 상태 그대로"
--     되살리는 문장을 만든다. 결과의 statement 열을 그대로 복사해 파일로 보관하면 그것이 정확한 롤백 SQL이다.
select statement from (
  select 1 as ord, format('create policy %I on %I.%I as %s for %s to %s%s%s;',
           policyname, schemaname, tablename, permissive, cmd, array_to_string(roles, ', '),
           case when qual is not null then ' using (' || qual || ')' else '' end,
           case when with_check is not null then ' with check (' || with_check || ')' else '' end) as statement
  from pg_policies
  where (schemaname = 'public' and policyname in (
           'letters_update_public','letters_delete_public','fan_arts_delete_public','videos_delete_public',
           'videos_update_public','videos_update_thumbnail_backfill_temp',
           'archive_entries_update_all','archive_entries_delete_all','archive_images_update_all','archive_images_delete_all',
           'archive_comments_update_all','archive_comments_delete_all','timeline_images_update_all','timeline_images_delete_all',
           'archive_entries_insert_all','archive_images_insert_all','archive_comments_insert_all','timeline_images_insert_all',
           'archive_entries_select_all'))
     or (schemaname = 'storage' and tablename = 'objects' and policyname in (
           'fan_art_storage_delete_public','fan_art_storage_delete_recent',
           'archive_images_storage_update','archive_images_storage_delete',
           'timeline_images_storage_update','timeline_images_storage_delete',
           'archive_images_storage_insert','timeline_images_storage_insert'))
  union all
  select 2, format('grant %s on %I.%I to %I;', privilege_type, table_schema, table_name, grantee)
  from information_schema.role_table_grants
  where table_schema = 'public' and grantee in ('anon', 'authenticated')
    and table_name in ('letters','fan_arts','videos','video_votes',
                       'archive_entries','archive_images','archive_comments','timeline_images')
    and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER')
) s order by ord, statement;
