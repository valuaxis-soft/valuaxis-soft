import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { TutorialLibrary, TutorialPlayer } from "../src/features/tutorials/components/tutorial-library";
import {
  TUTORIALS,
  TUTORIALS_EMBED_ORIGIN,
  TUTORIALS_HREF,
  TUTORIALS_PLAYLIST_URL,
  TUTORIAL_TOPICS,
  documentServedAtTutorials,
  filterTutorials,
  tutorialEmbedUrl,
  tutorialWatchUrl,
  tutorialsByTopic,
  tutorialsEmbedEnabled,
} from "../src/features/tutorials/tutorial-catalog";
import { THIRD_PARTY_NOTICES } from "../src/features/legal/third-party-notices";
import { contentSecurityPolicy, googleMapsPage, tutorialsPage } from "../src/security/headers/security-headers";
import { safeRedirectPath } from "../src/security/validation/redirect-safety";

/** The channel's list as verified on 15 Dec 2026: id and length of each video, in order. */
const CHANNEL_LIST: [string, string][] = [
  ["CCOa_3sPE-I", "2:03"],
  ["0HQyzbMbYH4", "7:56"],
  ["6g7MrS5Axhk", "7:58"],
  ["X35_haOXNeE", "11:30"],
  ["3irVHUp7j6k", "8:48"],
  ["q3wzOkVp26U", "13:58"],
  ["FC0EkDkdD7A", "19:02"],
  ["UVv3Q6O7AWk", "5:03"],
  ["LGJ1lWdD-wo", "11:16"],
  ["wdYQ4U9ws-8", "19:45"],
  ["XoA3m1KZWaQ", "16:02"],
  ["mz8y8YcTjF4", "2:29"],
  ["jADWiaTimwc", "7:26"],
  ["MciajshEI2c", "2:30"],
];

const frameSrc = (policy: string) => policy.split("; ").find((directive) => directive.startsWith("frame-src")) ?? "";

/** The policy the proxy builds for a page, with the player on or off. */
const policyOf = (pathname: string, embed: string | undefined, development = false) =>
  contentSecurityPolicy({
    development,
    nonce: "abc123",
    googleMaps: googleMapsPage(pathname),
    tutorialVideos: tutorialsPage(pathname) && tutorialsEmbedEnabled(embed),
  });

test("the catalog is the channel's list: fourteen videos, numbered in order, each with a topic and one line", () => {
  assert.deepEqual(TUTORIALS.map((tutorial) => [tutorial.id, tutorial.duration]), CHANNEL_LIST);
  assert.deepEqual(TUTORIALS.map((tutorial) => tutorial.number), CHANNEL_LIST.map((_, index) => index + 1));
  const topics = new Set<string>(TUTORIAL_TOPICS.map((topic) => topic.key));
  for (const tutorial of TUTORIALS) {
    assert.match(tutorial.id, /^[\w-]{11}$/);
    assert.ok(topics.has(tutorial.topic), tutorial.title);
    assert.ok(tutorial.description.endsWith(".") && !tutorial.description.includes("\n"), tutorial.title);
    // Sentence case, not the channel's capitals.
    assert.notEqual(tutorial.title, tutorial.title.toUpperCase());
  }
  assert.equal(TUTORIALS[10].title, "Búsqueda de comparables");
  assert.equal(TUTORIALS[12].title, "Métodos alternativos de cálculo y memoria de cálculo");
});

test("every tutorial is shown once, under its topic and by number", () => {
  const groups = tutorialsByTopic();
  assert.deepEqual(groups.map((group) => group.key), TUTORIAL_TOPICS.map((topic) => topic.key));
  assert.deepEqual(groups.flatMap((group) => group.tutorials.map((tutorial) => tutorial.number)).sort((a, b) => a - b), TUTORIALS.map((tutorial) => tutorial.number));
  for (const group of groups) {
    const numbers = group.tutorials.map((tutorial) => tutorial.number);
    assert.deepEqual(numbers, [...numbers].sort((a, b) => a - b));
  }
});

