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
export const onlineRates: Rates = {
  daily: 3000,
  monthly: 75000,
};
