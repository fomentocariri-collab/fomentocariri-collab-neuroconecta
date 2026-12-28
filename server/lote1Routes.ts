import { Router, type Request, type Response } from "express";
import type { z } from "zod";
import { getActor } from "./auth";
import * as schema from "./lote1Schemas";
import {
  DiaryEntriesService,
  ForbiddenError,
  FunctionalPlanService,
  PeiService,
  SchoolFamilyCommService,
  SensoryRecordsService,
  ShareGrantsService,
} from "./lote1Service";

class BadRequestError extends Error {}

function parse<S extends z.ZodType>(s: S, body: unknown): z.output<S> {
  const result = s.safeParse(body);
  if (result.success) return result.data;
  const fields = [...new Set(result.error.issues.map((i) => i.path.join(".") || "corpo"))];
  throw new BadRequestError(`Dados inválidos: ${fields.join(", ")}.`);
}

function handle(fn: (req: Request, res: Response) => void) {
  return (req: Request, res: Response) => {
    try {
      fn(req, res);
    } catch (err) {
      if (err instanceof BadRequestError) {
        res.status(400).json({ error: err.message });
      } else if (err instanceof ForbiddenError) {
        res.status(403).json({ error: err.message });
      } else {
        console.error(`Erro em ${req.method} ${req.route?.path}:`, err);
        res.status(500).json({ error: "Não foi possível concluir. Nada foi salvo." });
      }
    }
  };
}

const querySubject = (req: Request): string | undefined =>
  typeof req.query.subjectId === "string" && req.query.subjectId ? req.query.subjectId : undefined;

/** Monte sempre depois de requireAuth(). */
export function lote1Router(): Router {
  const r = Router();

  r.get("/share-grants", handle((req, res) => {
    const actor = getActor(req);
    res.json({ grants: ShareGrantsService.list(querySubject(req) ?? actor.email ?? actor.id, actor) });
  }));
  r.post("/share-grants", handle((req, res) => {
    const grant = ShareGrantsService.create(parse(schema.shareGrantBody, req.body), getActor(req));
    res.status(201).json({ grant });
  }));
  r.patch("/share-grants/:id/revoke", handle((req, res) => {
    const grant = ShareGrantsService.revoke(req.params.id, getActor(req));
    if (!grant) return void res.status(404).json({ error: "Concessão não encontrada." });
    res.json({ grant, message: "Concessão revogada com sucesso." });
  }));

  r.get("/diary/entries", handle((req, res) => {
    const actor = getActor(req);
    res.json(DiaryEntriesService.list(querySubject(req) ?? actor.email ?? actor.id, actor));
  }));
  r.post("/diary/entries", handle((req, res) => {
    const entry = DiaryEntriesService.create(parse(schema.diaryBody, req.body), getActor(req));
    res.status(201).json({ entry });
  }));
  r.delete("/diary/entries/:id", handle((req, res) => {
    if (!DiaryEntriesService.delete(req.params.id, getActor(req))) {
      return void res.status(404).json({ error: "Registro não encontrado." });
    }
    res.json({ success: true, message: "Registro removido com sucesso." });
  }));

  r.get("/sensory/records", handle((req, res) => {
    const actor = getActor(req);
    res.json({ records: SensoryRecordsService.list(querySubject(req) ?? actor.email ?? actor.id, actor) });
  }));
  r.post("/sensory/records", handle((req, res) => {
    const record = SensoryRecordsService.create(parse(schema.sensoryBody, req.body), getActor(req));
    res.status(201).json({ record });
  }));

  r.get("/functional-plan/:subjectId", handle((req, res) => {
    res.json({ plan: FunctionalPlanService.get(req.params.subjectId, getActor(req)) });
  }));
  r.put("/functional-plan/:subjectId", handle((req, res) => {
    const plan = parse(schema.functionalPlanBody, req.body);
    if (plan.subjectId !== req.params.subjectId) {
      throw new BadRequestError("Identificador subjectId inconsistente no corpo da requisição.");
    }
    res.json({ plan: FunctionalPlanService.update(plan, getActor(req)) });
  }));

  r.get("/pei/versions/:subjectId", handle((req, res) => {
    res.json({ versions: PeiService.list(req.params.subjectId, getActor(req)) });
  }));
  r.post("/pei/versions", handle((req, res) => {
    res.status(201).json({ version: PeiService.createVersion(parse(schema.peiBody, req.body), getActor(req)) });
  }));

  r.get("/school-family-comm/:subjectId", handle((req, res) => {
    res.json({ messages: SchoolFamilyCommService.list(req.params.subjectId, getActor(req)) });
  }));
  r.post("/school-family-comm", handle((req, res) => {
    const message = SchoolFamilyCommService.create(parse(schema.schoolFamilyBody, req.body), getActor(req));
    res.status(201).json({ message });
  }));
  r.patch("/school-family-comm/:id/read", handle((req, res) => {
    if (!SchoolFamilyCommService.markRead(req.params.id, getActor(req))) {
      return void res.status(404).json({ error: "Mensagem não encontrada." });
    }
    res.json({ success: true });
  }));

  return r;
}
