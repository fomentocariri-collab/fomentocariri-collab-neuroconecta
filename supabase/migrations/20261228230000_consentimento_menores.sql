-- ====================================================================
-- NEUROCONECTA — MENORES DE 18 SÓ COM CONSENTIMENTO DO RESPONSÁVEL
-- Rode por último, depois de 20261228210000_musicoterapia.sql, e publique o app em seguida:
-- a partir daqui cada conta confirma a data de nascimento antes de ler ou gravar dados.
-- Pode ser executada mais de uma vez. Rode de novo se rodar qualquer script anterior.
--
-- * Cadastro próprio, só a partir de 18 anos. A data é conferida e descartada.
-- * Menor usa uma conta criada pelo responsável, dentro da conta dele.
-- * Profissional só registra um menor depois que o responsável autoriza, com um código.
-- * Enquanto o termo não for aprovado (approved_at), só o superadmin usa, para testes.
-- ====================================================================
BEGIN;
SET LOCAL check_function_bodies = off; -- algumas funções citam tabelas que só existem no banco completo

DO $$ BEGIN
  IF to_regprocedure('nc_private.has_role(text[])') IS NULL OR to_regclass('public.server_records') IS NULL THEN
    RAISE EXCEPTION 'Rode antes os scripts anteriores (veja PUBLICAR-NO-CLOUDFLARE.md).';
  END IF;
END $$;

-- 1. Idade. O dia de hoje é o do Cariri, não o de Londres.
CREATE OR REPLACE FUNCTION nc_private.local_today()
RETURNS DATE LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT (now() AT TIME ZONE 'America/Fortaleza')::date $$;

-- Quem nasceu em 29/02 completa 18 anos em 01/03.
CREATE OR REPLACE FUNCTION nc_private.adult_on(birth DATE)
RETURNS DATE LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT (CASE WHEN extract(month FROM birth) = 2 AND extract(day FROM birth) = 29 THEN birth + 1 ELSE birth END
    + interval '18 years')::date $$;

CREATE OR REPLACE FUNCTION nc_private.check_birth_date(birth DATE)
RETURNS VOID LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  IF birth IS NULL OR birth > nc_private.local_today() OR birth < nc_private.local_today() - interval '120 years' THEN
    RAISE EXCEPTION 'Informe uma data de nascimento válida.';
  END IF;
END $$;

-- 2. Termos. O texto aceito nunca muda: correção é uma versão nova.
CREATE TABLE IF NOT EXISTS public.consent_terms (
  kind TEXT NOT NULL CHECK (kind IN ('conta', 'atendimento')),
  version TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ,
  PRIMARY KEY (kind, version)
);
ALTER TABLE public.consent_terms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.consent_terms FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.consent_terms TO authenticated;
DROP POLICY IF EXISTS consent_terms_select ON public.consent_terms;
CREATE POLICY consent_terms_select ON public.consent_terms FOR SELECT TO authenticated USING (true);

CREATE OR REPLACE FUNCTION nc_private.keep_term_text()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' OR (NEW.kind, NEW.version, NEW.body) IS DISTINCT FROM (OLD.kind, OLD.version, OLD.body) THEN
    RAISE EXCEPTION 'O texto de um termo não muda. Cadastre uma versão nova.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS keep_term_text ON public.consent_terms;
CREATE TRIGGER keep_term_text BEFORE UPDATE OR DELETE ON public.consent_terms
  FOR EACH ROW EXECUTE FUNCTION nc_private.keep_term_text();

