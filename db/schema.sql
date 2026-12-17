create table if not exists ballots (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  name_key        text not null unique,
  slot_ranking    jsonb not null,
  week_ranking    jsonb not null,
  library_ranking jsonb not null,
  drive_minutes   jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Accounts for the game of the month. People sign in with Discord, Google, or an emailed link.
create table if not exists users (
  id           uuid primary key default gen_random_uuid(),
  display_name text not null,
  -- Verified email, used to sign in, to link sign-in methods, and for announcements the member
  -- asked for. Never shown to anyone else.
  email        text unique,
  created_at   timestamptz not null default now()
);

create table if not exists identities (
  provider   text not null,
  subject    text not null,
  user_id    uuid not null references users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (provider, subject)
);

-- Only a hash of the session token is stored.
create table if not exists sessions (
  token_hash text primary key,
  user_id    uuid not null references users on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists email_tokens (
  token_hash text primary key,
  email      text not null,
  expires_at timestamptz not null,
  used_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists email_tokens_email on email_tokens (email, created_at);

-- One row per game of the month vote, keyed by the month the winning game is discussed.
create table if not exists gotm_cycles (
  key                  text primary key,
  vote_opens_at        timestamptz,
  vote_closes_at       timestamptz,
  opened_announced_at  timestamptz,
  winner_announced_at  timestamptz,
  winner_nomination_id uuid
);

create table if not exists nominations (
  id             uuid primary key default gen_random_uuid(),
  cycle          text not null,
  user_id        uuid not null references users on delete cascade,
  wikidata_id    text,
  igdb_id        integer, -- From the old IGDB search. Older rows still carry it.
  title          text not null,
  platform       text not null,
  year           integer,
  cover_url      text,
  cover_width    integer,
  cover_height   integer,
  info_url       text,
  pitch          text,
  created_at     timestamptz not null default now(),
  removed_at     timestamptz
);
-- Added after the table first shipped.
alter table nominations add column if not exists wikidata_id text;
create unique index if not exists nominations_wikidata on nominations (cycle, wikidata_id)
  where removed_at is null and wikidata_id is not null;
create unique index if not exists nominations_igdb on nominations (cycle, igdb_id)
  where removed_at is null and igdb_id is not null;
create unique index if not exists nominations_title on nominations (cycle, lower(title), platform)
  where removed_at is null;
-- The game's page on howlongtobeat.com, for a link. Only the id, which comes from Wikidata.
alter table nominations add column if not exists hltb_id integer;
-- RetroAchievements players' median time to beat the game, looked up after it is nominated.
alter table nominations add column if not exists beat_seconds integer;
-- The console that time is for, if it isn't the platform that was nominated.
alter table nominations add column if not exists beat_console text;

create table if not exists game_ballots (
  cycle      text not null,
  user_id    uuid not null references users on delete cascade,
  ranking    jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (cycle, user_id)
);

-- RetroAchievements account a member linked, to count their "Game Beaten" awards.
-- The ULID is RA's stable id (usernames can change). ra_synced_at spaces out checks.
alter table users add column if not exists ra_ulid text unique;
alter table users add column if not exists ra_username text;
alter table users add column if not exists ra_synced_at timestamptz;

-- RetroAchievements game ids (a JSON array) whose awards count for this month's game.
alter table gotm_cycles add column if not exists ra_game_ids jsonb;

-- A host's notes on the ways to play this month's game, written like a Discord post. Sent with the winner email.
alter table gotm_cycles add column if not exists how_to_play text;
-- A draft of that guide handed in by a host's script, for a host to check and save. Never sent as it is.
alter table gotm_cycles add column if not exists how_to_play_draft text;
-- A host's sentence or two about this month's game, shown on the homepage card.
alter table gotm_cycles add column if not exists description text;

-- Who finished each month's game, on the honor system or through RetroAchievements.
create table if not exists completions (
  month        text not null, -- Same keys as GAME_PICKS and gotm_cycles.
  user_id      uuid not null references users on delete cascade,
  via          text not null, -- 'honor' or 'ra'
  finished_at  timestamptz not null,
  mastered_at  timestamptz,
  hardcore     boolean not null default false,
  -- Set once the Discord shout-out is claimed, and kept on unticking so ticking again never reposts.
  announced_at timestamptz,
  removed_at   timestamptz,
  created_at   timestamptz not null default now(),
  primary key (month, user_id)
);

-- A linked member's RetroAchievements progress on the game being played, counting only
-- achievements earned since the pick. Refreshed along with the finish checks.
create table if not exists ra_progress (
  month       text not null, -- Same keys as completions.
  user_id     uuid not null references users on delete cascade,
  ra_game_id  int not null, -- The set with the most progress, if the month has several.
  steps_done  int not null, -- Toward "Game Beaten": progression achievements plus the win condition,
  steps_total int not null, -- or every achievement if the set has neither type.
  beatable    boolean not null,
  earned      int not null,
  total       int not null,
  last_title  text,
  last_badge  text,
  last_at     timestamptz,
  updated_at  timestamptz not null default now(),
  primary key (month, user_id)
);

-- Members who asked for club news by email: a reminder before each meetup, when game of the
-- month voting opens, and the winner. Off unless they turn it on, and only sent to users.email.
alter table users add column if not exists email_announcements boolean not null default false;
-- Goes in the unsubscribe link of those emails, so turning them off never needs a sign-in.
alter table users add column if not exists unsubscribe_token text unique;

-- Who was sent each announcement. Rows are written before sending, so nobody gets one twice,
-- even when a host reopens a vote.
create table if not exists announcement_emails (
  announcement text not null, -- Such as 'reminder:2026-12', 'voting:2027-01', or 'winner:2027-01:<nomination id>'.
  user_id      uuid not null references users on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (announcement, user_id)
);

-- Who is coming to each meetup and what they are bringing. Names are shown to signed-in members only.
create table if not exists rsvps (
  month        text not null, -- The meetup's month, same keys as GAME_PICKS.
  user_id      uuid not null references users on delete cascade,
  answer       text not null, -- 'going', 'maybe', or 'no'
  bringing     text,
  -- Set once the Discord post about what they're bringing is claimed, and kept on clearing so it never reposts.
  announced_at timestamptz,
  removed_at   timestamptz,   -- A cleared RSVP.
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (month, user_id)
);

-- The Sacramento retro map: game stores, arcades, and repair shops. Members suggest places and
-- a host approves each one before it shows. The address is a business address, kept on purpose.
create table if not exists places (
  id           uuid primary key default gen_random_uuid(),
  -- Who suggested it. A place and its tips outlive the account.
  user_id      uuid references users on delete set null,
  name         text not null,
  category     text not null, -- 'store', 'arcade', or 'repair'
  address      text not null, -- As the geocoder wrote it.
  lat          double precision not null,
  lng          double precision not null,
  url          text,
  approved_at  timestamptz,   -- Null while it waits for a host.
  -- Set once the Discord post about the new place is claimed.
  announced_at timestamptz,
  removed_at   timestamptz,
  created_at   timestamptz not null default now()
);
create unique index if not exists places_name_address on places (lower(name), address)
  where removed_at is null;

-- One tip per member and place. Tips are shown to everyone, their authors to signed-in members only.
create table if not exists place_tips (
  place_id     uuid not null references places on delete cascade,
  user_id      uuid not null references users on delete cascade,
  body         text not null,
  -- Set once the Discord post about the tip is claimed, and kept on clearing so it never reposts.
  announced_at timestamptz,
  removed_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (place_id, user_id)
);
