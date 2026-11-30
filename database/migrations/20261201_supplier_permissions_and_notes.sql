-- Per-store permissions, main contact position, and conversation notes.
-- Run once in the Supabase SQL editor (live and staging).

alter table public.suppliers
  add column if not exists sausage_sizzle_permission text not null default 'unknown'
    check (sausage_sizzle_permission in ('unknown', 'yes', 'no')),
  add column if not exists event_permission text not null default 'unknown'
    check (event_permission in ('unknown', 'yes', 'no')),
  add column if not exists main_contact_position text;

create table if not exists public.supplier_notes (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  note text not null check (char_length(note) between 1 and 4000),
  created_by_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_supplier_notes_supplier_created
  on public.supplier_notes (supplier_id, created_at desc);

alter table public.supplier_notes enable row level security;
create policy supplier_notes_admin_all on public.supplier_notes
  for all to public using (is_admin()) with check (is_admin());

create trigger trg_supplier_notes_audit
  after insert or delete or update on public.supplier_notes
  for each row execute function audit_row_change();
