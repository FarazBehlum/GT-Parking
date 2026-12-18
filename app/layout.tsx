import "./style.css";
import "./navigation.css";
import "./polish.css";
import "./map.css";
// Internal tool: keep every deployment out of search results.
export const metadata = {
  title: "GT Truck Parking · Operations",
  robots: { index: false, follow: false },
};
export const viewport = { themeColor: "#152b35" };
import { connection } from "next/server";
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (process.env.NEXT_PUBLIC_LOCAL_TRIAL !== "true") await connection();
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
