import assert from "node:assert/strict";
import { test } from "node:test";
import {
  defaultAudioExceptions,
  isAudioException,
  websiteHostname,
} from "../src/shared/audio-exceptions.ts";

test("normalizes pasted domain entries and rejects invalid sites", () => {
  assert.equal(websiteHostname(" https://EXAMPLE.com./play "), "example.com");
  assert.equal(websiteHostname("not a website"), undefined);
  assert.equal(websiteHostname("ftp://itch.io"), undefined);
});

test("exceptions match the domain and its subdomains only", () => {
  for (const url of [
    "https://www.chess.com/play",
    "https://lichess.org",
    "https://krillion.io",
    "https://dev.itch.io/game",
  ])
    assert.equal(isAudioException(url, defaultAudioExceptions), true, url);
  for (const url of ["https://notitch.io", "https://itch.io.example.com", undefined])
    assert.equal(isAudioException(url, defaultAudioExceptions), false, url);
  assert.equal(isAudioException("https://itch.io", []), false);
});
