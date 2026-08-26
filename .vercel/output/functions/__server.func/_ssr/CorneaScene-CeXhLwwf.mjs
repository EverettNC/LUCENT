import { i as __toESM } from "../_runtime.mjs";
import { C as Texture, E as VideoTexture, S as SphereGeometry, T as Vector2, _ as Path, a as useThree, b as Shape, c as PMREMGenerator, d as Color, f as HemisphereLight, g as MeshBasicMaterial, h as Mesh, i as useFrame, l as BufferAttribute, m as LinearFilter, n as Line, p as LatheGeometry, r as Canvas, t as OrbitControls, v as SRGBColorSpace, w as TextureLoader, x as ShapeGeometry, y as Scene } from "../_libs/@react-three/drei+[...].mjs";
import { n as makeSiliconTexture, r as makeTableTexture } from "./textures-BRYJucs1.mjs";
import { a as require_jsx_runtime, o as require_react } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { _ as traceMeridianRays, c as liveSourceReady, d as useLiveFeed, f as useCornea, g as asphericSag, h as WORLDS, m as useOptics, p as useCorneaParams } from "./routes-CI_IKDqB.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/CorneaScene-CeXhLwwf.js
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
function corneaProfile(p) {
	const pts = [];
	const rMax = p.diameterMm / 2;
	const rPost = rMax * .97;
	const steps = 56;
	for (let i = 0; i <= steps; i++) {
		const r = i / steps * rMax;
		pts.push(new Vector2(r, asphericSag(r, p.anteriorRadiusMm, p.qAnterior)));
	}
	const zA = asphericSag(rMax, p.anteriorRadiusMm, p.qAnterior);
	const zP = p.thicknessMm + asphericSag(rPost, p.posteriorRadiusMm, p.qPosterior);
	pts.push(new Vector2(rMax + .14, (zA + zP) * .5));
	for (let i = steps; i >= 0; i--) {
		const r = i / steps * rPost;
		pts.push(new Vector2(r, p.thicknessMm + asphericSag(r, p.posteriorRadiusMm, p.qPosterior)));
	}
	return pts;
}
function buildCorneaGeometry(p, cutaway) {
	const pts = corneaProfile(p);
	const phiLength = cutaway ? Math.PI * 1.28 : Math.PI * 2;
	const geo = new LatheGeometry(pts, cutaway ? 72 : 96, cutaway ? -.42 : 0, phiLength);
	geo.rotateX(Math.PI / 2);
	applyKeratoconus(geo, p.keratoconus);
	geo.computeVertexNormals();
	return geo;
}
function buildCutFace(p) {
	const rMax = p.diameterMm / 2;
	const rPost = rMax * .97;
	const steps = 48;
	const shape = new Shape();
	const zA0 = asphericSag(rMax, p.anteriorRadiusMm, p.qAnterior);
	shape.moveTo(zA0, -rMax);
	for (let i = -47; i <= steps; i++) {
		const r = i / steps * rMax;
		shape.lineTo(asphericSag(Math.abs(r), p.anteriorRadiusMm, p.qAnterior), r);
	}
	const zP = p.thicknessMm + asphericSag(rPost, p.posteriorRadiusMm, p.qPosterior);
	shape.lineTo(zP, rPost);
	for (let i = steps; i >= -48; i--) {
		const r = i / steps * rPost;
		const z = p.thicknessMm + asphericSag(Math.abs(r), p.posteriorRadiusMm, p.qPosterior);
		shape.lineTo(z, r);
	}
	shape.closePath();
	const geo = new ShapeGeometry(shape, 8);
	geo.rotateY(-Math.PI / 2);
	applyKeratoconus(geo, p.keratoconus);
	paintLayerColors(geo, p);
	return geo;
}
function applyKeratoconus(geo, amount) {
	if (amount <= 0) return;
	const pos = geo.attributes.position;
	for (let i = 0; i < pos.count; i++) {
		const x = pos.getX(i);
		const y = pos.getY(i);
		const z = pos.getZ(i);
		const dx = x;
		const dy = y + 2.15;
		const d2 = dx * dx + dy * dy;
		const bump = amount * .62 * Math.exp(-d2 / 7.4);
		pos.setZ(i, z + bump);
	}
	pos.needsUpdate = true;
}
function paintLayerColors(geo, p) {
	const pos = geo.attributes.position;
	const colors = new Float32Array(pos.count * 3);
	const t = Math.max(p.thicknessMm, .2);
	const layers = [
		{
			end: 50 / 535,
			c: [
				.86,
				.88,
				.86
			]
		},
		{
			end: 62 / 535,
			c: [
				.78,
				.81,
				.79
			]
		},
		{
			end: 512 / 535,
			c: [
				.91,
				.93,
				.94
			]
		},
		{
			end: 522 / 535,
			c: [
				.72,
				.76,
				.78
			]
		},
		{
			end: 1,
			c: [
				.62,
				.68,
				.66
			]
		}
	];
	for (let i = 0; i < pos.count; i++) {
		const z = pos.getZ(i);
		const r = Math.hypot(pos.getX(i), pos.getY(i));
		const depth = (z - asphericSag(r, p.anteriorRadiusMm, p.qAnterior)) / t;
		let c = layers[layers.length - 1].c;
		for (const layer of layers) if (depth <= layer.end) {
			c = layer.c;
			break;
		}
		colors[i * 3] = c[0];
		colors[i * 3 + 1] = c[1];
		colors[i * 3 + 2] = c[2];
	}
	geo.setAttribute("color", new BufferAttribute(colors, 3));
}
function DarkEnv() {
	const gl = useThree((s) => s.gl);
	const scene = useThree((s) => s.scene);
	(0, import_react.useEffect)(() => {
		const pmrem = new PMREMGenerator(gl);
		const envScene = new Scene();
		envScene.background = new Color("#0c0d10");
		envScene.add(new HemisphereLight("#8b9196", "#09090b", .2));
		const wall = new Mesh(new SphereGeometry(10, 16, 12), new MeshBasicMaterial({
			color: "#15171b",
			side: 1
		}));
		envScene.add(wall);
		let rt = null;
		try {
			rt = pmrem.fromScene(envScene, .03);
			scene.environment = rt.texture;
		} catch {
			scene.environment = null;
		}
		scene.background = new Color("#09090b");
		if ("environmentIntensity" in scene) scene.environmentIntensity = .12;
		wall.geometry.dispose();
		wall.material.dispose();
		return () => {
			rt?.dispose();
			pmrem.dispose();
			scene.environment = null;
		};
	}, [gl, scene]);
	return null;
}
function WorldField() {
	const worldId = useCornea((s) => s.worldId);
	const demoWorld = useCornea((s) => s.demoWorld);
	const live = useLiveFeed();
	const src = WORLDS.find((w) => w.id === worldId)?.src ?? WORLDS[0].src;
	const [tex, setTex] = (0, import_react.useState)(null);
	useFrame(() => {
		if (tex) tex.needsUpdate = true;
	});
	(0, import_react.useEffect)(() => {
		const source = liveSourceReady(live);
		if (source instanceof HTMLVideoElement) {
			const vt = new VideoTexture(source);
			vt.colorSpace = SRGBColorSpace;
			vt.minFilter = LinearFilter;
			vt.magFilter = LinearFilter;
			setTex(vt);
			return () => {
				vt.dispose();
				setTex(null);
			};
		}
		if (source instanceof HTMLImageElement || source instanceof HTMLCanvasElement) {
			const t = new Texture(source);
			t.colorSpace = SRGBColorSpace;
			t.needsUpdate = true;
			t.minFilter = LinearFilter;
			t.magFilter = LinearFilter;
			setTex(t);
			return () => {
				t.dispose();
				setTex(null);
			};
		}
		if (!demoWorld) {
			setTex(null);
			return;
		}
		const loader = new TextureLoader();
		let cancelled = false;
		const texture = loader.load(src, () => {
			if (cancelled) return;
			texture.colorSpace = SRGBColorSpace;
			texture.anisotropy = 8;
			texture.needsUpdate = true;
			setTex(texture);
		});
		return () => {
			cancelled = true;
			texture.dispose();
			setTex(null);
		};
	}, [
		live.status,
		live.kind,
		live.still,
		live.video,
		demoWorld,
		src
	]);
	if (!tex) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
		position: [
			0,
			2.2,
			-26
		],
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("planeGeometry", { args: [42, 24] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshBasicMaterial", { color: "#141518" })]
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
		position: [
			0,
			2.2,
			-26
		],
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("planeGeometry", { args: [42, 24] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshBasicMaterial", {
			map: tex,
			color: "#c4c8ca"
		})]
	});
}
function CorneaOrgan() {
	const p = useCorneaParams();
	const cut = useCornea((s) => s.crossSection);
	const optics = useOptics();
	const geo = (0, import_react.useMemo)(() => buildCorneaGeometry(p, cut), [p, cut]);
	const cutGeo = (0, import_react.useMemo)(() => cut ? buildCutFace(p) : null, [cut, p]);
	(0, import_react.useEffect)(() => () => geo.dispose(), [geo]);
	(0, import_react.useEffect)(() => () => cutGeo?.dispose(), [cutGeo]);
	const roughness = .14 + (1 - p.tearFilm) * .35 + optics.scatter * .28;
	const transmission = Math.min(.78, Math.max(.42, optics.transmission * .8));
	const atten = optics.scatter > .35 ? "#a8ada9" : "#c5cdc8";
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("group", {
		scale: 1.15,
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
			geometry: geo,
			castShadow: true,
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshPhysicalMaterial", {
				color: "#cfd8d4",
				metalness: 0,
				roughness,
				transmission,
				thickness: .9,
				ior: p.ior,
				attenuationColor: atten,
				attenuationDistance: 1.6,
				clearcoat: .2 + p.tearFilm * .35,
				clearcoatRoughness: .12 + (1 - p.tearFilm) * .4,
				transparent: true,
				opacity: 1,
				envMapIntensity: .18,
				sheen: .22,
				sheenRoughness: .5,
				sheenColor: "#c5d0d4"
			})
		}), cutGeo ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("mesh", {
			geometry: cutGeo,
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshStandardMaterial", {
				vertexColors: true,
				roughness: .5,
				metalness: 0,
				side: 2
			})
		}) : null]
	});
}
function Rays() {
	const p = useCorneaParams();
	const show = useCornea((s) => s.showRays);
	const optics = useOptics();
	const heights = (0, import_react.useMemo)(() => {
		const zone = Math.min(p.pupilMm, p.opticalZoneMm) / 2;
		const n = 7;
		const hs = [];
		for (let i = 0; i < n; i++) {
			const t = i / 6;
			hs.push(-zone + t * 2 * zone);
		}
		return hs;
	}, [p.pupilMm, p.opticalZoneMm]);
	const paths = (0, import_react.useMemo)(() => traceMeridianRays(p, heights, -18, p.siliconMm + .2), [p, heights]);
	if (!show) return null;
	const color = Math.abs(optics.defocusD) < .45 ? "#c5d0d4" : "#8b9196";
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("group", { children: [paths.map((ray, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Line, {
		points: ray.points.map(([h, z]) => [
			h,
			0,
			z
		]),
		color,
		lineWidth: 1.2,
		transparent: true,
		opacity: .75
	}, `h-${i}`)), paths.map((ray, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Line, {
		points: ray.points.map(([h, z]) => [
			0,
			h,
			z
		]),
		color,
		lineWidth: .85,
		transparent: true,
		opacity: .22
	}, `v-${i}`))] });
}
function SiliconDie() {
	const z = useCornea((s) => s.siliconMm);
	const tex = (0, import_react.useMemo)(() => makeSiliconTexture(), []);
	(0, import_react.useEffect)(() => () => tex.dispose(), [tex]);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("group", {
		position: [
			0,
			0,
			z
		],
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
			receiveShadow: true,
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("boxGeometry", { args: [
				12.4,
				9.6,
				.28
			] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshStandardMaterial", {
				map: tex,
				roughness: .38,
				metalness: .42,
				color: "#aeb6b2"
			})]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
			position: [
				0,
				0,
				-.28
			],
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("boxGeometry", { args: [
				14,
				11,
				.4
			] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshStandardMaterial", {
				color: "#121214",
				roughness: .8,
				metalness: .06
			})]
		})]
	});
}
function Bench() {
	const tex = (0, import_react.useMemo)(() => makeTableTexture(), []);
	(0, import_react.useEffect)(() => () => tex.dispose(), [tex]);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
		rotation: [
			-Math.PI / 2,
			0,
			0
		],
		position: [
			0,
			-7.2,
			10
		],
		receiveShadow: true,
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("planeGeometry", { args: [70, 70] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshStandardMaterial", {
			map: tex,
			roughness: .95,
			metalness: .03,
			color: "#6e6e72"
		})]
	});
}
function Iris() {
	const pupil = useCornea((s) => s.pupilMm);
	const inner = Math.max(.6, pupil / 2);
	const shape = (0, import_react.useMemo)(() => {
		const s = new Shape();
		s.absarc(0, 0, 5.4, 0, Math.PI * 2, false);
		const hole = new Path();
		hole.absarc(0, 0, inner, 0, Math.PI * 2, true);
		s.holes.push(hole);
		return s;
	}, [inner]);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("mesh", {
		position: [
			0,
			0,
			.7
		],
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("shapeGeometry", { args: [shape, 64] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("meshStandardMaterial", {
			color: "#101114",
			roughness: .92,
			metalness: 0,
			side: 2
		})]
	});
}
function Lights() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ambientLight", { intensity: .08 }),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)("directionalLight", {
			position: [
				-8,
				6,
				-10
			],
			intensity: .22,
			color: "#d5dadd"
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)("spotLight", {
			position: [
				10,
				3.5,
				2
			],
			angle: .12,
			penumbra: .7,
			intensity: 3.2,
			color: "#dfe6e8",
			distance: 32
		}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)("pointLight", {
			position: [
				0,
				2,
				18
			],
			intensity: .6,
			color: "#c5d0d4"
		})
	] });
}
function SceneBody() {
	const worldId = useCornea((s) => s.worldId);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DarkEnv, {}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Lights, {}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(WorldField, {}, worldId),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CorneaOrgan, {}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Iris, {}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Rays, {}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SiliconDie, {}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Bench, {}),
		/* @__PURE__ */ (0, import_jsx_runtime.jsx)(OrbitControls, {
			makeDefault: true,
			enablePan: false,
			minDistance: 8,
			maxDistance: 42,
			target: [
				0,
				.3,
				8
			],
			dampingFactor: .08,
			enableDamping: true
		})
	] });
}
function CorneaScene() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Canvas, {
		className: "absolute inset-0 touch-none",
		style: {
			width: "100%",
			height: "100%",
			display: "block"
		},
		dpr: [1, 1.75],
		gl: {
			antialias: true,
			alpha: false,
			powerPreference: "high-performance"
		},
		camera: {
			position: [
				12.5,
				5.2,
				-8.5
			],
			fov: 30,
			near: .1,
			far: 220
		},
		onCreated: ({ gl }) => {
			gl.toneMapping = 4;
			gl.toneMappingExposure = .58;
			gl.setClearColor("#09090b");
		},
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SceneBody, {})
	});
}
//#endregion
export { CorneaScene };
