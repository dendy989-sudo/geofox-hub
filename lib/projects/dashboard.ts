import "server-only";
import type { PortalContext } from "@/lib/projects/types";
import { projectBootstrap } from "@/lib/projects/server";
import { requireFinanceContext, loadFinanceData } from "@/lib/finance/server";
import { remainingAmount } from "@/lib/finance/calculations";
import { financeToday, shiftDate } from "@/lib/finance/reminders";
import { loadTaxData } from "@/lib/taxes/server";
import { getHubContext } from "@/lib/hub/server";
import { listTickets } from "@/lib/hub/data";
import { requireInkfoxOwner } from "@/lib/books/access";
import { loadInkfoxManifest } from "@/lib/books/storage";

type Notice = { title: string; detail: string; href: string; urgent?: boolean };
type Summary = { name: string; href: string; value: string; label: string; notices: Notice[]; unavailable?: boolean };
const money = (cents: number) => new Intl.NumberFormat("en-US", {style:"currency",currency:"USD"}).format(cents/100);

export async function dashboardSummaries(context: PortalContext): Promise<Summary[]> {
  const jobs: Promise<Summary>[] = [];
  const today = financeToday();
  const through = shiftDate(today, 7);
  function add(name: string, href: string, load: () => Promise<Omit<Summary,"name"|"href">>) {
    jobs.push(load().then(data => ({name,href,...data})).catch(() => ({name,href,value:"—",label:"Data unavailable",notices:[],unavailable:true})));
  }
  const has = (slug: string) => context.apps.some(app => app.slug === slug);
  if (has("projects") && context.projectsAccess) add("Projects","/projects",async () => {
    const data = await projectBootstrap(context);
    const active = data.projects.filter(p => !p.archived && p.status !== "completed");
    const notices: Notice[] = [];
    const inquiries = data.inquiries.filter(i => i.status === "open");
    if (context.isOwner && inquiries.length) notices.push({title: inquiries.length+" new/open inquiries",detail:"Review incoming project requests",href:"/projects"});
    for (const p of data.projects.filter(p => !p.archived && p.unreadCount > 0)) notices.push({title:p.title,detail:p.unreadCount+" unread project updates",href:"/projects"});
    for (const p of active.filter(p => p.status === "awaiting_review" || p.status === "changes_requested")) notices.push({title:p.title,detail:p.status === "awaiting_review" ? "Ready for review" : "Changes requested",href:"/projects"});
    for (const p of active.filter(p => p.dueDate && p.dueDate <= through)) notices.push({title:p.title,detail:"Project due "+p.dueDate,href:"/projects",urgent:!!p.dueDate && p.dueDate < today});
    return {value:String(active.length),label:"Active projects",notices};
  });
  if (has("company")) add("Company","/admin",async () => {
    const staff = await getHubContext();
    if (staff.user.id !== context.user.id) throw new Error("Session mismatch");
    const tickets = await listTickets(staff,null,{status:"open",limit:5});
    return {value:String(tickets.total),label:"Open support tickets",notices:tickets.total ? [{title:tickets.total+" open support tickets",detail:"Review the company support queue",href:"/admin"}] : []};
  });
  if (has("personal") && context.isOwner) {
    add("Finance","/finance",async () => {
      const owner = await requireFinanceContext();
      if (owner.user.id !== context.user.id) throw new Error("Session mismatch");
      const data = await loadFinanceData(owner,today.slice(0,7));
      const bills = data.entries.filter(e => e.user_id === context.user.id && e.kind === "bill" && e.status === "active" && !e.archived_at && e.scheduled_date <= through && remainingAmount(e,data.payments)>0).sort((a,b)=>a.scheduled_date.localeCompare(b.scheduled_date));
      return {value:money(bills.reduce((sum,e)=>sum+remainingAmount(e,data.payments),0)),label:"Unpaid bills through next 7 days",notices:bills.filter(e=>!e.reminder_snoozed_until || e.reminder_snoozed_until<=today).map(e=>({title:e.title,detail:money(remainingAmount(e,data.payments))+" · planned "+e.scheduled_date,href:"/finance",urgent:e.original_due_date<today}))};
    });
    add("Taxes","/taxes",async () => {
      const owner = await requireFinanceContext();
      if (owner.user.id !== context.user.id) throw new Error("Session mismatch");
      const year = Number(today.slice(0,4));
      const data = await loadTaxData(owner,year);
      const pending = data.records.filter(r=>!r.archived && r.kind==="transaction" && r.tax_year===year && r.data.review_status==="needs_review").length;
      return {value:String(pending),label:year+" transactions to review",notices:pending ? [{title:pending+" tax transactions need review",detail:"Review classifications in Taxes",href:"/taxes"}]:[]};
    });
  }
  if (has("inkfox") && context.isOwner) add("Inkfox","/hub/books",async () => {
    const owner = await requireInkfoxOwner();
    if (owner.user.id !== context.user.id) throw new Error("Session mismatch");
    const manifest = await loadInkfoxManifest(owner);
    return {value:String(manifest.bookIds.length),label:"Books in your library",notices:[]};
  });
  return Promise.all(jobs);
}
