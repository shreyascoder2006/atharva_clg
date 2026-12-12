/**
 * The real places behind the live views: photographs from Wikimedia Commons (each with its
 * author and licence, as the licences require) and a few facts, each from the place's
 * Wikipedia article linked in `source`. The 3D scenes are generated; these are not.
 *
 * Photos are served from Wikimedia's image CDN at standard thumbnail widths, never copied
 * into the repo, so the credit always points at the original file page.
 */

export interface PlacePhoto {
  /** Commons path under /wikipedia/commons/, e.g. `a/ae/JNPT_Port_container_handling.jpg`. */
  path: string;
  /** Width of the original upload: thumbnails can't be wider than it. */
  width: number;
  /** Width / height. */
  aspect: number;
  caption: string;
  author: string;
  license: string;
}

export interface PlaceFact {
  value: number;
  /** Shown before / after the number, e.g. `~` or ` km`. */
  prefix?: string;
  suffix?: string;
  decimals?: number;
  label: string;
}

export interface Place {
  /** One line on what the place is. */
  blurb: string;
  operator: string;
  facts: PlaceFact[];
  /** The Wikipedia article the facts come from. */
  source: string;
  photos: PlacePhoto[];
}

const COMMONS = 'https://upload.wikimedia.org/wikipedia/commons';
/** The widths Wikimedia renders thumbnails at; others are refused or slow. */
const STEPS = [330, 500, 960, 1280, 1920] as const;

/** A URL for the photo at about `want` pixels wide (the original if it's smaller). */
export function photoUrl(p: PlacePhoto, want: number) {
  const w = STEPS.find((s) => s >= want) ?? STEPS[STEPS.length - 1];
  if (w >= p.width) return `${COMMONS}/${p.path}`;
  const name = p.path.split('/').pop()!;
  return `${COMMONS}/thumb/${p.path}/${w}px-${name}`;
}

/** Width the loading screen shows photos at (full bleed, under a dark scrim). */
export const BACKDROP_WIDTH = 1280;

const warm = new Map<string, Promise<boolean>>();
/**
 * Downloads and decodes a photo once; later calls get the same promise. The loading screen
 * waits briefly on the first photo, and hovering a live view's button warms it ahead.
 */
export function warmPhoto(p: PlacePhoto): Promise<boolean> {
  const src = photoUrl(p, BACKDROP_WIDTH);
  let w = warm.get(src);
  if (!w) {
    const img = new Image();
    img.src = src;
    w = img.decode().then(
      () => true,
      () => img.complete && img.naturalWidth > 0,
    );
    warm.set(src, w);
  }
  return w;
}

/** `srcset` over the standard widths up to the original's. */
export function photoSrcSet(p: PlacePhoto) {
  const name = p.path.split('/').pop()!;
  const thumbs = STEPS.filter((s) => s < p.width).map((s) => `${COMMONS}/thumb/${p.path}/${s}px-${name} ${s}w`);
  return [...thumbs, `${COMMONS}/${p.path} ${p.width}w`].join(', ');
}

/** The file's page on Commons, where its full licence and history live. */
export function photoPage(p: PlacePhoto) {
  return `https://commons.wikimedia.org/wiki/File:${decodeURIComponent(p.path.split('/').pop()!)}`;
}

