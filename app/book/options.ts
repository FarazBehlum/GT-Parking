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
// Temporary $100 online day rate since 2026-12-24 (D-108). It was 3000.
export const onlineRates: Rates = {
  daily: 10000,
  monthly: 75000,
};
