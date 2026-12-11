import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { bootCalypso } from "@/calypso/boot";

const TITLE = "calypso: provenance-aware exploration of the Argo float network";
const DESCRIPTION =
  "An interactive map of Argo ocean floats. Select a float to see its latest temperature and salinity measurements, its recent drift, and where each number came from.";

export const Route = createFileRoute("/")({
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
  component: CalypsoPage,
});

// Sticky nav: section id + label, in reading order. `short` is what
// phones show, so all four fit without scrolling.
const NAV: Array<{ id: string; label: string; short: string }> = [
  { id: "oa-atlas", label: "Map", short: "Map" },
  { id: "oa-mechanism", label: "How a float works", short: "Floats" },
  { id: "oa-impact", label: "Why it matters", short: "Why" },
  { id: "oa-how", label: "Methods", short: "Methods" },
];

function useStickyNav() {
  const [visible, setVisible] = useState(false);
  const [active, setActive] = useState<string>("");

  useEffect(() => {
    const hero = document.getElementById("oa-threshold");

    // Show the bar once the hero has mostly scrolled out of view.
    const onScroll = () => {
      const limit = hero ? hero.offsetHeight - 120 : 400;
      setVisible(window.scrollY > limit);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    // Highlight whichever section is in the middle of the screen.
    const sections = NAV.map((n) => document.getElementById(n.id)).filter(
      (el): el is HTMLElement => !!el,
    );
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                if (entry.isIntersecting) setActive(entry.target.id);
              }
            },
            { rootMargin: "-45% 0px -50% 0px", threshold: 0 },
          );
    sections.forEach((s) => observer?.observe(s));

    return () => {
      window.removeEventListener("scroll", onScroll);
      observer?.disconnect();
    };
  }, []);

  return { visible, active };
}

