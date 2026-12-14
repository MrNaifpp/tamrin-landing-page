-- =====================================================================
-- تمرين — لوحة التحكم: كل الفعاليات في تبويب «الفعاليات»، النشطة أولًا
-- ---------------------------------------------------------------------
-- يُنفَّذ مرة واحدة على مشروع الإنتاج timrin-prod (hzsxwnmbdkrmipjtfzlp)
-- من محرّر SQL في لوحة Supabase، بعد admin-dashboard.sql.
--
-- ما يضيفه:
--   admin_list_all_events(): كل الفعاليات بنفس حقول admin_list_active_events
--   وحقل status واحد، يُحسب بهذا الترتيب (أول شرط ينطبق):
--     'cancelled'  ملغاة
--     'draft'      لم تُنشر
--     'ended'      انتهى موعدها
--     'small'      في مجموعة بـ3 أعضاء أو أقل مع المالك
--     'active'     غير ذلك — نفس شرط admin_list_active_events
--   الترتيب: النشطة أولًا بالأقرب موعدًا، ثم البقية بالأحدث موعدًا.
--
-- قبل تشغيل هذا الملف تعرض الصفحة الفعاليات النشطة وحدها كما كانت.
-- قراءة فقط. لا يمسّ جدولًا ولا سياسة ولا دالة يستدعيها التطبيق.
-- =====================================================================

begin;

create or replace function public.admin_list_all_events()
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

  select coalesce(json_agg(r order by (r.status = 'active') desc,
                                      case when r.status = 'active' then r.start_date end asc,
                                      r.start_date desc), '[]'::json)
    into v_rows
  from (
    select
      e.id,
      e.name,
      w.name as workspace_name,
      coalesce(nullif(btrim(cu.name), ''), '—') as creator_name,
      e.location,
      e.start_date,
      e.end_date,
      e.price_per_person,
      e.total_price,
      e.max_participants,
      e.registration_locked,
      e.published_at,
      e.cancelled_at,
      (select count(*) from public.event_participants p
        where p.event_id = e.id)                      as participant_count,
      (select count(*) from public.event_waitlist wl
        where wl.event_id = e.id)                     as waitlist_count,
      (select count(*) from public.event_participants p2
        where p2.event_id = e.id and p2.payment_status = 'confirmed') as paid_count,
      case
        when e.cancelled_at is not null                       then 'cancelled'
        when e.published_at is null                           then 'draft'
        when coalesce(e.end_date, e.start_date) < now()       then 'ended'
        -- نعدّ غير المالك ثم نضيف 1، كما في admin_list_active_events.
        when (select count(*) from public.workspace_members m
               where m.workspace_id = e.workspace_id
                 and m.user_id <> w.owner_id) + 1 <= 3        then 'small'
        else 'active'
      end as status
    from public.events e
    join public.workspaces w on w.id = e.workspace_id
    left join public.users cu on cu.user_id = e.creator_id
  ) r;

  return v_rows;
end;
$$;

revoke execute on function public.admin_list_all_events() from public, anon;
grant  execute on function public.admin_list_all_events() to authenticated;

commit;
