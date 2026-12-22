import { notFound } from "next/navigation";
import Checkout from "../checkout";
export const dynamic = "force-dynamic";
export const metadata = { title: "Test Apple Pay · GT Truck Parking" };
export default function TestBooking() {
  if (process.env.GT_BOOKING_MODE !== "sandbox-verify") notFound();
  return <Checkout mode="wallet-test" />;
}
