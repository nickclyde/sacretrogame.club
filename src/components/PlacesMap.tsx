"use client";

import dynamic from "next/dynamic";

export const PlacesMap = dynamic(() => import("./PlacesMapCanvas"), {
  ssr: false,
  loading: () => <div className="pixel-box grid h-[420px] place-items-center text-muted">Loading map</div>,
});