function CalypsoPage() {
  // The map, panel and scroll animation are the original
  // DOM modules; they attach to this markup once it is in the browser.
  useEffect(() => bootCalypso(), []);

  const { visible, active } = useStickyNav();

  return (
    <>
      <nav
        className={`oa-topnav${visible ? " oa-topnav-visible" : ""}`}
        aria-label="Sections"
        aria-hidden={!visible}
      >
        <a className="oa-topnav-brand" href="#oa-threshold" tabIndex={visible ? 0 : -1}>
          <em>calypso</em>
        </a>
        <div className="oa-topnav-links">
          {NAV.map((n) => (
            <a
              key={n.id}
              href={`#${n.id}`}
              tabIndex={visible ? 0 : -1}
              className={active === n.id ? "is-active" : undefined}
              aria-current={active === n.id ? "true" : undefined}
            >
              <span className="oa-nav-long">{n.label}</span>
              <span className="oa-nav-short" aria-hidden="true">
                {n.short}
              </span>
            </a>
          ))}
        </div>
      </nav>

      <header id="oa-threshold" className="oa-hero">
        <div className="oa-hero-sea" aria-hidden="true">
          <svg viewBox="0 0 1200 400" preserveAspectRatio="none">
            <path className="oa-wave oa-wave-1" d="M0 260 Q150 230 300 260 T600 260 T900 260 T1200 260 V400 H0Z" />
            <path className="oa-wave oa-wave-2" d="M0 300 Q150 275 300 300 T600 300 T900 300 T1200 300 V400 H0Z" />
            <path className="oa-wave oa-wave-3" d="M0 340 Q150 320 300 340 T600 340 T900 340 T1200 340 V400 H0Z" />
          </svg>
        </div>
        <div className="oa-hero-inner oa-hero-grid">
          <div className="oa-hero-text">
            <p className="oa-hero-kicker">
              <span className="oa-hero-dot" aria-hidden="true"></span>
              Research project, junior year, Fall 2026
            </p>
            <h1 className="oa-hero-title">
              <em>calypso</em>
              <span className="oa-hero-sub">
                Provenance-aware exploration of the global Argo float network
              </span>
            </h1>
            <p className="oa-hero-lede">
              Thousands of small robots drift through the ocean. Every ten days each one sinks to
              2,000 metres, rises back up measuring the water, and sends home what it found. This is
              a map of a few of them, built only from what they measured, with the source of every
              number one click away.
            </p>
            <p className="oa-hero-byline">Bhavishya Srivastava &middot; Ankit Saha</p>
            <nav className="oa-pills" aria-label="Project links">
              <a className="oa-pill" href="/calypso-paper.pdf" target="_blank" rel="noopener">
                Paper &#8599;
              </a>
              <a
                className="oa-pill"
                href="https://github.com/playwithfinals/calypsofall2026"
                target="_blank"
                rel="noopener"
              >
                Code &#8599;
              </a>
              <a className="oa-pill" href="https://argo.ucsd.edu/data/" target="_blank" rel="noopener">
                Data &#8599;
              </a>
              <button id="oa-dive-in" className="oa-pill oa-pill-solid">
                Open the map &#8595;
              </button>
            </nav>
          </div>
          <figure className="oa-hero-portrait">
            <a
              href="https://en.wikipedia.org/wiki/Calypso_(mythology)"
              target="_blank"
              rel="noopener"
              aria-label="Read about Calypso in mythology"
            >
              <img
                src="/images/calypso.jpg"
                alt="Kalipso, Bogini pieknowlosa, a portrait of Calypso by Jan Styka"
              />
            </a>
            <figcaption>
              <a href="https://en.wikipedia.org/wiki/Calypso_(mythology)" target="_blank" rel="noopener">
                <em>Calypso</em>
              </a>
              ,{" "}
              <a href="https://en.wikipedia.org/wiki/Jan_Styka" target="_blank" rel="noopener">
                Jan Styka
              </a>
              . She who conceals.
            </figcaption>
          </figure>
        </div>
      </header>

      {/* Abstract: the whole project in four lines, before anything else. */}
      <section id="oa-orientation" className="oa-section oa-abstract">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">ABSTRACT</span>
          <p className="oa-abstract-lede">
            Argo is a fleet of robotic floats measuring how warm and how salty the top 2,000 metres
            of the ocean are. The data are free, but hard to read unless you are an oceanographer.
            This site puts a recent sample on a map. Pick a float to see what it measured on its way
            up, replay where it drifted over the past few months, or ask it a question. Answers use only that float&rsquo;s
            own numbers, and every number shows where it came from.
          </p>
          <p className="oa-abstract-aside">
            New to Argo? <a href="#oa-mechanism">See how a float works</a>.
          </p>
        </div>
      </section>

      <section id="oa-atlas" className="oa-section oa-atlas-section">
        <div className="oa-atlas-head">
          <span className="oa-eyebrow">THE MAP</span>
          <h2>Pick a float</h2>
          <p>
            Each dot is a float, sitting where it last came up. Blue ones found cold water at the
            surface, orange ones warm. The ones that reported recently bob a little faster. Click a
            dot to see what it measured, and click any number
            to see where it came from.
            Drag to move around, scroll to zoom, and use the corner button for full screen.
          </p>
        </div>
        <div className="oa-map-window">
          <div id="map"></div>
          <div id="oa-map-ui" className="oa-map-ui"></div>
          <button
            id="oa-fullscreen-btn"
            className="oa-fullscreen-btn"
            title="Fullscreen"
            aria-label="Toggle fullscreen"
          >
            {"\u2725"}
          </button>
          <button
            type="button"
            className="oa-map-reset"
            title="Reset the map"
            aria-label="Reset the map: show the whole world and close the float details"
            onClick={() => window.dispatchEvent(new Event("calypso:map-reset"))}
          >
            {"\u21ba"}
          </button>
        </div>
        <p id="oa-live" className="oa-live" aria-live="polite"></p>
        {/* About this data: small numbers under the map, each clickable. */}
        <dl id="oa-stats" className="oa-stats oa-stats-under"></dl>
        <aside id="oa-inspector" className="oa-inspector" aria-live="polite">
          <p className="oa-inspector-empty">
            <span aria-hidden="true">&#8593;</span> Pick a float on the map and its readings
            show up here.
          </p>
        </aside>
      </section>

      <section id="oa-mechanism" className="oa-section">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">HOW A FLOAT WORKS</span>
          <h2>No engine, just a bag of oil</h2>
          <p>
            A float has no engine and no propeller. Inside is a battery, a pump and a tank of oil.
            Outside is a bag, called a bladder, about the size of a large grapefruit. Pump the oil
            out into the bag and the float gets a little bigger without getting heavier, so it
            rises. Pump it back in and the float shrinks, gets denser than the water, and sinks.
          </p>
          <p>
            Every ten days it does the same loop. It sinks to about 1,000 metres and drifts there
            for nine days. Then it drops to 2,000 metres and slowly rises, measuring the
            water&rsquo;s temperature, its saltiness (salinity, worked out from how well the water
            conducts electricity) and the pressure, which tells it how deep it is. One trip up is called a <em>profile</em>. At the surface it sends the profile
            home by satellite, then sinks again.
          </p>
          <figure className="oa-plate">
            <div id="oa-cycle-anim" className="oa-cycle-anim"></div>
            <figcaption>
              The ten-day loop. As the float rises it measures temperature and salinity, drawn in on
              the right. Based on the Argo cycle diagram by Thomas Haessig.
              <span id="oa-cycle-source"></span>
              <span className="oa-phone-only"> Swipe the figure sideways to see all of it.</span>
            </figcaption>
          </figure>
          <div id="oa-video-mount" className="oa-video-grid"></div>
          <p className="oa-citations">
            Source:{" "}
            <a href="https://argo.ucsd.edu/how-do-floats-work/" target="_blank" rel="noopener">
              How Do Floats Work, the Argo Program (Scripps/UCSD)
            </a>
            .
          </p>
        </div>
      </section>

      <section id="oa-impact" className="oa-section">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">WHY IT MATTERS</span>
          <h2>One profile is a snapshot</h2>
          <p>
            A single profile tells you about one spot on one day. Put thousands together, every ten
            days since the early 2000s, and you can watch the ocean change, including how much heat
            it is soaking up. Here are the floats on this page, together.
          </p>
          <figure className="oa-plate oa-science">
            <img
              src="/figures/fig2-profiles.svg"
              width="900"
              height="560"
              alt="Temperature and salinity against pressure for every float on this page, from the surface to 2,000 dbar, coloured by surface temperature"
              loading="lazy"
            />
            <figcaption>
              Fig. 2. Every float on this page, surface to 2,000 dbar. Temperature drops fast through
              the top few hundred metres (the thermocline), then changes slowly. Lines are coloured
              by surface temperature, like the map.
            </figcaption>
          </figure>
          <figure className="oa-plate oa-science">
            <img
              src="/figures/fig3-ts.svg"
              width="740"
              height="600"
              alt="Temperature against salinity for every float, with dashed lines of equal potential density"
              loading="lazy"
            />
            <figcaption>
              Fig. 3. Temperature against salinity, the way oceanographers tell water masses apart.
              Dashed lines join water of equal density; deep water spreads along them, not across.
              The blue lines are the high-latitude floats (Southern Ocean and northern North
              Atlantic), with colder, fresher water.
            </figcaption>
          </figure>
          <figure className="oa-plate oa-science">
            <img
              src="/figures/fig4-sst-lat.svg"
              width="740"
              height="480"
              alt="Surface temperature of each float against its distance from the equator, with a least-squares line and 95% bootstrap band"
              loading="lazy"
            />
            <figcaption>
              Fig. 4. Surface temperature falls steadily away from the equator. The line is a
              least-squares fit with a 95% bootstrap band; the slope, R&sup2; and sample size are on
              the plot. It describes these floats this month, not a climate trend.
            </figcaption>
          </figure>
          <p className="oa-science-note">
            Figures 2&ndash;4 are made in Python (matplotlib, and GSW for the TEOS-10 seawater
            standard) from the same quality-checked data as the map, and are redrawn whenever the
            data refreshes (<a href="https://github.com/playwithfinals/calypsofall2026/blob/main/pipeline/make_figures.py">make_figures.py</a>).
          </p>
          <figure className="oa-plate">
            <img
              src="/images/argo_env_impact.png"
              alt="Infographic on the environmental impacts of Argo floats, from manufacturing and deployment to the end of a float's life on the seafloor"
              loading="lazy"
            />
            <figcaption>
              The other side: what a float costs the ocean, from the factory to
              the seafloor. Infographic by Euro-Argo ERIC (infographics: Thomas Haessig).
            </figcaption>
          </figure>
        </div>
      </section>

      <section id="oa-background" className="oa-section">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">THE PROGRAM</span>
          <h2>A fleet, shared by everyone</h2>
          <p>
            Argo is run by many countries together. About 3,800 floats are out there at any time,
            each measuring down to 2,000 metres (
            <a href="https://sealevel.nasa.gov/missions/argo" target="_blank" rel="noopener">
              NASA Sea Level
            </a>
            ). The first ones went in the water in 2000, and most of what they measure is public
            within 12 hours (
            <a href="https://argo.ucsd.edu/about/" target="_blank" rel="noopener">
              the Argo Program, Scripps/UCSD
            </a>
            ).
          </p>
          <p className="oa-fun-fact">
            The name is a nod to Greek myth. Argo floats work alongside the <em>Jason</em>{" "}
            satellites, which measure sea level from space, the way the ship <em>Argo</em> carried
            Jason on his hunt for the Golden Fleece.
          </p>
        </div>
      </section>

      <section id="oa-calypso" className="oa-section">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">THE NAME</span>
          <h2 className="oa-calypso-heading">She who conceals</h2>
          <p>
            The project is named after Calypso, the nymph in Homer&rsquo;s <em>Odyssey</em> who keeps
            Odysseus on her island for seven years (that&rsquo;s her at the top of the page, painted by Jan
            Styka). Her name comes from the Greek <em>kalyptein</em>, to hide, so it roughly means
            &ldquo;she who conceals&rdquo;. The ocean hides almost everything below its surface.
            Floats are one of the few ways we get to look.
          </p>
          <p>
            In the <em>Odyssey</em> she is also the daughter of Atlas, and this project started
            out as an ocean atlas.
          </p>
          <p className="oa-calypso-source">
            Source:{" "}
            <a
              href="https://en.wikipedia.org/wiki/Calypso_(mythology)"
              target="_blank"
              rel="noopener"
            >
              Calypso (mythology), Wikipedia
            </a>
            .
          </p>
        </div>
      </section>

      <section id="oa-how" className="oa-section">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">METHODS</span>
          <h2>Where the numbers come from</h2>

          <div className="oa-how-block">
            <h3>The data</h3>
            <p>
              Every float here comes from the public Argo servers. A script asks Ifremer&rsquo;s ERDDAP server for up to three
              floats per ocean region that reported in the last 30 days, across six regions, so the
              map isn&rsquo;t all one corner of the world. If that server is down it tries two
              backups, then a saved sample of older floats. It never makes data up, and it writes
              down which server answered plus a short check code, so anyone can confirm later that
              not a single number has changed.
            </p>
            <p id="oa-data-status" className="oa-data-status"></p>
          </div>

          <div className="oa-how-block">
            <h3>Notes and questions</h3>
            <p>
              The note under each float is written by a few simple rules from four of its numbers:
              its ID, its temperature near the surface, its deepest reading and the date. For a question, the
              server first asks Argo&rsquo;s ERDDAP server for that float&rsquo;s latest profile
              (falling back to the snapshot if it doesn&rsquo;t answer), and the model only sees
              that one float&rsquo;s measurements. It is told to stick to them, but language models
              can still slip, so double-check anything important.
            </p>
          </div>

          <div className="oa-how-block">
            <h3>What it can&rsquo;t tell you</h3>
            <ul className="oa-limits">
              <li>
                It&rsquo;s a small sample of floats, not all 3,800, so it isn&rsquo;t a census of the
                ocean.
              </li>
              <li>
                It&rsquo;s as fresh as the last time the script ran (date above), not live to the
                minute.
              </li>
              <li>
                A note describes one float on one day. One float can&rsquo;t show a climate trend.
              </li>
              <li>
                Drift lines are straight between surface positions. Nobody measured the path in
                between.
              </li>
            </ul>
          </div>

          <div className="oa-how-block">
            <h3>Privacy</h3>
            <p>
              No accounts, cookies, ads or trackers, and the fonts come from this site. Your browser
              keeps only your name, if you gave one.
              Questions you ask go to the language model, then get saved for this project with a
              random tag for your visit (like &ldquo;blue-otter-42&rdquo;) and your name only if
              you type one in. Nobody else sees them on the site.
            </p>
          </div>

          <div className="oa-how-block">
            <h3>Sources</h3>
            <p className="oa-citations">
              Accuracy figures and the ten-day cycle come from Roemmich et al. (2009),{" "}
              <a href="https://doi.org/10.5670/oceanog.2009.36" target="_blank" rel="noopener">
                "The Argo Program: Observing the Global Ocean with Profiling Floats,"
              </a>{" "}
              Oceanography 22(2); Wong et al. (2020),{" "}
              <a href="https://doi.org/10.3389/fmars.2020.00700" target="_blank" rel="noopener">
                "Argo Data 1999-2019,"
              </a>{" "}
              Frontiers in Marine Science 7:700; and the Argo Program&rsquo;s{" "}
              <a href="https://argo.ucsd.edu/data/data-faq/" target="_blank" rel="noopener">
                data FAQ
              </a>
              .
            </p>
            <p className="oa-citations">
              The float data were collected and made freely available by the International Argo
              Program and the national programs that contribute to it (
              <a href="https://doi.org/10.17882/42182" target="_blank" rel="noopener">
                Argo GDAC, doi:10.17882/42182
              </a>
              ).
            </p>
          </div>
        </div>
      </section>

      <footer className="oa-footer">
        <p className="oa-footer-names">Bhavishya Srivastava &middot; Ankit Saha</p>
        <p className="oa-footer-meta">Research project, junior year, Fall 2026</p>
        <p>
          <a href="#oa-threshold" className="oa-backtop">
            Back to top &#8593;
          </a>
        </p>
        <div className="oa-footer-sea" aria-hidden="true">
          <svg viewBox="0 0 1200 120" preserveAspectRatio="none">
            <path className="oa-wave oa-wave-1" d="M0 40 Q150 20 300 40 T600 40 T900 40 T1200 40 V120 H0Z" />
            <path className="oa-wave oa-wave-2" d="M0 62 Q150 44 300 62 T600 62 T900 62 T1200 62 V120 H0Z" />
            <path className="oa-wave oa-wave-3" d="M0 84 Q150 70 300 84 T600 84 T900 84 T1200 84 V120 H0Z" />
          </svg>
        </div>
      </footer>
    </>
  );
}
