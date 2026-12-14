-- =====================================================================
-- تمرين — لوحة التحكم: كل المجموعات في فلتر المستخدمين، النشطة أولًا
-- ---------------------------------------------------------------------
-- يُنفَّذ مرة واحدة على مشروع الإنتاج timrin-prod (hzsxwnmbdkrmipjtfzlp)
-- من محرّر SQL في لوحة Supabase، بعد admin-users-groups.sql.
--
-- ما يضيفه:
--   admin_list_workspaces(): كل المجموعات مع حقل is_active، مرتّبة:
--   النشطة أولًا ثم البقية، وكلٌّ منهما بالاسم.
--
-- «نشطة» بنفس تعريف admin_active_workspace_ids() في admin-users-groups.sql.
-- قبل تشغيل هذا الملف تعرض الصفحة المجموعات النشطة فقط كما كانت.
--
-- قراءة فقط. لا يمسّ جدولًا ولا سياسة ولا دالة يستدعيها التطبيق.
-- =====================================================================

begin;

create or replace function public.admin_list_workspaces()
returns json
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare v_rows json;
begin
  if not public.is_current_user_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select coalesce(json_agg(r order by r.is_active desc, r.name), '[]'::json) into v_rows
  from (
    select w.id, w.name,
           w.id in (select public.admin_active_workspace_ids()) as is_active
    from public.workspaces w
  ) r;

  return v_rows;
end;
$$;

revoke execute on function public.admin_list_workspaces() from public, anon;
grant  execute on function public.admin_list_workspaces() to authenticated;

commit;
