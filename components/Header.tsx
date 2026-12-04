import Link from "next/link";
import type { Book } from "@/lib/engine";
import { when } from "@/lib/format";
import ThemeToggle from "./ThemeToggle";

export default function Header({ book }: { book: Book }) {
  return (
    <>
      <header className="top">
        <Link href="/" className="brand">
          <span className="logo">α</span>
          <h1>Paper Alpha</h1>
        </Link>
        <nav className="head-nav"><Link href="/">Leaderboard</Link><Link href="/f/alpha">Claude&apos;s Book</Link></nav>
        <div className="head-right">
          <span className={`badge ${book.marketState}`}>
            <span className="live" /> Market {book.marketState} · {when(book.asOf)}
          </span>
          <ThemeToggle />
        </div>
      </header>
    </>
  );
}
