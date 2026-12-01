import type { IconName } from "@/components/admin/icons";

/** Shared DTOs for the authenticated Geofox Projects workspace. */
export const PROJECT_STATUSES = ["planned", "in_progress", "awaiting_review", "changes_requested", "completed", "on_hold"] as const;
export type ProjectStatus = typeof PROJECT_STATUSES[number];
export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = { planned: "Planned", in_progress: "In progress", awaiting_review: "Ready for review", changes_requested: "Changes requested", completed: "Completed", on_hold: "On hold" };
export const PROJECT_FILE_MAX_BYTES = 52_428_800;
export const PROJECT_FILE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/quicktime", "video/webm", "application/pdf", "application/zip", "application/x-zip-compressed", "text/plain", "text/csv", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation"] as const;
export type ProjectFileKind = "file" | "deliverable";
export type ProjectReviewStatus = "pending" | "approved" | "changes_requested";
export type InquiryStatus = "open" | "in_progress" | "waiting_customer" | "resolved" | "closed";

export interface PortalContext {
  user: { id: string; email: string; displayName: string };
  isOwner: boolean;
  isStaff: boolean;
  apps: { slug: string; name: string; description: string; href: string; icon: IconName }[];
  projectsAccess: boolean;
  clientIds: string[];
}
export interface ProjectClient {
  id: string; name: string; company: string; email: string;
  status: "active" | "archived";
  /** Only owner responses may include internal notes. */
  internalNotes?: string;
  createdAt: string; updatedAt: string;
}
export interface ProjectSummary {
  id: string; clientId: string; clientName: string; title: string; description: string;
  status: ProjectStatus; dueDate: string | null; archived: boolean;
  createdAt: string; updatedAt: string; unreadCount: number;
  sourceTicketId?: string | null;
}
export interface ProjectMessage {
  id: string; projectId: string; authorId: string | null; authorName: string;
  body: string; internal: boolean; createdAt: string;
}
export interface ProjectFile {
  id: string; projectId: string; uploaderId: string | null; name: string;
  contentType: string; size: number; internal: boolean; kind: ProjectFileKind;
  reviewStatus: ProjectReviewStatus; reviewNote: string; reviewedBy: string | null;
  createdAt: string; reviewedAt?: string | null;
}
export interface ProjectActivity {
  id: string; projectId: string; actorId: string | null; type: string;
  summary: string; internal: boolean; createdAt: string;
}
export interface ProjectInquiry {
  id: string; subject: string; email: string; status: InquiryStatus; body: string;
  createdAt: string; updatedAt: string; projectId: string | null; clientId: string | null;
}
export interface PortalAccount {
  userId: string; email: string; displayName: string; emailConfirmed: boolean;
  projectsAccess: boolean; clientIds: string[]; createdAt: string; lastSeenAt: string | null;
}
export interface ClientInvite {
  id: string; clientId: string; email: string; active: boolean;
  claimedBy: string | null; createdAt: string;
}
export interface ProjectBootstrap {
  context: PortalContext; projects: ProjectSummary[]; clients: ProjectClient[];
  inquiries: ProjectInquiry[]; accounts: PortalAccount[]; invites: ClientInvite[];
  members: { clientId: string; userId: string; active: boolean }[];
}
export interface ProjectDetail {
  project: ProjectSummary; messages: ProjectMessage[]; files: ProjectFile[]; activity: ProjectActivity[];
  olderMessagesCursor?: string | null;
}
export interface ProjectUpload {
  id: string; path: string; token: string; signedUrl: string;
}
