import type { CSSProperties } from "react";
import { BrandScene } from "@/features/authentication/components/brand-scene";
import { LogoMark } from "@/shared/components/brand/logo";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";

const FEATURES = [
  { icon: ms.group, title: "Team Collaboration", text: "Work together seamlessly" },
  { icon: ms.trending_up, title: "Real-time Tracking", text: "Stay updated with real-time insights" },
  { icon: ms.verified_user, title: "Enterprise Ready", text: "Secure, scalable and built for teams" },
] as const;

// Stitch's 19 stops: dark blue behind the white words to 32%, then a fade to
// almost white. The dark part never ends above 328px (32% of the 1024px-tall
// design): in a short window a share of the height alone would end above the
// last line, and white on pale blue can't be read.
const DARK: [string, number][] = [
  ["#062F5A", 0], ["#073F75", 12], ["#0A4D8C", 24], ["#0C5AA2", 32],
];
const FADE: [string, number][] = [
  ["#0F66B4", 36.3], ["#1371C3", 40.6], ["#187DD1", 44.9], ["#1F89DD", 49.1],
  ["#2A95E8", 53.4], ["#3AA1F0", 57.7], ["#4FADF5", 62], ["#66B8F7", 66.3],
  ["#7DC3F8", 70.6], ["#94CDF9", 74.9], ["#A9D7FA", 79.1], ["#BDE0FB", 83.4],
  ["#CFE8FC", 87.7], ["#E0F0FD", 92], ["#F2F9FF", 100],
];
const HOLD = "max(32%, 328px)";
const GRADIENT = `linear-gradient(180deg, ${[
  ...DARK.map(([colour, at]) => `${colour} calc(${HOLD} * ${(at / 32).toFixed(4)})`),
  ...FADE.map(
    ([colour, at]) => `${colour} calc(${HOLD} + (100% - ${HOLD}) * ${((at - 32) / 68).toFixed(4)})`,
  ),
].join(", ")})`;

/** Sizes from the 1024px-tall design, shrinking with the window's height. */
const tall = (min: number, px: number) => `clamp(${min}px, ${(px / 10.24).toFixed(2)}vh, ${px}px)`;
const SHADOW: CSSProperties = { textShadow: "0 1px 2px rgba(7,63,117,0.35), 0 4px 16px rgba(7,63,117,0.25)" };

/** The left side of the sign-in page. Hidden below 1024px wide. */
export function BrandPanel() {
  return (
    <section
      aria-label="About EAGLES"
      className="sticky top-0 hidden h-screen w-[60%] shrink-0 flex-col overflow-hidden px-14 lg:flex"
      style={{ background: GRADIENT, paddingBlock: tall(24, 56) }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -left-20 -top-20 size-[540px] rounded-full bg-white opacity-[0.15] blur-[100px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-20 top-1/3 size-[560px] rounded-full bg-[#8BCAF9] opacity-[0.18] blur-[110px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-24 left-1/4 size-[500px] rounded-full bg-[#8BCAF9] opacity-[0.15] blur-[95px]"
      />

      <div className="relative text-white" style={{ ...SHADOW, paddingTop: tall(0, 24) }}>
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-menu border border-white/20 bg-[#276ECA] shadow-md">
            <LogoMark className="w-[24.5px]" />
          </span>
          <div>
            <p className="text-[26px] font-bold leading-none tracking-tight">EAGLES</p>
            <p className="mt-1 text-[14px] font-medium leading-snug tracking-wide text-white/90">
              Enterprise Agile Governance, Lifecycle &amp; Execution System
            </p>
          </div>
        </div>
        <p
          className="font-semibold tracking-[-0.025em]"
          style={{ fontSize: `min(${tall(32, 54)}, 5vw)`, lineHeight: 1.12, marginTop: tall(16, 32) }}
        >
          Plan. Track. Deliver.
          <br />
          All in one place.
        </p>
        <p
          className="max-w-xl leading-relaxed text-white/95"
          style={{ fontSize: tall(14, 17), marginTop: tall(6, 12) }}
        >
          EAGLES helps teams collaborate, manage projects and ship enterprise work&nbsp;—&nbsp;faster.
        </p>
      </div>

      <BrandScene className="relative my-4 min-h-0 flex-1" />

      <ul className="relative grid grid-cols-3 gap-6 border-t border-[#BEE2FB]/70 pb-2 pt-5">
        {FEATURES.map((feature) => (
          <li key={feature.title} className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#BEE2FB] bg-white text-[#276ECA] shadow-[0_2px_6px_rgba(11,37,69,0.06)]">
              <MaterialSymbol name={feature.icon} size={20} />
            </span>
            <div>
              <p className="text-control font-semibold text-[#0B2545]">{feature.title}</p>
              <p className="mt-0.5 text-[11px] leading-tight text-[#555663]">{feature.text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
