export const vehicleTypes = [
  "Tractor + trailer",
  "Bobtail",
  "Trailer only",
  "Box truck",
  "Other commercial vehicle",
];
// Weekly was dropped from online booking on 2026-12-22 (D-085).
export const plans = { daily: "Daily", monthly: "Monthly" };
export type Plan = keyof typeof plans;
export type Rates = Record<Plan, number>;
// Online rates in cents, before sales tax (D-119, D-118).
export const onlineRates: Rates = {
  daily: 4000,
  monthly: 75000,
};
// Florida sales tax on parking plus the Broward County surtax, in hundredths of
// a percent, by Eastern payment date (D-118). The state updates county rates
// each January 1: https://floridarevenue.com/taxes/taxesfees/Pages/discretionary.aspx
export const taxRate = (day: string) => (day < "2027-01-01" ? 700 : 725);
// What the customer pays per day or month. The tax is rounded to the cent on
// each one, so the database can multiply by the number of days.
export function taxedRates(day: string): Rates {
  const taxed = (net: number) => net + Math.round((net * taxRate(day)) / 10000);
  return {
    daily: taxed(onlineRates.daily),
    monthly: taxed(onlineRates.monthly),
  };
}
