import type { Actor } from "./auth";
import type { Env } from "./env";
import { HttpError, json, parse, readJson } from "./http";
import * as schema from "./lote1Schemas";
import {
  DiaryEntriesService,
  FunctionalPlanService,
  PeiService,
  SchoolChannelsService,
  SchoolFamilyCommService,
  SensoryRecordsService,
  ShareGrantsService,
  type Context,
} from "./lote1Service";
import type { RecordStore } from "./records";

type Handler = (ctx: Context, request: Request, param: string) => Promise<Response>;

/** ?subjectId=..., ou a própria pessoa. */
const querySubject = (request: Request, actor: Actor): string =>
  new URL(request.url).searchParams.get("subjectId") || actor.email || actor.id;

const ROUTES: [method: string, path: RegExp, handler: Handler][] = [
  ["GET", /^\/api\/share-grants$/, async (ctx, req) =>
    json({ grants: await ShareGrantsService.list(ctx, querySubject(req, ctx.actor)) })],
  ["POST", /^\/api\/share-grants$/, async (ctx, req) =>
    json({ grant: await ShareGrantsService.create(ctx, parse(schema.shareGrantBody, await readJson(req))) }, 201)],
  ["PATCH", /^\/api\/share-grants\/([^/]+)\/revoke$/, async (ctx, _req, id) => {
    const grant = await ShareGrantsService.revoke(ctx, id);
    if (!grant) throw new HttpError(404, "Concessão não encontrada.");
    return json({ grant, message: "Concessão revogada com sucesso." });
  }],

  ["GET", /^\/api\/shared-with-me$/, async (ctx) => json({ grants: await ShareGrantsService.received(ctx) })],

  ["GET", /^\/api\/school-channels$/, async (ctx) => json({ channels: await SchoolChannelsService.list(ctx) })],
  ["POST", /^\/api\/school-channels$/, async (ctx, req) =>
    json({ channel: await SchoolChannelsService.create(ctx, parse(schema.channelBody, await readJson(req))) }, 201)],
  ["PATCH", /^\/api\/school-channels\/([^/]+)\/read$/, async (ctx, _req, id) => {
    await SchoolChannelsService.markRead(ctx, id);
    return json({ success: true });
  }],

  ["GET", /^\/api\/diary\/entries$/, async (ctx, req) =>
    json(await DiaryEntriesService.list(ctx, querySubject(req, ctx.actor)))],
  ["POST", /^\/api\/diary\/entries$/, async (ctx, req) =>
    json({ entry: await DiaryEntriesService.create(ctx, parse(schema.diaryBody, await readJson(req))) }, 201)],
  ["DELETE", /^\/api\/diary\/entries\/([^/]+)$/, async (ctx, _req, id) => {
    if (!(await DiaryEntriesService.delete(ctx, id))) throw new HttpError(404, "Registro não encontrado.");
    return json({ success: true, message: "Registro removido com sucesso." });
  }],

  ["GET", /^\/api\/sensory\/records$/, async (ctx, req) =>
    json({ records: await SensoryRecordsService.list(ctx, querySubject(req, ctx.actor)) })],
  ["POST", /^\/api\/sensory\/records$/, async (ctx, req) =>
    json({ record: await SensoryRecordsService.create(ctx, parse(schema.sensoryBody, await readJson(req))) }, 201)],

  ["GET", /^\/api\/functional-plan\/([^/]+)$/, async (ctx, _req, subjectId) =>
    json({ plan: await FunctionalPlanService.get(ctx, subjectId) })],
  ["PUT", /^\/api\/functional-plan\/([^/]+)$/, async (ctx, req, subjectId) => {
    const plan = parse(schema.functionalPlanBody, await readJson(req));
    if (plan.subjectId !== subjectId) {
      throw new HttpError(400, "Identificador subjectId inconsistente no corpo da requisição.");
    }
    return json({ plan: await FunctionalPlanService.update(ctx, plan) });
  }],

  ["GET", /^\/api\/pei\/versions\/([^/]+)$/, async (ctx, _req, subjectId) =>
    json({ versions: await PeiService.list(ctx, subjectId) })],
  ["POST", /^\/api\/pei\/versions$/, async (ctx, req) =>
    json({ version: await PeiService.createVersion(ctx, parse(schema.peiBody, await readJson(req))) }, 201)],

  ["GET", /^\/api\/school-family-comm\/([^/]+)$/, async (ctx, _req, subjectId) =>
    json({ messages: await SchoolFamilyCommService.list(ctx, subjectId) })],
  ["POST", /^\/api\/school-family-comm$/, async (ctx, req) =>
    json({ message: await SchoolFamilyCommService.create(ctx, parse(schema.schoolFamilyBody, await readJson(req))) }, 201)],
  ["PATCH", /^\/api\/school-family-comm\/([^/]+)\/read$/, async (ctx, _req, id) => {
    if (!(await SchoolFamilyCommService.markRead(ctx, id))) throw new HttpError(404, "Mensagem não encontrada.");
    return json({ success: true });
  }],
];

function decode(param: string): string {
  try {
    return decodeURIComponent(param);
  } catch {
    throw new HttpError(400, "Endereço inválido.");
  }
}

/** Só recebe pedidos já autenticados. Devolve null se a rota não é daqui. */
export async function handleLote1(
  request: Request,
  env: Env,
  actor: Actor,
  openStore: (env: Env) => RecordStore
): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  for (const [method, path, handler] of ROUTES) {
    const match = method === request.method && path.exec(pathname);
    if (match) return handler({ actor, store: openStore(env) }, request, decode(match[1] ?? ""));
  }
  return null;
}
