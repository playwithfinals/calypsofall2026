// The map with its buttons and notes, used by the home page and the data page.
// site/mapView.js brings it to life.

export function MapWindow() {
  return (
    <>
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
          aria-label="Reset the map: show the whole world"
          onClick={() => window.dispatchEvent(new Event("calypso:map-reset"))}
        >
          {"\u21ba"}
        </button>
        <button
          type="button"
          id="oa-currents-btn"
          className="oa-map-reset oa-currents-btn"
          title="Ocean currents"
          aria-label="Show the average ocean current at about 1,000 metres"
          aria-pressed="false"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              d="M3 8c3-3 6-3 9 0s6 3 9 0M3 16c3-3 6-3 9 0s6 3 9 0"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
      <p id="oa-updated" className="oa-map-note"></p>
      <p id="oa-old-note" className="oa-map-note" aria-live="polite"></p>
      <p id="oa-currents-note" className="oa-map-note" hidden>
        The moving lines are the average current at about 1,000 metres, 2000 to 2025, worked out
        from how far Argo floats drift between dives. It is not today&rsquo;s current. Thin lines
        are under 1 cm a second, medium up to 4, thick ones faster. Places with too few drifts are
        left empty. Source:{" "}
        <a href="https://doi.org/10.17882/47077" target="_blank" rel="noopener">
          ANDRO, 2026
        </a>{" "}
        (CC BY 4.0).
      </p>
    </>
  );
}
