// Screenplay study shelf: links to maker- and host-shared scripts (never bundled PDFs or DB seeds).
// Verified reachable Sep 2026; transcripts are labelled plainly.

type ShelfItem = {
  id: string;
  title: string;
  year: number;
  source: string;
  pageUrl: string;
  posterUrl?: string;
};
export type TeluguScript = ShelfItem & {
  writer: string;
  director: string;
  genre: string;
  format: string;
  pdfUrl?: string;
  logline: string;
  studyNote: string;
};
export type SeriesSpotlight = TeluguScript & { language: string; episodes: number };
export type ShelfBook = ShelfItem & {
  author: string;
  lang: string;
  detail: string;
  blurb: string;
  why: string;
};
export type ShelfKind = "movie" | "series" | "book";

export function shelfCategoryOf(t: TeluguScript | SeriesSpotlight | ShelfBook): {
  lang: string;
  kind: ShelfKind;
} {
  if ("author" in t) return { lang: t.lang, kind: "book" };
  return {
    lang: "language" in t && typeof t.language === "string" ? t.language : "Telugu",
    kind: "episodes" in t ? "series" : "movie",
  };
}

export function shelfCategoryLabel(t: TeluguScript | SeriesSpotlight | ShelfBook): string {
  const c = shelfCategoryOf(t);
  return `${c.lang} · ${c.kind === "movie" ? "Movies" : c.kind === "series" ? "Web series" : "Books"}`;
}

const URL_PREFIX: Record<string, string> = {
  fc: "https://www.filmcompanion.in/",
  fcp: "https://images.assettype.com/filmcompanion/2022-10/",
  wiki: "https://upload.wikimedia.org/wikipedia/en/",
  ib: "https://www.idlebrain.com/",
  sc: "https://www.scripts.com/script/",
};
const url = (raw = "") => raw.replace(/^(fc|fcp|wiki|ib|sc):/, (_, k: string) => URL_PREFIX[k]!);

const script = (meta: string, logline: string, studyNote: string): TeluguScript => {
  const [id, title, year, writer, director, genre, format, source, page, pdf, poster] =
    meta.split("|");
  return {
    id: id!,
    title: title!,
    year: Number(year),
    writer: writer!,
    director: director || writer!,
    genre: genre!,
    format: format!,
    source: source!,
    pageUrl: url(page),
    ...(pdf ? { pdfUrl: url(pdf) } : {}),
    ...(poster ? { posterUrl: url(poster) } : {}),
    logline,
    studyNote,
  };
};

const book = (meta: string, blurb: string, why: string): ShelfBook => {
  const [id, title, author, year, lang, detail, source, page, poster] = meta.split("|");
  return {
    id: id!,
    title: title!,
    author: author!,
    year: Number(year),
    lang: lang!,
    detail: detail!,
    source: source!,
    blurb,
    why,
    pageUrl: url(page),
    ...(poster ? { posterUrl: url(poster) } : {}),
  };
};

