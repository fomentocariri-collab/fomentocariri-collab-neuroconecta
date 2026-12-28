-- Remédios, gatilhos, testes, avaliação do momento e perfil de aprendizagem passam a ficar no banco.
-- Só acrescenta uma tabela e regras: nenhum registro existente é alterado ou apagado. Pode rodar de novo.
BEGIN;

CREATE TABLE IF NOT EXISTS public.personal_records (
  owner_user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('medication', 'sensory_trigger', 'learning_profile', 'test_result', 'moment_assessment')),
  id TEXT NOT NULL CHECK (length(id) BETWEEN 1 AND 100),
  -- De quem é o perfil de aprendizagem, quando não é da própria conta.
  person_id UUID CHECK (person_id IS NULL OR kind = 'learning_profile'),
  data JSONB NOT NULL CHECK (jsonb_typeof(data) = 'object' AND octet_length(data::text) <= 65536),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_user_id, kind, id)
);

-- Pessoa cadastrada por esta conta ou acompanhada por ela, com a autorização em dia.
CREATE OR REPLACE FUNCTION nc_private.may_record_person(person UUID)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF person IS NULL THEN RETURN true; END IF;
  IF to_regclass('public.assisted_people') IS NULL THEN RETURN false; END IF;
  RETURN nc_private.person_cleared(person) AND (
    EXISTS (SELECT 1 FROM public.assisted_people p WHERE p.id = person AND p.created_by = auth.uid())
    OR EXISTS (SELECT 1 FROM public.professional_assisted_links l
      WHERE l.assisted_person_id = person AND l.professional_user_id = auth.uid() AND l.status = 'ACTIVE'));
END $$;
REVOKE ALL ON FUNCTION nc_private.may_record_person(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION nc_private.may_record_person(UUID) TO authenticated;

-- O esquema embutido no app não tem cadastro de pessoas.
DO $$ BEGIN
  IF to_regclass('public.assisted_people') IS NOT NULL THEN
    ALTER TABLE public.personal_records DROP CONSTRAINT IF EXISTS personal_records_person_fk;
    -- Se o cadastro da pessoa sai, o perfil dela sai junto.
    ALTER TABLE public.personal_records ADD CONSTRAINT personal_records_person_fk
      FOREIGN KEY (person_id) REFERENCES public.assisted_people(id) ON DELETE CASCADE;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS personal_records_person ON public.personal_records (person_id) WHERE person_id IS NOT NULL;

ALTER TABLE public.personal_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.personal_records FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.personal_records TO authenticated;

DROP POLICY IF EXISTS account_open ON public.personal_records;
CREATE POLICY account_open ON public.personal_records AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT nc_private.account_open())) WITH CHECK ((SELECT nc_private.account_open()));
DROP POLICY IF EXISTS records_select ON public.personal_records;
CREATE POLICY records_select ON public.personal_records FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS records_insert ON public.personal_records;
CREATE POLICY records_insert ON public.personal_records FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()) AND nc_private.may_record_person(person_id));
DROP POLICY IF EXISTS records_update ON public.personal_records;
CREATE POLICY records_update ON public.personal_records FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()) AND nc_private.may_record_person(person_id))
  WITH CHECK (owner_user_id = (SELECT auth.uid()) AND nc_private.may_record_person(person_id));
DROP POLICY IF EXISTS records_delete ON public.personal_records;
CREATE POLICY records_delete ON public.personal_records FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

-- O responsável vê se a conta está em uso: conta também estes registros, sem mostrar o conteúdo.
CREATE OR REPLACE FUNCTION public.my_dependents()
RETURNS TABLE (id UUID, name TEXT, email TEXT, band TEXT, adult_on DATE, paused BOOLEAN, created_at TIMESTAMPTZ,
  last_sign_in TIMESTAMPTZ, records BIGINT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM nc_private.require_adult();
  RETURN QUERY
    SELECT d.user_id, d.name, u.email::text, CASE WHEN d.child_until > nc_private.local_today() THEN 'child' ELSE 'adolescent' END,
      d.adult_on, d.paused_at IS NOT NULL, d.created_at, u.last_sign_in_at,
      (SELECT count(*) FROM public.server_records r WHERE r.subject_id = d.user_id::text)
        + (SELECT count(*) FROM public.mood_logs r WHERE r.owner_user_id = d.user_id)
        + (SELECT count(*) FROM public.routine_tasks r WHERE r.owner_user_id = d.user_id)
        + (SELECT count(*) FROM public.agenda_events r WHERE r.owner_user_id = d.user_id)
        + (SELECT count(*) FROM public.test_history r WHERE r.owner_user_id = d.user_id)
        + (SELECT count(*) FROM public.personal_records r WHERE r.owner_user_id = d.user_id)
    FROM nc_private.dependents d JOIN auth.users u ON u.id = d.user_id
    WHERE d.guardian_id = auth.uid() AND d.adult_on > nc_private.local_today() ORDER BY d.created_at;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;

SELECT
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.personal_records'::regclass) AS tabela,
  (SELECT count(*) = 5 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'personal_records') AS regras;
