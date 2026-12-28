# Publicar o NeuroConecta no Cloudflare

## 1. Supabase

1. No [painel](https://supabase.com/dashboard), restaure o projeto ou crie um novo.
2. No **SQL Editor**, rode os arquivos nesta ordem. Os três primeiros só em projeto novo:
   1. `supabase_schema_nca1.sql`
   2. `supabase_schema_nc_hotfix04b2.sql`
   3. `supabase_schema_ncmt1.sql`
   4. `supabase/migrations/20261228120000_seguranca.sql`
   5. `supabase/migrations/20261228160000_registros_servidor.sql`
   6. `supabase/migrations/20261228170000_permissoes_api.sql`
   7. `supabase/migrations/20261228190000_perfis_de_acesso.sql` (rode antes de publicar a versão do app que a usa)
   8. `supabase/migrations/20261228210000_musicoterapia.sql` (idem)
   9. `supabase/migrations/20261228230000_consentimento_menores.sql`. Depois dos anteriores: se rodar de novo qualquer um deles,
      rode este outra vez. Publique o app logo depois, porque as contas ficam fechadas até a pessoa informar a data de nascimento.
   10. `supabase/migrations/20261229010000_perfil_escolhido_uma_vez.sql`. Não precisa ser repetido.
   11. `supabase/migrations/20261229020000_recusa_por_idade.sql`. Se rodar o item 9 de novo, rode este outra vez.
   12. `supabase/migrations/20261229040000_colunas_e_planejador.sql`. Rode antes de publicar a versão do app que a usa e outra vez se repetir os itens 1 a 3.
   13. `supabase/migrations/20261229060000_registros_pessoais.sql`. Rode antes de publicar a versão do app que a usa. Se rodar o item 9 de novo, rode este outra vez.
3. Em **Settings > API Keys**, separe a chave pública (publishable) e a secreta (secret).

## 2. Configuração pública

O `wrangler.jsonc` já aponta para o projeto `neuroconecta-br` (São Paulo). Se trocar de projeto ou de chave, altere no primeiro `vars`:

- `SUPABASE_URL`: `https://xxxx.supabase.co`, sem barra no fim.
- `SUPABASE_ANON_KEY`: a chave **pública**.

A chave secreta nunca entra neste arquivo nem no GitHub. Sem esses valores, o build de produção para com um aviso.

## 3. Cloudflare

1. Em [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages), **Create application > GitHub**, e escolha o repositório.
2. Nome do projeto: `neuroconecta` (precisa ser igual ao do `wrangler.jsonc`).
3. Build command: `npm run build:cloudflare`. Deploy command: `npx wrangler deploy`.
4. Depois do primeiro deploy, em **Settings > Variables and Secrets**, adicione como **Secret** (não como Texto: esse tipo fica visível no painel):
   - `SUPABASE_SERVICE_ROLE_KEY`: a chave secreta do Supabase.
   - `GEMINI_API_KEY`: opcional. Sem ela, o chat usa as respostas prontas.

A partir daí, cada envio ao branch `main` publica sozinho.

## 4. Login Google

No Supabase, em **Authentication > URL Configuration**, coloque o endereço do site em Site URL e
`https://ENDERECO-DO-SITE/auth/callback` em Redirect URLs. O provedor Google é ativado em **Authentication > Providers**.

O endereço da Vercel só redireciona para o site (`vercel.json`): lá não existe a API nem o retorno do login.
Se o endereço do site mudar, atualize também o `vercel.json`.

## 5. Consentimento para menores de 18 anos

O SQL cadastra os dois termos como minuta (`conta` e `atendimento`). Enquanto forem minutas, só o superadmin consegue testar
o cadastro de menores, com pessoas fictícias. Depois da revisão jurídica, cadastre em `public.consent_terms` uma versão nova
de cada termo, com `approved_at = now()`. O texto de uma versão não pode ser alterado: para mudar, cadastre outra.

Depois de uma recusa por idade, o mesmo e-mail não cria conta por 24 horas. Se uma pessoa adulta errou a data e não pode esperar,
rode `DELETE FROM nc_private.age_refusals;` no SQL Editor: isso libera todos os e-mails recusados.

## 6. Conferir

- `https://ENDERECO-DO-SITE/api/health` responde `"ok":true`, `"databaseKey":true` e `"aiKey":true`.
- Entre com uma conta de teste, salve um registro no diário e recarregue a página.

## Desenvolvimento

- `npm run dev`: site e API em http://localhost:3000, lendo o `.env`.
- `npm test`: testes da API. `npm run test:rls`: testes das regras do banco (precisa do PostgreSQL instalado).
- Os branches que não são o `main` geram previews sem banco. Para testar com login, preencha `previews.vars`
  com um projeto Supabase só de testes, nunca com o de produção.