export const TELUGU_SCRIPTS: TeluguScript[] = [
  script(
    "pelli-choopulu|Pelli Choopulu|2016|Tharun Bhascker||Rom-com|Shooting script PDF|Film Companion Scripts|fc:companion-zone/download-the-script-of-pelli-choopulu|fcp:b24f474f-0080-4efa-959f-06877f3687b7/Pellichoopulu_1.pdf|wiki:b/b3/Pelli_Choopulu_poster.jpg",
    "A boy and a girl meet at a matchmaking gone wrong and get locked in a room together; their food-truck dreams do the rest.",
    "Study the locked-room second act: one location, two wants, no villains. National Award for Best Telugu Film on a tiny budget.",
  ),
  script(
    "agent-sai-srinivasa-athreya|Agent Sai Srinivasa Athreya|2019|Swaroop RSJ, Naveen Polishetty|Swaroop RSJ|Detective comedy-thriller|Scene-divided shooting script PDF|Film Companion Scripts|fc:companion-zone/download-the-script-of-agent-sai-srinivas-athreya-starring-naveen-polishetty|fcp:b1346406-2ffc-428b-9a59-3ef8e095c403/Agent_Sai_Srinivasa_Athreya_Script.pdf|wiki:6/61/Agent_Sai_Srinivasa_Athreya_poster.jpg",
    "Nellore's self-styled detective runs the Fathima Bureau of Investigation out of a room near the vegetable market — then a real case lands.",
    "Best free example of clue-planting in Telugu: every gag in act one pays off as evidence in act three. Watch how deduction scenes stay visual.",
  ),
  script(
    "brochevarevarura|Brochevarevarura|2019|Vivek Athreya||Crime caper / comedy|Screenplay PDF|Film Companion Scripts|fc:companion-zone/download-the-script-of-brochevarevarura|fcp:e2b38461-9a3b-4ca7-8ff8-c16f042d3665/BROCHEVAREVARURA_Screenplay__FILM_COMPANION.pdf|wiki:6/68/Brochevarevarura_poster.jpg",
    "Three failing students fake a kidnapping while an aspiring director courts a star — the two plots collide.",
    "Study the braided two-track structure: parallel stories that only touch at the midpoint, then fuse. Pairs well with Mental Madhilo by the same writer.",
  ),
  script(
    "jathi-ratnalu|Jathi Ratnalu|2021|Anudeep KV||Comedy|Censor script PDF (signed)|Film Companion via Scrite|https://www.scrite.io/download-jathi-ratnalu-telugu-movie-script-pdf/|fcp:f7601921-9c3e-4842-a7ef-fb027b0b6694/Jathi_rathanalu_censor_script_with_sign_pdf_after_censor_cuts.pdf|wiki:7/7e/Jathi_Ratnalu_poster.jpg",
    "Three small-town friends move to Hyderabad chasing jobs and status, and walk straight into a minister's downfall.",
    "Study joke density without losing plot: each set piece also moves the courtroom frame story. Produced by Nag Ashwin; a mid-size film that out-ran star vehicles.",
  ),
  script(
    "care-of-kancharapalem|C/o Kancharapalem|2018|Venkatesh Maha||Anthology / slice-of-life|Full script PDF (English)|Scriptick library|https://scriptick.in/en/popular.html|https://scriptick.in/pop_scripts/en/Care%20of%20Kancharapalem.pdf",
    "Four love stories across ages in one Visakhapatnam neighbourhood, shot in sync sound with non-actors.",
    "Study writing for real locations and non-actors: short scenes, plain speech, behaviour over dialogue. Made by crowdfunding; a proof that scope is not budget.",
  ),
  script(
    "republic|Republic|2021|Deva Katta||Political drama|152-page screenplay PDF (Telugu)|Director via Idlebrain|ib:news/today/republic-screenplay.html|https://idlebrain.com/images5/republic-telugu.pdf|wiki:a/a4/Republic_film.jpg",
    "An idealist collector takes on a entrenched political machine in a Rayalaseema-like district.",
    "Rare director-shared political screenplay. Study how exposition becomes confrontation: almost every information scene is also a power negotiation.",
  ),
  script(
    "prasthanam|Prasthanam|2010|Deva Katta||Political family drama|Shooting draft script PDF, Mar 2009 (Telugu)|Director via Idlebrain|ib:news/2000march20/prasthanam-screenplay.html|ib:images4/screenplay-prasthanam.pdf",
    "A political patriarch's legitimate and illegitimate sons inherit his empire — and his sins.",
    "Study the Godfather-shaped Telugu original: compare this 2009 draft against the 2010 film to see what was cut, merged, or moved off-screen.",
  ),
  script(
    "mental-madhilo|Mental Madhilo|2017|Vivek Athreya||Romantic drama|Published screenplay book (Telugu + English)|Kinige / Bommalaata|https://pdfcoffee.com/mentalmadilocinemascreenplay-free-kinigedotcom-pdf-free.html||wiki:5/53/Mental_Madhilo.jpg",
    "A chronically indecisive man keeps losing the decisive woman he is supposed to marry.",
    "The official ebook lives on Kinige (Bommalaata series); the link is a readable copy. Study the confusion-as-engine structure: the flaw IS the plot.",
  ),
  script(
    "arjun-reddy|Arjun Reddy|2017|Sandeep Reddy Vanga||Romantic drama|Full dialogue transcript (English)|Scripts.com|sc:arjun_reddy_3089||wiki:4/46/Arjun_Reddy.jpg",
    "A brilliant, self-destructive surgeon spirals after losing the woman he loves.",
    "Transcript, not a shooting script — use it for voice and scene-length study, not formatting. Compare any scene against its Kabir Singh remake to see what survives translation.",
  ),
  script(
    "baahubali-beginning|Baahubali: The Beginning|2015|K. V. Vijayendra Prasad|S. S. Rajamouli|Epic action|Full dialogue transcript (English)|Scripts.com|sc:baahubali:_the_beginning_3365||wiki:5/5f/Baahubali_The_Beginning_poster.jpg",
    "A mountain boy discovers he is the heir of Mahishmati and climbs toward his father's story.",
    "Transcript, not a shooting script — study the interval-point architecture: every 10 minutes a reveal, every 30 a set piece, emotion underneath all of it.",
  ),
];

