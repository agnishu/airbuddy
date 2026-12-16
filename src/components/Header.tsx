import Link from "next/link";
import type { ReactNode } from "react";
import { BackLink } from "./BackLink";

export function Header({
  title,
  back,
  profileLink = true,
  right,
}: {
  title: string;
  back?: string;
  profileLink?: boolean;
  /** Extra control at the right, such as the chat's safety button. */
  right?: ReactNode;
}) {
  return (
    <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-slate-200 bg-white/90 min-h-[3.75rem] px-4 py-2 backdrop-blur">
      {back && <BackLink href={back} />}
      <h1 className="flex-1 truncate text-lg font-semibold">{title}</h1>
      {right}
      {!back && profileLink && (
        <Link href="/profile" className="text-sm font-medium text-sky-700">
          Profile
        </Link>
      )}
    </header>
  );
}
