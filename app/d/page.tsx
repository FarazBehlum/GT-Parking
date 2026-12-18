import { SharedDocument } from "../shared-document";
// Customers open /d#code from a text or email. The code stays after # so it
// never reaches the server or its logs.
export const metadata = {
  title: "Your parking document · GT Truck Parking",
  description: "View, download or print your GT Truck Parking document.",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <SharedDocument />;
}
