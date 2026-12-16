import { PageSkeleton } from "@/components/PageSkeleton";

// Shown the moment the page is tapped, while its data loads.
export default function Loading() {
  return <PageSkeleton title="Chat" back="/trips" kind="chat" />;
}
