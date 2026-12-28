-- ====================================================================
-- NEUROCONECTA — MIGRAÇÃO DE SEGURANÇA (superadmin, RLS e vínculos)
-- Rode depois dos demais scripts. Pode ser executada mais de uma vez.
--
-- Depois de rodar, cadastre quem administra o sistema pelo SQL Editor:
--   insert into nc_private.platform_admins (user_id)
--   select id from auth.users where email = 'email-do-administrador';
-- Contas que se declararam superadmin voltam a ser comuns até isso ser feito.
-- ====================================================================
BEGIN;

-- 1. Lista de administradores: fora do schema exposto pela API.
CREATE SCHEMA IF NOT EXISTS nc_private;
REVOKE ALL ON SCHEMA nc_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA nc_private TO authenticated;

CREATE TABLE IF NOT EXISTS nc_private.platform_admins (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE nc_private.platform_admins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON nc_private.platform_admins FROM PUBLIC, anon, authenticated;

-- Mesma assinatura usada pelas policies de musicoterapia. SECURITY DEFINER e sem
-- ler public.profiles: elimina a recursão infinita (42P17).
CREATE OR REPLACE FUNCTION public.is_super_admin(check_uid UUID)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- Pelo app, cada pessoa só pergunta sobre si mesma.
  IF check_uid IS NULL OR (auth.uid() IS NOT NULL AND check_uid <> auth.uid()) THEN
    RETURN FALSE;
  END IF;
  RETURN EXISTS (SELECT 1 FROM nc_private.platform_admins a WHERE a.user_id = check_uid);
END;
$$;
REVOKE ALL ON FUNCTION public.is_super_admin(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin(UUID) TO authenticated;

-- 2. user_role e is_super_admin em profiles sempre seguem a lista, venha a escrita de onde vier.
CREATE OR REPLACE FUNCTION nc_private.protect_profile_role()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  NEW.is_super_admin := EXISTS (SELECT 1 FROM nc_private.platform_admins a WHERE a.user_id = NEW.id);
  IF NEW.is_super_admin THEN
    NEW.user_role := 'superadmin';
  ELSIF NEW.user_role = 'superadmin' THEN
    NEW.user_role := 'pcd';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION nc_private.protect_profile_role() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS protect_profile_role ON public.profiles;
CREATE TRIGGER protect_profile_role BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION nc_private.protect_profile_role();

CREATE OR REPLACE FUNCTION nc_private.sync_admin_profile()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.profiles SET updated_at = now()
  WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.user_id ELSE NEW.user_id END;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION nc_private.sync_admin_profile() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sync_admin_profile ON nc_private.platform_admins;
CREATE TRIGGER sync_admin_profile AFTER INSERT OR DELETE ON nc_private.platform_admins
FOR EACH ROW EXECUTE FUNCTION nc_private.sync_admin_profile();

-- Reavalia quem hoje aparece como superadmin.
UPDATE public.profiles SET updated_at = now() WHERE is_super_admin OR user_role = 'superadmin';

-- 3. Policies. As permissivas se somam (OR), então as antigas precisam sair todas.
CREATE OR REPLACE FUNCTION nc_private.drop_policies(target TEXT)
RETURNS VOID LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE p RECORD;
BEGIN
  FOR p IN SELECT policyname FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND tablename = target LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, target);
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION nc_private.drop_policies(TEXT) FROM PUBLIC, anon, authenticated;

SELECT nc_private.drop_policies('profiles');
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR (SELECT public.is_super_admin(auth.uid())));
CREATE POLICY profiles_insert ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (id = (SELECT auth.uid()));
CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()) OR (SELECT public.is_super_admin(auth.uid())))
  WITH CHECK (id = (SELECT auth.uid()) OR (SELECT public.is_super_admin(auth.uid())));

-- Auditoria: só acréscimo, sempre em nome de quem está na sessão.
SELECT nc_private.drop_policies('audit_events');
ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_events_select ON public.audit_events FOR SELECT TO authenticated
  USING (actor_user_id = (SELECT auth.uid()) OR (SELECT public.is_super_admin(auth.uid())));
CREATE POLICY audit_events_insert ON public.audit_events FOR INSERT TO authenticated
  WITH CHECK (actor_user_id = (SELECT auth.uid()));

-- 4. Vínculo profissional: quem cadastrou a pessoa decide quem a acompanha.
-- Antes, qualquer conta podia criar um vínculo consigo mesma e abrir o prontuário.
DO $migration$
BEGIN
  IF to_regclass('public.professional_assisted_links') IS NULL OR to_regclass('public.assisted_people') IS NULL THEN
    RETURN;
  END IF;

  EXECUTE $sql$
    CREATE OR REPLACE FUNCTION nc_private.owns_person(person UUID)
    RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
      SELECT EXISTS (SELECT 1 FROM public.assisted_people p WHERE p.id = person AND p.created_by = auth.uid());
    $fn$
  $sql$;
  REVOKE ALL ON FUNCTION nc_private.owns_person(UUID) FROM PUBLIC, anon;
  GRANT EXECUTE ON FUNCTION nc_private.owns_person(UUID) TO authenticated;

  PERFORM nc_private.drop_policies('professional_assisted_links');
  CREATE POLICY links_select ON public.professional_assisted_links FOR SELECT TO authenticated
    USING (professional_user_id = (SELECT auth.uid()) OR nc_private.owns_person(assisted_person_id));
  CREATE POLICY links_insert ON public.professional_assisted_links FOR INSERT TO authenticated
    WITH CHECK (created_by = (SELECT auth.uid()) AND nc_private.owns_person(assisted_person_id));
  -- O profissional vinculado pode encerrar o próprio vínculo, nunca reativá-lo.
  CREATE POLICY links_update ON public.professional_assisted_links FOR UPDATE TO authenticated
    USING (professional_user_id = (SELECT auth.uid()) OR nc_private.owns_person(assisted_person_id))
    WITH CHECK (nc_private.owns_person(assisted_person_id)
      OR (professional_user_id = (SELECT auth.uid()) AND status <> 'ACTIVE'));

  -- Sem isto, um vinculado poderia se tornar "criador" e manter o acesso após a revogação.
  EXECUTE $sql$
    CREATE OR REPLACE FUNCTION nc_private.keep_created_by()
    RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $fn$
    BEGIN
      NEW.created_by := OLD.created_by;
      RETURN NEW;
    END;
    $fn$
  $sql$;
  DROP TRIGGER IF EXISTS keep_created_by ON public.assisted_people;
  CREATE TRIGGER keep_created_by BEFORE UPDATE ON public.assisted_people
    FOR EACH ROW EXECUTE FUNCTION nc_private.keep_created_by();
END;
$migration$;

COMMIT;
