-- DumasTrekk — schema PostgreSQL
-- Preços guardados em centavos (inteiro) para evitar erro de arredondamento.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT 'Administrador',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'viagem' CHECK (type IN ('viagem','passeio','trilha')),
  start_date DATE NOT NULL,
  end_date DATE,
  duration TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  included TEXT NOT NULL DEFAULT '',
  not_included TEXT NOT NULL DEFAULT '',
  difficulty TEXT NOT NULL DEFAULT '',
  seats_total INTEGER NOT NULL DEFAULT 0 CHECK (seats_total >= 0),
  seats_remaining INTEGER NOT NULL DEFAULT 0 CHECK (seats_remaining >= 0),
  meeting_point TEXT NOT NULL DEFAULT '',
  what_to_bring TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  deposit_percent INTEGER CHECK (deposit_percent IS NULL OR (deposit_percent >= 0 AND deposit_percent <= 100)),
  mp_payment_link TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','abertas','ultimas','esgotado')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  variations JSONB NOT NULL DEFAULT '[]'::jsonb,
  image_url TEXT NOT NULL DEFAULT '',
  stock INTEGER CHECK (stock IS NULL OR stock >= 0),
  mp_payment_link TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  customer_whatsapp TEXT NOT NULL,
  customer_email TEXT NOT NULL DEFAULT '',
  delivery_type TEXT NOT NULL DEFAULT 'retirada' CHECK (delivery_type IN ('retirada','frete')),
  subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents > 0),
  total_cents INTEGER NOT NULL CHECK (total_cents > 0),
  paid_cents INTEGER NOT NULL DEFAULT 0 CHECK (paid_cents >= 0),
  status TEXT NOT NULL DEFAULT 'aguardando_pagamento'
    CHECK (status IN ('aguardando_pagamento','pago','cancelado','expirado','estornado','em_disputa','enviado','entregue')),
  payment_status TEXT NOT NULL DEFAULT 'pendente',
  reconciliation_status TEXT NOT NULL DEFAULT 'ok',
  mp_preference_id TEXT,
  checkout_url TEXT,
  stock_decremented BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  variant TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0)
);

CREATE TABLE IF NOT EXISTS reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  trip_id UUID REFERENCES trips(id) ON DELETE SET NULL,
  trip_name TEXT NOT NULL,
  travelers INTEGER NOT NULL CHECK (travelers > 0),
  customer_name TEXT NOT NULL,
  customer_whatsapp TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  total_cents INTEGER NOT NULL CHECK (total_cents > 0),
  due_cents INTEGER NOT NULL CHECK (due_cents > 0),
  paid_cents INTEGER NOT NULL DEFAULT 0 CHECK (paid_cents >= 0),
  deposit_percent INTEGER NOT NULL DEFAULT 30,
  pay_type TEXT NOT NULL DEFAULT 'sinal' CHECK (pay_type IN ('sinal','total')),
  status TEXT NOT NULL DEFAULT 'aguardando_pagamento'
    CHECK (status IN ('aguardando_pagamento','confirmada','cancelada','expirada','estornada','em_disputa')),
  payment_status TEXT NOT NULL DEFAULT 'pendente',
  reconciliation_status TEXT NOT NULL DEFAULT 'ok',
  mp_preference_id TEXT,
  checkout_url TEXT,
  seats_decremented BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL DEFAULT 'mercadopago',
  provider_payment_id TEXT NOT NULL,
  external_reference TEXT,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  reservation_id UUID REFERENCES reservations(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT '',
  amount_cents INTEGER,
  currency_id TEXT NOT NULL DEFAULT 'BRL',
  raw JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_payment_id)
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL DEFAULT 'mercadopago',
  event_key TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'payment',
  resource_id TEXT NOT NULL DEFAULT '',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processed','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  UNIQUE (provider, event_key)
);

-- Migração idempotente para bancos já existentes
ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS reconciliation_status TEXT NOT NULL DEFAULT 'ok';

ALTER TABLE reservations ADD COLUMN IF NOT EXISTS paid_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reservations ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE reservations ADD COLUMN IF NOT EXISTS reconciliation_status TEXT NOT NULL DEFAULT 'ok';

ALTER TABLE payments ADD COLUMN IF NOT EXISTS currency_id TEXT NOT NULL DEFAULT 'BRL';

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'orders'::regclass
      AND contype = 'c'
      AND (
        conname IN ('chk_orders_status','chk_orders_subtotal_pos','chk_orders_total_pos','chk_orders_paid_nonneg')
        OR pg_get_constraintdef(oid) ~* '(^|[^a-z_])(status|total_cents|subtotal_cents|paid_cents)([^a-z_]|$)'
      )
  LOOP
    EXECUTE format('ALTER TABLE orders DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;

  ALTER TABLE orders
    ADD CONSTRAINT chk_orders_status CHECK (status IN ('aguardando_pagamento','pago','cancelado','expirado','estornado','em_disputa','enviado','entregue')),
    ADD CONSTRAINT chk_orders_subtotal_pos CHECK (subtotal_cents > 0),
    ADD CONSTRAINT chk_orders_total_pos CHECK (total_cents > 0),
    ADD CONSTRAINT chk_orders_paid_nonneg CHECK (paid_cents >= 0);

  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'reservations'::regclass
      AND contype = 'c'
      AND (
        conname IN ('chk_reservations_status','chk_reservations_total_pos','chk_reservations_due_pos','chk_reservations_paid_nonneg')
        OR pg_get_constraintdef(oid) ~* '(^|[^a-z_])(status|total_cents|due_cents|paid_cents)([^a-z_]|$)'
      )
  LOOP
    EXECUTE format('ALTER TABLE reservations DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;

  ALTER TABLE reservations
    ADD CONSTRAINT chk_reservations_status CHECK (status IN ('aguardando_pagamento','confirmada','cancelada','expirada','estornada','em_disputa')),
    ADD CONSTRAINT chk_reservations_total_pos CHECK (total_cents > 0),
    ADD CONSTRAINT chk_reservations_due_pos CHECK (due_cents > 0),
    ADD CONSTRAINT chk_reservations_paid_nonneg CHECK (paid_cents >= 0);
END $$;

CREATE INDEX IF NOT EXISTS idx_trips_status_start ON trips(status, start_date);
CREATE INDEX IF NOT EXISTS idx_products_active ON products(active, sort_order);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reservations_created ON reservations(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_reference ON payments(external_reference);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_reservations_trip ON reservations(trip_id);
CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_reservation ON payments(reservation_id);
CREATE INDEX IF NOT EXISTS idx_orders_pending_exp ON orders(expires_at) WHERE status = 'aguardando_pagamento';
CREATE INDEX IF NOT EXISTS idx_res_pending_exp ON reservations(expires_at) WHERE status = 'aguardando_pagamento';
CREATE INDEX IF NOT EXISTS idx_orders_pref ON orders(mp_preference_id) WHERE mp_preference_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_res_pref ON reservations(mp_preference_id) WHERE mp_preference_id IS NOT NULL;
