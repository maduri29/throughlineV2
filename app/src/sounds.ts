const key = "storyLane.soundEffects";
let context: AudioContext | undefined;
let active: AudioBufferSourceNode | undefined;
let generation = 0;
const cache = new Map<string, AudioBuffer>();

export function soundEnabled() {
  try {
    return localStorage.getItem(key) === "on";
  } catch {
    return false;
  }
}

export function setSoundEnabled(enabled: boolean) {
  try {
    localStorage.setItem(key, enabled ? "on" : "off");
  } catch {
    return false;
  }
  if (enabled) prepareSound("click-clip-soft")();
  else {
    generation++;
    active?.stop();
  }
  return enabled;
}

// Resume during the gesture. The returned callback can wait for a successful save.
export function prepareSound(name: "click-clip-soft" | "foley-paper-slide") {
  if (!soundEnabled() || !window.AudioContext) return () => {};
  const ticket = ++generation;

  const ready = (async () => {
    const ctx = (context ??= new AudioContext());
    const resumed = ctx.resume();
    const load = async () => {
      const cached = cache.get(name);
      if (cached) return cached;
      const response = await fetch("/sfx/" + name + ".wav");
      if (!response.ok) throw new Error("Sound unavailable");
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      cache.set(name, buffer);
      return buffer;
    };
    const [, buffer] = await Promise.all([resumed, load()]);
    return { ctx, buffer };
  })().catch(() => undefined);

  return () => {
    const deadline = performance.now() + 600;
    void ready
      .then((result) => {
        if (
          !result ||
          ticket !== generation ||
          performance.now() > deadline ||
          document.hidden ||
          !soundEnabled() ||
          result.ctx.state !== "running"
        )
          return;
        const { ctx, buffer } = result;
        const gain = ctx.createGain();
        // Match both peaks near -10 dBFS, leaving headroom for the transient.
        gain.gain.value = name === "foley-paper-slide" ? 2.2 : 1.1;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(gain).connect(ctx.destination);
        active?.stop();
        active = source;
        source.onended = () => {
          if (active === source) active = undefined;
        };
        source.start();
      })
      .catch(() => {});
  };
}
