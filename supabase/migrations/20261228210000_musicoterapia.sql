-- ====================================================================
-- NEUROCONECTA — MUSICOTERAPIA LIGADA AO BANCO
-- Rode depois de 20261228190000_perfis_de_acesso.sql, antes de publicar a versão do app que a usa.
-- Pode ser executada mais de uma vez. Não apaga registros.
--
-- Quem acessa um prontuário: só o profissional responsável por ele, com perfil de
-- psicólogo ou terapeuta aprovado (ou superadmin, nos casos que ele mesmo abriu).
-- ====================================================================
BEGIN;

DO $$ BEGIN
  IF to_regclass('public.assisted_people') IS NULL OR to_regclass('public.musicotherapy_reports') IS NULL
     OR to_regprocedure('nc_private.has_role(text[])') IS NULL THEN
    RAISE EXCEPTION 'Rode antes os scripts anteriores (veja PUBLICAR-NO-CLOUDFLARE.md).';
  END IF;
END $$;

-- 1. O paciente é uma pessoa cadastrada (assisted_people), que não precisa ter login.
-- Parte das tabelas exigia uma conta do app e recusaria qualquer registro.
DO $$
DECLARE fk RECORD;
BEGIN
  FOR fk IN
    SELECT con.conrelid::regclass AS tbl, con.conname
    FROM pg_catalog.pg_constraint con
    JOIN pg_catalog.pg_attribute a ON a.attrelid = con.conrelid AND con.conkey = ARRAY[a.attnum]
    JOIN pg_catalog.pg_class c ON c.oid = con.conrelid
    WHERE con.contype = 'f' AND con.confrelid = 'auth.users'::regclass AND a.attname = 'patient_id'
      AND c.relnamespace = 'public'::regnamespace AND c.relname LIKE 'musicotherapy\_%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', fk.tbl, fk.conname);
    EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I FOREIGN KEY (patient_id)
      REFERENCES public.assisted_people(id) ON DELETE CASCADE', fk.tbl, fk.conname);
  END LOOP;
END $$;

-- Metas, respostas observadas (1 a 5) e demais campos do formulário de sessão sem coluna própria.
ALTER TABLE public.musicotherapy_sessions ADD COLUMN IF NOT EXISTS form_data JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 2. Perguntas usadas pelas policies.
CREATE OR REPLACE FUNCTION nc_private.mt_clinician()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT nc_private.has_role('psicologo', 'profissional_apoio', 'superadmin');
$$;

