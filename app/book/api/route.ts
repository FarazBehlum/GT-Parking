import { bookingRequest, settings } from "./service";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const config = settings();
  if (!config)
    return Response.json(
      { error: "Online checkout is not open." },
      { status: 503 },
    );
  return bookingRequest(request, config);
}
