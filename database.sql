-- الصق هذا الملف كاملاً في SQL Editor ثم اضغط Run (مرة واحدة)
create table public.reports (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type text not null check (type in ('lost','found')),
  name text not null check (char_length(trim(name)) between 1 and 80),
  category text not null check (category in ('electronics','personal','books','other')),
  location text not null check (char_length(trim(location)) between 1 and 120),
  description text check (char_length(description) <= 500),
  image_url text,
  created_at timestamptz not null default now()
);
alter table public.reports enable row level security;
grant select, insert on public.reports to authenticated;

-- المسجلون فقط يرون البلاغات، وكل مستخدم يضيف باسمه فقط
create policy "read reports" on public.reports for select to authenticated using (true);
create policy "add own report" on public.reports for insert to authenticated with check (user_id = auth.uid());

-- مخزن الصور: حد 5 ميغابايت للصورة
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('items','items',true,5242880,array['image/jpeg','image/png','image/webp']);
create policy "upload own image" on storage.objects for insert to authenticated
with check (bucket_id = 'items' and (storage.foldername(name))[1] = auth.uid()::text);

-- شغّله مرة واحدة بعد setup.sql
alter table public.reports add column status text not null default 'open'
  check (status in ('open','returned'));
drop policy "add own report" on public.reports;
create policy "add own report" on public.reports for insert to authenticated
  with check (user_id = auth.uid() and status = 'open');

-- قائمة الموظفين (لا تُقرأ ولا تُعدل من الموقع)
create table public.staff (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.staff enable row level security;

create function public.is_staff() returns boolean
language sql security definer stable set search_path = '' as
$$ select exists (select 1 from public.staff where user_id = auth.uid()) $$;

create table public.claims (
  id bigint generated always as identity primary key,
  report_id bigint not null references public.reports(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  email text not null default (auth.jwt() ->> 'email'),
  proof text not null check (char_length(trim(proof)) between 5 and 500),
  status text not null default 'pending' check (status in ('pending','accepted','rejected')),
  created_at timestamptz not null default now(),
  unique (report_id, user_id)
);
alter table public.claims enable row level security;
grant select on public.claims to authenticated;
grant insert (report_id, proof) on public.claims to authenticated;

create policy "read own or staff" on public.claims for select to authenticated
  using (user_id = auth.uid() or public.is_staff());
create policy "add own claim" on public.claims for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending' and exists (
    select 1 from public.reports r where r.id = report_id and r.type = 'found' and r.status = 'open'));

-- قرار الموظف (ينفذ كاملاً أو لا ينفذ)
create function public.decide_claim(claim_id bigint, accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare rid bigint;
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  select report_id into rid from public.claims where id = claim_id and status = 'pending';
  if rid is null then raise exception 'claim already decided'; end if;
  -- قفل البلاغ حتى لا يُسلَّم الغرض مرتين
  perform 1 from public.reports where id = rid and status = 'open' for update;
  if not found then raise exception 'item already returned'; end if;
  if accept then
    update public.claims set status = case when id = claim_id then 'accepted' else 'rejected' end
      where report_id = rid and status = 'pending';
    update public.reports set status = 'returned' where id = rid;
  else
    update public.claims set status = 'rejected' where id = claim_id;
  end if;
end $$;
revoke execute on function public.is_staff(), public.decide_claim(bigint, boolean) from public, anon;
grant execute on function public.is_staff(), public.decide_claim(bigint, boolean) to authenticated;


-- شغّله مرة واحدة بعد upgrade.sql (يغني عن staff-limit.sql)
create extension if not exists pgcrypto with schema extensions;
drop trigger if exists limit_staff on public.staff;
drop function if exists public.limit_staff();
delete from public.staff;
alter table public.staff add column last_seen timestamptz not null default now();

create table public.staff_code (id boolean primary key default true check (id), hash text not null);
create table public.code_attempts (user_id uuid not null, at timestamptz not null default now());
alter table public.staff_code enable row level security;
alter table public.code_attempts enable row level security;

-- الموظف هو من يشغل مكاناً وكان نشطاً خلال آخر 10 دقائق
create or replace function public.is_staff() returns boolean
language sql security definer stable set search_path = '' as
$$ select exists (select 1 from public.staff
   where user_id = auth.uid() and last_seen > now() - interval '10 minutes') $$;

create function public.join_staff(code text) returns text
language plpgsql security definer set search_path = '' as $$
declare h text;
begin
  if auth.uid() is null then return 'bad'; end if;
  lock table public.staff in exclusive mode;
  -- منع تخمين الرمز: 5 محاولات خاطئة للحساب و30 للجميع
  if (select count(*) from public.code_attempts where user_id = auth.uid() and at > now() - interval '15 minutes') >= 5
     or (select count(*) from public.code_attempts where at > now() - interval '1 hour') >= 30
  then return 'wait'; end if;
  select hash into h from public.staff_code;
  if h is null or code is null or code = 'PUT-CODE-HERE' or extensions.crypt(code, h) <> h then
    insert into public.code_attempts (user_id) values (auth.uid());
    return 'bad';
  end if;
  delete from public.staff where last_seen <= now() - interval '10 minutes';
  if not exists (select 1 from public.staff where user_id = auth.uid())
     and (select count(*) from public.staff) >= 3 then return 'full'; end if;
  insert into public.staff (user_id) values (auth.uid())
    on conflict (user_id) do update set last_seen = now();
  return 'ok';
end $$;

create function public.staff_ping() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.staff set last_seen = now()
    where user_id = auth.uid() and last_seen > now() - interval '10 minutes';
  return found;
end $$;

create function public.leave_staff() returns void
language sql security definer set search_path = '' as
$$ delete from public.staff where user_id = auth.uid() $$;

revoke execute on function public.join_staff(text), public.staff_ping(), public.leave_staff() from public, anon;
grant execute on function public.join_staff(text), public.staff_ping(), public.leave_staff() to authenticated;

-- رمز الموظفين (لتغييره لاحقاً استخدم change-code.sql)
insert into public.staff_code (hash) values (extensions.crypt('U24788249', extensions.gen_salt('bf')))
on conflict (id) do update set hash = excluded.hash;