INSERT INTO public.consent_terms (kind, version, body) VALUES
('conta', 'minuta-1', $term$MINUTA PARA REVISÃO JURÍDICA. Não usar com famílias reais.

Quem trata os dados: [razão social, CNPJ e endereço do responsável pelo NeuroConecta]. Contato para assuntos de privacidade: [e-mail ou telefone].

O que você autoriza: a criação de uma conta do NeuroConecta para a criança ou o adolescente e o tratamento dos dados que essa conta guardar, no melhor interesse dele ou dela (Lei 13.709/2018, art. 14).

Dados tratados: nome ou apelido, e-mail de login, faixa de idade e o dia em que completa 18 anos. A data de nascimento é conferida e descartada. Durante o uso: rotina, agenda, medicamentos, diário e humor, registros sensoriais, plano de apoio e resultados de autoavaliações. Parte disso é dado de saúde, que a lei considera sensível.

Para que servem: só para o funcionamento dessas ferramentas. Não são usados para publicidade nem para criar perfis de comportamento.

Com quem são compartilhados: com ninguém fora do aplicativo. A assistente de inteligência artificial, que usa um serviço externo, fica desligada nesta conta, e a conta não compartilha registros com outras pessoas. Os dados ficam guardados em serviços contratados de hospedagem e banco de dados (Cloudflare e Supabase).

O que você pode fazer, a qualquer momento, em "Crianças e adolescentes": ver se a conta está em uso, trocar a senha, pausar a conta ou retirar esta autorização. Ao retirar, a conta e os registros dela são apagados e não podem ser recuperados. Fica guardado apenas o comprovante de que a autorização existiu e foi retirada. Você também pode pedir acesso, correção ou cópia dos dados pelo contato acima.

Você não é obrigado a autorizar. Sem a autorização, a conta não é criada.$term$),
('atendimento', 'minuta-1', $term$MINUTA PARA REVISÃO JURÍDICA. Não usar com famílias reais.

Quem trata os dados: o profissional identificado nesta tela, responsável pelo atendimento, com o uso do NeuroConecta, mantido por [razão social, CNPJ e endereço]. Contato para assuntos de privacidade: [e-mail ou telefone].

O que você autoriza: que esse profissional cadastre a criança ou o adolescente e registre o atendimento no NeuroConecta, no melhor interesse dele ou dela (Lei 13.709/2018, art. 14).

Dados tratados: nome, data de nascimento, informações de identificação e de saúde ligadas ao atendimento, avaliações, planos, sessões, relatórios e documentos anexados. São dados sensíveis.

Para que servem: só para o atendimento feito por esse profissional.

Com quem são compartilhados: com ninguém fora do aplicativo. Dentro dele, só o profissional identificado nesta tela lê o prontuário. Os dados ficam guardados em serviços contratados de hospedagem e banco de dados (Cloudflare e Supabase).

O que você pode fazer: retirar esta autorização a qualquer momento, em "Crianças e adolescentes". A partir daí o profissional não consegue registrar mais nada. O que já foi registrado fica guardado pelo prazo que a lei e o conselho profissional exigem, e você pode pedir acesso, cópia ou correção ao profissional.

Você não é obrigado a autorizar. Sem a autorização, o profissional não consegue registrar o atendimento neste aplicativo.$term$)
ON CONFLICT (kind, version) DO NOTHING;

