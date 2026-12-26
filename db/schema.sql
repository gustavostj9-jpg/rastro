-- Modelo de referência para PostgreSQL 15+. Ainda NÃO é usado pelo app:
-- ele entra quando você implementar SyncRepository (src/lib/sync/repository.ts) com seu banco.
-- Com PostGIS, troque as colunas jsonb de geometria por geography(MultiLineString) e use índice GiST.

create table app_user (
  id          uuid primary key default gen_random_uuid(),
  email       text unique,
  created_at  timestamptz not null default now()
);

create table trail_source (
  id        text primary key,
  label     text not null,
  kind      text not null check (kind in ('official','community','demo')),
  licence   text,
  base_url  text
);

create table trail (
  id                   text primary key,
  source_id            text not null references trail_source(id),
  external_id          text not null,
  official_source_url  text,
  name                 text not null,
  summary              text not null default '',
  region               text not null default '',
  country_code         char(2) not null,
  status               text not null check (status in ('open','partially_closed','closed','unknown')),
  difficulty           text not null check (difficulty in ('easy','moderate','hard','expert','unknown')),
  difficulty_estimated boolean not null default false,
  shape                text not null check (shape in ('loop','out_and_back','one_way','branched')),
  terrain              text not null,
  distance_m           integer not null,
  duration_min         integer not null,
  gain_m               integer,
  loss_m               integer,
  start_lat            double precision not null,
  start_lon            double precision not null,
  version              text not null,
  last_updated         timestamptz,
  last_checked         timestamptz not null default now(),
  unique (source_id, external_id)
);
create index trail_start_idx on trail (start_lat, start_lon);

create table trail_geometry (
  trail_id  text not null references trail(id) on delete cascade,
  version   text not null,
  geometry  jsonb not null,
  profile   jsonb,
  primary key (trail_id, version)
);

create table trail_warning (
  id            text primary key,
  trail_id      text not null references trail(id) on delete cascade,
  severity      text not null check (severity in ('info','caution','danger')),
  title         text not null,
  detail        text,
  source        text not null,
  official      boolean not null default false,
  lat           double precision,
  lon           double precision,
  updated_at    timestamptz not null,
  last_checked  timestamptz not null default now()
);
create index trail_warning_trail_idx on trail_warning (trail_id);

create table point_of_interest (
  id            text primary key,
  source_id     text not null references trail_source(id),
  kind          text not null,
  name          text not null,
  note          text,
  lat           double precision not null,
  lon           double precision not null,
  version       text not null,
  last_updated  timestamptz,
  last_checked  timestamptz not null default now()
);
create index poi_pos_idx on point_of_interest (lat, lon);

create table offline_package (
  version       text primary key,
  trail_id      text references trail(id) on delete cascade,
  bbox          double precision[] not null check (cardinality(bbox) = 4),
  generated_at  timestamptz not null default now()
);

-- Regiões baixadas ficam no aparelho; esta tabela só serve para restaurar a lista em outro telefone.
create table offline_region (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references app_user(id) on delete cascade,
  name             text not null,
  bbox             double precision[] not null check (cardinality(bbox) = 4),
  max_zoom         smallint not null,
  package_version  text references offline_package(version) on delete set null,
  created_at       timestamptz not null default now()
);

create table activity (
  id           text not null,
  user_id      uuid not null references app_user(id) on delete cascade,
  trail_id     text references trail(id) on delete set null,
  name         text not null,
  started_at   timestamptz not null,
  ended_at     timestamptz not null,
  distance_m   real not null,
  gain_m       real not null,
  loss_m       real not null,
  point_count  integer not null,
  synced_at    timestamptz not null default now(),
  primary key (user_id, id)
);

-- (user_id, activity_id, seq) torna o reenvio de lotes idempotente: insert ... on conflict do nothing.
create table activity_point (
  user_id      uuid not null,
  activity_id  text not null,
  seq          integer not null,
  lat          double precision not null,
  lon          double precision not null,
  accuracy     real not null,
  altitude     real,
  speed        real,
  heading      real,
  recorded_at  timestamptz not null,
  gap          text check (gap in ('signal','paused')),
  primary key (user_id, activity_id, seq),
  foreign key (user_id, activity_id) references activity(user_id, id) on delete cascade
);

create table user_marker (
  id           text not null,
  user_id      uuid not null references app_user(id) on delete cascade,
  activity_id  text,
  kind         text not null check (kind in ('car','camp','water','danger','shelter','meeting','other')),
  lat          double precision not null,
  lon          double precision not null,
  accuracy     real,
  note         text not null default '',
  created_at   timestamptz not null,
  primary key (user_id, id)
);
