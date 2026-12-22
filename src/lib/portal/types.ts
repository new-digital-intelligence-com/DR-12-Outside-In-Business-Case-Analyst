import type { CompanyInput, FunctionAssumption, Parameters } from "../types";
import type { SoftwareParameters } from "../software";
import type { ModelSnapshot } from "../models/definition";

export type Role = "analyst" | "client";
export const ROLE_LABELS: Record<Role, string> = {
  analyst: "NDI Sales Analyst",
  client: "Client User",
};
export interface PortalUser {
  access?: import("../tenancy/types").Access;
  id: string;
  email: string;
  name: string;
  role: Role;
  active: boolean;
}
export interface AssessmentData {
  input: CompanyInput;
  assumptions: FunctionAssumption[];
  parameters: Parameters;
  software?: SoftwareParameters;
  customModel?: ModelSnapshot;
}
export interface SavedAssessment {
  id: string;
  data: AssessmentData;
  baseline: AssessmentData | null;
  clientId: string | null;
  clientName: string | null;
  logo: string | null;
  status: "draft" | "shared";
  version: number;
  createdBy: string;
  updatedBy: string;
  updatedAt: string;
  settingsVersion?: number;
}
export interface AssessmentSummary {
  id: string;
  companyName: string;
  clientName: string | null;
  status: "draft" | "shared";
  version: number;
  updatedAt: string;
}
