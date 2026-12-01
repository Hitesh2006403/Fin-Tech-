-- ====================================================================
-- FINSIGHT MULTILINGUAL (EN / KN) & SPENDING LIMIT PREFERENCES MIGRATION
-- Safe, non-destructive additive migration preserving existing tables,
-- data, authentication, and Supabase Row Level Security (RLS) policies.
-- ====================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS preferred_language TEXT NOT NULL DEFAULT 'en';

ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS preferred_language TEXT NOT NULL DEFAULT 'en';

ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS daily_spending_limit NUMERIC(14,2) DEFAULT 0.00;

ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS monthly_budget_limit NUMERIC(14,2) DEFAULT 0.00;

ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS quiet_hours_start TEXT;

ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS quiet_hours_end TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_preferred_language_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_preferred_language_check
      CHECK (preferred_language IN ('en', 'kn'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'user_preferences_preferred_language_check'
  ) THEN
    ALTER TABLE public.user_preferences
      ADD CONSTRAINT user_preferences_preferred_language_check
      CHECK (preferred_language IN ('en', 'kn'));
  END IF;
END $$;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';
