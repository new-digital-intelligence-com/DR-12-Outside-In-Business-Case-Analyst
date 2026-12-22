import type { Definition } from "../models/definition";
import type { FieldData } from "./fieldService";
export type Tool =
  | { kind: "formula"; data: Definition }
  | { kind: "field-service"; data: FieldData };
export type Workspace = {
  id: string;
  name: string;
  active: boolean;
  manage: boolean;
};
export type Access = { ndiAdmin: boolean; workspaces: Workspace[] };
export type Customer = { id: string; name: string; active: boolean };
export type Membership = {
  protected?: boolean;
  email: string;
  client: string;
  role: "ndi-admin" | "client-admin" | "client-user";
};
export type Listing = {
  id: string;
  client: string;
  title: string;
  version: number;
  published: boolean;
  updated: string;
};
export type Case = Listing & {
  tool: Tool;
  revision: number;
  token: string | null;
};
export type Dashboard = {
  workspace: Workspace;
  clients: Customer[];
  cases: Listing[];
  members: Membership[];
  tool: Tool | null;
  revision: number;
  current: Case | null;
  audit: { actor: string; action: string; target: string; at: string }[];
};
export const toolName = (tool: Tool) =>
  tool.kind === "formula" ? tool.data.name : "Field service business case";
export function starter(): Tool {
  return {
    kind: "formula",
    data: {
      name: "Service savings",
      description:
        "Compare annual delivery costs before and after a service change.",
      parameters: [
        {
          key: "volume",
          label: "Annual service volume",
          unit: "jobs",
          value: 1000,
        },
        {
          key: "current",
          label: "Current cost per job",
          unit: "EUR",
          value: 100,
        },
        {
          key: "proposed",
          label: "Proposed cost per job",
          unit: "EUR",
          value: 80,
        },
        {
          key: "setup",
          label: "Transition investment",
          unit: "EUR",
          value: 5000,
        },
      ],
      outputs: [
        {
          key: "savings",
          label: "Annual savings",
          unit: "EUR",
          formula: "volume * (current - proposed)",
        },
        {
          key: "net",
          label: "First-year net benefit",
          unit: "EUR",
          formula: "savings - setup",
        },
      ],
    },
  };
}
export function linkMessage(title: string, url: string) {
  return {
    subject: "Business case for review — " + title,
    body:
      "Hello,\n\nPlease review “" +
      title +
      "” using the link below. Sign in with the email address that received this message.\n\n" +
      url +
      "\n\nThank you.",
  };
}
