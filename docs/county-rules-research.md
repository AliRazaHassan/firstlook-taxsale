# County rule packs: statute check and sources

Informational research notes, not legal advice. Researched 2026-12-19.

## How this was checked (read first)

- Figures were checked against excerpts of the statute text returned by search (official legislature sites, annotated codes, county treasurer pages, court opinions), not a full read of the official current code. Quotes are the statute wording as it appears in those excerpts.
- **UNCERTAIN** marks figures where sources disagree, only secondary sources were found, or a recent amendment could not be confirmed.
- Nothing here has been reviewed by an attorney. This file is the starting point for that review: each state lists its sources.

---

## (a) Verifying the existing packs

### Georgia (ga-clayton, ga-generic): figures CORRECT, small wording points

- **Premium, O.C.G.A. § 48-4-42(a): correct.** Quote of current text (2022+ Justia, same in 2025 code): "A premium of 20 percent of the amount for the first year or fraction of a year which has elapsed between the date of the sale and the date on which the redemption payment is made and 10 percent for each year or fraction of a year thereafter." This matches `premiumFirstYearPct: 0.2`, `premiumAdditionalYearPct: 0.1` and the model's "extra years rounded up". *Southerland v. Bradshaw* (Ga.) treats each year as a 12-month period counted from the sale date, which also matches the model.
- **Base of the premium (wording only):** the redemption amount is the price paid at the sale (as recited in the tax deed), plus taxes the purchaser paid after the sale, special assessments, and (since the 2016 amendment) HOA/condo assessments the purchaser paid. The premium is a percentage of that total. The pack says "of the amount paid", which slightly understates the base. That is harmless for the model, which applies the premium to the bid.
- **Sheriff's cost:** § 48-4-42(b) adds the sheriff's cost when redemption comes more than 30 days after the § 48-4-45 notice. This isn't modeled. It's minor.
- **Barment, §§ 48-4-45 / 48-4-46: correct as stated.** Case law reads § 48-4-45 as requiring that "12 months shall have elapsed before the right to redeem property shall be foreclosed and before notice of the right to foreclose the right shall be served" (Wallace v. President Street, 1993). All three parts of § 48-4-45(a) are mandatory: personal/mail service on the taxpayer, occupants and every holder of a right, title, interest or lien, plus publication for sales on or after 7/1/1989 (§ 48-4-45(a)(3)). § 48-4-46 prescribes the form of the notice. Practice notices set the bar date at a stated date "or thirty (30) days after legal service of the notice, whichever was later". So the realistic earliest barment is about 13 months, not 12. The existing `clearTitleMonths: 6` covers that.
- **No 2023–2026 amendment** to §§ 48-4-42 or 48-4-45 turned up. The latest change found is 2016.
- Suggested basis tweak (optional): "...premium on the amount paid plus post-sale taxes, assessments and HOA dues the purchaser paid; barment notice may be served only after 12 months, and the right is barred no sooner than 30 days after service."

### Florida (fl-generic): figures CORRECT, one imprecise sentence in `basis`

- **Fla. Stat. § 197.472(1) (2026 text):** a person may redeem a tax certificate "at any time after the certificate is issued and before a tax deed is issued, unless full payment for a tax deed is made to the clerk of the court". So redemption is cut off when the winning bidder **pays in full**, which comes before the deed is issued. The current basis says "redemption ends when the tax deed is issued". Suggested fix: "redemption ends once full payment for the tax deed is made to the clerk (§ 197.472(1)); the clerk then issues and records the deed (§ 197.542)". The modeled numbers (`postSaleRedemption: false`, `periodMonths: 0`) are right for a deed buyer.
- **§ 197.542:** the clerk issues and records the deed once paid. If the high bidder doesn't pay, the land is re-advertised. For homestead property the bid must also cover one-half of the homestead's assessed value, due within 30 days of the sale. That point is worth adding to `diligenceExtras`.
- **§ 197.502(1):** quote: "The holder of a tax certificate at any time after 2 years have elapsed since April 1 of the year of issuance of the tax certificate and before the cancellation of the certificate, may file the certificate and an application for a tax deed". This doesn't affect the deed-buyer model. It matters only if you model certificate buyers (Florida certificate interest rules, max 18% bid down and a 5% minimum, are in §§ 197.172 / 197.432 / 197.472. The search excerpts didn't include the 18% / 5% text, so that is **UNCERTAIN** at this level of checking).

### Texas (tx-generic): figures CORRECT for homestead/ag. Add the non-homestead rule and the clock start

- **Tex. Tax Code § 34.21(a), homestead or agricultural-use land, 2-year period: correct.** Quote (FindLaw, current as of 1/1/2026): the owner pays the amount bid and costs "plus a redemption premium of 25 percent of the aggregate total if the property is redeemed in the first year of the redemption period or 50 percent of the aggregate total if the property is redeemed in the second year of the redemption period". 50% is the total in year 2, not 25% + 50%. The model's 0.25 + 1 × 0.25 = 0.50 for months 13–24 is therefore right.
- **§ 34.21(e), other property: missing from the pack.** Property that was not a homestead or ag land when suit was filed may be redeemed "not later than the 180th day" after the purchaser's deed is filed for record, and the premium is **capped at 25 percent** (the 180-day/25% language comes from 2003 H.B. 1125). The pack's basis says only "180 days otherwise". Add: "non-homestead: 180 days, premium 25%".
- **The clock starts when the deed is recorded, not on the auction date.** § 34.21 runs both periods from the date the purchaser's deed is filed for record. The model's months-after-sale approximation is fine for planning, but the basis should say so.
- **Premium base:** the "aggregate total" includes the amount bid, the deed recording fee, taxes/penalties/interest the purchaser paid after the sale, and certain costs. It is not the bid alone, so the model slightly understates the premium.
- **Pending change, UNCERTAIN:** 2025 H.B. 3581 (89th Leg.) would let owners 65+ redeem a residence homestead up to 4 years after the deed is recorded. It was contingent on a constitutional amendment. I found only the introduced text and fiscal note, with no evidence it was enacted. Treat it as not in force unless confirmed.
- Keeping 24 months as the default (because homestead status is unknown) is reasonable and conservative.

