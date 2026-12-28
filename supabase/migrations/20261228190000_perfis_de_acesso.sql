-- ====================================================================
-- NEUROCONECTA — PERFIS DE ACESSO
-- Rode depois das demais migrações. Pode ser executada mais de uma vez.
--
-- Livres (a pessoa escolhe): pcd, cuidador_familiar, cuidador, visitante.
-- Com aprovação de um administrador: psicologo, profissional_apoio, cuidador_educador.
-- admin: só o superadmin concede. superadmin: só pelo SQL Editor, em nc_private.platform_admins.
-- ====================================================================
BEGIN;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS requested_role TEXT;

-- 1. Aprovações: fora do schema exposto pela API.
CREATE TABLE IF NOT EXISTS nc_private.role_grants (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'psicologo', 'profissional_apoio', 'cuidador_educador')),
  granted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE nc_private.role_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON nc_private.role_grants FROM PUBLIC, anon, authenticated;

-- 2. O perfil gravado é sempre um que a pessoa pode ter. O que depende de aprovação vira pedido.
CREATE OR REPLACE FUNCTION nc_private.protect_profile_role()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE wanted TEXT;
BEGIN
  -- Num upsert de perfil existente, quem decide é a passagem do UPDATE, que vem em seguida.
  IF TG_OP = 'INSERT' AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = NEW.id) THEN
    RETURN NEW;
  END IF;

  NEW.is_super_admin := EXISTS (SELECT 1 FROM nc_private.platform_admins a WHERE a.user_id = NEW.id);
  IF NEW.is_super_admin THEN
    NEW.user_role := 'superadmin';
    NEW.requested_role := NULL;
    RETURN NEW;
  END IF;

  wanted := CASE
    WHEN NEW.user_role = 'profissional_apoio' AND NEW.professional_role_type = 'psicologo' THEN 'psicologo'
    WHEN NEW.user_role = 'educador_aee' THEN 'cuidador_educador'
    WHEN NEW.user_role IN ('saude_caps', 'profissional_saude') THEN 'profissional_apoio'
    WHEN NEW.user_role IN ('pcd', 'cuidador_familiar', 'cuidador', 'psicologo', 'profissional_apoio',
      'cuidador_educador', 'admin') THEN NEW.user_role
    ELSE 'visitante'
  END;

  IF wanted IN ('pcd', 'cuidador_familiar', 'cuidador', 'visitante')
     OR EXISTS (SELECT 1 FROM nc_private.role_grants g WHERE g.user_id = NEW.id AND g.role = wanted) THEN
    -- Salvar outras preferências não cancela um pedido pendente; trocar de perfil ou a decisão
    -- de um administrador (nc.role_decision), sim.
    IF TG_OP = 'UPDATE' AND wanted = OLD.user_role AND coalesce(current_setting('nc.role_decision', true), '') <> 'on' THEN
      NEW.requested_role := OLD.requested_role;
    ELSE
      NEW.requested_role := NULL;
    END IF;
    NEW.user_role := wanted;
  ELSE
    NEW.requested_role := CASE WHEN wanted = 'admin' THEN NULL ELSE wanted END;
    NEW.user_role := CASE
      WHEN TG_OP = 'UPDATE' AND (OLD.user_role IN ('pcd', 'cuidador_familiar', 'cuidador')
        OR EXISTS (SELECT 1 FROM nc_private.role_grants g WHERE g.user_id = NEW.id AND g.role = OLD.user_role))
        THEN OLD.user_role
      ELSE 'visitante'
    END;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION nc_private.protect_profile_role() FROM PUBLIC, anon, authenticated;

