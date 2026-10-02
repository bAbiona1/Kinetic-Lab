create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_email text not null,
  full_name text not null,
  shipping_address jsonb not null,
  subtotal numeric(10, 2) not null check (subtotal >= 0),
  shipping_fee numeric(10, 2) not null default 0 check (shipping_fee >= 0),
  total_amount numeric(10, 2) not null check (total_amount >= 0),
  status text not null default 'confirmed',
  created_at timestamptz not null default now()
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  created_at timestamptz not null default now()
);

create index if not exists order_items_order_id_idx
  on public.order_items(order_id);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;

drop policy if exists orders_public_insert on public.orders;
create policy orders_public_insert
  on public.orders for insert to anon, authenticated
  with check (true);

drop policy if exists orders_public_read on public.orders;
create policy orders_public_read
  on public.orders for select to anon, authenticated
  using (true);

drop policy if exists order_items_public_insert on public.order_items;
create policy order_items_public_insert
  on public.order_items for insert to anon, authenticated
  with check (true);

drop policy if exists order_items_public_read on public.order_items;
create policy order_items_public_read
  on public.order_items for select to anon, authenticated
  using (true);

revoke select on table public.orders from public, anon, authenticated;
grant select (id, order_number, subtotal, shipping_fee, total_amount, status, created_at)
  on table public.orders to anon, authenticated;
grant insert (order_number, user_email, full_name, shipping_address, subtotal, shipping_fee, total_amount, status)
  on table public.orders to anon, authenticated;

revoke select on table public.order_items from public, anon, authenticated;
grant select (id, order_id, product_name, quantity, unit_price, created_at)
  on table public.order_items to anon, authenticated;
grant insert (order_id, product_id, product_name, quantity, unit_price)
  on table public.order_items to anon, authenticated;