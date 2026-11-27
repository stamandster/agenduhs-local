import Image from "next/image";
import Link from "next/link";

export function Wordmark() {
  return <Link href="/" className="wordmark"><Image src="/agenduhs-mark.png" alt="" width={38} height={38} className="wordmark-icon" /><span>agenduhs<span className="wordmark-dot">.</span></span></Link>;
}
