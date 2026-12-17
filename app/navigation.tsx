import { useEffect, useRef, useState } from "react";
import {
  Map,
  ChartColumn,
  Users,
  CalendarDays,
  Wallet,
  Receipt,
  Settings,
  CalendarSearch,
  ClipboardList,
  CalendarRange,
  CalendarClock,
  ListChecks,
  Wrench,
  ChartNoAxesCombined,
  UsersRound,
  ClipboardCheck,
  ChevronDown,
  Menu,
  X,
} from "lucide-react";
export const pages = [
  "Parking map",
  "Dashboard",
  "Customers",
  "Stays",
  "Payments",
  "Expenses",
  "Settings",
  "Availability",
  "Front desk",
  "Calendar",
  "Monthly & leases",
  "Inspections",
  "Maintenance",
  "Reports",
  "Team",
  "Migration Center",
];
const icons = [
  Map,
  ChartColumn,
  Users,
  CalendarDays,
  Wallet,
  Receipt,
  Settings,
  CalendarSearch,
  ClipboardList,
  CalendarRange,
  CalendarClock,
  ListChecks,
  Wrench,
  ChartNoAxesCombined,
  UsersRound,
  ClipboardCheck,
];

// Keep the existing page numbers used by in-app shortcuts and stay dialogs.
const adminOrder = [0, 7, 9, 8, 11, 12, 10, 1, 13, 2, 3, 4, 5, 14, 15, 6];
const daily = [0, 8, 7, 4, 2];
const shortLabels: Record<number, string> = {
  0: "Map",
  8: "Front desk",
  7: "Availability",
};

export function Navigation({
  admin,
  manager,
  page,
  go,
}: {
  admin: boolean;
  manager: boolean;
  page: number;
  go: (id: number) => void;
}) {
  const primary = manager ? [...daily, 1] : daily;
  const groups = [
    { title: "Bookings", Icon: CalendarDays, items: [3, 9, 10] },
    { title: "Lot work", Icon: Wrench, items: [11, 12] },
    {
      title: "Office",
      Icon: ChartColumn,
      items: manager ? [13, 5, 14] : [5, 1, 13],
    },
  ];
  const parent = groups.find((g) => g.items.includes(page))?.title;
  const [expanded, expand] = useState<string>();
  const [more, showMore] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    expand(parent);
  }, [page, parent]);
  useEffect(() => {
    if (!more) return;
    const node = dialog.current!;
    node.showModal();
    const desktop = window.matchMedia("(min-width: 1101px)");
    const close = () => {
      if (desktop.matches) node.close();
    };
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, [more]);
  function select(id: number) {
    dialog.current?.close();
    expand(groups.find((g) => g.items.includes(id))?.title);
    go(id);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function item(id: number, short = false) {
    const Icon = icons[id],
      name = pages[id];
    return (
      <button
        key={id}
        title={name}
        aria-label={name}
        aria-current={id === page ? "page" : undefined}
        className={id === page ? "chosen" : ""}
        onClick={() => select(id)}
      >
        <Icon size={18} aria-hidden="true" />
        {short ? shortLabels[id] : name}
      </button>
    );
  }
  if (admin)
    return <nav aria-label="Main">{adminOrder.map((id) => item(id))}</nav>;
  const secondary = !daily.slice(0, 3).includes(page);
  return (
    <>
      <nav className="shiftNav" aria-label="Main">
        <div className="shiftLinks">
          {primary.map((id) => item(id))}
          <div className="shiftTools">
            {groups.map(({ title, Icon, items }) => {
              const open = expanded === title,
                active = parent === title;
              return (
                <div key={title}>
                  <button
                    className={
                      "shiftGroup" + (active && !open ? " chosen" : "")
                    }
                    aria-controls={"shift-" + items[0]}
                    aria-expanded={open}
                    onClick={() => expand(open ? undefined : title)}
                  >
                    <Icon size={18} aria-hidden="true" />
                    {title}
                    <ChevronDown size={15} aria-hidden="true" />
                  </button>
                  <div
                    id={"shift-" + items[0]}
                    hidden={!open}
                    className="shiftChildren"
                  >
                    {items.map((id) => item(id))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="shiftCompact">
          {daily.slice(0, 3).map((id) => item(id, true))}
          <button
            aria-haspopup="dialog"
            aria-expanded={more}
            className={secondary ? "chosen" : ""}
            onClick={() => showMore(true)}
          >
            <Menu size={18} aria-hidden="true" />
            More
          </button>
        </div>
      </nav>
      {more && (
        <dialog
          ref={dialog}
          aria-label="More pages"
          className="shiftMenu"
          onClose={() => showMore(false)}
          onClick={(e) => {
            if (e.target === e.currentTarget) e.currentTarget.close();
          }}
        >
          <div>
            <div className="shiftMenuTitle">
              <strong>More pages</strong>
              <button
                aria-label="Close menu"
                onClick={() => dialog.current?.close()}
              >
                <X size={18} />
              </button>
            </div>
            {primary.slice(3).map((id) => item(id))}
            {groups.map(({ title, items }) => (
              <div key={title}>
                <h2>{title}</h2>
                {items.map((id) => item(id))}
              </div>
            ))}
          </div>
        </dialog>
      )}
    </>
  );
}
