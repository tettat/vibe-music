import { useEffect, useState } from "react";
import { nativeTrackColors, trackColors } from "./ui";

function useMediaQuery(media: string) {
  const [matches, setMatches] = useState(
    () => window.matchMedia(media).matches,
  );
  useEffect(() => {
    const query = window.matchMedia(media);
    const change = () => setMatches(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, [media]);
  return matches;
}

export function useTheme() {
  const dark = useMediaQuery("(prefers-color-scheme: dark)");
  const mobile = useMediaQuery("(max-width: 760px)");
  if (mobile)
    return {
      dark,
      mobile,
      trackColors: nativeTrackColors,
      paper: dark ? "#2a2320" : "#fff9f0",
      ink: dark ? "#e8d5c5" : "#5c4735",
      grid: dark ? "#3e3530" : "#e7cdb8",
      subtle: dark ? "#302823" : "#fff3e3",
      muted: dark ? "#a89080" : "#8c725a",
    };
  return {
    dark,
    mobile,
    trackColors,
    paper: dark ? "#252a28" : "#fcfcfa",
    ink: dark ? "#d8e2dc" : "#273b31",
    grid: dark ? "#3a443e" : "#e0e6e1",
    subtle: dark ? "#2d3430" : "#f0f2f1",
    muted: dark ? "#a0b2a6" : "#69736d",
  };
}