-- Vale a última versão aprovada; se nenhuma foi, a última minuta, só para teste do superadmin.
CREATE OR REPLACE FUNCTION public.current_consent_term(p_kind TEXT)
RETURNS TABLE (kind TEXT, version TEXT, body TEXT, approved BOOLEAN, usable BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT t.kind, t.version, t.body, t.approved_at IS NOT NULL, t.approved_at IS NOT NULL OR public.is_super_admin(auth.uid())
  FROM public.consent_terms t WHERE t.kind = p_kind
  ORDER BY t.approved_at DESC NULLS LAST, t.created_at DESC LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION nc_private.check_term(p_kind TEXT, p_version TEXT, guardian UUID)
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE t RECORD;
BEGIN
  SELECT x.version, x.approved_at INTO t FROM public.consent_terms x WHERE x.kind = p_kind
    ORDER BY x.approved_at DESC NULLS LAST, x.created_at DESC LIMIT 1;
  IF t.approved_at IS NULL AND NOT EXISTS (SELECT 1 FROM nc_private.platform_admins a WHERE a.user_id = guardian) THEN
    RAISE EXCEPTION 'O cadastro de menores ainda não está liberado: o termo de consentimento está em revisão.';
  END IF;
  IF p_version IS DISTINCT FROM t.version THEN
    RAISE EXCEPTION 'O termo mudou. Atualize a tela, leia a versão atual e autorize de novo.';
  END IF;
END $$;

-- 3. Contas: adulta, de dependente ou nenhuma das duas (fechada).
CREATE TABLE IF NOT EXISTS nc_private.account_ages (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  band TEXT NOT NULL CHECK (band IN ('adult', 'blocked_minor')),
  declared_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS nc_private.dependents (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  -- O responsável encerra as contas dos dependentes antes da própria.
  guardian_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  adult_on DATE NOT NULL,
  child_until DATE NOT NULL,
  paused_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dependents_guardian ON nc_private.dependents (guardian_id);

-- Comprovantes: ids sem chave estrangeira, para sobreviver à exclusão da conta. Sem nome nem data de nascimento.
CREATE TABLE IF NOT EXISTS nc_private.consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL,
  term_version TEXT NOT NULL,
  guardian_id UUID NOT NULL,
  relationship TEXT NOT NULL CHECK (relationship IN ('mae', 'pai', 'tutor', 'guardiao')),
  dependent_id UUID,
  person_id UUID,
  professional_id UUID,
  professional_name TEXT,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  FOREIGN KEY (kind, term_version) REFERENCES public.consent_terms (kind, version),
  CHECK ((kind = 'conta' AND dependent_id IS NOT NULL) OR (kind = 'atendimento' AND person_id IS NOT NULL AND professional_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS consents_person ON nc_private.consents (person_id);
CREATE UNIQUE INDEX IF NOT EXISTS consents_dependent ON nc_private.consents (dependent_id);
CREATE INDEX IF NOT EXISTS consents_guardian ON nc_private.consents (guardian_id);

CREATE TABLE IF NOT EXISTS nc_private.care_invites (
  code TEXT PRIMARY KEY,
  professional_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  professional_name TEXT NOT NULL,
  professional_register TEXT,
  expires_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE nc_private.account_ages ENABLE ROW LEVEL SECURITY;
ALTER TABLE nc_private.dependents ENABLE ROW LEVEL SECURITY;
ALTER TABLE nc_private.consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE nc_private.care_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON nc_private.account_ages, nc_private.dependents, nc_private.consents, nc_private.care_invites
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION nc_private.account_status(target UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(
    (SELECT CASE WHEN d.adult_on <= nc_private.local_today() THEN 'now_adult'
        WHEN d.paused_at IS NOT NULL THEN 'dependent_paused' ELSE 'dependent' END
      FROM nc_private.dependents d WHERE d.user_id = target),
    (SELECT a.band FROM nc_private.account_ages a WHERE a.user_id = target),
    'undeclared');
$$;

/* Usada pelas policies: a conta de quem chama pode ler e gravar dados? */
CREATE OR REPLACE FUNCTION nc_private.account_open()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT nc_private.account_status(auth.uid()) IN ('adult', 'dependent');
$$;

CREATE OR REPLACE FUNCTION public.my_account_status()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN auth.uid() IS NULL THEN NULL ELSE nc_private.account_status(auth.uid()) END;
$$;

CREATE OR REPLACE FUNCTION nc_private.require_adult()
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR nc_private.account_status(auth.uid()) <> 'adult' THEN
    RAISE EXCEPTION 'Só uma pessoa adulta, com a própria conta, pode fazer isto.' USING ERRCODE = '42501';
  END IF;
END $$;

-- Devolve a situação da conta, ou 'deleted' quando a conta nova de um menor é apagada na hora.
CREATE OR REPLACE FUNCTION public.declare_birth_date(p_birth_date DATE)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me UUID := auth.uid(); now_status TEXT; is_new BOOLEAN;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Faça login para continuar.' USING ERRCODE = '42501'; END IF;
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
      DELETE FROM public.audit_events WHERE actor_user_id = me;
      DELETE FROM auth.users WHERE id = me;
      RETURN 'deleted';
    EXCEPTION WHEN foreign_key_violation THEN NULL; -- já tem registros em nome dela: só bloqueia
    END;
  END IF;
  INSERT INTO nc_private.account_ages (user_id, band) VALUES (me, 'blocked_minor');
  RETURN 'blocked_minor';
END $$;

-- 4. Conta de dependente. Quem cria o login é o servidor (worker/dependents.ts), com a chave secreta.
CREATE OR REPLACE FUNCTION public.check_new_dependent(p_guardian UUID, p_birth_date DATE, p_term_version TEXT)
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF nc_private.account_status(p_guardian) <> 'adult' THEN
    RAISE EXCEPTION 'Só uma pessoa adulta, com a própria conta, pode cadastrar dependentes.';
  END IF;
  PERFORM nc_private.check_term('conta', p_term_version, p_guardian);
  PERFORM nc_private.check_birth_date(p_birth_date);
  IF nc_private.adult_on(p_birth_date) <= nc_private.local_today() THEN
    RAISE EXCEPTION 'Quem tem 18 anos ou mais faz o próprio cadastro.';
  END IF;
  IF (SELECT count(*) FROM nc_private.dependents d WHERE d.guardian_id = p_guardian) >= 5 THEN
    RAISE EXCEPTION 'Cada responsável pode ter até 5 dependentes.';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.register_dependent(
  p_guardian UUID, p_user UUID, p_name TEXT, p_birth_date DATE, p_relationship TEXT, p_term_version TEXT
) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_guardian::text)); -- o limite de 5 vale também para pedidos simultâneos
  PERFORM public.check_new_dependent(p_guardian, p_birth_date, p_term_version);
  INSERT INTO nc_private.dependents (user_id, guardian_id, name, adult_on, child_until)
  VALUES (p_user, p_guardian, btrim(p_name), nc_private.adult_on(p_birth_date), (p_birth_date + interval '12 years')::date);
  INSERT INTO nc_private.consents (kind, term_version, guardian_id, relationship, dependent_id)
  VALUES ('conta', p_term_version, p_guardian, p_relationship, p_user);
  UPDATE public.profiles SET updated_at = now() WHERE id = p_user;
END $$;

CREATE OR REPLACE FUNCTION public.is_my_dependent(p_guardian UUID, p_user UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT nc_private.account_status(p_guardian) = 'adult' AND EXISTS (SELECT 1 FROM nc_private.dependents d
    WHERE d.user_id = p_user AND d.guardian_id = p_guardian AND d.adult_on > nc_private.local_today());
$$;

-- O responsável vê se a conta está em uso, não o conteúdo do diário.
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
    FROM nc_private.dependents d JOIN auth.users u ON u.id = d.user_id
    WHERE d.guardian_id = auth.uid() AND d.adult_on > nc_private.local_today() ORDER BY d.created_at;
END $$;

CREATE OR REPLACE FUNCTION public.pause_dependent(p_user UUID, p_paused BOOLEAN)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.is_my_dependent(auth.uid(), p_user) THEN
    RAISE EXCEPTION 'Dependente não encontrado.' USING ERRCODE = '42501';
  END IF;
  UPDATE nc_private.dependents SET paused_at = CASE WHEN p_paused THEN now() END WHERE user_id = p_user;
END $$;

-- Retirar a autorização apaga a conta e os registros. Fica só o comprovante.
CREATE OR REPLACE FUNCTION public.revoke_dependent(p_user UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.is_my_dependent(auth.uid(), p_user) THEN
    RAISE EXCEPTION 'Dependente não encontrado.' USING ERRCODE = '42501';
  END IF;
  UPDATE nc_private.consents SET revoked_at = now() WHERE dependent_id = p_user AND revoked_at IS NULL;
  DELETE FROM public.server_records WHERE subject_id = p_user::text;
  -- A auditoria do app guarda cópias do perfil.
  DELETE FROM public.audit_events WHERE actor_user_id = p_user;
  DELETE FROM auth.users WHERE id = p_user;
END $$;

-- 5. Perfil do dependente: sempre pessoa neurodivergente, sem data de nascimento nem pedido de outro perfil.
-- Roda depois de protect_profile_role (ordem alfabética).
CREATE OR REPLACE FUNCTION nc_private.zz_minor_profile()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM nc_private.dependents d WHERE d.user_id = NEW.id) THEN
    NEW.user_role := 'pcd';
    NEW.requested_role := NULL;
    NEW.professional_role_type := NULL;
    NEW.birth_date := NULL;
    NEW.caregiver_mode := false;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS zz_minor_profile ON public.profiles;
CREATE TRIGGER zz_minor_profile BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION nc_private.zz_minor_profile();

-- Administradores não precisam ver nome e e-mail de menores: não há perfil a aprovar.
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
    WHERE NOT EXISTS (SELECT 1 FROM nc_private.dependents d WHERE d.user_id = p.id)
    ORDER BY (p.requested_role IS NULL), p.created_at DESC;
END $$;

-- 6. Pessoas atendidas por profissionais.
CREATE OR REPLACE FUNCTION nc_private.has_consent(person UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM nc_private.consents c WHERE c.person_id = person AND c.revoked_at IS NULL);
$$;

/* Pode receber registros novos: é adulta ou tem autorização em vigor. */
CREATE OR REPLACE FUNCTION nc_private.person_cleared(person UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.assisted_people p WHERE p.id = person AND p.birth_date IS NOT NULL
    AND (nc_private.adult_on(p.birth_date) <= nc_private.local_today() OR nc_private.has_consent(p.id)));
$$;

CREATE OR REPLACE FUNCTION nc_private.guard_person_age()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.birth_date IS NOT DISTINCT FROM OLD.birth_date THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM nc_private.consents c WHERE c.person_id = NEW.id) THEN
    RAISE EXCEPTION 'A data de nascimento foi informada pelo responsável e não pode ser alterada.';
  END IF;
  PERFORM nc_private.check_birth_date(NEW.birth_date);
  IF nc_private.adult_on(NEW.birth_date) > nc_private.local_today() AND NOT nc_private.has_consent(NEW.id) THEN
    RAISE EXCEPTION 'Menores de 18 anos só entram com a autorização do responsável. Gere um código de autorização.';
  END IF;
  RETURN NEW;
END $$;
DO $$ BEGIN
  IF to_regclass('public.assisted_people') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS guard_person_age ON public.assisted_people;
    CREATE TRIGGER guard_person_age BEFORE INSERT OR UPDATE ON public.assisted_people
      FOR EACH ROW EXECUTE FUNCTION nc_private.guard_person_age();
  END IF;
END $$;

-- 7. O profissional gera um código; os dados da criança só entram pelas mãos do responsável.
CREATE OR REPLACE FUNCTION public.create_care_invite(p_professional_name TEXT, p_professional_register TEXT DEFAULT NULL)
RETURNS TABLE (code TEXT, expires_at TIMESTAMPTZ) LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE new_code TEXT;
BEGIN
  PERFORM nc_private.require_adult();
  IF NOT nc_private.has_role('psicologo', 'profissional_apoio', 'superadmin') THEN
    RAISE EXCEPTION 'Só profissionais com perfil aprovado podem pedir autorização.' USING ERRCODE = '42501';
  END IF;
  IF coalesce(btrim(p_professional_name), '') = '' THEN RAISE EXCEPTION 'Informe o nome do profissional.'; END IF;
  DELETE FROM nc_private.care_invites i WHERE i.expires_at < now();
  IF (SELECT count(*) FROM nc_private.care_invites i WHERE i.professional_id = auth.uid()) >= 30 THEN
    RAISE EXCEPTION 'Há muitos códigos em aberto. Espere os antigos vencerem.';
  END IF;
  -- 12 caracteres hexadecimais aleatórios: não dá para adivinhar em 7 dias.
  new_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  RETURN QUERY INSERT INTO nc_private.care_invites AS i (code, professional_id, professional_name, professional_register, expires_at)
    VALUES (new_code, auth.uid(), left(btrim(p_professional_name), 120), left(nullif(btrim(p_professional_register), ''), 80), now() + interval '7 days')
    RETURNING i.code, i.expires_at;
END $$;

CREATE OR REPLACE FUNCTION nc_private.clean_code(raw TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$ SELECT upper(regexp_replace(coalesce(raw, ''), '[^0-9A-Za-z]', '', 'g')) $$;

CREATE OR REPLACE FUNCTION public.read_care_invite(p_code TEXT)
RETURNS TABLE (professional_name TEXT, professional_register TEXT, role TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM nc_private.require_adult();
  RETURN QUERY SELECT i.professional_name, i.professional_register, p.user_role
    FROM nc_private.care_invites i JOIN public.profiles p ON p.id = i.professional_id
    WHERE i.code = nc_private.clean_code(p_code) AND i.expires_at > now();
  IF NOT FOUND THEN RAISE EXCEPTION 'Código não encontrado ou vencido. Peça um novo ao profissional.'; END IF;
END $$;

DO $outer$ BEGIN
IF to_regclass('public.assisted_people') IS NULL THEN RETURN; END IF;
CREATE OR REPLACE FUNCTION public.accept_care_invite(
  p_code TEXT, p_name TEXT, p_birth_date DATE, p_relationship TEXT, p_term_version TEXT, p_declared BOOLEAN
) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE inv nc_private.care_invites; person UUID := gen_random_uuid();
BEGIN
  PERFORM nc_private.require_adult();
  IF p_declared IS NOT TRUE THEN RAISE EXCEPTION 'Confirme que você é o responsável legal e que autoriza.'; END IF;
  IF coalesce(btrim(p_name), '') = '' THEN RAISE EXCEPTION 'Informe o nome da criança ou do adolescente.'; END IF;
  PERFORM nc_private.check_term('atendimento', p_term_version, auth.uid());
  PERFORM nc_private.check_birth_date(p_birth_date);
  IF nc_private.adult_on(p_birth_date) <= nc_private.local_today() THEN
    RAISE EXCEPTION 'Esta autorização é só para menores de 18 anos.';
  END IF;
  DELETE FROM nc_private.care_invites i WHERE i.code = nc_private.clean_code(p_code) AND i.expires_at > now() RETURNING * INTO inv;
  IF inv.code IS NULL THEN RAISE EXCEPTION 'Código não encontrado ou vencido. Peça um novo ao profissional.'; END IF;
  -- O superadmin pode fazer os dois papéis, para testar.
  IF inv.professional_id = auth.uid() AND NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Quem atende não pode autorizar o próprio atendimento.';
  END IF;
  INSERT INTO nc_private.consents (kind, term_version, guardian_id, relationship, person_id, professional_id, professional_name)
  VALUES ('atendimento', p_term_version, auth.uid(), p_relationship, person, inv.professional_id, inv.professional_name);
  INSERT INTO public.assisted_people (id, created_by, full_name, birth_date)
  VALUES (person, inv.professional_id, left(btrim(p_name), 200), p_birth_date);
END $$;

CREATE OR REPLACE FUNCTION public.my_care_consents()
RETURNS TABLE (id UUID, person_name TEXT, professional_name TEXT, accepted_at TIMESTAMPTZ, revoked_at TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM nc_private.require_adult();
  RETURN QUERY SELECT c.id, p.full_name, c.professional_name, c.accepted_at, c.revoked_at
    FROM nc_private.consents c JOIN public.assisted_people p ON p.id = c.person_id
    WHERE c.guardian_id = auth.uid() AND c.kind = 'atendimento'
      AND nc_private.adult_on(p.birth_date) > nc_private.local_today()
    ORDER BY c.accepted_at DESC;
END $$;

-- Quem já autorizou este profissional e ainda não tem prontuário.
CREATE OR REPLACE FUNCTION public.my_authorized_people()
RETURNS TABLE (id UUID, full_name TEXT, birth_date DATE)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM nc_private.require_adult();
  RETURN QUERY SELECT p.id, p.full_name, p.birth_date
    FROM nc_private.consents c JOIN public.assisted_people p ON p.id = c.person_id
    WHERE c.professional_id = auth.uid() AND c.revoked_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.musicotherapy_cases m WHERE m.patient_id = p.id)
    ORDER BY c.accepted_at DESC;
END $$;
END $outer$;

CREATE OR REPLACE FUNCTION public.revoke_care_consent(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE person UUID;
BEGIN
  PERFORM nc_private.require_adult();
  UPDATE nc_private.consents SET revoked_at = now()
    WHERE id = p_id AND guardian_id = auth.uid() AND kind = 'atendimento' AND revoked_at IS NULL RETURNING person_id INTO person;
  IF person IS NULL THEN RAISE EXCEPTION 'Autorização não encontrada.' USING ERRCODE = '42501'; END IF;
  -- Sem nenhum registro feito, não há prontuário a guardar: o cadastro da criança sai na hora.
  DELETE FROM public.assisted_people p WHERE p.id = person
    AND NOT EXISTS (SELECT 1 FROM public.musicotherapy_cases x WHERE x.patient_id = person)
    AND NOT EXISTS (SELECT 1 FROM public.psychology_processes x WHERE x.patient_user_id = person)
    AND NOT EXISTS (SELECT 1 FROM public.psychopedagogy_plans x WHERE x.assisted_person_id = person)
    AND NOT EXISTS (SELECT 1 FROM public.activity_applications x WHERE x.assisted_person_id = person);
END $$;

-- 8. Abre o prontuário de quem o responsável autorizou. Valem as policies de quem chama.
DO $outer$ BEGIN
IF to_regclass('public.musicotherapy_cases') IS NULL THEN RETURN; END IF;
CREATE OR REPLACE FUNCTION public.mt_open_authorized_case(
  p_person UUID, p_start_date TEXT, p_professional_name TEXT, p_professional_register TEXT DEFAULT NULL,
  p_pronouns TEXT DEFAULT NULL, p_ciptea TEXT DEFAULT NULL, p_diagnosis_status TEXT DEFAULT NULL
) RETURNS public.musicotherapy_cases LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE person public.assisted_people; opened public.musicotherapy_cases;
BEGIN
  SELECT * INTO person FROM public.assisted_people p WHERE p.id = p_person;
  IF person.id IS NULL THEN RAISE EXCEPTION 'Autorização não encontrada.'; END IF;
  INSERT INTO public.musicotherapy_cases (patient_id, patient_name, patient_birth_date, patient_pronouns, patient_ciptea,
    patient_diagnosis_status, professional_id, professional_name, professional_register, start_date, created_by, updated_by)
  VALUES (person.id, person.full_name, person.birth_date::text, p_pronouns, p_ciptea,
    p_diagnosis_status, auth.uid(), btrim(p_professional_name), p_professional_register, p_start_date, auth.uid(), auth.uid())
  RETURNING * INTO opened;
  RETURN opened;
END $$;
REVOKE ALL ON FUNCTION public.mt_open_authorized_case(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mt_open_authorized_case(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
END $outer$;

-- 9. Travas nas tabelas. Restritivas: somam-se (AND) às regras de dono e de perfil que já existem.
DO $$
DECLARE t TEXT; person TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['test_history', 'routine_tasks', 'mood_logs', 'caregiver_logs', 'agenda_events',
    'moment_assessments', 'assisted_people', 'professional_assisted_links', 'planned_activities',
    'activity_applications', 'psychopedagogy_plans', 'psychology_processes', 'musicotherapist_qualifications',
    'musicotherapy_cases', 'musicotherapy_indications', 'musicotherapy_assessments', 'musicotherapy_plans',
    'musicotherapy_goals', 'musicotherapy_sessions', 'musicotherapy_session_addenda', 'musicotherapy_indicators',
    'musicotherapy_documents', 'musicotherapy_insurance_records', 'musicotherapy_reports'] LOOP
    CONTINUE WHEN to_regclass('public.' || t) IS NULL;
    EXECUTE format('DROP POLICY IF EXISTS account_open ON public.%I', t);
    EXECUTE format('CREATE POLICY account_open ON public.%I AS RESTRICTIVE FOR ALL TO authenticated
      USING ((SELECT nc_private.account_open())) WITH CHECK ((SELECT nc_private.account_open()))', t);

    SELECT a.attname INTO person FROM pg_catalog.pg_attribute a
      WHERE a.attrelid = ('public.' || t)::regclass AND NOT a.attisdropped AND t <> 'professional_assisted_links'
        AND a.attname IN ('patient_id', 'patient_user_id', 'assisted_person_id');
    CONTINUE WHEN person IS NULL;
    EXECUTE format('DROP POLICY IF EXISTS person_cleared_insert ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS person_cleared_update ON public.%I', t);
    -- Só planned_activities aceita atividade sem pessoa; nas demais a coluna é obrigatória.
    EXECUTE format('CREATE POLICY person_cleared_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated
      WITH CHECK (%2$I IS NULL OR nc_private.person_cleared(%2$I))', t, person);
    IF t <> 'musicotherapy_cases' THEN -- encerrar um caso continua possível
      EXECUTE format('CREATE POLICY person_cleared_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated
        USING (%2$I IS NULL OR nc_private.person_cleared(%2$I)) WITH CHECK (%2$I IS NULL OR nc_private.person_cleared(%2$I))', t, person);
    END IF;
  END LOOP;

  -- O adendo aponta para a sessão, não para a pessoa. É correção do que já existe: continua permitido.

  -- O próprio perfil pode ser lido antes da declaração de idade, mas não alterado.
  DROP POLICY IF EXISTS account_open_insert ON public.profiles;
  DROP POLICY IF EXISTS account_open_update ON public.profiles;
  CREATE POLICY account_open_insert ON public.profiles AS RESTRICTIVE FOR INSERT TO authenticated
    WITH CHECK ((SELECT nc_private.account_open()));
  CREATE POLICY account_open_update ON public.profiles AS RESTRICTIVE FOR UPDATE TO authenticated
    USING ((SELECT nc_private.account_open()));
END $$;

-- Arquivos do prontuário: <id do caso>/<id do documento>/<nome>.
DO $outer$ BEGIN
IF to_regclass('public.musicotherapy_cases') IS NULL THEN RETURN; END IF;
CREATE OR REPLACE FUNCTION nc_private.file_cleared(path TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.musicotherapy_cases c
    WHERE c.id::text = split_part(path, '/', 1) AND nc_private.person_cleared(c.patient_id));
$$;
REVOKE ALL ON FUNCTION nc_private.file_cleared(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION nc_private.file_cleared(TEXT) TO authenticated;
DROP POLICY IF EXISTS mt_files_account_open ON storage.objects;
CREATE POLICY mt_files_account_open ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
  USING (bucket_id <> 'musicotherapy-documents-private' OR (SELECT nc_private.account_open()));
DROP POLICY IF EXISTS mt_files_cleared ON storage.objects;
CREATE POLICY mt_files_cleared ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (bucket_id <> 'musicotherapy-documents-private' OR nc_private.file_cleared(name));
END $outer$;

-- 10. Quem pode chamar o quê. O Supabase libera funções novas para todos por padrão.
DO $$
DECLARE f RECORD;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig, n.nspname, p.proname FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE (n.nspname = 'public' AND p.proname IN ('current_consent_term', 'my_account_status', 'declare_birth_date',
        'check_new_dependent', 'register_dependent', 'is_my_dependent', 'my_dependents', 'pause_dependent',
        'revoke_dependent', 'create_care_invite', 'read_care_invite', 'accept_care_invite', 'my_care_consents',
        'my_authorized_people', 'revoke_care_consent'))
      OR (n.nspname = 'nc_private' AND p.proname IN ('local_today', 'adult_on', 'check_birth_date', 'keep_term_text',
        'check_term', 'account_status', 'account_open', 'require_adult', 'zz_minor_profile', 'has_consent',
        'person_cleared', 'guard_person_age', 'clean_code'))
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', f.sig);
    IF f.proname IN ('check_new_dependent', 'register_dependent', 'is_my_dependent') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig); -- recebem o id do responsável: só o servidor
    ELSIF f.nspname = 'public' OR f.proname IN ('account_open', 'person_cleared') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.sig);
    END IF;
  END LOOP;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Deve aparecer: true | 2
SELECT to_regprocedure('public.my_account_status()') IS NOT NULL AS sql_rodado,
  (SELECT count(*) FROM public.consent_terms) AS termos;
