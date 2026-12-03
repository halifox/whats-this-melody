export const equalizerFrequencies = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export interface Equalizer {
  enabled: boolean;
  gains: readonly number[];
}

export function defaultEqualizer(): Equalizer {
  return { enabled: false, gains: equalizerFrequencies.map(() => 0) };
}

export function normalizeEqualizer({ enabled, gains }: Equalizer): Equalizer {
  return {
    enabled: enabled === true,
    gains: equalizerFrequencies.map((_, index) => {
      const gain = gains[index];
      return Number.isFinite(gain) ? Math.max(-12, Math.min(12, gain)) : 0;
    }),
  };
}

const events = ["ended", "timeupdate", "durationchange", "loadedmetadata", "error"];

export class BrowserAudio extends EventTarget {
  private element = new Audio();
  private context: AudioContext | undefined;
  private contextMode: AudioContextLatencyCategory | undefined;
  private latencyHint: AudioContextLatencyCategory = "interactive";
  private graph: {
    source: MediaElementAudioSourceNode;
    filters: BiquadFilterNode[];
    analyser: AnalyserNode;
    analysis: Uint8Array<ArrayBuffer>;
    volume: GainNode;
  } | undefined;
  private analysisEnabled = false;
  private equalizer = defaultEqualizer();
  private unprocessedURLs = new Set<string>();
  private effectsLoading = false;
  private generation = 0;

  private baseVolume = 1;
  private trackGain = 1;
  private fade = 1;
  private animation: number | undefined;

  constructor() {
    super();
    this.attach(this.element);
  }

  get src() { return this.element.src; }
  set src(url: string) {
    this.clearGraph();
    this.generation += 1;
    if ((this.equalizer.enabled || this.analysisEnabled || this.latencyHint === "playback") &&
      !this.unprocessedURLs.has(new URL(url, document.baseURI).href)) {
      this.initializeGraph();
    }
    this.effectsLoading = !!this.graph;
    this.element.src = url;
  }

  get currentTime() { return this.element.currentTime; }
  set currentTime(value: number) { this.element.currentTime = value; }
  get duration() { return this.element.duration; }
  get error() { return this.element.error; }
  get paused() { return this.element.paused; }
  get muted() { return this.element.muted; }
  set muted(value: boolean) { this.element.muted = value; }
  get playbackRate() { return this.element.playbackRate; }
  set playbackRate(value: number) { this.element.playbackRate = value; }
  get volume() { return this.baseVolume; }
  set volume(value: number) {
    this.baseVolume = value;
    this.applyVolume();
  }

  async play() {
    const initial = this.element;
    const generation = this.generation;
    const url = initial.src;
    if (this.graph) {
      this.effectsLoading = true;
      // A suspended audio context may wait for a subsequent browser gesture.
      void this.context?.resume().catch(() => {});
    }

    try {
      await initial.play();
    } catch (error) {
      if (generation !== this.generation || !this.graph ||
        (error instanceof DOMException && ["AbortError", "NotAllowedError"].includes(error.name))) throw error;

      // A browser can play a direct URL that disallows cross-origin audio processing.
      const position = initial.currentTime;
      this.unprocessedURLs.add(url);
      this.clearGraph();
      this.element.src = url;
      if (position) this.element.currentTime = position;
      await this.element.play();
    } finally {
      if (generation === this.generation) this.effectsLoading = false;
    }
  }

  pause() {
    this.element.pause();
  }

  load() {
    this.element.load();
  }

  removeAttribute(name: string) {
    if (name === "src") {
      this.generation += 1;
      this.clearGraph();
    }
    this.element.removeAttribute(name);
  }

  setEqualizer(equalizer: Equalizer) {
    this.equalizer = equalizer;
    this.syncEqualizer();
  }

  canApplyEqualizer() {
    return !!this.graph || !this.src || this.unprocessedURLs.has(this.src) || typeof AudioContext === "undefined";
  }

  equalizerActive() {
    return !!this.graph && this.equalizer.enabled;
  }

  setLatencyHint(hint: AudioContextLatencyCategory) {
    this.latencyHint = hint;
  }

  setAnalysisEnabled(enabled: boolean) {
    const changed = enabled !== this.analysisEnabled;
    this.analysisEnabled = enabled;
    return changed && enabled && typeof AudioContext !== "undefined" &&
      !this.graph && !!this.src && !this.unprocessedURLs.has(this.src);
  }

  releaseResources() {
    this.clearGraph();
    void this.context?.close().catch(() => {});
    this.context = undefined;
  }

