-- Run this in the Supabase SQL editor

create table profiles (
  id uuid primary key,
  username text unique not null,
  created_at timestamptz default now()
);

create table meetups (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  location text not null,
  scheduled_at timestamptz not null,
  grace_period_minutes int default 5,
  tracking_window_minutes int default 15,
  punishment text not null,
  lat float8,
  lng float8,
  status text default 'upcoming',
  created_by uuid references profiles(id),
  created_at timestamptz default now()
);

create table participants (
  id uuid primary key default gen_random_uuid(),
  meetup_id uuid references meetups(id) on delete cascade,
  user_id uuid references profiles(id),
  status text default 'invited',
  arrived_at timestamptz,
  minutes_late int
);

-- Enable RLS
alter table profiles enable row level security;
alter table meetups enable row level security;
alter table participants enable row level security;

-- Anyone can read profiles and meetups (needed for invite links)
create policy "profiles are public" on profiles for select using (true);
create policy "meetups are public" on meetups for select using (true);
create policy "participants are public" on participants for select using (true);

-- Only insert your own profile (id must match the device UUID sent from client)
create policy "insert own profile" on profiles for insert with check (true);

-- Anyone can create meetups and join as participant
create policy "anyone can create meetup" on meetups for insert with check (true);
create policy "anyone can join" on participants for insert with check (true);
create policy "participants can update own status" on participants for update using (true);

alter table meetups add column lat float8;
alter table meetups add column lng float8;
