import type { Metadata } from "next";
import { legalConfig } from "@/lib/legal";
import { Contact, LegalPage } from "../_legal/LegalPage";
import styles from "../_legal/legal.module.css";

export const metadata: Metadata = { title: "Privacy Policy · FirstLook" };
export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  const c = legalConfig();
  return (
    <LegalPage title="Privacy Policy" config={c}>
      <p>
        This policy explains what FirstLook, operated by {c.company} (&ldquo;we&rdquo;), collects, why, who it is shared with and the choices you have.
        We do not sell personal information, show ads or use advertising trackers.
      </p>

      <h2>1. Without an account</h2>
      <p>
        Your buy box, bid settings, holdings, workspaces, checklists and auction sessions are saved in your browser&rsquo;s local storage, on your device.
        We do not receive them unless you sign in or turn on email alerts. Clearing your browser&rsquo;s site data deletes them.
      </p>

      <h2>2. What we collect, and why</h2>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>When</th>
              <th>What</th>
              <th>Why</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>You run research on a list</td>
              <td>The list you upload (parcel, address, owner name if present, amounts). It is processed to score the list and is not stored on our servers.</td>
              <td>To produce the results you asked for</td>
            </tr>
            <tr>
              <td>You sign in</td>
              <td>Your email address, sign-in and session records (stored only as one-way hashes), and the data you choose to sync (see section 1).</td>
              <td>To sign you in and keep your work across devices</td>
            </tr>
            <tr>
              <td>You turn on email alerts</td>
              <td>
                Your email address and a summary the alerts need: your holdings and, for each list row, only the sale date and screening results (no owner
                names or notes), plus which alerts were sent.
              </td>
              <td>To email you deadline reminders you asked for</td>
            </tr>
            <tr>
              <td>You register a county watch</td>
              <td>Your email address and the county.</td>
              <td>To record your interest in that county</td>
            </tr>
            <tr>
              <td>You ask the Copilot</td>
              <td>Your question and the analysis for the selected parcel.</td>
              <td>To generate an answer</td>
            </tr>
            <tr>
              <td>Any request</td>
              <td>Your IP address, kept briefly in memory for rate limiting, and standard server logs kept by our host.</td>
              <td>Security and abuse prevention</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2>3. Cookies</h2>
      <p>
        We set cookies only when you sign in: <code>fl_session</code> (keeps you signed in; HttpOnly, 30 days from last use) and <code>fl_account</code>{" "}
        (tells the page to load your synced data first). They are strictly necessary, so no consent banner is used. No analytics or advertising cookies are
        set.
      </p>

      <h2>4. Who we share data with</h2>
      <p>Only service providers that run the Service for us, under their own privacy and security terms:</p>
      <ul>
        <li>Hosting and database: Render (application and PostgreSQL database, United States).</li>
        <li>Email delivery: Resend, for sign-in links and alerts.</li>
        <li>AI: OpenAI, for Copilot questions, only when you use the Copilot. OpenAI states that API data is not used to train its models by default.</li>
        <li>Public-data lookups: parcel addresses are sent to the U.S. Census Bureau geocoder and Census Reporter to add location and neighborhood data.</li>
      </ul>
      <p>We may also disclose information if the law requires it, or to protect the Service and its users.</p>

      <h2>5. How long we keep it</h2>
      <ul>
        <li>Account and synced data: until you delete your account. Deleted items are removed from sync records after 90 days.</li>
        <li>Sessions: until you sign out or 30 days without use. Sign-in links: 1 day.</li>
        <li>Email alerts: until you unsubscribe or press &ldquo;Stop and delete&rdquo;; unconfirmed sign-ups are deleted after 7 days; records of sent alerts after 180 days.</li>
        <li>Uploaded lists: not stored after processing.</li>
      </ul>

      <h2>6. Your choices and rights</h2>
      <ul>
        <li>Delete your account and all synced data from the account menu (Delete account). Data in your browser stays until you clear it, or use &ldquo;Sign out and clear this browser&rdquo;.</li>
        <li>Stop email alerts with the unsubscribe link in any alert, or &ldquo;Stop and delete&rdquo; in the notifications panel.</li>
        <li>
          Ask us for a copy of your data, a correction or deletion: <Contact config={c} />. Depending on where you live (for example California), you may have
          further rights under local law; we will honor them and will not treat you differently for using them.
        </li>
      </ul>

      <h2>7. Security</h2>
      <p>
        Traffic is encrypted in transit. Sign-in links and session tokens are stored only as hashes. Access to the database is limited to running the Service.
        No system is perfectly secure; tell us at <Contact config={c} /> if you find a problem.
      </p>

      <h2>8. Children</h2>
      <p>FirstLook is not meant for anyone under 18, and we do not knowingly collect their information.</p>

      <h2>9. Changes</h2>
      <p>If we change this policy materially, we will update the effective date and, where we have your email, tell you before the change takes effect.</p>

      <h2>10. Contact</h2>
      <p>
        {c.company}: <Contact config={c} />
      </p>
    </LegalPage>
  );
}
