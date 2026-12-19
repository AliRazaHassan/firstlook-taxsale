import type { Metadata } from "next";
import Link from "next/link";
import { legalConfig } from "@/lib/legal";
import { Contact, LegalPage } from "../_legal/LegalPage";

export const metadata: Metadata = { title: "Terms of Service · FirstLook" };
export const dynamic = "force-dynamic";

export default function TermsPage() {
  const c = legalConfig();
  return (
    <LegalPage title="Terms of Service" config={c}>
      <p>
        These terms govern your use of FirstLook (the &ldquo;Service&rdquo;), operated by {c.company} (&ldquo;we&rdquo;, &ldquo;us&rdquo;). By using
        the Service you agree to them. If you do not agree, do not use the Service.
      </p>

      <h2>1. What FirstLook is, and is not</h2>
      <p>
        FirstLook is decision-support software for researching tax-sale properties. It ranks parcels, estimates values and maximum bids, flags risks,
        summarizes county rules and tracks deadlines. <strong>It is not legal, tax, title, appraisal or investment advice</strong>, and using it does
        not create an attorney-client, fiduciary or advisory relationship.
      </p>
      <ul>
        <li>Scores, estimated values, maximum bids, risk flags and redemption figures are model outputs built from public data and your inputs. They can be wrong, incomplete or out of date.</li>
        <li>County and state rule summaries are informational. Unless a rule pack says otherwise, they have not been reviewed by an attorney. Laws, sale terms and deadlines change; the official sale notice and current law control.</li>
        <li>AI Copilot answers are generated automatically and can be mistaken.</li>
        <li>You are solely responsible for your bids and purchases, and for verifying title, liens, redemption rights, occupancy, condition, zoning and sale terms, with qualified professionals where appropriate.</li>
      </ul>

      <h2>2. Your account</h2>
      <p>
        You can use FirstLook without an account; your work is then saved only in your browser. If you sign in, you are responsible for keeping access
        to your email account secure, because sign-in links are sent there. You must give an email address you control and be at least 18 years old.
      </p>

      <h2>3. Your data</h2>
      <p>
        You keep all rights to the lists, notes and other data you put into FirstLook. You let us store and process it only to run the Service for you,
        as described in the <Link href="/privacy">Privacy Policy</Link>. You must have the right to use any list or data you upload.
      </p>

      <h2>4. Acceptable use</h2>
      <ul>
        <li>Do not use the Service to break any law, including laws on property sales, consumer protection, privacy, anti-discrimination or contacting property owners.</li>
        <li>Do not try to get around rate limits or security, access other users&rsquo; data, or overload the Service.</li>
        <li>Do not resell or copy the Service, or scrape it, without our written permission.</li>
      </ul>

      <h2>5. Third-party data and links</h2>
      <p>
        FirstLook uses and links to third-party sources such as the U.S. Census Bureau, county assessor sites, FEMA, EPA, Regrid, Zillow, Redfin and
        Google. We do not control them and are not responsible for their accuracy or availability.
      </p>

      <h2>6. Availability and changes</h2>
      <p>
        The Service may be unavailable at times, including on auction days. Keep your own copy of anything you need for a sale (for example, export the
        bid sheet beforehand). We may change or discontinue features. If we change these terms materially, we will update the effective date and, where
        we have your email, tell you before the change takes effect.
      </p>

      <h2>7. Fees</h2>
      <p>If paid plans are offered, their prices and billing terms will be shown before you buy and will form part of these terms.</p>

      <h2>8. Disclaimer of warranties</h2>
      <p>
        THE SERVICE IS PROVIDED &ldquo;AS IS&rdquo; AND &ldquo;AS AVAILABLE&rdquo;, WITHOUT WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
        MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, ACCURACY AND NON-INFRINGEMENT, TO THE FULLEST EXTENT THE LAW ALLOWS.
      </p>

      <h2>9. Limitation of liability</h2>
      <p>
        TO THE FULLEST EXTENT THE LAW ALLOWS, WE ARE NOT LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL OR PUNITIVE DAMAGES, OR FOR LOST
        PROFITS, LOST DATA OR LOSSES FROM ANY BID, PURCHASE OR INVESTMENT DECISION. OUR TOTAL LIABILITY FOR ANY CLAIM IS LIMITED TO THE GREATER OF THE
        AMOUNT YOU PAID US IN THE 12 MONTHS BEFORE THE CLAIM AND US $100.
      </p>

      <h2>10. Indemnity</h2>
      <p>You agree to cover our reasonable losses from claims arising out of your misuse of the Service or your breach of these terms.</p>

      <h2>11. Ending use</h2>
      <p>
        You can stop using FirstLook at any time and delete your account from the account menu. We may suspend or end access for a breach of these terms.
        Sections 1, 3, 8, 9, 10 and 12 survive.
      </p>

      <h2>12. Governing law</h2>
      <p>
        These terms are governed by the laws of {c.governingLaw}, without regard to conflict-of-law rules. Disputes go to the state or federal courts
        located there, unless the law where you live requires otherwise.
      </p>

      <h2>13. Contact</h2>
      <p>
        Questions about these terms: <Contact config={c} />.
      </p>
    </LegalPage>
  );
}
