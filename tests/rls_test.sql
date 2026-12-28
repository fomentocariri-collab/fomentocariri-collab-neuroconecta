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
SELECT pg_temp.eq((SELECT user_role || is_super_admin FROM profiles WHERE id = :mal), 'pcdfalse', 'cadastro como superadmin');

SET ROLE authenticated;
SELECT pg_temp.login(:mal);
UPDATE profiles SET user_role = 'superadmin', is_super_admin = true WHERE id = :mal;
SELECT pg_temp.eq((SELECT user_role || is_super_admin FROM profiles WHERE id = :mal), 'pcdfalse', 'autopromoção por update');
INSERT INTO profiles (id, user_role, is_super_admin) VALUES (:mal, 'superadmin', true)
  ON CONFLICT (id) DO UPDATE SET user_role = excluded.user_role, is_super_admin = excluded.is_super_admin;
SELECT pg_temp.eq((SELECT user_role || is_super_admin FROM profiles WHERE id = :mal), 'pcdfalse', 'autopromoção por upsert');
SELECT pg_temp.eq((SELECT count(*) FROM profiles), 1::bigint, 'perfil alheio visível');
SELECT pg_temp.denied($$INSERT INTO nc_private.platform_admins VALUES ('00000000-0000-0000-0000-00000000000b')$$, 'entrar na lista de administradores');
SELECT pg_temp.denied($$INSERT INTO audit_events (actor_user_id, action, entity_type) VALUES ('00000000-0000-0000-0000-00000000000a','X','x')$$, 'auditoria em nome de outro');
SELECT pg_temp.denied($$INSERT INTO audit_events (actor_user_id, action, entity_type) VALUES (NULL,'X','x')$$, 'auditoria sem autor');
RESET ROLE;

INSERT INTO nc_private.platform_admins (user_id) VALUES (:adm);
SET ROLE authenticated;
SELECT pg_temp.login(:adm);
SELECT pg_temp.eq((SELECT user_role || is_super_admin FROM profiles WHERE id = :adm), 'superadmintrue', 'administrador cadastrado');
SELECT pg_temp.eq((SELECT count(*) FROM profiles), 3::bigint, 'administrador lê perfis');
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
