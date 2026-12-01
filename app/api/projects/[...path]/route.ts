import { apiError, json, readJson, RequestError, sameOrigin } from "@/lib/security/http";
import { addProjectMessage, approveClientEmail, completeProjectUpload, convertInquiry, downloadProjectFile, getPortalContext, inquiryDetail, prepareProjectUpload, projectBootstrap, projectDetail, readProject, removeProjectFile, reviewProjectFile, revokeClientEmail, saveClient, saveProject, setClientMember, setProjectAppAccess, updateInquiry } from "@/lib/projects/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Route = { params: Promise<{ path: string[] }> };

export async function GET(request: Request, route: Route) {
  try {
    const context = await getPortalContext();
    const path = (await route.params).path;
    if (path.length === 1 && path[0] === "bootstrap") return json(await projectBootstrap(context));
    if (path.length === 2 && path[0] === "projects") return json(await projectDetail(context, path[1], new URL(request.url).searchParams.get("before")));
    if (path.length === 2 && path[0] === "inquiries") return json(await inquiryDetail(context, path[1]));
    if (path.length === 2 && path[0] === "uploads") return json(await downloadProjectFile(context, path[1]));
    throw new RequestError(404, "NOT_FOUND", "This project endpoint does not exist.");
  } catch (error) { return apiError(error); }
}

async function mutate(request: Request, route: Route) {
  try {
    sameOrigin(request);
    const context = await getPortalContext();
    const path = (await route.params).path;
    const method = request.method;
    if (path.length === 2 && path[0] === "uploads" && method === "DELETE") return json(await removeProjectFile(context, path[1]));
    const input = await readJson(request, 40_000);
    if (path.length === 1 && path[0] === "clients" && method === "POST") return json(await saveClient(context, input), 201);
    if (path.length === 2 && path[0] === "clients" && method === "PATCH") return json(await saveClient(context, input, path[1]));
    if (path.length === 1 && path[0] === "projects" && method === "POST") return json(await saveProject(context, input), 201);
    if (path.length === 2 && path[0] === "projects" && method === "PATCH") return json(await saveProject(context, input, path[1]));
    if (path.length === 2 && path[0] === "inquiries" && method === "PATCH") return json(await updateInquiry(context, path[1], input));
    if (path.length === 3 && path[0] === "inquiries" && path[2] === "convert" && method === "POST") return json(await convertInquiry(context, path[1], input), 201);
    if (path.length === 3 && path[0] === "projects" && path[2] === "messages" && method === "POST") return json(await addProjectMessage(context, path[1], input), 201);
    if (path.length === 3 && path[0] === "projects" && path[2] === "read" && method === "POST") return json(await readProject(context, path[1]));
    if (path.length === 1 && path[0] === "uploads" && method === "POST") return json(await prepareProjectUpload(context, input), 201);
    if (path.length === 2 && path[0] === "uploads" && method === "PATCH") {
      if (input.action === "complete") return json(await completeProjectUpload(context, path[1]));
      if (input.action === "review") return json(await reviewProjectFile(context, path[1], input));
    }
    if (path.join("/") === "access/invites" && method === "POST") return json(await approveClientEmail(context, input), 201);
    if (path.length === 3 && path[0] === "access" && path[1] === "invites" && method === "PATCH") return json(await revokeClientEmail(context, path[2], input));
    if (path.join("/") === "access/members" && method === "POST") return json(await setClientMember(context, input));
    if (path.length === 3 && path[0] === "access" && path[1] === "accounts" && method === "PATCH") return json(await setProjectAppAccess(context, path[2], input));
    throw new RequestError(404, "NOT_FOUND", "This project action does not exist.");
  } catch (error) { return apiError(error); }
}

export const POST = mutate;
export const PATCH = mutate;
export const DELETE = mutate;
