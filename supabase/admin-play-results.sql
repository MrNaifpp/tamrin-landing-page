-- =====================================================================
-- تمرين — لوحة التحكم: تبويب «طلبات اللعب» (نتائج صفحة /play)
-- ---------------------------------------------------------------------
-- يُنفَّذ مرة واحدة على مشروع الإنتاج timrin-prod (hzsxwnmbdkrmipjtfzlp)
-- من محرّر SQL في لوحة Supabase، بعد admin-dashboard.sql و play-interest.sql.
--
-- ما يضيفه:
--   admin_list_play_results(): كل من أرسل من صفحة /play، الأحدث أولًا.
--     joined = true   طلب انضمام، ومعه إجابتا السؤالين إن أجاب
--     joined = false  ضغط «لا، مو الحين» وأجاب عن السؤالين فقط
--
-- فيه أرقام جوالات، فلا يُرجع شيئًا إلا لمشرف (is_current_user_admin).
-- قراءة فقط. لا يمسّ جدولًا ولا سياسة ولا دالة يستدعيها التطبيق.
--
-- للتراجع: drop function public.admin_list_play_results();
-- =====================================================================

begin;

create or replace function public.admin_list_play_results()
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

  select coalesce(json_agg(r order by r.created_at desc), '[]'::json)
    into v_rows
  from (
    select i.id, i.created_at, true as joined,
           i.name, i.player_position, i.city, i.venue, i.slots, i.phone, i.source,
           s.heard_from, s.role
    from public.play_interest i
    left join public.play_survey s on s.interest_id = i.id
    union all
    select s.id, s.created_at, false,
           null, null, null, null, null, null, null,
           s.heard_from, s.role
    from public.play_survey s
    where s.interest_id is null
  ) r;

  return v_rows;
end;
$$;

revoke execute on function public.admin_list_play_results() from public, anon;
grant  execute on function public.admin_list_play_results() to authenticated;

commit;

-- حتى ترى واجهة Supabase الدالة فورًا.
notify pgrst, 'reload schema';
