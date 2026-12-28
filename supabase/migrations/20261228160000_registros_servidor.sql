-- ====================================================================
-- NEUROCONECTA — REGISTROS DO SERVIDOR
-- Substitui os arquivos data/storage/*.json: compartilhamentos, diário,
-- registros sensoriais, plano funcional, PEI e recados escola-família.
-- Rode depois de 20261228120000_seguranca.sql. Pode ser executada mais de uma vez.
--
-- Só o servidor (service_role) acessa estas tabelas, e é ele que decide quem
-- lê ou grava o quê. Pelo navegador não há acesso: RLS ligado e sem policies.
-- ====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.server_records (
  kind TEXT NOT NULL CHECK (kind IN ('share_grant', 'diary_entry', 'sensory_record',
    'functional_plan', 'pei_version', 'school_family_message')),
  id TEXT NOT NULL,
  -- E-mail em minúsculas ou id da conta de quem é o titular do dado.
  subject_id TEXT NOT NULL,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (kind, id)
);
CREATE INDEX IF NOT EXISTS server_records_subject ON public.server_records (kind, subject_id, created_at DESC);
-- Duas pessoas salvando o PEI ao mesmo tempo não podem gerar a mesma versão.
CREATE UNIQUE INDEX IF NOT EXISTS server_records_pei_version
  ON public.server_records (subject_id, (data->>'version')) WHERE kind = 'pei_version';

CREATE TABLE IF NOT EXISTS public.server_audit (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  resource TEXT NOT NULL,
  resource_id TEXT,
  subject_id TEXT NOT NULL,
  context TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS server_audit_subject ON public.server_audit (subject_id, occurred_at DESC);

ALTER TABLE public.server_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.server_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.server_records, public.server_audit FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.server_records TO service_role;
-- A auditoria só recebe acréscimos, nem o servidor altera ou apaga.
GRANT SELECT, INSERT ON public.server_audit TO service_role;

COMMIT;
