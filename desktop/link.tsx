import type { AnchorHTMLAttributes } from "react";

export default function LocalLink({ className, children }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <span className={className}>{children}</span>;
}
