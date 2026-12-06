"use client";

import { useState } from "react";
import { PhotoTrustNote } from "@/components/PhotoTrustNote";
import { PhotoUpload } from "./PhotoUpload";

/** The photo picker with the note on why a real photo matters, kept in step as the photo is added. */
export function PhotoWithNote({
  userId,
  initialUrl,
  onUploaded,
}: {
  userId: string;
  initialUrl: string | null;
  onUploaded?: (url: string) => void;
}) {
  const [url, setUrl] = useState(initialUrl);
  return (
    <div className="space-y-2">
      <PhotoUpload
        userId={userId}
        initialUrl={initialUrl}
        onUploaded={(u) => {
          setUrl(u);
          onUploaded?.(u);
        }}
      />
      <PhotoTrustNote hasPhoto={!!url} />
    </div>
  );
}
