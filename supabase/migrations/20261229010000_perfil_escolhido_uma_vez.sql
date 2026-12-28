-- ====================================================================
-- NEUROCONECTA — O PERFIL É ESCOLHIDO UMA VEZ
-- Rode depois de 20261228230000_consentimento_menores.sql. Pode ser executada mais de uma vez,
-- e não precisa ser repetida se um script anterior for rodado de novo.
--
-- * Visitante é quem ainda não escolheu: a primeira escolha é livre (perfis profissionais, com aprovação).
-- * Depois disso, qualquer troca vira um pedido, que um administrador aprova em "Usuários & Acessos".
-- * Um administrador que devolve alguém para visitante permite que a pessoa escolha de novo.
-- * Conta de menor não muda nem pede (zz_minor_profile).
-- ====================================================================
BEGIN;

DO $$ BEGIN
  IF to_regclass('nc_private.role_grants') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_trigger t
       WHERE t.tgrelid = 'public.profiles'::regclass AND t.tgname = 'protect_profile_role') THEN
    RAISE EXCEPTION 'Rode antes os scripts anteriores (veja PUBLICAR-NO-CLOUDFLARE.md).';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION nc_private.keep_chosen_role()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- Superadmin segue a lista nc_private.platform_admins; decisão de administrador vem de admin_set_role.
  IF NEW.is_super_admin OR coalesce(current_setting('nc.role_decision', true), '') = 'on' THEN
    RETURN NEW;
  END IF;
  -- Só um perfil válido conta como escolhido: um profissional sem aprovação ainda pode escolher.
  IF OLD.user_role IS NULL OR NOT (OLD.user_role IN ('pcd', 'cuidador_familiar', 'cuidador')
      OR EXISTS (SELECT 1 FROM nc_private.role_grants g WHERE g.user_id = NEW.id AND g.role = OLD.user_role)) THEN
    RETURN NEW;
  END IF;

  -- protect_profile_role já rodou: um perfil livre chega em user_role; um profissional, em requested_role.
  IF NEW.user_role IS DISTINCT FROM OLD.user_role THEN
    NEW.requested_role := CASE
      WHEN NEW.user_role IN ('pcd', 'cuidador_familiar', 'cuidador', 'psicologo', 'profissional_apoio', 'cuidador_educador')
        THEN NEW.user_role
      ELSE OLD.requested_role -- visitante e admin não se pedem
    END;
    NEW.user_role := OLD.user_role;
  ELSIF NEW.requested_role IS NULL THEN
    NEW.requested_role := OLD.requested_role;
  END IF;
  -- A área profissional aparece em relatórios e recados: só muda com a decisão do administrador.
  NEW.professional_role_type := OLD.professional_role_type;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION nc_private.keep_chosen_role() FROM PUBLIC, anon, authenticated;

-- Os gatilhos rodam em ordem alfabética: protect_profile_role, este, zz_minor_profile.
DROP TRIGGER IF EXISTS protect_profile_role_chosen ON public.profiles;
CREATE TRIGGER protect_profile_role_chosen BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION nc_private.keep_chosen_role();

COMMIT;

-- Deve aparecer: true
SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_trigger t
  WHERE t.tgrelid = 'public.profiles'::regclass AND t.tgname = 'protect_profile_role_chosen' AND t.tgenabled <> 'D') AS trava_de_perfil;
