"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

type Tone = "dark" | "light";

const PALETTES = {
  dark: {
    dot: "rgba(116, 132, 126,",
    line: "rgba(78, 216, 195,",
    star: "rgba(176, 255, 238,",
  },
  light: {
    dot: "rgba(16, 25, 22,",
    line: "rgba(11, 122, 109,",
    star: "rgba(11, 122, 109,",
  },
} as const;

type StarDef = readonly [number, number, number];
type ConstellationDef = {
  stars: readonly StarDef[];
  edges: readonly (readonly [number, number])[];
};

/** Figures réelles du ciel (coordonnées normalisées + magnitude). */
const CATALOGUE: readonly ConstellationDef[] = [
  {
    // Grande Casserole (Grande Ourse)
    stars: [
      [0.82, 0.22, 0.9],
      [0.64, 0.27, 0.85],
      [0.48, 0.3, 0.9],
      [0.36, 0.36, 0.7],
      [0.37, 0.62, 0.8],
      [0.56, 0.68, 0.8],
      [0.66, 0.48, 0.95],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 3],
    ],
  },
  {
    // Cassiopée (W)
    stars: [
      [0.08, 0.28, 0.9],
      [0.3, 0.62, 0.9],
      [0.5, 0.34, 0.85],
      [0.7, 0.66, 0.95],
      [0.92, 0.3, 0.9],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  },
  {
    // Orion
    stars: [
      [0.22, 0.14, 1.0],
      [0.72, 0.2, 0.85],
      [0.36, 0.48, 0.85],
      [0.5, 0.5, 0.95],
      [0.64, 0.52, 0.85],
      [0.3, 0.86, 0.85],
      [0.74, 0.84, 1.0],
      [0.48, 0.04, 0.6],
    ],
    edges: [
      [0, 7],
      [7, 1],
      [1, 4],
      [4, 3],
      [3, 2],
      [2, 0],
      [2, 5],
      [4, 6],
      [5, 6],
    ],
  },
  {
    // Cygne (croix du Nord)
    stars: [
      [0.5, 0.08, 1.0],
      [0.5, 0.48, 0.9],
      [0.5, 0.9, 0.8],
      [0.14, 0.36, 0.8],
      [0.86, 0.58, 0.8],
      [0.3, 0.26, 0.6],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [3, 1],
      [1, 4],
      [0, 5],
    ],
  },
  {
    // Petite Casserole (Petite Ourse)
    stars: [
      [0.1, 0.16, 0.95],
      [0.28, 0.3, 0.7],
      [0.46, 0.28, 0.75],
      [0.62, 0.42, 0.75],
      [0.76, 0.6, 0.7],
      [0.6, 0.72, 0.7],
      [0.46, 0.58, 0.75],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 3],
    ],
  },
  {
    // Lyre (Véga + parallélogramme)
    stars: [
      [0.24, 0.1, 1.0],
      [0.4, 0.34, 0.7],
      [0.5, 0.18, 0.7],
      [0.56, 0.46, 0.7],
      [0.34, 0.54, 0.72],
      [0.44, 0.72, 0.78],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 0],
      [1, 3],
      [3, 5],
      [5, 4],
      [4, 1],
    ],
  },
  {
    // Lion
    stars: [
      [0.18, 0.74, 1.0],
      [0.24, 0.62, 0.75],
      [0.32, 0.5, 0.9],
      [0.44, 0.48, 0.8],
      [0.52, 0.36, 0.65],
      [0.42, 0.26, 0.72],
      [0.62, 0.32, 0.75],
      [0.9, 0.42, 0.9],
      [0.62, 0.7, 0.7],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [3, 6],
      [6, 7],
      [2, 8],
      [8, 7],
    ],
  },
  {
    // Taureau
    stars: [
      [0.44, 0.56, 1.0],
      [0.34, 0.44, 0.75],
      [0.52, 0.42, 0.75],
      [0.3, 0.72, 0.72],
      [0.58, 0.64, 0.72],
      [0.12, 0.14, 0.9],
      [0.82, 0.12, 0.85],
    ],
    edges: [
      [1, 0],
      [0, 2],
      [1, 5],
      [2, 6],
      [0, 3],
      [0, 4],
    ],
  },
  {
    // Gémeaux
    stars: [
      [0.44, 0.14, 0.9],
      [0.6, 0.18, 1.0],
      [0.4, 0.34, 0.68],
      [0.62, 0.4, 0.72],
      [0.36, 0.54, 0.76],
      [0.64, 0.6, 0.68],
      [0.3, 0.74, 0.72],
      [0.7, 0.78, 0.75],
      [0.34, 0.88, 0.75],
    ],
    edges: [
      [0, 2],
      [2, 4],
      [4, 6],
      [6, 8],
      [1, 3],
      [3, 5],
      [5, 7],
      [2, 3],
      [4, 5],
    ],
  },
  {
    // Dauphin
    stars: [
      [0.28, 0.44, 0.8],
      [0.4, 0.3, 0.8],
      [0.54, 0.34, 0.85],
      [0.46, 0.56, 0.8],
      [0.34, 0.58, 0.72],
      [0.12, 0.74, 0.7],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 0],
      [0, 5],
    ],
  },
  {
    // Couronne boréale
    stars: [
      [0.1, 0.6, 0.75],
      [0.2, 0.44, 0.78],
      [0.34, 0.32, 0.8],
      [0.5, 0.28, 0.95],
      [0.66, 0.32, 0.8],
      [0.8, 0.44, 0.78],
      [0.9, 0.6, 0.75],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
    ],
  },
  {
    // Croix du Sud
    stars: [
      [0.5, 0.1, 0.95],
      [0.5, 0.86, 0.95],
      [0.16, 0.48, 0.85],
      [0.84, 0.5, 0.85],
      [0.58, 0.6, 0.65],
    ],
    edges: [
      [0, 1],
      [2, 3],
    ],
  },
  {
    // Pégase (Grand Carré + encolure)
    stars: [
      [0.14, 0.22, 0.9],
      [0.78, 0.16, 0.85],
      [0.84, 0.7, 0.8],
      [0.24, 0.74, 0.85],
      [0.6, 0.42, 0.7],
      [0.46, 0.58, 0.65],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [3, 5],
      [5, 4],
      [4, 1],
    ],
  },
  {
    // Andromède (chaîne)
    stars: [
      [0.08, 0.26, 0.9],
      [0.3, 0.42, 0.78],
      [0.5, 0.36, 0.82],
      [0.7, 0.54, 0.8],
      [0.9, 0.4, 0.95],
      [0.38, 0.66, 0.65],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [2, 5],
    ],
  },
  {
    // Persée
    stars: [
      [0.2, 0.18, 0.85],
      [0.36, 0.34, 0.8],
      [0.5, 0.5, 1.0],
      [0.32, 0.62, 0.7],
      [0.62, 0.7, 0.85],
      [0.8, 0.84, 0.7],
      [0.14, 0.8, 0.7],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [2, 4],
      [4, 5],
      [3, 6],
    ],
  },
  {
    // Hercule (clé de voûte + membres)
    stars: [
      [0.34, 0.28, 0.85],
      [0.52, 0.24, 0.8],
      [0.6, 0.44, 0.8],
      [0.42, 0.48, 0.78],
      [0.12, 0.2, 0.75],
      [0.2, 0.66, 0.78],
      [0.78, 0.16, 0.75],
      [0.88, 0.6, 0.8],
      [0.6, 0.84, 0.72],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [0, 4],
      [3, 5],
      [2, 6],
      [2, 7],
      [3, 8],
    ],
  },
  {
    // Bouvier (cerf-volant)
    stars: [
      [0.5, 0.08, 1.0],
      [0.32, 0.36, 0.8],
      [0.68, 0.38, 0.85],
      [0.42, 0.66, 0.8],
      [0.6, 0.7, 0.75],
      [0.24, 0.86, 0.7],
      [0.78, 0.88, 0.7],
    ],
    edges: [
      [0, 1],
      [0, 2],
      [1, 2],
      [1, 3],
      [2, 4],
      [3, 4],
      [3, 5],
      [4, 6],
    ],
  },
  {
    // Vierge (Y)
    stars: [
      [0.5, 0.14, 0.85],
      [0.34, 0.36, 0.8],
      [0.72, 0.34, 0.95],
      [0.5, 0.58, 0.8],
      [0.26, 0.82, 0.78],
      [0.74, 0.84, 0.75],
      [0.88, 0.5, 0.7],
    ],
    edges: [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3],
      [3, 4],
      [3, 5],
      [2, 6],
    ],
  },
  {
    // Scorpion (cœur d'Antarès + queue)
    stars: [
      [0.1, 0.2, 0.85],
      [0.22, 0.32, 0.8],
      [0.3, 0.46, 0.95],
      [0.38, 0.56, 0.8],
      [0.46, 0.68, 0.8],
      [0.54, 0.8, 0.85],
      [0.66, 0.88, 0.8],
      [0.78, 0.84, 0.78],
      [0.86, 0.72, 0.78],
      [0.84, 0.58, 0.75],
      [0.74, 0.5, 0.7],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 8],
      [8, 9],
      [9, 10],
    ],
  },
  {
    // Sagittaire (théière)
    stars: [
      [0.18, 0.24, 0.8],
      [0.42, 0.2, 0.85],
      [0.66, 0.26, 0.8],
      [0.72, 0.46, 0.8],
      [0.5, 0.44, 0.85],
      [0.34, 0.5, 0.7],
      [0.24, 0.66, 0.8],
      [0.5, 0.68, 0.75],
      [0.76, 0.68, 0.85],
      [0.28, 0.84, 0.7],
      [0.72, 0.86, 0.75],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 0],
      [5, 6],
      [6, 7],
      [7, 8],
      [3, 8],
      [6, 9],
      [7, 10],
      [8, 10],
    ],
  },
  {
    // Verseau (zigzag)
    stars: [
      [0.1, 0.3, 0.8],
      [0.26, 0.42, 0.75],
      [0.42, 0.34, 0.8],
      [0.58, 0.48, 0.85],
      [0.72, 0.42, 0.8],
      [0.86, 0.58, 0.75],
      [0.3, 0.68, 0.7],
      [0.5, 0.72, 0.75],
      [0.66, 0.86, 0.7],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [1, 6],
      [6, 7],
      [7, 8],
    ],
  },
  {
    // Poissons (anneau + V)
    stars: [
      [0.14, 0.2, 0.75],
      [0.34, 0.28, 0.75],
      [0.56, 0.34, 0.8],
      [0.78, 0.4, 0.85],
      [0.88, 0.22, 0.75],
      [0.82, 0.64, 0.8],
      [0.62, 0.8, 0.75],
      [0.42, 0.72, 0.8],
      [0.28, 0.86, 0.7],
      [0.5, 0.54, 0.7],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [3, 9],
      [9, 5],
      [5, 6],
      [6, 7],
      [7, 8],
    ],
  },
  {
    // Bélier
    stars: [
      [0.2, 0.68, 0.85],
      [0.36, 0.5, 0.8],
      [0.58, 0.36, 0.9],
      [0.82, 0.3, 0.8],
      [0.86, 0.52, 0.7],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [2, 4],
    ],
  },
  {
    // Cocher (pentagone)
    stars: [
      [0.3, 0.12, 0.95],
      [0.7, 0.18, 0.8],
      [0.82, 0.5, 0.75],
      [0.56, 0.7, 0.8],
      [0.26, 0.54, 0.85],
      [0.46, 0.34, 0.7],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 0],
      [4, 5],
      [5, 1],
    ],
  },
  {
    // Aigle
    stars: [
      [0.5, 0.14, 0.95],
      [0.34, 0.4, 0.8],
      [0.68, 0.38, 0.85],
      [0.5, 0.52, 0.85],
      [0.48, 0.74, 0.8],
      [0.36, 0.88, 0.75],
      [0.62, 0.88, 0.75],
    ],
    edges: [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3],
      [3, 4],
      [4, 5],
      [4, 6],
    ],
  },
  {
    // Petit Chien
    stars: [
      [0.24, 0.38, 0.95],
      [0.7, 0.56, 0.8],
      [0.56, 0.72, 0.65],
    ],
    edges: [
      [0, 1],
      [1, 2],
    ],
  },
  {
    // Grand Chien (Sirius)
    stars: [
      [0.4, 0.22, 1.0],
      [0.34, 0.42, 0.8],
      [0.58, 0.4, 0.78],
      [0.62, 0.6, 0.75],
      [0.66, 0.8, 0.85],
      [0.26, 0.76, 0.7],
      [0.46, 0.56, 0.7],
    ],
    edges: [
      [0, 1],
      [0, 2],
      [1, 2],
      [2, 3],
      [3, 4],
      [1, 6],
      [6, 5],
    ],
  },
  {
    // Lièvre
    stars: [
      [0.32, 0.22, 0.8],
      [0.46, 0.26, 0.78],
      [0.56, 0.44, 0.8],
      [0.44, 0.6, 0.8],
      [0.28, 0.62, 0.75],
      [0.42, 0.82, 0.78],
      [0.62, 0.78, 0.7],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 0],
      [3, 6],
      [6, 5],
    ],
  },
  {
    // Dragon (sinueux)
    stars: [
      [0.18, 0.18, 0.8],
      [0.38, 0.12, 0.8],
      [0.58, 0.2, 0.85],
      [0.72, 0.34, 0.8],
      [0.62, 0.5, 0.95],
      [0.44, 0.56, 0.78],
      [0.3, 0.68, 0.75],
      [0.46, 0.8, 0.8],
      [0.66, 0.84, 0.75],
      [0.82, 0.72, 0.7],
      [0.26, 0.36, 0.7],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 8],
      [8, 9],
      [0, 10],
      [10, 6],
    ],
  },
  {
    // Céphée (maison)
    stars: [
      [0.5, 0.1, 0.85],
      [0.22, 0.36, 0.78],
      [0.78, 0.38, 0.8],
      [0.36, 0.72, 0.78],
      [0.66, 0.74, 0.75],
      [0.5, 0.56, 0.7],
    ],
    edges: [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 4],
      [3, 4],
      [1, 5],
      [5, 2],
    ],
  },
  {
    // Éridan (rivière)
    stars: [
      [0.86, 0.1, 0.9],
      [0.74, 0.26, 0.8],
      [0.64, 0.4, 0.78],
      [0.5, 0.46, 0.8],
      [0.38, 0.62, 0.75],
      [0.26, 0.7, 0.78],
      [0.14, 0.86, 0.85],
      [0.48, 0.78, 0.7],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [4, 7],
    ],
  },
  {
    // Triangle
    stars: [
      [0.5, 0.14, 0.82],
      [0.18, 0.8, 0.78],
      [0.82, 0.78, 0.8],
      [0.44, 0.62, 0.7],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 0],
      [0, 3],
      [3, 1],
      [3, 2],
    ],
  },
  {
    // Flèche
    stars: [
      [0.5, 0.1, 0.8],
      [0.5, 0.48, 0.78],
      [0.2, 0.4, 0.72],
      [0.8, 0.42, 0.72],
      [0.5, 0.82, 0.78],
    ],
    edges: [
      [0, 1],
      [1, 4],
      [2, 1],
      [1, 3],
    ],
  },
  {
    // Colombe
    stars: [
      [0.26, 0.24, 0.8],
      [0.46, 0.3, 0.78],
      [0.6, 0.44, 0.75],
      [0.5, 0.62, 0.8],
      [0.36, 0.72, 0.75],
      [0.66, 0.76, 0.72],
      [0.2, 0.5, 0.7],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 0],
      [3, 5],
      [1, 6],
    ],
  },
  {
    // Phénix
    stars: [
      [0.3, 0.2, 0.8],
      [0.46, 0.32, 0.8],
      [0.62, 0.42, 0.85],
      [0.74, 0.62, 0.8],
      [0.52, 0.7, 0.78],
      [0.32, 0.78, 0.72],
      [0.2, 0.58, 0.7],
      [0.5, 0.52, 0.72],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 0],
      [1, 7],
      [7, 2],
      [7, 4],
    ],
  },
];

