import { notFound } from "next/navigation";
import { settings } from "../api/service";
import StaffCheckout from "./staff-checkout";

export const dynamic = "force-dynamic";
export const metadata = { title: "Private booking test · GT Parking" };

export default function Sandbox() {
  const cfg = settings();
  if (!cfg?.sandbox || !cfg.employees) notFound();
  return <StaffCheckout />;
}