-- 3. Conta nova sem perfil escolhido (login Google) entra como visitante e o app pergunta.
CREATE OR REPLACE FUNCTION nc_private.create_profile()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m JSONB := coalesce(NEW.raw_user_meta_data, '{}'::jsonb);
BEGIN
  INSERT INTO public.profiles (id, display_name, preferred_name, user_role,
    professional_role_type, professional_register_number, is_super_admin)
  VALUES (
    NEW.id,
    coalesce(m->>'full_name', NEW.email),
    left(coalesce(nullif(m->>'preferred_name', ''), split_part(NEW.email, '@', 1), 'Usuário'), 120),
    coalesce(m->>'user_role', 'visitante'),
    left(m->>'professional_role_type', 40),
    left(m->>'professional_register_number', 80),
    false
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION nc_private.create_profile() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION nc_private.create_profile();
ALTER TABLE public.profiles ALTER COLUMN user_role SET DEFAULT 'visitante';

-- Reavalia perfis profissionais que ninguém aprovou: viram visitante com pedido pendente.
UPDATE public.profiles p SET updated_at = now()
WHERE p.user_role NOT IN ('pcd', 'cuidador_familiar', 'cuidador', 'visitante')
  AND NOT EXISTS (SELECT 1 FROM nc_private.role_grants g WHERE g.user_id = p.id AND g.role = p.user_role);

-- 4. Perguntas usadas pelas policies e pelas funções abaixo.
CREATE OR REPLACE FUNCTION nc_private.has_role(VARIADIC roles TEXT[])
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.user_role = ANY (roles));
$$;
REVOKE ALL ON FUNCTION nc_private.has_role(TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION nc_private.has_role(TEXT[]) TO authenticated;

-- 5. Tela "Usuários e acessos". Mostra só o necessário para aprovar: nada de diagnóstico,
-- nível de suporte, contatos ou CIPTEA (que divide a coluna com o registro profissional).
CREATE OR REPLACE FUNCTION public.admin_list_users()
RETURNS TABLE (id UUID, email TEXT, name TEXT, role TEXT, requested_role TEXT, register_number TEXT, created_at TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT nc_private.has_role('admin', 'superadmin') THEN
    RAISE EXCEPTION 'Só administradores podem ver os usuários.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT p.id, u.email::text, p.preferred_name, p.user_role, p.requested_role,
      CASE WHEN coalesce(p.requested_role, p.user_role) IN ('psicologo', 'profissional_apoio', 'cuidador_educador')
        THEN p.professional_register_number END,
      p.created_at
    FROM public.profiles p JOIN auth.users u ON u.id = p.id
    ORDER BY (p.requested_role IS NULL), p.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_role(target UUID, new_role TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE before_role TEXT;
BEGIN
  IF NOT nc_private.has_role('admin', 'superadmin') THEN
    RAISE EXCEPTION 'Só administradores podem mudar perfis.' USING ERRCODE = '42501';
  END IF;
  IF new_role IS NULL OR new_role NOT IN ('pcd', 'cuidador_familiar', 'cuidador', 'visitante',
      'psicologo', 'profissional_apoio', 'cuidador_educador', 'admin') THEN
    RAISE EXCEPTION 'Perfil inválido.' USING ERRCODE = '22023';
  END IF;
  SELECT p.user_role INTO before_role FROM public.profiles p WHERE p.id = target FOR UPDATE;
  IF before_role IS NULL THEN
    RAISE EXCEPTION 'Usuário não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF target = auth.uid() OR before_role = 'superadmin'
     OR ('admin' IN (before_role, new_role) AND NOT nc_private.has_role('superadmin')) THEN
    RAISE EXCEPTION 'Você não pode mudar o perfil desta conta.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM nc_private.role_grants g WHERE g.user_id = target;
  IF new_role IN ('admin', 'psicologo', 'profissional_apoio', 'cuidador_educador') THEN
    INSERT INTO nc_private.role_grants (user_id, role, granted_by) VALUES (target, new_role, auth.uid());
  END IF;
  -- professional_role_type acompanha o perfil; senão 'profissional_apoio' voltaria a ser lido como psicólogo.
  PERFORM set_config('nc.role_decision', 'on', true);
  UPDATE public.profiles p SET
    user_role = new_role,
    professional_role_type = CASE new_role WHEN 'psicologo' THEN 'psicologo' WHEN 'profissional_apoio' THEN 'terapeuta'
      WHEN 'cuidador_educador' THEN 'educador' END
  WHERE p.id = target;
  PERFORM set_config('nc.role_decision', '', true);
  INSERT INTO public.audit_events (actor_user_id, action, entity_type, entity_id, before_data, after_data, source)
  VALUES (auth.uid(), 'ROLE_CHANGED', 'profiles', target::text,
    jsonb_build_object('user_role', before_role), jsonb_build_object('user_role', new_role), 'admin_set_role');
END;
$$;
REVOKE ALL ON FUNCTION public.admin_list_users(), public.admin_set_role(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users(), public.admin_set_role(UUID, TEXT) TO authenticated;

-- 6. Módulos ligados ou desligados por perfil. Só as diferenças em relação ao padrão (src/lib/access.ts).
CREATE TABLE IF NOT EXISTS public.module_access (
  role TEXT NOT NULL CHECK (role IN ('pcd', 'cuidador_familiar', 'cuidador', 'cuidador_educador',
    'psicologo', 'profissional_apoio', 'admin', 'visitante')),
  -- Administração e prontuários não se liberam por aqui.
  module TEXT NOT NULL CHECK (module NOT IN ('acessos', 'supabase', 'scripts', 'psicologia', 'musicoterapia_clinica')),
  enabled BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (role, module)
);
ALTER TABLE public.module_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.module_access FROM PUBLIC, anon, authenticated;
-- Sem login também se lê: é a lista de módulos do visitante, sem dado pessoal.
GRANT SELECT ON public.module_access TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.module_access TO authenticated;
DROP POLICY IF EXISTS module_access_select ON public.module_access;
CREATE POLICY module_access_select ON public.module_access FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS module_access_write ON public.module_access;
DROP POLICY IF EXISTS module_access_insert ON public.module_access;
DROP POLICY IF EXISTS module_access_update ON public.module_access;
DROP POLICY IF EXISTS module_access_delete ON public.module_access;
CREATE POLICY module_access_insert ON public.module_access FOR INSERT TO authenticated
  WITH CHECK ((SELECT nc_private.has_role('admin', 'superadmin')));
CREATE POLICY module_access_update ON public.module_access FOR UPDATE TO authenticated
  USING ((SELECT nc_private.has_role('admin', 'superadmin')))
  WITH CHECK ((SELECT nc_private.has_role('admin', 'superadmin')));
CREATE POLICY module_access_delete ON public.module_access FOR DELETE TO authenticated
  USING ((SELECT nc_private.has_role('admin', 'superadmin')));

-- 7. O perfil (com diagnóstico e contatos) é lido e alterado só pelo dono.
-- Administradores usam as duas funções acima.
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));
DROP POLICY IF EXISTS profiles_update ON public.profiles;
CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid())) WITH CHECK (id = (SELECT auth.uid()));

