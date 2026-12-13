import { createFileRoute } from "@tanstack/react-router";

import { pageHead } from "@/lib/page-head";

// The page itself is in _site.tsx.
export const Route = createFileRoute("/_site/how")({
  head: () =>
    pageHead(
      "How an Argo float works | calypso",
      "The ten-day loop of an Argo float: sink, drift, dive to 2,000 metres, measure on the way up, and send it home.",
    ),
});
