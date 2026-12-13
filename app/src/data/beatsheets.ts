// Canonical beat sheet templates (positions in % of total length).
import type { Beat } from "../types";

type BeatTemplate = { name: string; guide: string };
type BeatSheet = { id: string; name: string; source: string; beats: BeatTemplate[] };

const parseSheet = (id: string, name: string, source: string, rows: string): BeatSheet => ({
  id,
  name,
  source,
  beats: rows
    .trim()
    .split("\n")
    .map((row) => {
      const [bName = "", guide = ""] = row.split(" | ");
      return { name: bName, guide };
    }),
});

export const BEAT_SHEETS: BeatSheet[] = [
  parseSheet(
    "three-act",
    "Three Act",
    "Syd Field's Paradigm (Screenplay, 1979): plot points, pinches, midpoint.",
    `Opening Scene | ~1% · Grab the audience and state the theme: the world as it stands.
Inciting Incident | ~10–15% · The event that sets the story in motion; the engine starts here.
Plot Point 1 | ~25% · The hinge into Act Two: an event spinning the story in a new direction — the hero takes on the problem.
Pinch 1 | ~37% · A reminder of the central conflict, squeezing the story back onto its spine.
Midpoint | ~50% · Reversal or revelation splitting Act Two in half; often the point of no return.
Pinch 2 | ~62% · A second squeeze echoing Pinch 1: the opposition bears down as the break approaches.
Plot Point 2 | ~75–90% · The hinge into Act Three: a reversal launching the climax — sometimes the crisis itself.
Climax | Maximum tension: hero and opposition confront each other and the dramatic question is answered.
Denouement | Calm after: equilibrium returns, threads tied, the world as it stands now.`,
  ),
  parseSheet(
    "save-the-cat",
    "Save the Cat",
    "Blake Snyder's fifteen beats (Save the Cat!, 2005).",
    `Opening Image | 0–1% · The 'before' snapshot: hero and world as they are, mirroring the Final Image.
Theme Stated | ~5% · Someone voices the theme — the lesson the hero must learn. The hero doesn't get it yet.
Set-Up | 1–10% · The status quo: the hero's flaws, home, work and play — everything that needs changing.
Catalyst | ~10% · The inciting incident: a life-changing event knocking the world off its axis.
Debate | 10–20% · Hesitation and preparation: should I go? Doubt, denial, or gearing up for the journey.
Break into Two | ~20% · The no-turning-back choice: the hero enters the new world and Act Two begins.
B Story | ~22% · A new relationship — love, friendship, mentorship — carrying the theme; it will teach the hero.
Fun and Games | 20–50% · The promise of the premise: the scenes from the trailer. Deliver what the audience came for.
Midpoint | ~50% · False victory or false defeat: stakes rise, focus narrows — often a ticking clock starts.
Bad Guys Close In | 50–75% · Pressure from outside and inside: enemies regroup, allies falter, flaws resurface.
All Is Lost | ~75% · Rock bottom: the hero loses something irreplaceable — often with a whiff of death.
Dark Night of the Soul | 75–80% · Grief and inventory: mourning what's lost, learning what it meant.
Break into Three | ~80% · The synthesis: a discovery — often via the B Story — sparks the final plan.
Finale | 80–99% · Proving change: gather the team, execute the plan, survive the surprise, dig deep, execute the new plan.
Final Image | 99–100% · The 'after' photo: a mirror of the Opening Image showing how far hero and world have come.`,
  ),
  parseSheet(
    "heros-journey",
    "Hero's Journey",
    "Christopher Vogler's twelve stages (The Writer's Journey, 1992), after Campbell.",
    `Ordinary World | The hero's normal life, flaws and tensions on display — establish what stands to be lost.
Call to Adventure | The inciting event: a message, threat, or opportunity that demands a response.
Refusal of the Call | Fear of the unknown: the hero hesitates, or another character voices the danger.
Meeting with the Mentor | Training, equipment, or counsel — enough to face the journey, never enough to solve it.
Crossing the First Threshold | Wholehearted commitment: leaving the Ordinary World for unfamiliar rules. Act One ends.
Tests, Allies, Enemies | Exploring the Special World: trials faced, allegiances sorted, rules learned.
Approach to the Inmost Cave | Preparing for the central ordeal: planning, recon, gathering courage with new allies.
The Ordeal | Death and rebirth near the story's middle: the greatest fear confronted, the old self shed.
Reward (Seizing the Sword) | Taking the treasure — object, knowledge, or bond — with real danger of losing it again.
The Road Back | ~3/4 mark: driven to finish, often pursued — racing the consequences back toward home.
The Resurrection | The climax: a final death-and-rebirth test on a higher level; the opening polarities resolve.
Return with the Elixir | Home transformed, carrying something with the power to change the Ordinary World.`,
  ),
];

export function beatSheetRows(sheet: BeatSheet, newId: () => string): Beat[] {
  return sheet.beats.map((b) => ({ id: newId(), name: b.name, done: false, note: b.guide }));
}
