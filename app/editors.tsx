import { DriverPicker } from "./accounts";
import { useState } from "react";
import {
  calendarDays,
  dailyRate,
  dailyTotal,
  day,
  ledger,
  money,
  outDate,
  confirmationNumber,
  type Data,
  type Rental,
  type Person,
} from "./model";

export function ReservationNames({
  person,
  stay,
  initialName,
}: {
  person: Person;
  stay?: Rental;
  initialName?: string;
}) {
  const same = stay?.customer === person.id;
  return person.company ? (
    <>
      <label>
        Name *
        <input
          name="bookingName"
          required
          pattern=".*\S.*"
          defaultValue={same ? stay?.booking_name || "" : initialName || ""}
        />
      </label>
      <label>
        Company name
        <input readOnly value={person.name} />
      </label>
      <small>The booking contact is separate from the authorized driver.</small>
    </>
  ) : (
    <>
      <label>
        Name
        <input readOnly value={person.name} />
      </label>
      <label>
        Company name (optional)
        <input
          name="companyName"
          defaultValue={same ? stay?.company_name || "" : ""}
        />
      </label>
    </>
  );
}

export function ReservationFields({ d, stay }: { d: Data; stay: Rental }) {
  const [original] = useState(stay);
  const [customer, setCustomer] = useState(original.customer);
  const [vehicle, setVehicle] = useState(original.vehicle || 0);
  const [plan, setPlan] = useState("keep");
  const [price, setPrice] = useState("");
  const { paid } = ledger(d);
  const received = paid(stay);
  const days =
    original.billed_days ||
    calendarDays(
      day(original.rate_start || original.checked_in || original.arrival),
      outDate(original),
    );
  const custom = plan === "custom";
  const daily = custom ? Number(price) : plan === "standard" ? dailyRate : 0;
  const total =
    plan === "keep"
      ? original.price
      : daily
        ? dailyTotal(days, daily)
        : price
          ? Number(price)
          : null;
  const vehicles = d.vehicles.filter((v) => v.customer === customer);
  return (
    <>
      <strong>
        Space {original.space} · {confirmationNumber(original.id)}
      </strong>
      {original.state === "active" &&
        customer !== original.customer &&
        d.customers.find((c) => c.id === customer)?.company && (
          <DriverPicker key={customer} account={customer} d={d} />
        )}{" "}
      <input type="hidden" name="revision" value={original.revision} />
      <label>
        Customer
        <select
          name="customer"
          value={customer}
          onChange={(e) => {
            setCustomer(Number(e.target.value));
            setVehicle(0);
          }}
        >
          {d.customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} · {c.phone || "#" + c.id}
            </option>
          ))}
        </select>
      </label>
      <ReservationNames
        key={customer}
        person={ledger(d).customer(customer)}
        stay={original}
      />
      <label>
        Vehicle
        <select
          name="vehicle"
          value={vehicle || ""}
          onChange={(e) => setVehicle(Number(e.target.value))}
        >
          <option value="">No vehicle assigned</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {[
                v.plate,
                v.trailer && "Trailer " + v.trailer,
                v.unit && "Unit " + v.unit,
              ]
                .filter(Boolean)
                .join(" · ")}
            </option>
          ))}
        </select>
      </label>
      <small>
        Only this stay changes. Correct names or plates under Customers.
      </small>
      {customer !== original.customer && received !== 0 && (
        <label key={customer}>
          <input required name="confirmPayments" type="checkbox" /> Keep{" "}
          {money(received)} in payments on this stay for the selected customer.
        </label>
      )}
      <label>
        Stay notes
        <textarea name="notes" rows={3} defaultValue={original.notes || ""} />
      </label>
      <label>
        Payment terms
        <select name="terms" defaultValue={original.terms}>
          <option value="advance">Advance</option>
          <option value="departure">At departure</option>
        </select>
      </label>
      <fieldset className="stayPrice">
        <legend>Charges</legend>
        {original.months?.length ? (
          <small>
            Confirmed invoices stay fixed. Change the rate at renewal.
          </small>
        ) : null}
        <input
          type="hidden"
          name="ratePlan"
          value={custom ? "standard" : plan}
        />
        <label>
          Agreed rate
          <select
            disabled={!!original.months?.length}
            value={plan}
            onChange={(e) => {
              setPlan(e.target.value);
              setPrice("");
            }}
          >
            <option value="keep">
              Keep current price{" "}
              {original.price == null ? "(pending)" : money(original.price)}
            </option>
            <option disabled={!days} value="standard">
              Daily · {money(dailyRate)}
            </option>
            <option disabled={!days} value="custom">
              Daily · Custom rate
            </option>
            <option value="monthly">Monthly · Custom amount</option>
            <option value="fixed">Fixed total</option>
          </select>
        </label>
        {!days && <small>Set a departure date to use daily rates.</small>}
        {plan !== "keep" && (
          <>
            {custom && (
              <label>
                Rate per day ($) *
                <input
                  required
                  type="number"
                  name="dailyRate"
                  step="0.01"
                  min="0.01"
                  inputMode="decimal"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </label>
            )}
            {custom || daily ? (
              daily > 0 && (
                <>
                  <small>
                    {days} × {money(daily)}
                  </small>
                  <input name="price" type="hidden" value={total ?? ""} />
                </>
              )
            ) : (
              <label>
                {plan === "monthly" ? "Monthly amount" : "Fixed total"} ($) *
                <input
                  required
                  type="number"
                  name="price"
                  step="0.01"
                  min="0.01"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </label>
            )}
            <label>
              Reason for rate change *
              <input name="reason" required pattern=".*\S.*" />
            </label>
          </>
        )}
        <output>
          Agreed total
          <strong>{total == null ? "Pending" : money(total)}</strong>
        </output>
        <output>
          Paid<span>{money(received)}</span>
        </output>
        {total != null &&
          (total < received ? (
            <p role="alert">
              Review payments before reducing the total below {money(received)}.
            </p>
          ) : (
            <output>
              Balance due<strong>{money(total - received)}</strong>
            </output>
          ))}
      </fieldset>
      {original.revision !== stay.revision && (
        <p role="alert">This stay changed. Reopen it before saving.</p>
      )}
    </>
  );
}

