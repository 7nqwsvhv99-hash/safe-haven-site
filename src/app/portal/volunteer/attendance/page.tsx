import { redirect } from "next/navigation";

export default function VolunteerAttendanceRedirect() {
  redirect("/portal/volunteer#hours");
}
