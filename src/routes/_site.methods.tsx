import { createFileRoute } from "@tanstack/react-router";

import { pageHead } from "@/lib/page-head";

// The page itself is in _site.tsx.
export const Route = createFileRoute("/_site/methods")({
  head: () =>
    pageHead(
      "Methods and sources | calypso",
      "Where every number on calypso comes from, how the floats are picked, and what the data cannot tell you.",
    ),
});
