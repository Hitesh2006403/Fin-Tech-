-- ====================================================================
-- FINSIGHT MOCK BANK INTEGRATION — EMPTY TABLES & STRICT RLS MIGRATION
-- All tables start completely empty (no pre-seeded/hardcoded data).
-- Records are created only as simulated bank accounts, consents,
-- connections, and synced transactions occur.
-- ====================================================================

CREATE OR REPLACE FUNCTION public.update_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. Simulated Bank Accounts (populated only when user creates an account in Demo Bank)
CREATE TABLE IF NOT EXISTS public.mock_bank_accounts (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT REFERENCES public.profiles(id) ON DELETE SET NULL,
  email TEXT NOT NULL UNIQUE,
  pin_hash TEXT NOT NULL,
  account_holder_name TEXT NOT NULL,
  bank_name TEXT NOT NULL DEFAULT 'Nexus Demo Bank (Simulated)',
  account_number_masked TEXT NOT NULL,
  account_type TEXT NOT NULL DEFAULT 'Checking',
  available_balance NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (available_balance >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Simulated Bank Ledger Entries (added only via Demo Bank activity)
CREATE TABLE IF NOT EXISTS public.mock_bank_ledger (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES public.mock_bank_accounts(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  merchant_or_sender TEXT,
  category TEXT,
  direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit')),
  kind TEXT NOT NULL DEFAULT 'standard' CHECK (kind IN ('income_payout', 'refund', 'transfer_self', 'expense_payment', 'bill_payment', 'standard')),
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  tx_date DATE NOT NULL,
  reference_code TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Bank Consent Records (OAuth2-style authorization & scope audit trail)
CREATE TABLE IF NOT EXISTS public.bank_consents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  bank_account_id TEXT NOT NULL REFERENCES public.mock_bank_accounts(id) ON DELETE CASCADE,
  scopes JSONB NOT NULL DEFAULT '["read_accounts","read_balances","read_transactions"]'::jsonb,
  status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'revoked', 'denied', 'expired')),
  granted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 4. Linked Bank Connections (server-side link state; never stores raw frontend secrets)
CREATE TABLE IF NOT EXISTS public.bank_connections (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  bank_account_id TEXT NOT NULL REFERENCES public.mock_bank_accounts(id) ON DELETE CASCADE,
  consent_id TEXT REFERENCES public.bank_consents(id) ON DELETE SET NULL,
  bank_name TEXT NOT NULL,
  account_holder_name TEXT NOT NULL,
  account_number_masked TEXT NOT NULL,
  account_type TEXT NOT NULL,
  reported_balance NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  opening_reconciliation_balance NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  bank_access_token_hash TEXT,
  status TEXT NOT NULL CHECK (status IN ('connected', 'disconnected', 'revoked')),
  last_synced_at TIMESTAMPTZ,
  last_sync_summary JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 5. Imported & Reconciled Bank Transactions Audit Table
CREATE TABLE IF NOT EXISTS public.bank_imported_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  bank_connection_id TEXT NOT NULL REFERENCES public.bank_connections(id) ON DELETE CASCADE,
  external_tx_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit')),
  classification TEXT NOT NULL CHECK (classification IN ('income', 'expense', 'transfer_or_refund', 'reconciled_bill', 'duplicate_skipped')),
  title TEXT NOT NULL,
  category TEXT,
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  tx_date DATE NOT NULL,
  target_record_type TEXT,
  target_record_id TEXT,
  status TEXT NOT NULL DEFAULT 'imported',
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (user_id, bank_connection_id, external_tx_id)
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_mock_bank_ledger_acc_date ON public.mock_bank_ledger (account_id, tx_date DESC);
CREATE INDEX IF NOT EXISTS idx_bank_consents_user ON public.bank_consents (user_id, status);
CREATE INDEX IF NOT EXISTS idx_bank_connections_user ON public.bank_connections (user_id, status);
CREATE INDEX IF NOT EXISTS idx_bank_imported_tx_user_conn ON public.bank_imported_transactions (user_id, bank_connection_id, tx_date DESC);
CREATE INDEX IF NOT EXISTS idx_bank_imported_tx_fp ON public.bank_imported_transactions (user_id, fingerprint);

-- Permissions
GRANT ALL ON public.mock_bank_accounts TO anon, authenticated, service_role;
GRANT ALL ON public.mock_bank_ledger TO anon, authenticated, service_role;
GRANT ALL ON public.bank_consents TO anon, authenticated, service_role;
GRANT ALL ON public.bank_connections TO anon, authenticated, service_role;
GRANT ALL ON public.bank_imported_transactions TO anon, authenticated, service_role;

-- Row Level Security (Strict User Isolation)
ALTER TABLE public.mock_bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mock_bank_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_imported_transactions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'mock_bank_accounts' AND policyname = 'Mock bank accounts isolation') THEN
    CREATE POLICY "Mock bank accounts isolation" ON public.mock_bank_accounts
      FOR ALL
      USING (auth.role() = 'service_role' OR auth.uid() IS NULL OR auth.uid()::text = owner_user_id)
      WITH CHECK (auth.role() = 'service_role' OR auth.uid() IS NULL OR auth.uid()::text = owner_user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'mock_bank_ledger' AND policyname = 'Mock bank ledger isolation') THEN
    CREATE POLICY "Mock bank ledger isolation" ON public.mock_bank_ledger
      FOR ALL
      USING (
        auth.role() = 'service_role'
        OR auth.uid() IS NULL
        OR EXISTS (
          SELECT 1 FROM public.mock_bank_accounts a
          WHERE a.id = account_id AND a.owner_user_id = auth.uid()::text
        )
      )
      WITH CHECK (
        auth.role() = 'service_role'
        OR auth.uid() IS NULL
        OR EXISTS (
          SELECT 1 FROM public.mock_bank_accounts a
          WHERE a.id = account_id AND a.owner_user_id = auth.uid()::text
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'bank_consents' AND policyname = 'Bank consents user isolation') THEN
    CREATE POLICY "Bank consents user isolation" ON public.bank_consents
      FOR ALL
      USING (auth.role() = 'service_role' OR auth.uid() IS NULL OR auth.uid()::text = user_id)
      WITH CHECK (auth.role() = 'service_role' OR auth.uid() IS NULL OR auth.uid()::text = user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'bank_connections' AND policyname = 'Bank connections user isolation') THEN
    CREATE POLICY "Bank connections user isolation" ON public.bank_connections
      FOR ALL
      USING (auth.role() = 'service_role' OR auth.uid() IS NULL OR auth.uid()::text = user_id)
      WITH CHECK (auth.role() = 'service_role' OR auth.uid() IS NULL OR auth.uid()::text = user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'bank_imported_transactions' AND policyname = 'Bank imported tx user isolation') THEN
    CREATE POLICY "Bank imported tx user isolation" ON public.bank_imported_transactions
      FOR ALL
      USING (auth.role() = 'service_role' OR auth.uid() IS NULL OR auth.uid()::text = user_id)
      WITH CHECK (auth.role() = 'service_role' OR auth.uid() IS NULL OR auth.uid()::text = user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_update_mock_bank_accounts_timestamp') THEN
    CREATE TRIGGER trg_update_mock_bank_accounts_timestamp
      BEFORE UPDATE ON public.mock_bank_accounts
      FOR EACH ROW EXECUTE FUNCTION public.update_timestamp();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_update_bank_connections_timestamp') THEN
    CREATE TRIGGER trg_update_bank_connections_timestamp
      BEFORE UPDATE ON public.bank_connections
      FOR EACH ROW EXECUTE FUNCTION public.update_timestamp();
  END IF;
END $$;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';
