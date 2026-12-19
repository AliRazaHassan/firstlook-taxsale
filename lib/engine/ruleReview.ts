/** How far a rule pack's figures have been checked. Shown next to every pack in the app. */
export type RuleReview = {
  /** ISO date of the last check. */
  checkedOn: string;
  /** What the figures were checked against. */
  method: string;
  /** Points still to confirm on the official code before relying on them. */
  uncertain: string[];
  /** Always false until a licensed attorney signs off on the pack. */
  attorneyReviewed: false;
};

export const RULES_CHECKED_ON = "2026-12-19";

export function excerptReview(uncertain: string[]): RuleReview {
  return {
    checkedOn: RULES_CHECKED_ON,
    method: "Checked against statute text excerpts (official and annotated codes, county pages, court opinions)",
    uncertain,
    attorneyReviewed: false,
  };
}
