import { createFileRoute } from "@tanstack/react-router";

import { pageHead } from "@/lib/page-head";

// The page itself is in _site.tsx.
export const Route = createFileRoute("/_site/why")({
  head: () =>
    pageHead(
      "Why Argo matters | calypso",
      "What thousands of ocean profiles show together, what a float costs the ocean, and where the name Calypso comes from.",
    ),
});
