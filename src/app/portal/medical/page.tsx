import Link from "next/link";
import { revalidatePath } from "next/cache";
import { Activity, AlertCircle, ArrowLeft, ClipboardPlus, Pill, Stethoscope, TriangleAlert } from "lucide-react";
import {
  airtableCreate,
  airtableUploadAttachment,
  airtableUpdate,
  getMedicalPortalData,
  requirePortalRole,
  TABLES,
} from "@/lib/portal";
import { loadClinicDayMedicalNotes } from "@/lib/clinicday-medical-notes";
import { LabResultFields } from "@/components/portal/medical/lab-result-fields";

function formatDateTime(value: string) {
  if (!value) return "Date not recorded";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Chicago",
  }).format(new Date(value));
}

function MedicalRecordCard({ record }: { record: Awaited<ReturnType<typeof getMedicalPortalData>>["records"][number] }) {
  return (
    <article className="rounded-2xl border bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{record.animal?.name || "Animal not linked"}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {record.clinicalEventType || record.recordType || "Medical entry"} · {formatDateTime(record.dateTime)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">{record.clinicalStatus && <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{record.clinicalStatus}</span>}{record.needsVeterinarianReview && (
          <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            {record.veterinaryReviewStatus || "Pending Review"}
          </span>
        )}</div>
      </div>
      <div className="mt-4 space-y-2 text-sm leading-relaxed">
        {record.reason && <p><strong>Concern:</strong> {record.reason}</p>}
        {record.assessment && <p><strong>Assessment:</strong> {record.assessment}</p>}
        {record.treatment && <p><strong>Treatment:</strong> {record.treatment}</p>}
        {record.medication && <p><strong>Medication:</strong> {record.medication}{record.dose ? ` · ${record.dose}` : ""}</p>}
        {record.vaccine && <p><strong>Vaccine / preventative:</strong> {record.vaccine}</p>}
        {record.notes && <p><strong>Notes:</strong> {record.notes}</p>}
        {record.followUpDate && <p><strong>Follow-up:</strong> {record.followUpDate}</p>}
        {record.clinicFacility && <p><strong>Clinic / facility:</strong> {record.clinicFacility}</p>}
        {record.documents.map((file) => <a key={file.url} href={file.url} target="_blank" rel="noopener noreferrer" className="block font-semibold text-primary hover:underline">{file.filename}</a>)}
        {record.labResults.length > 0 && <div className="mt-4 overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2">Test / analyte</th><th className="px-3 py-2">Result</th><th className="px-3 py-2">Reference</th><th className="px-3 py-2">Flag</th></tr></thead>
            <tbody className="divide-y">{record.labResults.map((result) => <tr key={result.id}>
              <td className="px-3 py-2"><strong>{result.testPanel || "Lab"}</strong><span className="block text-muted-foreground">{result.analyte}</span></td>
              <td className="px-3 py-2">{result.resultValue}{result.unit ? ` ${result.unit}` : ""}</td>
              <td className="px-3 py-2">{result.referenceRange || ([result.referenceLow, result.referenceHigh].some((value) => value !== null) ? `${result.referenceLow ?? "—"}–${result.referenceHigh ?? "—"}${result.unit ? ` ${result.unit}` : ""}` : "—")}</td>
              <td className="px-3 py-2"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${["Low", "High", "Abnormal", "Critical"].includes(result.flag) ? "bg-orange-100 text-orange-900" : "bg-slate-100"}`}>{result.flag || "Not flagged"}</span>{result.notes && <span className="mt-1 block text-xs text-muted-foreground">{result.notes}</span>}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Entered by {record.enteredByRole || record.source || "Safe Haven"}{record.provider ? ` · ${record.provider}` : ""}
      </p>
    </article>
  );
}

export default async function MedicalPortalPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; animalId?: string }>;
}) {
  const context = await requirePortalRole("Medical");
  const query = await searchParams;
  const reviewOnly = query.view === "review";
  const data = await getMedicalPortalData();
  const selectedAnimalId = query.animalId || "";
  const selectedAnimal = data.animals.find((animal) => animal.id === selectedAnimalId);
  const canManageMedicationSchedules = context.isAdministrator || context.roles.some((role) => ["Medical", "Shelter Manager", "Executive Director"].includes(role));
  const timelineRecords = selectedAnimalId
    ? data.records.filter((record) => record.animal?.id === selectedAnimalId)
    : data.records;
  const clinicDayMedical = await loadClinicDayMedicalNotes(data.animals.map((animal) => animal.animalId));
  const timelineClinicNotes = selectedAnimal
    ? clinicDayMedical.notes.filter((note) => note.animalId === selectedAnimal.animalId)
    : clinicDayMedical.notes;
  const timelineItems = [
    ...timelineRecords.map((record) => ({ kind: "medical" as const, id: record.id, date: record.dateTime, record })),
    ...timelineClinicNotes.map((note) => ({ kind: "clinicday" as const, id: `${note.animalId}-${note.caseNumber}`, date: note.clinicDate, note })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const visibleMedicationSchedules = data.medicationSchedules.filter((schedule) => !selectedAnimalId || schedule.animal?.id === selectedAnimalId);

  async function addMedicalEntry(formData: FormData) {
    "use server";
    const current = await requirePortalRole("Medical", "write");
    const latest = await getMedicalPortalData();
    const animalId = String(formData.get("animalId") || "");
    const clinicalEventType = String(formData.get("clinicalEventType") || "Other Clinical Note");
    const recordTypeByEvent: Record<string, string> = {
      "Exam / Assessment": "Exam",
      "Medication Order": "Medication",
      "Diagnostic Order": "Lab / Test",
      "Diagnostic Result": "Lab / Test",
      "Surgery / Procedure": "Procedure",
      "Post-operative Follow-up": "Procedure",
      "Other Clinical Note": "Other",
    };
    const recordType = recordTypeByEvent[clinicalEventType];
    const clinicalStatus = String(formData.get("clinicalStatus") || "");
    const clinicFacility = String(formData.get("clinicFacility") || "").trim();
    const reason = String(formData.get("reason") || "").trim();
    const treatment = String(formData.get("treatment") || "").trim();
    const medication = String(formData.get("medication") || "").trim();
    const dose = String(formData.get("dose") || "").trim();
    const notes = String(formData.get("notes") || "").trim();
    const followUpDate = String(formData.get("followUpDate") || "");
    const needsReview = formData.get("needsReview") === "on";
    const labPanel = String(formData.get("labPanel") || "").trim();
    const labResultDateRaw = String(formData.get("labResultedAt") || "");
    const labRows = formData.getAll("labAnalyte").map((analyte, index) => ({
      analyte: String(analyte || "").trim(),
      value: String(formData.getAll("labResultValue")[index] || "").trim(),
      numericValue: String(formData.getAll("labNumericValue")[index] || "").trim(),
      unit: String(formData.getAll("labUnit")[index] || "").trim(),
      range: String(formData.getAll("labReferenceRange")[index] || "").trim(),
      low: String(formData.getAll("labReferenceLow")[index] || "").trim(),
      high: String(formData.getAll("labReferenceHigh")[index] || "").trim(),
      flag: String(formData.getAll("labFlag")[index] || "Not flagged"),
      notes: String(formData.getAll("labResultNotes")[index] || "").trim(),
    }));
    const populatedLabRows = labRows.filter((row) => row.analyte || row.value || row.numericValue || row.unit || row.range || row.low || row.high || row.notes);
    const validNumericLabRows = populatedLabRows.every((row) => [row.numericValue, row.low, row.high].every((value) => !value || Number.isFinite(Number(value))));

    if (!latest.animals.some((animal) => animal.id === animalId) || !recordType) return;
    if (clinicalStatus && !["Planned", "Ordered", "Sample Collected", "Awaiting Result", "Result Available", "Reviewed", "Cancelled"].includes(clinicalStatus)) return;
    if (populatedLabRows.length > 0 && clinicalEventType !== "Diagnostic Result") return;
    if (clinicalEventType === "Diagnostic Result" && (!labPanel || !populatedLabRows.length || populatedLabRows.some((row) => !row.analyte || !row.value))) return;
    if (labResultDateRaw && Number.isNaN(Date.parse(labResultDateRaw))) return;
    if (!validNumericLabRows) return;
    if (populatedLabRows.some((row) => !["Not flagged", "Normal", "Low", "High", "Abnormal", "Critical"].includes(row.flag))) return;
    if (!reason && !treatment && !medication && !notes && !populatedLabRows.length) return;

    const created = await airtableCreate(TABLES.medicalRecords, {
      Animal: [animalId],
      "Date / Time": new Date().toISOString(),
      "Record Type": recordType,
      "Clinical Event Type": clinicalEventType,
      ...(clinicalStatus ? { "Clinical Status": clinicalStatus } : {}),
      Source: "Safe Haven",
      ...(clinicFacility ? { "Clinic / Facility": clinicFacility } : {}),
      ...(reason ? { "Reason / Complaint": reason } : {}),
      ...(treatment ? { "Treatment / Procedure": treatment } : {}),
      ...(medication ? { "Medication / Product": medication } : {}),
      ...(dose ? { "Dose / Route / Frequency": dose } : {}),
      ...(notes ? { Notes: notes } : {}),
      "Follow-Up Required": Boolean(followUpDate),
      ...(followUpDate ? { "Follow-Up Date": followUpDate } : {}),
      "Needs Veterinarian Review": needsReview,
      ...(needsReview ? { "Veterinary Review Status": "Pending Review" } : {}),
      "Entered By Role": current.roles.includes("Medical") ? "Veterinarian / Veterinary Technician" : current.roles.includes("Shelter Manager") ? "Shelter Manager" : "Executive Director",
    });

    if (!created?.id) throw new Error("The medical entry was saved without a record ID, so attachments could not be added.");
    const resultedAt = labResultDateRaw ? new Date(labResultDateRaw).toISOString() : new Date().toISOString();
    for (const row of populatedLabRows) {
      const numericValue = row.numericValue ? Number(row.numericValue) : null;
      const referenceLow = row.low ? Number(row.low) : null;
      const referenceHigh = row.high ? Number(row.high) : null;
      await airtableCreate(TABLES.clinicalLabResults, {
        "Lab Result": `${labPanel}: ${row.analyte}`,
        "Medical Record": [created.id],
        "Test / Panel": labPanel,
        Analyte: row.analyte,
        "Result Value": row.value,
        ...(numericValue !== null ? { "Numeric Value": numericValue } : {}),
        ...(row.unit ? { Unit: row.unit } : {}),
        ...(row.range ? { "Reference Range": row.range } : {}),
        ...(referenceLow !== null ? { "Reference Low": referenceLow } : {}),
        ...(referenceHigh !== null ? { "Reference High": referenceHigh } : {}),
        Flag: row.flag,
        "Resulted At": resultedAt,
        ...(row.notes ? { "Result Notes": row.notes } : {}),
      }, true);
    }
    const documents = formData.getAll("medicalDocuments").filter((file): file is File => file instanceof File && file.size > 0);
    for (const document of documents) await airtableUploadAttachment(created.id, "fldZDtBwu4UbEpUP4", document, true);

    revalidatePath("/portal/medical");
    revalidatePath("/portal/staff");
  }

  async function createMedicationSchedule(formData: FormData) {
    "use server";
    const current = await requirePortalRole("Medical");
    if (!current.isAdministrator && !current.roles.some((role) => ["Medical", "Shelter Manager", "Executive Director"].includes(role))) return;
    const latest = await getMedicalPortalData();
    const animalId = String(formData.get("scheduleAnimalId") || "");
    const animal = latest.animals.find((item) => item.id === animalId && item.status !== "Adopted");
    const product = String(formData.get("scheduleProduct") || "");
    const dose = String(formData.get("scheduleDose") || "").trim();
    const route = String(formData.get("scheduleRoute") || "");
    const timing = String(formData.get("scheduleTiming") || "").trim();
    const scheduleType = String(formData.get("scheduleType") || "Scheduled");
    const intervalRaw = String(formData.get("intervalHours") || "");
    const intervalHours = intervalRaw ? Number(intervalRaw) : null;
    const nextDoseRaw = String(formData.get("nextDoseDue") || "");
    const instructions = String(formData.get("scheduleInstructions") || "").trim();
    const products = ["Deworming / parasite treatment", "Coccidia treatment", "Ear medication", "Anxiety / behavior medication", "Allergy treatment", "Pain management", "Other veterinarian-prescribed medication"];
    const routes = ["Oral", "Topical", "Otic (ear)", "Ophthalmic (eye)", "Transdermal", "Subcutaneous (SQ)", "Intramuscular (IM)", "Intravenous (IV)", "Other, per veterinarian instructions"];
    if (!animal || !products.includes(product) || !routes.includes(route) || !dose || !timing || !["Scheduled", "As Needed"].includes(scheduleType)) return;
    if (scheduleType === "Scheduled" && (!intervalHours || !Number.isFinite(intervalHours) || intervalHours <= 0 || !nextDoseRaw)) return;
    if (nextDoseRaw && Number.isNaN(Date.parse(nextDoseRaw))) return;
    const nextDoseDue = nextDoseRaw ? new Date(nextDoseRaw).toISOString() : "";

    await airtableCreate(TABLES.medicationSchedules, {
      "Schedule Name": `${product} · ${animal.name} · ${new Date().toLocaleDateString("en-US", { timeZone: "America/Chicago" })}`,
      Animal: [animalId],
      "Medication / Product": product,
      Dose: dose,
      Route: route,
      Timing: timing,
      ...(intervalHours ? { "Interval Hours": intervalHours } : {}),
      ...(nextDoseDue ? { "Next Dose Due": nextDoseDue } : {}),
      "Schedule Type": scheduleType,
      Status: "Active",
      ...(instructions ? { Instructions: instructions } : {}),
      "Created By": current.displayName,
    }, true);
    revalidatePath("/portal/medical");
    revalidatePath(`/portal/staff/animals/${animalId}`);
    revalidatePath("/portal/staff/my-shift");
  }

  async function updateMedicationScheduleStatus(formData: FormData) {
    "use server";
    const current = await requirePortalRole("Medical");
    if (!current.isAdministrator && !current.roles.some((role) => ["Medical", "Shelter Manager", "Executive Director"].includes(role))) return;
    const latest = await getMedicalPortalData();
    const scheduleId = String(formData.get("scheduleId") || "");
    const status = String(formData.get("status") || "");
    const schedule = latest.medicationSchedules.find((item) => item.id === scheduleId);
    if (!schedule || !["Active", "Inactive"].includes(status)) return;
    await airtableUpdate(TABLES.medicationSchedules, scheduleId, { Status: status });
    revalidatePath("/portal/medical");
    revalidatePath(`/portal/staff/animals/${schedule.animal?.id}`);
    revalidatePath("/portal/staff/my-shift");
  }

  async function updateReviewStatus(formData: FormData) {
    "use server";
    await requirePortalRole("Medical", "write");
    const latest = await getMedicalPortalData();
    const recordId = String(formData.get("recordId") || "");
    const status = String(formData.get("status") || "");
    if (!latest.records.some((record) => record.id === recordId)) return;
    if (!["Reviewed", "Follow-Up Needed", "Resolved"].includes(status)) return;

    await airtableUpdate(TABLES.medicalRecords, recordId, {
      "Veterinary Review Status": status,
      "Needs Veterinarian Review": !["Reviewed", "Resolved"].includes(status),
    });
    revalidatePath("/portal/medical");
    revalidatePath("/portal/staff");
  }

  const activeAnimals = data.animals.filter((animal) => animal.status !== "Adopted");

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-slate-50">
      <section className="container-custom py-10 md:py-12">
        <div className="mx-auto max-w-7xl">
          <Link href="/portal" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
            <ArrowLeft className="h-4 w-4" /> Team Portal
          </Link>

          <div className="mb-10">
            <p className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-primary">Safe Haven Medical Care</p>
            <h1 className="text-4xl font-bold tracking-tight md:text-5xl">Medical Portal</h1>
            <p className="mt-4 max-w-3xl text-muted-foreground">
              {reviewOnly ? "Focused review queue for medical entries that still need veterinarian attention." : "Review each animal's medical history, document concerns and treatments, and keep the weekly veterinary review focused on unresolved needs."}
            </p>
            {reviewOnly && <Link href="/portal/medical" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">Open full Medical Portal</Link>}
          </div>

          <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <div className="rounded-2xl border bg-white p-5 shadow-sm">
              <Activity className="mb-3 h-5 w-5 text-primary" />
              <p className="text-3xl font-bold">{activeAnimals.length}</p>
              <p className="mt-1 text-sm text-muted-foreground">Animals in active care</p>
            </div>
            <Link href="/portal/medical?view=review" className="rounded-2xl border bg-white p-5 shadow-sm hover:border-orange-300">
              <AlertCircle className="mb-3 h-5 w-5 text-primary" />
              <p className="text-3xl font-bold">{data.pendingReview.length}</p>
              <p className="mt-1 text-sm text-muted-foreground">Awaiting medical review</p>
              <p className="mt-1 text-xs text-muted-foreground">Medical entries flagged for veterinary review.</p>
            </Link>
            <Link href="/portal/staff/care-alerts" className="rounded-2xl border bg-white p-5 shadow-sm hover:border-red-300"><AlertCircle className="mb-3 h-5 w-5 text-red-600" /><p className="text-3xl font-bold">{data.careAlertCounts.urgent}</p><p className="mt-1 text-sm text-muted-foreground">Urgent</p></Link>
            <Link href="/portal/staff/care-alerts" className="rounded-2xl border bg-white p-5 shadow-sm hover:border-orange-300"><TriangleAlert className="mb-3 h-5 w-5 text-orange-600" /><p className="text-3xl font-bold">{data.careAlertCounts.needsAttention}</p><p className="mt-1 text-sm text-muted-foreground">Needs attention</p></Link>
            <Link href="/portal/staff/care-alerts" className="rounded-2xl border bg-white p-5 shadow-sm hover:border-orange-300"><Activity className="mb-3 h-5 w-5 text-primary" /><p className="text-3xl font-bold">{data.careAlertCounts.monitor}</p><p className="mt-1 text-sm text-muted-foreground">Monitoring</p></Link>
          </section>

          {!reviewOnly && <section id="medication-schedules" className="mb-8 scroll-mt-48 rounded-3xl border bg-white p-7 shadow-sm">
            <div className="mb-5 flex items-center gap-3"><Pill className="h-6 w-6 text-primary" /><div><h2 className="text-2xl font-bold">Medication Schedules</h2><p className="text-sm text-muted-foreground">Prescribers and authorized leaders create and manage dosing schedules here. Caregivers see the active instructions and record doses from the animal profile.</p></div></div>
            {canManageMedicationSchedules && <form action={createMedicationSchedule} className="mb-6 rounded-2xl bg-slate-50 p-5">
              <h3 className="mb-4 font-bold">Add medication schedule</h3>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <label className="text-sm font-medium">Animal<select name="scheduleAnimalId" required defaultValue={selectedAnimalId} className="mt-2 w-full rounded-xl border bg-white px-3 py-2.5"><option value="" disabled>Select animal</option>{activeAnimals.map((animal) => <option key={animal.id} value={animal.id}>{animal.name}{animal.animalId ? ` · ${animal.animalId}` : ""}</option>)}</select></label>
                <label className="text-sm font-medium">Medication category<select name="scheduleProduct" required defaultValue="" className="mt-2 w-full rounded-xl border bg-white px-3 py-2.5"><option value="" disabled>Select medication category</option>{["Deworming / parasite treatment", "Coccidia treatment", "Ear medication", "Anxiety / behavior medication", "Allergy treatment", "Pain management", "Other veterinarian-prescribed medication"].map((option) => <option key={option}>{option}</option>)}</select></label>
                <label className="text-sm font-medium">Prescribed dose<input name="scheduleDose" required placeholder="Dose and units" className="mt-2 w-full rounded-xl border px-3 py-2.5" /></label>
                <label className="text-sm font-medium">Route<select name="scheduleRoute" required defaultValue="" className="mt-2 w-full rounded-xl border bg-white px-3 py-2.5"><option value="" disabled>Select route</option>{["Oral", "Topical", "Otic (ear)", "Ophthalmic (eye)", "Transdermal", "Subcutaneous (SQ)", "Intramuscular (IM)", "Intravenous (IV)", "Other, per veterinarian instructions"].map((option) => <option key={option}>{option}</option>)}</select></label>
                <label className="text-sm font-medium">Timing<input name="scheduleTiming" required placeholder="e.g. Every 12 hours" className="mt-2 w-full rounded-xl border px-3 py-2.5" /></label>
                <label className="text-sm font-medium">Schedule type<select name="scheduleType" defaultValue="Scheduled" className="mt-2 w-full rounded-xl border bg-white px-3 py-2.5"><option>Scheduled</option><option>As Needed</option></select></label>
                <label className="text-sm font-medium">Repeat interval in hours<input name="intervalHours" type="number" min="1" step="1" className="mt-2 w-full rounded-xl border px-3 py-2.5" /><span className="mt-1 block text-xs text-muted-foreground">For timed schedules, enter the interval and next due time. Leave both blank for as-needed medication.</span></label>
                <label className="text-sm font-medium md:col-span-2">Next dose due<input name="nextDoseDue" type="datetime-local" className="mt-2 w-full rounded-xl border px-3 py-2.5" /></label>
              </div>
              <label className="mt-4 block text-sm font-medium">Instructions<textarea name="scheduleInstructions" rows={2} className="mt-2 w-full rounded-xl border bg-white px-3 py-2.5" /></label>
              <button className="mt-4 rounded-full bg-primary px-5 py-2.5 font-semibold text-white shadow-sm hover:opacity-90">Save Medication Schedule</button>
            </form>}
            <div className="space-y-3">
              <h3 className="font-bold">Active schedules{selectedAnimal ? ` for ${selectedAnimal.name}` : ""}</h3>
              {visibleMedicationSchedules.filter((schedule) => schedule.status === "Active").length ? visibleMedicationSchedules.filter((schedule) => schedule.status === "Active").map((schedule) => <article key={schedule.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border p-4">
                <div><p className="font-semibold">{schedule.animal?.name} · {schedule.medication}</p><p className="mt-1 text-sm">{schedule.dose} · {schedule.route} · {schedule.timing}</p><p className="mt-1 text-sm text-muted-foreground">{schedule.scheduleType === "As Needed" ? "As needed" : schedule.nextDoseDue ? `Next dose due ${formatDateTime(schedule.nextDoseDue)}` : "Next due time not set"}{schedule.instructions ? ` · ${schedule.instructions}` : ""}</p></div>
                {canManageMedicationSchedules && <form action={updateMedicationScheduleStatus}><input type="hidden" name="scheduleId" value={schedule.id} /><input type="hidden" name="status" value="Inactive" /><button className="rounded-full border px-3 py-1.5 text-sm font-semibold hover:bg-slate-50">Deactivate</button></form>}
              </article>) : <p className="rounded-xl bg-slate-50 p-4 text-sm text-muted-foreground">No active medication schedules{selectedAnimal ? ` for ${selectedAnimal.name}` : ""}.</p>}
              {visibleMedicationSchedules.some((schedule) => schedule.status === "Inactive") && <details className="rounded-xl border p-4"><summary className="cursor-pointer font-semibold">Inactive schedules ({visibleMedicationSchedules.filter((schedule) => schedule.status === "Inactive").length})</summary><div className="mt-3 space-y-3">{visibleMedicationSchedules.filter((schedule) => schedule.status === "Inactive").map((schedule) => <div key={schedule.id} className="flex flex-wrap items-center justify-between gap-3 text-sm"><span>{schedule.animal?.name} · {schedule.medication} · {schedule.dose} · Inactive</span>{canManageMedicationSchedules && <form action={updateMedicationScheduleStatus}><input type="hidden" name="scheduleId" value={schedule.id} /><input type="hidden" name="status" value="Active" /><button className="font-semibold text-primary hover:underline">Reactivate</button></form>}</div>)}</div></details>}
            </div>
          </section>}

          <div className={reviewOnly ? "grid grid-cols-1 gap-6" : "grid grid-cols-1 gap-6 xl:grid-cols-[0.85fr_1.15fr]"}>
            {!reviewOnly && <div className="space-y-6">
              <section className="rounded-3xl border bg-white p-7 shadow-sm">
                <div className="mb-5 flex items-center gap-3">
                  <ClipboardPlus className="h-6 w-6 text-primary" />
                  <h2 className="text-2xl font-bold">Record Care</h2>
                </div>
                {(context.roles.includes("Medical") || context.isAdministrator) ? (<form action={addMedicalEntry} className="space-y-4">
                  <label className="block text-sm font-medium">
                    Animal
                    <select name="animalId" required defaultValue="" className="mt-2 w-full rounded-xl border bg-white px-3 py-2.5">
                      <option value="" disabled>Select an animal</option>
                      {activeAnimals.map((animal) => (
                        <option key={animal.id} value={animal.id}>{animal.name}{animal.animalId ? ` · ${animal.animalId}` : ""}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm font-medium">
                    Clinical event type
                    <select name="clinicalEventType" defaultValue="Exam / Assessment" className="mt-2 w-full rounded-xl border bg-white px-3 py-2.5">
                      {["Exam / Assessment", "Medication Order", "Diagnostic Order", "Diagnostic Result", "Surgery / Procedure", "Post-operative Follow-up", "Other Clinical Note"].map((type) => <option key={type}>{type}</option>)}
                    </select>
                  </label>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block text-sm font-medium">Clinical status<select name="clinicalStatus" defaultValue="" className="mt-2 w-full rounded-xl border bg-white px-3 py-2.5"><option value="">Select status if applicable</option>{["Planned", "Ordered", "Sample Collected", "Awaiting Result", "Result Available", "Reviewed", "Cancelled"].map((status) => <option key={status}>{status}</option>)}</select></label>
                    <label className="block text-sm font-medium">Clinic / facility, if applicable<input name="clinicFacility" className="mt-2 w-full rounded-xl border px-3 py-2" /></label>
                  </div>
                  <label className="block text-sm font-medium">Reason, clinical question, or concern<textarea name="reason" rows={3} className="mt-2 w-full rounded-xl border px-3 py-2" /></label>
                  <label className="block text-sm font-medium">Assessment, result, test ordered, or procedure details<textarea name="treatment" rows={3} className="mt-2 w-full rounded-xl border px-3 py-2" /></label>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block text-sm font-medium">Medication / product<input name="medication" className="mt-2 w-full rounded-xl border px-3 py-2" /></label>
                    <label className="block text-sm font-medium">Dose / route / frequency<input name="dose" className="mt-2 w-full rounded-xl border px-3 py-2" /></label>
                  </div>
                  <label className="block text-sm font-medium">Additional clinical notes<textarea name="notes" rows={2} className="mt-2 w-full rounded-xl border px-3 py-2" /></label>
                  <label className="block text-sm font-medium">Follow-up date<input name="followUpDate" type="date" className="mt-2 w-full rounded-xl border px-3 py-2" /></label>
                  <LabResultFields />
                  <label className="block text-sm font-medium">Medical document, lab report, or X-ray<input name="medicalDocuments" type="file" accept="image/*,application/pdf" multiple className="mt-2 block w-full rounded-xl border bg-white px-3 py-2" /><span className="mt-1 block text-xs text-muted-foreground">Images or PDFs, up to 5 MB each.</span></label>
                  <label className="flex items-start gap-3 rounded-xl bg-slate-50 p-4 text-sm">
                    <input name="needsReview" type="checkbox" className="mt-1" />
                    <span><strong>Needs veterinarian review</strong><span className="mt-1 block text-muted-foreground">Add this entry to the focused queue for the veterinarian&apos;s weekly visit.</span></span>
                  </label>
                  <button type="submit" className="rounded-full bg-primary px-5 py-2.5 font-semibold text-white shadow-sm hover:opacity-90">Save Medical Entry</button>
                </form>) : <p className="rounded-xl bg-slate-50 p-4 text-sm text-muted-foreground">Read-only medical history access. Medical record entry is reserved for the veterinarian and veterinary technician.</p>}
              </section>
            </div>}

            <div className="space-y-6">
              <section className="rounded-3xl border bg-white p-7 shadow-sm">
                <div className="mb-5 flex items-center gap-3">
                  <AlertCircle className="h-6 w-6 text-primary" />
                  <h2 className="text-2xl font-bold">Awaiting Review</h2>
                </div>
                {data.pendingReview.length ? (
                  <div className="space-y-4">
                    {data.pendingReview.map((record) => (
                      <div key={record.id}>
                        <MedicalRecordCard record={record} />
                        {(context.roles.includes("Medical") || context.isAdministrator) && <form action={updateReviewStatus} className="mt-2 flex flex-wrap gap-2 pl-2">
                          <input type="hidden" name="recordId" value={record.id} />
                          {(["Reviewed", "Follow-Up Needed", "Resolved"] as const).map((status) => (
                            <button key={status} name="status" value={status} className="rounded-full border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-50">{status}</button>
                          ))}
                        </form>}
                      </div>
                    ))}
                  </div>
                ) : <p className="text-muted-foreground">No medical entries are awaiting review.</p>}
              </section>

              {!reviewOnly && <section id="timeline" className="rounded-3xl border bg-white p-7 shadow-sm">
                <div className="mb-5 flex items-center gap-3"><Pill className="h-6 w-6 text-primary" /><h2 className="text-2xl font-bold">Medical Record Timeline</h2></div>
                <form method="get" className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl bg-slate-50 p-4">
                  <label className="min-w-56 flex-1 text-sm font-medium">Show records for
                    <select name="animalId" defaultValue={selectedAnimalId} className="mt-2 w-full rounded-xl border bg-white px-3 py-2.5">
                      <option value="">All animals</option>
                      {data.animals.map((animal) => <option key={animal.id} value={animal.id}>{animal.name}{animal.animalId ? ` · ${animal.animalId}` : ""}</option>)}
                    </select>
                  </label>
                  <button className="rounded-full border bg-white px-5 py-2.5 font-semibold hover:bg-slate-100">Show timeline</button>
                  {selectedAnimalId && <Link href="/portal/medical" className="px-2 py-2.5 text-sm font-semibold text-primary hover:underline">Clear filter</Link>}
                </form>
                {!clinicDayMedical.available && <p className="mb-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">ClinicDay notes are temporarily unavailable. Safe Haven medical records remain available.</p>}
                <div className="space-y-4">
                  {timelineItems.length ? timelineItems.slice(0, 50).map((item) => item.kind === "medical" ? <MedicalRecordCard key={item.id} record={item.record} /> : <article key={item.id} className="rounded-2xl border border-dashed bg-white p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">{data.animals.find((animal) => animal.animalId === item.note.animalId)?.name || "Animal"} · ClinicDay case {item.note.caseNumber || "record"}</p><p className="mt-1 text-sm text-muted-foreground">{formatDateTime(item.note.clinicDate)} · Read-only ClinicDay notes</p></div><Link href={`/portal/staff/animals/${data.animals.find((animal) => animal.animalId === item.note.animalId)?.id || ""}#medical`} className="text-sm font-semibold text-primary hover:underline">Open profile</Link></div>
                    {item.note.staffNotes && <p className="mt-3 whitespace-pre-wrap text-sm"><strong>Clinic medical-team notes:</strong> {item.note.staffNotes}</p>}
                    {item.note.followUpNotes && <p className="mt-2 whitespace-pre-wrap text-sm"><strong>Safe Haven follow-up notes:</strong> {item.note.followUpNotes}</p>}
                    {item.note.surgeryOutcome && <p className="mt-2 whitespace-pre-wrap text-sm"><strong>Surgery outcome:</strong> {item.note.surgeryOutcome}</p>}
                    {item.note.surgeryNotes && <p className="mt-2 whitespace-pre-wrap text-sm"><strong>Surgery notes:</strong> {item.note.surgeryNotes}</p>}
                  </article>) : <p className="text-muted-foreground">{selectedAnimal ? `No medical or ClinicDay notes have been recorded for ${selectedAnimal.name} yet.` : "No medical history has been recorded yet."}</p>}
                </div>
              </section>}
            </div>
          </div>

          {context.canStaff && <p className="mt-8 text-sm text-muted-foreground">A shorter medical overview is also available inside the Staff Portal.</p>}
        </div>
      </section>
    </div>
  );
}