**Bottom line for (a):** no numeric figure in the existing packs is wrong. Recommended text fixes: FL basis (cutoff is full payment to the clerk, not deed issuance); TX basis (add the 180-day/25% rule for non-homestead property and that the period runs from deed recording); GA (optional: barment no sooner than about 13 months; the premium base includes post-sale taxes/HOA).

---

## (b) Proposed statewide packs

### Modeling notes for lien states

- For tax lien states, `RedemptionTerms` describes the lien certificate. `periodMonths` is the time before the holder can foreclose or apply for a deed. `premiumFirstYearPct` / `premiumAdditionalYearPct` are the annual interest or penalty the owner pays, as a fraction of the certificate amount.
- Where the rate is **bid down** at auction (AZ, IL, NJ, and certificate counties in OH/AL), the pack uses the **statutory ceiling**. Competitive winning rates are often far lower, sometimes 0%. Since `redeemedProfitAtMaxBid` uses this figure, the ceiling **overstates** what a redeemed certificate earns. Recommendation: let users enter their won rate, or label the result "at statutory maximum".
- `clearTitleMonths` / `clearTitleCost` are planning assumptions everywhere, not statutory figures.

### States included (statute text seen via excerpts)

AL, AZ, CO, IL (UNCERTAIN period), IN, IA, MD (UNCERTAIN on rate and scope), MI, NJ, NC, OH, PA, SC, TN, CA. All 15 are included, each with the uncertainties flagged.

### Not verified

None excluded outright. Items that are **partially** unverified within the included states:
- **IL:** the length of the redemption period for certificates issued on or after 1/1/2024. Sources say 2.5 years for residential 1–6 units, but one ILGA page shows 3 years, possibly from a 104th GA amendment, and S.B. 3494 (2026) proposes 5 years.
- **MD:** the county redemption rates (6% default; Baltimore City 24%; Montgomery 20% non-owner-occupied / 6% owner-occupied in June 2026; an owner-occupied cap of 10% is cited for § 14-820). Also whether the 9-month owner-occupied rule in § 14-833 is statewide or Baltimore City only.
- **TN:** the 12% per annum redemption interest comes from a secondary source. The 2014 code said 1% per month, which works out the same annually.
- **CO:** the 13% rate for sales after Oct 1, 2026 comes from a third-party site. 14% for Oct 2025–Sep 2026 is confirmed by the Division of Banking.
- **AL:** whether the 8% rate (sales on or after 1/1/2020, Act 2018-494) is still current. The optional county tax-lien-auction regime (Art. 7, § 40-10-180 et seq.) is not modeled.
- **OH:** the § 5721.30 et seq. certificate regime is modeled only in text.
- **PA:** the Philadelphia/Pittsburgh MCTLA 9-month redemption and its 10% rate are modeled only in text. The 10% rate is quoted from older case law.

### TypeScript (paste into `COUNTY_RULES`)

