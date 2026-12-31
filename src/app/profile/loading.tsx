import { PageSkeleton } from "@/components/PageSkeleton";

// Shown the moment the page is tapped, while its data loads.
export default function Loading() {
  return <PageSkeleton title="Profile" kind="form" label="Getting your profile…" />;
}