const GRID_STEP = 10;
const GRID_ORIGIN = 4;
/* Fenêtre de planification en temps absolu : l'écran de démarrage et le
   login partagent la même graine et la même horloge, donc le même ciel. */
const ERA_MS = 60000;

const SALT_WAVE = 0x1b873593;
const SALT_ERA = 0xc2b2ae35;
const SALT_SPARKLE = 0x68e31da4;

type PlacedStar = {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  minA: number;
  maxA: number;
  delay: number;
  fadeIn: number;
};

type PlacedEdge = {
  a: number;
  b: number;
  delay: number;
  dur: number;
};

type PlacedConstellation = {
  stars: PlacedStar[];
  edges: PlacedEdge[];
  linePhase: number;
  lineSpeed: number;
  lineBase: number;
};

type ScheduledWave = {
  start: number;
  appear: number;
  hold: number;
  fade: number;
  groups: PlacedConstellation[];
};

type Sparkle = {
  x: number;
  y: number;
  start: number;
  life: number;
  r: number;
  a: number;
  phase: number;
  speed: number;
};

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mixSeed(seed: number, index: number, salt: number) {
  return (seed ^ Math.imul(index + 1, 0x9e3779b1) ^ salt) >>> 0;
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function snapToGrid(v: number) {
  return GRID_ORIGIN + Math.round((v - GRID_ORIGIN) / GRID_STEP) * GRID_STEP;
}

function dotMask(x: number, y: number, width: number, height: number) {
  const nx = (x - width * 0.5) / (width * 1.2);
  const ny = (y - height * 0.4) / (height * 0.9);
  const rr = Math.sqrt(nx * nx + ny * ny);
  if (rr <= 0.3) return 1;
  if (rr >= 0.78) return 0;
  return 1 - (rr - 0.3) / 0.48;
}

function buildGroups(
  rnd: () => number,
  width: number,
  height: number,
  drawSpan: number,
): PlacedConstellation[] {
  const minDim = Math.min(width, height);
  const roll = rnd();
  const count = roll < 0.4 ? 1 : roll < 0.78 ? 2 : 3;

  const order = CATALOGUE.map((_, index) => index);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = order[i]!;
    order[i] = order[j]!;
    order[j] = tmp;
  }

  const placed: PlacedConstellation[] = [];
  const centers: { x: number; y: number; s: number }[] = [];

  for (let k = 0; k < count; k += 1) {
    const def = CATALOGUE[order[k]!]!;
    const s = minDim * (0.13 + rnd() * 0.1);
    const angle = (rnd() - 0.5) * 0.7;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const mirror = rnd() < 0.4 ? -1 : 1;

    let cx = width * 0.5;
    let cy = height * 0.5;
    for (let attempt = 0; attempt < 14; attempt += 1) {
      cx = width * (0.14 + rnd() * 0.72);
      cy = height * (0.14 + rnd() * 0.68);
      const away = centers.every(
        (c) => Math.hypot(c.x - cx, c.y - cy) > (c.s + s) * 0.62,
      );
      const offCenter =
        Math.abs(cx - width * 0.5) > width * 0.2 ||
        Math.abs(cy - height * 0.5) > height * 0.12;
      if (away && offCenter) break;
    }
    centers.push({ x: cx, y: cy, s });

    const sizeK = Math.min(1.4, Math.max(0.85, s / 140));
    const stars: PlacedStar[] = def.stars.map(([nx, ny, brightness]) => {
      const lx = (nx - 0.5) * s * mirror;
      const ly = (ny - 0.5) * s;
      const rx = cx + lx * cos - ly * sin;
      const ry = cy + lx * sin + ly * cos;
      const x = Math.min(width - 14, Math.max(14, snapToGrid(rx)));
      const y = Math.min(height - 14, Math.max(14, snapToGrid(ry)));
      return {
        x,
        y,
        r: (0.68 + brightness * 1.12) * sizeK,
        phase: rnd() * Math.PI * 2,
        speed: (Math.PI * 2) / (2.2 + rnd() * 3.2),
        minA: 0.06 + rnd() * 0.08,
        maxA: 0.62 + brightness * 0.36,
        delay: 0,
        fadeIn: 420 + rnd() * 420,
      };
    });

    const edgeCount = def.edges.length;
    const edges: PlacedEdge[] = def.edges.map(([a, b], i) => ({
      a,
      b,
      delay:
        drawSpan * 0.55 * (edgeCount > 1 ? i / (edgeCount - 1) : 0) +
        rnd() * 90,
      dur: drawSpan * 0.36 + rnd() * 160,
    }));

    stars.forEach((star, idx) => {
      let minDelay = Infinity;
      for (const edge of edges) {
        if (edge.a === idx || edge.b === idx) {
          minDelay = Math.min(minDelay, edge.delay);
        }
      }
      star.delay = Number.isFinite(minDelay)
        ? Math.max(0, minDelay - 60)
        : rnd() * drawSpan * 0.3;
    });

    placed.push({
      stars,
      edges,
      linePhase: rnd() * Math.PI * 2,
      lineSpeed: (Math.PI * 2) / (4.5 + rnd() * 4),
      lineBase: 0.16 + rnd() * 0.08,
    });
  }

  return placed;
}

