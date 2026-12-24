import Checkout from "../checkout";
export const metadata = { title: "Try booking · GT Parking preview" };
// Matches the page header in the phone's browser bar.
export const viewport = { themeColor: "#092c56" };
export default function Preview() {
  return <Checkout mode="preview" />;
}
