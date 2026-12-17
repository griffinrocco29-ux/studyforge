-- StudyForge Friends: run this once in Supabase SQL Editor.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username = lower(username) and username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null default 'Student',
  created_at timestamptz not null default now()
);
create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  check (sender_id <> receiver_id)
);
create index if not exists friend_requests_receiver_status_idx on public.friend_requests(receiver_id,status);
create index if not exists friend_requests_sender_status_idx on public.friend_requests(sender_id,status);
create table if not exists public.friendships (
  user_a uuid not null references public.profiles(id) on delete cascade,
  user_b uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_a,user_b),
  check (user_a < user_b)
);
create index if not exists friendships_user_b_idx on public.friendships(user_b);

create or replace function public.create_studyforge_profile()
returns trigger language plpgsql security definer set search_path = public
as $$
declare uname text;
begin
  uname := lower(coalesce(new.raw_user_meta_data->>'username',''));
  if uname !~ '^[a-z0-9_]{3,20}$' then
    uname := 'student_' || substr(replace(new.id::text,'-',''),1,10);
  end if;
  insert into public.profiles(id,username,display_name)
  values(new.id,uname,coalesce(nullif(new.raw_user_meta_data->>'display_name',''),'Student'))
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_studyforge_user_created on auth.users;
create trigger on_studyforge_user_created after insert on auth.users
for each row execute procedure public.create_studyforge_profile();

alter table public.profiles enable row level security;
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
-- The app accesses these tables only from its server using the service-role key.
-- Never put the service-role key in browser code.