function buildEraSchedule(
  width: number,
  height: number,
  eraIndex: number,
  seed: number,
): ScheduledWave[] {
  const rnd = mulberry32(mixSeed(seed, eraIndex, SALT_ERA));
  const waves: ScheduledWave[] = [];
  let cursor = 200 + rnd() * 1800;
  let index = 0;
  while (waves.length < 10) {
    const appear = 1000 + rnd() * 900;
    const hold = 2600 + rnd() * 3400;
    const fade = 1000 + rnd() * 900;
    const total = appear + hold + fade;
    if (cursor + total > ERA_MS - 200) break;
    const waveRnd = mulberry32(
      mixSeed(seed, eraIndex * 131 + index, SALT_WAVE),
    );
    const drawSpan = Math.max(800, appear * 0.8);
    waves.push({
      start: cursor,
      appear,
      hold,
      fade,
      groups: buildGroups(waveRnd, width, height, drawSpan),
    });
    cursor += total + 800 + rnd() * 2800;
    index += 1;
  }
  return waves;
}

function buildSparkles(
  width: number,
  height: number,
  eraIndex: number,
  seed: number,
): Sparkle[] {
  const rnd = mulberry32(mixSeed(seed, eraIndex, SALT_SPARKLE));
  const cols = Math.max(1, Math.floor((width - 24) / GRID_STEP));
  const rows = Math.max(1, Math.floor((height - 24) / GRID_STEP));
  const count = Math.min(
    140,
    Math.max(26, Math.round((width * height) / 16000)),
  );
  const list: Sparkle[] = [];
  for (let i = 0; i < count; i += 1) {
    const gx = 14 + Math.floor(rnd() * cols) * GRID_STEP;
    const gy = 14 + Math.floor(rnd() * rows) * GRID_STEP;
    const x = snapToGrid(gx);
    const y = snapToGrid(gy);
    const life = 1200 + rnd() * 2600;
    const start = rnd() * Math.max(1, ERA_MS - life);
    const r = 1 + rnd() * 1.6;
    const a = 0.55 + rnd() * 0.4;
    const phase = rnd() * Math.PI * 2;
    const speed = 2.2 + rnd() * 2.6;
    if (x < 12 || y < 12 || x > width - 12 || y > height - 12) continue;
    if (dotMask(x, y, width, height) < 0.16) continue;
    list.push({ x, y, start, life, r, a, phase, speed });
  }
  return list;
}

