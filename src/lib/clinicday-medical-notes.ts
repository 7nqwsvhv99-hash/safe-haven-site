import "server-only";

const BASE_ID = "app3AcoD2G64aMsEz";
const CASES_TABLE = "tblOz2F29cXimUoMY";
const DAYS_TABLE = "tblnOw4Qr5AvCRWvQ";
const ANIMAL_SYNC_TABLE = "tblkOZtfIjjKqFxoG";

type Row = { id: string; fields: Record<string, unknown> };

function asText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(asText).filter(Boolean).join(" · ");
  return value == null ? "" : String(value);
}

function asIds(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

async function readRows(tableId: string, fields: string[]): Promise<Row[]> {
  const token = process.env.CLINICDAY_AIRTABLE_TOKEN;
  if (!token) throw new Error("ClinicDay read-only access is not configured.");

  const rows: Row[] = [];
  let offset: string | undefined;
  do {
    const query = new URLSearchParams({ pageSize: "100" });
    fields.forEach((field) => query.append("fields[]", field));
    if (offset) query.set("offset", offset);
    const response = await fetch(`https://api.airtable.com/v0/${BASE_ID}/${tableId}?${query}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(18000),
    });
    if (!response.ok) throw new Error(`ClinicDay read failed (HTTP ${response.status}).`);
    const payload = (await response.json()) as { records: Row[]; offset?: string };
    rows.push(...payload.records);
    offset = payload.offset;
    if (rows.length > 10000) throw new Error("ClinicDay notes exceeded the safe read limit.");
  } while (offset);
  return rows;
}

export type ClinicDayMedicalNote = {
  animalId: string;
  caseNumber: string;
  clinicDate: string;
  staffNotes: string;
  followUpNotes: string;
  surgeryNotes: string;
  surgeryOutcome: string;
};

export type ClinicDayMedicalNotesResult = {
  available: boolean;
  notes: ClinicDayMedicalNote[];
};

/** Read-only view of notes already recorded in ClinicDay, joined by the verified Animal ID. */
export async function loadClinicDayMedicalNotes(animalIds: string[]): Promise<ClinicDayMedicalNotesResult> {
  const requestedIds = new Set(animalIds.map((id) => id.trim()).filter(Boolean));
  if (!requestedIds.size) return { available: true, notes: [] };
  if (!process.env.CLINICDAY_AIRTABLE_TOKEN) return { available: false, notes: [] };

  try {
    const [syncRows, caseRows, clinicDays] = await Promise.all([
      readRows(ANIMAL_SYNC_TABLE, ["Animal ID"]),
      readRows(CASES_TABLE, [
        "Case_ID",
        "Shelter Animal",
        "Clinic Day",
        "Staff Notes (Clinic use)",
        "Follow-up Notes (only Safe Haven Animals)",
        "Surgery Notes",
        "Surgery Outcome",
      ]),
      readRows(DAYS_TABLE, ["Clinic_Date"]),
    ]);

    const animalIdBySyncRecord = new Map<string, string>();
    for (const row of syncRows) {
      const animalId = asText(row.fields["Animal ID"]).trim();
      if (requestedIds.has(animalId)) animalIdBySyncRecord.set(row.id, animalId);
    }
    const dateByClinicDay = new Map(clinicDays.map((row) => [row.id, asText(row.fields.Clinic_Date)]));
    const notes = caseRows.flatMap((row) => {
      const f = row.fields;
      const animalId = asIds(f["Shelter Animal"]).map((syncId) => animalIdBySyncRecord.get(syncId)).find(Boolean);
      if (!animalId) return [];
      const staffNotes = asText(f["Staff Notes (Clinic use)"]).trim();
      const followUpNotes = asText(f["Follow-up Notes (only Safe Haven Animals)"]).trim();
      const surgeryNotes = asText(f["Surgery Notes"]).trim();
      const surgeryOutcome = asText(f["Surgery Outcome"]).trim();
      if (!staffNotes && !followUpNotes && !surgeryNotes && !surgeryOutcome) return [];
      const clinicDate = asIds(f["Clinic Day"]).map((id) => dateByClinicDay.get(id) || "").find(Boolean) || "";
      return [{
        animalId,
        caseNumber: asText(f.Case_ID),
        clinicDate,
        staffNotes,
        followUpNotes,
        surgeryNotes,
        surgeryOutcome,
      }];
    });
    return { available: true, notes: notes.sort((a, b) => b.clinicDate.localeCompare(a.clinicDate)) };
  } catch (error) {
    console.error("Unable to load read-only ClinicDay medical notes:", error);
    return { available: false, notes: [] };
  }
}
