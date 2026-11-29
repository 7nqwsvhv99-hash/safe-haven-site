import Link from "next/link";
import { AlertTriangle, Pill } from "lucide-react";
import { airtableList, asStrings, asText, requirePortalRole, TABLES } from "@/lib/portal";

function dateTime(value: string) {
  if (!value) return "Time not set";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" }).format(date);
}

export default async function CareNotifications() {
  const current = await requirePortalRole("Staff");
  const [animals, alerts, schedules, staffShifts] = await Promise.all([
    airtableList(TABLES.animals, ["Pet Name"]),
    airtableList(TABLES.dailyCare, ["Animal", "Alert Level", "Alert Status"]),
    airtableList(TABLES.medicationSchedules, ["Animal", "Medication / Product", "Dose", "Route", "Next Dose Due", "Schedule Type", "Status"]),
    airtableList(TABLES.staffSchedule, ["Staff Email", "Start", "End", "Status"]),
  ]);
  const animalNames = new Map(animals.map((animal) => [animal.id, asText(animal.fields["Pet Name"]) || "Animal"]));
  const openAlerts = alerts.filter((record) => ["Monitor", "Needs Attention", "Urgent"].includes(asText(record.fields["Alert Level"])) && asText(record.fields["Alert Status"]) !== "Resolved");
  const now = Date.now();
  const managementOrMedical = current.isAdministrator || current.roles.some((role) => ["Medical", "Shelter Manager", "Executive Director"].includes(role));
  const isOnShiftNow = staffShifts.some((record) => {
    const start = Date.parse(asText(record.fields.Start));
    const end = Date.parse(asText(record.fields.End));
    return asText(record.fields["Staff Email"]).trim().toLowerCase() === current.email.toLowerCase() &&
      asText(record.fields.Status) !== "Cancelled" && Number.isFinite(start) && Number.isFinite(end) && start <= now && now <= end;
  });
  const dueSchedules = schedules.filter((record) => asText(record.fields.Status) === "Active" && asText(record.fields["Schedule Type"]) === "Scheduled" && asText(record.fields["Next Dose Due"]) && new Date(asText(record.fields["Next Dose Due"])).getTime() <= now && (managementOrMedical || isOnShiftNow));
  if (!openAlerts.length && !dueSchedules.length) return null;
  return <section className="mb-6 space-y-3" aria-label="Care notifications">
    {openAlerts.length > 0 && <Link href="/portal/staff/care-alerts" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-300 bg-orange-50 p-4 text-orange-950 shadow-sm hover:bg-orange-100" role="status"><span className="flex items-center gap-3"><AlertTriangle className="h-5 w-5 shrink-0" /><span><strong>{openAlerts.length} open care {openAlerts.length === 1 ? "alert" : "alerts"}</strong><span className="block text-sm">Review alert level, assignment, acknowledgment, and follow-up status.</span></span></span><span className="font-semibold">Review alerts →</span></Link>}
    {dueSchedules.length > 0 && <div className="rounded-2xl border border-orange-300 bg-orange-50 p-4 text-orange-950 shadow-sm"><div className="mb-3 flex items-center gap-3"><Pill className="h-5 w-5" /><div><strong>{dueSchedules.length} medication {dueSchedules.length === 1 ? "dose is" : "doses are"} due</strong><p className="text-sm">{managementOrMedical ? "Review due doses and open the animal profile to record each administration." : "These reminders are assigned to your currently scheduled shift."}</p></div></div><div className="space-y-2">{dueSchedules.slice(0, 5).map((schedule) => { const animalId = asStrings(schedule.fields.Animal)[0]; return <Link key={schedule.id} href={`/portal/staff/animals/${animalId}#medication`} className="flex flex-wrap justify-between gap-2 rounded-xl bg-white/80 px-3 py-2 text-sm hover:bg-white"><span><strong>{animalNames.get(animalId) || "Animal"}</strong> · {asText(schedule.fields["Medication / Product"])} · {asText(schedule.fields.Dose)} {asText(schedule.fields.Route)}</span><span>{dateTime(asText(schedule.fields["Next Dose Due"]))}</span></Link>; })}</div></div>}
  </section>;
}
