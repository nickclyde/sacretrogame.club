// Meetup RSVPs. Members say whether they're coming to the next meetup and what they're bringing.

/** In the order the buttons are shown. */
export const ANSWERS = [
  { id: "going", label: "I'm going" },
  { id: "maybe", label: "Maybe" },
  { id: "no", label: "Can't make it" },
] as const;

export type Answer = (typeof ANSWERS)[number]["id"];

/** The longest "what I'm bringing" note. */
export const BRINGING_MAX = 100;