```ts
  {
    id: "al-generic", state: "AL", county: "Statewide pattern", saleType: "hybrid",
    label: "Alabama pattern (tax certificate, 3-year redemption)",
    redemptionSummary:
      "Alabama counties sell a certificate of purchase; the owner (and other interested parties) can redeem for 3 years from the sale, after which the holder can request a tax deed. Some counties instead hold tax-lien auctions under a separate article with different rules.",
    paymentWindow: "Set by the county revenue commissioner/tax collector; usually same day or within a short stated window.",
    commonSurvivingLiens: ["Federal tax liens (IRS can redeem; check 26 U.S.C. § 7425)", "Municipal assessments / weed and demolition liens", "HOA assessments (check declaration)", "Easements and recorded covenants"],
    diligenceExtras: ["Confirm whether the county uses certificate sales or the tax-lien auction article", "Excess bid over the taxes earns interest only up to 15% of market value", "Expect a quiet-title action after the deed before title insurers will insure", "Check owner occupancy: possession and ejectment rules affect redemption"],
    overbidWarning: "Bid above taxes earns interest only on the part up to 15% of assessed market value; the rest earns nothing if redeemed.",
    sourcesNote: "State pattern only. Confirm the county's sale type and terms with the revenue commissioner and current Code of Alabama.",
    redemption: {
      postSaleRedemption: true,
      periodMonths: 36,
      premiumFirstYearPct: 0.08,
      premiumAdditionalYearPct: 0.08,
      clearTitleMonths: 9,
      clearTitleCost: 4000,
      basis: "Ala. Code § 40-10-120 (3-year redemption period); § 40-10-122 (redemption from a purchaser other than the state: amount paid plus interest; 8% per annum for sales on or after Jan 1, 2020 per Act 2018-494 and Ala. Admin. Code r. 810-4-6-.02, 12% for earlier sales; interest on excess bid only up to 15% of market value). Premium modeled as simple 8%/yr on the bid. UNCERTAIN: confirm the current rate. Clear-title months/cost are planning assumptions (deed after 3 years, then quiet title).",
    },
  },
  {
    id: "az-generic", state: "AZ", county: "Statewide pattern", saleType: "tax_lien",
    label: "Arizona pattern (tax lien certificate, bid-down interest)",
    redemptionSummary:
      "Arizona county treasurers sell tax lien certificates. Bidding starts at 16% and goes down; the lowest interest rate wins. The owner may redeem until judgment; the holder may sue to foreclose the right to redeem starting 3 years after the sale (and must within 10 years).",
    paymentWindow: "Online auction run by each county treasurer; payment due shortly after the auction per county rules.",
    commonSurvivingLiens: ["Federal tax liens", "Later-year taxes (holder may pay subtaxes)", "HOA assessments may remain", "Easements / CC&Rs"],
    diligenceExtras: ["Model returns at your expected winning rate, not 16%", "30-day pre-suit notice is required before foreclosure", "Foreclosure is a court action: budget attorney fees", "Check for bankruptcy filings, which stay foreclosure"],
    overbidWarning: "Competitive bidding often drives rates far below 16%; do not underwrite at the ceiling.",
    sourcesNote: "State pattern only. Confirm with the county treasurer's lien-sale booklet and current A.R.S. Title 42, Ch. 18.",
    redemption: {
      postSaleRedemption: true,
      periodMonths: 36,
      premiumFirstYearPct: 0.16,
      premiumAdditionalYearPct: 0.16,
      clearTitleMonths: 6,
      clearTitleCost: 4000,
      basis: "A.R.S. § 42-18114 (lien goes to bidder accepting the lowest interest rate); § 42-18053 (16% per year simple maximum, partial month counted as full); § 42-18153 (redemption at the rate stated in the certificate); § 42-18201 (foreclosure action from 3 to 10 years after sale; § 42-18202 30-day notice). Premium fields are the 16% statutory ceiling; actual rates are usually lower. Clear-title months/cost are planning assumptions for the judicial foreclosure.",
    },
  },
  {
    id: "co-generic", state: "CO", county: "Statewide pattern", saleType: "tax_lien",
    label: "Colorado pattern (tax lien certificate, treasurer's deed after 3 years)",
    redemptionSummary:
      "Colorado treasurers sell tax lien certificates. Redemption interest is set each year at 9 points above the Federal Reserve discount rate. The holder may apply for a treasurer's deed 3 years after the sale; notice is required and the owner may redeem until the deed issues.",
    paymentWindow: "County auctions (often online) in October–November; payment typically due the same or next day.",
    commonSurvivingLiens: ["Federal tax liens", "Some special district / municipal liens", "Easements", "HOA assessments (depending on declaration)"],
    diligenceExtras: ["Premiums bid above the lien are generally not repaid with interest on redemption", "Rate is fixed by the sale year (14% for Oct 2025–Sep 2026)", "Original certificate required to apply for a deed", "Treasurer's deed usually needs quiet title for insurable title"],
    overbidWarning: "Premium bids reduce your real return because only the lien amount earns interest.",
    sourcesNote: "State pattern only. Confirm with the county treasurer and the Colorado Division of Banking rate memo.",
    redemption: {
      postSaleRedemption: true,
      periodMonths: 36,
      premiumFirstYearPct: 0.13,
      premiumAdditionalYearPct: 0.13,
      clearTitleMonths: 6,
      clearTitleCost: 3500,
      basis: "C.R.S. § 39-12-103 (redemption interest = discount rate + 9 points, set Sept 1 by the bank commissioner: 15% from Oct 2024, 14% from Oct 2025 per Division of Banking; 13% from Oct 2026 per a third-party source, UNCERTAIN); § 39-11-120 (deed may be applied for 'after the expiration of the term of three years from the date of the sale'); § 39-11-128 (notice). Clear-title months/cost are planning assumptions (deed notice period plus quiet title).",
    },
  },
  {
    id: "il-generic", state: "IL", county: "Statewide pattern", saleType: "tax_lien",
    label: "Illinois pattern (tax certificate, penalty bid, petition for deed)",
    redemptionSummary:
      "Illinois annual tax sales award certificates to the bidder offering the lowest penalty percentage. The owner redeems by paying the certificate amount plus a penalty that grows each 6 months. After the redemption period (which the holder may extend) the holder petitions the circuit court for a tax deed.",
    paymentWindow: "Annual county tax sale; payment due at or shortly after the sale per county collector rules.",
    commonSurvivingLiens: ["Federal tax liens", "Later-year taxes (subsequent taxes must be paid)", "Some municipal liens and demolition liens", "Easements / covenants"],
    diligenceExtras: ["Strict take-notice and service rules for the deed petition: missing one can void the deed", "Confirm the redemption period that applies to the certificate's issue date", "Check for vacant / commercial classes with shorter periods", "Budget the deed petition and possible sale-in-error issues"],
    overbidWarning: "Penalty bids are commonly far below the 18% ceiling; underwrite at your winning rate.",
    sourcesNote: "State pattern only. Confirm with the county collector/clerk and current 35 ILCS 200/Art. 21–22 on ilga.gov.",
    redemption: {
      postSaleRedemption: true,
      periodMonths: 30,
      premiumFirstYearPct: 0.36,
      premiumAdditionalYearPct: 0.36,
      clearTitleMonths: 6,
      clearTitleCost: 4500,
      basis: "35 ILCS 200/21-215 (lowest penalty percentage wins, max 18% per 6 months); § 21-355 (redemption = certificate amount times the penalty bid for each 6-month period); § 21-350 (2 years generally; 2.5 years for residential 1–6 units for certificates issued on or after 1/1/2024 per P.A. 103-555; 1 year for vacant/7+ units/commercial. UNCERTAIN: one ILGA text shows 3 years); § 21-385 (holder may extend); § 22-30 (deed petition). Premium fields are the 36%/yr ceiling (2 x 18%); actual bids are usually lower. Clear-title months/cost are planning assumptions.",
    },
  },
  {
    id: "in-generic", state: "IN", county: "Statewide pattern", saleType: "hybrid",
    label: "Indiana pattern (certificate sale, 1-year redemption, deed petition)",
    redemptionSummary:
      "Indiana county tax sales award a certificate of sale. The owner may redeem for 1 year (120 days for commissioner's certificate sales of county-held liens). After the period and required notices, the buyer petitions the court for a tax deed.",
    paymentWindow: "County auction (often online); payment due by the close of the sale day or per county notice.",
    commonSurvivingLiens: ["Federal tax liens", "Easements and covenants", "Some municipal / sewer liens", "Later-year taxes"],
    diligenceExtras: ["Notices to owners and interested parties have statutory deadlines before the period ends", "Redemption pays 110%/115% of the minimum bid, not of your bid", "Overbid portion earns only 5%/yr (sales after 6/30/2014)", "Expect a deed petition and possibly quiet title"],
    overbidWarning: "Bidding far over the minimum bid sharply lowers the return if the owner redeems.",
    sourcesNote: "State pattern only. Confirm with the county auditor/treasurer sale notice and current IC 6-1.1-24/25.",
    redemption: {
      postSaleRedemption: true,
      periodMonths: 12,
      premiumFirstYearPct: 0.10,
      premiumAdditionalYearPct: 0,
      clearTitleMonths: 4,
      clearTitleCost: 3000,
      basis: "IC 6-1.1-25-4 (redemption period 1 year; 120 days for certain county-held / assigned certificates); IC 6-1.1-25-2 (redemption = 110% of the minimum bid if within 6 months, 115% if within 1 year, plus 5%/yr on the amount over the minimum bid for sales after 6/30/2014). Premium modeled as 10% of the bid: exact only when bid = minimum bid; lower in effect when you overbid. Clear-title months/cost are planning assumptions for the deed petition.",
    },
  },
  {
    id: "ia-generic", state: "IA", county: "Statewide pattern", saleType: "tax_lien",
    label: "Iowa pattern (tax sale certificate, 2%/month)",
    redemptionSummary:
      "Iowa treasurers sell tax sale certificates. Redemption interest is 2% per month (partial month counts as full). After 1 year 9 months the holder may serve notice of expiration; redemption ends 90 days after service is complete, then a deed may issue.",
    paymentWindow: "Annual sale in June; payment due on sale day per county treasurer.",
    commonSurvivingLiens: ["Federal tax liens", "Special assessments not included in the sale", "Easements", "Later-year taxes (holder may pay)"],
    diligenceExtras: ["Ties are broken by bidding down the percentage of undivided interest", "Notice-of-expiration service must be exact or the deed is at risk", "Owner may still redeem until 90 days after notice service", "Plan quiet title after deed for insurable title"],
    overbidWarning: "Returns are fixed by statute; the main risk is a defective expiration notice, not the bid.",
    sourcesNote: "State pattern only. Confirm with the county treasurer and Iowa Code ch. 446–448 on legis.iowa.gov.",
    redemption: {
      postSaleRedemption: true,
      periodMonths: 24,
      premiumFirstYearPct: 0.24,
      premiumAdditionalYearPct: 0.24,
      clearTitleMonths: 4,
      clearTitleCost: 2500,
      basis: "Iowa Code § 447.1 (redemption: sale amount plus interest of 2% per month, partial month counted as a month); § 447.9 (notice of expiration may be served after 1 year 9 months from sale); § 447.12 (right expires 90 days after service complete); § 446.16 (bidding on undivided interest). Premium modeled as 24%/yr simple. Period = 21 months + 90 days ≈ 24 months. Clear-title months/cost are planning assumptions.",
    },
  },
  {
    id: "md-generic", state: "MD", county: "Statewide pattern", saleType: "tax_lien",
    label: "Maryland pattern (certificate of sale, foreclosure of redemption)",
    redemptionSummary:
      "Maryland counties sell certificates of sale. The owner may redeem until a court forecloses the right of redemption. The holder may file to foreclose after 6 months (9 months for owner-occupied residential), after two pre-filing notices, and must file within 2 years or the certificate is void.",
    paymentWindow: "County tax sale (often online) in spring/summer; payment and any high-bid premium due per county terms.",
    commonSurvivingLiens: ["Federal tax liens", "Ground rent (in some areas)", "Water/sewer charges (varies by county)", "Easements / HOA"],
    diligenceExtras: ["Redemption interest is set by county law (6% default; up to 24% locally; owner-occupied capped)", "High-bid premiums in some counties are refunded without interest", "Two required pre-filing notices: 2 months / 30 days", "Fee recovery on redemption is limited by § 14-843"],
    overbidWarning: "In premium counties, bidding above the opening price ties up cash that earns nothing.",
    sourcesNote: "State pattern only. Confirm the county's redemption rate and premium rules with the county finance office and current Tax-Property Art. §§ 14-808 to 14-854.",
    redemption: {
      postSaleRedemption: true,
      periodMonths: 6,
      premiumFirstYearPct: 0.06,
      premiumAdditionalYearPct: 0.06,
      clearTitleMonths: 9,
      clearTitleCost: 4500,
      basis: "Md. Code, Tax-Prop. § 14-833 (foreclosure complaint after 6 months; 9 months for owner-occupied residential, scope UNCERTAIN; not until 2 months after first notice and 30 days after second; certificate void if not filed within 2 years); § 14-820 (redemption interest 6%/yr unless set by local law, e.g., Baltimore City 24%, Montgomery 20% non-owner-occupied; owner-occupied capped, cited as 10%, UNCERTAIN); § 14-843 (fees). Premium fields use the 6% statutory default: replace with the county rate. Clear-title months/cost are planning assumptions for the foreclosure suit.",
    },
  },
  {
    id: "mi-generic", state: "MI", county: "Statewide pattern", saleType: "tax_deed",
    label: "Michigan pattern (county foreclosure, auction deed)",
    redemptionSummary:
      "Michigan forecloses delinquent property through circuit-court judgment (usually by the county treasurer). Owners may redeem until March 31 after the judgment (or 21 days after entry in a contested case); title then vests absolutely in the foreclosing unit, which sells at auction. Buyers face no post-sale redemption.",
    paymentWindow: "Summer/fall online auctions; full payment typically within a day or two of the auction.",
    commonSurvivingLiens: ["Federal tax liens (may survive; check notice)", "Some municipal / state liens", "Easements", "Future installments of special assessments"],
    diligenceExtras: ["Local units have a right of first refusal before the auction", "Former owners claim surplus under MCL 211.78t, not from the buyer", "Inspect: many parcels are vacant or blighted", "Check for occupancy; eviction may be needed"],
    overbidWarning: "Auction prices can climb above value; vacant lots carry ongoing holding costs.",
    sourcesNote: "State pattern only. Confirm with the county treasurer's auction terms and current MCL 211.78 et seq.",
    redemption: {
      postSaleRedemption: false,
      periodMonths: 0,
      premiumFirstYearPct: 0,
      premiumAdditionalYearPct: 0,
      clearTitleMonths: 6,
      clearTitleCost: 3000,
      basis: "MCL 211.78g / 211.78k (redemption until March 31 after the foreclosure judgment; judgment states title vests absolutely 'without any further rights of redemption', § 211.78k(5)(b)); § 211.78m (auction sale); § 211.78t (surplus claims after Rafaeli v. Oakland County, 2020). Clear-title months/cost are planning assumptions for quiet title.",
    },
  },
  {
    id: "nj-generic", state: "NJ", county: "Statewide pattern", saleType: "tax_lien",
    label: "New Jersey pattern (tax sale certificate, bid-down interest / premium)",
    redemptionSummary:
      "New Jersey municipalities sell tax sale certificates. Bidding starts at 18% interest and goes down; at 0% bidders offer a premium. Private holders may file to foreclose 2 years after the sale (earlier for abandoned property); the owner may redeem until final judgment.",
    paymentWindow: "Municipal tax sale (many online); payment due by the end of the sale day or per notice.",
    commonSurvivingLiens: ["Federal tax liens", "Later municipal charges (holder may pay subsequent taxes)", "Easements", "Environmental issues (not cleared by foreclosure)"],
    diligenceExtras: ["Premiums are held by the municipality and returned without interest on redemption (forfeited after 5 years if not foreclosed)", "Redemption adds a one-time penalty of 2%/4%/6% by certificate size", "Foreclosure is in Superior Court; surplus-equity rules changed in 2024", "Abandoned-property exception allows earlier foreclosure"],
    overbidWarning: "Premium bids earn no interest; at 0% the only return may be the one-time penalty.",
    sourcesNote: "State pattern only. Confirm with the municipal tax collector and current N.J.S.A. 54:5-1 et seq.",
    redemption: {
      postSaleRedemption: true,
      periodMonths: 24,
      premiumFirstYearPct: 0.18,
      premiumAdditionalYearPct: 0.18,
      clearTitleMonths: 12,
      clearTitleCost: 6000,
      basis: "N.J.S.A. 54:5-32 (bidding down from 18%; premium bids at 0%); § 54:5-58 (redemption interest at the certificate rate, max 18%/yr); § 54:5-61 (one-time penalty 2% over $200, 4% over $5,000, 6% over $10,000; whether tiers stack is UNCERTAIN; not modeled); § 54:5-86 (foreclosure after 2 years for private holders, abandoned-property exception). Premium fields are the 18% ceiling. 2024 amendments (P.L.2024, c.39) on surplus equity UNCERTAIN in detail. Clear-title months/cost are planning assumptions for the foreclosure.",
    },
  },
  {
    id: "nc-generic", state: "NC", county: "Statewide pattern", saleType: "tax_deed",
    label: "North Carolina pattern (tax foreclosure sale, upset bids)",
    redemptionSummary:
      "North Carolina sells through tax foreclosure (court action under G.S. 105-374 or in rem under 105-375). The high bid is open to upset bids for 10 days after the report of sale; the owner may redeem until confirmation. There is no redemption after the sale is confirmed.",
    paymentWindow: "Deposit at the sale; balance due after confirmation per the commissioner/clerk.",
    commonSurvivingLiens: ["Federal tax liens", "Easements", "Some municipal liens", "HOA (check whether named in the suit)"],
    diligenceExtras: ["Each upset bid (5%, min $750) restarts the 10-day period", "Funds are tied up until confirmation", "Check that all lienholders were named in the action", "Title insurers may want a review of the foreclosure file"],
    overbidWarning: "Upset bidding can push the price well past your initial winning bid; set a hard cap.",
    sourcesNote: "State pattern only. Confirm with the county tax office / foreclosure attorney and current G.S. Chapter 105, Art. 26.",
    redemption: {
      postSaleRedemption: false,
      periodMonths: 0,
      premiumFirstYearPct: 0,
      premiumAdditionalYearPct: 0,
      clearTitleMonths: 2,
      clearTitleCost: 1500,
      basis: "G.S. 105-374(o)–(p) (exceptions and increased bids within 10 days of the report; confirmation after); 105-374(e)/(i) and 1-339.57 (redemption only before confirmation / before the upset period ends); 1-339.25 (upset bid amount, cross-referenced, UNCERTAIN). No post-confirmation redemption. Clear-title months/cost are planning assumptions for the upset/confirmation period and title review.",
    },
  },
  {
    id: "oh-generic", state: "OH", county: "Statewide pattern", saleType: "hybrid",
    label: "Ohio pattern (foreclosure sale; certificates in some counties)",
    redemptionSummary:
      "Most Ohio counties sell through sheriff's foreclosure sales (or forfeited-land and board-of-revision sales). Redemption is allowed only until the court confirms the sale. Some larger counties also sell tax certificates (max 18% simple interest, bid down) whose holders may seek foreclosure after 1 year.",
    paymentWindow: "Sheriff sale deposit at the sale; balance within the period in the sale terms, typically about 30 days.",
    commonSurvivingLiens: ["Federal tax liens", "Easements", "Some municipal assessments", "HOA (if not named)"],
    diligenceExtras: ["Confirm whether the parcel is a sheriff sale, forfeited land or certificate sale", "Redemption is cut off at confirmation, not at the auction", "Check that all interested parties were named in the foreclosure", "Certificate sales: model your bid rate, not 18%"],
    overbidWarning: "Owners and lienholders can redeem until confirmation; don't spend on the property before then.",
    sourcesNote: "State pattern only. Confirm with the county treasurer/sheriff and current R.C. Chapters 323, 5721 and 5723.",
    redemption: {
      postSaleRedemption: false,
      periodMonths: 0,
      premiumFirstYearPct: 0,
      premiumAdditionalYearPct: 0,
      clearTitleMonths: 3,
      clearTitleCost: 2000,
      basis: "R.C. 5721.25 (redemption 'before the filing of an entry of confirmation of sale' or the § 323.78 alternative period); 2014-Ohio-3656 (right not limited to the owner). Certificate counties: R.C. 5721.30 et seq. (max 18%/yr simple, bid down; § 5721.38 redemption; foreclosure after 1 year, UNCERTAIN detail), not modeled. Clear-title months/cost are planning assumptions.",
    },
  },
  {
    id: "pa-generic", state: "PA", county: "Statewide pattern", saleType: "tax_deed",
    label: "Pennsylvania pattern (upset / judicial sale; Phila & Pittsburgh differ)",
    redemptionSummary:
      "In most counties the Tax Claim Bureau holds an upset sale (sold subject to mortgages and liens), then a judicial sale (free and clear by court order). There is no redemption after these sales. Philadelphia and Pittsburgh use sheriff sales under the Municipal Claims and Tax Liens Act, with a 9-month redemption right for non-vacant property.",
    paymentWindow: "Upset/judicial sales: payment same day or per bureau rules. Sheriff sales: deposit and balance per the sheriff's conditions.",
    commonSurvivingLiens: ["Mortgages and liens at upset sales (not cleared)", "Federal tax liens", "Municipal liens in some cases", "Easements / covenants"],
    diligenceExtras: ["Know whether it is an upset sale (liens survive) or judicial sale (free and clear)", "Owners often challenge notice; deeds can be set aside for defective notice", "Philadelphia/Pittsburgh: 9-month redemption for occupied property", "Title search is essential at upset sales"],
    overbidWarning: "An upset-sale deed can come with the mortgage still attached; price it in before bidding.",
    sourcesNote: "State pattern only. Confirm with the county Tax Claim Bureau (or sheriff for Phila/Pittsburgh) and current 72 P.S. § 5860.101 et seq. / 53 P.S. § 7101 et seq.",
    redemption: {
      postSaleRedemption: false,
      periodMonths: 0,
      premiumFirstYearPct: 0,
      premiumAdditionalYearPct: 0,
      clearTitleMonths: 6,
      clearTitleCost: 3500,
      basis: "Real Estate Tax Sale Law, 72 P.S. § 5860.501(c) ('there shall be no right of redemption of any property after the sale thereof'); upset vs judicial sale effects under §§ 5860.609–612. Exception not modeled: 53 P.S. § 7293 (MCTLA; 9 months from acknowledgment of the sheriff's deed; amount bid plus 10%/yr interest per older case law, UNCERTAIN; no redemption for vacant property, § 7293(c)). Clear-title months/cost are planning assumptions for quiet title.",
    },
  },
  {
    id: "sc-generic", state: "SC", county: "Statewide pattern", saleType: "tax_deed",
    label: "South Carolina pattern (tax sale with 12-month redemption)",
    redemptionSummary:
      "South Carolina delinquent tax sales award the high bidder a tax title after a 12-month redemption period. The owner, a grantee or a mortgage/judgment creditor may redeem by paying taxes, costs and interest on the whole bid that rises each quarter, capped at the opening (forfeited land commission) bid.",
    paymentWindow: "Payment typically due the day of the sale or by a short county deadline.",
    commonSurvivingLiens: ["Federal tax liens", "Easements", "Some municipal liens", "HOA (check)"],
    diligenceExtras: ["Interest is capped at the opening bid amount, so large overbids earn a lower percentage", "Overbid goes to the owner if not redeemed (excess funds)", "Quiet title is common after the tax deed", "Confirm the redemption deadline date with the county"],
    overbidWarning: "Because interest is capped at the opening bid, overbidding cuts your percentage return if redeemed.",
    sourcesNote: "State pattern only. Confirm with the county delinquent tax collector and current S.C. Code Title 12, Ch. 51.",
    redemption: {
      postSaleRedemption: true,
      periodMonths: 12,
      premiumFirstYearPct: 0.12,
      premiumAdditionalYearPct: 0,
      clearTitleMonths: 6,
      clearTitleCost: 3000,
      basis: "S.C. Code § 12-51-90(A) (12 months from sale to redeem); § 12-51-90(B) (interest on the whole bid: 3% months 1–3, 6% months 4–6, 9% months 7–9, 12% months 10–12, 'must not exceed the amount of the bid on the property submitted on behalf of the forfeited land commission'). Premium modeled as the 12% maximum. It is not an annual rate, and the cap can make it lower. Clear-title months/cost are planning assumptions for quiet title.",
    },
  },
  {
    id: "tn-generic", state: "TN", county: "Statewide pattern", saleType: "tax_deed",
    label: "Tennessee pattern (chancery court tax sale + redemption)",
    redemptionSummary:
      "Tennessee tax sales are court-ordered sales. The owner may redeem for a period from the order confirming the sale that depends on how long taxes were delinquent: usually 1 year (5 years or less delinquent), shorter for longer delinquency, 30 days for vacant/abandoned property. Redemption includes interest on the purchase price.",
    paymentWindow: "Payment per court/clerk terms, often same day.",
    commonSurvivingLiens: ["Federal tax liens", "Easements", "Some municipal liens", "HOA (check)"],
    diligenceExtras: ["Redemption period runs from the order confirming the sale", "Check the delinquency tier, which sets the period", "No possession or improvements during redemption", "Quiet title may be needed for insurance"],
    overbidWarning: "Redemption pays interest on the purchase price; confirm how the excess is handled before overbidding.",
    sourcesNote: "State pattern only. Confirm with the county clerk & master / delinquent tax attorney and current T.C.A. § 67-5-2701 et seq.",
    redemption: {
      postSaleRedemption: true,
      periodMonths: 12,
      premiumFirstYearPct: 0.12,
      premiumAdditionalYearPct: 0,
      clearTitleMonths: 4,
      clearTitleCost: 2500,
      basis: "T.C.A. § 67-5-2701 (redemption period from the order confirming sale: 1 year if delinquent 5 years or less; 180 days for 5–8 years; 90 days for 8+ years; 30 days if found vacant/abandoned); § 67-5-2701/2702 interest 12% per annum on the purchase price (UNCERTAIN: secondary source; 2014 text said 1% per month). Clear-title months/cost are planning assumptions.",
    },
  },
  {
    id: "ca-generic", state: "CA", county: "Statewide pattern", saleType: "tax_deed",
    label: "California pattern (tax-defaulted property sale, deed)",
    redemptionSummary:
      "California tax collectors may sell tax-defaulted property after 5 years of default (3 years for nonresidential commercial unless the county opts for 5). The right of redemption ends at close of business on the last business day before the sale starts. There is no post-sale redemption, but the sale can be challenged within 1 year.",
    paymentWindow: "Online or in-person auctions; full payment or a deposit with balance due within days per county terms.",
    commonSurvivingLiens: ["Federal tax liens (IRS may have rights)", "Easements and recorded restrictions", "Certain special assessments / bonds (e.g., Mello-Roos installments)", "Liens not cancelled by RTC § 3712"],
    diligenceExtras: ["Check the RTC § 3712 list of interests that survive the deed", "One-year window for actions to set aside the sale (§ 3725)", "Many parcels are unbuildable land: verify access and zoning", "Excess proceeds go to parties of interest, not the buyer"],
    overbidWarning: "Low-value land parcels are easy to overpay for; access and buildability drive value.",
    sourcesNote: "State pattern only. Confirm with the county treasurer-tax collector and current Rev. & Tax. Code §§ 3691–3731.",
    redemption: {
      postSaleRedemption: false,
      periodMonths: 0,
      premiumFirstYearPct: 0,
      premiumAdditionalYearPct: 0,
      clearTitleMonths: 12,
      clearTitleCost: 3000,
      basis: "Cal. Rev. & Tax. Code § 3691 (power to sell after 5 years tax-default, 3 years nonresidential commercial); § 3707 (right of redemption terminates at close of business on the last business day before the sale commences; revives if unsold or the buyer fails to pay); § 3725 (action to set aside within 1 year, UNCERTAIN: text not seen); § 3712 (surviving interests). Clear-title months reflect waiting out the 1-year challenge window; cost is a planning assumption.",
    },
  },
```

