import {
  BookOpen,
  CookingPot,
  Cpu,
  Dumbbell,
  Footprints,
  Headphones,
  Laptop,
  Package,
  Shirt,
  Smartphone,
} from "lucide-react";
import { cn } from "@/lib/format";

// Product images are out of scope in the report; each product gets a
// deterministic illustrated tile from its category instead.
const ART: Record<string, { icon: typeof Package; from: string; to: string; ink: string }> = {
  Mobiles: { icon: Smartphone, from: "from-sky-100", to: "to-indigo-100", ink: "text-indigo-500" },
  Laptops: { icon: Laptop, from: "from-slate-100", to: "to-sky-100", ink: "text-sky-600" },
  Audio: { icon: Headphones, from: "from-violet-100", to: "to-fuchsia-100", ink: "text-violet-500" },
  Electronics: { icon: Cpu, from: "from-cyan-100", to: "to-blue-100", ink: "text-blue-500" },
  Fashion: { icon: Shirt, from: "from-rose-100", to: "to-orange-100", ink: "text-rose-500" },
  Footwear: { icon: Footprints, from: "from-amber-100", to: "to-rose-100", ink: "text-amber-600" },
  "Home & Kitchen": { icon: CookingPot, from: "from-emerald-100", to: "to-teal-100", ink: "text-emerald-600" },
  Books: { icon: BookOpen, from: "from-yellow-100", to: "to-amber-100", ink: "text-amber-700" },
  "Sports & Fitness": { icon: Dumbbell, from: "from-lime-100", to: "to-emerald-100", ink: "text-lime-700" },
};

export function ProductArt({ category, seed, className, iconClass }: {
  category: string;
  seed: number;
  className?: string;
  iconClass?: string;
}) {
  const a = ART[category] ?? { icon: Package, from: "from-zinc-100", to: "to-zinc-200", ink: "text-zinc-500" };
  const Icon = a.icon;
  const rotate = ["-rotate-6", "rotate-3", "rotate-6", "-rotate-3"][seed % 4];
  return (
    <div className={cn("relative flex items-center justify-center overflow-hidden bg-gradient-to-br", a.from, a.to, className)} aria-hidden>
      <div className="absolute -right-6 -top-6 size-24 rounded-full bg-white/40" />
      <div className="absolute -bottom-8 -left-4 size-20 rounded-full bg-white/30" />
      <Icon className={cn("relative drop-shadow-sm", a.ink, rotate, iconClass ?? "size-14")} strokeWidth={1.4} />
    </div>
  );
}