// Long-form bonus: Hindi Film Companion benchmark until Telugu web-series scripts surface publicly.
export const SERIES_SPOTLIGHT: SeriesSpotlight[] = [
  {
    ...script(
      "paatal-lok-s1|Paatal Lok (Season 1)|2020|Sudip Sharma, Hardik Mehta, Sagar Haveli, Gunjit Chopra|Avinash Arun, Prosit Roy|Crime drama series|9 locked episode drafts, PDF|Film Companion Scripts|fc:streaming/download-the-script-of-paatal-lok||wiki:3/39/Paatal_Lok_poster.jpg",
      "A disillusioned Delhi cop lands an assassination case gone wrong — and finds three Indias underneath it.",
      "Watch a season think in episodes: each draft is labelled with its lock version, so you can see how late the back half was still moving. The benchmark until Telugu series scripts surface.",
    ),
    language: "Hindi",
    episodes: 9,
  },
];

export const SHELF_BOOKS: ShelfBook[] = [
  book(
    "book-save-the-cat|Save the Cat!|Blake Snyder|2005|English|Craft book|Author site|https://www.savethecat.com/|wiki:6/65/Save_the_Cat%21_The_Last_Book_on_Screenwriting_You%27ll_Ever_Need.jpg",
    "The 15-beat structure bible behind a thousand pitches — logline, ten genres, the board.",
    "Pairs with this app's own Save the Cat sheet: read the chapter, then tick the beats.",
  ),
  book(
    "book-story-mckee|Story|Robert McKee|1997|English|Craft book · 480 pp|Author site|https://mckeestory.com/books/story/",
    "Form, not formula: the seminar bible on structure, character, image systems and acts beyond three.",
    "Read after Save the Cat to graduate from beats to principles — then run scenes through the scene test.",
  ),
  book(
    "book-screenplay-field|Screenplay|Syd Field|1979|English|Craft book|Open Library|https://openlibrary.org/search?q=screenplay+the+foundations+of+screenwriting+syd+field",
    "The original three-act paradigm: setup, confrontation, resolution — plot points near pages 25 and 75.",
    "The industry's first shared vocabulary; dated in places, foundational everywhere.",
  ),
  book(
    "book-anatomy-truby|The Anatomy of Story|John Truby|2007|English|Craft book|Author site|https://truby.com/the-anatomy-of-story/",
    "22 steps from weakness to new equilibrium — character web, moral argument, symbol web.",
    "The antidote to beat-counting: build the hero's moral change first.",
  ),
  book(
    "book-adventures-goldman|Adventures in the Screen Trade|William Goldman|1983|English|Memoir & craft · 608 pp|Goodreads|https://www.goodreads.com/book/show/459744.Adventures_in_the_Screen_Trade|wiki:2/29/AdventuresInTheScreenTrade.jpg",
    "“Nobody knows anything”: Hollywood war stories plus a full adaptation workshop in the Da Vinci section.",
    "Learn how scripts actually survive studios — and watch a writer adapt his own story on the page.",
  ),
  book(
    "book-making-movies|Making Movies|Sidney Lumet|1995|English|Director memoir · 240 pp|Apple Books|https://books.apple.com/us/book/making-movies/id420537049",
    "A director explains what he needs from a script — rehearsal, lenses, and the cutting room.",
    "Read your action lines through a director's eyes: shootable, cuttable, actable.",
  ),
  book(
    "book-samagra-script|Samagra Cinema Script Rayadam Ala|Dasam Venkatarao|2022|Telugu|Craft book · 117 pp|Logili Books|https://logilitelugubooks.com/book/samagra-cinema-script-rayadam-ala-dasam-venkatarao-movie-writer",
    "What a complete Telugu script contains: story, scenic order, songs and fights, dialogue, shot division.",
    "The only craft manual on this shelf written for Telugu production realities.",
  ),
  book(
    "book-screenplay-darshakatvam|Cinema Screenplay Darshakatvam Nerchukovadam Ala|Dasam Venkatarao|2022|Telugu|Craft book · 160 pp|Logili Books|https://www.logilitelugubooks.com/book/cinema-screenplay-darshakatvam-nerchukovadam-ala-dasam-venkatarao-movie-writer",
    "The science, maths and technique of cinema: story as illusion, engineered shot by shot.",
    "Pairs with the action-lines guide: write only what the camera and microphone catch.",
  ),
];
