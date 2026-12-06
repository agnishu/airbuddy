"use client";

import { useRouter } from "next/navigation";
import { PhotoUpload } from "@/app/profile/PhotoUpload";
import { PhotoTrustNote } from "@/components/PhotoTrustNote";

/** Asks a rider who skipped the photo at sign-up to add one, next to the boarding pass check. */
export function AddPhoto({ userId }: { userId: string }) {
  const router = useRouter();
  return (
    <section id="your-photo" className="card scroll-mt-20 space-y-3 text-sm">
      <div>
        <p className="font-semibold">Add your photo</p>
        <p className="mt-1 text-slate-600">Your matches see it, so they can trust you and spot you at pickup.</p>
      </div>
      <PhotoTrustNote hasPhoto={false} />
      <PhotoUpload userId={userId} initialUrl={null} onUploaded={() => router.refresh()} />
    </section>
  );
}
