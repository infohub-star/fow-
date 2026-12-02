// flow_produce: a script in, a finished film out. It chains the tools that already exist (new project, character,
// narration, stills, clips, cut, captions) and does nothing a person could not do by calling them one by one.
//
// It runs in TWO passes because spending credits needs the user's OK (CLAUDE.md):
//   1. spend_credits false (the default): everything free - new Flow project, character, narration, one still per
//      scene - then it stops with the stills and a credit estimate for the clips.
//   2. spend_credits true: the clips (each starting on its still, capped per shot and in total), then the cut and the
//      captions.
// Every finished step is written to <film folder>/production.json, so a second call (or a call after a crash or a
// restart) picks up where the last one stopped and never pays for a clip twice.
//
// It only calls Core methods, so it runs in whichever process gets the call: in a client the paid steps are forwarded
// to the process that owns the Flow tab, exactly like a person calling the tools would be.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { projectDir, shapes, type Core } from "./core.js";
import { errorText } from "./platform.js";

export const produceShape = {
  title: z.string().min(1).max(80).describe("Name of the film. Used for the new Flow project and the folder in ~/flow-mcp-out; calling again with the same title continues that film."),
  script: z
    .string()
    .min(1)
    .max(3000)
    .describe("The narration, word for word. It is recorded as one take and becomes the captions. About 2.5 words a second: 75 words make a 30 s film."),
  scenes: z
    .array(
      z.object({
        visual: z.string().min(1).max(1200).describe("What we see in this shot: subject, action, place, camera. One clear action with a beginning and an end."),
        line: z.string().max(1000).optional().describe("The part of the script spoken over this shot. Sets how long the clip is. Default: the script split evenly."),
      }),
    )
    .min(1)
    .max(20)
    .optional()
    .describe("One entry per shot, in order. Leave it out and the script is cut into shots by sentence (each shot then shows its own sentence), which works but is less precise than writing each shot's visual."),
  style: z.string().max(400).optional().describe("Look shared by every shot, e.g. 'flat 2D cartoon, warm evening light' or 'photoreal, handheld, natural light'."),
  character: z
    .object({
      name: z.string().min(1).max(60),
      look: z.string().min(1).max(1200).describe("What they look like. Flow draws the portrait (free) and every shot keeps them on-model."),
      voice: z.string().optional().describe("Optional Flow voice for the character, e.g. 'Aoede'."),
    })
    .optional()
    .describe("A recurring person or mascot. Made once in the new project and referenced in every shot."),
  aspect_ratio: z.enum(["9:16", "16:9"]).default("9:16").describe("9:16 for Reels, Shorts and TikTok; 16:9 for YouTube."),
  model: z.string().default("Omni 1.2 Flash").describe("Video model as Flow names it."),
  resolution: z.enum(["360p", "720p"]).default("720p"),
  max_credits_per_shot: z.number().int().min(0).default(30).describe("A shot Flow quotes above this is skipped, nothing spent."),
  max_total_credits: z.number().int().min(0).default(120).describe("The whole run refuses to start the clips when the estimate is above this."),
  engine: z.enum(["kokoro", "gemini"]).default("kokoro").describe("Narration voice engine, as in flow_narrate."),
  voice: z.string().optional().describe("Narrator voice from flow_voices. Default am_michael (Kokoro)."),
  speed: z.number().min(0.5).max(2).optional().describe("Kokoro speaking speed, 1 = normal."),
  music: z.string().optional().describe("Absolute path to a music file, laid under the narration and ducked while it speaks."),
  captions: z.enum(["bold", "highlight", "reveal", "clean", "boxed", "none"]).default("bold").describe("Caption style, or 'none'. The words come from the script, not from guessing."),
  language: z.string().default("en").describe("Spoken language code for the captions, e.g. en, es, hi."),
  new_project: z.boolean().default(true).describe("Start a fresh, empty Flow project for this film (characters belong to a project)."),
  spend_credits: z
    .boolean()
    .default(false)
    .describe("false: do only the free steps and stop with stills and a credit estimate. true: make the clips (spends credits), cut the film and caption it. Only pass true after the user has OK'd the estimate."),
};
export const produceStatusShape = {
  title: z.string().min(1).describe("The film's title, as passed to flow_produce."),
};
export type ProduceArgs = z.infer<z.ZodObject<typeof produceShape>>;

