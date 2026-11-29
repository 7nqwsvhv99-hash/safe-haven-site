"use client";

import { useState } from "react";

type LabRow = { id: number };

export function LabResultFields() {
  const [rows, setRows] = useState<LabRow[]>([{ id: 0 }]);

  return (
    <fieldset className="space-y-4 rounded-2xl border bg-white p-4">
      <legend className="px-1 font-semibold">Structured lab results</legend>
      <p className="text-sm text-muted-foreground">For a blood or other diagnostic result, add one row per measured item. Record the value and reference interval exactly as shown by the laboratory.</p>
      <label className="block text-sm font-medium">Test / panel
        <input name="labPanel" placeholder="e.g. CBC, chemistry panel, fecal test" className="mt-2 w-full rounded-xl border px-3 py-2" />
      </label>
      <label className="block text-sm font-medium">Result date, if known
        <input name="labResultedAt" type="datetime-local" className="mt-2 w-full rounded-xl border px-3 py-2" />
      </label>
      <div className="space-y-4">
        {rows.map((row, index) => (
          <div key={row.id} className="rounded-xl bg-slate-50 p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="font-medium">Result {index + 1}</h3>
              {rows.length > 1 && <button type="button" onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))} className="text-sm font-medium text-primary hover:underline">Remove</button>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">Analyte / test<input name="labAnalyte" placeholder="e.g. Hematocrit, glucose" className="mt-2 w-full rounded-xl border px-3 py-2" /></label>
              <label className="text-sm font-medium">Result value<input name="labResultValue" placeholder="As reported" className="mt-2 w-full rounded-xl border px-3 py-2" /></label>
              <label className="text-sm font-medium">Numeric value, if applicable<input name="labNumericValue" type="number" step="any" className="mt-2 w-full rounded-xl border px-3 py-2" /></label>
              <label className="text-sm font-medium">Unit<input name="labUnit" placeholder="e.g. %, mg/dL" className="mt-2 w-full rounded-xl border px-3 py-2" /></label>
              <label className="text-sm font-medium sm:col-span-2">Reference range<input name="labReferenceRange" placeholder="e.g. 30–45%" className="mt-2 w-full rounded-xl border px-3 py-2" /></label>
              <label className="text-sm font-medium">Reference low, if numeric<input name="labReferenceLow" type="number" step="any" className="mt-2 w-full rounded-xl border px-3 py-2" /></label>
              <label className="text-sm font-medium">Reference high, if numeric<input name="labReferenceHigh" type="number" step="any" className="mt-2 w-full rounded-xl border px-3 py-2" /></label>
              <label className="text-sm font-medium">Flag<select name="labFlag" defaultValue="Not flagged" className="mt-2 w-full rounded-xl border bg-white px-3 py-2"><option>Not flagged</option><option>Outside reference range</option><option>Critical</option></select><span className="mt-1 block text-xs text-muted-foreground">Use the lab&apos;s reference interval; reserve Critical for results requiring urgent attention.</span></label>
              <label className="text-sm font-medium sm:col-span-2">Notes for this result<textarea name="labResultNotes" rows={2} className="mt-2 w-full rounded-xl border px-3 py-2" /></label>
            </div>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => setRows((current) => [...current, { id: Math.max(0, ...current.map((row) => row.id)) + 1 }])} className="rounded-full border bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-100">Add analyte</button>
    </fieldset>
  );
}
