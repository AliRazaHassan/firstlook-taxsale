import type { EmailContent } from "../alerts/core";
import { escapeHtml } from "../alerts/page";
import { LOGIN_LINK_MINUTES } from "./store";

export function signInEmail(link: string): EmailContent {
  const safe = escapeHtml(link);
  return {
    subject: "Your FirstLook sign-in link",
    text: `Open this link to sign in to FirstLook:\n\n${link}\n\nIt works once and expires in ${LOGIN_LINK_MINUTES} minutes. If you did not ask for it, ignore this email: nobody can sign in without the link.`,
    html: `<div style="font-family:Inter,system-ui,sans-serif;color:#0b1220;max-width:480px">
<p style="font-weight:700">FirstLook</p>
<p>Open this link to sign in:</p>
<p><a href="${safe}" style="display:inline-block;background:#047857;color:#fff;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:9px">Sign in to FirstLook</a></p>
<p style="color:#475569;font-size:14px">It works once and expires in ${LOGIN_LINK_MINUTES} minutes. If you did not ask for it, ignore this email: nobody can sign in without the link.</p>
</div>`,
  };
}