`STATE_NAMES` additions, if used: `ALABAMA: "AL", ARIZONA: "AZ", COLORADO: "CO", ILLINOIS: "IL", INDIANA: "IN", IOWA: "IA", MARYLAND: "MD", MICHIGAN: "MI", "NEW JERSEY": "NJ", "NORTH CAROLINA": "NC", OHIO: "OH", PENNSYLVANIA: "PA", "SOUTH CAROLINA": "SC", TENNESSEE: "TN", CALIFORNIA: "CA"`.

Model caveats for the caller:
- For SC (quarterly schedule capped at the opening bid) and IN (percent of minimum bid), the `premium*` fields are approximations of non-annual formulas. The basis strings explain each one.
- AZ, IL and NJ premiums are statutory ceilings, so `redeemedProfitAtMaxBid` will be optimistic for them.

---

## Source URLs (as returned by search; official pages could not be fetched directly)

**GA:** https://law.justia.com/codes/georgia/title-48/chapter-4/article-3/section-48-4-42/ · https://law.justia.com/codes/georgia/2022/title-48/chapter-4/article-3/section-48-4-45/ · https://codes.findlaw.com/ga/title-48-revenue-and-taxation/ga-code-sect-48-4-45/ · https://law.justia.com/codes/georgia/2022/title-48/chapter-4/article-3/section-48-4-46 · https://gandglegal.com/in-georgia-how-long-do-you-have-to-tender-the-statutory-redemption-amount-following-a-tax-sale-and-how-much-do-you-have-to-pay/ · https://www.gamb.uscourts.gov/USCourts/sites/default/files/opinions/21-50276.pdf

