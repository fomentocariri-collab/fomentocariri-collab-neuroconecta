import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { accessRole, canAccess, homeModule, localRole, MODULES, normalizeRole, ROLE_INFO, type AccessRole } from "../src/lib/access";
import type { UserProfile } from "../src/types";

const roles = Object.keys(ROLE_INFO) as AccessRole[];
const who = (moduleId: string) => roles.filter((r) => canAccess(r, moduleId)).sort();

test("prontuário e administração só para quem deve", () => {
  assert.deepEqual(who("psicologia"), ["psicologo", "superadmin"]);
  assert.deepEqual(who("musicoterapia_clinica"), ["profissional_apoio", "psicologo", "superadmin"]);
  assert.deepEqual(who("acessos"), ["admin", "superadmin"]);
  assert.deepEqual(who("supabase"), ["superadmin"]);
  assert.deepEqual(who("scripts"), ["superadmin"]);
});

test("módulo fixo ignora configuração; os outros obedecem", () => {
  assert.equal(canAccess("visitante", "psicologia", { "visitante:psicologia": true }), false);
  assert.equal(canAccess("pcd", "jogos", { "pcd:jogos": false }), false);
  assert.equal(canAccess("cuidador_familiar", "jogos", { "pcd:jogos": false }), true);
});

test("visitante não chega a registros de saúde", () => {
  for (const id of ["humor", "agenda", "testes", "relatorio", "chat", "cuidador"]) assert.equal(canAccess("visitante", id), false, id);
});

test("todo perfil começa numa tela que pode abrir", () => {
  for (const r of roles) assert.ok(canAccess(r, homeModule(r)), r);
  assert.notEqual(homeModule("pcd", { "pcd:chat": false }), "chat");
});

test("perfil desconhecido ou superadmin sem confirmação vira visitante", () => {
  assert.equal(normalizeRole("qualquer"), "visitante");
  assert.equal(normalizeRole("toString"), "visitante");
  assert.equal(normalizeRole("educador_aee"), "cuidador_educador");
  assert.equal(accessRole({ userRole: "superadmin" } as UserProfile, false), "visitante");
});

test("menu, títulos e tabela têm os mesmos módulos", () => {
  const sidebar = readFileSync("src/components/Sidebar.tsx", "utf-8");
  const inMenu = [...sidebar.matchAll(/^ {8}id: "(\w+)"/gm)].map((m) => m[1]).sort();
  const listed = MODULES.map((m) => m.id).filter((id) => id !== "psicologia" && id !== "musicoterapia_clinica").sort();
  assert.deepEqual(inMenu, listed);
});

test("na conta só do aparelho, o perfil se escolhe uma vez e só entre os livres", () => {
  assert.equal(localRole("visitante", "cuidador"), "cuidador");
  assert.equal(localRole("visitante", "psicologo"), "visitante");
  assert.equal(localRole("pcd", "cuidador_familiar"), "pcd");
  assert.equal(localRole("pcd", "visitante"), "pcd");
  assert.equal(localRole("pcd", undefined), "pcd");
  assert.equal(localRole("admin", "admin"), "visitante");
});
