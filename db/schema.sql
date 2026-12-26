-- Banco do Rastro (PostgreSQL 14+). Aplicado por scripts/migrate.mjs a cada build.
-- Tudo aqui precisa poder rodar de novo sem estragar nada: só "if not exists".

-- Contas (formato da biblioteca better-auth 1.7).
create table if not exists "user" ("id" text primary key, "name" text not null, "email" text not null unique, "emailVerified" boolean not null, "image" text, "createdAt" timestamptz default current_timestamp not null, "updatedAt" timestamptz default current_timestamp not null);
create table if not exists "session" ("id" text primary key, "expiresAt" timestamptz not null, "token" text not null unique, "createdAt" timestamptz default current_timestamp not null, "updatedAt" timestamptz not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade);
create table if not exists "account" ("id" text primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, "scope" text, "password" text, "createdAt" timestamptz default current_timestamp not null, "updatedAt" timestamptz not null);
create table if not exists "verification" ("id" text primary key, "identifier" text not null, "value" text not null, "expiresAt" timestamptz not null, "createdAt" timestamptz default current_timestamp not null, "updatedAt" timestamptz default current_timestamp not null);
create table if not exists "rateLimit" ("id" text primary key, "key" text not null unique, "count" integer not null, "lastRequest" bigint not null);
create index if not exists "session_userId_idx" on "session" ("userId");
create index if not exists "account_userId_idx" on "account" ("userId");
create index if not exists "verification_identifier_idx" on "verification" ("identifier");

create table if not exists user_preferences (
  user_id     text primary key references "user" ("id") on delete cascade,
  data        jsonb not null,
  changed_at  bigint not null
);

create table if not exists activity (
  user_id     text not null references "user" ("id") on delete cascade,
  id          text not null,
  data        jsonb not null,
  started_at  timestamptz not null,
  synced_at   timestamptz not null default now(),
  primary key (user_id, id)
);
-- Pontos em blocos de até 1000: bem menor que uma linha por ponto, e reenviar um bloco não duplica nada.
create table if not exists activity_chunk (
  user_id      text not null,
  activity_id  text not null,
  first_seq    integer not null,
  points       jsonb not null,
  primary key (user_id, activity_id, first_seq),
  foreign key (user_id, activity_id) references activity (user_id, id) on delete cascade
);
create table if not exists user_marker (
  user_id  text not null references "user" ("id") on delete cascade,
  id       text not null,
  data     jsonb not null,
  primary key (user_id, id)
);

create table if not exists trail_report (
  id          uuid primary key,
  user_id     text not null references "user" ("id") on delete cascade,
  trail_id    text not null,
  kind        text not null,
  note        text not null default '',
  lat         double precision,
  lon         double precision,
  hidden      boolean not null default false,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index if not exists trail_report_trail_idx on trail_report (trail_id, expires_at);
create index if not exists trail_report_user_idx on trail_report (user_id, created_at);
create table if not exists report_photo (
  id         uuid primary key,
  report_id  uuid not null references trail_report (id) on delete cascade,
  position   smallint not null,
  jpeg       bytea not null
);
create index if not exists report_photo_report_idx on report_photo (report_id);
-- Voto de cada pessoa: "ainda está assim" ou denúncia. Uma vez cada.
create table if not exists report_vote (
  report_id  uuid not null references trail_report (id) on delete cascade,
  user_id    text not null references "user" ("id") on delete cascade,
  vote       text not null check (vote in ('confirm', 'flag')),
  created_at timestamptz not null default now(),
  primary key (report_id, user_id, vote)
);
