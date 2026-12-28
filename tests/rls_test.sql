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
INSERT INTO assisted_people (id, created_by, full_name) VALUES (:p, :ana, 'Paciente');
SELECT pg_temp.denied($$INSERT INTO psychology_processes (id, professional_user_id, patient_user_id) VALUES
  ('psi', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000f1')$$, 'prontuário criado sem ser psicólogo');
SELECT pg_temp.login(:adm);
SELECT admin_set_role(:ana, 'psicologo'), admin_set_role(:mal, 'psicologo');
SELECT pg_temp.login(:ana);
INSERT INTO psychology_processes (id, professional_user_id, patient_user_id) VALUES ('psi', :ana, :p);
SELECT pg_temp.login(:mal);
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
SELECT to_regclass('public.musicotherapy_assessments') IS NOT NULL AS has_mt \gset
\if :has_mt
\set psi2 '''00000000-0000-0000-0000-0000000000a4'''
INSERT INTO auth.users (id, email) VALUES (:psi2, 'psi2@x.com');
SET ROLE authenticated;
SELECT pg_temp.login(:ger);
SELECT admin_set_role(:psi2, 'profissional_apoio');
SELECT pg_temp.login(:psi);
SELECT id AS caso, patient_id AS pac FROM mt_open_case('Paciente', '2026-12-28', 'Terapeuta', 'R1', '2018-04-12') \gset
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
SELECT count(*) FROM mt_open_case('Teste', 'x', 'Adm');
SELECT pg_temp.eq((SELECT count(*) FROM musicotherapy_cases), 1::bigint, 'superadmin usa os próprios casos');
SELECT pg_temp.login(:goo);
SELECT pg_temp.denied($$SELECT mt_open_case('P', 'x', 'X')$$, 'visitante abrir caso clínico');
SELECT pg_temp.login(:ger);
SELECT admin_set_role(:psi, 'pcd');
SELECT pg_temp.login(:psi);
SELECT pg_temp.eq(:mt_total, 0::bigint, 'sem a aprovação, o prontuário fecha');
RESET ROLE;
SET ROLE anon;
SELECT pg_temp.denied($$SELECT mt_open_case('P', 'x', 'X')$$, 'abrir caso sem login');
SELECT pg_temp.eq((SELECT count(*) FROM storage.objects), 0::bigint, 'arquivos sem login');
RESET ROLE;
\endif
SET ROLE anon;
SELECT pg_temp.eq((SELECT count(*) FROM module_access), 1::bigint, 'visitante sem login lê a lista de módulos');
SELECT pg_temp.denied('SELECT * FROM admin_list_users()', 'listar usuários sem login');
RESET ROLE;
