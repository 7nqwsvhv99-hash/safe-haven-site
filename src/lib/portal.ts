import "server-only";
import { hasGeneralVolunteerParticipation, isAssignedVeterinarian } from "./portal-participation";
import {canManageOnboarding} from "./onboarding-policy";
import { getSafeHavenAirtableConfig } from "./airtable-config";

import { currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

const TABLE_KEYS = ["portalAccess","announcements","publicAnnouncements","publicShelterHours","publicHoursExceptions","currentNeeds","volunteers","volunteerHours","volunteerShifts","volunteerOpportunityRequests","clinicMembers","clinicDates","clinicResponses","vetClinicPreferences","inventory","events","eventTicketOptions","eventReservations","eventVolunteerInvitations","volunteerApplications","fosterApplications","fosterPlacements","animals","medicalRecords","clinicalLabResults","fosterResources","fosterUpdates","housingLocations","dailyCare","medicationSchedules","adoptionApplications","adoptions","documents","animalIntakes","surrenderRequests","inventoryTransactions","staffTasks","staffSchedule","recurringShifts","scheduleRequests","scheduleExceptions","coverageOffers","timeEntries","shiftChecklist","contactMessages","testimonials","newsletterSubscribers","donations","donors","people","contactLog","publishedTrainingMaterial"] as const;
type TableKey = typeof TABLE_KEYS[number];
const TABLES = new Proxy({} as Record<TableKey,string>, { get: (_target,key) => {
  if (typeof key !== "string" || !TABLE_KEYS.includes(key as TableKey)) return undefined;
  const value = key === "medicationSchedules"
    ? getSafeHavenAirtableConfig().tables[key] || "tblyJnFjMd30c4kgR"
    : key === "clinicalLabResults"
      ? getSafeHavenAirtableConfig().tables[key] || "tbltCLSUkfvPAaqK6"
    : getSafeHavenAirtableConfig().tables[key];
  if (!value) throw new Error(`Airtable table configuration is missing for ${key}.`);
  return value;
} });

export type PortalRole = "Volunteer" | "Foster" | "Clinic Team" | "Clinic Scheduler" | "Staff" | "Medical" | "Volunteer Coordinator" | "Shelter Manager" | "Executive Director" | "Board" | "Administrator";

type AirtableRecord = {
  id: string;
  fields: Record<string, unknown>;
};

function asText(value: unknown) {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown) {
  return typeof value === "number" ? value : null;
}

function asStrings(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

function safeDate(value: unknown) {
  const text = asText(value);
  if (!text) return "";
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? "" : text;
}

async function airtableList(
  tableId: string,
  fields: string[],
  options?: { sort?: { field: string; direction?: "asc" | "desc" }[]; filterByFormula?: string }
) {
  const token = process.env.AIRTABLE_ACCESS_TOKEN;
  if (!token) throw new Error("AIRTABLE_ACCESS_TOKEN is missing");

  const records: AirtableRecord[] = [];
  let offset: string | undefined;

  do {
    const params = new URLSearchParams();
    params.set("pageSize", "100");
    fields.forEach((field) => params.append("fields[]", field));
    if (options?.filterByFormula) params.set("filterByFormula", options.filterByFormula);
    options?.sort?.forEach((sort, index) => {
      params.append(`sort[${index}][field]`, sort.field);
      params.append(`sort[${index}][direction]`, sort.direction || "asc");
    });
    if (offset) params.set("offset", offset);

    const response = await fetch(
      `https://api.airtable.com/v0/${getSafeHavenAirtableConfig().baseId}/${tableId}?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }
    );

    const result = await response.json();
    if (!response.ok) {
      console.error("Portal Airtable read error", { tableId, result });
      throw new Error("Could not load portal data");
    }

    records.push(...((result.records || []) as AirtableRecord[]));
    offset = result.offset;
  } while (offset);

  return records;
}

export async function getPortalContext() {
  const user = await currentUser();
  if (!user) redirect("/sign-in");

  const emails = user.emailAddresses.map((item) => normalizeEmail(item.emailAddress));
  const primaryEmail =
    normalizeEmail(
      user.emailAddresses.find((item) => item.id === user.primaryEmailAddressId)?.emailAddress ||
        user.emailAddresses[0]?.emailAddress ||
        ""
    );

  const accessRecords = await airtableList(TABLES.portalAccess, [
    "Email",
    "Display Name",
    "Roles",
    "Active",
    "Shelter Position",
  ]);

  const access = accessRecords.find((record) => {
    const email = normalizeEmail(asText(record.fields.Email));
    return email && email === primaryEmail && Boolean(record.fields.Active);
  });

  const assignedRoles = asStrings(access?.fields.Roles) as PortalRole[];

  const [volunteers, clinicMembers, fosterApplications] = await Promise.all([
    airtableList(TABLES.volunteers, ["Volunteer Name", "Email", "Status", "Volunteer Areas", "Application Interests / Experience"]),
    airtableList(TABLES.clinicMembers, ["Team Member Name", "Email", "Active"]),
    airtableList(TABLES.fosterApplications, ["Email", "Status"]),
  ]);

  const matchedVolunteerRecord = volunteers.find(
    (record) =>
      normalizeEmail(asText(record.fields.Email)) === primaryEmail &&
      asText(record.fields.Status) === "Active"
  );
  const matchedClinicMemberRecord = clinicMembers.find(
    (record) =>
      normalizeEmail(asText(record.fields.Email)) === primaryEmail &&
      Boolean(record.fields.Active)
  );
  const matchedVolunteer = Boolean(matchedVolunteerRecord) && hasGeneralVolunteerParticipation(
    asText(matchedVolunteerRecord?.fields["Application Interests / Experience"]),
    asStrings(matchedVolunteerRecord?.fields["Volunteer Areas"])
  );
  const matchedClinicMember = Boolean(matchedClinicMemberRecord);
  const matchedFoster = fosterApplications.some(
    (record) =>
      normalizeEmail(asText(record.fields.Email)) === primaryEmail &&
      asText(record.fields.Status) === "Approved"
  );

  const roleSet = new Set<PortalRole>(assignedRoles);
  const shelterPosition = asText(access?.fields["Shelter Position"]).trim().toLowerCase();
  if (["shelter manager", "animal welfare manager"].includes(shelterPosition)) roleSet.add("Shelter Manager");
  if (shelterPosition === "executive director") roleSet.add("Executive Director");
  if (matchedVolunteer) roleSet.add("Volunteer");
  else roleSet.delete("Volunteer");
  if (matchedFoster) roleSet.add("Foster");
  if (matchedClinicMember) roleSet.add("Clinic Team");
  const roles = Array.from(roleSet);
  const isAdministrator = roles.includes("Administrator");
  const isBoard = roles.includes("Board");
  const operationalRoles = roles.filter((role) => !["Board", "Administrator"].includes(role));
  const isBoardOnly = isBoard && !isAdministrator && operationalRoles.length === 0;

  return {
    userId: user.id,
    email: primaryEmail,
    displayName:
      asText(access?.fields["Display Name"]) ||
      asText(matchedClinicMemberRecord?.fields["Team Member Name"]) ||
      asText(matchedVolunteerRecord?.fields["Volunteer Name"]) ||
      [user.firstName, user.lastName].filter(Boolean).join(" ") ||
      primaryEmail,
    roles,
    accessRecordId: access?.id || null,
    hasAccess: roles.length > 0,
    canVolunteer: isAdministrator || isBoard || roles.includes("Volunteer"),
    canFoster: isAdministrator || isBoard || roles.includes("Foster"),
    canClinic: isAdministrator || isBoard || roles.includes("Clinic Team"),
    canStaff: isAdministrator || isBoard || roles.includes("Staff") || roles.includes("Shelter Manager") || roles.includes("Executive Director"),
    canMedical: isAdministrator || roles.includes("Medical") || roles.includes("Shelter Manager") || roles.includes("Executive Director"),
    canOnboard: canManageOnboarding(roles),
    canViewOnboarding: isBoard || canManageOnboarding(roles),
    isBoard,
    isBoardOnly,
    isAdministrator,
  };
}

export async function requirePortalRole(
  role: Exclude<PortalRole, "Administrator" | "Board">,
  mode: "read" | "write" = "read"
) {
  const context = await getPortalContext();
  if (!context.hasAccess) redirect("/portal");

  const allowed =
    context.isAdministrator ||
    (mode === "read" && context.isBoard && role !== "Medical") ||
    (role === "Volunteer" && context.roles.includes("Volunteer")) ||
    (role === "Foster" && context.roles.includes("Foster")) ||
    (role === "Clinic Team" && context.roles.includes("Clinic Team")) ||
    (role === "Staff" && (context.roles.includes("Staff") || context.roles.includes("Shelter Manager") || context.roles.includes("Executive Director") || (mode === "read" && context.roles.includes("Medical")))) ||
    (role === "Executive Director" && context.roles.includes("Executive Director")) ||
    (role === "Medical" && (context.roles.includes("Medical") || (mode === "read" && (context.roles.includes("Shelter Manager") || context.roles.includes("Executive Director")))));
  if (!allowed) redirect("/portal");
  return context;
}

export async function requireAdministrator() {
  const context = await getPortalContext();
  if (!context.isAdministrator) redirect("/portal");
  return context;
}

export async function requireAdministratorOrBoard() {
  const context = await getPortalContext();
  if (!context.isAdministrator && !context.isBoard) redirect("/portal");
  return context;
}

export async function getPortalAccessRecords() {
  const records = await airtableList(TABLES.portalAccess, [
    "Email",
    "Display Name",
    "Roles",
    "Active",
    "Notes",
    "Shelter Position",
  ]);

  return records
    .map((record) => ({
      id: record.id,
      email: asText(record.fields.Email),
      displayName: asText(record.fields["Display Name"]),
      roles: asStrings(record.fields.Roles) as PortalRole[],
      active: Boolean(record.fields.Active),
      notes: asText(record.fields.Notes),
      shelterPosition: asText(record.fields["Shelter Position"]),
    }))
    .sort((a, b) => (a.displayName || a.email).localeCompare(b.displayName || b.email));
}

export async function getPortalAnnouncements(roles: PortalRole[]) {
  const records = await airtableList(
    TABLES.announcements,
    ["Title", "Audience", "Status", "Message", "Publish Date", "Expires", "Priority", "CTA Label", "CTA URL", "Display Order"],
    { sort: [{ field: "Display Order", direction: "asc" }] }
  );
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return records
    .filter((record) => asText(record.fields.Status) === "Published")
    .filter((record) => {
      const audience = asStrings(record.fields.Audience);
      return audience.includes("All") || audience.some((item) => roles.includes(item as PortalRole));
    })
    .filter((record) => {
      const start = safeDate(record.fields["Publish Date"]);
      const end = safeDate(record.fields.Expires);
      if (start && new Date(start) > today) return false;
      if (end && new Date(end) < today) return false;
      return true;
    })
    .map((record) => ({
      id: record.id,
      title: asText(record.fields.Title),
      message: asText(record.fields.Message),
      priority: asText(record.fields.Priority) || "Normal",
      ctaLabel: asText(record.fields["CTA Label"]),
      ctaUrl: asText(record.fields["CTA URL"]),
    }));
}

export async function getCurrentNeeds(forVolunteers = false) {
  const records = await airtableList(
    TABLES.currentNeeds,
    ["Need", "Area", "Status", "Priority", "Details", "Quantity / Goal", "Show to Volunteers", "CTA Label", "CTA URL", "Display Order"],
    { sort: [{ field: "Display Order", direction: "asc" }] }
  );

  return records
    .filter((record) => asText(record.fields.Status) === "Active")
    .filter((record) => !forVolunteers || Boolean(record.fields["Show to Volunteers"]))
    .map((record) => ({
      id: record.id,
      need: asText(record.fields.Need),
      area: asText(record.fields.Area),
      priority: asText(record.fields.Priority) || "Normal",
      details: asText(record.fields.Details),
      goal: asText(record.fields["Quantity / Goal"]),
      ctaLabel: asText(record.fields["CTA Label"]),
      ctaUrl: asText(record.fields["CTA URL"]),
    }));
}

export async function getVolunteerPortalData(email: string) {
  const volunteers = await airtableList(TABLES.volunteers, [
    "Volunteer Name",
    "Email",
    "Status",
    "Volunteer Areas",
    "Application Interests / Experience",
  ]);
  const volunteer = volunteers.find(
    (record) =>
      normalizeEmail(asText(record.fields.Email)) === normalizeEmail(email) &&
      asText(record.fields.Status) === "Active"
  );

  if (!volunteer) {
    return { volunteer: null, shifts: [], hours: [], announcements: [], needs: [], opportunityRequests: [], eventInvitations: [], openEventShifts: [] };
  }

  const [shifts, hours, announcements, needs, opportunityRequests, eventInvitations, eventRecords] = await Promise.all([
    airtableList(
      TABLES.volunteerShifts,
      ["Shift", "Volunteer", "Start Date & Time", "End Date & Time", "Area", "Status", "Location", "Notes", "Event", "Capacity"],
      { sort: [{ field: "Start Date & Time", direction: "asc" }] }
    ),
    airtableList(
      TABLES.volunteerHours,
      ["Date", "Volunteer", "Hours", "Volunteer Activity", "Notes"],
      { sort: [{ field: "Date", direction: "desc" }] }
    ),
    getPortalAnnouncements(["Volunteer"]),
    getCurrentNeeds(true),
    airtableList(
      TABLES.volunteerOpportunityRequests,
      ["Volunteer", "Opportunity", "Request Status", "Submitted At", "Volunteer Note", "Staff Note", "Reviewed At"],
      { sort: [{ field: "Submitted At", direction: "desc" }] }
    ),
    airtableList(
      TABLES.eventVolunteerInvitations,
      ["Invitation ID", "Event", "Shift", "Volunteer", "Status", "Invited At", "Notes", "Volunteer Notice", "Invited By"]
    ),
    airtableList(TABLES.events,["Event Name","Event Status","Publish on Website","Start Date & Time","End Date & Time","Volunteers Needed","Location Name"]),
  ]);

  const now = Date.now();

  return {
    volunteer: {
      id: volunteer.id,
      name: asText(volunteer.fields["Volunteer Name"]),
      areas: asStrings(volunteer.fields["Volunteer Areas"]),
      applicationInterests: asText(volunteer.fields["Application Interests / Experience"]),
    },
    shifts: shifts
      .filter((record) => asStrings(record.fields.Volunteer).includes(volunteer.id))
      .filter((record) => asText(record.fields.Status) !== "Cancelled")
      .filter((record) => {
        const end = safeDate(record.fields["End Date & Time"]) || safeDate(record.fields["Start Date & Time"]);
        return !end || new Date(end).getTime() >= now;
      })
      .slice(0, 12)
      .map((record) => ({
        id: record.id,
        shift: asText(record.fields.Shift),
        start: safeDate(record.fields["Start Date & Time"]),
        end: safeDate(record.fields["End Date & Time"]),
        area: asText(record.fields.Area),
        status: asText(record.fields.Status),
        location: asText(record.fields.Location),
        notes: asText(record.fields.Notes),
      })),
    hours: hours
      .filter((record) => asStrings(record.fields.Volunteer).includes(volunteer.id))
      .slice(0, 8)
      .map((record) => ({
        id: record.id,
        date: safeDate(record.fields.Date),
        hours: asNumber(record.fields.Hours),
        activity: asText(record.fields["Volunteer Activity"]),
        notes: asText(record.fields.Notes),
      })),
    opportunityRequests: opportunityRequests
      .filter((record) => asStrings(record.fields.Volunteer).includes(volunteer.id))
      .map((record) => ({
        id: record.id,
        opportunity: asText(record.fields.Opportunity),
        status: asText(record.fields["Request Status"]),
        submittedAt: safeDate(record.fields["Submitted At"]),
        volunteerNote: asText(record.fields["Volunteer Note"]),
        staffNote: asText(record.fields["Staff Note"]),
        reviewedAt: safeDate(record.fields["Reviewed At"]),
      })),
    eventInvitations: eventInvitations
      .filter((record) => asStrings(record.fields.Volunteer).includes(volunteer.id))
      .filter((record) => ["Invited", "Accepted", "Reconfirmation Required"].includes(asText(record.fields.Status)) || Boolean(asText(record.fields["Volunteer Notice"])))
      .map((record) => {
        const shift = shifts.find((item) => asStrings(record.fields.Shift).includes(item.id));
        const eventIds = [...asStrings(record.fields.Event), ...(shift ? asStrings(shift.fields.Event) : [])];
        const event = eventRecords.find((item) => eventIds.includes(item.id));
        return {
          id: record.id,
          status: asText(record.fields.Status),
          invitedAt: safeDate(record.fields["Invited At"]),
          notes: asText(record.fields.Notes),
          notice: asText(record.fields["Volunteer Notice"]),
          invitationKey: asText(record.fields["Invitation ID"]),
          eventName: asText(event?.fields["Event Name"]),
          shift: shift ? {
            id: shift.id,
            title: asText(shift.fields.Shift),
            start: safeDate(shift.fields["Start Date & Time"]),
            end: safeDate(shift.fields["End Date & Time"]),
            location: asText(shift.fields.Location),
            status: asText(shift.fields.Status),
          } : null,
        };
      })
      .filter((item) => item.shift && ((item.shift.status !== "Cancelled" && (!item.shift.end || Date.parse(item.shift.end) >= now)) || Boolean(item.notice))),
    openEventShifts: shifts
      .filter((shift) => asText(shift.fields.Status) !== "Cancelled")
      .filter((shift) => {
        const end=safeDate(shift.fields["End Date & Time"]),start=safeDate(shift.fields["Start Date & Time"]);
        return (!end||Date.parse(end)>=now)&&(!start||Date.parse(start)>=now);
      })
      .map((shift) => {
        const eventId=asStrings(shift.fields.Event)[0];
        const event=eventRecords.find((row)=>row.id===eventId);
        const capacity=Math.max(1,Math.floor(asNumber(shift.fields.Capacity)||3));
        const activeForShift=eventInvitations.filter((row)=>asStrings(row.fields.Shift).includes(shift.id)&&["Invited","Accepted","Reconfirmation Required"].includes(asText(row.fields.Status)));
        return {id:shift.id,title:asText(shift.fields.Shift),start:safeDate(shift.fields["Start Date & Time"]),end:safeDate(shift.fields["End Date & Time"]),location:asText(shift.fields.Location),eventId,eventName:asText(event?.fields["Event Name"]),capacity,available:Math.max(0,capacity-activeForShift.length),activeForVolunteer:activeForShift.some((row)=>asStrings(row.fields.Volunteer).includes(volunteer.id)),published:Boolean(event?.fields["Publish on Website"])&&asText(event?.fields["Event Status"])==="Published"&&Boolean(event?.fields["Volunteers Needed"])};
      })
      .filter((shift)=>shift.published&&shift.available>0&&!shift.activeForVolunteer),
    announcements,
    needs,
  };
}


export async function getFosterPortalData(email: string) {
  const applications = await airtableList(TABLES.fosterApplications, [
    "First Name",
    "Last Name",
    "Email",
    "Status",
    "Preferred Contact",
    "Phone",
    "Foster Placements",
  ]);

  const application = applications.find(
    (record) =>
      normalizeEmail(asText(record.fields.Email)) === normalizeEmail(email) &&
      asText(record.fields.Status) === "Approved"
  );

  const resourcesPromise = airtableList(
    TABLES.fosterResources,
    ["Title", "Category", "Description", "Link Label", "Link URL", "Active", "Display Order"],
    { sort: [{ field: "Display Order", direction: "asc" }] }
  );

  if (!application) {
    const resources = await resourcesPromise;
    const announcements = await getPortalAnnouncements(["Foster"]);
    return {
      foster: null,
      placements: [],
      announcements,
      resources: resources
        .filter((record) => Boolean(record.fields.Active))
        .map((record) => ({
          id: record.id,
          title: asText(record.fields.Title),
          category: asText(record.fields.Category),
          description: asText(record.fields.Description),
          linkLabel: asText(record.fields["Link Label"]),
          linkUrl: asText(record.fields["Link URL"]),
        })),
    };
  }

  const [placements, animals, resources, fosterUpdates, announcements] = await Promise.all([
    airtableList(
      TABLES.fosterPlacements,
      [
        "Foster Placement ID",
        "Animal",
        "Foster Application",
        "Placement Status",
        "Placement Type",
        "Start Date",
        "Expected End Date",
        "Next Check-In Date",
        "Check-In Status",
        "Care Instructions / Notes",
        "Foster Update Notes",
      ],
      { sort: [{ field: "Start Date", direction: "desc" }] }
    ),
    airtableList(TABLES.animals, [
      "Pet Name",
      "Species",
      "Current Age Display",
      "Breed",
      "Medical Summary",
      "Primary Photo",
      "Adoption Status",
    ]),
    resourcesPromise,
    airtableList(
      TABLES.fosterUpdates,
      [
        "Update ID",
        "Foster Placement",
        "Animal",
        "Submitted By",
        "Submitted At",
        "Update Type",
        "General Progress",
        "Appetite / Eating",
        "Behavior",
        "Medication / Treatment Update",
        "Supply Need",
        "Health Concern",
        "Behavior Concern",
        "Unable to Continue Placement",
        "Needs Staff Attention",
        "Priority",
        "Photos",
        "Staff Response",
        "Resolution Status",
      ],
      { sort: [{ field: "Submitted At", direction: "desc" }] }
    ),
    getPortalAnnouncements(["Foster"]),
  ]);

  const animalById = new Map(animals.map((record) => [record.id, record]));

  function attachmentUrl(value: unknown) {
    if (!Array.isArray(value)) return "";
    const first = value[0] as { url?: unknown } | undefined;
    return typeof first?.url === "string" ? first.url : "";
  }

  const fosterPlacements = placements
    .filter((record) => asStrings(record.fields["Foster Application"]).includes(application.id))
    .filter((record) => !["Completed", "Cancelled"].includes(asText(record.fields["Placement Status"])))
    .map((record) => {
      const animalIds = asStrings(record.fields.Animal);
      const placementAnimals = animalIds.map((id) => {
        const animal = animalById.get(id);
        return {
          id,
          name: asText(animal?.fields["Pet Name"]),
          species: asText(animal?.fields.Species),
          age: asText(animal?.fields["Current Age Display"]),
          breed: asText(animal?.fields.Breed),
          medicalSummary: asText(animal?.fields["Medical Summary"]),
          adoptionStatus: asText(animal?.fields["Adoption Status"]),
          photoUrl: attachmentUrl(animal?.fields["Primary Photo"]),
        };
      });

      return {
        id: record.id,
        placementId: asText(record.fields["Foster Placement ID"]),
        status: asText(record.fields["Placement Status"]),
        type: asText(record.fields["Placement Type"]),
        startDate: safeDate(record.fields["Start Date"]),
        expectedEndDate: safeDate(record.fields["Expected End Date"]),
        nextCheckInDate: safeDate(record.fields["Next Check-In Date"]),
        checkInStatus: asText(record.fields["Check-In Status"]),
        careInstructions: asText(record.fields["Care Instructions / Notes"]),
        updateNotes: asText(record.fields["Foster Update Notes"]),
        animals: placementAnimals,
        updates: fosterUpdates
          .filter((update) => asStrings(update.fields["Foster Placement"]).includes(record.id))
          .slice(0, 8)
          .map((update) => ({
            id: update.id,
            updateId: asText(update.fields["Update ID"]),
            submittedAt: safeDate(update.fields["Submitted At"]),
            submittedBy: asText(update.fields["Submitted By"]),
            updateType: asText(update.fields["Update Type"]),
            generalProgress: asText(update.fields["General Progress"]),
            appetite: asText(update.fields["Appetite / Eating"]),
            behavior: asText(update.fields.Behavior),
            medication: asText(update.fields["Medication / Treatment Update"]),
            supplyNeed: asText(update.fields["Supply Need"]),
            healthConcern: asText(update.fields["Health Concern"]),
            behaviorConcern: asText(update.fields["Behavior Concern"]),
            unableToContinue: Boolean(update.fields["Unable to Continue Placement"]),
            needsStaffAttention: Boolean(update.fields["Needs Staff Attention"]),
            priority: asText(update.fields.Priority),
            photos: Array.isArray(update.fields.Photos)
              ? (update.fields.Photos as { url?: unknown; filename?: unknown }[])
                  .map((photo) => ({
                    url: typeof photo.url === "string" ? photo.url : "",
                    filename: typeof photo.filename === "string" ? photo.filename : "Foster update photo",
                  }))
                  .filter((photo) => photo.url)
              : [],
            staffResponse: asText(update.fields["Staff Response"]),
            resolutionStatus: asText(update.fields["Resolution Status"]),
          })),
      };
    });

  return {
    foster: {
      id: application.id,
      name: [asText(application.fields["First Name"]), asText(application.fields["Last Name"])].filter(Boolean).join(" "),
      email: asText(application.fields.Email),
      phone: asText(application.fields.Phone),
      preferredContact: asText(application.fields["Preferred Contact"]),
    },
    placements: fosterPlacements,
    announcements,
    resources: resources
      .filter((record) => Boolean(record.fields.Active))
      .map((record) => ({
        id: record.id,
        title: asText(record.fields.Title),
        category: asText(record.fields.Category),
        description: asText(record.fields.Description),
        linkLabel: asText(record.fields["Link Label"]),
        linkUrl: asText(record.fields["Link URL"]),
      })),
  };
}

export async function getClinicPortalData(email: string) {
  const members = await airtableList(TABLES.clinicMembers, [
    "Team Member Name",
    "Role",
    "Email",
    "Active",
    "Volunteer Skills",
  ]);
  const member = members.find(
    (record) =>
      normalizeEmail(asText(record.fields.Email)) === normalizeEmail(email) &&
      Boolean(record.fields.Active)
  );

  if (!member) {
    return { member: null, dates: [], vetPreferences: [], teamDates: [], announcements: [], inventory: [], trainingResources: [] };
  }

  const [dates, responses, announcements, inventory, vetPreferences, trainingResources] = await Promise.all([
    airtableList(
      TABLES.clinicDates,
      ["Clinic Date", "Clinic Type", "ClinicDay Session Type", "Scheduling Stage", "Volunteer Target", "Confirmed Veterinarians", "Confirmed Vet Techs", "Confirmed Clinic Volunteers", "Staffing Alert", "Veterinarian Preference"],
      { sort: [{ field: "Clinic Date", direction: "asc" }] }
    ),
    airtableList(TABLES.clinicResponses, [
      "Clinic Date",
      "Team Member",
      "Team Member Name",
      "Initial Response",
      "One-Week Reconfirmation",
      "Final Attendance Plan",
      "Confirmed Vet Score",
      "Confirmed Vet Tech Score",
      "Confirmed Volunteer Score",
      "Availability Clinic Date",
      "Computed Attendance Plan",
      "Clinic Assignment",
      "Clinic Assignments",
      "Notes",
    ]),
    getPortalAnnouncements(["Clinic Team"]),
    airtableList(TABLES.inventory, [
      "Item Name",
      "Area",
      "Category",
      "Unit of Measure",
      "Reorder Point",
      "Target Quantity",
      "Suggested Reorder Quantity",
      "Preferred Vendor",
      "Purchase URL",
      "Typical Unit Cost",
      "Responsible Person",
      "Responsible Email",
      "Track Lot / Expiration",
      "Last Counted At",
      "Last Counted By",
      "Recommended Reorder Quantity",
      "Suspend Automatic Reorder",
      "ClinicDay Opened Bottles",
      "ClinicDay Opened Volume (mL)",
      "ClinicDay Total Volume (mL)",
      "ClinicDay Drug Sync At",
      "Notes",
      "Current Quantity",
      "Inventory Status",
      "Reorder Request Status",
      "Reorder Requested At",
      "Reorder Requested By",
      "Reorder Reason",
      "Active",
    ]),
    airtableList(
      TABLES.vetClinicPreferences,
      ["Veterinarian", "Preferred Clinic Date", "Preferred Clinic Type", "Preferred Start Time", "Preferred End Time", "Preference Status", "Notes", "Submitted At", "Clinic Staffing Date"],
      { sort: [{ field: "Preferred Clinic Date", direction: "asc" }] }
    ),
    airtableList(
      TABLES.publishedTrainingMaterial,
      ["Title", "Resource Type", "Clinic Role/Category", "Description", "Video or Document URL", "Display Order", "Published"],
      { sort: [{ field: "Display Order", direction: "asc" }] }
    ),
  ]);

  const vetPreferenceById = new Map(
    vetPreferences.map((record) => [
      record.id,
      {
        startTime: asText(record.fields["Preferred Start Time"]),
        endTime: asText(record.fields["Preferred End Time"]),
      },
    ])
  );

  function clinicTimes(record: AirtableRecord) {
    const preferenceId = asStrings(record.fields["Veterinarian Preference"])[0];
    const preference = preferenceId ? vetPreferenceById.get(preferenceId) : undefined;
    if (preference?.startTime && preference?.endTime) return preference;

    const type = asText(record.fields["ClinicDay Session Type"]) || asText(record.fields["Clinic Type"]);
    return type === "Full Day"
      ? { startTime: "08:00", endTime: "18:00" }
      : { startTime: "09:00", endTime: "14:00" };
  }

  const dateById = new Map(
    dates.map((record) => {
      const times = clinicTimes(record);
      return [
        record.id,
        {
          id: record.id,
          date: safeDate(record.fields["Clinic Date"]),
          type: asText(record.fields["ClinicDay Session Type"]) || asText(record.fields["Clinic Type"]),
          stage: asText(record.fields["Scheduling Stage"]),
          alert: asText(record.fields["Staffing Alert"]),
          startTime: times.startTime,
          endTime: times.endTime,
        },
      ];
    })
  );
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

  const confirmedNamesByDate = new Map<string, {
    veterinarians: string[];
    vetTechs: string[];
    assignments: Record<string, string[]>;
  }>();
  const notesByDate = new Map<string, { name: string; text: string }[]>();
  const volunteerMemberIds = new Set(members
    .filter((record) => asText(record.fields.Role) === "Clinic Volunteer")
    .map((record) => record.id));
  responses.forEach((response) => {
    const names = asStrings(response.fields["Team Member Name"]);
    if (!names.length) return;

    asStrings(response.fields["Clinic Date"]).forEach((dateId) => {
      const note = asText(response.fields.Notes).trim();
      if (note && asStrings(response.fields["Team Member"]).some((id) => volunteerMemberIds.has(id))) {
        const existingNotes = notesByDate.get(dateId) || [];
        existingNotes.push({ name: names.join(", "), text: note });
        notesByDate.set(dateId, existingNotes);
      }
      const confirmed = confirmedNamesByDate.get(dateId) || { veterinarians: [], vetTechs: [], assignments: {} };
      if ((asNumber(response.fields["Confirmed Vet Score"]) || 0) > 0) {
        confirmed.veterinarians.push(...names);
      }
      if ((asNumber(response.fields["Confirmed Vet Tech Score"]) || 0) > 0) {
        confirmed.vetTechs.push(...names);
      }
      if ((asNumber(response.fields["Confirmed Volunteer Score"]) || 0) > 0) {
        const assignments = asStrings(response.fields["Clinic Assignments"]);
        if (!assignments.length) {
          const legacyAssignment = asText(response.fields["Clinic Assignment"]);
          if (legacyAssignment) assignments.push(legacyAssignment);
        }
        assignments.forEach((assignment) => {
          if (assignment) confirmed.assignments[assignment] = [...(confirmed.assignments[assignment] || []), ...names];
        });
      }
      confirmedNamesByDate.set(dateId, confirmed);
    });
  });

  const memberResponses = responses
    .filter((record) => asStrings(record.fields["Team Member"]).includes(member.id))
    .flatMap((record) =>
      asStrings(record.fields["Clinic Date"]).map((dateId) => ({
        responseId: record.id,
        clinic: dateById.get(dateId),
        initialResponse: asText(record.fields["Initial Response"]),
        reconfirmation: asText(record.fields["One-Week Reconfirmation"]),
        finalPlan: asText(record.fields["Computed Attendance Plan"]),
        responseClinicDate: asText(record.fields["Availability Clinic Date"]),
        assignment: asText(record.fields["Clinic Assignment"]),
        assignments: (() => {
          const values = asStrings(record.fields["Clinic Assignments"]);
          if (values.length) return values;
          const legacy = asText(record.fields["Clinic Assignment"]);
          return legacy ? [legacy === "Front Room Support" ? "General Volunteer" : legacy] : [];
        })(),
        notes: asText(record.fields.Notes),
      }))
    )
    .filter((item) => item.clinic?.date && item.clinic.date.slice(0, 10) >= today && !["Cancelled", "Completed"].includes(item.clinic.stage))
    .filter((item) => asText(member.fields.Role) !== "Veterinarian" || isAssignedVeterinarian("Veterinarian", item.assignment, item.initialResponse))
    .sort((a, b) => new Date(a.clinic!.date).getTime() - new Date(b.clinic!.date).getTime());

  return {
    member: {
      id: member.id,
      name: asText(member.fields["Team Member Name"]),
      role: asText(member.fields.Role),
      skills: asStrings(member.fields["Volunteer Skills"]),
    },
    dates: memberResponses,
    vetPreferences: asText(member.fields.Role) === "Veterinarian"
      ? vetPreferences
          .filter((record) => asStrings(record.fields.Veterinarian).includes(member.id))
          .map((record) => ({
            id: record.id,
            preferredDate: safeDate(record.fields["Preferred Clinic Date"]),
            clinicType: asText(record.fields["Preferred Clinic Type"]) || "Full Day",
            startTime: asText(record.fields["Preferred Start Time"]),
            endTime: asText(record.fields["Preferred End Time"]),
            status: asText(record.fields["Preference Status"]) || "Submitted",
            notes: asText(record.fields.Notes),
            submittedAt: safeDate(record.fields["Submitted At"]),
          }))
      : [],
    teamDates: dates
      .filter((record) => {
        const date = safeDate(record.fields["Clinic Date"]);
        return date && date.slice(0, 10) >= today && !["Cancelled", "Completed"].includes(asText(record.fields["Scheduling Stage"]));
      })
      .map((record) => {
        const times = clinicTimes(record);
        return {
        id: record.id,
        date: safeDate(record.fields["Clinic Date"]),
        type: asText(record.fields["ClinicDay Session Type"]) || asText(record.fields["Clinic Type"]),
        stage: asText(record.fields["Scheduling Stage"]),
        startTime: times.startTime,
        endTime: times.endTime,
        veterinarianNames: confirmedNamesByDate.get(record.id)?.veterinarians || [],
        vetTechNames: confirmedNamesByDate.get(record.id)?.vetTechs || [],
        volunteerAssignments: confirmedNamesByDate.get(record.id)?.assignments || {},
        notes: (notesByDate.get(record.id) || []).sort((a, b) => a.name.localeCompare(b.name)),
        volunteers: asNumber(record.fields["Confirmed Clinic Volunteers"]),
        volunteerTarget: asNumber(record.fields["Volunteer Target"]),
        alert: asText(record.fields["Staffing Alert"]),
        };
      }),
    announcements,
    trainingResources: trainingResources
      .filter((record) => Boolean(record.fields.Published))
      .map((record) => ({
        id: record.id,
        title: asText(record.fields.Title),
        resourceType: asText(record.fields["Resource Type"]),
        categories: asStrings(record.fields["Clinic Role/Category"]),
        description: asText(record.fields.Description),
        url: asText(record.fields["Video or Document URL"]),
        displayOrder: asNumber(record.fields["Display Order"]) ?? 999,
      }))
      .sort((a, b) => a.displayOrder - b.displayOrder || a.title.localeCompare(b.title)),
    inventory: inventory
      .filter((record) => asText(record.fields.Area) === "Clinic" && Boolean(record.fields.Active))
      .map((record) => ({
        id: record.id,
        name: asText(record.fields["Item Name"]),
        category: asText(record.fields.Category),
        unit: asText(record.fields["Unit of Measure"]),
        current: asNumber(record.fields["Current Quantity"]),
        reorderPoint: asNumber(record.fields["Reorder Point"]),
        target: asNumber(record.fields["Target Quantity"]),
        suggestedReorder: asNumber(record.fields["Recommended Reorder Quantity"]),
        reorderSuspended: Boolean(record.fields["Suspend Automatic Reorder"]),
        drugOpened: asNumber(record.fields["ClinicDay Opened Bottles"]),
        drugOpenedVolume: asNumber(record.fields["ClinicDay Opened Volume (mL)"]),
        drugTotalVolume: asNumber(record.fields["ClinicDay Total Volume (mL)"]),
        drugSyncAt: safeDate(record.fields["ClinicDay Drug Sync At"]),
        lastCountedAt: safeDate(record.fields["Last Counted At"]),
        lastCountedBy: asText(record.fields["Last Counted By"]),
        vendor: asText(record.fields["Preferred Vendor"]),
        purchaseUrl: asText(record.fields["Purchase URL"]),
        unitCost: asNumber(record.fields["Typical Unit Cost"]),
        responsiblePerson: asText(record.fields["Responsible Person"]),
        responsibleEmail: asText(record.fields["Responsible Email"]),
        trackLotExpiration: Boolean(record.fields["Track Lot / Expiration"]),
        notes: asText(record.fields.Notes),
        status: asText(record.fields["Inventory Status"]),
        reorderStatus: asText(record.fields["Reorder Request Status"]),
        reorderRequestedAt: safeDate(record.fields["Reorder Requested At"]),
        reorderRequestedBy: asText(record.fields["Reorder Requested By"]),
        reorderReason: asText(record.fields["Reorder Reason"]),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true })),
  };
}

export async function getStaffPortalData() {
  const staffContext = await getPortalContext();
  const [needs, inventory, events, volunteerApps, announcements, fosterUpdates, medical] = await Promise.all([
    getCurrentNeeds(false),
    airtableList(TABLES.inventory, [
      "Item Name",
      "Area",
      "Category",
      "Unit of Measure",
      "Reorder Point",
      "Target Quantity",
      "Suggested Reorder Quantity",
      "Preferred Vendor",
      "Purchase URL",
      "Typical Unit Cost",
      "Responsible Person",
      "Responsible Email",
      "Track Lot / Expiration",
      "Notes",
      "Current Quantity",
      "Inventory Status",
      "Reorder Request Status",
      "Reorder Requested At",
      "Reorder Requested By",
      "Reorder Reason",
      "Active",
    ]),
    airtableList(
      TABLES.events,
      ["Event Name", "Event Status", "Start Date & Time", "Location Name", "Publish on Website"],
      { sort: [{ field: "Start Date & Time", direction: "asc" }] }
    ),
    staffContext.canOnboard ? airtableList(TABLES.volunteerApplications, [
      "Applicant Name",
      "Status",
      "Submitted At",
      "Next Follow-Up Date",
    ]) : Promise.resolve([]),
    getPortalAnnouncements(["Staff"]),
    airtableList(
      TABLES.fosterUpdates,
      [
        "Update ID",
        "Submitted By",
        "Submitted At",
        "Update Type",
        "General Progress",
        "Supply Need",
        "Health Concern",
        "Behavior Concern",
        "Unable to Continue Placement",
        "Needs Staff Attention",
        "Priority",
        "Staff Response",
        "Resolution Status",
      ],
      { sort: [{ field: "Submitted At", direction: "desc" }] }
    ),
    getMedicalPortalData(),
  ]);

  const now = Date.now();
  const activeInventory = inventory.filter((record) => Boolean(record.fields.Active) && asText(record.fields.Area) === "Shelter");
  const inventoryAttention = activeInventory.filter((record) => {
    const status = asText(record.fields["Inventory Status"]).toLowerCase();
    const reorderStatus = asText(record.fields["Reorder Request Status"]).toLowerCase();
    return ["low stock", "out of stock"].includes(status) || ["requested", "ordered"].includes(reorderStatus);
  });
  const inventoryNotCountedCount = activeInventory.filter(
    (record) => asText(record.fields["Inventory Status"]).toLowerCase() === "not counted"
  ).length;
  const highPriorityNeedsCount = needs.filter((need) => ["High", "Urgent"].includes(need.priority)).length;

  const upcomingEvents = events
    .filter((record) => {
      const date = safeDate(record.fields["Start Date & Time"]);
      return date && new Date(date).getTime() >= now && asText(record.fields["Event Status"]) !== "Cancelled";
    })
    .slice(0, 6)
    .map((record) => ({
      id: record.id,
      name: asText(record.fields["Event Name"]),
      status: asText(record.fields["Event Status"]),
      start: safeDate(record.fields["Start Date & Time"]),
      location: asText(record.fields["Location Name"]),
      published: Boolean(record.fields["Publish on Website"]),
    }));

  const volunteerFollowUps = volunteerApps.filter((record) => {
    const status = asText(record.fields.Status);
    return !["Approved", "Declined", "Closed"].includes(status);
  });

  const fosterAlerts = fosterUpdates
    .filter((record) => {
      const status = asText(record.fields["Resolution Status"]);
      return (
        !["Resolved", "Closed"].includes(status) &&
        (
          Boolean(record.fields["Needs Staff Attention"]) ||
          Boolean(record.fields["Unable to Continue Placement"]) ||
          ["High", "Urgent"].includes(asText(record.fields.Priority))
        )
      );
    })
    .map((record) => ({
      id: record.id,
      updateId: asText(record.fields["Update ID"]),
      submittedBy: asText(record.fields["Submitted By"]),
      submittedAt: safeDate(record.fields["Submitted At"]),
      updateType: asText(record.fields["Update Type"]),
      progress: asText(record.fields["General Progress"]),
      supplyNeed: asText(record.fields["Supply Need"]),
      healthConcern: asText(record.fields["Health Concern"]),
      behaviorConcern: asText(record.fields["Behavior Concern"]),
      unableToContinue: Boolean(record.fields["Unable to Continue Placement"]),
      priority: asText(record.fields.Priority) || "Normal",
      staffResponse: asText(record.fields["Staff Response"]),
      resolutionStatus: asText(record.fields["Resolution Status"]) || "New",
    }));

  return {
    announcements,
    needs,
    inventory: activeInventory.map((record) => ({
      id: record.id,
      name: asText(record.fields["Item Name"]),
      area: asText(record.fields.Area),
      category: asText(record.fields.Category),
      unit: asText(record.fields["Unit of Measure"]),
      current: asNumber(record.fields["Current Quantity"]),
      reorderPoint: asNumber(record.fields["Reorder Point"]),
      target: asNumber(record.fields["Target Quantity"]),
      suggestedReorder: asNumber(record.fields["Suggested Reorder Quantity"]),
      vendor: asText(record.fields["Preferred Vendor"]),
      purchaseUrl: asText(record.fields["Purchase URL"]),
      unitCost: asNumber(record.fields["Typical Unit Cost"]),
      responsiblePerson: asText(record.fields["Responsible Person"]),
      responsibleEmail: asText(record.fields["Responsible Email"]),
      trackLotExpiration: Boolean(record.fields["Track Lot / Expiration"]),
      notes: asText(record.fields.Notes),
      status: asText(record.fields["Inventory Status"]),
      reorderStatus: asText(record.fields["Reorder Request Status"]),
      reorderRequestedAt: safeDate(record.fields["Reorder Requested At"]),
      reorderRequestedBy: asText(record.fields["Reorder Requested By"]),
      reorderReason: asText(record.fields["Reorder Reason"]),
    })).sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true })),
    inventoryAttentionCount: inventoryAttention.length,
    inventoryNotCountedCount,
    highPriorityNeedsCount,
    upcomingEvents,
    fosterAlerts,
    fosterAlertCount: fosterAlerts.length,
    medical: {
      pendingReview: medical.pendingReview.slice(0, 5),
      pendingReviewCount: medical.pendingReview.length,
      recentRecords: medical.records.slice(0, 5),
      animals: medical.animals,
    },
    volunteerFollowUpCount: volunteerFollowUps.length,
    actionRequiredCount: highPriorityNeedsCount,
  };
}

export async function getMedicalPortalData() {
  const [animals, records, careAlerts, medicationSchedules, labResults] = await Promise.all([
    airtableList(
      TABLES.animals,
      ["Animal ID", "Pet Name", "Species", "Adoption Status", "Medical Summary"],
      { sort: [{ field: "Pet Name", direction: "asc" }] }
    ),
    airtableList(
      TABLES.medicalRecords,
      [
        "Animal",
        "Date / Time",
        "Record Type",
        "Clinical Event Type",
        "Clinical Status",
        "Source",
        "Provider / Veterinarian",
        "Clinic / Facility",
        "Reason / Complaint",
        "Assessment / Diagnosis",
        "Treatment / Procedure",
        "Medication / Product",
        "Dose / Route / Frequency",
        "Vaccine / Preventative",
        "Next Due Date",
        "Weight (lb)",
        "Follow-Up Required",
        "Follow-Up Date",
        "Notes",
        "Medical Documents",
        "Follow-Up Status",
        "Needs Veterinarian Review",
        "Veterinary Review Status",
        "Entered By Role",
      ],
      { sort: [{ field: "Date / Time", direction: "desc" }] }
    ),
    airtableList(TABLES.dailyCare, ["Alert Level", "Alert Status"]),
    airtableList(TABLES.medicationSchedules, [
      "Schedule Name", "Animal", "Medication / Product", "Dose", "Route", "Timing", "Interval Hours",
      "Next Dose Due", "Schedule Type", "Status", "Instructions", "Created By",
    ], { sort: [{ field: "Next Dose Due", direction: "asc" }] }),
    airtableList(TABLES.clinicalLabResults, [
      "Medical Record", "Test / Panel", "Analyte", "Result Value", "Numeric Value", "Unit",
      "Reference Range", "Reference Low", "Reference High", "Flag", "Resulted At", "Result Notes",
    ], { sort: [{ field: "Resulted At", direction: "desc" }] }),
  ]);

  const animalById = new Map(
    animals.map((record) => [
      record.id,
      {
        id: record.id,
        animalId: asText(record.fields["Animal ID"]),
        name: asText(record.fields["Pet Name"]),
        species: asText(record.fields.Species),
        status: asText(record.fields["Adoption Status"]),
        medicalSummary: asText(record.fields["Medical Summary"]),
      },
    ])
  );

  const mappedLabResults = labResults.map((record) => ({
    id: record.id,
    medicalRecordId: asStrings(record.fields["Medical Record"])[0] || "",
    testPanel: asText(record.fields["Test / Panel"]),
    analyte: asText(record.fields.Analyte),
    resultValue: asText(record.fields["Result Value"]),
    numericValue: asNumber(record.fields["Numeric Value"]),
    unit: asText(record.fields.Unit),
    referenceRange: asText(record.fields["Reference Range"]),
    referenceLow: asNumber(record.fields["Reference Low"]),
    referenceHigh: asNumber(record.fields["Reference High"]),
    flag: asText(record.fields.Flag),
    resultedAt: safeDate(record.fields["Resulted At"]),
    notes: asText(record.fields["Result Notes"]),
  }));

  const mappedRecords = records.map((record) => {
    const animal = animalById.get(asStrings(record.fields.Animal)[0]);
    return {
      id: record.id,
      animal,
      dateTime: safeDate(record.fields["Date / Time"]),
      recordType: asText(record.fields["Record Type"]),
      clinicalEventType: asText(record.fields["Clinical Event Type"]),
      clinicalStatus: asText(record.fields["Clinical Status"]),
      source: asText(record.fields.Source),
      provider: asText(record.fields["Provider / Veterinarian"]),
      clinicFacility: asText(record.fields["Clinic / Facility"]),
      reason: asText(record.fields["Reason / Complaint"]),
      assessment: asText(record.fields["Assessment / Diagnosis"]),
      treatment: asText(record.fields["Treatment / Procedure"]),
      medication: asText(record.fields["Medication / Product"]),
      dose: asText(record.fields["Dose / Route / Frequency"]),
      vaccine: asText(record.fields["Vaccine / Preventative"]),
      nextDueDate: safeDate(record.fields["Next Due Date"]),
      weight: asNumber(record.fields["Weight (lb)"]),
      followUpRequired: Boolean(record.fields["Follow-Up Required"]),
      followUpDate: safeDate(record.fields["Follow-Up Date"]),
      notes: asText(record.fields.Notes),
      labResults: mappedLabResults.filter((result) => result.medicalRecordId === record.id),
      documents: Array.isArray(record.fields["Medical Documents"]) ? (record.fields["Medical Documents"] as { url?: unknown; filename?: unknown }[]).map((file) => ({ url: asText(file.url), filename: asText(file.filename) || "Medical document" })).filter((file) => file.url) : [],
      followUpStatus: asText(record.fields["Follow-Up Status"]),
      needsVeterinarianReview: Boolean(record.fields["Needs Veterinarian Review"]),
      veterinaryReviewStatus: asText(record.fields["Veterinary Review Status"]),
      enteredByRole: asText(record.fields["Entered By Role"]),
    };
  });

  return {
    animals: Array.from(animalById.values()).filter((animal) => animal.name),
    records: mappedRecords,
    medicationSchedules: medicationSchedules.map((record) => ({
      id: record.id,
      animal: animalById.get(asStrings(record.fields.Animal)[0]),
      medication: asText(record.fields["Medication / Product"]),
      dose: asText(record.fields.Dose),
      route: asText(record.fields.Route),
      timing: asText(record.fields.Timing),
      intervalHours: asNumber(record.fields["Interval Hours"]),
      nextDoseDue: safeDate(record.fields["Next Dose Due"]),
      scheduleType: asText(record.fields["Schedule Type"]),
      status: asText(record.fields.Status),
      instructions: asText(record.fields.Instructions),
      createdBy: asText(record.fields["Created By"]),
    })).filter((schedule) => schedule.animal),
    pendingReview: mappedRecords.filter(
      (record) =>
        record.needsVeterinarianReview &&
        !["Reviewed", "Resolved"].includes(record.veterinaryReviewStatus)
    ),
    careAlertCounts: {
      monitor: careAlerts.filter((record) => asText(record.fields["Alert Level"]) === "Monitor" && asText(record.fields["Alert Status"]) !== "Resolved").length,
      needsAttention: careAlerts.filter((record) => asText(record.fields["Alert Level"]) === "Needs Attention" && asText(record.fields["Alert Status"]) !== "Resolved").length,
      urgent: careAlerts.filter((record) => asText(record.fields["Alert Level"]) === "Urgent" && asText(record.fields["Alert Status"]) !== "Resolved").length,
    },
  };
}

async function airtableCreate(tableId: string, fields: Record<string, unknown>, typecast = false) {
  const token = process.env.AIRTABLE_ACCESS_TOKEN;
  if (!token) throw new Error("AIRTABLE_ACCESS_TOKEN is missing");

  const response = await fetch(
    `https://api.airtable.com/v0/${getSafeHavenAirtableConfig().baseId}/${tableId}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ records: [{ fields }], typecast }),
      cache: "no-store",
    }
  );

  const result = await response.json();
  if (!response.ok) {
    console.error("Portal Airtable create error", { tableId, result });
    throw new Error("Could not save portal data");
  }

  return (result.records?.[0] || null) as AirtableRecord | null;
}

async function airtableUploadAttachment(
  recordId: string,
  fieldId: string,
  file: File,
  allowPdf = false
) {
  const token = process.env.AIRTABLE_ACCESS_TOKEN;
  if (!token) throw new Error("AIRTABLE_ACCESS_TOKEN is missing");
  if (!(file.type.startsWith("image/") || (allowPdf && file.type === "application/pdf"))) throw new Error("Only image uploads are allowed");
  if (file.size > 5 * 1024 * 1024) throw new Error("Each photo must be 5 MB or smaller");

  const bytes = Buffer.from(await file.arrayBuffer());
  const response = await fetch(
    `https://content.airtable.com/v0/${getSafeHavenAirtableConfig().baseId}/${recordId}/${fieldId}/uploadAttachment`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contentType: file.type || "application/octet-stream",
        file: bytes.toString("base64"),
        filename: file.name || "foster-update-photo",
      }),
      cache: "no-store",
    }
  );

  const result = await response.json();
  if (!response.ok) {
    console.error("Portal Airtable attachment upload error", { recordId, fieldId, result });
    throw new Error("Could not upload foster photo");
  }

  return result;
}

