import Link from "next/link";
import { RemoveBringing } from "@/components/RemoveBringing";
import { RsvpForm } from "@/components/RsvpForm";
import { VenueMap } from "@/components/VenueMap";
import { directionsUrl, fullAddress } from "@/data/libraries";
import { MEETINGS, MEETING_LIBRARY } from "@/data/meeting";
import { getUser } from "@/lib/auth/session";
import { calendarLinks } from "@/lib/calendar";
import { monthKey } from "@/lib/gotm";
import { syncCycle } from "@/lib/gotm-announce";
import { currentCycle } from "@/lib/gotm-db";
import { sendDueMailLater } from "@/lib/mail-schedule";
import { meetupDate, meetupHour, nextMeeting, ruleFor, TZ } from "@/lib/meeting";
import { headcount, listRsvps, rsvpSummary } from "@/lib/rsvp";

export const metadata = {
  title: "Meetup | Sac Retro Game Club",
  description: "When and where the Sac Retro Game Club meets next, and who's coming.",
};

// The next meeting date depends on the current time, and the RSVPs on who is looking.
export const dynamic = "force-dynamic";

const ORDINALS = ["1st", "2nd", "3rd", "4th"];
const HERE = encodeURIComponent("/meetup#rsvp");

export default async function Meetup() {
  const { start, end } = nextMeeting(MEETINGS);
  const date = meetupDate(start);
  const weekday = start.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long" });
  const month = monthKey(start);
  const rule = ruleFor(MEETINGS, month);
  const calendar = calendarLinks();
  const [cycle, rsvps, user] = await Promise.all([currentCycle(), listRsvps(month), getUser()]);
  const turnout = rsvpSummary(rsvps);
  const mine = user ? rsvps.find((r) => r.userId === user.id) : undefined;
  // The reminder email and the Discord posts link here, so a visit opens the vote on time
  // and sends due email, like a visit to the homepage.
  await syncCycle(cycle);
  sendDueMailLater(cycle);

  return (
    <div className="flex flex-col gap-12">
      <section>
        <h1 className="font-pixel text-4xl leading-tight sm:text-5xl">Next meetup</h1>
        <p className="mt-3 max-w-[60ch]">
          We get together in person once a month. Here&apos;s when and where, and who&apos;s coming.
        </p>
        <div className="pixel-box mb-6 mt-6 p-5">
          <p className="font-pixel text-3xl leading-tight">{date}</p>
          <p className="font-pixel text-2xl text-purple">{meetupHour(start)} to {meetupHour(end)}</p>
          <p className="mt-3 font-bold">{MEETING_LIBRARY.name}</p>
          <p>{fullAddress(MEETING_LIBRARY)}</p>
          <p className="mt-3">
            <a className="font-bold underline" href={directionsUrl(MEETING_LIBRARY)} target="_blank" rel="noreferrer">
              Get directions
            </a>
          </p>
          <p className="mt-3 max-w-[60ch]">
            Put our meetups on your calendar:{" "}
            <a className="font-bold underline" href={calendar.webcal}>Apple Calendar or Outlook</a>
            {" or "}
            <a className="font-bold underline" href={calendar.google} target="_blank" rel="noreferrer">Google Calendar</a>.
          </p>
          <p className="text-sm">
            We meet on the {ORDINALS[rule.week - 1]} {weekday} of every month.
          </p>
        </div>
        <VenueMap library={MEETING_LIBRARY} />
      </section>

      <section id="rsvp" className="scroll-mt-6">
        <h2 className="mb-1 font-pixel text-2xl">Who&apos;s coming</h2>
        <p className="mb-4 max-w-[60ch]">
          {headcount(turnout) ? (
            <>
              <strong>{headcount(turnout)}</strong> for {date}.
            </>
          ) : (
            "Nobody has said they're coming yet."
          )}{" "}
          Tell us if you&apos;re coming and what you&apos;re bringing, so the hosts know how many to expect and
          nobody hauls a second CRT.
        </p>
        {!user ? (
          <>
            {/* Names are for members, so a visitor gets the gear on its own. */}
            {turnout.gear.length > 0 && (
              <div className="mb-5">
                <p className="font-bold">On the tables so far</p>
                <ul className="mt-1 list-inside list-disc">
                  {turnout.gear.map((g, i) => <li key={i}>{g}</li>)}
                </ul>
              </div>
            )}
            <p>
              <Link href={`/sign-in?next=${HERE}`} className="pixel-btn inline-block bg-yellow text-xl">
                Sign in to RSVP
              </Link>
            </p>
            <p className="mt-3 text-sm text-muted">Members can see who&apos;s coming once they sign in.</p>
          </>
        ) : (
          <>
            {user.displayName ? (
              <RsvpForm month={month} answer={mine?.answer ?? null} bringing={mine?.bringing ?? null} />
            ) : (
              <p>
                <Link href={`/account?next=${HERE}`} className="font-bold underline">
                  Pick a display name
                </Link>{" "}
                to RSVP.
              </p>
            )}
            {(["going", "maybe"] as const).map((answer) => {
              const group = rsvps.filter((r) => r.answer === answer);
              if (group.length === 0) return null;
              return (
                <div key={answer} className="mt-5">
                  <h3 className="mb-2 font-pixel text-xl">
                    {answer === "going" ? "Going" : "Maybe"} ({group.length})
                  </h3>
                  <ul className="flex flex-col gap-2">
                    {group.map((r) => (
                      <li key={r.userId} className="flex flex-wrap items-baseline gap-x-3 border-[3px] border-ink bg-field px-3 py-2">
                        <span className="font-bold">{r.name}</span>
                        {r.bringing && <span className="min-w-0 break-words">Bringing: {r.bringing}</span>}
                        {r.bringing && user.isAdmin && <RemoveBringing month={month} userId={r.userId} name={r.name} />}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            {rsvps.some((r) => r.answer === "no") && (
              <p className="mt-5 text-sm text-muted">
                Can&apos;t make it: {rsvps.filter((r) => r.answer === "no").map((r) => r.name).join(", ")}
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
