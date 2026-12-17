-- Execute este arquivo no Supabase > SQL Editor.
-- A tabela programacao e a tabela administradores existentes são mantidas.

create extension if not exists pgcrypto;

create table if not exists public.designacoes (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  categoria text not null,
  funcao text not null,
  participante text not null,
  detalhes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists designacoes_data_idx on public.designacoes (data);
create index if not exists designacoes_participante_idx on public.designacoes (participante);

alter table public.designacoes enable row level security;

drop policy if exists "designacoes_public_read" on public.designacoes;
create policy "designacoes_public_read"
  on public.designacoes for select
  to anon, authenticated
  using (true);

drop policy if exists "designacoes_admin_insert" on public.designacoes;
create policy "designacoes_admin_insert"
  on public.designacoes for insert
  to authenticated
  with check (exists (
    select 1 from public.administradores a where a.usuario_id = auth.uid()
  ));

drop policy if exists "designacoes_admin_update" on public.designacoes;
create policy "designacoes_admin_update"
  on public.designacoes for update
  to authenticated
  using (exists (
    select 1 from public.administradores a where a.usuario_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.administradores a where a.usuario_id = auth.uid()
  ));

drop policy if exists "designacoes_admin_delete" on public.designacoes;
create policy "designacoes_admin_delete"
  on public.designacoes for delete
  to authenticated
  using (exists (
    select 1 from public.administradores a where a.usuario_id = auth.uid()
  ));

grant select on public.designacoes to anon, authenticated;
grant insert, update, delete on public.designacoes to authenticated;

-- As tabelas abaixo só são acessadas pelas Netlify Functions com a chave service role.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  participant_name text not null,
  participant_key text not null,
  endpoint text not null,
  subscription jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (endpoint, participant_key)
);

create table if not exists public.notifications_sent (
  notification_key text primary key,
  sent_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;
alter table public.notifications_sent enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
revoke all on public.notifications_sent from anon, authenticated;
