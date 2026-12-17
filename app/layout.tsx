import "./style.css";
import "./navigation.css";
export const metadata = { title: "GT Truck Parking · Operations" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
