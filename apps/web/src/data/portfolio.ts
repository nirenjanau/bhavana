export type PortfolioPhoto = {
  src: string;
  category: string;
  title: string;
  width?: number;
  height?: number;
};

export const categories = [
  "All",
  "Wedding",
  "Pre-Wedding",
  "Temple Wedding",
  "Photoshoot",
  "Dance",
  "Film",
] as const;

export type PortfolioCategory = (typeof categories)[number];

/**
 * Latest upload batch. These appear first on Home and the All tab.
 * When adding new photos, list their srcs here (and add them to allPhotos).
 */
export const latestUploadSrcs: string[] = [
  "/wed-14.jpg",
  "/wed-15.jpg",
  "/wed-16.jpg",
  "/wed-17.jpg",
  "/wed-18.jpg",
  "/wed-19.jpg",
  "/wed-20.jpg",
  "/wed-21.jpg",
  "/pre-10.jpg",
  "/pre-11.jpg",
  "/pre-12.jpg",
  "/pre-13.jpg",
  "/pre-14.jpg",
  "/pre-15.jpg",
  "/dance-15.jpg",
  "/dance-16.jpg",
  "/dance-17.jpg",
  "/dance-18.jpg",
];

export const allPhotos: PortfolioPhoto[] = [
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

  {
    src: "/dance-15.jpg",
    category: "Dance",
    title: "Classical Dance XV",
    width: 1024,
    height: 682,
  },
  {
    src: "/dance-16.jpg",
    category: "Dance",
    title: "Classical Dance XVI",
    width: 682,
    height: 1024,
  },
  {
    src: "/dance-17.jpg",
    category: "Dance",
    title: "Classical Dance XVII",
    width: 682,
    height: 1024,
  },
  {
    src: "/dance-18.jpg",
    category: "Dance",
    title: "Classical Dance XVIII",
    width: 682,
    height: 1024,
  },
];

const latestSrcSet = new Set(latestUploadSrcs);

export function isLatestUpload(photo: PortfolioPhoto) {
  return latestSrcSet.has(photo.src);
}

function uniqueBySrc(photos: Array<PortfolioPhoto | undefined>) {
  const seen = new Set<string>();
  const result: PortfolioPhoto[] = [];
  for (const photo of photos) {
    if (!photo || seen.has(photo.src)) continue;
    seen.add(photo.src);
    result.push(photo);
  }
  return result;
}

const allViewAnchors = [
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
  "/temple-3.jpg",
];

/** All tab: newest uploads first, then a curated mix of existing work. */
export function getAllViewPhotos() {
  const newest = allPhotos.filter(isLatestUpload);
  const curated = allViewAnchors.map((src) => allPhotos.find((p) => p.src === src));
  return uniqueBySrc([...newest, ...curated]);
}

export function getCategoryPhotos(category: string) {
  const photos = allPhotos.filter((photo) => photo.category === category);
  const newest = photos.filter(isLatestUpload);
  const rest = photos.filter((photo) => !isLatestUpload(photo));
  return [...newest, ...rest];
}

const homeAnchors = [
  "/wed-1.jpg",
  "/pre-1.jpg",
  "/temple-3.jpg",
  "/photoshoot-10.jpg",
  "/dance-13.jpg",
];

/** Home 3D stage: newest work first, then one classic from each remaining category. */
export function getHomeCoverflowPhotos() {
  const newest = allPhotos.filter(isLatestUpload);
  const anchors = homeAnchors.map((src) => allPhotos.find((p) => p.src === src));
  return uniqueBySrc([...newest, ...anchors]);
}