**FL:** https://m.flsenate.gov/statutes/197.472 · https://m.flsenate.gov/statutes/197.542 · https://m.flsenate.gov/statutes/197.502 · https://flsenate.gov/Laws/Statutes/2023/197.502

**TX:** https://codes.findlaw.com/tx/tax-code/tax-sect-34-21.html · https://texas.public.law/statutes/tex._tax_code_section_34.21 · https://statutes.capitol.texas.gov/Docs/TX/pdf/TX.34.pdf · https://capitol.texas.gov/tlodocs/78R/billtext/html/HB01125F.htm · https://capitol.texas.gov/tlodocs/89R/billtext/html/HB03581I.htm · https://capitol.texas.gov/tlodocs/89R/fiscalnotes/html/HB03581I.htm

**AL:** http://alisondb.legislature.state.al.us/alison/codeofalabama/1975/40-10-122.htm · https://law.onecle.com/alabama/title-40/40-10-122.html · https://www.revenue.alabama.gov/wp-content/uploads/2021/12/810-4-6-.02.pdf · https://legalfix.com/statutes/state-codes/alabama/title-40/chapter-10/article-5/section-40-10-120 · https://law.justia.com/cases/alabama/supreme-court/2022/1200264.html

**AZ:** https://www.azleg.gov/ars/42/18201.htm · https://codes.findlaw.com/az/title-42-taxation/az-rev-st-sect-42-18201/ · https://law.justia.com/codes/arizona/2015/title-42/section-42-18153/ · https://law.justia.com/codes/arizona/2010/title42/42-18202.html · https://treasurer.pinal.gov/TaxLienBooklet.pdf · https://www.azauditor.gov/resources/counties/faqs/county-treasurer