function waveEnvelope(pos: number, wave: ScheduledWave) {
  if (pos < 0) return 0;
  if (pos < wave.appear) return smoothstep(0, wave.appear, pos);
  if (pos < wave.appear + wave.hold) return 1;
  if (pos < wave.appear + wave.hold + wave.fade) {
    return 1 - smoothstep(0, wave.fade, pos - wave.appear - wave.hold);
  }
  return 0;
}

/**
 * Écran d'animation de marque (volet 70 %) :
 *  - grille de points déformée par une sphère transparente plus discrète ;
 *  - constellations réelles tirées au hasard (1 à 3 par vague, rotation,
 *    miroir, position et chronologie aléatoires), dont les traits se
 *    dessinent progressivement d'étoile en étoile sur les points de la grille ;
 *  - étoiles scintillantes éphémères sur la grille, en fondu.
 */
export function ConstellationField({
  tone = "dark",
  seed,
  instant = false,
  grid = true,
  className,
}: {
  tone?: Tone;
  seed?: number;
  instant?: boolean;
  grid?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const palette = PALETTES[tone];
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const baseSeed = seed ?? Math.floor(Math.random() * 0xffffffff);
    const FRAME_MS = 33;

    const sphereRnd = mulberry32(mixSeed(baseSeed, 0, 0x3c6ef372));
    const p1 = sphereRnd() * Math.PI * 2;
    const p2 = sphereRnd() * Math.PI * 2;
    const p3 = sphereRnd() * Math.PI * 2;

    let width = 1;
    let height = 1;
    let frame = 0;
    let timer: number | undefined;
    let lastPaint = -Infinity;
    let running = false;

    let cx = 1;
    let cy = 1;
    let hasCenter = false;
    let vx = 0;
    let vy = 0;
    let energy = 0;
    let dirX = 1;
    let dirY = 0;
    let pointerActive = false;
    let pointerX = 0;
    let pointerY = 0;
    let lastPhysics = 0;

    let eraKey = -1;
    let eraWaves: ScheduledWave[] = [];
    let sparkleEraKey = -1;
    let sparkles: Sparkle[] = [];
    let staticGroups: PlacedConstellation[] | null = null;

    const updateSphere = (tSec: number) => {
      const pnow = performance.now();
      const dt = lastPhysics
        ? Math.min(0.1, Math.max(0.001, (pnow - lastPhysics) / 1000))
        : 0.016;
      lastPhysics = pnow;
      const driftX = width * (0.5 + 0.26 * Math.sin(tSec * 0.19 + p1));
      const driftY = height * (0.5 + 0.28 * Math.sin(tSec * 0.143 + p2));
      const tx = pointerActive && !reduced ? pointerX : driftX;
      const ty = pointerActive && !reduced ? pointerY : driftY;
      if (!hasCenter) {
        cx = tx;
        cy = ty;
        hasCenter = true;
      }
      const ease = 1 - Math.exp(-dt / 0.16);
      const nx = cx + (tx - cx) * ease;
      const ny = cy + (ty - cy) * ease;
      const ivx = (nx - cx) / dt;
      const ivy = (ny - cy) / dt;
      cx = nx;
      cy = ny;
      const vEase = 1 - Math.exp(-dt / 0.12);
      vx += (ivx - vx) * vEase;
      vy += (ivy - vy) * vEase;
      if (reduced) {
        energy = 0;
        return;
      }
      const speed = Math.hypot(vx, vy);
      const targetE = Math.min(1, Math.max(0, (speed - 30) / 900));
      energy += (targetE - energy) * (1 - Math.exp(-dt / 0.22));
      if (speed > 8) {
        const k = 1 - Math.exp(-dt / 0.12);
        dirX += (vx / speed - dirX) * k;
        dirY += (vy / speed - dirY) * k;
        const n = Math.hypot(dirX, dirY) || 1;
        dirX /= n;
        dirY /= n;
      }
    };

    const drawDots = (tSec: number) => {
      const sr =
        Math.min(width, height) * (0.21 + 0.022 * Math.sin(tSec * 0.11 + p3));
      const r2 = sr * sr;
      const e = energy;
      const ux = dirX;
      const uy = dirY;
      const wx = -uy;
      const wy = ux;
      const wakeLen = 1 + 2.8 * e;

      const buckets: Path2D[] = [];
      for (let gy = 4; gy < height + 8; gy += GRID_STEP) {
        for (let gx = 4; gx < width + 8; gx += GRID_STEP) {
          let x = gx;
          let y = gy;
          let boost = 1;
          const dx = gx - cx;
          const dy = gy - cy;
          const d2 = dx * dx + dy * dy;
          if (d2 < r2) {
            const d = Math.sqrt(d2);
            const tt = d / sr;
            const f = (1 - tt * tt) * (1 - tt * tt);
            const mag = 1 + 0.46 * f;
            x = cx + dx * mag;
            y = cy + dy * mag;
            boost = 1 + 0.7 * f;
          }
          if (e > 0.02) {
            const a = (dx * ux + dy * uy) / sr;
            if (a < 1 && a > -wakeLen) {
              const b = (dx * wx + dy * wy) / sr;
              const lenEnv =
                a < 0 ? (1 + a / wakeLen) * (1 + a / wakeLen) : 1 - a * a;
              const widthK =
                0.92 * (a < 0 ? 1 + (0.5 * a) / wakeLen : 1 - 0.25 * a);
              const lat = Math.abs(b) / widthK;
              if (lat < 1 && lenEnv > 0.001) {
                const latEnv = 1 - lat * lat;
                const env = e * lenEnv * latEnv;
                const sway =
                  Math.sin(a * 3.4 + b * 1.9 - tSec * 4.6) * 0.62 +
                  Math.sin(a * 6.9 - b * 2.7 + tSec * 3.2) * 0.38;
                const lateral = sway * 0.34 * env * sr;
                const drag =
                  -0.12 *
                  env *
                  sr *
                  (0.55 + 0.45 * Math.sin(a * 2.6 + b * 1.4 + tSec * 2.4));
                x += wx * lateral + ux * drag;
                y += wy * lateral + uy * drag;
                boost += 0.5 * env * (0.55 + 0.45 * Math.abs(sway));
              }
            }
          }
          const alpha = 0.18 * dotMask(x, y, width, height) * boost;
          if (alpha < 0.01) continue;
          const bucket = Math.min(7, Math.floor(alpha / 0.055));
          const path = buckets[bucket] ?? (buckets[bucket] = new Path2D());
          const r = 0.78 + bucket * 0.1;
          path.moveTo(x + r, y);
          path.arc(x, y, r, 0, Math.PI * 2);
        }
      }
      for (let b = 0; b < buckets.length; b += 1) {
        const path = buckets[b];
        if (!path) continue;
        ctx.fillStyle = `${palette.dot} ${(0.055 * (b + 0.5)).toFixed(3)})`;
        ctx.fill(path);
      }
    };

    const drawGroups = (
      tSec: number,
      pos: number,
      env: number,
      groups: PlacedConstellation[],
    ) => {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const group of groups) {
        const lineAlpha =
          (group.lineBase +
            0.1 *
              (0.5 + 0.5 * Math.sin(group.linePhase + tSec * group.lineSpeed))) *
          env;
        for (const edge of group.edges) {
          const p = clamp01((pos - edge.delay) / edge.dur);
          if (p <= 0) continue;
          const from = group.stars[edge.a];
          const to = group.stars[edge.b];
          if (!from || !to) continue;
          const eased = p * p * (3 - 2 * p);
          const hx = from.x + (to.x - from.x) * eased;
          const hy = from.y + (to.y - from.y) * eased;
          if (lineAlpha > 0.004) {
            ctx.strokeStyle = `${palette.line} ${lineAlpha.toFixed(3)})`;
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(from.x, from.y);
            ctx.lineTo(hx, hy);
            ctx.stroke();
          }
          if (p < 1 && lineAlpha > 0.004) {
            const headAlpha = Math.min(0.9, lineAlpha * 3);
            const head = ctx.createRadialGradient(hx, hy, 0, hx, hy, 8);
            head.addColorStop(0, `${palette.star} ${(headAlpha * 0.5).toFixed(3)})`);
            head.addColorStop(1, `${palette.star} 0)`);
            ctx.fillStyle = head;
            ctx.beginPath();
            ctx.arc(hx, hy, 8, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = `${palette.star} ${headAlpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(hx, hy, 1.25, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        for (const star of group.stars) {
          const lit = smoothstep(0, star.fadeIn, pos - star.delay);
          if (lit <= 0.004) continue;
          const tw = 0.5 + 0.5 * Math.sin(star.phase + tSec * star.speed);
          const eased = tw * tw * (3 - 2 * tw);
          const alpha = (star.minA + (star.maxA - star.minA) * eased) * lit * env;
          if (alpha <= 0.004) continue;

          const glow = ctx.createRadialGradient(
            star.x,
            star.y,
            0,
            star.x,
            star.y,
            star.r * 5,
          );
          glow.addColorStop(0, `${palette.star} ${(alpha * 0.32).toFixed(3)})`);
          glow.addColorStop(1, `${palette.star} 0)`);
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(star.x, star.y, star.r * 5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = `${palette.star} ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const drawSparkles = (tSec: number, pos: number, list: Sparkle[]) => {
      for (const sp of list) {
        const e = pos - sp.start;
        if (e < 0 || e > sp.life) continue;
        const u = e / sp.life;
        const fade = smoothstep(0, 0.25, u) * (1 - smoothstep(0.68, 1, u));
        const tw = 0.72 + 0.28 * Math.sin(sp.phase + tSec * sp.speed);
        const alpha = sp.a * fade * tw;
        if (alpha < 0.012) continue;
        const glowR = sp.r * 5.5;
        const glow = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, glowR);
        glow.addColorStop(0, `${palette.star} ${(alpha * 0.38).toFixed(3)})`);
        glow.addColorStop(1, `${palette.star} 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, glowR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `${palette.star} ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const paintFrame = () => {
      ctx.clearRect(0, 0, width, height);
      const nowMs = Date.now();
      const tSec = reduced ? 0 : nowMs / 1000;

      updateSphere(tSec);
      if (grid) drawDots(tSec);

      if (reduced) {
        if (!staticGroups) {
          const rnd = mulberry32(mixSeed(baseSeed, 0, SALT_WAVE));
          staticGroups = buildGroups(rnd, width, height, 900);
        }
        drawGroups(0, 1e9, 1, staticGroups);
        return;
      }

      const eraIndex = Math.floor(nowMs / ERA_MS);
      const pos = nowMs - eraIndex * ERA_MS;
      if (eraIndex !== eraKey) {
        eraKey = eraIndex;
        eraWaves = buildEraSchedule(width, height, eraIndex, baseSeed);
      }
      if (eraIndex !== sparkleEraKey) {
        sparkleEraKey = eraIndex;
        sparkles = grid ? buildSparkles(width, height, eraIndex, baseSeed) : [];
      }
      if (grid && sparkles.length > 0) drawSparkles(tSec, pos, sparkles);

      for (const wave of eraWaves) {
        const total = wave.appear + wave.hold + wave.fade;
        if (pos < wave.start || pos > wave.start + total) continue;
        const wpos = pos - wave.start;
        const env = waveEnvelope(wpos, wave);
        if (env > 0.002) drawGroups(tSec, wpos, env, wave.groups);
      }
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - lastPaint < FRAME_MS) return;
      lastPaint = now;
      paintFrame();
    };

    const startLoop = () => {
      if (reduced || running) return;
      running = true;
      lastPaint = -Infinity;
      frame = requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      running = false;
      cancelAnimationFrame(frame);
    };

    const render = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      eraKey = -1;
      eraWaves = [];
      sparkleEraKey = -1;
      sparkles = [];
      staticGroups = null;
      hasCenter = false;
      lastPhysics = 0;
      paintFrame();
    };

    const schedule = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        render();
        if (!reduced) startLoop();
      }, 120);
    };

    const onVisibility = () => {
      if (document.hidden) stopLoop();
      else startLoop();
    };

    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      if (x >= 0 && y >= 0 && x <= rect.width && y <= rect.height) {
        pointerActive = true;
        pointerX = x;
        pointerY = y;
      } else {
        pointerActive = false;
      }
    };

    const onPointerLeave = () => {
      pointerActive = false;
    };

    render();
    startLoop();
    const observer = new ResizeObserver(schedule);
    observer.observe(canvas);
    document.addEventListener("visibilitychange", onVisibility);
    if (!reduced) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      document.documentElement.addEventListener("pointerleave", onPointerLeave);
    }

    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener(
        "pointerleave",
        onPointerLeave,
      );
      if (timer) window.clearTimeout(timer);
      stopLoop();
    };
  }, [tone, seed, grid]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={cn(
        "a-constellations pointer-events-none absolute inset-0 h-full w-full",
        instant && "a-constellations--instant",
        className,
      )}
    />
  );
}
