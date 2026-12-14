import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

import { MapWindow } from "@/calypso/MapParts";
import { bootDataPage } from "@/calypso/site/dataPage";

const TITLE = "Download data: calypso";
const DESCRIPTION =
  "Download what 100 Argo ocean floats measured: a report with graphs (PDF) or the readings (CSV).";

export const Route = createFileRoute("/data")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
    ],
  }),
  component: DataPage,
});

function DataPage() {
  // The map and the table are DOM modules, like the rest of the site.
  useEffect(() => bootDataPage(), []);

  return (
    <main className="oa-data-page">
      <nav className="oa-topnav oa-topnav-visible" aria-label="Site">
        <Link className="oa-data-back" to="/">
          <span aria-hidden="true">&#8592;</span> <em>calypso</em>
        </Link>
      </nav>

      <section className="oa-section oa-atlas-section">
        <div className="oa-atlas-head">
          <span className="oa-eyebrow">THE DATA</span>
          <h1>Download the data</h1>
          <p>
            Pick a float on the map or in the table. You get a report with its graphs (PDF) or its
            readings (CSV), made from Argo&rsquo;s newest data the moment you ask.
          </p>
        </div>
        <MapWindow />

        <div id="oa-data" className="oa-data">
          <div className="oa-data-tools">
            <input
              type="search"
              placeholder="Find a float by number"
              aria-label="Find a float by number"
            />
            <button type="button" className="oa-pill oa-data-all" disabled>
              Save the whole table (CSV)
            </button>
          </div>
          <table>
            <thead></thead>
            <tbody></tbody>
          </table>
          <button type="button" className="oa-pill oa-data-more" hidden></button>
          <p className="oa-data-none" hidden>
            No float matches that.
          </p>
          <p className="oa-data-foot">
            Each line is a float&rsquo;s newest complete dive. The small curves are its temperature
            from the surface (left) to about 2,000 metres (right), all on one scale from &minus;2 to
            32 &deg;C. Made for learning and exploring, not for navigation, safety or any decision
            where someone could get hurt. Data from the{" "}
            <a href="https://doi.org/10.17882/42182" target="_blank" rel="noopener">
              Argo GDAC
            </a>
            , collected and made freely available by the International Argo Program and the national
            programs that contribute to it.
          </p>
        </div>
      </section>

      {/* The picked float and its download button (site/dataPage.js). */}
      <div>
        <div id="oa-picked" className="oa-picked" role="status" hidden>
          <b></b>
          <span></span>
          <button type="button" className="oa-pill oa-pill-solid">
            Download
          </button>
          <button type="button" className="oa-panel-close" aria-label="Close">
            &times;
          </button>
        </div>
      </div>
    </main>
  );
}
