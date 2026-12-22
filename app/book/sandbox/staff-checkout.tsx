"use client";

import { HostedGate } from "../../hosted-gate";
import { client } from "../../model";
import { signOut } from "../../resume";
import Checkout, { bookingApi } from "../checkout";

async function staffRequest(data: Record<string, unknown>) {
  const token = (await client?.auth.getSession())?.data.session?.access_token;
  if (!token) {
    signOut();
    throw Error("Sign in again to continue testing.");
  }
  return bookingApi(data, token);
}

export default function StaffCheckout() {
  if (!client) return null;
  return (
    <HostedGate>
      <Checkout mode="sandbox" request={staffRequest} signOut={signOut} />
    </HostedGate>
  );
}
