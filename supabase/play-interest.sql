-- =====================================================================
-- تمرين — صفحة /play: طلبات الانضمام وإجابات السؤالين
-- ---------------------------------------------------------------------
-- يُنفَّذ مرة واحدة في SQL Editor على مشروع الإنتاج timrin-prod
-- (hzsxwnmbdkrmipjtfzlp). إعادة تنفيذه آمنة ولا تمسح أي بيانات.
--
-- لا يلمس أي جدول يستخدمه التطبيق: جدولان جديدان ودالتان جديدتان فقط.
--
--   play_interest  من ضغط «إي والله ودي» وأرسل: الاسم والمركز والأوقات والجوال
--   play_survey    إجابات السؤالين. interest_id فارغ لمن ضغط «لا، مو الحين»
--
-- الخصوصية: الجدولان فيهما أرقام جوالات. RLS مفعّل بلا أي سياسة، والصلاحيات
-- مسحوبة من anon و authenticated، فالصفحة تكتب عبر الدالتين ولا أحد يقرأ
-- القائمة إلا من لوحة Supabase.
--
-- للاطلاع على الطلبات مع الإجابات:
--   select i.*, s.heard_from, s.role
--   from public.play_interest i
--   left join public.play_survey s on s.interest_id = i.id
--   order by i.created_at desc;
--
-- للتراجع (يمسح الطلبات):
--   drop function public.submit_play_survey(text, text, uuid);
--   drop function public.submit_play_interest(text, text, text, text, text[], text, text);
--   drop table public.play_survey, public.play_interest;
-- =====================================================================

begin;

create table if not exists public.play_interest (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  name            text not null,
  player_position text not null,
  city            text not null,
  venue           text not null,
  slots           text[] not null,
  phone           text not null,
  source          text
);

create table if not exists public.play_survey (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  -- إجابة واحدة لكل طلب. القيم الفارغة لا تتعارض مع بعضها في unique.
  interest_id uuid unique references public.play_interest(id) on delete cascade,
  heard_from  text not null,
  role        text not null
);

alter table public.play_interest enable row level security;
alter table public.play_survey   enable row level security;
revoke all on public.play_interest, public.play_survey from public, anon, authenticated;

-- الصفحة عامة، فالتحقق هنا هو الحقيقي؛ تحقق الصفحة للراحة فقط.
create or replace function public.submit_play_interest(
  p_name text, p_position text, p_city text, p_venue text,
  p_slots text[], p_phone text, p_source text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if coalesce(char_length(btrim(p_name)), 0) not between 2 and 60 then
    raise exception 'invalid name' using errcode = '22023';
  end if;
  if p_position is null or p_position not in ('هجوم', 'وسط', 'دفاع', 'حارس') then
    raise exception 'invalid position' using errcode = '22023';
  end if;
  if coalesce(char_length(btrim(p_city)), 0) not between 1 and 80
     or coalesce(char_length(btrim(p_venue)), 0) not between 1 and 80 then
    raise exception 'invalid venue' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_slots), 0) not between 1 and 10
     or exists (select 1 from unnest(p_slots) s
                where s is null or char_length(s) not between 1 and 60) then
    raise exception 'invalid slots' using errcode = '22023';
  end if;
  if p_phone is null or p_phone !~ '^\+9665[0-9]{8}$' then
    raise exception 'invalid phone' using errcode = '22023';
  end if;

  insert into public.play_interest (name, player_position, city, venue, slots, phone, source)
  values (btrim(p_name), p_position, btrim(p_city), btrim(p_venue), p_slots, p_phone, left(p_source, 40))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.submit_play_survey(
  p_heard_from text, p_role text, p_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(char_length(btrim(p_heard_from)), 0) not between 1 and 80
     or coalesce(char_length(btrim(p_role)), 0) not between 1 and 80 then
    raise exception 'invalid answers' using errcode = '22023';
  end if;

  -- أول إجابة تبقى: لا يمكن تغيير إجابة طلب بعد حفظها.
  insert into public.play_survey (interest_id, heard_from, role)
  values (p_id, btrim(p_heard_from), btrim(p_role))
  on conflict (interest_id) do nothing;
end;
$$;

revoke execute on function public.submit_play_interest(text, text, text, text, text[], text, text) from public;
revoke execute on function public.submit_play_survey(text, text, uuid) from public;
grant execute on function public.submit_play_interest(text, text, text, text, text[], text, text) to anon, authenticated;
grant execute on function public.submit_play_survey(text, text, uuid) to anon, authenticated;

commit;

-- حتى ترى واجهة Supabase الدالتين فورًا.
notify pgrst, 'reload schema';