CREATE OR REPLACE FUNCTION nc_private.mt_owns_case(target UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT nc_private.mt_clinician() AND EXISTS (
    SELECT 1 FROM public.musicotherapy_cases c WHERE c.id = target AND c.professional_id = auth.uid());
$$;

-- Para gravar, o paciente do registro tem de ser o paciente do caso.
CREATE OR REPLACE FUNCTION nc_private.mt_owns_case(target UUID, patient UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT nc_private.mt_clinician() AND EXISTS (
    SELECT 1 FROM public.musicotherapy_cases c
    WHERE c.id = target AND c.patient_id = patient AND c.professional_id = auth.uid());
$$;

-- Arquivos ficam em <id do caso>/<id do documento>/<nome>.
CREATE OR REPLACE FUNCTION nc_private.mt_owns_file(path TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT nc_private.mt_clinician() AND EXISTS (
    SELECT 1 FROM public.musicotherapy_cases c
    WHERE c.id::text = split_part(path, '/', 1) AND c.professional_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION nc_private.mt_may_attend(person UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.assisted_people p WHERE p.id = person AND p.created_by = auth.uid())
    OR EXISTS (SELECT 1 FROM public.professional_assisted_links l
      WHERE l.assisted_person_id = person AND l.professional_user_id = auth.uid() AND l.status = 'ACTIVE');
$$;

REVOKE ALL ON FUNCTION nc_private.mt_clinician(), nc_private.mt_owns_case(UUID), nc_private.mt_owns_case(UUID, UUID),
  nc_private.mt_owns_file(TEXT), nc_private.mt_may_attend(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION nc_private.mt_clinician(), nc_private.mt_owns_case(UUID), nc_private.mt_owns_case(UUID, UUID),
  nc_private.mt_owns_file(TEXT), nc_private.mt_may_attend(UUID) TO authenticated;

-- 3. Regras de acesso. As antigas se somavam (OR) e deixavam alterar sessão assinada, por isso saem todas.
DO $$
DECLARE r RECORD;
BEGIN
  PERFORM nc_private.drop_policies('musicotherapy_cases');
  ALTER TABLE public.musicotherapy_cases ENABLE ROW LEVEL SECURITY;
  CREATE POLICY mt_select ON public.musicotherapy_cases FOR SELECT TO authenticated
    USING (professional_id = (SELECT auth.uid()) AND (SELECT nc_private.mt_clinician()));
  CREATE POLICY mt_insert ON public.musicotherapy_cases FOR INSERT TO authenticated
    WITH CHECK (professional_id = (SELECT auth.uid()) AND (SELECT nc_private.mt_clinician())
      AND nc_private.mt_may_attend(patient_id));
  CREATE POLICY mt_update ON public.musicotherapy_cases FOR UPDATE TO authenticated
    USING (professional_id = (SELECT auth.uid()) AND (SELECT nc_private.mt_clinician()))
    WITH CHECK (professional_id = (SELECT auth.uid()) AND nc_private.mt_may_attend(patient_id));

  -- author: coluna que identifica quem gravou. edit/del: linhas que ainda podem mudar ou sair.
  FOR r IN SELECT * FROM (VALUES
    ('indications',       'created_by',      'true',               'false'),
    ('assessments',       'professional_id', $s$status = 'draft'$s$, $s$status = 'draft'$s$),
    ('plans',             'professional_id', 'true',               'false'),
    ('goals',             'professional_id', 'true',               'true'),
    ('sessions',          'professional_id', $s$status = 'draft'$s$, $s$status = 'draft'$s$),
    ('indicators',        'professional_id', 'true',               'true'),
    ('documents',         'uploaded_by',     'false',              'true'),
    ('insurance_records', NULL,              'true',               'false'),
    ('reports',           'generated_by',    'false',              'false')
  ) AS v(t, author, edit, del) LOOP
    PERFORM nc_private.drop_policies('musicotherapy_' || r.t);
    EXECUTE format('ALTER TABLE public.musicotherapy_%I ENABLE ROW LEVEL SECURITY', r.t);
    EXECUTE format('CREATE POLICY mt_select ON public.musicotherapy_%I FOR SELECT TO authenticated
      USING (nc_private.mt_owns_case(case_id))', r.t);
    EXECUTE format('CREATE POLICY mt_insert ON public.musicotherapy_%I FOR INSERT TO authenticated
      WITH CHECK (nc_private.mt_owns_case(case_id, patient_id) AND %s AND %s)', r.t,
      CASE WHEN r.author IS NULL THEN 'true' ELSE format('%I = (SELECT auth.uid())', r.author) END,
      CASE WHEN r.t IN ('assessments', 'sessions') THEN $s$status IN ('draft', 'signed')$s$ ELSE 'true' END);
    IF r.edit <> 'false' THEN
      EXECUTE format('CREATE POLICY mt_update ON public.musicotherapy_%I FOR UPDATE TO authenticated
        USING (nc_private.mt_owns_case(case_id) AND %s) WITH CHECK (nc_private.mt_owns_case(case_id, patient_id) AND %s)',
        r.t, r.edit, CASE WHEN r.t IN ('assessments', 'sessions') THEN $s$status IN ('draft', 'signed')$s$ ELSE 'true' END);
    END IF;
    IF r.del <> 'false' THEN
      EXECUTE format('CREATE POLICY mt_delete ON public.musicotherapy_%I FOR DELETE TO authenticated
        USING (nc_private.mt_owns_case(case_id) AND %s)', r.t, r.del);
    END IF;
  END LOOP;

  PERFORM nc_private.drop_policies('musicotherapy_session_addenda');
  ALTER TABLE public.musicotherapy_session_addenda ENABLE ROW LEVEL SECURITY;
  CREATE POLICY mt_select ON public.musicotherapy_session_addenda FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.musicotherapy_sessions s WHERE s.id = session_id));
  CREATE POLICY mt_insert ON public.musicotherapy_session_addenda FOR INSERT TO authenticated
    WITH CHECK (author_id = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.musicotherapy_sessions s
      WHERE s.id = session_id AND s.status IN ('signed', 'corrected_by_addendum')));
END $$;

-- 4. Data e autoria da assinatura vêm do servidor, e um registro não troca de caso nem de autor.
CREATE OR REPLACE FUNCTION nc_private.mt_stamp_record()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.case_id := OLD.case_id;
    NEW.patient_id := OLD.patient_id;
    NEW.professional_id := OLD.professional_id;
    NEW.created_at := OLD.created_at;
  ELSE
    NEW.created_at := now();
  END IF;
  NEW.updated_at := now();
  IF NEW.status = 'draft' THEN
    NEW.signed_at := NULL;
    NEW.signed_by := NULL;
  ELSIF TG_OP = 'INSERT' OR OLD.status = 'draft' THEN
    NEW.signed_at := now();
    NEW.signed_by := auth.uid();
  ELSE
    NEW.signed_at := OLD.signed_at;
    NEW.signed_by := OLD.signed_by;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS mt_stamp_record ON public.musicotherapy_sessions;
CREATE TRIGGER mt_stamp_record BEFORE INSERT OR UPDATE ON public.musicotherapy_sessions
  FOR EACH ROW EXECUTE FUNCTION nc_private.mt_stamp_record();
DROP TRIGGER IF EXISTS mt_stamp_record ON public.musicotherapy_assessments;
CREATE TRIGGER mt_stamp_record BEFORE INSERT OR UPDATE ON public.musicotherapy_assessments
  FOR EACH ROW EXECUTE FUNCTION nc_private.mt_stamp_record();

-- A auditoria da assinatura só cobria sessão que passava por rascunho.
CREATE OR REPLACE FUNCTION public.audit_session_finalization()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'signed' AND (TG_OP = 'INSERT' OR OLD.status = 'draft') THEN
    INSERT INTO public.audit_events (actor_user_id, action, entity_type, entity_id, after_data, source)
    VALUES (auth.uid(), 'CLINICAL_SESSION_FINALIZED', TG_TABLE_NAME, NEW.id::text,
      jsonb_build_object('status', NEW.status, 'version', NEW.version, 'finalized_by', NEW.signed_by, 'finalized_at', NEW.signed_at),
      'supabase_db_trigger');
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.audit_session_finalization() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_audit_session_finalization ON public.musicotherapy_sessions;
CREATE TRIGGER trg_audit_session_finalization AFTER INSERT OR UPDATE ON public.musicotherapy_sessions
  FOR EACH ROW EXECUTE FUNCTION public.audit_session_finalization();
DROP TRIGGER IF EXISTS trg_audit_session_finalization ON public.musicotherapy_assessments;
CREATE TRIGGER trg_audit_session_finalization AFTER INSERT OR UPDATE ON public.musicotherapy_assessments
  FOR EACH ROW EXECUTE FUNCTION public.audit_session_finalization();

-- 5. Adendo: única forma de corrigir uma sessão assinada. A cópia da sessão é feita aqui, não pelo navegador.
CREATE OR REPLACE FUNCTION nc_private.mt_fill_addendum()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  SELECT to_jsonb(s) INTO NEW.previous_snapshot FROM public.musicotherapy_sessions s WHERE s.id = NEW.session_id FOR UPDATE;
  SELECT count(*) + 1 INTO NEW.version_number FROM public.musicotherapy_session_addenda a WHERE a.session_id = NEW.session_id;
  NEW.created_at := now();
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION nc_private.mt_mark_corrected()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.musicotherapy_sessions SET status = 'corrected_by_addendum' WHERE id = NEW.session_id;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION nc_private.mt_stamp_record(), nc_private.mt_fill_addendum(), nc_private.mt_mark_corrected()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS mt_fill_addendum ON public.musicotherapy_session_addenda;
CREATE TRIGGER mt_fill_addendum BEFORE INSERT ON public.musicotherapy_session_addenda
  FOR EACH ROW EXECUTE FUNCTION nc_private.mt_fill_addendum();
DROP TRIGGER IF EXISTS mt_mark_corrected ON public.musicotherapy_session_addenda;
CREATE TRIGGER mt_mark_corrected AFTER INSERT ON public.musicotherapy_session_addenda
  FOR EACH ROW EXECUTE FUNCTION nc_private.mt_mark_corrected();

-- 6. Abre o prontuário: cadastra a pessoa e o caso juntos, ou nenhum dos dois. Valem as policies de quem chama.
CREATE OR REPLACE FUNCTION public.mt_open_case(
  p_patient_name TEXT, p_start_date TEXT, p_professional_name TEXT, p_professional_register TEXT DEFAULT NULL,
  p_birth_date DATE DEFAULT NULL, p_pronouns TEXT DEFAULT NULL, p_ciptea TEXT DEFAULT NULL, p_diagnosis_status TEXT DEFAULT NULL
) RETURNS public.musicotherapy_cases LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE person UUID := gen_random_uuid(); opened public.musicotherapy_cases;
BEGIN
  IF coalesce(btrim(p_patient_name), '') = '' OR coalesce(btrim(p_professional_name), '') = '' THEN
    RAISE EXCEPTION 'Informe o nome da pessoa e do profissional.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.assisted_people (id, created_by, full_name, birth_date)
  VALUES (person, auth.uid(), btrim(p_patient_name), p_birth_date);
  INSERT INTO public.musicotherapy_cases (patient_id, patient_name, patient_birth_date, patient_pronouns, patient_ciptea,
    patient_diagnosis_status, professional_id, professional_name, professional_register, start_date, created_by, updated_by)
  VALUES (person, btrim(p_patient_name), p_birth_date::text, p_pronouns, p_ciptea,
    p_diagnosis_status, auth.uid(), btrim(p_professional_name), p_professional_register, p_start_date, auth.uid(), auth.uid())
  RETURNING * INTO opened;
  RETURN opened;
END $$;
REVOKE ALL ON FUNCTION public.mt_open_case(TEXT, TEXT, TEXT, TEXT, DATE, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mt_open_case(TEXT, TEXT, TEXT, TEXT, DATE, TEXT, TEXT, TEXT) TO authenticated;

-- 7. Espaço privado dos documentos: PDF, PNG ou JPEG, até 25 MB.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('musicotherapy-documents-private', 'musicotherapy-documents-private', false, 26214400,
  ARRAY['application/pdf', 'image/png', 'image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

DROP POLICY IF EXISTS mt_files_select ON storage.objects;
CREATE POLICY mt_files_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'musicotherapy-documents-private' AND nc_private.mt_owns_file(name));
DROP POLICY IF EXISTS mt_files_insert ON storage.objects;
CREATE POLICY mt_files_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'musicotherapy-documents-private' AND nc_private.mt_owns_file(name));
DROP POLICY IF EXISTS mt_files_delete ON storage.objects;
CREATE POLICY mt_files_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'musicotherapy-documents-private' AND nc_private.mt_owns_file(name));

COMMIT;

NOTIFY pgrst, 'reload schema';