export function ProfileFields({
  person,
  vehicle,
}: {
  person: Person;
  vehicle?: Data["vehicles"][number];
}) {
  const [original] = useState(person);
  const [truck] = useState(vehicle);
  return (
    <>
      <p>
        Changes to this shared profile appear on linked stays and newly
        generated documents.{" "}
        {original.company &&
          !truck &&
          "To change the person on one company booking, use Edit reservation on the stay."}
      </p>
      <input type="hidden" name="customer" value={original.id} />
      <input
        type="hidden"
        name="revision"
        value={truck?.revision || original.revision}
      />
      {truck ? (
        <>
          <input type="hidden" name="vehicle" value={truck.id} />
          <label>
            Truck plate
            <input name="plate" defaultValue={truck.plate || ""} />
          </label>
          <label>
            Trailer plate
            <input name="trailer" defaultValue={truck.trailer || ""} />
          </label>
          <label>
            Unit
            <input name="unit" defaultValue={truck.unit || ""} />
          </label>
          <label>
            Vehicle notes
            <textarea name="vehicleNotes" defaultValue={truck.notes || ""} />
          </label>
        </>
      ) : (
        <>
          <label>
            Name *<input name="name" required defaultValue={original.name} />
          </label>
          <label>
            <input
              name="company"
              type="checkbox"
              defaultChecked={!!original.company}
            />{" "}
            Company
          </label>
          <label>
            Phone
            <input
              name="phone"
              type="tel"
              defaultValue={original.phone || ""}
            />
          </label>
          <label>
            Email
            <input
              type="email"
              name="email"
              defaultValue={original.email || ""}
            />
          </label>
          <label>
            Billing address
            <input
              name="billingAddress"
              defaultValue={original.billing_address || ""}
            />
          </label>
          <label>
            Customer notes
            <textarea name="memo" defaultValue={original.notes || ""} />
          </label>
        </>
      )}
    </>
  );
}