test("the search ignores accents and capitals and needs every word", () => {
  assert.deepEqual(filterTutorials("BUSQUEDA").map((tutorial) => tutorial.number), [11]);
  assert.deepEqual(filterTutorials("calculo memoria").map((tutorial) => tutorial.number), [13]);
  assert.deepEqual(filterTutorials("croquis").map((tutorial) => tutorial.number), [9]);
  assert.equal(filterTutorials("   ").length, TUTORIALS.length);
  assert.deepEqual(filterTutorials("no existe"), []);
  assert.deepEqual(tutorialsByTopic(filterTutorials("tablas")).map((group) => group.key), ["editor"]);
});

test("the links go to YouTube; the player only to the privacy-enhanced domain", () => {
  assert.equal(tutorialWatchUrl(TUTORIALS[0]), "https://www.youtube.com/watch?v=CCOa_3sPE-I&list=PLWhDC7K39m6E");
  assert.equal(TUTORIALS_PLAYLIST_URL, "https://www.youtube.com/playlist?list=PLWhDC7K39m6E");
  for (const tutorial of TUTORIALS) {
    const url = new URL(tutorialEmbedUrl(tutorial));
    assert.equal(url.origin, "https://www.youtube-nocookie.com");
    assert.equal(url.pathname, `/embed/${tutorial.id}`);
  }
});

test("the player is off unless TUTORIALS_EMBED_ENABLED is exactly true", () => {
  for (const value of [undefined, null, "", "false", "0", "si", "yes"]) assert.equal(tutorialsEmbedEnabled(value), false, String(value));
  assert.equal(tutorialsEmbedEnabled("true"), true);
  assert.equal(tutorialsEmbedEnabled(" TRUE "), true);
});

test("only «Tutoriales» with the player on may frame YouTube, and nothing else of YouTube's", () => {
  assert.equal(tutorialsPage(TUTORIALS_HREF), true);
  for (const development of [false, true]) {
    const on = policyOf(TUTORIALS_HREF, "true", development);
    assert.equal(frameSrc(on), `frame-src 'self' ${TUTORIALS_EMBED_ORIGIN}`);
    // The frame is all: no script, image, font, style or request source of YouTube's.
    for (const directive of on.split("; ")) {
      if (!directive.startsWith("frame-src")) assert.doesNotMatch(directive, /youtube|ytimg|googlevideo/, directive);
    }
    assert.doesNotMatch(on, /youtube\.com/);
    // Off, the page's policy is the one every other page gets.
    assert.equal(policyOf(TUTORIALS_HREF, "false", development), policyOf("/soporte", "true", development));
    assert.equal(policyOf(TUTORIALS_HREF, undefined, development), policyOf("/soporte", undefined, development));
  }
});

test("no other page may frame YouTube, whatever the variable says", () => {
  const others = [
    "/",
    "/dashboard",
    "/soporte",
    "/cuenta",
    "/comparables",
    "/workspace",
    "/workspace/preview-window",
    "/avaluos/0b3d6a1e-6d0c-4a54-9d5b-0f1f2a3b4c5d/dictamen",
    "/iniciar-sesion",
    "/legal/avisos-de-terceros",
    "/tutoriales-de-otro",
    "/blog/tutoriales",
  ];
  for (const pathname of others) {
    assert.equal(tutorialsPage(pathname), false, pathname);
    assert.doesNotMatch(policyOf(pathname, "true"), /youtube/, pathname);
    assert.equal(frameSrc(policyOf(pathname, "true")), "", pathname);
  }
});

