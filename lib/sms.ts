import "server-only";

// MSG91 Flow API — the standard way to send transactional SMS in India,
// because Indian carriers require every transactional SMS to use a
// pre-approved DLT (Distributed Ledger Technology) template; you cannot
// send arbitrary free-text SMS to Indian numbers the way you can with
// email. MSG91_TEMPLATE_ID below must point at a template already
// approved for this account, and the var1/var2/var3 mapping in
// sendInvoiceLinkSms() must match that template's placeholder order — e.g.
// a template reading "Your invoice {{var1}} for {{var2}} is ready: {{var3}}"
// maps invoiceNumber -> var1, amount -> var2, link -> var3. Adjust the
// mapping here once the approved template's exact wording is known.
//
// Both env vars are optional: if either is unset, sendInvoiceLinkSms()
// returns `{ configured: false }` instead of throwing, so the rest of the
// app (the "Copy link" button in particular) works today even before a
// provider account exists — see InvoiceDetail.tsx.
const MSG91_AUTH_KEY = process.env.MSG91_AUTH_KEY;
const MSG91_TEMPLATE_ID = process.env.MSG91_TEMPLATE_ID;
const MSG91_FLOW_URL = "https://control.msg91.com/api/v5/flow/";

export function isSmsConfigured(): boolean {
  return Boolean(MSG91_AUTH_KEY && MSG91_TEMPLATE_ID);
}

export type SendSmsResult =
  | { success: true }
  | { success: false; configured: boolean; error: string };

// India-only: accepts a bare 10-digit mobile or one already prefixed with
// the country code, and normalizes to MSG91's expected "91XXXXXXXXXX"
// format. Returns null for anything else (landlines, missing numbers,
// non-Indian numbers) rather than guessing.
function normalizeIndianMobile(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  return null;
}

export async function sendInvoiceLinkSms(params: {
  phone: string;
  invoiceNumber: string;
  amount: string;
  link: string;
}): Promise<SendSmsResult> {
  if (!MSG91_AUTH_KEY || !MSG91_TEMPLATE_ID) {
    console.warn(
      "[sms] MSG91_AUTH_KEY/MSG91_TEMPLATE_ID not set — SMS not sent. Would have sent:",
      params
    );
    return {
      success: false,
      configured: false,
      error: "SMS sending isn't set up yet — add MSG91_AUTH_KEY and MSG91_TEMPLATE_ID to send real messages.",
    };
  }

  const mobile = normalizeIndianMobile(params.phone);
  if (!mobile) {
    return {
      success: false,
      configured: true,
      error: "This customer's phone number isn't a valid Indian mobile number.",
    };
  }

  try {
    const response = await fetch(MSG91_FLOW_URL, {
      method: "POST",
      headers: { authkey: MSG91_AUTH_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        template_id: MSG91_TEMPLATE_ID,
        recipients: [
          {
            mobiles: mobile,
            var1: params.invoiceNumber,
            var2: params.amount,
            var3: params.link,
          },
        ],
      }),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      console.error("[sms] MSG91 request failed:", response.status, body);
      return { success: false, configured: true, error: "Failed to send SMS. Please try again." };
    }

    return { success: true };
  } catch (err) {
    console.error("[sms] MSG91 request error:", err);
    return { success: false, configured: true, error: "Failed to send SMS. Please try again." };
  }
}