interface Shot {
  visual: string;
  line: string;
  seconds: number;
  still?: string;
  clip?: string;
  error?: string;
}

interface Production {
  title: string;
  status: "running" | "awaiting_approval" | "done" | "failed";
  step: string;
  log: string[];
  started: string;
  updated: string;
  project_opened?: boolean;
  character_made?: boolean;
  narration?: { file: string; seconds: number };
  shots: Shot[];
  estimate_credits?: number;
  film?: string;
  captioned?: string;
  error?: string;
  script?: string;
}

// Every call goes through the tool's own schema, so it gets the same defaults and checks as a call from Claude.
type Shapes = typeof shapes;
const args = <K extends keyof Shapes>(k: K, v: unknown): z.infer<z.ZodObject<Shapes[K]>> => (z.object(shapes[k] as z.ZodRawShape).parse(v) as unknown) as z.infer<z.ZodObject<Shapes[K]>>;

const running = new Map<string, Promise<void>>();
const fileOf = (title: string) => join(projectDir(title), "production.json");

function load(title: string): Production | undefined {
  try {
    return JSON.parse(readFileSync(fileOf(title), "utf8")) as Production;
  } catch {
    return undefined;
  }
}

function save(p: Production) {
  p.updated = new Date().toISOString();
  mkdirSync(projectDir(p.title), { recursive: true });
  writeFileSync(fileOf(p.title), JSON.stringify(p, null, 2));
}

function step(p: Production, text: string) {
  p.step = text;
  p.log.push(`${new Date().toISOString().slice(11, 19)} ${text}`);
  save(p);
}

