import { i as __toESM } from "../_runtime.mjs";
import { a as require_jsx_runtime, o as require_react } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { n as create, t as useShallow } from "../_libs/zustand.mjs";
import { a as Image$1, i as Layers, n as SquareSplitHorizontal, o as Camera, r as Monitor } from "../_libs/lucide-react.mjs";
import { n as clsx, t as cva } from "../_libs/class-variance-authority+clsx.mjs";
import { t as twMerge } from "../_libs/tailwind-merge.mjs";
import { i as SliderTrack, n as SliderRange, r as SliderThumb, t as Slider$1 } from "../_libs/@radix-ui/react-slider+[...].mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/routes-DBGzZvbW.js
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var __defProp = Object.defineProperty;
var __exportAll = (all, no_symbols) => {
	let target = {};
	for (var name in all) __defProp(target, name, {
		get: all[name],
		enumerable: true
	});
	if (!no_symbols) __defProp(target, Symbol.toStringTag, { value: "Module" });
	return target;
};
var N_CORNEA = 1.376;
var N_AQUEOUS = 1.336;
var DEFAULT_CORNEA = {
	anteriorRadiusMm: 7.8,
	posteriorRadiusMm: 6.5,
	thicknessMm: .535,
	qAnterior: -.26,
	qPosterior: -.5,
	diameterMm: 11.5,
	opticalZoneMm: 8,
	pupilMm: 4,
	astigmatismD: 0,
	axisDeg: 180,
	hydration: .78,
	tearFilm: .94,
	ior: N_CORNEA,
	siliconMm: 24,
	keratoconus: 0
};
var PATHOLOGY = {
	healthy: {
		label: "Healthy",
		note: "Prolate asphere, 43 D, tear film intact.",
		patch: { ...DEFAULT_CORNEA }
	},
	keratoconus: {
		label: "Keratoconus",
		note: "Inferior steepening, irregular astigmatism, coma.",
		patch: {
			anteriorRadiusMm: 6.4,
			qAnterior: -1.15,
			astigmatismD: 3.4,
			axisDeg: 45,
			keratoconus: 1,
			tearFilm: .7
		}
	},
	dryeye: {
		label: "Dry eye",
		note: "Tear-film breakup. Scatter and fluctuating focus.",
		patch: {
			tearFilm: .22,
			hydration: .7
		}
	},
	edema: {
		label: "Edema",
		note: "Stromal swelling. Haze, thickened tissue, lost transparency.",
		patch: {
			thicknessMm: .72,
			hydration: .92,
			ior: 1.36,
			tearFilm: .55
		}
	},
	astigmatism: {
		label: "Astigmatism",
		note: "Regular 2.25 D against-the-rule cylinder.",
		patch: {
			astigmatismD: 2.25,
			axisDeg: 90
		}
	},
	lasik: {
		label: "Post-LASIK",
		note: "Flattened anterior surface. Oblate asphere.",
		patch: {
			anteriorRadiusMm: 8.55,
			qAnterior: .35,
			thicknessMm: .48
		}
	}
};
function surfacePowerD(nInc, nExt, radiusMm) {
	if (Math.abs(radiusMm) < 1e-6) return 0;
	return (nExt - nInc) / (radiusMm / 1e3);
}
function thickLensPowerD(Fa, Fp, thicknessMm, n) {
	const t = thicknessMm / 1e3;
	return Fa + Fp - t / n * Fa * Fp;
}
function asphericSag(r, radius, q) {
	const R = radius;
	const rr = r * r;
	const disc = 1 - (1 + q) * rr / (R * R);
	if (disc <= 0) return (R > 0 ? 1 : -1) * Math.abs(R);
	return rr / R / (1 + Math.sqrt(disc));
}
function asphericSlope(r, radius, q) {
	const h = 1e-4;
	return (asphericSag(r + h, radius, q) - asphericSag(r - h, radius, q)) / (2 * h);
}
function evaluateOptics(p) {
	const nC = p.ior;
	const Fa = surfacePowerD(1, nC, p.anteriorRadiusMm);
	const Fp = surfacePowerD(nC, N_AQUEOUS, p.posteriorRadiusMm);
	const F = thickLensPowerD(Fa, Fp, p.thicknessMm, nC);
	const fAir = F === 0 ? 1e6 : 1e3 / F;
	const fAq = F === 0 ? 1e6 : N_AQUEOUS * 1e3 / F;
	const k1 = 337.5 / p.anteriorRadiusMm;
	const k2 = k1 + p.astigmatismD;
	const hydrationScatter = Math.max(0, (p.hydration - .78) * 3.4) + Math.max(0, .78 - p.hydration) * .6;
	const tearScatter = (1 - p.tearFilm) * .45;
	const edemaScatter = Math.max(0, p.thicknessMm - .535) * 1.8;
	const scatter = Math.min(1, hydrationScatter + tearScatter + edemaScatter + p.keratoconus * .12);
	const transmission = Math.max(.35, .98 - scatter * .55) * (.7 + .3 * p.tearFilm);
	return {
		anteriorPowerD: Fa,
		posteriorPowerD: Fp,
		totalPowerD: F,
		focalLengthAirMm: fAir,
		focalLengthAqueousMm: fAq,
		defocusD: F - 1e3 / Math.max(8, p.siliconMm),
		k1,
		k2,
		scatter,
		transmission
	};
}
function formatDiopter(d) {
	return `${d >= 0 ? "+" : ""}${d.toFixed(2)} D`;
}
function formatMm(n, digits = 2) {
	return `${n.toFixed(digits)} mm`;
}
function norm2(v) {
	const l = Math.hypot(v[0], v[1]) || 1;
	return [v[0] / l, v[1] / l];
}
function refract2d(inc, normal, n1, n2) {
	const i = norm2(inc);
	let n = norm2(normal);
	let cosi = -(n[0] * i[0] + n[1] * i[1]);
	if (cosi < 0) {
		n = [-n[0], -n[1]];
		cosi = -(n[0] * i[0] + n[1] * i[1]);
	}
	const eta = n1 / n2;
	const k = 1 - eta * eta * (1 - cosi * cosi);
	if (k < 0) {
		const dot = 2 * (i[0] * n[0] + i[1] * n[1]);
		return [i[0] - dot * n[0], i[1] - dot * n[1]];
	}
	const a = eta;
	const b = eta * cosi - Math.sqrt(k);
	return norm2([a * i[0] + b * n[0], a * i[1] + b * n[1]]);
}
function traceMeridianRays(p, heights, zStart = -18, zEnd) {
	const report = evaluateOptics(p);
	const endZ = zEnd ?? Math.max(p.siliconMm + 2, report.focalLengthAirMm + 2);
	const nC = p.ior;
	return heights.map((h0) => {
		const points = [];
		let h = h0;
		let z = zStart;
		let dir = [0, 1];
		points.push([h, z]);
		const hitAnterior = () => {
			for (let s = 0; s < 80; s++) {
				const sag = asphericSag(Math.abs(h), p.anteriorRadiusMm, p.qAnterior);
				if (z >= sag - .02) return true;
				z += dir[1] * .08;
				h += dir[0] * .08;
				if (Math.abs(h) > p.diameterMm / 2 + .4) return false;
			}
			return false;
		};
		if (!hitAnterior()) {
			points.push([h + dir[0] * 8, z + dir[1] * 8]);
			return { points };
		}
		const nA = norm2([-(asphericSlope(Math.abs(h), p.anteriorRadiusMm, p.qAnterior) * Math.sign(h || 1)), 1]);
		dir = refract2d(dir, nA, 1, nC);
		points.push([h, z]);
		const hitPosterior = () => {
			for (let s = 0; s < 60; s++) {
				const sagP = p.thicknessMm + asphericSag(Math.abs(h), p.posteriorRadiusMm, p.qPosterior);
				if (z >= sagP - .01) return true;
				z += dir[1] * .04;
				h += dir[0] * .04;
				if (Math.abs(h) > p.diameterMm / 2) return false;
			}
			return false;
		};
		if (!hitPosterior()) {
			points.push([h, z]);
			return { points };
		}
		const nP = norm2([-(asphericSlope(Math.abs(h), p.posteriorRadiusMm, p.qPosterior) * Math.sign(h || 1)), 1]);
		dir = refract2d(dir, nP, nC, N_AQUEOUS);
		points.push([h, z]);
		const remain = endZ - z;
		if (remain > 0 && dir[1] > 1e-6) {
			const t = remain / dir[1];
			points.push([h + dir[0] * t, z + dir[1] * t]);
		} else points.push([h + dir[0] * 6, z + dir[1] * 6]);
		return { points };
	});
}
var LAYERS = [
	{
		id: "epithelium",
		name: "Epithelium",
		thicknessUm: 50,
		role: "Barrier and tear-film bed. Regenerates in days."
	},
	{
		id: "bowman",
		name: "Bowman",
		thicknessUm: 12,
		role: "Acellular collagen. Mechanical stability."
	},
	{
		id: "stroma",
		name: "Stroma",
		thicknessUm: 450,
		role: "Ninety percent of thickness. Ordered collagen keeps it clear."
	},
	{
		id: "descemet",
		name: "Descemet",
		thicknessUm: 10,
		role: "Basement membrane of the endothelium."
	},
	{
		id: "endothelium",
		name: "Endothelium",
		thicknessUm: 5,
		role: "Pump. Keeps stroma deturgesced so silicon can see."
	}
];
var WORLDS = [
	{
		id: "window",
		src: "/worlds/window.jpg",
		label: "Window",
		note: "Near-field garden. Depth and glare."
	},
	{
		id: "still-life",
		src: "/worlds/still-life.jpg",
		label: "Still life",
		note: "Specular glass, mixed distances."
	},
	{
		id: "colonnade",
		src: "/worlds/colonnade.jpg",
		label: "Colonnade",
		note: "Deep perspective, high contrast."
	}
];
var useCornea = create((set) => ({
	...DEFAULT_CORNEA,
	pathology: "healthy",
	worldId: "window",
	cameraOn: false,
	cameraError: null,
	demoWorld: true,
	compare: false,
	showRays: true,
	crossSection: false,
	selectedLayer: null,
	mosaic: true,
	intro: false,
	setParam: (key, value) => set({ [key]: value }),
	applyPathology: (id) => set({
		pathology: id,
		...DEFAULT_CORNEA,
		...PATHOLOGY[id].patch
	}),
	setWorld: (id) => set({
		worldId: id,
		cameraOn: false,
		cameraError: null,
		demoWorld: true
	}),
	setDemoWorld: (v) => set({ demoWorld: v }),
	setCameraOn: (on, error = null) => set(on ? {
		cameraOn: true,
		cameraError: error ?? null,
		demoWorld: false
	} : {
		cameraOn: false,
		cameraError: error ?? null,
		demoWorld: true
	}),
	setCompare: (v) => set({ compare: v }),
	setShowRays: (v) => set({ showRays: v }),
	setCrossSection: (v) => set({ crossSection: v }),
	setSelectedLayer: (id) => set({ selectedLayer: id }),
	setMosaic: (v) => set({ mosaic: v }),
	dismissIntro: () => set({ intro: false })
}));
var PARAM_SELECTOR = (s) => ({
	anteriorRadiusMm: s.anteriorRadiusMm,
	posteriorRadiusMm: s.posteriorRadiusMm,
	thicknessMm: s.thicknessMm,
	qAnterior: s.qAnterior,
	qPosterior: s.qPosterior,
	diameterMm: s.diameterMm,
	opticalZoneMm: s.opticalZoneMm,
	pupilMm: s.pupilMm,
	astigmatismD: s.astigmatismD,
	axisDeg: s.axisDeg,
	hydration: s.hydration,
	tearFilm: s.tearFilm,
	ior: s.ior,
	siliconMm: s.siliconMm,
	keratoconus: s.keratoconus
});
function useCorneaParams() {
	return useCornea(useShallow(PARAM_SELECTOR));
}
function useOptics() {
	return evaluateOptics(useCorneaParams());
}
var listeners = /* @__PURE__ */ new Set();
function emit() {
	listeners.forEach((fn) => fn());
}
var videoEl = null;
var stream = null;
var objectUrl = null;
var stillEl = null;
var status = "idle";
var kind = null;
var error = null;
var facing = "environment";
function isEmbeddedFrame() {
	if (typeof window === "undefined") return false;
	try {
		return window.self !== window.top;
	} catch {
		return true;
	}
}
function ensureVideo() {
	if (!videoEl) {
		videoEl = document.createElement("video");
		videoEl.muted = true;
		videoEl.autoplay = true;
		videoEl.playsInline = true;
		videoEl.setAttribute("playsinline", "");
		videoEl.setAttribute("webkit-playsinline", "");
		videoEl.setAttribute("muted", "");
	}
	return videoEl;
}
function clearMedia() {
	stream?.getTracks().forEach((t) => t.stop());
	stream = null;
	if (videoEl) {
		videoEl.pause();
		videoEl.srcObject = null;
		videoEl.removeAttribute("src");
		videoEl.load();
	}
	if (objectUrl) {
		URL.revokeObjectURL(objectUrl);
		objectUrl = null;
	}
	stillEl = null;
}
function messageFor(err) {
	const name = err instanceof DOMException ? err.name : "";
	if (name === "NotFoundError" || name === "OverconstrainedError") return {
		status: "missing",
		text: "No camera on this device. Take a photo of what you see instead."
	};
	if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") return {
		status: "denied",
		text: "This window cannot keep a live camera. Take a photo of the room in front of you — silicon will look at that."
	};
	if (name === "NotSupportedError" || name === "TypeError") return {
		status: "denied",
		text: "Live camera is blocked in this preview. Take a photo of what you see."
	};
	return {
		status: "denied",
		text: "Could not open a live camera. Take a photo of what you see instead."
	};
}
function getLiveSnap() {
	return {
		status,
		kind,
		video: videoEl,
		still: stillEl,
		error,
		embedded: isEmbeddedFrame()
	};
}
function subscribeLive(fn) {
	listeners.add(fn);
	return () => {
		listeners.delete(fn);
	};
}
function useLiveFeed() {
	const [snap, setSnap] = (0, import_react.useState)(getLiveSnap);
	(0, import_react.useEffect)(() => subscribeLive(() => setSnap(getLiveSnap())), []);
	return snap;
}
function waitForVideo(video) {
	if (video.readyState >= 2 && video.videoWidth > 0) return Promise.resolve();
	return new Promise((resolve) => {
		let settled = false;
		const done = () => {
			if (settled) return;
			settled = true;
			video.removeEventListener("loadeddata", done);
			video.removeEventListener("playing", done);
			resolve();
		};
		video.addEventListener("loadeddata", done);
		video.addEventListener("playing", done);
		window.setTimeout(done, 1800);
	});
}
async function attachStream(next, nextKind) {
	clearMedia();
	stream = next;
	kind = nextKind;
	const video = ensureVideo();
	video.srcObject = next;
	try {
		await video.play();
	} catch {}
	await waitForVideo(video);
	status = "live";
	error = null;
	emit();
}
async function startDeviceCamera(nextFacing = facing) {
	if (!navigator.mediaDevices?.getUserMedia) {
		status = "missing";
		kind = null;
		error = "This browser has no camera API. Take a photo of what you see.";
		emit();
		return;
	}
	facing = nextFacing;
	status = "requesting";
	error = null;
	emit();
	try {
		let next;
		try {
			next = await navigator.mediaDevices.getUserMedia({
				audio: false,
				video: {
					facingMode: { ideal: facing },
					width: { ideal: 1920 },
					height: { ideal: 1080 }
				}
			});
		} catch {
			next = await navigator.mediaDevices.getUserMedia({
				audio: false,
				video: true
			});
		}
		await attachStream(next, "camera");
	} catch (err) {
		clearMedia();
		const mapped = messageFor(err);
		status = mapped.status;
		kind = null;
		error = mapped.text;
		emit();
	}
}
async function flipCamera() {
	await startDeviceCamera(facing === "environment" ? "user" : "environment");
}
async function startScreenFeed() {
	if (!navigator.mediaDevices?.getDisplayMedia) {
		status = "missing";
		kind = null;
		error = "This browser cannot share a screen. Take a photo of what you see.";
		emit();
		return;
	}
	status = "requesting";
	error = null;
	emit();
	try {
		const next = await navigator.mediaDevices.getDisplayMedia({
			video: true,
			audio: false
		});
		next.getVideoTracks().forEach((track) => {
			track.addEventListener("ended", () => stopLiveFeed());
		});
		await attachStream(next, "screen");
	} catch (err) {
		clearMedia();
		const mapped = messageFor(err);
		status = mapped.status;
		kind = null;
		error = mapped.text;
		emit();
	}
}
async function rasterizeStill(img, maxEdge = 1920) {
	const w = img.naturalWidth || img.width;
	const h = img.naturalHeight || img.height;
	const scale = Math.min(1, maxEdge / Math.max(w, h, 1));
	const c = document.createElement("canvas");
	c.width = Math.max(2, Math.round(w * scale));
	c.height = Math.max(2, Math.round(h * scale));
	const ctx = c.getContext("2d", { alpha: false });
	if (!ctx) throw new Error("canvas");
	ctx.drawImage(img, 0, 0, c.width, c.height);
	return c;
}
function guessType(name) {
	const lower = name.toLowerCase();
	if (lower.endsWith(".png")) return "image/png";
	if (lower.endsWith(".webp")) return "image/webp";
	if (lower.endsWith(".gif")) return "image/gif";
	if (lower.endsWith(".mp4") || lower.endsWith(".webm") || lower.endsWith(".mov")) return "video/mp4";
	if (lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".heic") || lower.endsWith(".heif")) return "image/jpeg";
	return "image/jpeg";
}
async function attachLocalFile(file) {
	const type = file.type || guessType(file.name);
	if (!type.startsWith("image/") && !type.startsWith("video/")) {
		status = "denied";
		kind = null;
		error = "That file is not a photo or video.";
		emit();
		return;
	}
	const stable = new File([file], file.name || "sight", {
		type,
		lastModified: file.lastModified
	});
	clearMedia();
	status = "requesting";
	kind = "file";
	error = null;
	emit();
	const url = URL.createObjectURL(stable);
	objectUrl = url;
	if (type.startsWith("video/")) {
		const video = ensureVideo();
		video.srcObject = null;
		video.src = url;
		try {
			await video.play();
		} catch {}
		await waitForVideo(video);
		status = "live";
		emit();
		return;
	}
	const img = new Image();
	try {
		await new Promise((resolve, reject) => {
			img.onload = () => resolve();
			img.onerror = () => reject(/* @__PURE__ */ new Error("image"));
			img.src = url;
		});
		stillEl = await rasterizeStill(img);
	} catch {
		status = "denied";
		kind = null;
		error = "Could not read that photo. Try another still of what you see.";
		emit();
		return;
	}
	status = "live";
	error = null;
	emit();
}
function onSightFileInput(event) {
	const input = event.currentTarget;
	const file = input.files?.[0];
	if (!file) return;
	attachLocalFile(file).finally(() => {
		input.value = "";
	});
}
function stopLiveFeed() {
	clearMedia();
	status = "idle";
	kind = null;
	error = null;
	emit();
}
function liveSourceReady(snap) {
	if (snap.still) {
		if (snap.still instanceof HTMLCanvasElement && snap.still.width > 0) return snap.still;
		if (snap.still instanceof HTMLImageElement && snap.still.complete && snap.still.naturalWidth > 0) return snap.still;
	}
	if (snap.status === "live" && snap.video && snap.video.readyState >= 2 && snap.video.videoWidth > 0) return snap.video;
	return null;
}
function cn(...inputs) {
	return twMerge(clsx(inputs));
}
var buttonVariants = cva("inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-[opacity,transform,background-color,color,box-shadow] duration-[var(--motion-quick)] ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:pointer-events-none disabled:opacity-40 active:not-disabled:scale-[0.96] [&_svg]:size-4 [&_svg]:shrink-0", {
	variants: {
		variant: {
			primary: "bg-accent text-accent-fg hover:opacity-90",
			secondary: "bg-surface text-fg shadow-[var(--shadow-border)] hover:shadow-[var(--shadow-border-hover)]",
			ghost: "bg-transparent text-muted hover:text-fg hover:bg-fg/5",
			outline: "bg-transparent text-fg shadow-[var(--shadow-border)] hover:bg-fg/5"
		},
		size: {
			sm: "h-9 rounded-md px-3 text-sm",
			md: "h-11 rounded-lg px-4 text-sm",
			lg: "h-12 rounded-lg px-5 text-base",
			icon: "size-11 rounded-lg"
		}
	},
	defaultVariants: {
		variant: "primary",
		size: "md"
	}
});
var Button = (0, import_react.forwardRef)(({ className, variant, size, ...props }, ref) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
	ref,
	className: cn(buttonVariants({
		variant,
		size
	}), className),
	...props
}));
Button.displayName = "Button";
function Slider({ className, ...props }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Slider$1, {
		className: cn("relative flex h-11 w-full touch-none items-center select-none", className),
		...props,
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SliderTrack, {
			className: "relative h-px w-full grow overflow-hidden rounded-full bg-fg/15",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SliderRange, { className: "absolute h-full bg-accent" })
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SliderThumb, { className: "block size-3.5 rounded-full bg-accent shadow-[0_0_0_4px_var(--color-bg),0_0_0_5px_color-mix(in_oklab,var(--color-fg)_22%,transparent)] focus-visible:outline-none focus-visible:shadow-[0_0_0_4px_var(--color-bg),0_0_0_6px_color-mix(in_oklab,var(--color-accent)_55%,transparent)]" })]
	});
}
function Field({ label, value, children }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
		className: "block",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
			className: "mb-1 flex items-baseline justify-between gap-3",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
				className: "text-xs font-medium text-muted",
				children: label
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
				className: "font-mono text-xs tabular text-fg",
				children: value
			})]
		}), children]
	});
}
function Toggle({ on, onClick, children }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
		type: "button",
		onClick,
		className: cn("inline-flex h-11 items-center justify-center rounded-md px-3 text-sm font-medium transition-[background-color,color,opacity] duration-[var(--motion-quick)] ease-[var(--ease-out)]", on ? "bg-accent text-accent-fg" : "text-muted shadow-[var(--shadow-border)] hover:text-fg"),
		children
	});
}
function Controls() {
	const p = useCorneaParams();
	const optics = useOptics();
	const setParam = useCornea((s) => s.setParam);
	const pathology = useCornea((s) => s.pathology);
	const applyPathology = useCornea((s) => s.applyPathology);
	const worldId = useCornea((s) => s.worldId);
	const setWorld = useCornea((s) => s.setWorld);
	const demoWorld = useCornea((s) => s.demoWorld);
	const live = useLiveFeed();
	const compare = useCornea((s) => s.compare);
	const setCompare = useCornea((s) => s.setCompare);
	const showRays = useCornea((s) => s.showRays);
	const setShowRays = useCornea((s) => s.setShowRays);
	const crossSection = useCornea((s) => s.crossSection);
	const setCrossSection = useCornea((s) => s.setCrossSection);
	const mosaic = useCornea((s) => s.mosaic);
	const setMosaic = useCornea((s) => s.setMosaic);
	const selectedLayer = useCornea((s) => s.selectedLayer);
	const setSelectedLayer = useCornea((s) => s.setSelectedLayer);
	const photoRef = (0, import_react.useRef)(null);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.9fr)_minmax(0,0.85fr)]",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				className: "min-w-0",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("header", {
					className: "mb-3 flex items-center justify-between",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "text-xs font-medium tracking-wide text-muted uppercase",
						children: "Optics"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "font-mono text-xs tabular text-fg",
						children: formatDiopter(optics.totalPowerD)
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "grid grid-cols-1 gap-4 sm:grid-cols-2",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
							label: "Anterior radius",
							value: formatMm(p.anteriorRadiusMm),
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Slider, {
								min: 6.2,
								max: 9.2,
								step: .02,
								value: [p.anteriorRadiusMm],
								onValueChange: ([v]) => setParam("anteriorRadiusMm", v)
							})
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
							label: "Posterior radius",
							value: formatMm(p.posteriorRadiusMm),
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Slider, {
								min: 5.4,
								max: 7.6,
								step: .02,
								value: [p.posteriorRadiusMm],
								onValueChange: ([v]) => setParam("posteriorRadiusMm", v)
							})
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
							label: "Central thickness",
							value: `${(p.thicknessMm * 1e3).toFixed(0)} µm`,
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Slider, {
								min: .42,
								max: .78,
								step: .005,
								value: [p.thicknessMm],
								onValueChange: ([v]) => setParam("thicknessMm", v)
							})
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
							label: "Asphericity Q",
							value: p.qAnterior.toFixed(2),
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Slider, {
								min: -1.4,
								max: .6,
								step: .02,
								value: [p.qAnterior],
								onValueChange: ([v]) => setParam("qAnterior", v)
							})
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
							label: "Astigmatism",
							value: formatDiopter(p.astigmatismD),
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Slider, {
								min: -.01,
								max: 5,
								step: .05,
								value: [p.astigmatismD],
								onValueChange: ([v]) => setParam("astigmatismD", v)
							})
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
							label: "Cylinder axis",
							value: `${p.axisDeg.toFixed(0)}°`,
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Slider, {
								min: 0,
								max: 180,
								step: 1,
								value: [p.axisDeg],
								onValueChange: ([v]) => setParam("axisDeg", v)
							})
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
							label: "Pupil",
							value: formatMm(p.pupilMm, 1),
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Slider, {
								min: 2,
								max: 8,
								step: .1,
								value: [p.pupilMm],
								onValueChange: ([v]) => setParam("pupilMm", v)
							})
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
							label: "Silicon plane",
							value: formatMm(p.siliconMm, 1),
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Slider, {
								min: 14,
								max: 40,
								step: .1,
								value: [p.siliconMm],
								onValueChange: ([v]) => setParam("siliconMm", v)
							})
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
							label: "Tear film",
							value: `${Math.round(p.tearFilm * 100)}%`,
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Slider, {
								min: .1,
								max: 1,
								step: .01,
								value: [p.tearFilm],
								onValueChange: ([v]) => setParam("tearFilm", v)
							})
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
							label: "Hydration",
							value: `${Math.round(p.hydration * 100)}%`,
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Slider, {
								min: .62,
								max: .95,
								step: .01,
								value: [p.hydration],
								onValueChange: ([v]) => setParam("hydration", v)
							})
						})
					]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				className: "min-w-0",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "mb-3 text-xs font-medium tracking-wide text-muted uppercase",
						children: "Tissue state"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "flex flex-wrap gap-2",
						children: Object.keys(PATHOLOGY).map((id) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Toggle, {
							on: pathology === id,
							onClick: () => applyPathology(id),
							children: PATHOLOGY[id].label
						}, id))
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-3 text-sm leading-snug text-muted",
						children: PATHOLOGY[pathology].note
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mt-4 flex flex-wrap gap-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Toggle, {
								on: showRays,
								onClick: () => setShowRays(!showRays),
								children: "Rays"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Toggle, {
								on: crossSection,
								onClick: () => setCrossSection(!crossSection),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Layers, { className: "size-3.5" }), "Section"]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Toggle, {
								on: compare,
								onClick: () => setCompare(!compare),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SquareSplitHorizontal, { className: "size-3.5" }), "Split"]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Toggle, {
								on: mosaic,
								onClick: () => setMosaic(!mosaic),
								children: "Mosaic"
							})
						]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				className: "min-w-0",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "mb-3 text-xs font-medium tracking-wide text-muted uppercase",
						children: "Incoming light"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						ref: photoRef,
						type: "file",
						accept: "image/*",
						capture: "environment",
						className: "sr-only",
						onChange: (e) => {
							const file = e.target.files?.[0];
							if (file) attachLocalFile(file);
							e.target.value = "";
						}
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-col gap-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								type: "button",
								variant: live.kind === "file" && live.status === "live" ? "primary" : "secondary",
								className: "w-full",
								disabled: live.status === "requesting",
								onClick: () => photoRef.current?.click(),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Image$1, {}), "Photo of what I see"]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								type: "button",
								variant: live.kind === "camera" && live.status === "live" ? "primary" : "secondary",
								className: "w-full",
								disabled: live.status === "requesting",
								onClick: () => {
									if (live.status === "live" && live.kind === "camera") stopLiveFeed();
									else startDeviceCamera();
								},
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Camera, {}), live.kind === "camera" && live.status === "live" ? "Camera live — your sight" : "Open camera"]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								type: "button",
								variant: live.kind === "screen" && live.status === "live" ? "primary" : "secondary",
								className: "w-full",
								disabled: live.status === "requesting",
								onClick: () => {
									if (live.status === "live" && live.kind === "screen") stopLiveFeed();
									else startScreenFeed();
								},
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Monitor, {}), live.kind === "screen" && live.status === "live" ? "Screen live" : "This screen"]
							})
						]
					}),
					live.error ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-2 text-xs text-muted",
						children: live.error
					}) : null,
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-4 mb-2 text-xs text-subtle",
						children: "Sample light — replace anytime with a photo"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "grid grid-cols-3 gap-2",
						children: WORLDS.map((w) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => {
								stopLiveFeed();
								setWorld(w.id);
							},
							className: cn("group overflow-hidden rounded-md text-left shadow-[var(--shadow-border)] transition-[box-shadow] duration-[var(--motion-quick)]", demoWorld && worldId === w.id && "shadow-[var(--shadow-border-hover)] ring-1 ring-accent/70"),
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("img", {
								src: w.src,
								alt: "",
								className: "aspect-video w-full object-cover outline outline-1 -outline-offset-1 outline-fg/10"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "block px-2 py-1.5 text-xs text-muted group-hover:text-fg",
								children: w.label
							})]
						}, w.id))
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "mt-5 mb-2 text-xs font-medium tracking-wide text-muted uppercase",
						children: "Five layers"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
						className: "space-y-1",
						children: LAYERS.map((layer) => {
							const on = selectedLayer === layer.id;
							return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "button",
								onClick: () => setSelectedLayer(on ? null : layer.id),
								className: cn("flex w-full items-baseline gap-3 rounded-md px-2 py-2 text-left transition-colors duration-[var(--motion-quick)]", on ? "bg-raised text-fg" : "text-muted hover:text-fg"),
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "w-24 shrink-0 text-sm font-medium text-fg",
										children: layer.name
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "font-mono text-xs tabular",
										children: [layer.thicknessUm, " µm"]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "hidden min-w-0 truncate text-xs sm:inline",
										children: layer.role
									})
								]
							}) }, layer.id);
						})
					})
				]
			})
		]
	});
}
var CorneaScene = (0, import_react.lazy)(() => import("./CorneaScene-BTJJpD1R.mjs").then((m) => ({ default: m.CorneaScene })));
var SightView = (0, import_react.lazy)(() => import("./SightView-70llg7j6.mjs").then((m) => ({ default: m.SightView })));
function Readout() {
	const optics = useOptics();
	const siliconMm = useCornea((s) => s.siliconMm);
	const focused = Math.abs(optics.defocusD) < .5;
	const live = useLiveFeed();
	const source = live.status === "live" ? live.kind === "camera" ? "your camera" : live.kind === "screen" ? "this screen" : "your photo" : "open";
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dl", {
		className: "flex flex-wrap justify-end gap-x-5 gap-y-1 font-mono text-xs tabular text-muted",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "hidden sm:block",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
					className: "inline text-subtle",
					children: "In "
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", {
					className: "inline text-fg",
					children: source
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
				className: "inline text-subtle",
				children: "F "
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", {
				className: "inline text-fg",
				children: formatDiopter(optics.totalPowerD)
			})] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "hidden sm:block",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
					className: "inline text-subtle",
					children: "K1 "
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", {
					className: "inline text-fg",
					children: optics.k1.toFixed(2)
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "hidden md:block",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
					className: "inline text-subtle",
					children: "f "
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dd", {
					className: "inline text-fg",
					children: [optics.focalLengthAirMm.toFixed(1), " mm"]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "hidden md:block",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
					className: "inline text-subtle",
					children: "Si "
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dd", {
					className: "inline text-fg",
					children: [siliconMm.toFixed(1), " mm"]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
				className: "inline text-subtle",
				children: "T "
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dd", {
				className: "inline text-fg",
				children: [Math.round(optics.transmission * 100), "%"]
			})] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "hidden sm:block",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", {
					className: cn("inline", focused ? "text-fg" : "text-muted"),
					children: focused ? "in focus" : `${optics.defocusD >= 0 ? "+" : ""}${optics.defocusD.toFixed(2)} D defocus`
				})
			})
		]
	});
}
function PaneFallback() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "flex h-full w-full items-center justify-center bg-bg",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "size-28 rounded-full opacity-80",
			style: {
				background: "radial-gradient(circle at 35% 30%, color-mix(in oklab, var(--color-fg) 35%, transparent), color-mix(in oklab, var(--color-accent) 18%, transparent) 42%, transparent 68%)",
				boxShadow: "inset 0 0 0 1px color-mix(in oklab, var(--color-fg) 12%, transparent)"
			}
		})
	});
}
var GlBoundary = class extends import_react.Component {
	state = { failed: false };
	static getDerivedStateFromError() {
		return { failed: true };
	}
	componentDidCatch(error, info) {
		console.warn("Lucent pane failed", error, info);
	}
	render() {
		return this.state.failed ? this.props.fallback : this.props.children;
	}
};
function LucentApp() {
	const selectedLayer = useCornea((s) => s.selectedLayer);
	const layer = LAYERS.find((l) => l.id === selectedLayer);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "fixed inset-0 flex flex-col overflow-hidden bg-bg text-fg",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("header", {
			className: "flex shrink-0 items-center justify-between gap-4 px-4 py-3 sm:px-6",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-baseline gap-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "font-display text-xl italic text-fg",
					children: "Lucent"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "hidden text-xs tracking-caps text-muted uppercase sm:inline",
					children: "synthetic cornea"
				})]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Readout, {})]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(280px,1.25fr)_minmax(200px,0.85fr)_minmax(160px,0.42fr)] lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:grid-rows-[minmax(0,1fr)_minmax(210px,34%)]",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "relative min-h-[220px] overflow-hidden lg:order-1",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "absolute inset-0",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(GlBoundary, {
							fallback: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PaneFallback, {}),
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_react.Suspense, {
								fallback: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PaneFallback, {}),
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SightView, {})
							})
						})
					}), layer ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "pointer-events-none absolute bottom-3 left-3 max-w-xs rounded-md bg-bg/70 px-3 py-2 text-xs leading-relaxed text-fg lg:hidden",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "font-medium",
								children: layer.name
							}),
							" — ",
							layer.role
						]
					}) : null]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "relative min-h-[200px] overflow-hidden lg:order-2",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "absolute inset-0",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(GlBoundary, {
								fallback: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PaneFallback, {}),
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_react.Suspense, {
									fallback: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PaneFallback, {}),
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CorneaScene, {})
								})
							})
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "pointer-events-none absolute inset-x-0 top-0 flex justify-between p-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "rounded-md bg-bg/50 px-2 py-1 font-mono text-xs text-muted",
								children: "ORGAN"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "rounded-md bg-bg/50 px-2 py-1 font-mono text-xs text-muted",
								children: "drag to orbit"
							})]
						}),
						layer ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "pointer-events-none absolute bottom-3 left-3 hidden max-w-xs rounded-md bg-bg/70 px-3 py-2 text-xs leading-relaxed text-fg lg:block",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "font-medium",
									children: layer.name
								}),
								" — ",
								layer.role
							]
						}) : null
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("section", {
					className: "min-h-0 overflow-y-auto border-t border-border bg-surface px-4 py-4 pb-24 sm:px-6 lg:order-3 lg:col-span-2",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Controls, {})
				})
			]
		})]
	});
}
var routes_exports = /* @__PURE__ */ __exportAll({ component: () => Home });
function Home() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LucentApp, {});
}
//#endregion
export { onSightFileInput as a, useLiveFeed as c, useOptics as d, WORLDS as f, liveSourceReady as i, useCornea as l, traceMeridianRays as m, Button as n, startDeviceCamera as o, asphericSag as p, flipCamera as r, stopLiveFeed as s, routes_exports as t, useCorneaParams as u };
