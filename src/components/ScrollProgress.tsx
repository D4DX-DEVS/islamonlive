"use client";

import { useEffect, useRef } from "react";

/* How far down the page the reader is, as a thin line hanging from the bottom
   edge of the sticky header. It sits outside the bar (top-full), so on phones,
   where the header slides up out of view, the line is left at the top of the
   screen instead of leaving with it.

   The width is written straight to the element: a React render per scroll
   frame would re-render the whole header. */
export default function ScrollProgress() {
  const fill = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    let frame = 0;
    const paint = () => {
      frame = 0;
      const room = root.scrollHeight - window.innerHeight;
      // clamped: iOS rubber-banding reports positions past both ends
      const done = room > 0 ? Math.min(1, Math.max(0, window.scrollY / room)) : 0;
      if (fill.current) fill.current.style.transform = `scaleX(${done})`;
    };
    const schedule = () => { frame ||= requestAnimationFrame(paint); };
    paint();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // images loading in and moving to another page change the height without a scroll
    const height = new ResizeObserver(schedule);
    height.observe(document.body);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      height.disconnect();
    };
  }, []);

  return (
    <span aria-hidden className="pointer-events-none absolute inset-x-0 top-full block h-[3px] overflow-hidden bg-[#693FE2]/15">
      <span ref={fill} style={{ transform: "scaleX(0)" }} className="block h-full origin-left bg-gradient-to-r from-[#693FE2] via-[#9B6BFF] to-[#D8B4FE]" />
    </span>
  );
}
