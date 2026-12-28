CREATE FUNCTION pg_temp.eq(got ANYELEMENT, want ANYELEMENT, what TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF got IS DISTINCT FROM want THEN RAISE EXCEPTION 'FALHOU: % (obtido %, esperado %)', what, got, want; END IF;
END $$;
CREATE FUNCTION pg_temp.denied(cmd TEXT, what TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE cmd; EXCEPTION WHEN insufficient_privilege THEN RETURN; END;
  RAISE EXCEPTION 'FALHOU: % foi permitido', what;
END $$;
CREATE FUNCTION pg_temp.login(who TEXT) RETURNS VOID LANGUAGE sql AS
  $$ SELECT set_config('request.jwt.claim.sub', who, false) $$;

\set ana '''00000000-0000-0000-0000-00000000000a'''
\set mal '''00000000-0000-0000-0000-00000000000b'''
\set adm '''00000000-0000-0000-0000-00000000000c'''
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  (:ana, 'ana@x.com', '{}'),
  (:mal, 'mal@x.com', '{"user_role":"superadmin","is_super_admin":true}'),
  (:adm, 'adm@x.com', '{}');
SELECT pg_temp.eq((SELECT user_role || is_super_admin FROM profiles WHERE id = :mal), 'visitantefalse', 'cadastro como superadmin');
SET ROLE authenticated;
SELECT pg_temp.login(:ana);
SELECT pg_temp.denied($$INSERT INTO mood_logs (id, owner_user_id, date, time, mood_score, energy_score)
  VALUES ('m0', '00000000-0000-0000-0000-00000000000a', 'x', 'x', 3, 3)$$, 'gravar antes de declarar a idade');
UPDATE profiles SET preferred_name = 'X' WHERE id = :ana;
SELECT pg_temp.eq((SELECT preferred_name FROM profiles), 'ana', 'mudar o perfil antes de declarar a idade');
SELECT pg_temp.eq(my_account_status(), 'undeclared', 'conta nova sem idade');
SELECT pg_temp.eq(declare_birth_date('1990-05-01'), 'adult', 'declarar maioridade');
SELECT pg_temp.eq(declare_birth_date('2015-05-01'), 'adult', 'declaração não se refaz');
SELECT pg_temp.login(:mal); SELECT declare_birth_date('1990-05-01');
SELECT pg_temp.login(:adm); SELECT declare_birth_date('1990-05-01');
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.login(:mal);
UPDATE profiles SET user_role = 'superadmin', is_super_admin = true WHERE id = :mal;
SELECT pg_temp.eq((SELECT user_role || is_super_admin FROM profiles WHERE id = :mal), 'visitantefalse', 'autopromoção por update');
INSERT INTO profiles (id, user_role, is_super_admin) VALUES (:mal, 'superadmin', true)
  ON CONFLICT (id) DO UPDATE SET user_role = excluded.user_role, is_super_admin = excluded.is_super_admin;
SELECT pg_temp.eq((SELECT user_role || is_super_admin FROM profiles WHERE id = :mal), 'visitantefalse', 'autopromoção por upsert');
SELECT pg_temp.eq((SELECT count(*) FROM profiles), 1::bigint, 'perfil alheio visível');
SELECT pg_temp.denied($$INSERT INTO nc_private.platform_admins VALUES ('00000000-0000-0000-0000-00000000000b')$$, 'entrar na lista de administradores');
SELECT pg_temp.denied($$INSERT INTO audit_events (actor_user_id, action, entity_type) VALUES ('00000000-0000-0000-0000-00000000000a','X','x')$$, 'auditoria em nome de outro');
SELECT pg_temp.denied($$INSERT INTO audit_events (actor_user_id, action, entity_type) VALUES (NULL,'X','x')$$, 'auditoria sem autor');
RESET ROLE;

INSERT INTO nc_private.platform_admins (user_id) VALUES (:adm);
SET ROLE authenticated;
SELECT pg_temp.login(:adm);
SELECT pg_temp.eq((SELECT user_role || is_super_admin FROM profiles WHERE id = :adm), 'superadmintrue', 'administrador cadastrado');
SELECT pg_temp.eq((SELECT count(*) FROM profiles), 1::bigint, 'superadmin não lê o perfil íntimo dos outros');
SELECT pg_temp.eq((SELECT count(*) FROM admin_list_users()), 3::bigint, 'superadmin lista usuários');
SELECT pg_temp.login(:ana);
INSERT INTO mood_logs (id, owner_user_id, date, time, mood_score, energy_score) VALUES ('m1', :ana, '2026-12-28', '10:00', 3, 3);
SELECT pg_temp.login(:mal);
SELECT pg_temp.eq((SELECT count(*) FROM mood_logs), 0::bigint, 'humor alheio visível');
RESET ROLE;

SELECT to_regclass('public.assisted_people') IS NOT NULL AS has_people \gset
\if :has_people
\set p '''00000000-0000-0000-0000-0000000000f1'''
SET ROLE authenticated;
SELECT pg_temp.login(:ana);
SELECT pg_temp.denied($$INSERT INTO assisted_people (created_by, full_name, birth_date) VALUES ('00000000-0000-0000-0000-00000000000a', 'X', '1990-01-01')$$, 'cadastrar outra pessoa sem ser profissional');
SELECT pg_temp.denied($$INSERT INTO planned_activities (id, professional_user_id, title, objective) VALUES ('x', '00000000-0000-0000-0000-00000000000a', 't', 'o')$$, 'planejar sem o módulo');
RESET ROLE;
INSERT INTO assisted_people (id, created_by, full_name, birth_date) VALUES (:p, :ana, 'Paciente', '1990-01-01');
SET ROLE authenticated;
SELECT pg_temp.login(:ana);
SELECT pg_temp.denied($$INSERT INTO psychology_processes (id, professional_user_id, patient_user_id) VALUES
  ('psi', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000f1')$$, 'prontuário criado sem ser psicólogo');
SELECT pg_temp.login(:adm);
SELECT admin_set_role(:ana, 'psicologo'), admin_set_role(:mal, 'psicologo');
SELECT pg_temp.login(:ana);
INSERT INTO psychology_processes (id, professional_user_id, patient_user_id) VALUES ('psi', :ana, :p);
INSERT INTO planned_activities (id, professional_user_id, title, objective, status, is_template) VALUES ('modelo', :ana, 't', 'o', 'DRAFT', true);
SELECT pg_temp.login(:mal);
SELECT pg_temp.eq((SELECT count(*) FROM planned_activities), 0::bigint, 'modelo de atividade de outra conta');
SELECT pg_temp.denied($$INSERT INTO professional_assisted_links (professional_user_id, assisted_person_id, created_by)
  VALUES ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-00000000000b')$$, 'autovínculo a paciente alheio');
SELECT pg_temp.eq((SELECT count(*) FROM psychology_processes), 0::bigint, 'prontuário sem vínculo');

SELECT pg_temp.login(:ana);
INSERT INTO professional_assisted_links (professional_user_id, assisted_person_id, created_by) VALUES (:mal, :p, :ana);
SELECT pg_temp.login(:mal);
SELECT pg_temp.eq((SELECT count(*) FROM psychology_processes), 1::bigint, 'vínculo legítimo dá acesso');
UPDATE assisted_people SET created_by = :mal WHERE id = :p;
SELECT pg_temp.eq((SELECT created_by FROM assisted_people WHERE id = :p), :ana::uuid, 'tomar a autoria do cadastro');

SELECT pg_temp.login(:ana);
UPDATE professional_assisted_links SET status = 'REVOKED';
SELECT pg_temp.login(:mal);
SELECT pg_temp.eq((SELECT count(*) FROM psychology_processes), 0::bigint, 'acesso após revogação');
SELECT pg_temp.denied($$UPDATE professional_assisted_links SET status = 'ACTIVE'$$, 'reativar vínculo revogado');
RESET ROLE;
\endif

-- Registros do servidor: fechados para o navegador, auditoria só de acréscimo.
SET ROLE service_role;
INSERT INTO server_records (kind, id, subject_id, data) VALUES ('pei_version', 'p1', 'ana@x.com', '{"version":1}');
INSERT INTO server_audit (actor_id, action, resource, subject_id, context) VALUES ('a', 'READ', 'x', 'ana@x.com', 'x');
SELECT pg_temp.denied('UPDATE server_audit SET action = action', 'alterar a auditoria');
SELECT pg_temp.denied('DELETE FROM server_audit', 'apagar a auditoria');
DO $$ BEGIN
  INSERT INTO server_records (kind, id, subject_id, data) VALUES ('pei_version', 'p2', 'ana@x.com', '{"version":1}');
  RAISE EXCEPTION 'FALHOU: versão de PEI repetida';
EXCEPTION WHEN unique_violation THEN NULL; END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.login(:ana);
SELECT pg_temp.denied('SELECT * FROM server_records', 'ler registros do servidor pelo navegador');
SELECT pg_temp.denied('SELECT * FROM server_audit', 'ler a auditoria do servidor pelo navegador');
RESET ROLE;
SET ROLE anon;
SELECT pg_temp.denied('SELECT * FROM server_records', 'ler registros do servidor sem login');
RESET ROLE;

-- Sem login, nenhuma tabela do app é acessível; a auditoria do app só recebe acréscimos.
SET ROLE anon;
SELECT pg_temp.denied('SELECT * FROM profiles', 'ler perfis sem login');
SELECT pg_temp.denied('SELECT * FROM mood_logs', 'ler humor sem login');
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.denied('DELETE FROM audit_events', 'apagar a auditoria do app');
RESET ROLE;

-- Perfis de acesso: pedido, aprovação, recusa e limites de cada administrador.
\set psi '''00000000-0000-0000-0000-0000000000a1'''
\set ger '''00000000-0000-0000-0000-0000000000a2'''
\set goo '''00000000-0000-0000-0000-0000000000a3'''
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  (:psi, 'psi@x.com', '{"user_role":"psicologo","professional_role_type":"psicologo","professional_register_number":"CRP 1"}'),
  (:ger, 'ger@x.com', '{"user_role":"admin"}'),
  (:goo, 'goo@x.com', '{"full_name":"Google"}');
INSERT INTO nc_private.account_ages (user_id, band) VALUES (:psi, 'adult'), (:ger, 'adult'), (:goo, 'adult');
SELECT pg_temp.eq((SELECT user_role || requested_role FROM profiles WHERE id = :psi), 'visitantepsicologo', 'psicólogo espera aprovação');
SELECT pg_temp.eq((SELECT user_role || coalesce(requested_role, '-') FROM profiles WHERE id = :ger), 'visitante-', 'admin não se pede');
SELECT pg_temp.eq((SELECT user_role || coalesce(requested_role, '-') FROM profiles WHERE id = :goo), 'visitante-', 'Google entra sem perfil');

SET ROLE authenticated;
SELECT pg_temp.login(:psi);
UPDATE profiles SET low_stimulation_mode = true, user_role = 'visitante' WHERE id = :psi;
SELECT pg_temp.eq((SELECT requested_role FROM profiles), 'psicologo', 'salvar preferência mantém o pedido');
UPDATE profiles SET requested_role = 'admin' WHERE id = :psi;
SELECT pg_temp.eq((SELECT requested_role FROM profiles), 'psicologo', 'pedido não se grava direto');
UPDATE profiles SET user_role = 'profissional_apoio' WHERE id = :psi;
SELECT pg_temp.eq((SELECT user_role || requested_role FROM profiles), 'visitantepsicologo', 'apoio com área psicologia é psicólogo');
SELECT pg_temp.denied('SELECT * FROM admin_list_users()', 'listar usuários sem ser admin');
SELECT pg_temp.denied($$SELECT admin_set_role('00000000-0000-0000-0000-0000000000a1','psicologo')$$, 'autoaprovação');
SELECT pg_temp.denied('SELECT * FROM nc_private.role_grants', 'ler aprovações');
SELECT pg_temp.denied($$INSERT INTO module_access VALUES ('pcd','jogos',false)$$, 'desligar módulo sem ser admin');

SELECT pg_temp.login(:adm);
SELECT admin_set_role(:ger, 'admin');
SELECT pg_temp.login(:ger);
SELECT pg_temp.eq((SELECT register_number FROM admin_list_users() WHERE email = 'psi@x.com'), 'CRP 1', 'admin vê o registro');
SELECT admin_set_role(:psi, 'psicologo');
SELECT pg_temp.denied($$SELECT admin_set_role('00000000-0000-0000-0000-0000000000a3','admin')$$, 'admin nomear admin');
SELECT pg_temp.denied($$SELECT admin_set_role('00000000-0000-0000-0000-00000000000c','pcd')$$, 'admin rebaixar superadmin');
SELECT pg_temp.denied($$SELECT admin_set_role('00000000-0000-0000-0000-0000000000a2','pcd')$$, 'admin mudar a si mesmo');
SELECT pg_temp.eq((SELECT count(*) FROM profiles), 1::bigint, 'admin não lê o perfil íntimo dos outros');
INSERT INTO module_access (role, module, enabled) VALUES ('pcd', 'jogos', false);
DO $$ BEGIN
  INSERT INTO module_access (role, module, enabled) VALUES ('visitante', 'psicologia', true);
  RAISE EXCEPTION 'FALHOU: prontuário liberado por configuração';
EXCEPTION WHEN check_violation THEN NULL; END $$;

SELECT pg_temp.login(:psi);
SELECT pg_temp.eq((SELECT user_role || coalesce(requested_role, '-') FROM profiles), 'psicologo-', 'aprovado');
INSERT INTO profiles (id, user_role, preferred_name) VALUES (:psi, 'psicologo', 'Psi')
  ON CONFLICT (id) DO UPDATE SET user_role = excluded.user_role, preferred_name = excluded.preferred_name;
SELECT pg_temp.eq((SELECT user_role || preferred_name FROM profiles), 'psicologoPsi', 'salvar o perfil não derruba a aprovação');
UPDATE profiles SET user_role = 'cuidador_educador' WHERE id = :psi;
SELECT pg_temp.eq((SELECT user_role || requested_role FROM profiles), 'psicologocuidador_educador', 'pedido de troca mantém o atual');
SELECT pg_temp.login(:ger);
SELECT admin_set_role(:psi, 'psicologo');
SELECT pg_temp.login(:psi);
SELECT pg_temp.eq((SELECT coalesce(requested_role, '-') FROM profiles), '-', 'pedido recusado é encerrado');
SELECT pg_temp.login(:ger);
SELECT admin_set_role(:psi, 'pcd');
SELECT pg_temp.login(:psi);
UPDATE profiles SET user_role = 'psicologo' WHERE id = :psi;
SELECT pg_temp.eq((SELECT user_role || requested_role FROM profiles), 'pcdpsicologo', 'aprovação retirada não volta sozinha');
SELECT pg_temp.login(:ger);
SELECT admin_set_role(:psi, 'profissional_apoio');
RESET ROLE;

-- O perfil se escolhe uma vez; depois, só com aprovação.
\set fam '''00000000-0000-0000-0000-0000000000a5'''
INSERT INTO auth.users (id, email) VALUES (:fam, 'fam@x.com');
INSERT INTO nc_private.account_ages (user_id, band) VALUES (:fam, 'adult');
CREATE FUNCTION pg_temp.mine() RETURNS TEXT LANGUAGE sql AS
  $$ SELECT user_role || '/' || coalesce(requested_role, '-') || '/' || coalesce(professional_role_type, '-') FROM public.profiles $$;
SET ROLE authenticated;
SELECT pg_temp.login(:fam);
UPDATE profiles SET user_role = 'pcd' WHERE id = :fam;
SELECT pg_temp.eq(pg_temp.mine(), 'pcd/-/-', 'primeira escolha é livre');
UPDATE profiles SET user_role = 'cuidador_familiar' WHERE id = :fam;
SELECT pg_temp.eq(pg_temp.mine(), 'pcd/cuidador_familiar/-', 'trocar de perfil livre vira pedido');
UPDATE profiles SET user_role = 'visitante' WHERE id = :fam;
SELECT pg_temp.eq(pg_temp.mine(), 'pcd/cuidador_familiar/-', 'virar visitante não abre nova escolha');
UPDATE profiles SET user_role = 'admin' WHERE id = :fam;
SELECT pg_temp.eq(pg_temp.mine(), 'pcd/cuidador_familiar/-', 'admin não se pede nem apaga o pedido');
UPDATE profiles SET user_role = NULL WHERE id = :fam;
SELECT pg_temp.eq(pg_temp.mine(), 'pcd/cuidador_familiar/-', 'perfil vazio');
UPDATE profiles SET preferred_name = 'Fam', requested_role = NULL WHERE id = :fam;
SELECT pg_temp.eq(pg_temp.mine(), 'pcd/cuidador_familiar/-', 'salvar preferências mantém o pedido');
INSERT INTO profiles (id, preferred_name) VALUES (:fam, 'Fam 2') ON CONFLICT (id) DO UPDATE SET preferred_name = excluded.preferred_name;
SELECT pg_temp.eq(pg_temp.mine() || (SELECT preferred_name FROM profiles), 'pcd/cuidador_familiar/-Fam 2', 'salvar sem mandar o perfil');
INSERT INTO profiles (id, user_role, professional_role_type) VALUES (:fam, 'psicologo', 'psicologo')
  ON CONFLICT (id) DO UPDATE SET user_role = excluded.user_role, professional_role_type = excluded.professional_role_type;
SELECT pg_temp.eq(pg_temp.mine(), 'pcd/psicologo/-', 'pedido profissional não muda a área antes da aprovação');
DO $$ BEGIN DELETE FROM public.profiles; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
SELECT pg_temp.eq(pg_temp.mine(), 'pcd/psicologo/-', 'apagar o perfil para escolher de novo');
SELECT pg_temp.login(:ger);
SELECT pg_temp.eq((SELECT requested_role FROM admin_list_users() WHERE email = 'fam@x.com'), 'psicologo', 'admin vê o pedido');
SELECT admin_set_role(:fam, 'psicologo');
SELECT pg_temp.login(:fam);
SELECT pg_temp.eq(pg_temp.mine(), 'psicologo/-/psicologo', 'pedido aprovado');
UPDATE profiles SET user_role = 'cuidador_familiar', professional_role_type = NULL WHERE id = :fam;
SELECT pg_temp.eq(pg_temp.mine(), 'psicologo/cuidador_familiar/psicologo', 'profissional também pede para sair');
SELECT pg_temp.login(:ger);
SELECT admin_set_role(:fam, 'cuidador_familiar');
SELECT pg_temp.login(:fam);
SELECT pg_temp.eq(pg_temp.mine(), 'cuidador_familiar/-/-', 'perfil livre aprovado');
UPDATE profiles SET user_role = 'pcd' WHERE id = :fam;
SELECT pg_temp.login(:ger);
SELECT admin_set_role(:fam, 'cuidador_familiar');
SELECT pg_temp.login(:fam);
SELECT pg_temp.eq(pg_temp.mine(), 'cuidador_familiar/-/-', 'pedido recusado');
SELECT pg_temp.login(:ger);
SELECT admin_set_role(:fam, 'visitante');
SELECT pg_temp.login(:fam);
UPDATE profiles SET user_role = 'cuidador' WHERE id = :fam;
SELECT pg_temp.eq(pg_temp.mine(), 'cuidador/-/-', 'admin devolve a escolha');
RESET ROLE;
SELECT to_regclass('public.musicotherapy_assessments') IS NOT NULL AS has_mt \gset
\if :has_mt
\set psi2 '''00000000-0000-0000-0000-0000000000a4'''
INSERT INTO auth.users (id, email) VALUES (:psi2, 'psi2@x.com');
INSERT INTO nc_private.account_ages (user_id, band) VALUES (:psi2, 'adult');
SET ROLE authenticated;
SELECT pg_temp.login(:ger);
SELECT admin_set_role(:psi2, 'profissional_apoio');
SELECT pg_temp.login(:psi);
SELECT id AS caso, patient_id AS pac FROM mt_open_case('Paciente', '2026-12-28', 'Terapeuta', 'R1', '1988-04-12') \gset
SELECT pg_temp.eq((SELECT full_name FROM assisted_people WHERE id = :'pac'), 'Paciente', 'abrir caso cadastra a pessoa');
SELECT pg_temp.denied($$INSERT INTO musicotherapy_cases (patient_id, patient_name, professional_id, professional_name, start_date) VALUES
  ('00000000-0000-0000-0000-0000000000f1','P','00000000-0000-0000-0000-0000000000a1','X','x')$$, 'abrir caso de pessoa cadastrada por outro');

-- Cada tipo de registro é aceito para paciente sem login.
INSERT INTO musicotherapy_indications (case_id, patient_id, indication_date, prescriber_name, prescriber_specialty, prescriber_register, mentioned_goals, created_by)
  VALUES (:'caso', :'pac', 'x', 'x', 'x', 'x', 'x', :psi);
INSERT INTO musicotherapy_plans (case_id, patient_id, professional_id, start_date, review_date, general_goals, strategies, frequency, tracking_criteria)
  VALUES (:'caso', :'pac', :psi, 'x', 'x', 'x', 'x', 'x', 'x') RETURNING id AS plano \gset
INSERT INTO musicotherapy_goals (plan_id, case_id, patient_id, domain, description, baseline, target, start_date, professional_id)
  VALUES (:'plano', :'caso', :'pac', 'x', 'x', 'x', 'x', 'x', :psi);
INSERT INTO musicotherapy_documents (case_id, patient_id, title, file_name, file_path, uploaded_by) VALUES (:'caso', :'pac', 'x', 'x', 'x', :psi);
INSERT INTO musicotherapy_reports (patient_id, patient_name, case_id, period_start, period_end, generated_by, professional_synthesis, recommendations_continuity)
  VALUES (:'pac', 'x', :'caso', 'x', 'x', :psi, 'x', 'x');
INSERT INTO musicotherapy_assessments (case_id, patient_id, patient_name, professional_id, professional_name, date, status, signed_by, signed_at)
  VALUES (:'caso', :'pac', 'x', :psi, 'x', 'x', 'signed', :mal, '2000-01-01');
SELECT pg_temp.eq((SELECT signed_by FROM musicotherapy_assessments), :psi::uuid, 'quem assina é quem está logado');
SELECT pg_temp.eq((SELECT signed_at::date FROM musicotherapy_assessments), current_date, 'data da assinatura é do servidor');
UPDATE musicotherapy_assessments SET clinical_interpretation = 'alterada';
SELECT pg_temp.eq((SELECT clinical_interpretation FROM musicotherapy_assessments), '', 'avaliação assinada não muda');

-- Sessão: rascunho muda, assinada só por adendo.
INSERT INTO musicotherapy_sessions (case_id, patient_id, patient_name, professional_id, professional_name, date)
  VALUES (:'caso', :'pac', 'x', :psi, 'x', 'x') RETURNING id AS sessao \gset
SELECT set_config('t.s', :'sessao', false), set_config('t.c', :'caso', false), set_config('t.p', :'pac', false);
SELECT pg_temp.denied($$INSERT INTO musicotherapy_session_addenda (session_id, addendum_text, reason, author_id, author_name)
  VALUES (current_setting('t.s')::uuid, 'x', 'x', auth.uid(), 'x')$$, 'adendo em rascunho');
UPDATE musicotherapy_sessions SET clinical_interpretation = 'final', status = 'signed' WHERE id = :'sessao';
UPDATE musicotherapy_sessions SET clinical_interpretation = 'trocada' WHERE id = :'sessao';
DELETE FROM musicotherapy_sessions WHERE id = :'sessao';
SELECT pg_temp.eq((SELECT clinical_interpretation FROM musicotherapy_sessions), 'final', 'sessão assinada não muda nem sai');
INSERT INTO musicotherapy_session_addenda (session_id, addendum_text, reason, author_id, author_name, previous_snapshot)
  VALUES (:'sessao', 'correção', 'erro', :psi, 'x', '{}');
SELECT pg_temp.eq((SELECT previous_snapshot->>'clinical_interpretation' FROM musicotherapy_session_addenda), 'final', 'adendo guarda a sessão original');
SELECT pg_temp.eq((SELECT status FROM musicotherapy_sessions), 'corrected_by_addendum', 'sessão marcada com adendo');
SELECT pg_temp.eq((SELECT count(*) FROM audit_events WHERE action = 'CLINICAL_SESSION_FINALIZED'), 2::bigint, 'assinaturas na auditoria');

-- Arquivos: só na pasta de um caso próprio.
INSERT INTO storage.objects (bucket_id, name) VALUES ('musicotherapy-documents-private', :'caso' || '/d1/laudo.pdf');
SELECT pg_temp.denied($$INSERT INTO storage.objects (bucket_id, name) VALUES ('musicotherapy-documents-private', 'solto.pdf')$$, 'arquivo fora de um caso');

-- Outro terapeuta aprovado, superadmin e visitante não alcançam nada disso.
\set mt_total '(SELECT count(*) FROM musicotherapy_cases) + (SELECT count(*) FROM musicotherapy_plans) + (SELECT count(*) FROM musicotherapy_goals) + (SELECT count(*) FROM musicotherapy_indications) + (SELECT count(*) FROM musicotherapy_assessments) + (SELECT count(*) FROM musicotherapy_sessions) + (SELECT count(*) FROM musicotherapy_session_addenda) + (SELECT count(*) FROM musicotherapy_documents) + (SELECT count(*) FROM musicotherapy_reports) + (SELECT count(*) FROM storage.objects)'
SELECT pg_temp.eq(:mt_total, 10::bigint, 'responsável lê tudo do caso');
SELECT pg_temp.login(:psi2);
SELECT pg_temp.eq(:mt_total, 0::bigint, 'outro terapeuta não lê');
SELECT pg_temp.denied($$INSERT INTO musicotherapy_sessions (case_id, patient_id, patient_name, professional_id, professional_name, date)
  VALUES (current_setting('t.c')::uuid, current_setting('t.p')::uuid, 'x', auth.uid(), 'x', 'x')$$, 'sessão em caso alheio');
SELECT pg_temp.denied($$INSERT INTO storage.objects (bucket_id, name) VALUES ('musicotherapy-documents-private', current_setting('t.c') || '/x/a.pdf')$$, 'arquivo em caso alheio');
SELECT pg_temp.login(:adm);
SELECT pg_temp.eq(:mt_total, 0::bigint, 'superadmin não lê prontuário alheio');
SELECT count(*) FROM mt_open_case('Teste', 'x', 'Adm', NULL, '1990-01-01');
SELECT pg_temp.eq((SELECT count(*) FROM musicotherapy_cases), 1::bigint, 'superadmin usa os próprios casos');
SELECT pg_temp.login(:goo);
SELECT pg_temp.denied($$SELECT mt_open_case('P', 'x', 'X', NULL, '1990-01-01')$$, 'visitante abrir caso clínico');
SELECT pg_temp.login(:ger);
SELECT admin_set_role(:psi, 'pcd');
SELECT pg_temp.login(:psi);
SELECT pg_temp.eq(:mt_total, 0::bigint, 'sem a aprovação, o prontuário fecha');
RESET ROLE;
SET ROLE anon;
SELECT pg_temp.denied($$SELECT mt_open_case('P', 'x', 'X', NULL, '1990-01-01')$$, 'abrir caso sem login');
SELECT pg_temp.eq((SELECT count(*) FROM storage.objects), 0::bigint, 'arquivos sem login');
RESET ROLE;
\endif
SET ROLE anon;
SELECT pg_temp.eq((SELECT count(*) FROM module_access), 1::bigint, 'visitante sem login lê a lista de módulos');
SELECT pg_temp.denied('SELECT * FROM admin_list_users()', 'listar usuários sem login');
RESET ROLE;

-- Menores: só com consentimento do responsável.
CREATE FUNCTION pg_temp.fails(cmd TEXT, part TEXT, what TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE cmd; EXCEPTION WHEN OTHERS THEN
    IF position(part IN SQLERRM) = 0 THEN RAISE EXCEPTION 'FALHOU: % (erro inesperado: %)', what, SQLERRM; END IF;
    RETURN;
  END;
  RAISE EXCEPTION 'FALHOU: % foi permitido', what;
END $$;
SELECT pg_temp.eq(nc_private.adult_on('2008-02-29'), '2026-03-01'::date, 'nascido em 29/02');
SELECT pg_temp.eq(nc_private.adult_on('2010-07-15'), '2028-07-15'::date, 'dia em que faz 18');

\set mae '''00000000-0000-0000-0000-0000000000d1'''
\set filho '''00000000-0000-0000-0000-0000000000d2'''
\set teen '''00000000-0000-0000-0000-0000000000d3'''
\set velha '''00000000-0000-0000-0000-0000000000d4'''
SELECT (current_date - interval '10 years')::date::text AS dez, (current_date - interval '18 years' + interval '2 days')::date::text AS quase \gset
INSERT INTO auth.users (id, email, created_at) VALUES (:mae, 'mae@x.com', now()), (:teen, 'teen@x.com', now()), (:velha, 'velha@x.com', now() - interval '9 days');
SET ROLE authenticated;
SELECT pg_temp.login(:teen);
SELECT pg_temp.eq(declare_birth_date(:'quase'), 'deleted', 'conta nova de menor é apagada');
SELECT pg_temp.login(:velha);
SELECT pg_temp.eq(declare_birth_date(:'quase'), 'blocked_minor', 'conta antiga de menor é bloqueada');
SELECT pg_temp.eq(declare_birth_date('1990-01-01'), 'blocked_minor', 'bloqueio não se desfaz mudando a data');
SELECT pg_temp.denied($$INSERT INTO mood_logs (id, owner_user_id, date, time, mood_score, energy_score)
  VALUES ('m9', auth.uid(), 'x', 'x', 3, 3)$$, 'menor bloqueado gravar');
SELECT pg_temp.login(:mae);
SELECT declare_birth_date('1985-01-01');
SELECT pg_temp.denied($$SELECT register_dependent(auth.uid(), auth.uid(), 'x', '2016-01-01', 'mae', 'minuta-1')$$, 'cadastrar dependente direto pelo navegador');
SELECT pg_temp.eq((SELECT approved OR usable FROM current_consent_term('conta')), false, 'minuta não vale para o público');
RESET ROLE;
SELECT pg_temp.eq((SELECT count(*) FROM auth.users WHERE id = :teen) + (SELECT count(*) FROM profiles WHERE id = :teen), 0::bigint, 'nada fica da conta apagada');

-- Recusa por 24 horas: o mesmo e-mail não volta com outra data, e o responsável não fica impedido.
SELECT pg_temp.eq((SELECT count(*) FROM nc_private.age_refusals WHERE email_code ~ '^[0-9a-f]{64}$' AND expires_at BETWEEN now() + interval '23 hours' AND now() + interval '25 hours'),
  1::bigint, 'fica só o código, por 24 horas');
INSERT INTO auth.users (id, email, created_at) VALUES (:teen, ' Teen@X.com', now());
SET ROLE authenticated;
SELECT pg_temp.login(:teen);
SELECT pg_temp.eq(my_account_status(), 'age_refused', 'mesmo e-mail volta recusado');
SELECT pg_temp.eq(declare_birth_date('1990-01-01'), 'age_refused', 'data de adulto não desfaz a recusa');
SELECT pg_temp.denied($$INSERT INTO mood_logs (id, owner_user_id, date, time, mood_score, energy_score)
  VALUES ('m8', auth.uid(), 'x', 'x', 3, 3)$$, 'conta recusada gravar');
SELECT pg_temp.denied('SELECT * FROM nc_private.age_refusals', 'ler os códigos');
SELECT pg_temp.denied('SELECT * FROM nc_private.age_refusal_key', 'ler o segredo');
SELECT close_refused_account();
SELECT pg_temp.login(:mae);
SELECT close_refused_account();
RESET ROLE;
SELECT pg_temp.eq((SELECT count(*) FROM auth.users WHERE id IN (:teen, :mae)), 1::bigint, 'apaga só a conta recusada');
-- Conta antiga com e-mail recusado fica fechada, mas não é apagada.
INSERT INTO auth.users (id, email, created_at) VALUES (:teen, 'teen@x.com', now() - interval '3 days');
SET ROLE authenticated;
SELECT pg_temp.login(:teen);
SELECT close_refused_account();
SELECT pg_temp.eq(my_account_status(), 'age_refused', 'conta antiga não é apagada');
RESET ROLE;
UPDATE nc_private.age_refusals SET expires_at = now() - interval '1 second';
SET ROLE authenticated;
SELECT pg_temp.eq(my_account_status(), 'undeclared', 'o prazo acaba');
SELECT pg_temp.eq(declare_birth_date('1990-01-01'), 'adult', 'depois do prazo, a pessoa adulta entra');
RESET ROLE;
SELECT pg_temp.eq((SELECT count(*) FROM nc_private.age_refusals), 0::bigint, 'código vencido é apagado');
DELETE FROM auth.users WHERE id = :teen;
-- O responsável cadastra o menor com o e-mail que tinha sido recusado (abaixo).
INSERT INTO nc_private.age_refusals SELECT encode(sha256(convert_to(secret || 'filho@x.com', 'UTF8')), 'hex'), now() + interval '1 day' FROM nc_private.age_refusal_key;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES (:filho, 'filho@x.com', '{"preferred_name":"Filho","user_role":"pcd"}');
SELECT set_config('t.dez', :'dez', false);
SET ROLE service_role;
SELECT pg_temp.fails($$SELECT register_dependent('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000d2','Filho',current_setting('t.dez')::date,'mae','minuta-1')$$, 'em revisão', 'termo não aprovado');
RESET ROLE;
SELECT pg_temp.fails($$UPDATE consent_terms SET body = 'x'$$, 'não muda', 'trocar o texto do termo');
INSERT INTO consent_terms (kind, version, body, approved_at) VALUES ('conta', '1.0', 'final', now()), ('atendimento', '1.0', 'final', now());
SET ROLE service_role;
SELECT pg_temp.fails($$SELECT register_dependent('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000d2','Filho',current_setting('t.dez')::date,'mae','minuta-1')$$, 'O termo mudou', 'versão antiga do termo');
SELECT pg_temp.fails($$SELECT register_dependent('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000d2','Filho','1990-01-01','mae','1.0')$$, '18 anos ou mais', 'dependente adulto');
SELECT pg_temp.fails($$SELECT register_dependent('00000000-0000-0000-0000-0000000000d4','00000000-0000-0000-0000-0000000000d2','Filho',current_setting('t.dez')::date,'mae','1.0')$$, 'pessoa adulta', 'responsável menor');
SELECT register_dependent(:mae, :filho, 'Filho', :'dez', 'mae', '1.0');
SELECT pg_temp.eq(is_my_dependent(:goo, :filho), false, 'dependente de outra pessoa');
INSERT INTO server_records (kind, id, subject_id, data) VALUES ('diary_entry', 'd1', :filho, '{}');
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.login(:filho);
SELECT pg_temp.eq(my_account_status(), 'dependent', 'conta de dependente aberta');
INSERT INTO mood_logs (id, owner_user_id, date, time, mood_score, energy_score) VALUES ('mf', :filho, 'x', 'x', 3, 3);
UPDATE profiles SET user_role = 'psicologo', birth_date = '1990-01-01', preferred_name = 'Fi' WHERE id = :filho;
SELECT pg_temp.eq((SELECT user_role || coalesce(requested_role, '-') || coalesce(birth_date, '-') || preferred_name FROM profiles), 'pcd--Fi', 'dependente não troca de perfil');
SELECT pg_temp.eq(declare_birth_date('1990-01-01'), 'dependent', 'dependente não vira adulto declarando data');
SELECT pg_temp.denied('SELECT * FROM my_dependents()', 'dependente como responsável');
SELECT pg_temp.login(:goo);
SELECT pg_temp.denied($$SELECT pause_dependent('00000000-0000-0000-0000-0000000000d2', true)$$, 'pausar dependente alheio');
SELECT pg_temp.denied($$SELECT revoke_dependent('00000000-0000-0000-0000-0000000000d2')$$, 'apagar dependente alheio');
SELECT pg_temp.login(:mae);
SELECT pg_temp.eq((SELECT name || band || records FROM my_dependents()), 'Filhochild2', 'responsável acompanha');
SELECT pg_temp.eq((SELECT count(*) FROM mood_logs), 0::bigint, 'responsável não lê o diário');
SELECT pause_dependent(:filho, true);
SELECT pg_temp.login(:filho);
SELECT pg_temp.eq((SELECT count(*) FROM mood_logs), 0::bigint, 'conta pausada fecha');
SELECT pg_temp.eq(my_account_status(), 'dependent_paused', 'conta pausada');
SELECT pg_temp.login(:adm);
SELECT pg_temp.eq((SELECT count(*) FROM admin_list_users() WHERE email = 'filho@x.com'), 0::bigint, 'administrador não vê menores');
RESET ROLE;

-- Aos 18, a pessoa assume a conta.
UPDATE nc_private.dependents SET adult_on = current_date - 1, paused_at = NULL WHERE user_id = :filho;
SET ROLE authenticated;
SELECT pg_temp.login(:mae);
SELECT pg_temp.eq((SELECT count(*) FROM my_dependents()), 0::bigint, 'responsável perde o acesso aos 18');
SELECT pg_temp.login(:filho);
SELECT pg_temp.eq(my_account_status(), 'now_adult', 'fez 18');
RESET ROLE;
UPDATE nc_private.dependents SET adult_on = current_date + 999 WHERE user_id = :filho;
SET ROLE authenticated;
SELECT pg_temp.login(:mae);
SELECT revoke_dependent(:filho);
RESET ROLE;
SELECT pg_temp.eq((SELECT count(*) FROM auth.users WHERE id = :filho) + (SELECT count(*) FROM mood_logs WHERE id = 'mf')
  + (SELECT count(*) FROM server_records WHERE subject_id = :filho) + (SELECT count(*) FROM audit_events WHERE actor_user_id = :filho), 0::bigint, 'retirar a autorização apaga tudo');
SELECT pg_temp.eq((SELECT count(*) FROM nc_private.consents WHERE dependent_id = :filho AND revoked_at IS NOT NULL), 1::bigint, 'fica o comprovante');
SET ROLE anon;
SELECT pg_temp.denied('SELECT my_account_status()', 'situação da conta sem login');
SELECT pg_temp.denied($$SELECT declare_birth_date('1990-01-01')$$, 'declarar idade sem login');
RESET ROLE;

\if :has_mt
-- Atendimento de menor.
SET ROLE authenticated;
SELECT pg_temp.login(:psi2);
SELECT pg_temp.fails($$SELECT mt_open_case('Criança', 'x', 'T', NULL, current_setting('t.dez')::date)$$, 'autorização do responsável', 'prontuário de menor sem autorização');
SELECT pg_temp.fails($$SELECT mt_open_case('Criança', 'x', 'T')$$, 'data de nascimento válida', 'prontuário sem data de nascimento');
SELECT pg_temp.fails($$INSERT INTO assisted_people (created_by, full_name, birth_date) VALUES (auth.uid(), 'C', current_setting('t.dez')::date)$$, 'autorização do responsável', 'cadastro direto de menor');
SELECT code FROM create_care_invite('Terapeuta Dois', 'R2') \gset
SELECT set_config('t.code', lower(:'code'), false);
SELECT pg_temp.fails($$SELECT accept_care_invite(current_setting('t.code'), 'C', current_setting('t.dez')::date, 'mae', '1.0', true)$$, 'próprio atendimento', 'profissional autorizar a si mesmo');
SELECT pg_temp.login(:goo);
SELECT pg_temp.denied($$SELECT create_care_invite('X')$$, 'visitante gerar código');
SELECT pg_temp.login(:mae);
SELECT pg_temp.eq((SELECT professional_name FROM read_care_invite(:'code')), 'Terapeuta Dois', 'responsável vê quem pede');
SELECT pg_temp.fails($$SELECT accept_care_invite(current_setting('t.code'), 'C', current_setting('t.dez')::date, 'mae', '1.0', false)$$, 'responsável legal', 'autorizar sem declarar');
SELECT accept_care_invite(:'code', 'Criança', :'dez', 'mae', '1.0', true);
SELECT pg_temp.fails($$SELECT accept_care_invite(current_setting('t.code'), 'C', current_setting('t.dez')::date, 'mae', '1.0', true)$$, 'não encontrado', 'código usado duas vezes');
SELECT pg_temp.eq((SELECT person_name FROM my_care_consents()), 'Criança', 'responsável vê a autorização');
SELECT pg_temp.login(:psi2);
SELECT id AS pessoa FROM my_authorized_people() \gset
SELECT id AS caso FROM mt_open_authorized_case(:'pessoa', 'x', 'Terapeuta Dois') \gset
SELECT set_config('t.c', :'caso', false), set_config('t.p', :'pessoa', false);
SELECT pg_temp.eq((SELECT count(*) FROM my_authorized_people()), 0::bigint, 'autorização já usada sai da lista');
INSERT INTO musicotherapy_sessions (case_id, patient_id, patient_name, professional_id, professional_name, date) VALUES (:'caso', :'pessoa', 'x', :psi2, 'x', 'x');
INSERT INTO storage.objects (bucket_id, name) VALUES ('musicotherapy-documents-private', :'caso' || '/d/a.pdf');
SELECT pg_temp.fails($$UPDATE assisted_people SET birth_date = '1990-01-01' WHERE id = current_setting('t.p')::uuid$$, 'não pode ser alterada', 'trocar a idade informada pelo responsável');
SELECT pg_temp.login(:goo);
SELECT pg_temp.denied($$SELECT revoke_care_consent(id) FROM (SELECT gen_random_uuid() AS id) x$$, 'retirar autorização alheia');
SELECT pg_temp.login(:mae);
SELECT revoke_care_consent(id) FROM my_care_consents();
SELECT pg_temp.login(:psi2);
SELECT pg_temp.denied($$INSERT INTO musicotherapy_sessions (case_id, patient_id, patient_name, professional_id, professional_name, date)
  VALUES (current_setting('t.c')::uuid, current_setting('t.p')::uuid, 'x', auth.uid(), 'x', 'x')$$, 'sessão depois de retirada a autorização');
SELECT pg_temp.denied($$INSERT INTO storage.objects (bucket_id, name) VALUES ('musicotherapy-documents-private', current_setting('t.c') || '/d/b.pdf')$$, 'arquivo depois de retirada a autorização');
SELECT pg_temp.eq((SELECT count(*) FROM musicotherapy_sessions), 1::bigint, 'o que já existia continua legível ao profissional');
-- Autorização retirada antes de qualquer registro: o cadastro sai.
SELECT code FROM create_care_invite('Terapeuta Dois') \gset
SELECT pg_temp.login(:mae);
SELECT accept_care_invite(:'code', 'Outra', :'dez', 'pai', '1.0', true);
SELECT revoke_care_consent(id) FROM my_care_consents() WHERE person_name = 'Outra';
RESET ROLE;
SELECT pg_temp.eq((SELECT count(*) FROM assisted_people WHERE full_name = 'Outra'), 0::bigint, 'cadastro sem registro sai junto');
\endif

-- Registros pessoais: cada conta só vê e muda os próprios.
SET ROLE authenticated;
SELECT pg_temp.login(:ana);
INSERT INTO personal_records (owner_user_id, kind, id, data) VALUES (:ana, 'medication', 'med-1', '{"id":"med-1"}');
SELECT pg_temp.login(:adm);
SELECT pg_temp.eq((SELECT count(*) FROM personal_records), 0::bigint, 'ler registros de outra conta');
INSERT INTO personal_records (owner_user_id, kind, id, data) VALUES (:adm, 'medication', 'med-1', '{"id":"med-1","name":"outro"}');
UPDATE personal_records SET data = '{}' WHERE owner_user_id = :ana;
DELETE FROM personal_records WHERE owner_user_id = :ana;
SELECT pg_temp.denied($$INSERT INTO personal_records (owner_user_id, kind, id, data) VALUES ('00000000-0000-0000-0000-00000000000a', 'medication', 'x', '{}')$$, 'gravar registro em nome de outra conta');
SELECT pg_temp.denied($$UPDATE personal_records SET owner_user_id = '00000000-0000-0000-0000-00000000000a', id = 'y'$$, 'passar registro para outra conta');
SELECT pg_temp.denied($$INSERT INTO personal_records (owner_user_id, kind, id, person_id, data) VALUES (auth.uid(), 'learning_profile', 'x', gen_random_uuid(), '{}')$$, 'perfil de pessoa que não acompanha');
SELECT pg_temp.login(:ana);
SELECT pg_temp.eq((SELECT data->>'id' FROM personal_records), 'med-1', 'registro da dona intacto');
RESET ROLE;
SET ROLE anon;
SELECT pg_temp.denied('SELECT * FROM personal_records', 'ler registros sem login');
RESET ROLE;
\if :has_people
-- Perfil de aprendizagem de menor: só com a autorização do responsável, e sai junto com o cadastro.
SET ROLE authenticated;
SELECT pg_temp.login(:psi2);
SELECT code FROM create_care_invite('Terapeuta Dois') \gset
SELECT pg_temp.login(:mae);
SELECT accept_care_invite(:'code', 'Perfil', :'dez', 'pai', '1.0', true);
SELECT pg_temp.login(:psi2);
SELECT set_config('t.pf', (SELECT id::text FROM assisted_people WHERE full_name = 'Perfil'), false);
INSERT INTO personal_records (owner_user_id, kind, id, person_id, data) VALUES (auth.uid(), 'learning_profile', current_setting('t.pf'), current_setting('t.pf')::uuid, '{}');
SELECT pg_temp.eq((SELECT count(*) FROM personal_records), 1::bigint, 'perfil com autorização');
SELECT pg_temp.login(:adm);
SELECT pg_temp.denied($$INSERT INTO personal_records (owner_user_id, kind, id, person_id, data) VALUES (auth.uid(), 'learning_profile', 'x', current_setting('t.pf')::uuid, '{}')$$, 'perfil de pessoa de outro profissional');
SELECT pg_temp.login(:mae);
SELECT revoke_care_consent(id) FROM my_care_consents() WHERE person_name = 'Perfil';
RESET ROLE;
SELECT pg_temp.eq((SELECT count(*) FROM personal_records WHERE person_id IS NOT NULL), 0::bigint, 'retirar a autorização apaga o perfil de aprendizagem');
\endif
