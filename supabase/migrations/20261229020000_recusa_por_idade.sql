-- ====================================================================
-- NEUROCONECTA — RECUSA POR IDADE VALE POR 24 HORAS
-- Rode depois de 20261228230000_consentimento_menores.sql. Pode ser executada mais de uma vez.
-- Se o script do consentimento for rodado de novo, rode este outra vez: ele recria duas funções que este completa.
--
-- * Quando a conta nova de um menor é apagada, fica só um código do e-mail, por 24 horas.
--   O código é um hash com um segredo que só existe neste banco: não mostra o e-mail nem a idade.
-- * Nesse prazo, uma conta nova com o mesmo e-mail não abre, qualquer que seja a data informada, e é apagada.
-- * O responsável adulto continua podendo criar a conta do menor com esse e-mail.
-- * Para liberar todo mundo antes do prazo: DELETE FROM nc_private.age_refusals;
-- ====================================================================
BEGIN;

DO $$ BEGIN
  IF to_regclass('nc_private.account_ages') IS NULL THEN
    RAISE EXCEPTION 'Rode antes 20261228230000_consentimento_menores.sql.';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS nc_private.age_refusal_key (
  only_row BOOLEAN PRIMARY KEY DEFAULT true CHECK (only_row),
  secret TEXT NOT NULL DEFAULT gen_random_uuid()::text || gen_random_uuid()::text
);
INSERT INTO nc_private.age_refusal_key DEFAULT VALUES ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS nc_private.age_refusals (
  email_code TEXT PRIMARY KEY,
  expires_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE nc_private.age_refusal_key ENABLE ROW LEVEL SECURITY;
ALTER TABLE nc_private.age_refusals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON nc_private.age_refusal_key, nc_private.age_refusals FROM PUBLIC, anon, authenticated, service_role;

/* NULL para conta sem e-mail. */
CREATE OR REPLACE FUNCTION nc_private.email_code(target UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT encode(sha256(convert_to(k.secret || lower(btrim(u.email)), 'UTF8')), 'hex')
  FROM auth.users u, nc_private.age_refusal_key k WHERE u.id = target AND btrim(u.email) <> '';
$$;
REVOKE ALL ON FUNCTION nc_private.email_code(UUID) FROM PUBLIC, anon, authenticated, service_role;

-- Igual à do consentimento, com a situação 'age_refused' no lugar de 'undeclared' durante o prazo.
CREATE OR REPLACE FUNCTION nc_private.account_status(target UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(
    (SELECT CASE WHEN d.adult_on <= nc_private.local_today() THEN 'now_adult'
        WHEN d.paused_at IS NOT NULL THEN 'dependent_paused' ELSE 'dependent' END
      FROM nc_private.dependents d WHERE d.user_id = target),
    (SELECT a.band FROM nc_private.account_ages a WHERE a.user_id = target),
    (SELECT 'age_refused' FROM nc_private.age_refusals r
      WHERE r.email_code = nc_private.email_code(target) AND r.expires_at > now()),
    'undeclared');
$$;

-- Igual à do consentimento, guardando o código do e-mail quando apaga a conta nova de um menor.
CREATE OR REPLACE FUNCTION public.declare_birth_date(p_birth_date DATE)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me UUID := auth.uid(); now_status TEXT; is_new BOOLEAN;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Faça login para continuar.' USING ERRCODE = '42501'; END IF;
  DELETE FROM nc_private.age_refusals WHERE expires_at <= now();
  PERFORM nc_private.check_birth_date(p_birth_date);
  now_status := nc_private.account_status(me);
  IF now_status NOT IN ('undeclared', 'now_adult') THEN RETURN now_status; END IF;

  IF nc_private.adult_on(p_birth_date) <= nc_private.local_today() THEN
    INSERT INTO nc_private.account_ages (user_id, band) VALUES (me, 'adult') ON CONFLICT DO NOTHING;
    -- Quem fez 18 passa a decidir sozinho: o vínculo com o responsável termina.
    UPDATE nc_private.consents SET revoked_at = now() WHERE dependent_id = me AND revoked_at IS NULL;
    DELETE FROM nc_private.dependents WHERE user_id = me;
    RETURN 'adult';
  END IF;

  IF now_status = 'now_adult' OR public.is_super_admin(me) THEN
    RAISE EXCEPTION 'A data informada é de uma pessoa menor de 18 anos. Confira e tente de novo.';
  END IF;
  SELECT u.created_at > now() - interval '1 day' INTO is_new FROM auth.users u WHERE u.id = me;
  IF is_new THEN
    BEGIN
      INSERT INTO nc_private.age_refusals (email_code, expires_at)
        SELECT c, now() + interval '24 hours' FROM nc_private.email_code(me) c WHERE c IS NOT NULL
        ON CONFLICT (email_code) DO UPDATE SET expires_at = excluded.expires_at;
      DELETE FROM public.audit_events WHERE actor_user_id = me;
      DELETE FROM auth.users WHERE id = me;
      RETURN 'deleted';
    EXCEPTION WHEN foreign_key_violation THEN NULL; -- já tem registros em nome dela: só bloqueia
    END;
  END IF;
  INSERT INTO nc_private.account_ages (user_id, band) VALUES (me, 'blocked_minor');
  RETURN 'blocked_minor';
END $$;

-- Apaga a conta aberta durante o prazo. Uma conta antiga não é apagada: só fica fechada até o prazo acabar.
CREATE OR REPLACE FUNCTION public.close_refused_account()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me UUID := auth.uid();
BEGIN
  IF me IS NULL OR nc_private.account_status(me) <> 'age_refused' OR public.is_super_admin(me) THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = me AND u.created_at > now() - interval '1 day') THEN RETURN; END IF;
  DELETE FROM public.audit_events WHERE actor_user_id = me;
  DELETE FROM auth.users WHERE id = me;
EXCEPTION WHEN foreign_key_violation THEN NULL; -- continua fechada
END $$;
REVOKE ALL ON FUNCTION public.close_refused_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_refused_account() TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- Deve aparecer: true | true
SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_trigger t
    WHERE t.tgrelid = 'public.profiles'::regclass AND t.tgname = 'protect_profile_role_chosen' AND t.tgenabled <> 'D') AS trava_de_perfil,
  to_regprocedure('public.close_refused_account()') IS NOT NULL
    AND pg_get_functiondef('nc_private.account_status(uuid)'::regprocedure) LIKE '%age_refused%' AS bloqueio_24h;
