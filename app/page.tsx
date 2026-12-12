import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "TreeSwap | Lightning payments, settled in BIT",
  description:
    "TreeSwap is an invoice-first bridge between Bitcoin Lightning and Bittrees BIT. Compare solver quotes, settle with one payment hash, or send BIT and Lightning directly from your wallet.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "TreeSwap | Lightning payments, settled in BIT",
    description:
      "Invoice-first swaps between Bitcoin Lightning and Bittrees BIT. Preview build; direct sends use your wallet.",
    url: "/",
  },
};

const statusCards = [
  {
    state: "Live",
    tone: "live",
    title: "Send Lightning",
    body: "Pay an exact BOLT 11 invoice from your own wallet, through WebLN or a lightning: wallet link. TreeSwap verifies the invoice before the wallet request.",
  },
  {
    state: "Live",
    tone: "live",
    title: "Send BIT",
    body: "A standard ERC-20 transfer on Ethereum mainnet. No allowance, no wrapper token, and no TreeSwap custody.",
  },
  {
    state: "Preview",
    tone: "preview",
    title: "Swap BIT ↔ Lightning",
    body: "The escrow contracts, solver RFQ, coordinator, and fault campaigns are built. The public swap remains a simulation until the release gates close.",
  },
  {
    state: "Gap",
    tone: "gap",
    title: "Receive Lightning",
    body: "TreeSwap does not custody a Lightning wallet. Receiving requires a linked Lightning Address or NWC wallet, which is designed but not enabled in this build.",
  },
];

const steps = [
  {
    number: "01",
    title: "Paste or create",
    body: "Bring a BOLT 11 invoice to pay with BIT, or create one to receive BIT through a solver.",
  },
  {
    number: "02",
    title: "Pick a quote",
    body: "Independent solvers compete on the exact invoice amount. Quotes are short-lived and signed.",
  },
  {
    number: "03",
    title: "Settle once",
    body: "One payment hash binds the Lightning leg and the BIT escrow. A timeout returns the funds.",
  },
];

