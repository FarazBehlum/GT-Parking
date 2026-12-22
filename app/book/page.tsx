import { redirect } from "next/navigation";
import { settings } from "./api/service";
import Checkout from "./checkout";
export const dynamic = "force-dynamic";
export const metadata = { title: "Book truck parking · GT Parking" };
export default function Book() {
  const cfg = settings();
  if (!cfg) redirect("https://gttruckparking.com/#reserve");
  return <Checkout mode={cfg.sandbox ? "sandbox" : "live"} />;
}
