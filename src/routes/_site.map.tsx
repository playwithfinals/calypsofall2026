import { createFileRoute } from "@tanstack/react-router";

import { pageHead } from "@/lib/page-head";

// The page itself is in _site.tsx.
export const Route = createFileRoute("/_site/map")({
  head: () =>
    pageHead(
      "Map of 100 Argo floats | calypso",
      "The latest temperature and salinity profiles of 100 Argo floats, at any depth down to 1,900 metres.",
    ),
});
