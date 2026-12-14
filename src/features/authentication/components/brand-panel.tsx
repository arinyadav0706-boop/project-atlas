import type { CSSProperties } from "react";
import { ShieldCheck, TrendingUp, Users } from "lucide-react";
import { BrandScene } from "@/features/authentication/components/brand-scene";
import { LogoMark } from "@/shared/components/brand/logo";

const FEATURES = [
  { icon: Users, title: "Team Collaboration", text: "Work together seamlessly" },
  { icon: TrendingUp, title: "Real-time Tracking", text: "Stay updated with real-time insights" },
  { icon: ShieldCheck, title: "Enterprise Ready", text: "Secure, scalable and built for teams" },
];

// Dark blue behind the white words, then a fade to almost white. The dark part
// is at least 350px tall: in a short window a share of the height alone would
// end above the last line, and white on pale blue can't be read.
const DARK = ["#062F5A", "#073F75", "#0A4D8C", "#0C5AA2"];
const FADE = [
  "#0F66B4", "#1371C3", "#187DD1", "#1F89DD", "#2A95E8", "#3AA1F0", "#4FADF5", "#66B8F7",
  "#7DC3F8", "#94CDF9", "#A9D7FA", "#BDE0FB", "#CFE8FC", "#E0F0FD", "#F2F9FF",
];
const HOLD = "max(32%, 350px)";
const GRADIENT = `linear-gradient(180deg, ${[
  ...DARK.map((colour, i) => `${colour} calc(${HOLD} * ${(i / (DARK.length - 1)).toFixed(4)})`),
  ...FADE.map(
    (colour, i) =>
      `${colour} calc(${HOLD} + (100% - ${HOLD}) * ${((i + 1) / FADE.length).toFixed(4)})`,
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
        className="pointer-events-none absolute -left-20 -top-20 size-[540px] rounded-full bg-white opacity-[0.12] blur-[100px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-20 top-[38%] size-[560px] rounded-full bg-[#8BCAF9] opacity-[0.18] blur-[110px]"
      />

      <div className="relative text-white" style={{ ...SHADOW, paddingTop: tall(0, 24) }}>
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-menu border border-white/20 bg-[#276ECA] shadow-md">
            <LogoMark className="w-[26px]" />
          </span>
          <div>
            <p className="text-[26px] font-semibold leading-none tracking-tight">EAGLES</p>
            <p className="mt-1.5 text-body font-medium leading-none">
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
          className="max-w-xl leading-relaxed"
          style={{ fontSize: tall(14, 17), marginTop: tall(6, 12) }}
        >
          EAGLES helps teams collaborate, manage projects and ship enterprise work&nbsp;—&nbsp;faster.
        </p>
      </div>

      <BrandScene className="relative my-4 min-h-0 flex-1" />

      <ul className="relative grid grid-cols-3 gap-6 border-t border-[#BEE2FB]/70 pt-5">
        {FEATURES.map((feature) => (
          <li key={feature.title} className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#BEE2FB] bg-white text-[#276ECA]">
              <feature.icon className="size-5" strokeWidth={1.9} aria-hidden />
            </span>
            <div>
              <p className="text-control font-semibold text-[#0B2545]">{feature.title}</p>
              <p className="mt-0.5 text-micro text-[#3F4552]">{feature.text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