**CO:** https://colorado.public.law/statutes/crs_39-12-103 · https://colorado.public.law/statutes/crs_39-11-120 · https://colorado.public.law/statutes/crs_39-11-128 · https://banking.colorado.gov/public-notices/interest-rates-set-by-the-bank-commissioner · https://banking.colorado.gov/sites/banking/files/3912103-25_Tax_Delinquencies.pdf · https://sedgwickcounty.colorado.gov/treasurers-deed

**IL:** https://ilga.gov/legislation/ilcs/documents/003502000K21-355.htm · https://ilga.gov/Documents/legislation/ilcs/documents/003502000K21-350.htm · https://ilga.gov/legislation/ilcs/documents/003502000K21-385.htm · https://ilga.gov/Documents/legislation/publicacts/103/103-0555.htm · https://www.macoupincountyclerk.com/macoupin_county_clerk/tax_redemptions.php

**IN:** https://iga.in.gov/ic/2026/Title_6/Article_1.1/Chapter_25.pdf · https://law.justia.com/codes/indiana/title-6/article-1-1/chapter-25/section-6-1-1-25-4 · https://codes.findlaw.com/in/title-6-taxation/in-code-sect-6-1-1-25-2/ · https://www.in.gov/counties/wabash/files/legal-notices/Wabash-County-2026-Tax-Sale-Ad.pdf

