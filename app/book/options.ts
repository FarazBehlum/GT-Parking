export const vehicleTypes = [
  "Tractor + trailer",
  "Bobtail",
  "Trailer only",
  "Box truck",
  "Other commercial vehicle",
];
export const plans = { daily: "Daily", weekly: "Weekly", monthly: "Monthly" };
export type Plan = keyof typeof plans;
export type Rates = Record<Plan, number>;
export const onlineRates: Rates = {
  daily: 3000,
  weekly: 21000,
  monthly: 75000,
};
