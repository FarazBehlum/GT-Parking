import "./style.css";
import "./navigation.css";
export const metadata = { title: "GT Truck Parking · Operations" };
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
