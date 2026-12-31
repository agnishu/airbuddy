import { PlaneLoader } from "@/components/PlaneLoader";

// Shown straight away while a page loads, so taps feel instant.
export default function Loading() {
  return <PlaneLoader className="flex-1" />;
}
