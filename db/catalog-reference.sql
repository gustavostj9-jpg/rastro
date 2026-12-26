-- Referência para o futuro: catálogo próprio de trilhas em PostgreSQL. NÃO é usado pelo app hoje,
-- que consulta as fontes ao vivo com cache. O banco em uso está em schema.sql.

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
