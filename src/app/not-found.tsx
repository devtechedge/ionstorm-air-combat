import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Signal lost",
  description: "No flight plan exists for this heading.",
};

export default function NotFound() {
  return (
    <main className="nf">
      <div className="nf__grid" aria-hidden="true" />
      <section className="nf__card panel panel--cut" aria-labelledby="nf-title">
        <div className="nf__code">Signal lost · 404</div>
        <h1 className="nf__title" id="nf-title">
          Outside the corridor
        </h1>
        <p className="nf__copy">
          No flight plan exists for this heading. Return to base and launch a campaign operation over the
          Veyra Expanse.
        </p>
        <div className="btn-row">
          <Link className="btn btn--primary" href="/">
            Return to base
          </Link>
        </div>
      </section>
    </main>
  );
}
