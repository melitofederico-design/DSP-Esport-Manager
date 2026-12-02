-- Finto pg_net, SOLO per i test automatici: net.http_post registra la richiesta e non la invia.
create schema if not exists net;

create table net.http_request_queue (
  id         bigserial primary key,
  method     text not null,
  url        text,
  headers    jsonb,
  body       jsonb,
  created_at timestamptz not null default now()
);

create function net.http_post(
  url text,
  body jsonb default '{}'::jsonb,
  params jsonb default '{}'::jsonb,
  headers jsonb default '{"Content-Type": "application/json"}'::jsonb,
  timeout_milliseconds int default 5000
) returns bigint language sql as $$
  insert into net.http_request_queue (method, url, headers, body) values ('POST', url, headers, body) returning id
$$;

create function net.http_get(
  url text,
  params jsonb default '{}'::jsonb,
  headers jsonb default '{}'::jsonb,
  timeout_milliseconds int default 5000
) returns bigint language sql as $$
  insert into net.http_request_queue (method, url, headers) values ('GET', url, headers) returning id
$$;

-- risposte alle richieste (come nel vero pg_net): lette dalla pagina "Salute del sistema"
create table net._http_response (
  id           bigint,
  status_code  integer,
  content_type text,
  headers      jsonb,
  content      text,
  timed_out    boolean,
  error_msg    text,
  created      timestamptz not null default now()
);