async function airtableDelete(tableId: string, recordId: string) {
  const token = process.env.AIRTABLE_ACCESS_TOKEN;
  if (!token) throw new Error("AIRTABLE_ACCESS_TOKEN is missing");
  const response = await fetch(
    `https://api.airtable.com/v0/${getSafeHavenAirtableConfig().baseId}/${tableId}/${recordId}`,
    { method: "DELETE", headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }
  );
  const result = await response.json();
  if (!response.ok) {
    console.error("Portal Airtable delete error", { tableId, recordId, result });
    throw new Error("Could not delete portal data");
  }
  return result;
}

async function airtableUpdate(
  tableId: string,
  recordId: string,
  fields: Record<string, unknown>,
  typecast = false
) {
  const token = process.env.AIRTABLE_ACCESS_TOKEN;
  if (!token) throw new Error("AIRTABLE_ACCESS_TOKEN is missing");

  const response = await fetch(
    `https://api.airtable.com/v0/${getSafeHavenAirtableConfig().baseId}/${tableId}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ records: [{ id: recordId, fields }], typecast }),
      cache: "no-store",
    }
  );

  const result = await response.json();
  if (!response.ok) {
    console.error("Portal Airtable update error", { tableId, recordId, result });
    throw new Error("Could not update portal data");
  }

  return (result.records?.[0] || null) as AirtableRecord | null;
}

export {
  TABLES,
  airtableList,
  airtableCreate,
  airtableUploadAttachment,
  airtableUpdate,
  airtableDelete,
  normalizeEmail,
  asText,
  asNumber,
  asStrings,
};

/** Read-only list of upcoming active clinic dates for the planner. */
export async function getUpcomingSurgicalPlannerDates() {
  const records = await airtableList(TABLES.clinicDates, ["Clinic Date", "Clinic Type", "ClinicDay Session Type", "Scheduling Stage"], { sort: [{ field: "Clinic Date", direction: "asc" }] });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const byDate = new Map<string, { date: string; type: string }>();
  for (const record of records) {
    const date = asText(record.fields["Clinic Date"]).slice(0, 10);
    const stage = asText(record.fields["Scheduling Stage"]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today || ["Cancelled", "Completed"].includes(stage)) continue;
    if (![3, 6].includes(new Date(date + "T12:00:00Z").getUTCDay())) continue;
    byDate.set(date, { date, type: asText(record.fields["ClinicDay Session Type"]) || asText(record.fields["Clinic Type"]) || (new Date(date + "T12:00:00Z").getUTCDay() === 3 ? "Half Day" : "Full Day") });
  }
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/** Read-only scheduler source: vet-submitted clinic windows attached to real staffing dates. */
export async function getSurgicalPlannerVetTimes() {
  const [members, preferences, clinicDates] = await Promise.all([
    airtableList(TABLES.clinicMembers, ["Team Member Name", "Role", "Active"]),
    airtableList(TABLES.vetClinicPreferences, ["Veterinarian", "Preferred Clinic Date", "Preferred Start Time", "Preferred End Time", "Preference Status", "Clinic Staffing Date"]),
    airtableList(TABLES.clinicDates, ["Clinic Date", "Veterinarian Preference", "Scheduling Stage"]),
  ]);
  const memberDetails = new Map(members.map(m => [m.id, { name: asText(m.fields["Team Member Name"]), role: asText(m.fields.Role) }]));
  const dateRecords = new Map(clinicDates.map(d => [d.id, d]));
  return preferences.flatMap(p => {
    const vetIds = asStrings(p.fields.Veterinarian);
    const start = asText(p.fields["Preferred Start Time"]);
    const end = asText(p.fields["Preferred End Time"]);
    const status = asText(p.fields["Preference Status"]);
    if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || status === "Withdrawn") return [];
    const linked = asStrings(p.fields["Clinic Staffing Date"]).map(id => dateRecords.get(id)).filter((v): v is AirtableRecord => Boolean(v));
    const attached = linked.length ? linked : clinicDates.filter(d => asStrings(d.fields["Veterinarian Preference"]).includes(p.id));
    return attached.flatMap(d => {
      if (["Cancelled", "Completed"].includes(asText(d.fields["Scheduling Stage"]))) return [];
      const date = asText(d.fields["Clinic Date"]).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
      return vetIds.map(id => ({ date, ...memberDetails.get(id), start, end, status }))
        .filter(x => Boolean(x.name) && /veterinarian/i.test(x.role || ""))
        .map(x => ({ date, veterinarian: x.name || "", start: x.start, end: x.end, status: x.status }));
    });
  });
}
