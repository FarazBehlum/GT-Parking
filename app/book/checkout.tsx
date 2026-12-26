"use client";
import { useEffect, useState, useRef, FormEvent } from "react";
import {
  ArrowRight,
  ArrowLeft,
  Phone,
  MapPin,
  ShieldCheck,
  Check,
  Clock,
  Lock,
  Navigation,
} from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import {
  plans,
  vehicleTypes,
  type Plan,
  onlineRates as rates,
  taxedRates,
  taxRate,
} from "./options";
import WalletTest, { walletRequest, type Hold } from "./wallet-test";
import "./book.css";

const dollars = (c: number) =>
  (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const format = (d: string) =>
  d
    ? new Date(d + "T12:00:00Z").toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })
    : "Select a date";
const weekday = (d: string) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC",
  });
function plus(d: string, n: number) {
  if (!d) return "";
  return new Date(Date.parse(d + "T12:00Z") + n * 86400000)
    .toISOString()
    .slice(0, 10);
}
function monthEnd(d: string) {
  if (!d) return "";
  const [y, m, k] = d.split("-").map(Number);
  const n = Math.min(k, new Date(Date.UTC(y, m + 1, 0)).getUTCDate());
  return new Date(Date.UTC(y, m, n - 1)).toISOString().slice(0, 10);
}
export async function bookingApi(
  data: Record<string, unknown>,
  token?: string,
) {
  const response = await fetch("/book/api", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(data),
    cache: "no-store",
    redirect: "error",
  });
  if (token && response.status === 403)
    window.dispatchEvent(new Event("hostedLogout"));
  const body = await response.json();
  if (!response.ok)
    throw Error(
      body.error || "Please call the office to finish your reservation.",
    );
  return body;
}
type Stage =
  | "dates"
  | "details"
  | "sample"
  | "wallet"
  | "waiting"
  | "resume"
  | "confirmed"
  | "review"
  | "expired";
const contact = "tel:+18645248244";
const directions =
  "https://www.google.com/maps/dir/?api=1&destination=3120D+NW+16th+Terrace,+Pompano+Beach,+FL+33064";
const steps = ["Dates", "Details", "Payment"];

