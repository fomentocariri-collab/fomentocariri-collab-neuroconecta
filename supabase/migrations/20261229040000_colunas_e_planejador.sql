-- Rotina, Agenda e Planejador voltam a gravar, e o Planejador passa a valer só para quem tem o módulo.
-- Só acrescenta colunas e regras: nenhum registro existente é alterado ou apagado. Pode rodar de novo.
BEGIN;

-- 1. Campos que as telas de Rotina e Agenda já enviavam e o banco não tinha.
ALTER TABLE public.routine_tasks
  ADD COLUMN IF NOT EXISTS time_slot TEXT,
  ADD COLUMN IF NOT EXISTS estimated_minutes INTEGER,
  ADD COLUMN IF NOT EXISTS reminder_time TEXT,
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS steps JSONB DEFAULT '[]'::jsonb;

ALTER TABLE public.agenda_events
  ADD COLUMN IF NOT EXISTS professional_or_place TEXT,
  ADD COLUMN IF NOT EXISTS completed BOOLEAN NOT NULL DEFAULT false;

-- 2. Quem pode planejar: a mesma tabela da tela Usuários & Acessos (src/lib/access.ts).
CREATE OR REPLACE FUNCTION nc_private.may_plan()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.is_super_admin(auth.uid()) OR (
    nc_private.account_status(auth.uid()) = 'adult' AND EXISTS (
      SELECT 1 FROM public.profiles p
      LEFT JOIN public.module_access m ON m.role = p.user_role AND m.module = 'atividade'
      WHERE p.id = auth.uid()
        AND coalesce(m.enabled, p.user_role IN ('psicologo', 'profissional_apoio', 'cuidador_educador'))
    )
  );
$$;
REVOKE ALL ON FUNCTION nc_private.may_plan() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION nc_private.may_plan() TO authenticated;

-- O esquema embutido no app não tem as tabelas do Planejador.
DO $$
DECLARE t TEXT; pol RECORD;
BEGIN
  IF to_regclass('public.planned_activities') IS NULL THEN RETURN; END IF;

  FOREACH t IN ARRAY ARRAY['planned_activities', 'activity_applications', 'psychopedagogy_plans'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS planner_insert ON public.%I', t);
    EXECUTE format('CREATE POLICY planner_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((SELECT nc_private.may_plan()))', t);
    EXECUTE format('DROP POLICY IF EXISTS planner_update ON public.%I', t);
    EXECUTE format('CREATE POLICY planner_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING ((SELECT nc_private.may_plan())) WITH CHECK ((SELECT nc_private.may_plan()))', t);
  END LOOP;

  -- Cadastrar outra pessoa: quem planeja ou quem abre prontuário. A autorização do responsável segue por função própria.
  DROP POLICY IF EXISTS person_role_insert ON public.assisted_people;
  CREATE POLICY person_role_insert ON public.assisted_people AS RESTRICTIVE FOR INSERT TO authenticated
    WITH CHECK ((SELECT nc_private.may_plan()) OR (SELECT nc_private.has_role('psicologo', 'profissional_apoio', 'superadmin')));

  -- O app também salva rascunho.
  ALTER TABLE public.planned_activities DROP CONSTRAINT IF EXISTS planned_activities_status_check;
  ALTER TABLE public.planned_activities ADD CONSTRAINT planned_activities_status_check
    CHECK (status IN ('DRAFT', 'READY', 'APPLIED', 'ARCHIVED'));

  -- Atividade sem aluno era legível por qualquer conta; agora só por quem a criou ou tem vínculo com a pessoa.
  FOR pol IN SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planned_activities' AND cmd = 'SELECT' AND permissive = 'PERMISSIVE' LOOP
    EXECUTE format('DROP POLICY %I ON public.planned_activities', pol.policyname);
  END LOOP;
  CREATE POLICY planned_activities_read ON public.planned_activities FOR SELECT TO authenticated
    USING (professional_user_id = (SELECT auth.uid()) OR EXISTS (
      SELECT 1 FROM public.professional_assisted_links l
      WHERE l.assisted_person_id = planned_activities.assisted_person_id
        AND l.professional_user_id = (SELECT auth.uid()) AND l.status = 'ACTIVE'));
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;

SELECT
  (SELECT count(*) = 7 FROM information_schema.columns WHERE table_schema = 'public' AND (
    (table_name = 'routine_tasks' AND column_name IN ('time_slot', 'estimated_minutes', 'reminder_time', 'image_url', 'steps'))
    OR (table_name = 'agenda_events' AND column_name IN ('professional_or_place', 'completed')))) AS colunas,
  (SELECT count(*) = 8 FROM pg_policies WHERE schemaname = 'public'
    AND policyname IN ('planner_insert', 'planner_update', 'person_role_insert', 'planned_activities_read')) AS planejador;
