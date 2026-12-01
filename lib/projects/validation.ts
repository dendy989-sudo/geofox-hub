import { RequestError, textValue, validUuid } from "@/lib/security/http";
import { PROJECT_FILE_MAX_BYTES, PROJECT_FILE_TYPES, PROJECT_STATUSES, type PortalContext } from "./types";

export function projectId(value: unknown): string {
  if (!validUuid(value)) throw new RequestError(400, "INVALID_ID", "Choose a valid project or client record.");
  return value.toLowerCase();
}

export function projectText(value: unknown, max: number, required = false): string {
  const text = textValue(value, max, required);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) throw new RequestError(400, "INVALID_INPUT", "Remove unsupported characters and try again.");
  return text;
}

export function projectEmail(value: unknown): string {
  const email = projectText(value, 254, true).toLowerCase();
  if (!/^[^\s@<>(),;:\\"]+@[^\s@<>(),;:\\"]+\.[^\s@<>(),;:\\"]+$/.test(email)) throw new RequestError(400, "INVALID_EMAIL", "Enter a valid email address.");
  return email;
}

export function projectBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") throw new RequestError(400, "INVALID_INPUT", "Choose the requested setting.");
  return value;
}

export function projectChoice<T extends string>(value: unknown, choices: readonly T[]): T {
  if (typeof value !== "string" || !choices.includes(value as T)) throw new RequestError(400, "INVALID_INPUT", "Choose one of the available options.");
  return value as T;
}

export function projectDate(value: unknown): string | null {
  if (value === "" || value === null || value === undefined) return null;
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) throw new RequestError(400, "INVALID_DATE", "Choose a valid due date.");
  const parsed = new Date(`${value}T12:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw new RequestError(400, "INVALID_DATE", "Choose a valid due date.");
  return value;
}

export function requireProjectOwner(context: PortalContext) {
  if (!context.isOwner) throw new RequestError(403, "OWNER_REQUIRED", "Only the Geofox owner can manage clients and account access.");
}

export function requireProjectsAccess(context: PortalContext) {
  if (!context.projectsAccess) throw new RequestError(403, "PROJECTS_ACCESS_REQUIRED", "Projects will appear when Geofox approves your access.");
}

export function requireClientAccess(context: PortalContext, clientId: string) {
  requireProjectsAccess(context);
  if (!context.isOwner && !context.clientIds.includes(clientId)) throw new RequestError(404, "PROJECT_NOT_FOUND", "This project is not available to your account.");
}

export function validatedProjectStatus(context: PortalContext, value: unknown) {
  const status = projectChoice(value, PROJECT_STATUSES);
  if (!context.isOwner && !["awaiting_review", "changes_requested"].includes(status)) throw new RequestError(403, "STATUS_NOT_ALLOWED", "You can request a review or ask for changes. Geofox manages the project schedule and completion.");
  return status;
}

export function validateProjectUpload(context: PortalContext, input: Record<string, unknown>) {
  const name = projectText(input.name, 200, true).replace(/[\\/\r\n]/g, "_");
  const contentType = projectChoice(input.contentType, PROJECT_FILE_TYPES);
  if (!Number.isSafeInteger(input.size) || Number(input.size) < 1 || Number(input.size) > PROJECT_FILE_MAX_BYTES) throw new RequestError(400, "INVALID_FILE_SIZE", "Choose a file between 1 byte and 50 MB.");
  const internal = input.internal === undefined ? false : projectBoolean(input.internal);
  const kind = projectChoice(input.kind ?? "file", ["file", "deliverable"] as const);
  if (!context.isOwner && (internal || kind === "deliverable")) throw new RequestError(403, "FILE_TYPE_NOT_ALLOWED", "Clients can add shared project files. Geofox publishes deliverables and internal files.");
  return { name, contentType, size: Number(input.size), internal, kind };
}
