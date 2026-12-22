import Checkout from "../checkout";
export const metadata = { title: "Try booking · GT Parking preview" };
export default function Preview() {
  return <Checkout mode="preview" />;
}
