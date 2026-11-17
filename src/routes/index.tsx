import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { bootCalypso } from "@/calypso/boot";

const TITLE = "calypso, a live map of real ocean floats";
const DESCRIPTION =
  "A real time map of Argo ocean floats. See exactly how these robots measure the ocean, then explore real data from them yourself.";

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

// Sticky nav: section id + label, in reading order.
const NAV: Array<{ id: string; label: string }> = [
  { id: "oa-atlas", label: "Map" },
  { id: "oa-community", label: "Questions" },
  { id: "oa-mechanism", label: "How floats work" },
  { id: "oa-impact", label: "Why it matters" },
  { id: "oa-calypso", label: "About" },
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
  // The map, panel, sound, and scroll animation are the original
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
              {n.label}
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
              fall research project &middot; junior year
            </p>
            <h1 className="oa-hero-title">
              <em>calypso</em>
              <span className="oa-hero-sub">
                provenance-aware exploration of the global Argo float network
              </span>
            </h1>
            <p className="oa-hero-lede">
              Right now, thousands of robots are alone in the deep, quietly measuring an ocean none
              of us can see. This is a live map of what a handful of them actually recorded, and an
              honest account of where every number came from.
            </p>
            <p className="oa-hero-byline">Bhavishya Srivastava</p>
            <nav className="oa-pills" aria-label="Project links">
              <span
                className="oa-pill oa-pill-soon"
                title="Link coming soon"
                aria-disabled="true"
              >
                Paper <small>soon</small>
              </span>
              <span
                className="oa-pill oa-pill-soon"
                title="Link coming soon"
                aria-disabled="true"
              >
                Code <small>soon</small>
              </span>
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
            calypso is a live map of Argo floats, robots that drift through the open ocean and
            measure temperature and salinity on their way up from as deep as 2,000 meters. Click a
            float to read what it recorded, scrub its real drift across the sea, or ask it a
            question. Every answer is built only from that one float&rsquo;s own numbers, and the
            page tells you where each number came from.
          </p>
          <p className="oa-abstract-aside">
            New to Argo floats? Start with the map, or{" "}
            <a href="#oa-mechanism">jump to how one works</a>.
          </p>
        </div>
      </section>

      <section id="oa-atlas" className="oa-section oa-atlas-section">
        <div className="oa-atlas-head">
          <span className="oa-eyebrow">PLATE I &middot; THE LIVE MAP</span>
          <h2>go poke a float</h2>
          <p>
            Every dot is one real robot. Click one and read what it actually measured on the way
            up. Drag to pan, scroll to zoom, and hit the corner button for the big view.
          </p>
        </div>
        <dl id="oa-stats" className="oa-stats"></dl>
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
        </div>
        <aside id="oa-inspector" className="oa-inspector" aria-live="polite">
          <p className="oa-inspector-empty">
            <span aria-hidden="true">&#8593;</span> pick any float on the map and its log shows up
            here
          </p>
        </aside>
      </section>

      <section id="oa-community" className="oa-section">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">PLATE II &middot; THE QUESTION LOG</span>
          <h2>what people asked the floats</h2>
          <p>
            Every question anyone asks a float ends up here, with the answer it got, for everyone
            to read. The answers only ever use what that one float actually recorded. Tap a float
            number to jump to it on the map.
          </p>
          <p className="oa-howto">
            A question is anything you type to a selected float, like{" "}
            <em>&ldquo;how warm was the surface water when you last surfaced?&rdquo;</em>
          </p>
          <div id="oa-community-mount" className="oa-community"></div>
        </div>
      </section>

      <section id="oa-mechanism" className="oa-section">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">PLATE III &middot; HOW ARGO FLOATS WORK</span>
          <h2>a simple machine, doing something remarkable</h2>
          <p>
            An Argo float is a real, physical robot, a bit taller than a fire hydrant. It carries a
            battery pack, a hydraulic pump, and an internal reservoir connected to an external
            bladder. To sink, the pump draws fluid out of the bladder into the reservoir, making the
            float slightly denser than the surrounding water. To rise, it pumps fluid back out into
            the bladder, making the float buoyant again. That is the entire mechanism, no engine, no
            propeller, just carefully controlled buoyancy.
          </p>
          <p>
            Each float repeats the same real cycle roughly every ten days. It sinks to a drifting
            depth, moves with the current for about ten days, then descends further before rising
            back to the surface while its sensors record temperature and salinity the entire way up.
            Once it reaches the surface it transmits that data by satellite, then sinks again to
            start the next cycle.
          </p>
          <figure className="oa-plate">
            <img
              src="/images/argo_cycle_diagram.png"
              alt="Diagram of the Argo float cycle: descent to parking depth, ten day drift, deeper descent, profiling ascent, and satellite transmission at the surface"
              loading="lazy"
            />
            <figcaption>
              <span>Fig. 1</span> The ten day cycle. Park, drift, dive, rise, phone home, repeat.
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
          <span className="oa-eyebrow">WHY ANY OF THIS MATTERS</span>
          <h2>what all those profiles add up to</h2>
          <p>
            One float is a curiosity. Thousands of them, every ten days, for twenty plus years, is
            how we know how much heat the ocean is soaking up.
          </p>
          <figure className="oa-plate">
            <img
              src="/images/argo_env_impact.png"
              alt="How Argo observations feed into understanding of the ocean and climate"
              loading="lazy"
            />
            <figcaption>
              <span>Fig. 2</span> How float observations feed into our understanding of the ocean
              and climate.
            </figcaption>
          </figure>
        </div>
      </section>

      <section id="oa-background" className="oa-section">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">THE PROGRAM</span>
          <h2>a real, global effort</h2>
          <p>
            Argo is a real international program: roughly 3,800 free drifting floats spread across
            the world's oceans right now, each one measuring temperature and salinity down to 2,000
            meters (
            <a href="https://sealevel.nasa.gov/missions/argo" target="_blank" rel="noopener">
              NASA Sea Level
            </a>
            ). They have been going in the water since 2000, and everything they record gets shared
            publicly within hours, no delay, no gatekeeping (
            <a href="https://argo.ucsd.edu" target="_blank" rel="noopener">
              the Argo Program, Scripps/UCSD
            </a>
            ).
          </p>
          <p className="oa-fun-fact">
            Even the shape of the program has a real story behind it. <em>Argo</em> is a nod to
            Greek mythology: the floats work alongside satellites named <em>Jason</em>, the same way
            the ship <em>Argo</em> once carried Jason on his voyage for the Golden Fleece.
          </p>
        </div>
      </section>

      <section id="oa-calypso" className="oa-section">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">WHY CALYPSO</span>
          <h2 className="oa-calypso-heading">she who conceals</h2>
          <p>
            Quick tangent, because this one is genuinely worth it. The project is named calypso,
            after the nymph from <em>The Odyssey</em> who keeps Odysseus on her island for seven
            years (that is her, up at the top of the page). Her name comes from the Greek{" "}
            <em>kalyptein</em>, meaning to conceal. So calypso, literally, means she who hides
            things. Which tracks. The ocean hides almost everything happening beneath its surface,
            and this whole project exists because a fleet of quiet, patient robots keep bringing a
            little of that back into view.
          </p>
          <p>
            There is a detail in the myth that fits by accident. Calypso is the daughter of Atlas,
            the titan who holds up the sky. This project started life as an ocean atlas. Read into
            that however you want.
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
          <span className="oa-eyebrow">HOW THIS SITE ACTUALLY WORKS</span>
          <h2>nothing here is smoke and mirrors</h2>

          <div className="oa-how-block">
            <h3>the data</h3>
            <p>
              Every float on this map is real. The pipeline behind it tries live ocean data servers
              first, spread across several real ocean basins so the fleet you see is not clustered
              in one corner of the planet. If the live servers are not reachable, it falls back to a
              saved, verified real dataset, never to made up numbers.
            </p>
            <p id="oa-data-status" className="oa-data-status"></p>
          </div>

          <div className="oa-how-block">
            <h3>the field notes</h3>
            <p>
              The field note under each float is written from that float&rsquo;s own real numbers:
              its temperature, its depth, how long it has been drifting. When the language model is
              available, those same numbers are sent to it and it writes the note in this voice.
              When it is not, a small, transparent set of rules writes the note instead. Either way,
              nothing is ever invented that the float did not actually record.
            </p>
          </div>

          <div className="oa-how-block">
            <h3>what this map can&rsquo;t tell you</h3>
            <ul className="oa-limits">
              <li>
                It shows a handful of floats, not the whole network of roughly 3,800. It is a
                sample, so do not read it as a census of the ocean.
              </li>
              <li>
                When the live servers are down, you are looking at a saved snapshot, not this
                minute.
              </li>
              <li>
                A field note describes one float&rsquo;s readings. One float cannot show a climate
                trend.
              </li>
              <li>
                A drift replay joins real satellite fixes. Where the float actually went between two
                fixes was not measured.
              </li>
            </ul>
          </div>

          <div className="oa-how-block">
            <h3>the sources</h3>
            <p className="oa-citations">
              The float accuracy figures and the ten day reporting cycle this project relies on come
              from real, peer reviewed sources: Roemmich et al. (2009),{" "}
              <a href="https://doi.org/10.5670/oceanog.2009.36" target="_blank" rel="noopener">
                "The Argo Program: Observing the Global Ocean with Profiling Floats,"
              </a>{" "}
              Oceanography 22(2), and Wong et al. (2020),{" "}
              <a href="https://doi.org/10.3389/fmars.2020.00700" target="_blank" rel="noopener">
                "Argo Data 1999-2019,"
              </a>{" "}
              Frontiers in Marine Science 7:700.
            </p>
          </div>
        </div>
      </section>

      <footer className="oa-footer">
        <p>Bhavishya Srivastava &middot; Fall 2026</p>
        <p>
          <a href="#oa-threshold" className="oa-backtop">
            back to top &#8593;
          </a>
        </p>
      </footer>
    </>
  );
}
