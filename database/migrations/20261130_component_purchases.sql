-- Prices paid for a component, recorded per supplier store and date.
-- Run once in the Supabase SQL editor (staging and live).

create table if not exists public.component_purchases (
  id uuid primary key default gen_random_uuid(),
  component_id uuid not null references public.components (id) on delete cascade,
  supplier_id uuid references public.suppliers (id) on delete set null,
  price_paid_aud numeric(10,2) not null check (price_paid_aud >= 0),
  purchased_on date not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_component_purchases_component_date
  on public.component_purchases (component_id, purchased_on desc, created_at desc);

alter table public.component_purchases enable row level security;
create policy component_purchases_admin_all on public.component_purchases
  for all to public using (is_admin()) with check (is_admin());

create trigger trg_component_purchases_audit
  after insert or delete or update on public.component_purchases
  for each row execute function audit_row_change();
