// Sections fade and rise into place as you scroll to them, once,
// rather than sitting fully visible before you've even scrolled --
// a genuinely alive first impression instead of a static wall of
// text. IntersectionObserver is a real, standard browser API for
// exactly this, not a hand-rolled scroll-position calculation.
export function wireScrollReveal() {
  const sections = document.querySelectorAll('.oa-section');

  if (!('IntersectionObserver' in window)) {
    // No support (or a test environment without it) — just show
    // everything immediately rather than leaving it invisible forever.
    sections.forEach((s) => s.classList.add('oa-revealed'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('oa-revealed');
          observer.unobserve(entry.target); // once, not every scroll up/down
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