test("off, the page lists the fourteen with «Ver en YouTube» and asks nothing of anyone", () => {
  const html = renderToStaticMarkup(<TutorialLibrary embedEnabled={false} />);
  assert.equal((html.match(/data-tutorial="/g) ?? []).length, 14);
  for (const tutorial of TUTORIALS) {
    assert.ok(html.includes(`href="${tutorialWatchUrl(tutorial).replace("&", "&amp;")}"`), tutorial.title);
    assert.ok(html.includes(tutorial.title), tutorial.title);
  }
  assert.equal((html.match(/target="_blank"/g) ?? []).length, (html.match(/rel="noopener noreferrer"/g) ?? []).length);
  assert.doesNotMatch(html, /Ver aquí|<iframe|data-tutorial-embed-notice|youtube-nocookie/);
  // Links are the only mention of an outside host: nothing the browser fetches by itself.
  assert.doesNotMatch(html, /<(img|script|link|iframe|video|source|object|embed)\b/);
  assert.doesNotMatch(html, /ytimg|src="http|url\(/);
  // The length of each video, in tabular figures.
  assert.match(html, /tabular-nums">Duración: 2:03 min/);
});

test("on, «Ver aquí» is offered with the notice, and still nothing loads before the click", () => {
  const html = renderToStaticMarkup(<TutorialLibrary embedEnabled />);
  assert.equal((html.match(/data-tutorial-play=""/g) ?? []).length, 14);
  assert.match(html, /data-tutorial-embed-notice="">Los videos los sirve YouTube, un servicio de Google\./);
  assert.match(html, /no carga nada de YouTube hasta que pulsas «Ver aquí»/);
  assert.match(html, /href="https:\/\/policies\.google\.com\/privacy"/);
  assert.doesNotMatch(html, /<(img|script|link|iframe|video|source|object|embed)\b/);
  assert.doesNotMatch(html, /youtube-nocookie|ytimg|src="http|url\(/);
});

test("the player is one sandboxed iframe: no YouTube script, strict referrer, lazy, titled", () => {
  const html = renderToStaticMarkup(<TutorialPlayer tutorial={TUTORIALS[6]} />);
  assert.equal((html.match(/<iframe/g) ?? []).length, 1);
  assert.match(html, /src="https:\/\/www\.youtube-nocookie\.com\/embed\/FC0EkDkdD7A\?rel=0"/);
  assert.match(html, /title="Tutorial 7: Agregar tablas e imágenes"/);
  assert.match(html, /sandbox="allow-scripts allow-same-origin allow-presentation"/);
  assert.match(html, /allow="fullscreen"/);
  assert.match(html, /referrerPolicy="strict-origin"/i);
  assert.match(html, /loading="lazy"/);
  assert.doesNotMatch(html, /<script|<img|ytimg|youtube\.com/);
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

test("YouTube is named only by the catalog and the CSP of its page", () => {
  const naming = sourceFiles("src")
    .filter((file) => /youtube|ytimg|youtu\.be/i.test(readFileSync(file, "utf8")))
    .map((file) => file.split("\\").join("/"))
    .sort();
  assert.deepEqual(naming, [
    "src/app/(private)/tutoriales/page.tsx",
    "src/features/tutorials/components/tutorial-library.tsx",
    "src/features/tutorials/tutorial-catalog.ts",
    "src/lib/env.ts",
    "src/proxy.ts",
    "src/security/headers/security-headers.ts",
  ]);
});

test("while the player is off by default, «Avisos de terceros» does not list YouTube", () => {
  // The notice in force (integral, 6.1) does not name YouTube. Turning the player on goes with
  // the lawyer's new version and this entry (docs/LEGAL.md, «Tutoriales»); then this test changes.
  assert.equal(readFileSync(".env.example", "utf8").includes('TUTORIALS_EMBED_ENABLED="false"'), true);
  assert.equal(THIRD_PARTY_NOTICES.some((notice) => /youtube/i.test(`${notice.name} ${notice.use}`)), false);
  assert.doesNotMatch(readFileSync("docs/legal/privacidad-integral.md", "utf8"), /youtube/i);
});

test("the document that was served at «Tutoriales» is the one that can play", () => {
  assert.equal(documentServedAtTutorials("https://valuaxissoft.com/tutoriales"), true);
  assert.equal(documentServedAtTutorials("https://valuaxissoft.com/tutoriales#tutorial-7"), true);
  assert.equal(documentServedAtTutorials("https://valuaxissoft.com/dashboard"), false);
  assert.equal(documentServedAtTutorials("https://valuaxissoft.com/tutoriales-de-otro"), false);
  assert.equal(documentServedAtTutorials(""), false);
  assert.equal(documentServedAtTutorials("no es una dirección"), false);
});

test("signing in from a link to «Tutoriales» lands on it", () => {
  assert.equal(safeRedirectPath(TUTORIALS_HREF), TUTORIALS_HREF);
});