export default function Checkout({
  mode,
  request = bookingApi,
  signOut,
}: {
  mode: "preview" | "sandbox" | "live" | "wallet-test";
  request?: (data: Record<string, unknown>) => ReturnType<typeof bookingApi>;
  signOut?: () => void;
}) {
  const preview = mode === "preview";
  const wallet = mode === "wallet-test";
  const sampleDetails = wallet || preview;
  const sandbox = mode === "sandbox";
  const prefix = sandbox ? "gt-sandbox-" : "gt-online-";
  const key = prefix + "checkout";
  const confirmedKey = prefix + "confirmed";
  const linkKey = prefix + "link";
  const squareLink = sandbox
    ? "https://sandbox.square.link/"
    : "https://square.link/";
  useEffect(() => {
    if (!sandbox) return;
    function clearTest() {
      for (const name of [key, confirmedKey, linkKey])
        sessionStorage.removeItem(name);
    }
    window.addEventListener("hostedLogout", clearTest);
    return () => window.removeEventListener("hostedLogout", clearTest);
  }, [sandbox, key, confirmedKey, linkKey]);
  const [hold, setHold] = useState<Hold>();
  const today = formatInTimeZone(new Date(), "America/New_York", "yyyy-MM-dd");
  const [stage, setStage] = useState<Stage>("dates");
  const [plan, setPlan] = useState<Plan>("daily");
  const [start, setStart] = useState(today);
  const [last, setLast] = useState(plus(today, 1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");
  const [token, setToken] = useState("");
  const [expires, setExpires] = useState("");
  const [link, setLink] = useState("");
  // On the resume screen, offer payment only once a check says it's still due.
  // Each visit checks again, because the customer may have paid since.
  const [paymentCheck, setPaymentCheck] = useState<
    "checking" | "unpaid" | "failed"
  >("checking");
  const [visit, setVisit] = useState(0);
  // Set once a checkout request may have created a hold for this token.
  const started = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  const end = plan === "monthly" ? monthEnd(start) : last;
  const units =
    plan === "monthly"
      ? 1
      : Math.max(1, (Date.parse(last) - Date.parse(start)) / 86400000);
  const [paid, setPaid] = useState<number>();
  const net = rates[plan] * units;
  const total = paid ?? taxedRates(today)[plan] * units;
  const unit = plan === "daily" ? "day" : "month";
  const period = units + " " + unit + (units === 1 ? "" : "s");
  const bad =
    !start ||
    !end ||
    start < today ||
    end < start ||
    !Number.isInteger(units) ||
    units > 31;
  const params = { plan, arrival: start, departure: end, cents: total };
  const headings = {
    dates: "When are you parking?",
    details: "Who’s checking in?",
    sample: "Review your test payment",
    wallet: "Test your payment",
    waiting: "Checking your payment",
    resume:
      paymentCheck !== "unpaid"
        ? "Checking your payment"
        : link
          ? "Finish your payment"
          : "Finish your booking",
    confirmed: wallet
      ? "Test booking confirmed"
      : preview
        ? "Preview complete"
        : "You’re booked",
    expired: "Checkout time ended",
    review: "Please call the office",
  };

  useEffect(() => {
    if (sampleDetails) return;
    // Square's redirect adds ?return. Pressing Back from Square doesn't, and
    // may restore this page from the back-forward cache instead of reloading.
    function restore(returned: boolean) {
      setBusy(false);
      setPaymentCheck("checking");
      setVisit((n) => n + 1);
      let code, saved;
      try {
        code =
          sessionStorage.getItem(key) ??
          (returned ? sessionStorage.getItem(confirmedKey) : null);
        saved = sessionStorage.getItem(linkKey) ?? "";
      } catch {
        setError("Allow browser storage to keep track of your payment.");
      }
      if (code) {
        started.current = true;
        setToken(code);
        setLink(saved?.startsWith(squareLink) ? saved : "");
        setStage(returned ? "waiting" : "resume");
      } else if (returned) setStage("review");
    }
    restore(new URLSearchParams(location.search).has("return"));
    const shown = (e: PageTransitionEvent) => e.persisted && restore(false);
    addEventListener("pageshow", shown);
    return () => removeEventListener("pageshow", shown);
  }, [sampleDetails, key, confirmedKey, linkKey, squareLink]);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // Each step starts at the top, where phones show the dates and total.
    title.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [stage]);
  useEffect(() => {
    if ((stage !== "waiting" && stage !== "resume") || !token) return;
    let stopped = false,
      timer = 0,
      attempts = 0,
      missing = 0;
    async function refresh() {
      try {
        const result = await request({ op: "status", token });
        if (stopped) return;
        if (result.arrival) {
          if (result.plan in plans) setPlan(result.plan);
          setStart(result.arrival);
          setLast(result.departure);
          setExpires(result.expires);
        }
        if (result.state === "confirmed") {
          setPaid(result.cents);
          setReference("CNF-" + String(result.rental).padStart(6, "0"));
          setStage("confirmed");
          sessionStorage.setItem(confirmedKey, token);
          sessionStorage.removeItem(key);
          sessionStorage.removeItem(linkKey);
          return;
        }
        // The checkout request may have been interrupted before it saved a
        // hold, or may still be saving one. Look again before giving up.
        if (stage === "resume" && result.state === "unknown") {
          if (++missing < 3) {
            timer = window.setTimeout(refresh, 3500);
            return;
          }
          sessionStorage.removeItem(key);
          sessionStorage.removeItem(linkKey);
          started.current = false;
          setStage("dates");
          setError(
            "Your last checkout didn’t go through and no space is being held. Check your dates to start again.",
          );
          return;
        }
        // Square returns customers only after payment, so an ended hold means
        // the notification is late. Keep checking instead of offering a restart.
        const late = stage === "waiting" && result.state === "expired";
        if (result.state !== "pending" && !late) {
          setStage(result.state === "expired" ? "expired" : "review");
          sessionStorage.removeItem(key);
          sessionStorage.removeItem(linkKey);
          return;
        }
        if (!late) setPaymentCheck("unpaid");
      } catch {
        /* The payment may still be processing. Never retry the charge here. */
        if (!stopped)
          setPaymentCheck((now) => (now === "unpaid" ? now : "failed"));
      }
      // After Square's redirect, a verified payment arrives within minutes.
      // A customer who left Square unpaid keeps the hold until it ends.
      if (!stopped && (stage === "resume" || ++attempts < 60))
        timer = window.setTimeout(refresh, 3500);
      else if (!stopped) setStage("review");
    }
    void refresh();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [stage, token, visit, request, key, confirmedKey, linkKey]);
  async function check(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || bad) return;
    setBusy(true);
    setError("");
    try {
      if (!preview) {
        const result = await (wallet ? walletRequest : request)({
          ...params,
          op: "availability",
        });
        if (result.state !== "available")
          throw Error(
            "No spaces are available. Choose other dates or call the office.",
          );
        if (result.cents !== total)
          throw Error("The rate changed. Refresh to check the new price.");
      }
      setToken(crypto.randomUUID());
      setStage("details");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function pay(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (wallet) {
      const form = new FormData(e.currentTarget);
      setBusy(true);
      setError("");
      try {
        const test = await walletRequest({
          ...params,
          op: "hold",
          accepted: form.get("terms") === "on",
          vehicle: form.get("vehicle"),
        });
        if (test.cents !== total || !test.token)
          throw Error("Check the amount and try again.");
        setHold(test);
        setStage("wallet");
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setBusy(false);
      }
      return;
    }
    if (preview) {
      setStage("sample");
      return;
    }
    // Save the token before asking for a hold, so a customer who reloads during
    // the request can still find and release it. Drop ?return from the address,
    // or that reload would look like a paid return from Square.
    try {
      sessionStorage.setItem(key, token);
      sessionStorage.removeItem(linkKey);
      window.history.replaceState(null, "", window.location.pathname);
    } catch {
      setError("Allow browser storage before continuing to checkout.");
      return;
    }
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError("");
    started.current = true;
    try {
      const result = await request({
        ...fields,
        ...params,
        token,
        op: "checkout",
        accepted: fields.terms === "on",
      });
      sessionStorage.removeItem(confirmedKey);
      sessionStorage.setItem(linkKey, result.url);
      window.location.assign(result.url);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  function back() {
    setHold(undefined);
    setStage("dates");
    setError("");
  }
  // Release an unpaid hold before starting again, so the customer's own
  // phone number and plate don't block the next checkout.
  async function startOver() {
    if (!started.current) return back();
    setBusy(true);
    setError("");
    try {
      const result = await request({ op: "cancel", token });
      if (result.state === "confirmed" || result.state === "review") {
        setStage("waiting");
        return;
      }
      try {
        sessionStorage.removeItem(key);
        sessionStorage.removeItem(linkKey);
      } catch {
        /* Nothing was stored. */
      }
      started.current = false;
      setLink("");
      back();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const step =
    stage === "dates"
      ? 0
      : stage === "details"
        ? 1
        : stage === "confirmed" || stage === "review" || stage === "expired"
          ? -1
          : 2;
  // After the forms, one centered column shows the result.
  const result = !["dates", "details", "sample", "wallet"].includes(stage);
  const checking =
    stage === "waiting" || (stage === "resume" && paymentCheck === "checking");
  const alert = error && <p role="alert">{error}</p>;
  return (
    <div className="gtBook">
      <div className="bookTop">
        <div>
          <span className="bookBrand">
            <b>GT</b> Truck Parking
          </span>
          <a href={contact}>
            <Phone size={16} /> (864) 524-8244
          </a>
        </div>
      </div>
      {mode !== "live" && (
        <div className="bookDemo">
          {preview
            ? "Preview only · Simulated availability. No payment or reservation will be made."
            : wallet
              ? "Square Sandbox · No real charge or parking reservation."
              : "Square Sandbox · Test data only. No real payments."}
          {signOut && (
            <button type="button" onClick={signOut}>
              Sign out
            </button>
          )}
        </div>
      )}
      <div
        className={"bookShell" + (result ? " bookResult" : "")}
        data-stage={stage}
      >
        {step >= 0 && (
          <ol className="bookSteps" aria-label="Booking steps">
            {steps.map((name, i) => (
              <li
                key={name}
                data-done={i < step || undefined}
                aria-current={i === step ? "step" : undefined}
              >
                {name}
              </li>
            ))}
          </ol>
        )}
        <div className="bookForm">
          {stage === "dates" && (
            <div className="bookLocation">
              <MapPin size={17} /> Pompano Beach, FL
            </div>
          )}
          {result && (
            <div className="bookState" aria-hidden="true">
              {checking ? (
                <span className="bookSpinner" />
              ) : stage === "confirmed" ? (
                <Check size={26} strokeWidth={2.5} />
              ) : stage === "review" || paymentCheck === "failed" ? (
                <Phone size={23} />
              ) : (
                <Clock size={25} />
              )}
            </div>
          )}
          <h1 ref={title} tabIndex={-1}>
            {headings[stage]}
          </h1>
          {stage === "dates" && (
            <form onSubmit={check} onChange={() => setError("")}>
              <fieldset>
                <legend>Parking plan</legend>
                <div className="bookPlans">
                  {(Object.keys(plans) as Plan[]).map((k) => (
                    <button
                      type="button"
                      aria-pressed={plan === k}
                      key={k}
                      onClick={() => {
                        setPlan(k);
                        setError("");
                      }}
                    >
                      <span>{plans[k]}</span>
                      <strong>{dollars(rates[k]).replace(/\.00$/, "")}</strong>
                      <small>
                        {k === "daily"
                          ? "per day + tax"
                          : "for one month + tax"}
                      </small>
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="bookDates">
                <label>
                  Arrival
                  <input
                    type="date"
                    min={today}
                    max="9998-12-01"
                    required
                    value={start}
                    onChange={(e) => {
                      const n = e.target.value;
                      setStart(n);
                      if (n >= last) setLast(plus(n, 1));
                    }}
                  />
                </label>
                {plan === "daily" ? (
                  <label>
                    Departure
                    <input
                      type="date"
                      required
                      min={start || today}
                      max={plus(start, 31)}
                      value={last}
                      onChange={(e) => setLast(e.target.value)}
                    />
                  </label>
                ) : (
                  <label>
                    Park through
                    <input readOnly value={format(end)} />
                  </label>
                )}
              </div>
              <p className="bookHint">
                {plan === "monthly"
                  ? "One calendar month, paid upfront. No automatic renewal."
                  : "One day minimum. Your stay follows Eastern time."}{" "}
                A space is assigned automatically.
              </p>
              {bad && (
                <p role="alert">
                  Check the dates. Daily stays can be up to 31 days.
                </p>
              )}
              {alert}
              <button className="bookNext" disabled={busy || bad}>
                {busy ? "Checking…" : "Check availability"}
                {!bad && (
                  <span className="bookMobilePrice"> · {dollars(total)}</span>
                )}
                <ArrowRight size={19} />
              </button>
            </form>
          )}
          {stage === "details" && (
            <form onSubmit={pay}>
              <p className="bookAvailable">
                <Check size={18} />
                {sampleDetails
                  ? "Sample space available for your dates"
                  : "Space available for your dates"}
              </p>
              {sampleDetails && (
                <p>Use these fictional details to try the booking.</p>
              )}
              <div className="bookFields">
                <label>
                  Full name
                  <input
                    readOnly={sampleDetails}
                    defaultValue={sampleDetails ? "Alex Driver" : ""}
                    required
                    name="name"
                    autoComplete="name"
                    autoCapitalize="words"
                    maxLength={100}
                  />
                </label>
                <label>
                  Mobile phone
                  <input
                    readOnly={sampleDetails}
                    defaultValue={sampleDetails ? "954-555-0142" : ""}
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    maxLength={30}
                    required
                  />
                </label>
              </div>
              <label>
                Email address
                <input
                  readOnly={sampleDetails}
                  defaultValue={sampleDetails ? "alex@example.com" : ""}
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  maxLength={180}
                />
              </label>
              <div className="bookFields">
                <label>
                  Vehicle type
                  <select required name="vehicle">
                    {vehicleTypes.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label>
                  License plate
                  <input
                    readOnly={sampleDetails}
                    defaultValue={sampleDetails ? "DEMO-42" : ""}
                    name="plate"
                    autoComplete="off"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    maxLength={24}
                  />
                </label>
              </div>
              <input hidden tabIndex={-1} name="website" autoComplete="off" />
              <div className="bookTerms">
                {!wallet && (
                  <p id="book-terms">
                    <strong>Changes and refunds</strong>
                    If your plans change, please call us at least 24 hours
                    before arrival. If you need to leave early, let the office
                    know. Staff review each refund request, and refunds aren’t
                    guaranteed.
                  </p>
                )}
                <label className="bookAgree">
                  <input
                    type="checkbox"
                    required
                    name="terms"
                    aria-describedby={wallet ? undefined : "book-terms"}
                  />
                  {wallet ? (
                    "I understand this is a Sandbox test and no real space will be reserved."
                  ) : (
                    <span>
                      I agree to pay <strong>{dollars(total)}</strong> in full,
                      including Florida sales tax, and to the change and refund
                      terms above. My space is confirmed only after payment is
                      verified.
                    </span>
                  )}
                </label>
              </div>
              {alert}
              <button className="bookNext" disabled={busy}>
                {busy
                  ? "Preparing checkout…"
                  : preview
                    ? "Preview checkout"
                    : wallet
                      ? "Continue to test payment"
                      : "Continue to Square"}
                {!busy && (
                  <span className="bookMobilePrice"> · {dollars(total)}</span>
                )}
                <ArrowRight size={19} />
              </button>
              {!sampleDetails && (
                <p className="bookSecure">
                  <Lock size={16} />
                  <span>
                    You’ll pay on Square’s secure page by card, or with Apple
                    Pay on supported devices. We hold your space for 15 minutes.
                  </span>
                </p>
              )}
              <button
                type="button"
                className="bookBack"
                disabled={busy}
                onClick={startOver}
              >
                <ArrowLeft size={16} />
                Change dates
              </button>
            </form>
          )}
          {stage === "wallet" && hold && (
            <WalletTest
              hold={hold}
              amount={dollars(total)}
              back={back}
              onDone={(id) => {
                setReference("TEST-" + String(id).padStart(6, "0"));
                setStage("confirmed");
              }}
            />
          )}
          {stage === "sample" && (
            <>
              <p>
                At Square checkout, you can pay by card or use Apple Pay on
                supported devices. We hold your space for 15 minutes. This
                preview simulates the payment.
              </p>
              <button
                className="bookNext"
                onClick={() => {
                  setReference("DEMO-042");
                  setStage("confirmed");
                }}
              >
                Simulate payment · {dollars(total)}
                <ArrowRight size={18} />
              </button>
              <button className="bookBack" onClick={() => setStage("details")}>
                <ArrowLeft size={16} />
                Back to details
              </button>
            </>
          )}
          {stage === "waiting" && (
            <p role="status">
              Waiting for payment confirmation from Square.{" "}
              {expires &&
                "The hold ends at " +
                  formatInTimeZone(expires, "America/New_York", "h:mm a") +
                  " ET."}{" "}
              <strong>Please don’t pay again.</strong>
            </p>
          )}
          {stage === "resume" && (
            <>
              <p role="status">
                {paymentCheck === "checking" ? (
                  "One moment while we check whether your booking is paid."
                ) : paymentCheck === "failed" ? (
                  "We can’t check your payment right now. We’ll keep trying. If you already paid, call the office before paying again."
                ) : (
                  <>
                    {link
                      ? "Your payment isn’t finished."
                      : "Your checkout was interrupted before payment."}{" "}
                    {expires &&
                      "We’re holding your space until " +
                        formatInTimeZone(
                          expires,
                          "America/New_York",
                          "h:mm a",
                        ) +
                        " ET."}{" "}
                    {link
                      ? "If you already paid, your confirmation will appear here."
                      : "Start over to release it and book again."}
                  </>
                )}
              </p>
              {paymentCheck === "unpaid" && link && (
                <a className="bookNext" href={link}>
                  Continue to payment
                  <ArrowRight size={18} />
                </a>
              )}
              {paymentCheck !== "checking" && (
                <button
                  type="button"
                  className={
                    paymentCheck === "unpaid" && !link ? "bookNext" : "bookBack"
                  }
                  disabled={busy}
                  onClick={startOver}
                >
                  <ArrowLeft size={16} />
                  {busy ? "Releasing your space…" : "Start over"}
                </button>
              )}
            </>
          )}
          {stage === "confirmed" && (
            <>
              <p>
                {wallet
                  ? "Square verified the test payment. No money was collected and no real parking space was reserved."
                  : preview
                    ? "This example did not reserve a space."
                    : "Take a screenshot of this page now. We don’t send a confirmation email. Show your confirmation number at the office when you arrive."}
              </p>
              {sampleDetails && (
                <button className="bookNext" onClick={back}>
                  Try another booking
                  <ArrowRight size={18} />
                </button>
              )}
            </>
          )}
          {(stage === "review" || stage === "expired") && (
            <>
              <p>
                We couldn’t confirm a reservation. If you paid, call the office
                before making another payment.
              </p>
              <a href={contact} className="bookNext">
                Call (864) 524-8244
              </a>
              {stage === "expired" && (
                <button className="bookBack" onClick={back}>
                  Start over
                </button>
              )}
            </>
          )}
          {stage !== "dates" && stage !== "details" && alert}
        </div>
        <aside aria-label="Booking summary" className="bookTicket">
          <div className="bookArt">
            <svg aria-hidden="true" viewBox="0 0 360 120" fill="none">
              <path d="M0 107H360" stroke="#6494b8" strokeWidth="2" />
              <path
                d="M23 88H339M23 108H128M246 108H337"
                stroke="#ecaa32"
                strokeWidth="3"
              />
              <path d="M32 20H239V83H32z" fill="#fff" />
              <path d="M39 26H232V77H39Z" stroke="#c5d3df" />
              <path d="M251 32H278L300 57L322 63L330 86H251Z" fill="#f9bc46" />
              <path d="M276 38H260V57H292Z" fill="#15355b" />
              <path
                d="M242 87V15H248V87M257 66H269"
                stroke="#8baccc"
                strokeWidth="3"
              />
              <text
                x="106"
                y="67"
                fill="#0c3769"
                fontSize="47"
                fontWeight="950"
                fontStyle="italic"
              >
                GT
              </text>
              {[59, 87, 223, 251, 303].map((x) => (
                <g key={x}>
                  <circle
                    cx={x}
                    cy="94"
                    r="13"
                    fill="#0c2441"
                    stroke="#bfd4e5"
                    strokeWidth="2"
                  />
                  <circle cx={x} cy="94" r="5" fill="#b1c3d6" />
                </g>
              ))}
            </svg>
            <h2>GT Truck Parking</h2>
            <p>
              3120D NW 16th Terrace
              <br />
              Pompano Beach, FL 33064
            </p>
          </div>
          {stage === "confirmed" && (
            <p className="bookNumber">
              {sampleDetails ? "Sample confirmation" : "Confirmation number"}
              <strong>{reference}</strong>
            </p>
          )}
          {(!bad || stage === "confirmed") &&
            !(
              stage === "waiting" ||
              (stage === "resume" && paymentCheck !== "unpaid") ||
              stage === "review" ||
              stage === "expired"
            ) && (
              <div className="bookBreakdown" aria-live="polite">
                <div className="bookStay">
                  <div>
                    <span>Arrival</span>
                    <strong>{format(start)}</strong>
                    <span>{weekday(start)}</span>
                  </div>
                  <ArrowRight size={18} />
                  <div>
                    <span>
                      {plan === "monthly" ? "Park through" : "Departure"}
                    </span>
                    <strong>{format(end)}</strong>
                    <span>{weekday(end)}</span>
                  </div>
                </div>
                {/* A finished booking may predate the current rates, so show
                    only what was paid. */}
                {paid === undefined ? (
                  <>
                    <div className="bookRate">
                      <span>
                        {period} × {dollars(rates[plan])}
                      </span>
                      <span>{dollars(net)}</span>
                    </div>
                    <div className="bookRate">
                      <span>Florida sales tax ({taxRate(today) / 100}%)</span>
                      <span>{dollars(total - net)}</span>
                    </div>
                  </>
                ) : (
                  <div className="bookRate">
                    <span>{period}</span>
                  </div>
                )}
                <div className="bookTotal">
                  <strong>
                    {stage === "confirmed"
                      ? sampleDetails
                        ? "Sample total"
                        : "Paid"
                      : "Total due"}
                  </strong>
                  <strong>{dollars(total)}</strong>
                </div>
                <small>
                  <ShieldCheck size={16} />{" "}
                  {preview
                    ? "Demo checkout · no charge"
                    : wallet
                      ? "Square Sandbox · no charge"
                      : (paid === undefined ? "" : "Tax included · ") +
                        "Payment handled by Square"}
                </small>
              </div>
            )}
          {stage === "confirmed" && (
            <a
              className="bookDirections"
              href={directions}
              target="_blank"
              rel="noreferrer"
            >
              <Navigation size={17} /> Get directions
            </a>
          )}
        </aside>
      </div>
    </div>
  );
}