-- 8. Prontuários. As policies restritivas se somam (AND) às que já exigem autoria ou vínculo.
DO $migration$
DECLARE t TEXT; own TEXT;
BEGIN
  IF to_regclass('public.psychology_processes') IS NOT NULL THEN
    DROP POLICY IF EXISTS role_required ON public.psychology_processes;
    CREATE POLICY role_required ON public.psychology_processes AS RESTRICTIVE FOR ALL TO authenticated
      USING ((SELECT nc_private.has_role('psicologo', 'superadmin')))
      WITH CHECK ((SELECT nc_private.has_role('psicologo', 'superadmin')));
  END IF;

  FOREACH t IN ARRAY ARRAY['cases', 'indications', 'assessments', 'plans', 'goals', 'sessions',
    'session_addenda', 'indicators', 'documents', 'insurance_records', 'reports'] LOOP
    CONTINUE WHEN to_regclass('public.musicotherapy_' || t) IS NULL;
    -- Gravar exige perfil clínico. A leitura fica com as regras de cada tabela, pois o paciente lê o próprio caso.
    EXECUTE format('DROP POLICY IF EXISTS role_insert ON public.musicotherapy_%I', t);
    EXECUTE format('DROP POLICY IF EXISTS role_update ON public.musicotherapy_%I', t);
    EXECUTE format('CREATE POLICY role_insert ON public.musicotherapy_%I AS RESTRICTIVE FOR INSERT TO authenticated
      WITH CHECK ((SELECT nc_private.has_role(''psicologo'', ''profissional_apoio'', ''superadmin'')))', t);
    EXECUTE format('CREATE POLICY role_update ON public.musicotherapy_%I AS RESTRICTIVE FOR UPDATE TO authenticated
      USING ((SELECT nc_private.has_role(''psicologo'', ''profissional_apoio'', ''superadmin'')))', t);

    -- O superadmin só alcança casos dele: administrar o sistema não abre o prontuário de ninguém.
    own := CASE t
      WHEN 'cases' THEN 'professional_id = (SELECT auth.uid())'
      WHEN 'session_addenda' THEN 'EXISTS (SELECT 1 FROM public.musicotherapy_sessions s WHERE s.id = session_id)'
      ELSE 'EXISTS (SELECT 1 FROM public.musicotherapy_cases c WHERE c.id = case_id)' END;
    EXECUTE format('DROP POLICY IF EXISTS admin_own_cases ON public.musicotherapy_%I', t);
    EXECUTE format('CREATE POLICY admin_own_cases ON public.musicotherapy_%I AS RESTRICTIVE FOR ALL TO authenticated
      USING (NOT (SELECT public.is_super_admin(auth.uid())) OR %s)', t, own);
  END LOOP;
END;
$migration$;

COMMIT;
