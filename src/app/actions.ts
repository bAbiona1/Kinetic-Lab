"use server";

type OrderConfirmationResult = { success: boolean; error?: string };

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

export async function sendOrderConfirmation(orderData: {
  orderNumber: string;
  customerEmail: string;
  customerName: string;
  total: number;
  items: { name: string; quantity: number; price: number }[];
}): Promise<OrderConfirmationResult> {
  const domain = process.env.MAILGUN_DOMAIN;
  const apiKey = process.env.MAILGUN_API_KEY;
  const recipient = orderData.customerEmail.trim();

  if (!apiKey || !domain) {
    console.warn("Mailgun API credentials not detected.");
    return { success: false, error: "Missing API credentials" };
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return { success: false, error: "Invalid customer email address" };
  }

  const itemsHtml = orderData.items
    .map(
      (item) =>
        `<tr><td style="padding: 8px 0; border-bottom: 1px solid #eee;">${escapeHtml(item.name)} x ${item.quantity}</td><td style="padding: 8px 0; border-bottom: 1px solid #eee; text-align: right; font-weight: bold;">$${(item.price * item.quantity).toFixed(2)}</td></tr>`
    )
    .join("");

  const emailHtml = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #F4F4F2; padding: 40px; color: #111;">
      <div style="max-width: 520px; margin: 0 auto; background: #ffffff; padding: 36px; border-radius: 16px; border: 1px solid #e4e4e0;">
        <span style="font-size: 11px; font-weight: 700; letter-spacing: 2px; text-transform: uppercase; color: #FF3B00;">Order Confirmed</span>
        <h1 style="margin: 8px 0 4px 0; font-size: 28px; font-weight: 900; letter-spacing: -1px;">KINETIC-01</h1>
        <p style="color: #71717A; font-size: 13px; margin: 0 0 24px 0;">Order Reference: #${orderData.orderNumber}</p>

        <p style="font-size: 14px; margin-bottom: 20px;">Thank you for your order, <strong>${escapeHtml(orderData.customerName)}</strong>. Your technical apparel items have been reserved.</p>

        <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 24px;">
          <thead>
            <tr style="text-align: left; color: #71717A; font-size: 12px; border-bottom: 2px solid #111;">
              <th style="padding-bottom: 8px;">ITEM</th>
              <th style="padding-bottom: 8px; text-align: right;">PRICE</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
          <tfoot>
            <tr>
              <td style="padding-top: 16px; font-weight: 900; font-size: 16px;">TOTAL CHARGED</td>
              <td style="padding-top: 16px; font-weight: 900; font-size: 16px; text-align: right; color: #FF3B00;">$${orderData.total.toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>

        <div style="background-color: #F9F9F8; border-radius: 8px; padding: 12px 16px; font-size: 12px; color: #555;">
          <strong>Logistics:</strong> 2-7 working days Express Delivery.
        </div>
      </div>
    </div>
  `;

  try {
    const authString = Buffer.from(`api:${apiKey}`).toString("base64");
    const formData = new URLSearchParams();
    formData.append("from", `KINETIC LAB <postmaster@${domain}>`);
    formData.append("to", recipient);
    formData.append("subject", `Order Confirmed: #${orderData.orderNumber}`);
    formData.append("html", emailHtml);

    const response = await fetch(`https://api.mailgun.net/v3/${domain}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${authString}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formData.toString(),
    });

    if (!response.ok) {
      const responseBody = await response.text();
      let errorMessage = `Mailgun rejected the message (${response.status}).`;
      try {
        const details = JSON.parse(responseBody) as { message?: string };
        errorMessage = details.message || errorMessage;
      } catch {}
      console.error("Mailgun request rejected:", errorMessage);
      return { success: false, error: errorMessage };
    }

    return { success: true };
  } catch (err: unknown) {
    console.error("Mailgun error:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Unknown Mailgun error",
    };
  }
}