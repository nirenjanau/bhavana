import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import WeddingHighlights from "@/components/sections/WeddingHighlights";

export const metadata: Metadata = {
  title: "Portfolio",
  description: "Browse Bhavana Studio's collection of wedding, portrait, and family photography.",
};

type PortfolioPhoto = {
  src: string;
  category: string;
  title: string;
  width?: number;
  height?: number;
};

const categories = [
  "All",
  "Wedding",
  "Pre-Wedding",
  "Temple Wedding",
  "Photoshoot",
  "Dance",
  "Film",
] as const;

const allPhotos: PortfolioPhoto[] = [
  {
    src: "/wed-1.jpg",
    category: "Wedding",
    title: "Wedding Portrait I",
    width: 768,
    height: 1024,
  },
  {
    src: "/wed-2.jpg",
    category: "Wedding",
    title: "Wedding Portrait II",
    width: 768,
    height: 1024,
  },
  {
    src: "/wed-3.jpg",
    category: "Wedding",
    title: "Wedding Portrait III",
    width: 768,
    height: 1024,
  },
  {
    src: "/wed-4.jpg",
    category: "Wedding",
    title: "Wedding Portrait IV",
    width: 768,
    height: 1024,
  },
  {
    src: "/wed-5.jpg",
    category: "Wedding",
    title: "Wedding Portrait V",
    width: 768,
    height: 1024,
  },
  {
    src: "/wed-6.jpg",
    category: "Wedding",
    title: "Wedding Portrait VI",
    width: 768,
    height: 1024,
  },
  {
    src: "/wed-7.jpg",
    category: "Wedding",
    title: "Wedding Portrait VII",
    width: 768,
    height: 1024,
  },
  {
    src: "/wed-8.jpg",
    category: "Wedding",
    title: "Wedding Portrait VIII",
    width: 768,
    height: 1024,
  },
  {
    src: "/wed-9.jpg",
    category: "Wedding",
    title: "Wedding Portrait IX",
    width: 768,
    height: 1024,
  },
  {
    src: "/wed-10.jpg",
    category: "Wedding",
    title: "Wedding Portrait X",
    width: 768,
    height: 1024,
  },
  {
    src: "/wed-11.jpg",
    category: "Wedding",
    title: "Wedding Portrait XI",
    width: 768,
    height: 1024,
  },
  {
    src: "/wed-12.jpg",
    category: "Wedding",
    title: "Wedding Portrait XII",
    width: 768,
    height: 1024,
  },
  {
    src: "/wed-13.jpg",
    category: "Wedding",
    title: "Wedding Portrait XIII",
    width: 768,
    height: 1024,
  },
  {
    src: "/wed-14.jpg",
    category: "Wedding",
    title: "Wedding Portrait XIV",
    width: 682,
    height: 1024,
  },
  {
    src: "/wed-15.jpg",
    category: "Wedding",
    title: "Wedding Portrait XV",
    width: 682,
    height: 1024,
  },
  {
    src: "/wed-16.jpg",
    category: "Wedding",
    title: "Wedding Portrait XVI",
    width: 682,
    height: 1024,
  },
  {
    src: "/wed-17.jpg",
    category: "Wedding",
    title: "Wedding Portrait XVII",
    width: 682,
    height: 1024,
  },
  {
    src: "/wed-18.jpg",
    category: "Wedding",
    title: "Wedding Portrait XVIII",
    width: 682,
    height: 1024,
  },
  {
    src: "/wed-19.jpg",
    category: "Wedding",
    title: "Wedding Portrait XIX",
    width: 682,
    height: 1024,
  },
  {
    src: "/wed-20.jpg",
    category: "Wedding",
    title: "Wedding Portrait XX",
    width: 1024,
    height: 682,
  },
  {
    src: "/wed-21.jpg",
    category: "Wedding",
    title: "Wedding Portrait XXI",
    width: 1024,
    height: 682,
  },
  {
    src: "/photoshoot-1.jpg",
    category: "Photoshoot",
    title: "Photoshoot Portrait I",
    width: 832,
    height: 1024,
  },
  {
    src: "/photoshoot-3.jpg",
    category: "Photoshoot",
    title: "Photoshoot Portrait III",
    width: 832,
    height: 1024,
  },
  {
    src: "/photoshoot-4.jpg",
    category: "Photoshoot",
    title: "Photoshoot Portrait IV",
    width: 832,
    height: 1024,
  },
  {
    src: "/photoshoot-5.jpg",
    category: "Photoshoot",
    title: "Photoshoot Portrait V",
    width: 832,
    height: 1024,
  },
  {
    src: "/photoshoot-6.jpg",
    category: "Photoshoot",
    title: "Photoshoot Portrait VI",
    width: 832,
    height: 1024,
  },
  {
    src: "/photoshoot-7.jpg",
    category: "Photoshoot",
    title: "Photoshoot Portrait VII",
    width: 832,
    height: 1024,
  },
  {
    src: "/photoshoot-8.jpg",
    category: "Photoshoot",
    title: "Photoshoot Portrait VIII",
    width: 832,
    height: 1024,
  },
  {
    src: "/photoshoot-9.jpg",
    category: "Photoshoot",
    title: "Photoshoot Portrait IX",
    width: 832,
    height: 1024,
  },
  {
    src: "/photoshoot-10.jpg",
    category: "Photoshoot",
    title: "Photoshoot Portrait X",
    width: 832,
    height: 1024,
  },
  {
    src: "/pre-1.jpg",
    category: "Pre-Wedding",
    title: "Pre-Wedding Portrait I",
    width: 768,
    height: 1024,
  },
  {
    src: "/pre-2.jpg",
    category: "Pre-Wedding",
    title: "Pre-Wedding Portrait II",
    width: 768,
    height: 1024,
  },
  {
    src: "/pre-3.jpg",
    category: "Pre-Wedding",
    title: "Pre-Wedding Portrait III",
    width: 768,
    height: 1024,
  },
  {
    src: "/pre-4.jpg",
    category: "Pre-Wedding",
    title: "Pre-Wedding Portrait IV",
    width: 768,
    height: 1024,
  },
  {
    src: "/pre-5.jpg",
    category: "Pre-Wedding",
    title: "Pre-Wedding Portrait V",
    width: 768,
    height: 1024,
  },
  {
    src: "/pre-6.jpg",
    category: "Pre-Wedding",
    title: "Pre-Wedding Portrait VI",
    width: 768,
    height: 1024,
  },
  {
    src: "/pre-7.jpg",
    category: "Pre-Wedding",
    title: "Pre-Wedding Portrait VII",
    width: 768,
    height: 1024,
  },
  {
    src: "/pre-8.jpg",
    category: "Pre-Wedding",
    title: "Pre-Wedding Portrait VIII",
    width: 768,
    height: 1024,
  },
  {
    src: "/pre-9.jpg",
    category: "Pre-Wedding",
    title: "Pre-Wedding Portrait IX",
    width: 768,
    height: 1024,
  },
  {
    src: "/pre-10.jpg",
    category: "Pre-Wedding",
    title: "Pre-Wedding Portrait X",
    width: 682,
    height: 1024,
  },
  {
    src: "/pre-11.jpg",
    category: "Pre-Wedding",
    title: "Pre-Wedding Portrait XI",
    width: 682,
    height: 1024,
  },
  {
    src: "/pre-12.jpg",
    category: "Pre-Wedding",
    title: "Pre-Wedding Portrait XII",
    width: 682,
    height: 1024,
  },
  {
    src: "/pre-13.jpg",
    category: "Pre-Wedding",
    title: "Pre-Wedding Portrait XIII",
    width: 682,
    height: 1024,
  },
  {
    src: "/pre-14.jpg",
    category: "Pre-Wedding",
    title: "Pre-Wedding Portrait XIV",
    width: 682,
    height: 1024,
  },
  {
    src: "/pre-15.jpg",
    category: "Pre-Wedding",
    title: "Pre-Wedding Portrait XV",
    width: 682,
    height: 1024,
  },
  {
    src: "/temple-1.jpg",
    category: "Temple Wedding",
    title: "Temple Wedding I",
    width: 768,
    height: 1024,
  },
  {
    src: "/temple - 2.jpg",
    category: "Temple Wedding",
    title: "Temple Wedding II",
    width: 768,
    height: 1024,
  },
  {
    src: "/temple-3.jpg",
    category: "Temple Wedding",
    title: "Temple Wedding III",
    width: 768,
    height: 1024,
  },
  {
    src: "/temple-4.jpg",
    category: "Temple Wedding",
    title: "Temple Wedding IV",
    width: 768,
    height: 1024,
  },
  {
    src: "/temple-5.jpg",
    category: "Temple Wedding",
    title: "Temple Wedding V",
    width: 768,
    height: 1024,
  },
  {
    src: "/temple-6.jpg",
    category: "Temple Wedding",
    title: "Temple Wedding VI",
    width: 768,
    height: 1024,
  },
  {
    src: "/temple-8.jpg",
    category: "Temple Wedding",
    title: "Temple Wedding VII",
    width: 768,
    height: 1024,
  },
  {
    src: "/temple-9.jpg",
    category: "Temple Wedding",
    title: "Temple Wedding VIII",
    width: 768,
    height: 1024,
  },
  {
    src: "/temple-10.jpg",
    category: "Temple Wedding",
    title: "Temple Wedding IX",
    width: 768,
    height: 1024,
  },
  {
    src: "/temple-11.jpg",
    category: "Temple Wedding",
    title: "Temple Wedding X",
    width: 768,
    height: 1024,
  },
  {
    src: "/temple-12.jpg",
    category: "Temple Wedding",
    title: "Temple Wedding XI",
    width: 768,
    height: 1024,
  },
  {
    src: "/dance-1.jpg",
    category: "Dance",
    title: "Classical Dance I",
    width: 768,
    height: 1024,
  },
  {
    src: "/dance-2.jpg",
    category: "Dance",
    title: "Classical Dance II",
    width: 768,
    height: 1024,
  },
  {
    src: "/dance-3.jpg",
    category: "Dance",
    title: "Classical Dance III",
    width: 768,
    height: 1024,
  },
  {
    src: "/dance-4.jpg",
    category: "Dance",
    title: "Classical Dance IV",
    width: 768,
    height: 1024,
  },
  {
    src: "/dance-5.jpg",
    category: "Dance",
    title: "Classical Dance V",
    width: 768,
    height: 1024,
  },
  {
    src: "/dance-6.jpg",
    category: "Dance",
    title: "Classical Dance VI",
    width: 768,
    height: 1024,
  },
  {
    src: "/dance-7.jpg",
    category: "Dance",
    title: "Classical Dance VII",
    width: 768,
    height: 1024,
  },
  {
    src: "/dance-8.jpg",
    category: "Dance",
    title: "Classical Dance VIII",
    width: 768,
    height: 1024,
  },
  {
    src: "/dance-9.jpg",
    category: "Dance",
    title: "Classical Dance IX",
    width: 768,
    height: 1024,
  },
  {
    src: "/dance-10.jpg",
    category: "Dance",
    title: "Classical Dance X",
    width: 768,
    height: 1024,
  },
  {
    src: "/dance-11.jpg",
    category: "Dance",
    title: "Classical Dance XI",
    width: 768,
    height: 1024,
  },
  {
    src: "/dance-12.jpg",
    category: "Dance",
    title: "Classical Dance XII",
    width: 768,
    height: 1024,
  },
  {
    src: "/dance-13.jpg",
    category: "Dance",
    title: "Classical Dance XIII",
    width: 768,
    height: 1024,
  },
  {
    src: "/dance-14.jpg",
    category: "Dance",
    title: "Classical Dance XIV",
    width: 768,
    height: 1024,
  },
];

