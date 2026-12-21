import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  ViewChild,
} from '@angular/core';

/**
 * Fondo animado de líneas ondulantes (WebGL2), adaptado a Angular del componente
 * LineWaves de React Bits (https://reactbits.dev, licencia MIT).
 *
 * Rendimiento:
 * - Todo el bucle (requestAnimationFrame) y los listeners de puntero corren fuera
 *   de la zona de Angular: no disparan detección de cambios en cada frame.
 * - El arranque se aplaza a un momento ocioso para no competir con el primer render.
 * - Se pausa fuera de pantalla (IntersectionObserver) y con la pestaña oculta.
 * - La resolución del canvas se limita por un presupuesto de píxeles.
 * - Con `prefers-reduced-motion: reduce` se dibuja un fotograma estático.
 *
 * Los colores aceptan hex, rgb() o una variable CSS (`var(--color-main2)`), que se
 * lee de :root para respetar la paleta de styles.css. Sin WebGL2 no se dibuja nada
 * y queda visible el fondo CSS del contenedor.
 */
@Component({
  selector: 'app-line-waves',
  template: '<canvas #canvas class="line-waves__canvas" aria-hidden="true"></canvas>',
  styleUrls: ['./line-waves.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LineWavesComponent implements AfterViewInit, OnChanges, OnDestroy {

  @Input() color1 = '#ffffff';
  @Input() color2 = '#ffffff';
  @Input() color3 = '#ffffff';
  /** Velocidad con la que los colores se desplazan por las líneas (0 = fijos). */
  @Input() colorCycleSpeed = 1;
  /** Velocidad de las ondas (0 = congeladas). */
  @Input() speed = 0.3;
  @Input() lineCount = 72;
  /** Grosor de las líneas en px. */
  @Input() lineWidth = 1.3;
  @Input() glow = 0.6;
  @Input() brightness = 1;
  /** Intensidad de la franja de luz que recorre las líneas (0 a 1). */
  @Input() highlight = 1;
  @Input() highlightWidth = 1;
  /**
   * Cuánto se iluminan las zonas donde la onda junta las líneas (0 a 1).
   * Con 1 (original) esas zonas pueden cubrir media pantalla de líneas blancas;
   * con valores bajos la luz queda solo en la franja que recorre las líneas.
   */
  @Input() foldHighlight = 1;
  @Input() warpIntensity = 1;
  @Input() warpScale = 1;
  /** Ángulo de las líneas, en grados. */
  @Input() rotation = -33;
  /** Desvanece las líneas hacia los bordes (0 a 1). */
  @Input() edgeFade = 0;
  @Input() enableMouseInteraction = true;
  @Input() mouseInfluence = 2;
  @Input() clickRipple = true;
  /** Las líneas se dibujan de lado a lado al aparecer. */
  @Input() intro = true;
  @Input() lightMode = false;
  @Input() opacity = 1;
  @Input() maxDevicePixelRatio = 2;

  @ViewChild('canvas', { static: true }) private canvasRef!: ElementRef<HTMLCanvasElement>;

  private settings!: Settings;
  /** Despierta el bucle tras un cambio de inputs (null hasta que arranca WebGL). */
  private wake: (() => void) | null = null;
  private teardown: (() => void) | null = null;
  private startHandle: { cancel: () => void } | null = null;
  private destroyed = false;

  constructor(private host: ElementRef<HTMLElement>, private zone: NgZone) { }

  ngOnChanges(): void {
    this.settings = this.buildSettings();
    this.wake?.();
  }

  ngAfterViewInit(): void {
    if (!this.settings) {
      this.settings = this.buildSettings();
    }
    // Se aplaza a un momento ocioso: la compilación del shader no bloquea el
    // primer pintado de la portada (el título es el elemento LCP).
    this.zone.runOutsideAngular(() => {
      this.startHandle = whenIdle(() => {
        this.startHandle = null;
        if (!this.destroyed) {
          this.setup(true);
        }
      });
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.startHandle?.cancel();
    this.teardown?.();
    this.teardown = null;
    this.wake = null;
  }

  // ───────────────────────────── Ajustes ─────────────────────────────

  private buildSettings(): Settings {
    return {
      color1: parseColor(this.color1),
      color2: parseColor(this.color2),
      color3: parseColor(this.color3),
      cycleSpeed: this.colorCycleSpeed,
      speed: Math.max(0, this.speed),
      lines: clamp(this.lineCount, 2, 400),
      width: clamp(this.lineWidth, 0.25, 12),
      glow: Math.max(0, this.glow),
      brightness: Math.max(0, this.brightness),
      highlight: clamp(this.highlight, 0, 1),
      highlightWidth: clamp(this.highlightWidth, 0.2, 5),
      fold: clamp(this.foldHighlight, 0, 1),
      warp: clamp(this.warpIntensity, 0, 3),
      scale: clamp(this.warpScale, 0.2, 4),
      rotation: (this.rotation * Math.PI) / 180,
      edge: clamp(this.edgeFade, 0, 1),
      mouse: this.enableMouseInteraction,
      influence: clamp(this.mouseInfluence, 0, 3),
      clickRipple: this.clickRipple,
      intro: this.intro,
      light: this.lightMode,
      opacity: clamp(this.opacity, 0, 1),
      maxRatio: clamp(this.maxDevicePixelRatio, 0.5, 3),
    };
  }

  // ───────────────────────────── WebGL ─────────────────────────────

  /** Arranca el render. `firstRun` decide si se reproduce la animación de entrada. */
  private setup(firstRun: boolean): void {
    const container = this.host.nativeElement;
    const canvas = this.canvasRef.nativeElement;

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });
    const shader = gl ? link(gl) : null;
    if (!gl || !shader) {
      return; // Sin WebGL2: queda el fondo CSS del contenedor.
    }

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const vao = gl.createVertexArray();
    const size = { width: 1, height: 1, ratio: 1 };
    const pointer = { x: 0, y: 0, inside: false };
    const lens = { x: 0, y: 0, presence: 0, ready: false };
    const ripples: Ripple[] = [];
    const rippleData = new Float32Array(MAX_RIPPLES * 4);
    let time = Math.random() * 60;
    let cycle = 0;
    let reveal = this.settings.intro && !reduced && firstRun ? 0 : 1;
    let raf = 0;
    let last = 0;
    let visible = true;
    let pageVisible = document.visibilityState !== 'hidden';
    let lost = false;
    let resizePending = false;

    const applyResize = () => {
      const s = this.settings;
      const rect = container.getBoundingClientRect();
      const cssWidth = Math.max(1, rect.width);
      const cssHeight = Math.max(1, rect.height);
      const ratio = Math.min(
        window.devicePixelRatio || 1,
        s.maxRatio,
        Math.sqrt(PIXEL_BUDGET / (cssWidth * cssHeight)),
      );
      const width = Math.max(1, Math.round(cssWidth * ratio));
      const height = Math.max(1, Math.round(cssHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      size.width = cssWidth;
      size.height = cssHeight;
      size.ratio = width / cssWidth;
    };

    const toField = (x: number, y: number) =>
      [(x - size.width / 2) / size.height, (size.height / 2 - y) / size.height];

    const frame = (now: number) => {
      raf = 0;
      if (resizePending) {
        resizePending = false;
        applyResize();
      }
      if (lost) return;
      const s = this.settings;
      const dt = clamp((now - last) / 1000 || 0, 0, 0.05);
      last = Math.max(last, now);
      time += dt * s.speed * 2.5;
      cycle += dt * s.speed * s.cycleSpeed * 0.05;
      if (reveal < 1) reveal = Math.min(1, reveal + dt / 1.8);

      const tracking = s.mouse && pointer.inside && !reduced;
      if (tracking) {
        const [x, y] = toField(pointer.x, pointer.y);
        if (!lens.ready) {
          lens.x = x;
          lens.y = y;
          lens.ready = true;
        }
        const follow = 1 - Math.exp(-dt * 10);
        lens.x += (x - lens.x) * follow;
        lens.y += (y - lens.y) * follow;
      }
      const presence = tracking ? 1 : 0;
      lens.presence += (presence - lens.presence) * (1 - Math.exp(-dt * 5));
      if (lens.presence < 0.002 && !tracking) lens.ready = false;

      for (let index = ripples.length - 1; index >= 0; index--) {
        ripples[index].age += dt;
        if (ripples[index].age > 2.6) ripples.splice(index, 1);
      }
      rippleData.fill(0);
      ripples.forEach((ripple, index) => {
        rippleData[index * 4] = ripple.x;
        rippleData[index * 4 + 1] = ripple.y;
        rippleData[index * 4 + 2] = ripple.age;
        rippleData[index * 4 + 3] = 1;
      });

      const eased = 1 - Math.pow(1 - reveal, 3);
      const u = shader.uniforms;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(shader.program);
      gl.bindVertexArray(vao);
      gl.uniform2f(u['uResolution'], canvas.width, canvas.height);
      gl.uniform1f(u['uPixel'], size.ratio);
      gl.uniform1f(u['uTime'], time);
      gl.uniform1f(u['uLines'], s.lines);
      gl.uniform1f(u['uWidth'], s.width);
      gl.uniform1f(u['uGlow'], s.glow);
      gl.uniform1f(u['uBrightness'], s.brightness);
      gl.uniform1f(u['uHighlight'], s.highlight);
      gl.uniform1f(u['uHighlightWidth'], s.highlightWidth);
      gl.uniform1f(u['uFold'], s.fold);
      gl.uniform1f(u['uWarp'], s.warp * (0.25 + 0.75 * eased));
      gl.uniform1f(u['uScale'], s.scale);
      gl.uniform1f(u['uRotation'], s.rotation);
      gl.uniform3f(u['uColor1'], s.color1[0], s.color1[1], s.color1[2]);
      gl.uniform3f(u['uColor2'], s.color2[0], s.color2[1], s.color2[2]);
      gl.uniform3f(u['uColor3'], s.color3[0], s.color3[1], s.color3[2]);
      gl.uniform1f(u['uCycle'], cycle);
      gl.uniform1f(u['uEdge'], s.edge);
      gl.uniform4f(u['uMouse'], lens.x, lens.y, lens.presence * s.influence * 0.16, 0.2);
      gl.uniform4fv(u['uRipples'], rippleData);
      gl.uniform1f(u['uReveal'], eased);
      gl.uniform1f(u['uLight'], s.light ? 1 : 0);
      gl.uniform1f(u['uOpacity'], s.opacity);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Con movimiento reducido solo se pinta cuando algo cambia (fotograma estático).
      const settling = Math.abs(presence - lens.presence) > 0.002;
      const busy = (s.speed > 0 && !reduced) || reveal < 1 || settling || ripples.length > 0 || tracking;
      if (busy && visible && pageVisible) raf = requestAnimationFrame(frame);
    };

    const wake = () => {
      if (raf || lost || !visible || !pageVisible) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const resize = () => {
      resizePending = true;
      wake();
    };

    const locate = (event: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      return {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
        inside:
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom,
      };
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!this.settings.mouse) return;
      const spot = locate(event);
      pointer.x = spot.x;
      pointer.y = spot.y;
      pointer.inside = spot.inside && visible;
      wake();
    };
    const onPointerDown = (event: PointerEvent) => {
      const spot = locate(event);
      if (!spot.inside || !this.settings.clickRipple || reduced) return;
      const [x, y] = toField(spot.x, spot.y);
      ripples.push({ x, y, age: 0 });
      if (ripples.length > MAX_RIPPLES) ripples.shift();
      wake();
    };
    const onLeave = () => {
      pointer.inside = false;
      wake();
    };
    const onPointerUp = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') onLeave();
    };

    const onLost = (event: Event) => {
      event.preventDefault();
      lost = true;
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const onRestored = () => {
      this.teardown?.();
      this.teardown = null;
      if (!this.destroyed) this.setup(false);
    };

    const resizeObserver = new ResizeObserver(resize);
    const intersection = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      wake();
    });
    const onVisibility = () => {
      pageVisible = document.visibilityState !== 'hidden';
      wake();
    };

    const passive: AddEventListenerOptions = { passive: true };
    window.addEventListener('pointermove', onPointerMove, passive);
    window.addEventListener('pointerdown', onPointerDown, passive);
    window.addEventListener('pointerup', onPointerUp, passive);
    window.addEventListener('pointercancel', onPointerUp, passive);
    document.documentElement.addEventListener('pointerleave', onLeave);
    document.addEventListener('visibilitychange', onVisibility);
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    resizeObserver.observe(container);
    intersection.observe(container);

    this.wake = () => {
      resize();
      wake();
    };
    this.teardown = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      resizeObserver.disconnect();
      intersection.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      if (!gl.isContextLost()) {
        gl.deleteVertexArray(vao);
        gl.deleteProgram(shader.program);
      }
    };

    resize();
    wake();
  }
}

// ───────────────────────────── Tipos y utilidades ─────────────────────────────

interface Settings {
  color1: number[];
  color2: number[];
  color3: number[];
  cycleSpeed: number;
  speed: number;
  lines: number;
  width: number;
  glow: number;
  brightness: number;
  highlight: number;
  highlightWidth: number;
  fold: number;
  warp: number;
  scale: number;
  rotation: number;
  edge: number;
  mouse: boolean;
  influence: number;
  clickRipple: boolean;
  intro: boolean;
  light: boolean;
  opacity: number;
  maxRatio: number;
}

interface Program {
  program: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
}

interface Ripple {
  x: number;
  y: number;
  age: number;
}

/** Píxeles máximos del canvas (≈ 1600×1500): acota el coste del shader en pantallas grandes. */
const PIXEL_BUDGET = 2.4e6;
const MAX_RIPPLES = 4;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Ejecuta `task` cuando el navegador esté ocioso (o como mucho en 1,2 s). */
function whenIdle(task: () => void): { cancel: () => void } {
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (w.requestIdleCallback && w.cancelIdleCallback) {
    const id = w.requestIdleCallback(task, { timeout: 1200 });
    return { cancel: () => w.cancelIdleCallback!(id) };
  }
  const id = window.setTimeout(task, 200);
  return { cancel: () => window.clearTimeout(id) };
}

/** Convierte hex, rgb() o `var(--token)` a RGB normalizado (0–1). */
function parseColor(value: string): number[] {
  let text = String(value || '').trim();
  const cssVar = /^var\(\s*(--[\w-]+)\s*\)$/.exec(text);
  if (cssVar) {
    text = getComputedStyle(document.documentElement).getPropertyValue(cssVar[1]).trim();
  }
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
  if (hex) {
    const full = hex[1].length === 3 ? hex[1].replace(/./g, digit => digit + digit) : hex[1];
    return [0, 2, 4].map(index => parseInt(full.slice(index, index + 2), 16) / 255);
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
  if (rgb) {
    return [rgb[1], rgb[2], rgb[3]].map(channel => clamp(parseFloat(channel) / 255, 0, 1));
  }
  return [1, 1, 1];
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function link(gl: WebGL2RenderingContext): Program | null {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = vertex && fragment ? gl.createProgram() : null;
  if (!vertex || !fragment || !program) {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  const uniforms: Program['uniforms'] = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let index = 0; index < count; index++) {
    const info = gl.getActiveUniform(program, index);
    if (info) uniforms[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, info.name);
  }
  return { program, uniforms };
}

// ───────────────────────────── Shaders (React Bits + uFold) ─────────────────────────────
// Único cambio respecto al original: `uFold` escala la luz de las zonas plegadas
// (con uFold = 1 el resultado es idéntico al de React Bits).

const VERTEX = `#version 300 es
const vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() {
  gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uPixel;
uniform float uTime;
uniform float uLines;
uniform float uWidth;
uniform float uGlow;
uniform float uBrightness;
uniform float uHighlight;
uniform float uHighlightWidth;
uniform float uFold;
uniform float uWarp;
uniform float uScale;
uniform float uRotation;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;
uniform float uCycle;
uniform float uEdge;
uniform vec4 uMouse;
uniform vec4 uRipples[${MAX_RIPPLES}];
uniform float uReveal;
uniform float uLight;
uniform float uOpacity;
out vec4 fragColor;

vec2 rotate(vec2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), w.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), w.x), w.y);
}

float smootherstep(float edge0, float edge1, float x) {
  float t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

float bend(vec2 p, float t) {
  vec2 q = p * 2.0 / uScale;
  float w = 0.6 * sin(q.x * 0.55 + t * 0.4 + 0.6 * sin(q.y * 0.9 - t * 0.28));
  w += 0.21 * sin(q.x * 1.3 - t * 0.33 + q.y * 0.8 + 1.3);
  w += 0.12 * sin(q.y * 2.3 + q.x * 0.9 - t * 0.37 + 0.4);
  return w * uWarp * uScale * 0.46;
}

float river(vec2 p, float y, float t) {
  float drift = 0.7 * (0.18 * sin(p.x * 1.6 - t * 0.33 + 0.7) + 0.1 * sin(p.x * 3.1 + t * 0.21));
  float center = 0.5 * (0.2 * sin(t * 0.17) + 0.08 * sin(t * 0.29 + 1.3));
  float width = 0.13 * uHighlightWidth;
  float near = (y - center - drift) / width;
  float far = (y + 0.22 * sin(t * 0.13 + 2.0) - drift * 0.6 + 0.3) / (width * 0.55);
  return max(exp(-near * near), exp(-far * far) * 0.7);
}

vec3 palette(float x) {
  x = fract(x) * 3.0;
  if (x < 1.0) return mix(uColor1, uColor2, smoothstep(0.0, 1.0, x));
  if (x < 2.0) return mix(uColor2, uColor3, smoothstep(1.0, 2.0, x));
  return mix(uColor3, uColor1, smoothstep(2.0, 3.0, x));
}

void main() {
  float aspect = uResolution.x / uResolution.y;
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 p = rotate((gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y, uRotation);
  float t = uTime;

  vec2 mouse = rotate(uMouse.xy, uRotation);
  vec2 toMouse = p - mouse;
  float lens = exp(-dot(toMouse, toMouse) / (uMouse.w * uMouse.w));
  p.y -= (p.y - mouse.y) * lens * uMouse.z;

  float ring = 0.0;
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 ripple = uRipples[i];
    if (ripple.w <= 0.0) continue;
    float x = (length(p - rotate(ripple.xy, uRotation)) - ripple.z * 0.6) / 0.08;
    float fade = exp(-ripple.z * 1.3) * smoothstep(0.0, 0.12, ripple.z);
    float bump = exp(-x * x);
    p.y -= x * bump * 0.07 * fade;
    ring += bump * fade;
  }

  float w = bend(p, t);
  float y = p.y + w;
  float phi = y * uLines;
  float fw = max(fwidth(phi), 1e-5);
  float crowd = smoothstep(0.18, 0.5, fw);

  float fold = smoothstep(1.3, 2.2, fw * uResolution.y / uLines);
  float shimmer = mix(1.0, smoothstep(0.15, 0.85, noise(vec2(y * 1.6 + t * 0.07, p.x * 0.55 - t * 0.22))), 0.5);
  float lit = max(river(p, y, t), fold * 0.9 * uFold) * shimmer;
  float light = mix(1.0, 0.07 + 0.93 * lit, uHighlight);
  light += (1.0 - light) * min(lens * step(0.0001, uMouse.z) * 0.9 + ring * 0.6, 1.0);

  float dist = abs(fract(phi + 0.5) - 0.5) / fw;
  float width = uWidth * uPixel * (1.0 + mix(1.5, 0.6, uLight) * lit * uHighlight);
  float cover = clamp(min(dist + width * 0.5, 0.5) - max(dist - width * 0.5, -0.5), 0.0, 1.0);
  cover = mix(cover, min(width * fw, 1.0), crowd);
  float halo = exp(-dist / (2.2 * uPixel)) * (1.0 - crowd) * uGlow;
  float thread = mix(1.0, 0.55 + 0.45 * hash(vec2(floor(phi + 0.5), 7.3)), 0.45 * (1.0 - crowd));

  float span = 0.5 * sqrt(aspect * aspect + 1.0);
  float sweep = -span + (2.0 * span + 0.6) * uReveal;
  float reveal = 1.0 - smoothstep(sweep - 0.6, sweep, p.x);

  float edge = 1.0;
  if (uEdge > 0.0) {
    float ex = min(uv.x, 1.0 - uv.x) * aspect;
    float ey = min(uv.y, 1.0 - uv.y);
    edge = smootherstep(0.0, uEdge * 0.5, ex) * smootherstep(0.0, uEdge * 0.5, ey);
  }

  vec3 tint = palette(y * 0.3 + p.x * 0.2 + uCycle);
  float grain = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;

  if (uLight > 0.5) {
    float low = min(tint.r, min(tint.g, tint.b));
    float chroma = max(tint.r, max(tint.g, tint.b)) - low;
    vec3 hue = (tint - low) / max(chroma, 1e-3);
    vec3 ink = mix(vec3(0.08), hue * 0.56 + 0.06, smoothstep(0.04, 0.2, chroma));
    float alpha = (cover + halo * 0.35) * thread * light * uBrightness * reveal * edge * 0.78 * uOpacity;
    alpha = clamp(alpha + grain, 0.0, 1.0);
    fragColor = vec4(ink * alpha, alpha);
    return;
  }

  float strength = (cover + halo) * thread * light * uBrightness * reveal * edge;
  vec3 color = clamp(tint * strength * uOpacity, 0.0, 1.0);
  float alpha = max(color.r, max(color.g, color.b));
  color = clamp(color + grain, 0.0, 1.0);
  fragColor = vec4(min(color, vec3(alpha)), alpha);
}`;
