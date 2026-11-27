import Link from "next/link";

export default function NotFound() {
  return <main className="local-prose" role="main"><Link href="/" className="local-text-link">← Agenduhs Local</Link><h1>That page isn’t here.</h1><p>Start a private meeting or return to the home page.</p><Link href="/" className="button-base button-normal button-primary local-not-found-link">Go to home</Link></main>;
}
