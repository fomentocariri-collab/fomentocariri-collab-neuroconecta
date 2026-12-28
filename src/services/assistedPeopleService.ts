import { supabase } from "../lib/supabase";
import { auditService } from "./auditService";
import type { AssistedUserSummary } from "../types";

export interface CreateAssistedPersonParams {
  displayName: string;
  /** Obrigatória: sem ela o banco não sabe se a pessoa precisa da autorização do responsável. */
  birthDate: string;
  gradeLevel?: string;
  institutionName?: string;
  relationshipType: AssistedUserSummary["relationshipType"];
}

const RELATIONSHIPS = ["aluno", "aprendente", "paciente", "assistido"];

const toSummary = (person: any, relationship?: string): AssistedUserSummary => ({
  id: person.id,
  displayName: person.full_name,
  preferredName: person.preferred_name || person.full_name.split(" ")[0],
  birthDate: person.birth_date,
  gradeLevel: person.grade_level || undefined,
  institutionName: person.institution_name || undefined,
  relationshipType: (relationship && RELATIONSHIPS.includes(relationship) ? relationship : "assistido") as AssistedUserSummary["relationshipType"],
  supportLevel: "nao_especificado",
});

export const assistedPeopleService = {
  /** Pessoas que o banco deixa este profissional ver: as que cadastrou, as autorizadas pelo responsável e as vinculadas. */
  async getAssistedPeopleByProfessional(professionalUserId: string): Promise<AssistedUserSummary[]> {
    if (!professionalUserId) return [];

    const [people, links] = await Promise.all([
      supabase
        .from("assisted_people")
        .select("id, full_name, preferred_name, birth_date, grade_level, institution_name")
        .eq("status", "ACTIVE")
        // Cadastro antigo sem data de nascimento é só leitura no banco.
        .not("birth_date", "is", null)
        .order("full_name"),
      supabase
        .from("professional_assisted_links")
        .select("assisted_person_id, context_type")
        .eq("professional_user_id", professionalUserId),
    ]);
    const error = people.error || links.error;
    if (error) {
      console.error("[AssistedPeopleService] Erro ao buscar pessoas assistidas:", error);
      throw new Error(`Falha ao consultar pessoas assistidas: ${error.message}`);
    }

    const relationships = new Map((links.data ?? []).map((l) => [l.assisted_person_id, l.context_type]));
    return (people.data ?? []).map((p) => toSummary(p, relationships.get(p.id)));
  },

  /** Cadastra uma pessoa adulta e o vínculo. Menor de idade entra só pela autorização do responsável. */
  async createAndLinkAssistedPerson(professionalUserId: string, params: CreateAssistedPersonParams): Promise<AssistedUserSummary> {
    const name = params.displayName.trim();
    if (!name) throw new Error("Informe o nome completo.");

    const { data: person, error } = await supabase
      .from("assisted_people")
      .insert({
        full_name: name,
        preferred_name: name.split(" ")[0],
        birth_date: params.birthDate,
        grade_level: params.gradeLevel?.trim() || null,
        institution_name: params.institutionName?.trim() || null,
        created_by: professionalUserId,
      })
      .select()
      .single();

    if (error) {
      console.error("[AssistedPeopleService] Erro ao criar assisted_people:", error);
      // P0001 traz texto nosso, como o pedido de autorização para menores.
      if (error.code === "P0001") throw new Error(error.message);
      if (error.code === "42501") throw new Error("Seu perfil não pode cadastrar outras pessoas.");
      throw new Error("O servidor não confirmou o cadastro. Tente de novo.");
    }

    const { error: linkError } = await supabase.from("professional_assisted_links").insert({
      professional_user_id: professionalUserId,
      assisted_person_id: person.id,
      context_type: params.relationshipType,
      created_by: professionalUserId,
    });
    // Quem cadastrou já tem acesso; o vínculo só guarda se é aluno, aprendente ou paciente.
    if (linkError) console.warn("[AssistedPeopleService] Tipo de vínculo não gravado:", linkError);

    await auditService.log({
      actorUserId: professionalUserId,
      action: "ASSISTED_PERSON_CREATED",
      entityType: "assisted_people",
      entityId: person.id,
      afterData: { relationshipType: params.relationshipType },
      source: "assistedPeopleService.createAndLinkAssistedPerson",
    });

    return toSummary(person, params.relationshipType);
  },
};