export default function Home() {
  return (
    <main className="marketing-page">
      <div className="prototype-strip">
        <span>Preview</span>
        <span>Swaps simulated · Sends real · No pooled funds</span>
      </div>

      <nav className="marketing-nav" aria-label="Main navigation">
        <Link href="/" className="brand" aria-label="TreeSwap home">
          <span className="brand-mark" aria-hidden="true"><i /><b>ϟ</b></span>
          <span>treeswap</span>
        </Link>
        <div className="nav-links">
          <a href="#status">Status</a>
          <a href="#how">How it works</a>
          <a href="#safety">Safety</a>
          <a href="#faq">FAQ</a>
        </div>
        <Link href="/app" className="primary-action marketing-cta">Open app <span>→</span></Link>
      </nav>

      <section className="marketing-hero">
        <div className="hero-copy">
          <span className="hero-badge"><i /> Bitcoin Lightning ↔ Bittrees BIT</span>
          <h1>Pay Lightning invoices with BIT.</h1>
          <p>
            TreeSwap is an invoice-first bridge between Bitcoin Lightning and Bittrees BIT.
            Independent solvers quote the exact invoice, and one payment hash binds both legs.
          </p>
          <div className="hero-actions">
            <Link href="/app" className="primary-action">Open TreeSwap <span>→</span></Link>
            <a href="#status" className="secondary-action">See what works today</a>
          </div>
          <small>Preview build. Swaps are simulated. Direct sends use your wallet and are real.</small>
        </div>

        <aside className="hero-card" aria-label="Product preview">
          <div className="hero-card-head">
            <span>Invoice-first</span>
            <span className="status-pill"><i /> Preview</span>
          </div>
          <div className="hero-flow">
            <div><span>01</span><strong>Paste an invoice</strong><small>BOLT 11, exact amount</small></div>
            <div><span>02</span><strong>Pick a solver quote</strong><small>Short-lived, all-in price</small></div>
            <div><span>03</span><strong>Settle one hash</strong><small>Lightning and BIT share a secret</small></div>
          </div>
          <div className="hero-card-foot">
            <span>No pooled liquidity</span>
            <span>No wrapper token</span>
          </div>
        </aside>
      </section>

      <section id="status" className="marketing-section">
        <div className="section-heading">
          <p className="eyebrow">WHAT WORKS TODAY</p>
          <h2>A preview with a clear boundary.</h2>
          <p>Direct wallet payments are real. The swap bridge is a simulation until its release gates close.</p>
        </div>
        <div className="status-grid">
          {statusCards.map((card) => (
            <article className={`status-card ${card.tone}`} key={card.title}>
              <span className="status-label">{card.state}</span>
              <h3>{card.title}</h3>
              <p>{card.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="how" className="marketing-section">
        <div className="section-heading">
          <p className="eyebrow">HOW IT WORKS</p>
          <h2>Invoice in. Quote out.</h2>
          <p>There is no shared public liquidity pool. Independent solvers compete to fill a signed request.</p>
        </div>
        <div className="mechanism-grid">
          {steps.map((step) => (
            <article key={step.number}>
              <span>{step.number}</span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="safety" className="marketing-section safety-section">
        <div className="section-heading">
          <p className="eyebrow">SAFETY</p>
          <h2>Designed to fail closed.</h2>
          <p>The public build is honest about what is live and what is still gated.</p>
        </div>
        <div className="safety-grid">
          <article><h3>No pooled funds</h3><p>Solver inventory is segregated. TreeSwap does not take LP deposits, issue shares, or promise yield.</p></article>
          <article><h3>Exact invoices</h3><p>Amount, network, payee, payment hash, and expiry are bound to the signed quote before any wallet request.</p></article>
          <article><h3>One-use settlement</h3><p>Payment hashes and solver nonces are single-use. Claims and refunds are mutually exclusive at the deadline boundary.</p></article>
          <article><h3>Unaudited</h3><p>The bridge is not authorized for real funds. Direct sends are ordinary wallet payments and are irreversible.</p></article>
        </div>
      </section>

      <section id="faq" className="marketing-section faq-section">
        <div className="section-heading">
          <p className="eyebrow">FAQ</p>
          <h2>The questions that decide the product.</h2>
        </div>
        <details>
          <summary>Can I receive a Lightning payment here?</summary>
          <p>
            Not into a TreeSwap-hosted wallet. TreeSwap does not custody Lightning. The intended model is
            a linked Lightning Address or LNURL-pay endpoint for receiving, or a revocable Nostr Wallet
            Connect connection for invoice creation and approved payments. That linking is designed in
            the repository but is not enabled in this build. Invoice paste and direct send work without it.
          </p>
        </details>
        <details>
          <summary>Can an EVM key become a Lightning wallet?</summary>
          <p>
            Not natively. A Lightning wallet needs a Bitcoin node key, channels, inbound and outbound
            liquidity, and channel backups. You can derive a key from an EVM signature, but that only
            gives you a key, not a wallet. The practical model is an EVM sign-in for identity plus a
            linked Lightning capability: Lightning Address or LNURL-pay for receive, and NWC for
            receive or approved payment. Those use BOLT 11, LNURL, and NWC, so they interoperate with
            other Lightning wallets. A TreeSwap-custodied Lightning balance is excluded from v1 because
            it needs custody, ledger, recovery, and regulatory design.
          </p>
        </details>
        <details>
          <summary>Is this production ready?</summary>
          <p>
            The interface and the direct-send path are production-quality. The swap bridge is not
            authorized for real funds. It still needs independent providers and reviewers, a closed
            testnet deployment, private service operation, a public-testnet campaign, and a signed
            release record. The status page and the repository issue tracker show the exact gates.
          </p>
        </details>
        <details>
          <summary>What does 1 BIT = 100 sats mean?</summary>
          <p>
            It is a non-binding reference for planning, not a contract-enforced redemption price.
            Executable amounts and fees come from competing short-lived solver quotes and stay inside
            the user&apos;s signed limits.
          </p>
        </details>
      </section>

      <footer>
        <Link href="/" className="brand footer-brand"><span className="brand-mark" aria-hidden="true"><i /><b>ϟ</b></span><span>treeswap</span></Link>
        <p>Competitive swaps between Bitcoin Lightning and Bittrees BIT.</p>
        <span>
          <a href="https://github.com/Bittrees-Technology/treeswap" target="_blank" rel="noreferrer">Open-source</a>
          {" · "}
          <Link href="/app">Open app</Link>
          {" · MIT"}
        </span>
      </footer>
    </main>
  );
}