// Sentences, then grouped so no shot is longer than one clip can be.
export function splitScript(script: string, maxWords = 30): string[] {
  const sentences = script.replace(/\s+/g, " ").trim().match(/[^.!?]+[.!?]*["')\]]*\s*/g)?.map((s) => s.trim()).filter(Boolean) ?? [script.trim()];
  const out: string[] = [];
  for (const s of sentences) {
    const last = out[out.length - 1];
    const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
    if (last && words(last) < 8 && words(last) + words(s) <= maxWords) out[out.length - 1] = `${last} ${s}`;
    else out.push(s);
  }
  return out.slice(0, 20);
}

// Shot lengths follow how much of the narration each shot carries, rounded up to whole seconds, 3-15 s (Omni 1.2
// Flash takes any whole second in that range). A shot never runs shorter than its words: the cut holds the last frame
// if the voice still runs on.
export function shotSeconds(lines: string[], narrationSeconds: number): number[] {
  const words = lines.map((l) => Math.max(1, l.split(/\s+/).filter(Boolean).length));
  const total = words.reduce((a, b) => a + b, 0);
  return words.map((w) => Math.min(15, Math.max(3, Math.ceil((narrationSeconds * w) / total + 0.5))));
}

// Flow's own quotes for Omni 1.2 Flash (mapped 2026-11-21): 720p 3 a second to 10 s then 6; 360p 1 a second to 10 s
// then 2. Other models get the per-shot cap as their worst case; Flow's live quote still guards every shot.
export function estimateCredits(seconds: number[], model: string, resolution: string, cap: number): number {
  return seconds.reduce((sum, s) => {
    if (!/omni 1\.2/i.test(model)) return sum + cap;
    const [a, b] = resolution === "720p" ? [3, 6] : [1, 2];
    return sum + Math.min(cap, a * Math.min(s, 10) + b * Math.max(0, s - 10));
  }, 0);
}

const look = (a: ProduceArgs, visual: string, kind: "still" | "clip") =>
  [
    visual.trim().replace(/\.?$/, "."),
    a.style ? `Style: ${a.style.trim().replace(/\.?$/, ".")}` : "",
    a.character ? `${a.character.name} looks exactly like the reference.` : "",
    kind === "clip" ? "One smooth, natural motion from this exact first frame; the camera keeps moving the same way the whole clip." : "",
    `${a.aspect_ratio === "9:16" ? "Vertical" : "Wide"} framing.`,
  ]
    .filter(Boolean)
    .join(" ");

async function waitFor(core: Core, out: unknown): Promise<{ status: string; files: string[]; error?: string; note?: string }[]> {
  const ids = ((out as { jobs?: { id: string }[] }).jobs ?? []).map((j) => j.id);
  for (;;) {
    const w = (await core.wait(args("wait", { job_ids: ids, timeout_seconds: 120 }))) as { finished: boolean; jobs: { status: string; files: string[]; error?: string; note?: string }[] };
    if (w.finished) return w.jobs;
  }
}

async function run(core: Core, a: ProduceArgs, p: Production): Promise<void> {
  const folder = a.title;
  try {
    if (a.new_project && !p.project_opened) {
      step(p, "Opening a new Flow project");
      await core.new_project(args("new_project", { title: a.title }));
      p.project_opened = true;
    }
    if (a.character && !p.character_made) {
      step(p, `Drawing the character ${a.character.name} (free)`);
      await core.character(args("character", { name: a.character.name, describe: a.character.look, aspect_ratio: "3:4", voice: a.character.voice }));
      p.character_made = true;
    }
    if (!p.narration) {
      step(p, "Recording the narration (free)");
      const n = (await core.narrate(args("narrate", { project: folder, text: a.script, engine: a.engine, voice: a.voice, speed: a.speed }))) as { output: string; duration: number };
      p.narration = { file: n.output, seconds: n.duration };
    }
    if (!p.shots.length) {
      const lines = a.scenes ? a.scenes.map((s, i) => s.line ?? splitScript(a.script, 9999)[i] ?? "") : splitScript(a.script);
      const visuals = a.scenes ? a.scenes.map((s) => s.visual) : lines.map((l) => `A shot that shows: ${l}`);
      const seconds = shotSeconds(lines, p.narration.seconds);
      p.shots = visuals.map((visual, i) => ({ visual, line: lines[i] ?? "", seconds: seconds[i] }));
      save(p);
    }
    const needStills = p.shots.filter((s) => !s.still);
    if (needStills.length) {
      step(p, `Drawing ${needStills.length} still(s), one per shot (free)`);
      const out = await core.generate(args("generate", {
        project: folder,
        scenes: needStills.map((s, i) => ({
          prompt: look(a, s.visual, "still"),
          type: "image" as const,
          aspect_ratio: a.aspect_ratio,
          max_credits: 0,
          retries: 1,
          reference_images: a.character ? [`asset:${a.character.name}`] : undefined,
          reference_previous: i > 0 || undefined,
        })),
      }));
      const jobs = await waitFor(core, out);
      jobs.forEach((j, i) => {
        if (j.status === "done" && j.files[0]) needStills[i].still = j.files[0];
        else needStills[i].error = j.error ?? `still ${j.status}`;
      });
      save(p);
      const missing = p.shots.filter((s) => !s.still);
      if (missing.length) throw new Error(`${missing.length} still(s) could not be drawn: ${missing.map((s) => s.error).join("; ")}. Call flow_produce again to retry them (free).`);
    }
    p.estimate_credits = estimateCredits(
      p.shots.filter((s) => !s.clip).map((s) => s.seconds),
      a.model,
      a.resolution,
      a.max_credits_per_shot,
    );
    if (!a.spend_credits) {
      p.status = "awaiting_approval";
      step(
        p,
        `Ready to shoot: ${p.shots.filter((s) => !s.clip).length} clip(s), about ${p.estimate_credits} credits (${a.model}, ${a.resolution}). ` +
          `Check the stills, then call flow_produce again with the same title and spend_credits: true.`,
      );
      return;
    }
    if (!Number.isFinite(p.estimate_credits) || p.estimate_credits > a.max_total_credits)
      throw new Error(`The clips are estimated at ${p.estimate_credits} credits, over max_total_credits (${a.max_total_credits}). Raise it, use 360p, or shorten the script.`);

    const toShoot = p.shots.filter((s) => !s.clip);
    if (toShoot.length) {
      step(p, `Shooting ${toShoot.length} clip(s) (spends credits, about ${p.estimate_credits})`);
      const out = await core.generate(args("generate", {
        project: folder,
        scenes: toShoot.map((s) => ({
          prompt: look(a, s.visual, "clip"),
          type: "video" as const,
          model: a.model,
          aspect_ratio: a.aspect_ratio,
          duration: s.seconds,
          resolution: a.resolution,
          max_credits: a.max_credits_per_shot,
          retries: 1,
          first_frame: s.still,
        })),
      }));
      const jobs = await waitFor(core, out);
      jobs.forEach((j, i) => {
        if (j.status === "done" && j.files[0]) toShoot[i].clip = j.files.find((f) => /\.mp4$/i.test(f)) ?? j.files[0];
        else toShoot[i].error = j.error ?? j.note ?? `clip ${j.status}`;
      });
      save(p);
      // Never re-run a paid shot by itself: Flow may have finished and charged it even when the download failed.
      const missing = p.shots.filter((s) => !s.clip);
      if (missing.length)
        throw new Error(
          `${missing.length} clip(s) did not arrive: ${missing.map((s) => s.error).join("; ")}. Look in Flow before anything is re-shot (flow_assets, then flow_download is free); calling flow_produce again re-shoots only the missing ones.`,
        );
    }

    if (!p.film) {
      step(p, "Cutting the film: clips in order, narration on top, watermark painted out (free)");
      const film = (await core.assemble(args("assemble", {
        project: folder,
        clips: p.shots.map((s) => s.clip!),
        voiceover: p.narration.file,
        music: a.music,
        music_volume: 0.18,
        duck_music: a.music ? true : undefined,
        clip_volume: 0.2,
        hold_last_frame: true,
        loudness: -14,
        remove_watermark: true,
        output_name: "final",
      }))) as { output: string };
      p.film = film.output;
    }
    if (a.captions !== "none" && !p.captioned) {
      step(p, `Adding ${a.captions} captions from the script (free)`);
      try {
        const c = (await core.captions(args("captions", { video: p.film, style: a.captions, text: a.script, language: a.language, project: folder }))) as { output: string };
        p.captioned = c.output;
      } catch (err) {
        // The film itself is finished; a missing speech model must not turn the whole run into a failure.
        p.log.push(`Captions skipped: ${errorText(err)}`);
      }
    }
    p.status = "done";
    step(p, `Finished: ${p.captioned ?? p.film}`);
  } catch (err) {
    p.status = "failed";
    p.error = errorText(err);
    step(p, `Stopped: ${p.error}`);
  }
}

// Starts (or resumes) a production in the background and answers at once; flow_produce_status follows it.
export async function produce(core: Core, input: unknown) {
  // Parsed here too, so a direct call (the panel, a script) gets the same defaults and limits as a tool call.
  const a = z.object(produceShape).parse(input);
  if (running.has(a.title)) throw new Error(`"${a.title}" is already being produced. Follow it with flow_produce_status.`);
  const now = new Date().toISOString();
  const p: Production = load(a.title) ?? { title: a.title, status: "running", step: "Starting", log: [], started: now, updated: now, shots: [] };
  if (p.status === "done") return { ...summary(p), note: "This film is already finished. Use a new title for a new film." };
  // A different script means a different film: the old narration and shot list no longer fit it.
  if (p.narration && a.script.trim() !== p.script)
    throw new Error(`"${a.title}" was started with a different script. Use a new title, or move its folder to the bin to start over.`);
  Object.assign(p, { script: a.script.trim(), status: "running", error: undefined });
  save(p);
  const job = run(core, a, p).finally(() => running.delete(a.title));
  running.set(a.title, job);
  return {
    ...summary(p),
    note: a.spend_credits
      ? "Producing in the background: clips, cut, captions. Check with flow_produce_status every minute or so."
      : "Doing the free steps in the background (project, character, narration, stills). Check with flow_produce_status; it stops before spending anything.",
  };
}

function summary(p: Production) {
  return {
    title: p.title,
    status: p.status,
    step: p.step,
    folder: projectDir(p.title),
    narration: p.narration,
    shots: p.shots.map((s, i) => ({ shot: i + 1, seconds: s.seconds, line: s.line, still: s.still, clip: s.clip, error: s.error })),
    estimate_credits: p.estimate_credits,
    film: p.film,
    captioned: p.captioned,
    error: p.error,
  };
}

export async function produceStatus({ title }: { title: string }) {
  const p = load(title);
  if (!p) throw new Error(`No production called "${title}". Start one with flow_produce.`);
  // Written as running but not running here: the process that ran it stopped (an app restart). Nothing is lost.
  if (p.status === "running" && !running.has(title)) {
    p.status = "failed";
    p.error = "The run was interrupted (the app or panel restarted). Call flow_produce again with the same title to carry on.";
  }
  return { ...summary(p), log: p.log.slice(-12) };
}
