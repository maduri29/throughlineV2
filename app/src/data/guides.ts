// Bundled static field guides (never seeded into IndexedDB; savable as ordinary notes).
// The Fountain guide covers only syntax this app's parser supports (data/fountain.ts).

type GuideLink = { label: string; url: string };
type Guide = { id: string; name: string; blurb: string; body: string; links?: GuideLink[] };

const guide = (meta: string, lines: string[], links?: GuideLink[]): Guide => {
  const [id, name, blurb] = meta.split("|");
  return {
    id: id!,
    name: name!,
    blurb: blurb!,
    body: lines.join(id === "fountain" ? "\n\n" : "\n"),
    ...(links ? { links } : {}),
  };
};

export const GUIDES: Guide[] = [
  guide(
    "fountain|Fountain in a minute|The markup the Script lens reads",
    [
      "Slug — where and when. Blank lines around it:\n  INT. KITCHEN - NIGHT\nForce any line into a slug with a leading dot: .SNIPER SCOPE POV",
      "Action — anything else. One paragraph, every line break kept:\n  Maya crosses to the window. Rain needles the glass.\nForce it with ! when shouting looks like a cue: !LOUD BANG",
      "Cue + dialogue — NAME IN CAPS, one blank line before, speech right after:\n  MAYA\n  (without turning)\n  You heard nothing.\nForce a cue with @ for names with lowercase: @McCartney\nTwo voices at once: end the second cue with ^",
      "Transition — uppercase, ending in TO:, blank lines around:\n  CUT TO:\nOr force it: > FADE TO BLACK.",
      "Centered — > text <      Lyric — start the line with ~\nPage break — a line of ===",
      "Organise — # Act One is a section, = a synopsis line.\nBoth stay out of the formatted page; sections head the export.",
      "Aside — /* anything between these marks is boneyard, skipped entirely */\nNote to self — [[double brackets]] ride along inline.",
      "Title page — Key: value lines at the very top of the file, e.g. Title:, Author:.",
    ],
    [{ label: "Full Fountain spec", url: "https://fountain.io/syntax" }],
  ),
  guide("scene-test|The scene test|Six questions before a scene earns its pages", [
    "1. Whose scene is it? One character changes most. That is whose it is —\n   write it from inside them.",
    "2. What do they want here? Concrete enough to say in one sentence.\n   If you can't, neither can they.",
    "3. What's in the way? No obstacle, no scene. Somebody or something\n   must want the opposite.",
    "4. Where's the turn? The moment expectations flip. A scene without\n   a turn is a situation, not a scene.",
    "5. What changes? Who leaves different, what can't be unsaid, what\n   door just closed?",
    "6. Why now? Why this day, this hour? If it could happen any time,\n   it should happen off-page.",
  ]),
  guide("dialogue-pass|Dialogue polish pass|A checklist for the second draft of every exchange", [
    "Read it aloud. Anything you stumble on, the actor will too.",
    "Subtext first: people rarely say what they mean. Let them dodge,\ndeflect, and answer the question they wish they'd been asked.",
    "Cover the cues: if you can't tell who's talking, the voices aren't\ndistinct yet — diction, rhythm, what each would never say.",
    "Enter late, leave early. Cut greetings, pleasantries, and everything\nafter the turn has landed.",
    "One parenthetical per scene is plenty. Direction belongs in action;\na cue drowning in (beat) (sighs) (then, quietly) is the writer acting.",
    "Every line earns its place one of three ways: it advances the plot,\nreveals character, or raises the stakes. Otherwise it goes.",
  ]),
  guide("character-sketch|Character quick-sketch|Seven prompts that find a voice fast", [
    "Want — what they'd say they're after, out loud, in one sentence.\nNeed — what they actually lack. The gap between the two is the arc.",
    "Flaw — the habit that costs them, on display in their first scene.",
    "Ghost — the old wound still billing them. It needn't appear on page;\nit must explain their choices.",
    "Voice — three words they'd use, one they'd never touch. Rhythm:\nshort bursts or long spirals?",
    "Contradiction — the trait that shouldn't fit but does. People without\none read as functions.",
    "Change — who are they in the final image that they weren't in the\nopening one? If nobody, they're set dressing.",
  ]),
  guide("premise-test|The premise test|One sentence that proves the story exists", [
    "Fill every bracket: A [flawed hero] must [goal] against [opposition],\nor else [stakes] — and becomes [change].",
    "A blank bracket is the draft telling you what's missing.",
    "The goal must be visible on screen: chasable, stealable, winnable —\nnot 'find happiness' or 'learn to love'.",
    "Give the opposition a point. The best antagonist is the hero's own\nargument wearing another face.",
    "State the stakes in one breath: precisely what is lost on failure,\nand why we should care.",
    "Say it aloud to a stranger. Where they frown is where the story\nis foggy — rewrite that bracket first.",
  ]),
  guide("action-lines|Action lines that move|Lean description the camera can shoot", [
    "Present tense, always: she crosses — never she crossed or is crossing.",
    "One idea per paragraph. White space is pacing: short blocks read fast,\nwalls of text read slow.",
    "Write only what the camera sees and the microphone hears. No thoughts,\nno backstory, no 'we see'.",
    "Sound is free production value: a kettle's scream says more than a\nparagraph of dread.",
    "No camera directions unless the shot IS the story. Direct the reader's\neye, not the crew.",
    "Verbs do the lifting: she doesn't walk to the door, she stalks, drifts,\nor storms to it. Then stop.",
  ]),
  guide("revision-passes|Revision passes|Five drafts in order, so fixes stop unfixing each other", [
    "Work big to small. Polishing lines on a scene you'll cut is the classic\nwaste — hence the order:",
    "1. Story — does the spine hold? Check the turns against your beat sheet;\ncut or combine scenes that never turn.",
    "2. Character — one read per major voice. Distinct? Want visible in every\nscene they're in?",
    "3. Scene — enter late, leave early; run each survivor through the scene test.\n4. Dialogue — aloud, subtext, one parenthetical per scene at most.",
    "5. Line — last, and only last. Kill adverbs, throat-clearing, and your ten\nfavourite clever lines. Nine survive.",
  ]),
];
