import type { ReactNode } from "react";

const paths = {
  book: <><path d="M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 1 0 0 4h13M8 8h7m-7 4h5" /></>,
  books: <><rect x="3" y="4" width="4" height="16" rx="1" /><rect x="8" y="4" width="4" height="16" rx="1" /><path d="m14 5 4-1 4 15-4 1z" /></>,
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.4" /><rect x="14" y="3" width="7" height="7" rx="1.4" /><rect x="3" y="14" width="7" height="7" rx="1.4" /><rect x="14" y="14" width="7" height="7" rx="1.4" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  left: <path d="m14 7-5 5 5 5" />,
  right: <path d="m10 7 5 5-5 5" />,
  up: <path d="m7 14 5-5 5 5" />,
  down: <path d="m7 10 5 5 5-5" />,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  back: <path d="M20 12H5m6-6-6 6 6 6" />,
  check: <path d="m5 12 5 5L20 7" />,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2" /></>,
  pen: <><path d="m4 20 4-.9L20 7l-3-3L5 16zM14 7l3 3M3 22h18" /></>,
  route: <><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 18h8a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h8" /></>,
  people: <><circle cx="9" cy="8" r="3" /><path d="M3 19v-1a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v1m1-14a3 3 0 0 1 0 6m1 3a4 4 0 0 1 4 4v1" /></>,
  pin: <><path d="M19 9c0 5-7 11-7 11S5 14 5 9a7 7 0 0 1 14 0z" /><circle cx="12" cy="9" r="2" /></>,
  gem: <path d="m3 9 4-5h10l4 5-9 11L3 9zm0 0h18M10 4 8 9l4 11 4-11-2-5" />,
  spark: <><path d="M12 2c.7 5.8 2.2 8.3 8 9-5.8.7-7.3 3.2-8 9-.7-5.8-2.2-8.3-8-9 5.8-.7 7.3-3.2 8-9Z" /><path d="M20 2v4m-2-2h4M5 17v4m-2-2h4" /></>,
  eye: <><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="2.6" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4m8-4v4m-8 7h2m4 0h2m-8 3h2" /></>,
  image: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="m3 17 5-5 4 4 3-3 6 6" /><circle cx="15.5" cy="8.5" r="1.5" /></>,
  note: <><path d="M15 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10zm0 0v-6h6M7 8h10m-10 4h6" /></>,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3" />,
  file: <path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10zm0 0v7h7M8 14h8m-8 3h5" />,
  trash: <><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13m-8 3v6m4-6v6" /></>,
  search: <><circle cx="10.5" cy="10.5" r="5.5" /><path d="m15 15 5 5" /></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return <svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}
