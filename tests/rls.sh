#!/usr/bin/env bash
# Testa as migrações num Postgres temporário. Uso: tests/rls.sh
# Requer initdb/pg_ctl (PGBIN aponta para eles, se não estiverem no PATH).
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN=${PGBIN:-$(dirname "$(command -v initdb || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}
D=$(mktemp -d); chmod 755 "$D"
RUN=(); if [ "$(id -u)" = 0 ]; then chown postgres "$D"; RUN=(runuser -u postgres --); fi
trap '"${RUN[@]}" "$PGBIN/pg_ctl" -D "$D/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
"${RUN[@]}" "$PGBIN/initdb" -D "$D/db" -U postgres -A trust >/dev/null
"${RUN[@]}" "$PGBIN/pg_ctl" -D "$D/db" -o "-k $D -c listen_addresses='' -c fsync=off" -l "$D/log" -w start >/dev/null
sql() { psql -qAt -v ON_ERROR_STOP=1 -h "$D" -U postgres "$@"; }

npx tsx -e '
  const fs = require("fs");
  const base = fs.readFileSync("src/lib/supabase.ts", "utf-8").split("const BASE_SQL_SCHEMA = `")[1].split("`;")[0];
  fs.writeFileSync(process.argv[1], base);' "$D/embutido.sql"
MIG="supabase/migrations/20261228120000_seguranca.sql supabase/migrations/20261228160000_registros_servidor.sql supabase/migrations/20261228170000_permissoes_api.sql supabase/migrations/20261228190000_perfis_de_acesso.sql"

# O esquema embutido no app não tem musicoterapia.
MT="supabase/migrations/20261228210000_musicoterapia.sql"
# Sempre por último: as anteriores recriam regras que esta completa.
LAST="supabase/migrations/20261228230000_consentimento_menores.sql"
# Independe da ordem: continua valendo quando as anteriores são rodadas de novo.
CHOSEN="supabase/migrations/20261229010000_perfil_escolhido_uma_vez.sql"
# Completa funções do consentimento: roda depois dele.
REFUSAL="supabase/migrations/20261229020000_recusa_por_idade.sql"

# Colunas de Rotina e Agenda e regra do Planejador: também por último.
PLAN="supabase/migrations/20261229040000_colunas_e_planejador.sql"

# Registros pessoais: tabela nova, depois de todas.
RECORDS="supabase/migrations/20261229060000_registros_pessoais.sql"

for set in "$D/embutido.sql" "supabase_schema_nca1.sql supabase_schema_nc_hotfix04b2.sql supabase_schema_ncmt1.sql"; do
  sql -c 'drop database if exists t' -c 'create database t' 2>/dev/null
  sql -d t -f tests/rls_supabase_stub.sql
  extra=; [ "$set" = "$D/embutido.sql" ] || extra=$MT
  for f in $set $MIG $extra $LAST $CHOSEN $CHOSEN $REFUSAL $MIG $extra $LAST $REFUSAL $REFUSAL $PLAN $PLAN $RECORDS $RECORDS; do PGOPTIONS='-c client_min_messages=warning' sql -d t -f "$f" >/dev/null; done
  sql -d t -f tests/rls_test.sql
  echo "ok: $(for f in $set; do basename "$f"; done | tr '\n' ' ')+ migrações"
done
