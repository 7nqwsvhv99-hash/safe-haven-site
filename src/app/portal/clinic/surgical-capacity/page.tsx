import Link from "next/link";
import { requirePortalRole, getSurgicalPlannerVetTimes, getUpcomingSurgicalPlannerDates } from "@/lib/portal";
import { notFound } from "next/navigation";
import { SurgicalCapacityPlanner } from "./surgical-capacity-planner";

export const dynamic = "force-dynamic";
export default async function PlannerPage() {
  const context = await requirePortalRole("Clinic Team");
  const canSchedule = context.roles.some((role) => ["Clinic Scheduler", "Staff", "Volunteer Coordinator", "Shelter Manager", "Executive Director"].includes(role));
  if (!context.isAdministrator && !canSchedule) notFound();
  const [vetTimes, clinicDates] = await Promise.all([getSurgicalPlannerVetTimes(), getUpcomingSurgicalPlannerDates()]);
  return <main className="mx-auto max-w-5xl px-4 py-8 md:px-8">
    <Link href="/portal/clinic" className="text-sm font-semibold text-primary hover:underline">← Clinic Team Portal</Link>
    <div className="mt-5"><SurgicalCapacityPlanner vetTimes={vetTimes} clinicDates={clinicDates} /></div>
  </main>;
}
