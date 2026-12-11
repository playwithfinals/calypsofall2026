// Sections fade in the first time they scroll into view.
export function wireScrollReveal() {
  const sections = document.querySelectorAll('.oa-section');

  if (!('IntersectionObserver' in window)) {
    // No IntersectionObserver (or a test environment): show everything.
    sections.forEach((s) => s.classList.add('oa-revealed'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('oa-revealed');
          observer.unobserve(entry.target); // only the first time
        }
      }
    },
    { threshold: 0.15 }
  );

  sections.forEach((s) => {
    s.classList.add('oa-reveal');
    observer.observe(s);
  });
}
