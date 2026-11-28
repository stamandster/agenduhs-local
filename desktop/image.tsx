import type { ImgHTMLAttributes } from "react";

export default function BundledImage({ alt = "", unoptimized, ...props }: ImgHTMLAttributes<HTMLImageElement> & { unoptimized?: boolean }) {
  void unoptimized;
  // eslint-disable-next-line @next/next/no-img-element -- Desktop assets are bundled into the executable.
  return <img alt={alt} {...props} />;
}
