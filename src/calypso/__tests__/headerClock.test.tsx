import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { clockTime, HeaderClock } from "../HeaderClock";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

it("uses comfortable am/pm time with IST ahead of UTC", () => {
  const at = new Date("2026-12-14T20:29:30Z");
  expect(clockTime(at, "Asia/Kolkata", true)).toBe("1:59:30 am");
  expect(clockTime(at, "UTC")).toBe("8:29 pm");
});

it("formats midnight and noon without a zero hour", () => {
  expect(clockTime(new Date("2026-12-14T18:30:00Z"), "Asia/Kolkata", true)).toBe("12:00:00 am");
  expect(clockTime(new Date("2026-12-15T06:30:00Z"), "Asia/Kolkata", true)).toBe("12:00:00 pm");
});

it("ticks only with the header visible and clears its timer on removal", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-14T20:29:30Z"));
  vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true,
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
  } as unknown as MediaQueryList);
  const { rerender, unmount } = render(<HeaderClock visible={false} />);
  expect(vi.getTimerCount()).toBe(0);
  rerender(<HeaderClock visible />);
  expect(screen.getByRole("group", { name: "Current time" }).textContent).toBe("1:59:30 am IST · 8:29 pm UTC");
  act(() => { vi.advanceTimersByTime(1000); });
  expect(screen.getByText("1:59:31 am IST")).toBeTruthy();
  rerender(<HeaderClock visible={false} />);
  expect(vi.getTimerCount()).toBe(0);
  rerender(<HeaderClock visible />);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});