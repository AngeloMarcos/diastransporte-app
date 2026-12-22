#!/usr/bin/env node
// Aplica db/migrations/*.sql em ordem, uma vez cada, registrando em
// public.schema_migrations. Use a connection string de MIGRATION (DDL).
//
//   DATABASE_URL_MIGRATION=postgres://... node db/migrate.mjs
//   node db/migrate.mjs --seed     (aplica também db/seed.sql)
//
// Banco vazio: um comando só cria tudo. 0002_roles.sql (role dias_app do
// runtime) é aplicado aqui na sua vez, com a senha tirada de
// DIAS_APP_PASSWORD ou, se faltar, da senha do usuário dias_app em
// DATABASE_URL. Banco existente: se a role dias_app já existe e já tem
// acesso ao schema public deste banco, 0002 é pulado sem gravar nada (não
// troca senha nem permissões). 0002 é o único arquivo que ainda tem
// BEGIN/COMMIT e "SET app.password TO :'app_password'" próprios, porque
// também pode ser aplicado à mão com psql; aqui esses trechos são
// trocados por set_config(...) dentro da transação.
// Os demais NÃO devem ter BEGIN/COMMIT
// no arquivo: a transação é aberta aqui (sql.begin), envolvendo tanto o
// DDL quanto o INSERT em schema_migrations. Achado revisando integridade
// de schema: antes, cada arquivo abria/fechava sua própria transação, então
// um crash entre o COMMIT do arquivo e o INSERT de bookkeeping (linha
// abaixo) deixava o schema já alterado mas schema_migrations sem registro
// — a próxima execução tentava reaplicar o arquivo inteiro, e statements
// não-idempotentes (ex.: ADD CONSTRAINT sem IF NOT EXISTS) quebravam com
// "already exists" até alguém arrumar a mão. Com os dois na mesma
// transação, ou os dois commitam juntos, ou nenhum dos dois.
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const aqui = dirname(fileURLToPath(import.meta.url));
const url = process.env.DATABASE_URL_MIGRATION ?? process.env.DATABASE_URL;
if (!url) {
  console.error("Defina DATABASE_URL_MIGRATION (ou DATABASE_URL).");
  process.exit(1);
}

const sql = postgres(url, { max: 1, onnotice: () => {} });

const ROLES = "0002_roles.sql";

// Senha da role dias_app: DIAS_APP_PASSWORD, senão a de DATABASE_URL quando
// o usuário dela é dias_app (é o caso do container do app na VPS).
function senhaDoApp() {
  const explicita = process.env.DIAS_APP_PASSWORD;
  if (explicita) return explicita;
  const runtime = process.env.DATABASE_URL;
  if (!runtime) return null;
  try {
    const u = new URL(runtime);
    if (decodeURIComponent(u.username) === "dias_app" && u.password) {
      return decodeURIComponent(u.password);
    }
  } catch {
    // URL inválida: trata como ausente.
  }
  return null;
}

async function aplicarRoles(conteudo) {
  const [estado] = await sql`
    SELECT
      EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dias_app') AS existe,
      EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dias_app')
        AND has_schema_privilege('dias_app', 'public', 'USAGE') AS pronta
  `;
  if (estado.pronta) {
    console.log(`= ${ROLES} (role dias_app já configurada neste banco)`);
    return;
  }
  const senha = senhaDoApp();
  if (!senha) {
    throw new Error(
      `${ROLES}: a role dias_app ${estado.existe ? "não tem acesso a este banco" : "não existe"}. ` +
        "Defina DIAS_APP_PASSWORD (ou DATABASE_URL com o usuário dias_app) e rode de novo.",
    );
  }
  const corpo = conteudo
    .replace(/^\s*--.*$/gm, "")
    .replace(/^\s*BEGIN;\s*$/m, "")
    .replace(/^\s*COMMIT;\s*$/m, "")
    .replace(/^\s*SET app\.password TO :'app_password';\s*$/m, "");
  if (corpo.includes(":'app_password'")) {
    throw new Error(`${ROLES}: formato inesperado, aplique com psql.`);
  }
  console.log(`→ ${ROLES}`);
  await sql.begin(async (tx) => {
    await tx`SELECT set_config('app.password', ${senha}, true)`;
    await tx.unsafe(corpo);
    await tx`INSERT INTO public.schema_migrations (nome) VALUES (${ROLES})`;
  });
}

try {
  await sql`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      nome text PRIMARY KEY,
      aplicada_em timestamptz NOT NULL DEFAULT now()
    )
  `;

  const aplicadas = new Set(
    (await sql`SELECT nome FROM public.schema_migrations`).map((r) => r.nome),
  );

  const arquivos = (await readdir(join(aqui, "migrations")))
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const arquivo of arquivos) {
    if (aplicadas.has(arquivo)) {
      console.log(`= ${arquivo} (já aplicada)`);
      continue;
    }
    const conteudo = await readFile(join(aqui, "migrations", arquivo), "utf8");
    if (arquivo === ROLES) {
      await aplicarRoles(conteudo);
      continue;
    }
    console.log(`→ ${arquivo}`);
    await sql.begin(async (tx) => {
      await tx.unsafe(conteudo);
      await tx`INSERT INTO public.schema_migrations (nome) VALUES (${arquivo})`;
    });
  }

  if (process.argv.includes("--seed")) {
    console.log("→ seed.sql");
    await sql.unsafe(await readFile(join(aqui, "seed.sql"), "utf8"));
  }

  console.log("Migrations concluídas.");
} catch (erro) {
  console.error("Falha na migration:", erro.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
