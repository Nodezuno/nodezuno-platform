import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Account deleted",
  description: "Confirmation that your Nodezuno account was deleted.",
  robots: { index: false, follow: false },
};

export default function AccountDeletedPage() {
  return (
    <main className="account-deleted section-pad" id="main-content">
      <div className="container">
        <section aria-labelledby="account-deleted-title" className="account-empty">
          <span className="section-kicker">ACCOUNT DELETED</span>
          <h1 id="account-deleted-title">Your Nodezuno sign-in is removed.</h1>
          <p>
            Your login credentials, linked wallet identities, and active
            sessions have been deleted. You can create a new account if you
            choose to use the service again.
          </p>
          <p>
            Existing review orders and payment records may remain available
            through their private order links where needed to complete work or
            meet recordkeeping obligations. Account deletion does not cancel a
            review or refund a payment.
          </p>
          <div className="account-deleted-actions">
            <Link className="button button-solid" href="/">
              Return to Nodezuno
            </Link>
            <Link className="button button-outline" href="/legal/privacy">
              Privacy details
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
