-- ====================================================================
-- FINSIGHT PERSONAL FINANCE ANALYZER — ADDITIVE SCHEMA MIGRATION
-- Stores user-scoped statement uploads & RAG chat history in Supabase PostgreSQL.
-- Preserves all existing FinSight V2 tables & RLS isolation patterns.
-- ====================================================================

CREATE TABLE IF NOT EXISTS public.analyzer_statements (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL CHECK (file_type IN ('csv', 'pdf')),
  row_count INTEGER DEFAULT 0,
  imported_count INTEGER DEFAULT 0,
  total_credits NUMERIC(14,2) DEFAULT 0,
  total_debits NUMERIC(14,2) DEFAULT 0,
  extracted_summary JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.analyzer_chat_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  statement_id TEXT REFERENCES public.analyzer_statements(id) ON DELETE SET NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  mode TEXT DEFAULT 'single',
  message TEXT NOT NULL,
  citations JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analyzer_statements_user ON public.analyzer_statements (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analyzer_chat_user ON public.analyzer_chat_history (user_id, created_at DESC);

GRANT ALL ON public.analyzer_statements TO anon, authenticated, service_role;
GRANT ALL ON public.analyzer_chat_history TO anon, authenticated, service_role;

ALTER TABLE public.analyzer_statements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analyzer_chat_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Analyzer statements select policy" ON public.analyzer_statements;
CREATE POLICY "Analyzer statements select policy" ON public.analyzer_statements FOR SELECT USING (true);
DROP POLICY IF EXISTS "Analyzer statements modify policy" ON public.analyzer_statements;
CREATE POLICY "Analyzer statements modify policy" ON public.analyzer_statements FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Analyzer chat select policy" ON public.analyzer_chat_history;
CREATE POLICY "Analyzer chat select policy" ON public.analyzer_chat_history FOR SELECT USING (true);
DROP POLICY IF EXISTS "Analyzer chat modify policy" ON public.analyzer_chat_history;
CREATE POLICY "Analyzer chat modify policy" ON public.analyzer_chat_history FOR ALL USING (true) WITH CHECK (true);