type PortfolioPageProps = {
  searchParams?: {
    category?: string;
  };
};

export default function PortfolioPage({ searchParams }: PortfolioPageProps) {
  const requestedCategory = searchParams?.category;
  const activeCategory =
    requestedCategory && categories.includes(requestedCategory as (typeof categories)[number])
      ? requestedCategory
      : "All";

  // Curated "All" mix — keyed by src so new entries in allPhotos do not break indices
  const allViewCuratedSrcs = [
    "/wed-1.jpg",
    "/pre-1.jpg",
    "/photoshoot-1.jpg",
    "/wed-8.jpg",
    "/dance-7.jpg",
    "/wed-3.jpg",
    "/photoshoot-4.jpg",
    "/pre-5.jpg",
    "/wed-6.jpg",
    "/dance-14.jpg",
    "/wed-11.jpg",
    "/photoshoot-10.jpg",
  ];
  const allViewPhotos = allViewCuratedSrcs
    .map((src) => allPhotos.find((p) => p.src === src))
    .filter((p): p is PortfolioPhoto => p !== undefined);

  const filteredPhotos =
    activeCategory === "All"
      ? allViewPhotos
      : allPhotos.filter((photo) => photo.category === activeCategory);

  return (
    <>
      {/* Hero */}
      <div className="pt-24 md:pt-32 pb-12 md:pb-16 bg-stone-50">
        <div className="container-wide">
          <p className="text-xs tracking-ultra-wide uppercase text-stone-400 mb-3 md:mb-4">Our Work</p>
          <h1 className="text-display text-5xl md:text-7xl lg:text-8xl text-stone-900 leading-tight">Portfolio</h1>
        </div>
      </div>

      {/* Filter */}
      <div className="sticky top-14 md:top-20 z-30 bg-stone-50/95 backdrop-blur border-b border-stone-200">
        <div className="container-wide">
          <div className="flex gap-5 md:gap-6 overflow-x-auto py-4 scrollbar-hide">
            {categories.map((cat) => (
              <Link
                key={cat}
                href={cat === "All" ? "/portfolio" : `/portfolio?category=${encodeURIComponent(cat)}`}
                className={`text-xs tracking-widest uppercase whitespace-nowrap transition-colors pb-1.5 border-b-2 ${
                  activeCategory === cat
                    ? "text-stone-900 border-stone-900 font-medium"
                    : "text-stone-500 border-transparent hover:text-stone-900 hover:border-stone-300"
                }`}
              >
                {cat}
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* Film tab — video highlights */}
      {activeCategory === "Film" ? (
        <WeddingHighlights />
      ) : (
        /* Masonry grid: natural image sizes for dynamic layout */
        <div className="container-wide py-8 md:py-12 lg:py-16">
          <div
            className={
              activeCategory === "Dance"
                ? "columns-1 gap-x-3 sm:columns-2 md:columns-3 xl:columns-4 md:gap-x-4"
                : activeCategory === "Wedding"
                ? "columns-1 gap-x-3 sm:columns-2 md:columns-2 lg:columns-3 md:gap-x-4"
                : "columns-1 gap-x-3 sm:columns-2 lg:columns-3 md:gap-x-4"
            }
          >
            {filteredPhotos.map((photo) => (
              <div
                key={photo.src}
                className="break-inside-avoid mb-3 md:mb-4 relative group overflow-hidden rounded-sm bg-stone-200/60 shadow-sm ring-1 ring-stone-200/80"
              >
                <Image
                  src={photo.src}
                  alt={photo.title}
                  width={photo.width ?? 768}
                  height={photo.height ?? 1024}
                  className="w-full h-auto object-cover transition-transform duration-700 group-hover:scale-105"
                  sizes={
                    activeCategory === "Dance"
                      ? "(max-width: 640px) 100vw, (max-width: 768px) 50vw, (max-width: 1280px) 33vw, 25vw"
                      : activeCategory === "Wedding"
                      ? "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      : "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  }
                />
                <div className="pointer-events-none absolute inset-0 bg-stone-950/0 group-hover:bg-stone-950/40 transition-all duration-300 flex items-end">
                  <div className="p-4 md:p-5 translate-y-full group-hover:translate-y-0 transition-transform duration-300 pointer-events-none">
                    <p className="text-white font-serif text-lg md:text-xl italic leading-tight">{photo.title}</p>
                    <p className="text-white/60 text-xs tracking-widest uppercase mt-1">{photo.category}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
