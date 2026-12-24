import { redirect } from "next/navigation";
import { settings } from "./api/service";
import Checkout from "./checkout";
export const dynamic = "force-dynamic";
export const metadata = { title: "Book truck parking · GT Parking" };
// Matches the page header in the phone's browser bar.
export const viewport = { themeColor: "#092c56" };
export default async function Book({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const cfg = settings();
  // While paused, only customers coming back from Square still need this page.
  if (
    !cfg ||
    cfg.sandbox ||
    (cfg.paused && !("return" in (await searchParams)))
  )
    redirect("https://gttruckparking.com/#reserve");
  return <Checkout mode="live" />;
}