**IA:** https://www.legis.iowa.gov/docs/code/2026/447.html · https://www.legis.iowa.gov/docs/code/2017/447.pdf · https://www.millscountyiowa.gov/246/Tax-Sale-Information

**MD:** https://mgaleg.maryland.gov/mgawebsite/Laws/StatuteText?article=gtp&section=14-833 · https://mgaleg.maryland.gov/2024RS/Statute_Google/gtp/14-833.pdf · https://law.justia.com/codes/maryland/tax-property/title-14/subtitle-8/part-iii/section-14-820/ · https://www.baltimorecountymd.gov/departments/budfin/taxpayer-services/tax-sale/legal-authority · https://www.montgomerycountymd.gov/Finance/TaxSale-general.html · https://mdcourts.gov/data/opinions/coa/2022/28a21.pdf

**MI:** https://www.legislature.mi.gov/Laws/MCL?objectName=mcl-206-1893-REDEMPTION-AND-ANNULMENT. · https://www.courts.michigan.gov/siteassets/case-documents/uploads/OPINIONS/FINAL/SCT/156849_143_01.pdf · https://www.courts.michigan.gov/4a4980/siteassets/case-documents/uploads/opinions/final/sct/166320_105_01.pdf

**NJ:** https://codes.findlaw.com/nj/title-54-taxation/nj-st-sect-54-5-86/ · https://www.njcourts.gov/system/files/court-opinions/2025/a0394-23.pdf · https://scholarship.shu.edu/cgi/viewcontent.cgi?article=3258&context=shlr · https://ecode360.com/14405433

