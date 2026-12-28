-- ====================================================================
-- NEUROCONECTA — PERMISSÕES DA API
-- O Supabase deixou de liberar tabelas novas automaticamente para o app
-- (https://supabase.com/changelog/45329). Aqui a liberação é explícita:
-- só contas com login, e o RLS de cada tabela decide quais linhas.
-- Rode por último. Pode ser executada mais de uma vez.
-- ====================================================================
BEGIN;

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

DO $$
DECLARE t RECORD;
BEGIN
  FOR t IN
    SELECT c.relname, c.relrowsecurity FROM pg_catalog.pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relname = ANY (ARRAY[
      'profiles', 'audit_events', 'test_history', 'routine_tasks', 'mood_logs', 'caregiver_logs',
      'agenda_events', 'moment_assessments', 'assisted_people', 'professional_assisted_links',
      'planned_activities', 'activity_applications', 'psychopedagogy_plans', 'psychology_processes',
      'musicotherapist_qualifications', 'musicotherapy_cases', 'musicotherapy_indications',
      'musicotherapy_assessments', 'musicotherapy_plans', 'musicotherapy_goals', 'musicotherapy_sessions',
      'musicotherapy_session_addenda', 'musicotherapy_indicators', 'musicotherapy_documents',
      'musicotherapy_insurance_records', 'musicotherapy_reports'])
  LOOP
    IF NOT t.relrowsecurity THEN
      RAISE EXCEPTION 'A tabela % está sem RLS e não pode ser liberada.', t.relname;
    END IF;
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t.relname);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t.relname);
  END LOOP;
END;
$$;
REVOKE UPDATE, DELETE ON public.audit_events FROM authenticated;

COMMIT;
