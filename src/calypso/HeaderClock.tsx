import { useEffect, useState } from "react";

export function clockTime(at: Date, timeZone: string, seconds = false) {
  return at.toLocaleTimeString("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    ...(seconds && { second: "2-digit" }),
    hour12: true,
  }).toLowerCase();
}

// Only tick while the header, tab and desktop clock are visible.
export function HeaderClock({ visible = true }: { visible?: boolean }) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    if (!visible) return;
    const desktop = window.matchMedia("(min-width: 768px)");
    let timer: ReturnType<typeof setInterval> | undefined;
    const sync = () => {
      clearInterval(timer);
      timer = undefined;
      if (desktop.matches && !document.hidden) {
        setNow(new Date());
        timer = setInterval(() => setNow(new Date()), 1000);
      }
    };
    sync();
    desktop.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(timer);
      desktop.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [visible]);

  const date = (timeZone: string) => now?.toLocaleDateString("en-GB", {
    timeZone, day: "numeric", month: "short", year: "numeric",
  });

  return (
    <span className="oa-header-clock" role="group" aria-label="Current time" aria-live="off"
      title={now ? `${date("Asia/Kolkata")} IST · ${date("UTC")} UTC` : undefined}>
      {now && <>
        <time dateTime={now.toISOString()}>{clockTime(now, "Asia/Kolkata", true)} IST</time>
        <span className="oa-header-clock-utc"> · {clockTime(now, "UTC")} UTC</span>
      </>}
    </span>
  );
}