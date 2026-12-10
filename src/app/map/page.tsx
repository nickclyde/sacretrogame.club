import Link from "next/link";
import { PlaceForm } from "@/components/PlaceForm";
import { PlacesExplorer } from "@/components/PlacesExplorer";
import { getUser } from "@/lib/auth/session";
import { forViewer, listPending, listPlaces } from "@/lib/places";

export const metadata = { title: "Retro map | Sac Retro Game Club" };

// What is shown depends on who is looking.
export const dynamic = "force-dynamic";

export default async function RetroMap(props: PageProps<"/map">) {
  const [params, user, places] = await Promise.all([props.searchParams, getUser(), listPlaces()]);
  // Hosts see every suggestion that is waiting, members their own.
  const pending = user ? await listPending(user.isAdmin ? null : user.id) : [];
  const next = encodeURIComponent("/map");

  return (
    <div className="flex flex-col gap-10">
      <section>
        <h1 className="font-pixel text-4xl leading-tight">Sacramento retro map</h1>
        <p className="mt-3 max-w-[60ch]">
          Game stores, arcades, and places that fix and mod old hardware around Sacramento, with tips from club
          members. Tap a pin, or scroll down for the list.
        </p>
        {!user && <p className="mt-2 text-sm text-muted">Members can see who left each tip once they sign in.</p>}
      </section>

      {/* Names never reach a visitor: forViewer drops them before anything is handed to the browser. */}
      <PlacesExplorer
        places={forViewer(places, user)}
        pending={forViewer(pending, user)}
        viewer={{ canTip: Boolean(user?.displayName), isAdmin: Boolean(user?.isAdmin) }}
        openId={typeof params.place === "string" ? params.place : null}
      />

      <section id="suggest">
        <h2 className="mb-1 font-pixel text-2xl">{user?.isAdmin ? "Add a place" : "Know a place we're missing?"}</h2>
        {!user ? (
          <>
            <p className="mb-4 max-w-[60ch]">Members can suggest places and leave tips for the ones already here.</p>
            <p>
              <Link href={`/sign-in?next=${next}`} className="pixel-btn inline-block bg-yellow text-xl">
                Sign in to add to the map
              </Link>
            </p>
          </>
        ) : !user.displayName ? (
          <p>
            <Link href={`/account?next=${next}`} className="font-bold underline">Pick a display name</Link>{" "}
            to suggest places and leave tips.
          </p>
        ) : (
          <>
            <p className="mb-4 max-w-[60ch]">
              {user.isAdmin
                ? "As a host, what you add goes straight onto the map."
                : "Suggest it here. A host will take a look, then it goes on the map and Discord hears about it."}
            </p>
            <PlaceForm host={user.isAdmin} />
          </>
        )}
      </section>
    </div>
  );
}