**NC:** https://www.ncleg.gov/EnactedLegislation/Statutes/PDF/BySection/Chapter_105/GS_105-374.pdf · https://codes.findlaw.com/nc/chapter-105-taxation/nc-gen-st-sect-105-374/ · https://www.nhcgov.com/345/Foreclosures

**OH:** https://codes.ohio.gov/ohio-revised-code/section-5721.25 · https://www.casemine.com/act/us/647d7d2e77b5e900b7c88556 (R.C. 5721.30) · https://caselaw.findlaw.com/court/us-6th-circuit/1673293.html · https://www.supremecourt.ohio.gov/rod/docs/pdf/0/2014/2014-Ohio-3656.pdf · https://treasurer.franklincountyohio.gov/Delinquent-Taxes/Tax-Lien-Sale/Buyer-Information

**PA:** https://www.courtlistener.com/opinion/6498068/in-re-upset-sale-of-september-8-1980/ · https://d1tvxue8o4w0fl.cloudfront.net/statute/pennsylvania-statutes/statutes-unconsolidated/title-53-ps-municipal-and-quasi-municipal-corporations/part-i-general-municipal-law/chapter-25-municipal-claims-and-tax-liens/article-vi-judgment-on-claim-and-execution/redemption/section-7293-redemption · https://law.justia.com/cases/pennsylvania/supreme-court/1983/318-pa-super-435-1.html · https://whiteandwilliams.com/resources-alerts-Vacant-Property-and-the-Right-of-Redemption-in-Pennsylvania

**SC:** https://law.justia.com/codes/south-carolina/title-12/chapter-51/section-12-51-90/ · https://www.lawserver.com/law/state/south-carolina/sc-code/south_carolina_code_12-51-90

**TN:** https://law.justia.com/codes/tennessee/2021/title-67/chapter-5/part-27/section-67-5-2701/ · https://law.justia.com/codes/tennessee/2017/title-67/chapter-5/part-27/section-67-5-2701/ · https://codes.findlaw.com/tn/title-67-taxes-and-licenses/tn-code-sect-67-5-2701/

**CA:** https://law.justia.com/codes/california/code-rtc/division-1/part-6/chapter-7/section-3691/ · https://law.justia.com/codes/california/2022/code-rtc/division-1/part-6/chapter-7/section-3707/ · https://codes.findlaw.com/ca/revenue-and-taxation-code/rtc-sect-3707/
