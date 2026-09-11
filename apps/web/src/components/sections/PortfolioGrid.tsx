"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getHomeCoverflowPhotos, type PortfolioPhoto } from "@/data/portfolio";

const coverflow = getHomeCoverflowPhotos();

function circularOffset(index: number, active: number, length: number) {
  let diff = index - active;
  const half = Math.floor(length / 2);
  if (diff > half) diff -= length;
  if (diff < -half) diff += length;
  return diff;
}

function CoverCard({
  photo,
  offset,
  onSelect,
}: {
  photo: PortfolioPhoto;
  offset: number;
  onSelect: () => void;
}) {
  const abs = Math.abs(offset);
  if (abs > 4) return null;

  const isCenter = offset === 0;
  const categoryHref = `/portfolio?category=${encodeURIComponent(photo.category)}`;

  return (
    <motion.div
      className="absolute left-1/2 top-1/2 w-[min(42vw,240px)] aspect-[3/4] ml-[calc(min(42vw,240px)/-2)] mt-[calc(min(42vw,240px)*-2/3)]"
      style={{ transformStyle: "preserve-3d", zIndex: 20 - abs }}
      initial={false}
      animate={{
        x: offset * 168,
        rotateY: offset * -22,
        z: isCenter ? 80 : -abs * 70,
        scale: isCenter ? 1 : 0.86,
        opacity: abs >= 3 ? 0 : 1 - abs * 0.12,
      }}
      transition={{ type: "spring", stiffness: 70, damping: 22, mass: 0.9 }}
    >
      <Link
        href={categoryHref}
        onClick={(event) => {
          if (!isCenter) {
            event.preventDefault();
            onSelect();
          }
        }}
        aria-label={isCenter ? `View ${photo.category} in portfolio` : `Show ${photo.title}`}
        className="block relative w-full h-full overflow-hidden rounded-sm bg-stone-200 shadow-[0_24px_50px_-18px_rgba(28,25,23,0.45)] ring-1 ring-stone-900/10 [backface-visibility:hidden]"
      >
        <Image
          src={photo.src}
          alt={photo.title}
          fill
          className="object-cover"
          sizes="240px"
          priority={isCenter}
        />
        <div
          className={`absolute inset-0 transition-colors duration-500 ${
            isCenter ? "bg-stone-950/0" : "bg-stone-950/30"
          }`}
        />
        {isCenter && (
          <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-stone-950/70 to-transparent text-left">
            <p className="text-white/70 text-[10px] tracking-widest uppercase">{photo.category}</p>
            <p className="text-white font-serif italic text-base leading-tight mt-0.5">{photo.title}</p>
          </div>
        )}
      </Link>
    </motion.div>
  );
}

export default function PortfolioGrid() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const touchX = useRef<number | null>(null);
  const count = coverflow.length;
  const current = coverflow[active];

  const go = useCallback(
    (dir: number) => {
      setActive((currentIndex) => (currentIndex + dir + count) % count);
    },
    [count]
  );

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduceMotion(media.matches);
    const onChange = () => setReduceMotion(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (paused || reduceMotion || count < 2) return;
    const timer = window.setInterval(() => go(1), 7500);
    return () => window.clearInterval(timer);
  }, [paused, reduceMotion, count, go]);

  return (
    <section className="py-16 md:py-24 lg:py-32 bg-stone-100 overflow-hidden">
      <div className="container-wide">
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 md:mb-12">
          <div>
            <p className="text-xs tracking-ultra-wide uppercase text-stone-400 mb-2 md:mb-3">
              Selected Work
            </p>
            <h2 className="text-display text-4xl md:text-5xl lg:text-6xl text-stone-900">
              Portfolio
            </h2>
          </div>
          <Link
            href="/portfolio"
            className="mt-4 md:mt-0 text-xs tracking-widest uppercase border-b border-stone-400 pb-1 text-stone-500 hover:text-stone-900 hover:border-stone-900 transition-colors self-start md:self-auto"
          >
            View All Work →
          </Link>
        </div>
      </div>

      {reduceMotion ? (
        <div className="container-wide grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
          {coverflow.slice(0, 6).map((photo) => (
            <Link
              key={photo.src}
              href={`/portfolio?category=${encodeURIComponent(photo.category)}`}
              className="relative aspect-[3/4] overflow-hidden rounded-sm bg-stone-200"
            >
              <Image src={photo.src} alt={photo.title} fill className="object-cover" sizes="33vw" />
            </Link>
          ))}
        </div>
      ) : (
        <div
          className="relative mx-auto max-w-5xl px-4"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onTouchStart={(event) => {
            touchX.current = event.touches[0].clientX;
          }}
          onTouchEnd={(event) => {
            if (touchX.current == null) return;
            const dx = event.changedTouches[0].clientX - touchX.current;
            if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
            touchX.current = null;
          }}
        >
          <div
            className="relative h-[420px] sm:h-[480px] md:h-[540px]"
            style={{ perspective: "1400px", perspectiveOrigin: "50% 48%" }}
          >
            <div className="absolute inset-0" style={{ transformStyle: "preserve-3d" }}>
              {coverflow.map((photo, index) => (
                <CoverCard
                  key={photo.src}
                  photo={photo}
                  offset={circularOffset(index, active, count)}
                  onSelect={() => setActive(index)}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-center gap-6 mt-2 md:mt-4">
            <button
              type="button"
              onClick={() => go(-1)}
              className="w-10 h-10 rounded-full border border-stone-300 text-stone-600 hover:border-stone-900 hover:text-stone-900 transition-colors flex items-center justify-center"
              aria-label="Previous photograph"
            >
              <ChevronLeft size={18} />
            </button>
            {current && (
              <Link
                href={`/portfolio?category=${encodeURIComponent(current.category)}`}
                className="text-xs tracking-widest uppercase text-stone-500 hover:text-stone-900 border-b border-transparent hover:border-stone-900 pb-0.5 transition-colors"
              >
                View {current.category}
              </Link>
            )}
            <button
              type="button"
              onClick={() => go(1)}
              className="w-10 h-10 rounded-full border border-stone-300 text-stone-600 hover:border-stone-900 hover:text-stone-900 transition-colors flex items-center justify-center"
              aria-label="Next photograph"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
