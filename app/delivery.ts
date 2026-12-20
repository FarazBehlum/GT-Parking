import type { CustomerDocument, Kind } from "./invoice";
import { call, demo, localTrial } from "./model";

const emailAddress = /^[a-zA-Z0-9._%+'-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
function checkRecipient(to: string) {
  if (to.length > 254 || !emailAddress.test(to))
    throw Error("Enter one valid customer email address.");
}

// One-click sending runs only in the fictional demo until an email service is
// connected. The demo records the send in team activity and delivers nothing.
export const directEmail = demo && !localTrial;
export async function sendEmail(
  to: string,
  doc: CustomerDocument,
  rental: number,
  kind: Kind,
) {
  checkRecipient(to);
  return (await call("emailDocument", {
    rental,
    kind,
    number: doc.number,
    to,
  })) as { at: string; delivered: boolean };
}

// Accept a single US number or an international number with its country code.
export function smsNumber(value: string) {
  const number = value.trim().replace(/[ ().-]/g, "");
  if (/^1?[2-9]\d{2}[2-9]\d{6}$/.test(number)) return "+1" + number.slice(-10);
  if (number.startsWith("+1"))
    return /^\+1[2-9]\d{2}[2-9]\d{6}$/.test(number) ? number : "";
  return /^\+[2-9]\d{6,14}$/.test(number) ? number : "";
}

// Opens Messages with the number and text filled in. Apple devices use &.
export function smsLink(phone: string, body: string) {
  const recipient = smsNumber(phone);
  const apple =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return recipient && body.trim()
    ? "sms:" +
        recipient +
        (apple ? "&" : "?") +
        "body=" +
        encodeURIComponent(body.trim())
    : undefined;
}

export function download(file: File) {
  const href = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = href;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60000);
}

// One picture of the whole document, pages stacked top to bottom, built from
// the same page images as the PDF. JPEG for files to send, PNG for the
// clipboard, which browsers accept only as PNG.
export async function documentImage(
  doc: CustomerDocument,
  type: "image/jpeg" | "image/png",
) {
  const pages = await Promise.all(
    doc.pages.map(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return img;
    }),
  );
  const gap = pages.length > 1 ? 24 : 0;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(...pages.map((p) => p.naturalWidth));
  canvas.height =
    pages.reduce((s, p) => s + p.naturalHeight, 0) + gap * (pages.length - 1);
  const ctx = canvas.getContext("2d")!;
  // JPEG has no transparency; the gap between pages shows as light grey.
  ctx.fillStyle = gap ? "#d4e0e7" : "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let y = 0;
  for (const p of pages) {
    ctx.drawImage(p, 0, y);
    y += p.naturalHeight + gap;
  }
  const blob = await new Promise<Blob | null>((done) =>
    canvas.toBlob(done, type, 0.92),
  );
  if (!blob) throw Error("Could not prepare the image.");
  return blob;
}

export function imageFile(doc: CustomerDocument, blob: Blob) {
  return new File([blob], doc.file.name.replace(/\.pdf$/, ".jpg"), {
    type: "image/jpeg",
  });
}

// Safari needs clipboard.write called straight from the tap, so the image is
// handed over as a promise that finishes afterwards.
export async function copyImage(doc: CustomerDocument) {
  if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined")
    throw Error(
      "This browser cannot copy images. Use Download JPG and attach the file.",
    );
  await navigator.clipboard.write([
    new ClipboardItem({ "image/png": documentImage(doc, "image/png") }),
  ]);
}

function mime64(bytes: Uint8Array) {
  let encoded = "";
  for (let i = 0; i < bytes.length; i += 57) {
    encoded += btoa(String.fromCharCode(...bytes.subarray(i, i + 57))) + "\r\n";
  }
  return encoded;
}

// X-Unsent opens a compose window in compatible desktop mail clients.
export async function emailDraft(to: string, doc: CustomerDocument) {
  checkRecipient(to);
  const boundary = "gt-" + crypto.randomUUID();
  const body = [
    "Hello,",
    "",
    "Attached is your " +
      doc.title.toLowerCase() +
      " " +
      doc.number +
      " from GT Parking.",
    doc.summary,
    "",
    "Questions? Call " + doc.phone + " or email " + doc.officeEmail + ".",
    "",
    "Thank you for choosing GT Parking.",
  ].join("\r\n");
  const name = doc.file.name;
  const message = [
    "X-Unsent: 1",
    "To: " + to,
    "Subject: GT Parking - " + doc.title + " " + doc.number,
    "MIME-Version: 1",
    'Content-Type: multipart/mixed; boundary="' + boundary + '"',
    "",
    "--" + boundary,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    mime64(new TextEncoder().encode(body)),
    "--" + boundary,
    'Content-Type: application/pdf; name="' + name + '"',
    'Content-Disposition: attachment; filename="' + name + '"',
    "Content-Transfer-Encoding: base64",
    "",
    mime64(new Uint8Array(await doc.file.arrayBuffer())),
    "--" + boundary + "--",
    "",
  ].join("\r\n");
  return new File([message], name.replace(/\.pdf$/, ".eml"), {
    type: "message/rfc822",
  });
}

export function printDocument(doc: CustomerDocument) {
  const win = window.open("", "_blank");
  if (!win) throw Error("Allow pop-ups to print, or download the PDF.");
  win.opener = null;
  win.document.title = doc.number;
  const style = win.document.createElement("style");
  style.textContent =
    "@page{size:letter;margin:0}body{margin:0}img{display:block;width:100%;max-width:8.5in;margin:auto;break-after:page}img:last-child{break-after:auto}";
  win.document.head.append(style);
  const images = doc.pages.map((src) => {
    const img = win.document.createElement("img");
    img.src = src;
    win.document.body.append(img);
    return img.decode();
  });
  return Promise.all(images).then(() => win.print());
}