  getOutputLatency() {
    if (!this.graph || !this.context) return 0;
    return (this.context.baseLatency || 0) + (this.context.outputLatency || 0);
  }

  getSpectrumData() {
    if (!this.graph) return undefined;
    const frequencies = new Uint8Array(this.graph.analyser.frequencyBinCount);
    this.graph.analyser.getByteFrequencyData(frequencies);
    return frequencies;
  }

  getLowFrequencyLevel() {
    if (!this.graph || !this.context || !this.analysisEnabled || this.paused || this.muted || this.context.state !== "running") return undefined;
    const { analyser, analysis } = this.graph;
    const binWidth = this.context.sampleRate / analyser.fftSize;
    const start = Math.max(1, Math.ceil(20 / binWidth));
    const end = Math.min(analysis.length - 1, Math.floor(180 / binWidth));
    analyser.getByteFrequencyData(analysis);
    let peak = 0;
    for (let bin = start; bin <= end; bin++) {
      peak = Math.max(peak, analysis[bin]);
    }
    return peak / 255;
  }

  setTrackGain(decibels: number) {
    this.trackGain = 10 ** (decibels / 20);
    this.applyVolume();
  }

  fadeTo(destination: number, seconds: number, complete?: () => void) {
    if (this.animation !== undefined) {
      cancelAnimationFrame(this.animation);
      this.animation = undefined;
    }

    if (!seconds || this.fade === destination) {
      this.fade = destination;
      this.applyVolume();
      complete?.();
      return;
    }

    const from = this.fade;
    const start = performance.now();
    const nextFrame = (time: number) => {
      const elapsed = Math.min(1, (time - start) / (seconds * 1000));
      this.fade = from + (destination - from) * elapsed;
      this.applyVolume();
      if (elapsed < 1) this.animation = requestAnimationFrame(nextFrame);
      else {
        this.animation = undefined;
        complete?.();
      }
    };
    this.animation = requestAnimationFrame(nextFrame);
  }

  private applyVolume() {
    const gain = this.baseVolume * this.trackGain * this.fade;
    if (this.graph) {
      this.graph.volume.gain.value = gain;
      this.element.volume = 1;
    } else {
      this.element.volume = Math.min(1, gain);
    }
  }

  private attach(element: HTMLAudioElement) {
    element.preload = "metadata";
    for (const event of events) {
      element.addEventListener(event, () => {
        if (element !== this.element || (event === "error" && this.effectsLoading)) return;
        this.dispatchEvent(new Event(event));
      });
    }
  }

  private syncEqualizer() {
    this.graph?.filters.forEach((filter, index) => {
      filter.gain.value = this.equalizer.enabled ? this.equalizer.gains[index] : 0;
    });
  }

  private initializeGraph() {
    if (typeof AudioContext === "undefined") return;
    const element = this.element;
    try {
      if (this.context && this.contextMode !== this.latencyHint) {
        void this.context.close().catch(() => {});
        this.context = undefined;
      }
      const context = this.context ??= new AudioContext({ latencyHint: this.latencyHint });
      this.contextMode = this.latencyHint;
      element.crossOrigin = "anonymous";
      const source = context.createMediaElementSource(element);
      const filters = equalizerFrequencies.map((frequency) => {
        const filter = context.createBiquadFilter();
        filter.type = "peaking";
        filter.frequency.value = Math.min(frequency, context.sampleRate / 2);
        filter.Q.value = 1.4;
        return filter;
      });
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      let output: AudioNode = source;
      for (const filter of filters) output = output.connect(filter);
      const volume = context.createGain();
      output.connect(volume).connect(analyser).connect(context.destination);
      this.graph = { source, filters, analyser, volume, analysis: new Uint8Array(analyser.frequencyBinCount) };
      this.syncEqualizer();
      this.applyVolume();
    } catch {
      this.replaceElement();
    }
  }

  private clearGraph() {
    this.effectsLoading = false;
    if (!this.graph) return;
    this.graph.source.disconnect();
    this.graph.filters.forEach((filter) => filter.disconnect());
    this.graph.analyser.disconnect();
    this.graph.volume.disconnect();
    this.graph = undefined;
    this.replaceElement();
  }

  private replaceElement() {
    const previous = this.element;
    this.element = new Audio();
    this.element.muted = previous.muted;
    this.element.playbackRate = previous.playbackRate;
    this.applyVolume();
    this.attach(this.element);
    previous.pause();
    previous.removeAttribute("src");
    previous.load();
  }
}
