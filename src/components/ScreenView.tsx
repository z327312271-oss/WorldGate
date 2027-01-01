import type { ReactNode } from "react";

// Keep JSX creation in a separate React render. Building thousands of elements
// inside the large controller functions is expensive in development builds.
// This runs synchronously and adds no DOM wrapper or memoization.
export function ScreenView({ children }: { children: () => ReactNode }) {
  return children();
}
