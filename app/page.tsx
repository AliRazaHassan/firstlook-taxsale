import Link from "next/link";
import { legalConfig } from "@/lib/legal";
import styles from "./page.module.css";

const FEATURES = [
  {
    title: "Look-first shortlist",
    body: "Upload the county's own list. Every parcel is scored against your buy box and the few worth a site visit rise to the top.",
    icon: "M4 6h12M4 10h8M4 14h5",
    wide: true,
  },
  {
    title: "A hard max bid",
    body: "A walk-away price per parcel from value, rehab, carry, redemption time and your profit target. Marked provisional until your evidence backs it.",
    icon: "M4 15l4-5 3 3 5-7",
  },
  {
    title: "Parcel risk flags",
    body: "Slivers, common areas, landlocked lots, partial interests, government owners and more, each with the evidence and a skip, verify or note.",
    icon: "M10 3l7 13H3zM10 8v4M10 14.5v.5",
  },
  {
    title: "Auction Day mode",
    body: "Type the bid called in the room. GO, CAUTION or STOP against your max bid and remaining budget, with every lot recorded.",
    icon: "M7 4l5 5M5 6l5 5M3.5 7.5l4-4M8.5 12.5l4-4M10 10l6 6",
    wide: true,
  },
  {
    title: "Holdings after the sale",
    body: "Redemption end dates, what a payoff pays today, barment and quiet-title steps, with overdue and due-soon reminders.",
    icon: "M4 8l6-4 6 4v8H4zM8 16v-4h4v4",
    wide: true,
  },
  {
    title: "Deal tools in one place",
    body: "Property 360, comps and ARV, rehab, Flip / Rental / BRRRR analysis, financing and diligence, all on the same parcel.",
    icon: "M4 16V9M8 16V5M12 16v-5M16 16V7",
  },
];

const STEPS = [
  { n: "01", title: "Import the list", body: "CSV, TSV or rows pasted from a PDF. Check the column mapping, then research runs 100 parcels at a time." },
  { n: "02", title: "Cut the noise", body: "Buy box rules and risk flags drop the parcels that waste your week. Look-first parcels are the ones left." },
  { n: "03", title: "Set your ceiling", body: "Apply comps and an itemized rehab. The max bid updates, and so does the bid sheet." },
  { n: "04", title: "Bid and follow through", body: "Run the sale in Auction Day, then track every win in Holdings until it redeems or the title clears." },
];