export const PLACES_REAL: Record<string, Place> = {
  jnpt: {
    blurb: 'India’s main container gateway on the west coast, across the harbour from Mumbai, and the terminus of the Western Dedicated Freight Corridor.',
    operator: 'Jawaharlal Nehru Port Authority',
    facts: [
      { value: 1989, label: 'Opened, 26 May' },
      { value: 2, prefix: 'No. ', label: 'Container port in India' },
    ],
    source: 'https://en.wikipedia.org/wiki/Jawaharlal_Nehru_Port',
    photos: [
      { path: 'a/ae/JNPT_Port_container_handling.jpg', width: 5344, aspect: 5344 / 3006, caption: 'Ship-to-shore cranes working a vessel at JNPT', author: 'Ccmarathe', license: 'CC BY-SA 4.0' },
      { path: '8/85/Thane_Creek_and_Elephanta_Island_03-2016_-_img11_Port_in_Navi_Mumbai.jpg', width: 5392, aspect: 2, caption: 'The terminals from the Elephanta ferry', author: 'A. Savin', license: 'FAL 1.3' },
      { path: 'd/d7/Jawaharlal_Nehru_Port_%28JNPT%29.jpg', width: 700, aspect: 700 / 466, caption: 'The port from the air, 2017', author: 'Event Horizon 299792', license: 'CC BY-SA 4.0' },
      { path: '2/28/Jawaharlal_Nehru_Trust_Port.jpg', width: 640, aspect: 4 / 3, caption: 'A box ship under the quay cranes', author: 'Jaxer', license: 'CC BY 3.0' },
    ],
  },
  mundra: {
    blurb: 'India’s largest commercial port and its first private one, on the Gulf of Kutch.',
    operator: 'Adani Ports & SEZ',
    facts: [
      { value: 155, suffix: '+ Mt', label: 'Cargo a year, the most in India' },
      { value: 33, prefix: '~', suffix: '%', label: 'Of India’s container traffic' },
      { value: 11, prefix: '~', suffix: '%', label: 'Of India’s sea cargo' },
    ],
    source: 'https://en.wikipedia.org/wiki/Mundra_Port',
    photos: [
      { path: 'f/f9/Mundra_port.jpg', width: 4160, aspect: 4 / 3, caption: 'Quay cranes and harbour tugs at Mundra', author: 'Vijay8808', license: 'CC BY-SA 4.0' },
      { path: 'c/c8/Mundra_port_%2C_Gujarat.jpg', width: 4208, aspect: 16 / 9, caption: 'The container terminal from the yard', author: 'Umang roxx', license: 'CC BY-SA 4.0' },
      { path: 'a/af/The_port_of_Mundra_in_Gujarat.jpg', width: 3648, aspect: 4 / 3, caption: 'Arriving at Mundra by sea', author: 'Felix Dance', license: 'CC BY 2.0' },
    ],
  },
  rotterdam: {
    blurb: 'Europe’s largest seaport. Maasvlakte II is reclaimed land in the North Sea; its APM terminal opened in 2015.',
    operator: 'Port of Rotterdam Authority · APM Terminals',
    facts: [
      { value: 105, suffix: ' km²', label: 'Port area' },
      { value: 40, suffix: ' km', label: 'Length of the port' },
      { value: 2013, label: 'Maasvlakte II opened' },
    ],
    source: 'https://en.wikipedia.org/wiki/Port_of_Rotterdam',
    photos: [
      { path: '2/28/APM_Terminal_Maasvlakte_Rotterdam.jpg', width: 6016, aspect: 6016 / 4000, caption: 'APM Terminals, Maasvlakte II', author: 'Spielvogel', license: 'CC BY-SA 4.0' },
      { path: 'f/f4/APM_Terminal_Super-Post_containercranes_Rotterdam.JPG', width: 2560, aspect: 4 / 3, caption: 'Super-post-Panamax cranes at the APM terminal', author: 'Zandcee', license: 'CC BY-SA 3.0' },
      { path: '5/55/OverviewAPMTerminalsMV2.JPG', width: 2564, aspect: 2564 / 1316, caption: 'The automated terminal’s crane line', author: 'Zandcee', license: 'CC BY-SA 3.0' },
      { path: 'd/df/APM_Terminals_Maasvlakte_2.jpg', width: 5184, aspect: 4 / 3, caption: 'The terminal from the Maasvlakte shore', author: 'Adl252', license: 'CC BY-SA 4.0' },
    ],
  },
  jebelAli: {
    blurb: 'The largest man-made harbour in the world and the busiest port in the Middle East, built in the late 1970s.',
    operator: 'DP World',
    facts: [
      { value: 67, label: 'Berths' },
      { value: 134.7, decimals: 1, suffix: ' km²', label: 'Harbour area' },
      { value: 9, prefix: 'No. ', label: 'Busiest port in the world' },
    ],
    source: 'https://en.wikipedia.org/wiki/Port_of_Jebel_Ali',
    photos: [
      { path: 'f/fb/Jebel_Ali_Port_2_Imresolt.jpg', width: 1210, aspect: 1210 / 584, caption: 'The harbour from the air', author: 'Imre Solt', license: 'CC BY-SA 3.0' },
      { path: 'a/a5/Port_Jebel_Ali_on_1_May_2007_Pict_1.jpg', width: 1280, aspect: 1280 / 766, caption: 'Container terminals on the Gulf', author: 'Imre Solt', license: 'CC BY-SA 3.0' },
      { path: '0/0e/Port_Jebel_Ali_on_18_October_2007_Pict_1.jpg', width: 1210, aspect: 1210 / 715, caption: 'The stacks from above', author: 'Imre Solt', license: 'CC BY-SA 3.0' },
    ],
  },
  singapore: {
    blurb: 'The world’s busiest transhipment port: about a fifth of the world’s containers change ships here.',
    operator: 'PSA Singapore',
    facts: [
      { value: 20, prefix: '~', suffix: '%', label: 'Of the world’s containers transhipped' },
      { value: 2, prefix: 'No. ', label: 'Port by shipping tonnage' },
      { value: 1, prefix: 'No. ', label: 'Bunkering port in the world' },
    ],
    source: 'https://en.wikipedia.org/wiki/Port_of_Singapore',
    photos: [
      { path: 'e/e6/Maersk_Huacho_container_ship_at_Pasir_Panjang_Container_Terminal.jpg', width: 4032, aspect: 4 / 3, caption: 'Maersk Huacho alongside at Pasir Panjang', author: 'Wzhkevin', license: 'CC BY-SA 4.0' },
      { path: '7/7f/Pasir_Panjang_Container_Terminal%2C_Singapore_-_20110227-01.jpg', width: 3872, aspect: 3872 / 2592, caption: 'Pasir Panjang’s crane line', author: 'Jacklee', license: 'CC BY-SA 3.0' },
      { path: 'b/b3/Pasir_Panjang_Terminal_from_the_sea.jpg', width: 3072, aspect: 4 / 3, caption: 'The terminal from the Singapore Strait', author: 'Rifleman 82', license: 'Public domain' },
      { path: '7/76/Pasir_Panjang_Container_Terminal_Kent_Ridge_Park.jpg', width: 4810, aspect: 4810 / 3160, caption: 'Seen from Kent Ridge Park', author: 'kallerna', license: 'CC BY-SA 4.0' },
    ],
  },
  durban: {
    blurb: 'The busiest port in sub-Saharan Africa and the fourth-largest container terminal in the Southern Hemisphere.',
    operator: 'Transnet Port Terminals',
    facts: [
      { value: 4.5, decimals: 1, suffix: 'M TEU', label: 'Containers in 2019' },
      { value: 31.4, decimals: 1, suffix: ' Mt', label: 'Cargo a year, up to' },
      { value: 1, prefix: 'No. ', label: 'Port in sub-Saharan Africa' },
    ],
    source: 'https://en.wikipedia.org/wiki/Port_of_Durban',
    photos: [
      { path: 'a/af/Container_terminal%2C_Durban_%2840598229624%29.jpg', width: 3656, aspect: 3656 / 2252, caption: 'Quay cranes over a box ship at Pier 2', author: 'Bob Adams', license: 'CC BY-SA 2.0' },
      { path: '9/9a/Container-Terminal_Durban.JPG', width: 3958, aspect: 3958 / 2226, caption: 'Pier 2 across the harbour', author: 'Pechristener', license: 'CC BY-SA 3.0' },
      { path: '0/04/Durban_container_port_%2824747434937%29.jpg', width: 9046, aspect: 9046 / 6029, caption: 'The container port from the air', author: 'Media Club', license: 'CC BY-SA 2.0' },
      { path: '0/03/Port_of_Durban_containers.jpg', width: 3982, aspect: 3982 / 2518, caption: 'Boxes stacked on the quay', author: 'Christophe Badoux', license: 'CC BY-SA 3.0' },
    ],
  },
  expressway: {
    blurb: 'India’s first six-lane, concrete, access-controlled toll expressway (officially the Yashwantrao Chavan Expressway), cut through the Sahyadri ghats.',
    operator: 'MSRDC',
    facts: [
      { value: 94.5, decimals: 1, suffix: ' km', label: 'Kalamboli to Kiwale' },
      { value: 43000, prefix: '~', label: 'Vehicles (PCU) a day' },
      { value: 2002, label: 'Fully open' },
    ],
    source: 'https://en.wikipedia.org/wiki/Mumbai%E2%80%93Pune_Expressway',
    photos: [
      { path: '9/9e/Mumbai_Pune_Expressway_overview.jpg', width: 1280, aspect: 4 / 3, caption: 'The expressway from the top of the Sahyadris', author: 'Kaushal Karkhanis', license: 'CC BY-SA 2.0' },
      { path: 'f/fd/Mumbai-Pune_Expressway_3.JPG', width: 4320, aspect: 4 / 3, caption: 'A tunnel portal in the ghat section', author: 'Nikhil.kawale', license: 'CC BY-SA 3.0' },
      { path: 'b/b5/Mumbai-Pune_Expressway_1.JPG', width: 4320, aspect: 4 / 3, caption: 'Six lanes of concrete toward the hills', author: 'Nikhil.kawale', license: 'CC BY-SA 3.0' },
    ],
  },
  'nh48-gujarat': {
    blurb: 'Delhi to Chennai through seven states. The Delhi–Mumbai stretch through Bharuch and Vadodara was NH 8 until 2010.',
    operator: 'NHAI',
    facts: [
      { value: 2807, suffix: ' km', label: 'Delhi to Chennai' },
      { value: 7, label: 'States crossed' },
      { value: 2010, label: 'Renumbered from NH 8' },
    ],
    source: 'https://en.wikipedia.org/wiki/National_Highway_48_(India)',
    photos: [
      { path: '7/7b/Narmada_River_from_NH-8_Bharuch_Bridge_-_panoramio.jpg', width: 3872, aspect: 3872 / 2592, caption: 'The Narmada from the highway bridge at Bharuch', author: 'Raman Patel', license: 'CC BY 3.0' },
      { path: 'c/cf/Sardar_Bridge%2C_River_Narmada%2C_Bharuch%2C_India.jpg', width: 4208, aspect: 16 / 9, caption: 'Sardar Bridge over the Narmada, Bharuch', author: 'Ridhdhesh Jivawala', license: 'CC BY-SA 4.0' },
    ],
  },
};
