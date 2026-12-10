import type { Metadata } from "next";
import { Atkinson_Hyperlegible, Pixelify_Sans } from "next/font/google";
import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import { DISCORD_INVITE_URL } from "@/data/club";
import { votingIsClosed } from "@/data/polls";
import { getUser } from "@/lib/auth/session";
import { calendarLinks } from "@/lib/calendar";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const body = Atkinson_Hyperlegible({ variable: "--font-body", weight: ["400", "700"], subsets: ["latin"] });
const pixel = Pixelify_Sans({ variable: "--font-pixel", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Sac Retro Game Club",
  description: "A community for retro gaming fans in Sacramento and beyond. We meet up once a month.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  const calendar = calendarLinks();
  return (
    // The head script sets data-theme before React hydrates, hence suppressHydrationWarning.
    <html lang="en" className={`${body.variable} ${pixel.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col font-sans text-[17px] leading-relaxed">
        <header className="border-b-[3px] border-ink bg-brand text-white">
          <div className="mx-auto flex max-w-3xl flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-4 py-3">
            <Link href="/" className="font-pixel text-2xl">
              Sac Retro Game Club
            </Link>
            <nav className="flex flex-wrap gap-x-5 font-pixel text-lg">
              {!votingIsClosed() && <Link href="/meeting-vote" className="underline-offset-4 hover:underline">Vote</Link>}
              <Link href="/meetup" className="underline-offset-4 hover:underline">Meetup</Link>
              <Link href="/game-of-the-month" className="underline-offset-4 hover:underline">Games</Link>
              <Link href="/map" className="underline-offset-4 hover:underline">Map</Link>
              {user ? (
                <Link href="/account" className="max-w-[12ch] truncate underline-offset-4 hover:underline">
                  {user.displayName || "Account"}
                </Link>
              ) : (
                <Link href="/sign-in" className="underline-offset-4 hover:underline">Sign in</Link>
              )}
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-8">{children}</main>
        <footer className="border-t-[3px] border-ink bg-panel">
          <div className="mx-auto flex max-w-3xl flex-col gap-x-10 gap-y-6 px-4 py-8 sm:flex-row sm:justify-between">
            <div>
              <p className="font-pixel text-xl">Sac Retro Game Club</p>
              <p className="mt-1 max-w-[36ch] text-sm text-muted">
                Retro gaming fans in Sacramento and beyond. We hang out on Discord and meet up once a month.
              </p>
              <p className="mt-3">
                <ThemeToggle label />
              </p>
            </div>
            <div className="flex gap-x-10">
              <ul className="flex flex-col gap-1.5">
                <li>
                  <a href={DISCORD_INVITE_URL} target="_blank" rel="noreferrer" className="underline">Join the Discord</a>
                </li>
                <li>
                  <Link href="/account#emails" className="underline">Get club emails</Link>
                </li>
                <li>
                  <a href="mailto:admin@sacretrogame.club" className="underline">Email the hosts</a>
                </li>
              </ul>
              <ul className="flex flex-col gap-1.5">
                <li className="text-sm text-muted">Meetups on your calendar</li>
                <li>
                  <a href={calendar.webcal} className="underline">Apple or Outlook</a>
                </li>
                <li>
                  <a href={calendar.google} target="_blank" rel="noreferrer" className="underline">Google Calendar</a>
                </li>
              </ul>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