const FAQ = [
  {
    q: "Where does the data come from?",
    a: "From the county list you upload, plus public geocoding and Census tract data. Assessor values and tract medians are context, not comps: FirstLook says so on every parcel.",
  },
  {
    q: "Is the max bid a recommendation to buy?",
    a: "No. It is a ceiling you should not cross. It stays provisional until you add property-level comps and rehab, and title, liens and occupancy still need checking.",
  },
  {
    q: "Which counties work?",
    a: "Any county list with parcel, address and opening bid columns. Statewide redemption rules are loaded for 18 states (GA with a Clayton pack, FL, TX, AL, AZ, CA, CO, IL, IN, IA, MD, MI, NJ, NC, OH, PA, SC, TN), each citing its statute and marked as not attorney-reviewed; other states are marked unverified.",
  },
  {
    q: "Where is my data kept?",
    a: "Your lists, settings, auction sessions and holdings are saved in your browser. Cloud saving and county watch need a database to be connected.",
  },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Mark() {
  return (
    <span className={styles.mark} aria-hidden="true">
      <svg viewBox="0 0 20 20" width="16" height="16">
        <path d="M5 15V5h9M5 10h6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/** Illustration drawn in HTML from the bundled Clayton demo list with default settings. */
function ProductPreview() {
  const rows = [
    { rank: 1, addr: "1214 W Shore Dr", score: 91.5, max: "$159,371", tag: "Look first", tone: "go" },
    { rank: 2, addr: "3108 Rock Creek Dr", score: 91, max: "$143,208", tag: "Look first", tone: "go" },
    { rank: 3, addr: "290 Brookview Dr", score: 90.9, max: "$91,535", tag: "1 flag", tone: "warn" },
    { rank: 4, addr: "10341 Canyon Trl", score: 90.7, max: "$130,827", tag: "Look first", tone: "go" },
  ];
  return (
    <div className={styles.preview} aria-label="Illustration of the Tax Sale screen with the demo list" role="img">
      <div className={styles.previewBar}>
        <i />
        <i />
        <i />
        <span>firstlook / tax sale</span>
      </div>
      <div className={styles.previewBody}>
        <div className={styles.previewStats}>
          <div><span>Parcels in</span><strong>27</strong></div>
          <div><span>Look first</span><strong className={styles.go}>5</strong></div>
          <div><span>Can skip</span><strong>22</strong></div>
        </div>
        <div className={styles.previewTable}>
          {rows.map((r) => (
            <div key={r.rank} className={styles.previewRow}>
              <span className={styles.previewRank}>#{r.rank}</span>
              <span className={styles.previewAddr}>{r.addr}</span>
              <span className={styles.previewScore}>{r.score}</span>
              <span className={styles.previewMax}>{r.max}</span>
              <span className={`${styles.previewTag} ${styles[r.tone]}`}>{r.tag}</span>
            </div>
          ))}
        </div>
        <div className={styles.previewSignal}>
          <span className={styles.signalDot} />
          <div>
            <strong>GO · room to bid</strong>
            <span>Next bid $10,615. You can go up to $159,371.</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const supportEmail = legalConfig().supportEmail;
  return (
    <main className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.glow} aria-hidden />
        <div className={styles.grid} aria-hidden />

        <header className={`${styles.wrap} ${styles.nav}`}>
          <Link href="/" className={styles.brand}>
            <Mark />
            FirstLook
          </Link>
          <nav className={styles.navLinks} aria-label="Page sections">
            <a href="#features">Features</a>
            <a href="#how">How it works</a>
            <a href="#faq">FAQ</a>
          </nav>
          <Link href="/app" className={styles.navCta}>
            Open the app
          </Link>
        </header>

        <div className={`${styles.wrap} ${styles.heroInner}`}>
          <div className={styles.heroCopy}>
            <span className={styles.eyebrow}>
              <i /> For tax-sale investors
            </span>
            <h1>
              Know which parcels deserve your money <em>before the auction.</em>
            </h1>
            <p>
              FirstLook turns a raw county tax-sale list into a short list worth researching, a hard max bid for each parcel, and a
              plan for what happens after you win.
            </p>
            <div className={styles.ctaRow}>
              <Link href="/app" className={styles.ctaPrimary}>
                Try it with the demo list
                <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
                  <path d="M5 10h10M11 6l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
              <a href="/api/export" className={styles.ctaGhost}>
                Download the CSV template
              </a>
            </div>
            <ul className={styles.heroPoints}>
              <li>No signup for the demo</li>
              <li>Works with any county list</li>
              <li>Data stays in your browser</li>
            </ul>
          </div>
          <ProductPreview />
        </div>
      </section>

      <section id="features" className={`${styles.wrap} ${styles.section}`}>
        <div className={styles.sectionHead}>
          <span className={styles.kicker}>Features</span>
          <h2>Everything between the county list and a clear title.</h2>
          <p>Built around the decision, not more property data: what to research, what to pay, and when not to bid.</p>
        </div>
        <div className={styles.bento}>
          {FEATURES.map((f) => (
            <article key={f.title} className={`${styles.card} ${f.wide ? styles.cardWide : ""}`}>
              <span className={styles.cardIcon}>
                <Icon d={f.icon} />
              </span>
              <h3>{f.title}</h3>
              <p>{f.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="how" className={styles.band}>
        <div className={`${styles.wrap} ${styles.section}`}>
          <div className={styles.sectionHead}>
            <span className={styles.kicker}>How it works</span>
            <h2>From list to bid sheet in an afternoon.</h2>
          </div>
          <ol className={styles.steps}>
            {STEPS.map((s) => (
              <li key={s.n}>
                <span className={styles.stepNo}>{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className={`${styles.wrap} ${styles.section}`}>
        <div className={styles.split}>
          <div>
            <span className={styles.kicker}>Honest numbers</span>
            <h2>Every figure says how much you can trust it.</h2>
            <p className={styles.lead}>
              Imported facts, public-record context, your assumptions and open questions are kept apart on every parcel. Core math
              comes from tested engine code, not from AI.
            </p>
          </div>
          <ul className={styles.ledger}>
            <li><span>Cry-out bid</span><strong>$10,615</strong><em className={styles.tFact}>Imported fact</em></li>
            <li><span>Assessed value</span><strong>$282,400</strong><em className={styles.tContext}>Public record</em></li>
            <li><span>Working ARV</span><strong>$265,660</strong><em className={styles.tEstimate}>Estimate</em></li>
            <li><span>Sold comps</span><strong>0 valid</strong><em className={styles.tOpen}>Still open</em></li>
          </ul>
        </div>
      </section>

      <section id="faq" className={`${styles.wrap} ${styles.section}`}>
        <div className={styles.sectionHead}>
          <span className={styles.kicker}>FAQ</span>
          <h2>Questions investors ask first.</h2>
        </div>
        <div className={styles.faq}>
          {FAQ.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className={styles.wrap}>
        <div className={styles.final}>
          <div className={styles.glowSmall} aria-hidden />
          <h2>Bring a list. See what deserves a second look.</h2>
          <p>The demo loads a sample Clayton County list, so you can try every screen in a minute.</p>
          <Link href="/app" className={styles.ctaPrimary}>
            Open FirstLook
          </Link>
        </div>
      </section>

      <footer className={`${styles.wrap} ${styles.footer}`}>
        <Link href="/" className={styles.brandDark}>
          <Mark />
          FirstLook
        </Link>
        <div className={styles.footerRight}>
          <p>Decision support for tax-sale investors. Not legal, tax or investment advice: verify title, liens and county rules before you bid.</p>
          <nav className={styles.footerLinks} aria-label="Legal">
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
            {supportEmail ? <a href={`mailto:${supportEmail}`}>Contact</a> : null}
          </nav>
        </div>
      </footer>
    </main>
  );
}
