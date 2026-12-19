/**
 * Who runs this copy of FirstLook, for the Terms, Privacy Policy and contact links.
 * Set by the operator in the environment; placeholders show until they are set.
 */
export type LegalConfig = {
  company: string;
  supportEmail: string | null;
  governingLaw: string;
  /** True while any of the above is still a placeholder: the pages then say so at the top. */
  placeholder: boolean;
};

/** Date of the current wording. Change it whenever the text of either page changes. */
export const LEGAL_EFFECTIVE_DATE = "December 19, 2026";

export function legalConfig(): LegalConfig {
  const company = process.env.LEGAL_COMPANY_NAME?.trim();
  const email = process.env.SUPPORT_EMAIL?.trim();
  const law = process.env.LEGAL_GOVERNING_LAW?.trim();
  const validEmail = email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
  return {
    company: company || "[Company name]",
    supportEmail: validEmail,
    governingLaw: law || "[State]",
    placeholder: !company || !validEmail || !law,
  };
}
