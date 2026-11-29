import Link from "next/link";
import { revalidatePath } from "next/cache";
import {
  ArrowLeft,
  CalendarDays,
  HeartHandshake,
  Megaphone,
  Phone,
  Stethoscope,
  ClipboardPenLine,
} from "lucide-react";
import {
  requirePortalRole,
  getFosterPortalData,
  airtableCreate,
  airtableUploadAttachment,
  airtableUpdate,
  TABLES,
} from "@/lib/portal";

function formatDate(value: string) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "America/Chicago",
  }).format(new Date(value));
}

export default async function FosterPortalPage() {
  const context = await requirePortalRole("Foster");
  const data = await getFosterPortalData(context.email);
  const resourceGroups = {
    supplies: data.resources.filter((resource) => /supply|food|litter/i.test(`${resource.category} ${resource.title}`)),
    medical: data.resources.filter((resource) => /medical|health|vet/i.test(`${resource.category} ${resource.title}`) && !/after.hour/i.test(`${resource.category} ${resource.title}`)),
    afterHours: data.resources.filter((resource) => /after.hour/i.test(`${resource.category} ${resource.title}`)),
    adoption: data.resources.filter((resource) => /adoption/i.test(`${resource.category} ${resource.title}`)),
  };
  const categorizedResourceIds = new Set(Object.values(resourceGroups).flat().map((resource) => resource.id));
  const additionalResources = data.resources.filter(
    (resource) => !categorizedResourceIds.has(resource.id) && !/progress updates/i.test(resource.title)
  );

  function renderResourceLinks(resources: typeof data.resources) {
    const linkedResources = resources.filter((resource) => resource.linkUrl);
    if (!linkedResources.length) return null;
    return <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">{linkedResources.map((resource) => <a key={resource.id} href={resource.linkUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-primary hover:underline">{resource.linkLabel || resource.title}</a>)}</div>;
  }

  async function submitUpdate(formData: FormData) {
    "use server";

    const current = await requirePortalRole("Foster", "write");
    const latest = await getFosterPortalData(current.email);
    const placementId = String(formData.get("placementId") || "");
    const placement = latest.placements.find((item) => item.id === placementId);
    if (!placement) return;

    const updateType = String(formData.get("updateType") || "Routine Check-In");
    const generalProgress = String(formData.get("generalProgress") || "").trim();
    const appetite = String(formData.get("appetite") || "").trim();
    const behavior = String(formData.get("behavior") || "").trim();
    const medication = String(formData.get("medication") || "").trim();
    const supplyNeed = String(formData.get("supplyNeed") || "").trim();
    const healthConcern = String(formData.get("healthConcern") || "").trim();
    const behaviorConcern = String(formData.get("behaviorConcern") || "").trim();
    const unableToContinue = formData.get("unableToContinue") === "on";
    const needsAttention = formData.get("needsAttention") === "on";
    const priority = String(formData.get("priority") || "Normal");
    const photos = formData
      .getAll("photos")
      .filter((item): item is File => item instanceof File && item.size > 0)
      .slice(0, 4);
    const invalidPhoto = photos.some(
      (photo) => !photo.type.startsWith("image/") || photo.size > 5 * 1024 * 1024
    );
    if (invalidPhoto) return;

    if (
      !generalProgress &&
      !behavior &&
      !medication &&
      !supplyNeed &&
      !healthConcern &&
      !behaviorConcern &&
      !unableToContinue &&
      photos.length === 0
    ) {
      return;
    }

    const submittedAt = new Date().toISOString();
    const attentionRequired =
      needsAttention ||
      unableToContinue ||
      Boolean(healthConcern) ||
      Boolean(behaviorConcern) ||
      ["High", "Urgent"].includes(priority);

    const createdUpdate = await airtableCreate(TABLES.fosterUpdates, {
      "Update ID": `FU-${Date.now()}`,
      "Foster Placement": [placementId],
      Animal: placement.animals.map((animal) => animal.id),
      "Submitted By": current.email,
      "Submitted At": submittedAt,
      "Update Type": updateType,
      "General Progress": generalProgress,
      "Appetite / Eating": appetite || "Not Applicable",
      Behavior: behavior,
      "Medication / Treatment Update": medication,
      "Supply Need": supplyNeed,
      "Health Concern": healthConcern,
      "Behavior Concern": behaviorConcern,
      "Unable to Continue Placement": unableToContinue,
      "Needs Staff Attention": attentionRequired,
      Priority: priority,
      "Resolution Status": attentionRequired ? "New" : "Closed",
    });

    if (createdUpdate?.id && photos.length) {
      for (const photo of photos) {
        await airtableUploadAttachment(createdUpdate.id, "fldv9ACtVoYX6KBRy", photo);
      }
    }

    await airtableUpdate(TABLES.fosterPlacements, placementId, {
      "Check-In Status": attentionRequired ? "Needs Attention" : "Check-In Completed",
      ...(attentionRequired ? { "Placement Status": "Needs Attention" } : {}),
    });

    revalidatePath("/portal/foster");
    revalidatePath("/portal/staff");
  }

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-slate-50">
      <section className="container-custom py-10 md:py-12">
        <div className="mx-auto max-w-6xl">
          <Link
            href="/portal"
            className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
          >
            <ArrowLeft className="h-4 w-4" /> Team Portal
          </Link>

          <div className="mb-10">
            <p className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-primary">
              Foster Portal
            </p>
            <h1 className="text-4xl font-bold tracking-tight md:text-5xl">
              {data.foster
                ? `Welcome, ${data.foster.name || context.displayName}`
                : "Foster Portal"}
            </h1>
            <p className="mt-4 max-w-3xl text-muted-foreground">
              Your foster placements, care information, updates, support, and resources in one place.
            </p>
          </div>

          <div className="space-y-8">
            {data.announcements?.length > 0 && (
              <section className="rounded-3xl border bg-white p-7 shadow-sm">
                <div className="mb-5 flex items-center gap-3">
                  <Megaphone className="h-6 w-6 text-primary" />
                  <h2 className="text-2xl font-bold">Foster Announcements</h2>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  {data.announcements.map((item) => (
                    <div key={item.id} className="rounded-2xl bg-slate-50 p-4">
                      <h3 className="font-semibold">{item.title}</h3>
                      <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{item.message}</p>
                      {item.ctaUrl && (
                        <a href={item.ctaUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">
                          {item.ctaLabel || "Open resource"}
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
              <section className="rounded-3xl border bg-white p-7 shadow-sm">
                <div className="mb-5 flex items-center gap-3">
                  <HeartHandshake className="h-6 w-6 text-primary" />
                  <h2 className="text-2xl font-bold">My Foster</h2>
                </div>

                {!data.foster ? (
                  <div className="rounded-2xl bg-slate-50 p-5">
                    <p className="font-semibold">No foster placement is linked to this account.</p>
                    <p className="mt-2 text-sm text-muted-foreground">
                      Administrators can still review the portal experience and foster resources from this page.
                    </p>
                  </div>
                ) : data.placements.length ? (
                  <div className="space-y-6">
                    {data.placements.map((placement) => (
                      <div key={placement.id} className="rounded-2xl bg-slate-50 p-5 md:p-6">
                        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-lg font-semibold">
                              {placement.animals.map((animal) => animal.name).filter(Boolean).join(", ") || "Foster Placement"}
                            </p>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {placement.type || "Foster care"}
                              {placement.startDate ? ` · Started ${formatDate(placement.startDate)}` : ""}
                            </p>
                          </div>
                          <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                            {placement.status || "Active"}
                          </span>
                        </div>

                        <div className="grid gap-5 md:grid-cols-2">
                          {placement.animals.map((animal) => (
                            <div key={animal.id} className="rounded-2xl border bg-white p-4">
                              <div className="flex gap-4">
                                {animal.photoUrl ? (
                                  <img
                                    src={animal.photoUrl}
                                    alt={animal.name || "Safe Haven foster animal"}
                                    className="h-24 w-24 shrink-0 rounded-xl object-cover"
                                  />
                                ) : (
                                  <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-primary/5 text-2xl">
                                    🐾
                                  </div>
                                )}
                                <div>
                                  <h3 className="text-lg font-bold">{animal.name || "Foster animal"}</h3>
                                  <p className="mt-1 text-sm text-muted-foreground">
                                    {[animal.age, animal.breed, animal.species].filter(Boolean).join(" · ")}
                                  </p>
                                  {animal.adoptionStatus && (
                                    <p className="mt-2 text-xs font-semibold text-primary">{animal.adoptionStatus}</p>
                                  )}
                                </div>
                              </div>
                              {animal.medicalSummary && (
                                <div className="mt-4 border-t pt-4">
                                  <p className="text-sm font-semibold">Medical summary</p>
                                  <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">
                                    {animal.medicalSummary}
                                  </p>
                                </div>
                              )}
                            </div>
                          ))}

                          <div className="rounded-2xl border bg-white p-4">
                            <div className="flex items-center gap-2">
                              <CalendarDays className="h-5 w-5 text-primary" />
                              <h3 className="font-semibold">Dates & Check-Ins</h3>
                            </div>
                            <dl className="mt-4 space-y-3 text-sm">
                              {placement.nextCheckInDate && (
                                <div>
                                  <dt className="text-muted-foreground">Next Safe Haven check-in</dt>
                                  <dd className="font-medium">{formatDate(placement.nextCheckInDate)}</dd>
                                </div>
                              )}
                              {placement.expectedEndDate && (
                                <div>
                                  <dt className="text-muted-foreground">Expected placement end</dt>
                                  <dd className="font-medium">{formatDate(placement.expectedEndDate)}</dd>
                                </div>
                              )}
                              {placement.checkInStatus && (
                                <div>
                                  <dt className="text-muted-foreground">Check-in status</dt>
                                  <dd className="font-medium">{placement.checkInStatus}</dd>
                                </div>
                              )}
                            </dl>
                          </div>

                          <div className="rounded-2xl border bg-white p-4 md:col-span-2">
                            <div className="flex items-center gap-2">
                              <Stethoscope className="h-5 w-5 text-primary" />
                              <h3 className="font-semibold">Care Instructions</h3>
                            </div>
                            <p className="mt-3 whitespace-pre-line text-sm text-muted-foreground">
                              {placement.careInstructions || "No placement-specific care instructions have been added yet."}
                            </p>
                          </div>
                        </div>

                        <form action={submitUpdate} className="mt-5 rounded-2xl border bg-white p-5">
                          <input type="hidden" name="placementId" value={placement.id} />
                          <div className="flex items-center gap-2">
                            <ClipboardPenLine className="h-5 w-5 text-primary" />
                            <h3 className="font-semibold">Send Safe Haven an Update</h3>
                          </div>
                          <p className="mt-2 text-sm text-muted-foreground">
                            Routine updates stay in the placement history. Concerns or urgent needs are automatically surfaced to staff.
                          </p>

                          <div className="mt-4 grid gap-4 md:grid-cols-2">
                            <label className="text-sm font-medium">
                              Update type
                              <select name="updateType" className="mt-1 w-full rounded-xl border bg-white px-3 py-2">
                                <option>Routine Check-In</option>
                                <option>Progress Update</option>
                                <option>Health / Medical</option>
                                <option>Behavior</option>
                                <option>Medication / Treatment</option>
                                <option>Supplies</option>
                                <option>Placement Support</option>
                                <option>Other</option>
                              </select>
                            </label>
                            <label className="text-sm font-medium">
                              Appetite / eating
                              <select name="appetite" className="mt-1 w-full rounded-xl border bg-white px-3 py-2">
                                <option>Normal</option>
                                <option>Reduced</option>
                                <option>Not Eating</option>
                                <option>Increased</option>
                                <option>Variable</option>
                                <option>Not Applicable</option>
                              </select>
                            </label>
                          </div>

                          <label className="mt-4 block text-sm font-medium">
                            General progress
                            <textarea
                              name="generalProgress"
                              rows={3}
                              className="mt-1 w-full rounded-xl border bg-white px-3 py-2"
                              placeholder="How is your foster doing overall?"
                            />
                          </label>

                          <div className="mt-4 grid gap-4 md:grid-cols-2">
                            <label className="text-sm font-medium">
                              Behavior
                              <textarea name="behavior" rows={3} className="mt-1 w-full rounded-xl border bg-white px-3 py-2" placeholder="Behavior, comfort, routines, changes..." />
                            </label>
                            <label className="text-sm font-medium">
                              Medication / treatment update
                              <textarea name="medication" rows={3} className="mt-1 w-full rounded-xl border bg-white px-3 py-2" placeholder="Medication given, recovery progress, treatment notes..." />
                            </label>
                            <label className="text-sm font-medium">
                              Supply need
                              <textarea name="supplyNeed" rows={3} className="mt-1 w-full rounded-xl border bg-white px-3 py-2" placeholder="Food, litter, medication, bedding, crate, or other supplies..." />
                            </label>
                            <label className="text-sm font-medium">
                              Health concern
                              <textarea name="healthConcern" rows={3} className="mt-1 w-full rounded-xl border bg-white px-3 py-2" placeholder="Describe any health concern that Safe Haven should review." />
                            </label>
                            <label className="text-sm font-medium md:col-span-2">
                              Behavior concern
                              <textarea name="behaviorConcern" rows={3} className="mt-1 w-full rounded-xl border bg-white px-3 py-2" placeholder="Describe any behavior concern that needs support." />
                            </label>
                          </div>

                          <div className="mt-4 grid gap-4 md:grid-cols-2">
                            <label className="text-sm font-medium">
                              Priority
                              <select name="priority" className="mt-1 w-full rounded-xl border bg-white px-3 py-2">
                                <option>Normal</option>
                                <option>High</option>
                                <option>Urgent</option>
                              </select>
                            </label>
                            <label className="rounded-xl bg-slate-50 p-4 text-sm font-medium">
                              Add photos (optional)
                              <input
                                type="file"
                                name="photos"
                                accept="image/*"
                                multiple
                                className="mt-2 block w-full text-sm font-normal text-muted-foreground"
                              />
                              <span className="mt-2 block text-xs font-normal text-muted-foreground">
                                Up to 4 images per update. Each image must be 5 MB or smaller.
                              </span>
                            </label>
                          </div>

                          <div className="mt-4 space-y-3">
                            <label className="flex items-start gap-2 text-sm">
                              <input className="mt-1" type="checkbox" name="needsAttention" />
                              <span>This needs staff attention.</span>
                            </label>
                            <label className="flex items-start gap-2 text-sm">
                              <input className="mt-1" type="checkbox" name="unableToContinue" />
                              <span>I may be unable to continue this foster placement.</span>
                            </label>
                          </div>

                          <button
                            type="submit"
                            className="mt-5 rounded-full bg-primary px-5 py-2.5 font-semibold text-white shadow-sm hover:opacity-90"
                          >
                            Send Update
                          </button>
                        </form>

                        {placement.updates.length > 0 && (
                          <div className="mt-5 rounded-2xl border bg-white p-5">
                            <h3 className="font-semibold">Recent Foster Updates</h3>
                            <div className="mt-4 space-y-3">
                              {placement.updates.map((update) => (
                                <div key={update.id} className="rounded-xl bg-slate-50 p-4 text-sm">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="font-medium">{update.updateType || "Foster Update"}</p>
                                    <div className="flex items-center gap-2 text-xs">
                                      {update.priority && <span className="font-semibold text-primary">{update.priority}</span>}
                                      {update.submittedAt && <span className="text-muted-foreground">{formatDate(update.submittedAt)}</span>}
                                    </div>
                                  </div>
                                  {update.generalProgress && <p className="mt-2 text-muted-foreground">{update.generalProgress}</p>}
                                  {update.healthConcern && <p className="mt-2"><span className="font-semibold">Health:</span> {update.healthConcern}</p>}
                                  {update.behaviorConcern && <p className="mt-2"><span className="font-semibold">Behavior concern:</span> {update.behaviorConcern}</p>}
                                  {update.supplyNeed && <p className="mt-2"><span className="font-semibold">Supply need:</span> {update.supplyNeed}</p>}
                                  {update.photos?.length > 0 && (
                                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                                      {update.photos.map((photo) => (
                                        <a key={photo.url} href={photo.url} target="_blank" rel="noopener noreferrer">
                                          <img
                                            src={photo.url}
                                            alt={photo.filename}
                                            className="h-24 w-full rounded-lg object-cover"
                                          />
                                        </a>
                                      ))}
                                    </div>
                                  )}
                                  {update.staffResponse && (
                                    <div className="mt-3 rounded-lg border border-primary/15 bg-primary/5 p-3">
                                      <p className="font-semibold">Safe Haven response</p>
                                      <p className="mt-1 text-muted-foreground">{update.staffResponse}</p>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl bg-slate-50 p-5">
                    <p className="font-semibold">You do not have an active foster placement right now.</p>
                    <p className="mt-2 text-sm text-muted-foreground">
                      Your Foster Portal will remain available for resources and support between placements.
                    </p>
                  </div>
                )}
              </section>

              <section className="mb-6 rounded-3xl border bg-white p-7 shadow-sm">
                  <div className="mb-5 flex items-center gap-3">
                    <Phone className="h-6 w-6 text-primary" />
                    <h2 className="text-2xl font-bold">Help & Contact</h2>
                  </div>
                  <div className="space-y-5 text-sm">
                    <div>
                      <p className="font-semibold">Safe Haven Humane Society</p>
                      <p className="mt-1 text-muted-foreground">
                        For routine questions, placement support, and coordination.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-3">
                        <a href="tel:815-858-2265" className="font-semibold text-primary hover:underline">
                          (815) 858-2265
                        </a>
                        <a href="mailto:safehaven1471@gmail.com" className="font-semibold text-primary hover:underline">
                          safehaven1471@gmail.com
                        </a>
                      </div>
                    </div>
                  </div>
              </section>

              <section className="rounded-3xl border bg-white p-7 shadow-sm">
                <div className="mb-6 flex items-center gap-3">
                  <Megaphone className="h-6 w-6 text-primary" />
                  <h2 className="text-2xl font-bold">Foster Resources</h2>
                </div>
                <div className="grid items-stretch gap-4 lg:grid-cols-2">
                  <section className="rounded-2xl border border-orange-200 bg-slate-50 p-5">
                    <h3 className="text-lg font-bold">Food &amp; Everyday Supplies</h3>
                    <p className="mt-2 text-sm text-muted-foreground">Safe Haven provides the food, beds, blankets, medicine, toys, crates, and other supplies needed for foster placements. Contact the shelter team when you need a refill or replacement.</p>
                    {renderResourceLinks(resourceGroups.supplies)}
                  </section>
                  <section className="rounded-2xl border border-orange-200 bg-slate-50 p-5">
                    <h3 className="text-lg font-bold">After-Hours</h3>
                    <p className="mt-2 text-sm text-muted-foreground">Use the after-hours contact supplied with your placement for questions, reassurance, or help deciding what to do. If an animal may need immediate emergency treatment, call your Safe Haven contact directly. For non-emergency care, contact the team first.</p>
                    {renderResourceLinks(resourceGroups.afterHours)}
                  </section>
                  <section className="rounded-2xl border border-orange-200 bg-slate-50 p-5">
                    <h3 className="text-lg font-bold">Medical</h3>
                    <p className="mt-2 text-sm text-muted-foreground">Safe Haven coordinates and covers veterinary care for all Safe Haven foster animals. Contact the team before arranging non-emergency care or paying an expense; keep receipts for approved purchases and submit them for reimbursement.</p>
                    {renderResourceLinks(resourceGroups.medical)}
                  </section>
                  <section className="rounded-2xl border border-orange-200 bg-slate-50 p-5">
                    <h3 className="text-lg font-bold">Progress Updates</h3>
                    <p className="mt-2 text-sm text-muted-foreground">Please keep Safe Haven informed about appetite, behavior, medications, recovery, and any changes that could affect the animal’s care or adoption plan. You can submit an update directly from this portal.</p>
                  </section>
                  <section className="rounded-2xl border border-orange-200 bg-slate-50 p-5">
                    <h3 className="text-lg font-bold">Adoption Support</h3>
                    <p className="mt-2 text-sm text-muted-foreground">Share personality, routines, and clear photos in your foster updates. Safe Haven coordinates adoption inquiries and next steps. Safe Haven may work with you to coordinate meet-and-greets or other adoption steps while an animal is in foster care.</p>
                    {renderResourceLinks(resourceGroups.adoption)}
                  </section>
                </div>
              </section>

              <section className="rounded-3xl border bg-white p-7 shadow-sm">
                <div className="mb-6 flex items-center gap-3">
                  <Megaphone className="h-6 w-6 text-primary" />
                  <h2 className="text-2xl font-bold">Foster Family Tips and Education</h2>
                </div>
                <div className="space-y-3">
                  <details name="foster-care-tip" className="rounded-xl border border-orange-200 p-4"><summary className="cursor-pointer font-semibold">Bottle babies and orphaned kittens</summary><p className="mt-3 text-sm text-muted-foreground">Bottle babies need a reliable heat source, frequent age-appropriate feeds, help eliminating, and close weight monitoring. Ask Safe Haven for hands-on training and an individual feeding plan before accepting a bottle baby. Use the exact kitten milk replacer (KMR) and mixing instructions provided, never cow&apos;s milk. Warm a chilled kitten before feeding and feed belly-down, never on its back. Keep a written log of feeds, urine/stool, and daily weight; contact Safe Haven promptly if a kitten is cold, weak, will not eat, has trouble breathing, or is not gaining as expected.</p><div className="mt-3 flex flex-wrap gap-x-5 gap-y-2"><a href="https://www.amazon.com/s?k=kitten+milk+replacer+KMR" target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-primary hover:underline">KMR on Amazon</a><a href="https://bestfriends.org/pet-care-resources/kitten-fostering" target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-primary hover:underline">Best Friends: kitten fostering</a></div></details>
                  <details name="foster-care-tip" className="rounded-xl border border-orange-200 p-4"><summary className="cursor-pointer font-semibold">Pregnant cats and mother cats with kittens</summary><p className="mt-3 text-sm text-muted-foreground">Prepare a quiet, warm room with a private nesting area, food, water, and litter nearby. Give the mother and kittens privacy while checking them as directed. Contact Safe Haven promptly if the mother seems unwell, stops caring for the kittens, or you are concerned about labor or a kitten.</p><a href="https://bestfriends.org/pet-care-resources/fostering-moms-and-kittens" target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">Best Friends: fostering moms and kittens</a></details>
                  <details name="foster-care-tip" className="rounded-xl border border-orange-200 p-4"><summary className="cursor-pointer font-semibold">Kittens growing, weaning, and socializing</summary><p className="mt-3 text-sm text-muted-foreground">Keep kittens in a safe, easy-to-clean space and offer gentle, positive experiences with people, play, litter, and age-appropriate food. Let kittens set the pace for handling. Ask Safe Haven about age-specific feeding, weaning, vaccines, and when to introduce them to other animals.</p><a href="https://www.aspca.org/news/dont-fall-fake-mews-get-fun-facts-about-fostering-kittens" target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">ASPCA: kitten fostering basics</a></details>
                  <details name="foster-care-tip" className="rounded-xl border border-orange-200 p-4"><summary className="cursor-pointer font-semibold">Shy or fearful cats</summary><p className="mt-3 text-sm text-muted-foreground">Start with a quiet room, predictable routine, and a covered hiding place. Sit calmly nearby and let the cat choose when to approach. Use food or play to build positive associations; don&apos;t pull a cat from hiding or force contact. Ask Safe Haven for a behavior plan if fear persists or worsens.</p><a href="https://bestfriends.org/network/resources-tools/enrichment-shelter-cats" target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">Best Friends: enrichment for shy cats</a></details>
                  <details name="foster-care-tip" className="rounded-xl border border-orange-200 p-4"><summary className="cursor-pointer font-semibold">Senior cats</summary><p className="mt-3 text-sm text-muted-foreground">Make food, water, bedding, and a low-entry litter box easy to reach. If crouching seems uncomfortable, ask Safe Haven whether a raised bowl would help. Pet steps or a stable ramp can make favorite resting spots easier to reach; use a non-slip surface and keep essential resources accessible without jumping. Share changes in appetite, drinking, litter habits, comfort, or mobility with Safe Haven rather than changing food or medication on your own.</p><a href="https://icatcare.org/resources/cat-carer-guide-changes-to-the-home-environment.pdf" target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">International Cat Care: home adjustments for mobility</a></details>
                  <details name="foster-care-tip" className="rounded-xl border border-orange-200 p-4"><summary className="cursor-pointer font-semibold">Cats recovering from surgery or illness</summary><p className="mt-3 text-sm text-muted-foreground">Follow the written discharge instructions for activity, medication, feeding, and follow-up. Contact Safe Haven if you notice a change or are unsure whether recovery is on track. Do not give extra medication or alter activity limits without approval.</p><a href="https://bestfriends.org/pet-care-resources/cat-foster-care-manual" target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">Best Friends: cat foster care manual</a></details>
                  <details name="foster-care-tip" className="rounded-xl border border-orange-200 p-4"><summary className="cursor-pointer font-semibold">Play safely with toys, not hands</summary><p className="mt-3 text-sm text-muted-foreground">Use a wand toy or toss a soft toy so your cat can stalk, chase, pounce, and catch it. Letting the cat catch the toy makes play more satisfying. Keep fingers and toes out of the game so the cat learns that hands are for gentle interaction, not prey. If play gets rough, pause and offer an appropriate toy. Put away strings and wand toys after supervised play.</p><a href="https://catvets.com/wp-content/uploads/2026/02/FelineVMA-Environmental-Needs-2026-PrintFormat.pdf" target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">FelineVMA: environmental needs and play</a></details>
                  <details name="foster-care-tip" className="rounded-xl border border-orange-200 p-4"><summary className="cursor-pointer font-semibold">Make play rewarding, including with laser toys</summary><p className="mt-3 text-sm text-muted-foreground">Physical toys that can be caught are a good first choice. A laser dot cannot be caught, which may leave some cats frustrated; if you use one, keep it away from eyes and finish by directing the cat to a toy or treat they can catch. Stop using it if your cat seems distressed or starts fixating on lights or shadows.</p><a href="https://indoorpet.osu.edu/cats/problem-solving/increasing-activity" target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">Ohio State Indoor Pet Initiative: play and activity</a><a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11292941/" target="_blank" rel="noopener noreferrer" className="ml-5 mt-3 inline-block text-sm font-semibold text-primary hover:underline">AAFP: feline behavior guidelines</a></details>
                  <details name="foster-care-tip" className="rounded-xl border border-orange-200 p-4"><summary className="cursor-pointer font-semibold">Build a calm, predictable routine</summary><p className="mt-3 text-sm text-muted-foreground">A steady pattern for meals, cleaning, play, and quiet time helps cats know what to expect. It does not need to happen at the exact same minute; a familiar rhythm and calm, positive interactions matter. Offer a safe hiding place and a comfortable perch, and let the cat choose when to approach. Follow the placement-specific plan if it differs.</p><a href="https://catvets.com/resource/training-techniques-for-addressing-undesirable-behaviors/" target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">FelineVMA: predictable interactions and behavior</a></details>
                  <details name="foster-care-tip" className="rounded-xl border border-orange-200 p-4"><summary className="cursor-pointer font-semibold">Support natural scratching and hiding</summary><p className="mt-3 text-sm text-muted-foreground">Scratching, climbing, and hiding are normal cat behaviors. Offer a sturdy scratcher and a quiet covered retreat, and place them where the cat can use them without being disturbed. Reward use of the scratcher with play or praise; avoid punishment, which can increase fear and stress. Ask Safe Haven before changing room setup or introducing the foster to other pets.</p><a href="https://catvets.com/wp-content/uploads/2026/02/FelineVMA-Environmental-Needs-2026-PrintFormat.pdf" target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">FelineVMA: creating a cat-friendly environment</a></details>
                </div>
                {additionalResources.length > 0 && (
                  <div className="mt-6 border-t pt-5">
                    <h3 className="text-base font-semibold">More foster resources</h3>
                    <ul className="mt-3 space-y-2">
                      {additionalResources.map((resource) => (
                        <li key={resource.id} className="text-sm text-muted-foreground">
                          {resource.linkUrl ? (
                            <a href={resource.linkUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">{resource.linkLabel || resource.title}</a>
                          ) : <span className="font-semibold text-foreground">{resource.title}</span>}
                          {resource.description && <span>: {resource.description}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            </div>
        </div>
      </section>
    </div>
  );
}
