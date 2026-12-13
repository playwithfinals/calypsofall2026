import { createFileRoute } from "@tanstack/react-router";

import { pageHead } from "@/lib/page-head";

// The page itself is in _site.tsx.
export const Route = createFileRoute("/_site/")({
  head: () =>
    pageHead(
      "calypso: provenance-aware exploration of the Argo float network",
      "An interactive map of 100 Argo ocean floats. See what each one measured, where it drifted, and where every number came from.",
    ),
});
