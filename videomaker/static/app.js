// Sends the form and shows the answer. Words from the server are only ever set as text, never as HTML.

import {
  describeDetails,
  describePhoto,
  describePictures,
  describeProblem,
  describeQuality,
  describeVoice,
} from "./texts.js";

const byId = (id) => document.getElementById(id);

const form = byId("videoForm");
const photoInput = byId("photoInput");
const dropzone = byId("dropzone");
const makeButton = byId("makeButton");

let maxUploadMb = Infinity; // until the server has named its limit
let previewAddress = ""; // of the chosen photo, inside this browser only

function add(parent, tag, text = "", className = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = className;
  if (/[\u0980-\u09FF]/.test(text)) element.lang = "bn";
  parent.append(element);
  return element;
}

function fill(parent, items, addItem) {
  parent.replaceChildren();
  items.forEach((item) => addItem(parent, item));
}

function say(text, isProblem = false) {
  const lines = text ? [text] : [];
  fill(byId("message"), lines, (box, line) => add(box, "p", line, isProblem ? "notice problem" : "notice"));
}

function showPhoto() {
  const photo = photoInput.files[0];
  if (photo && previewAddress) forgetGarmentType();
  if (previewAddress) URL.revokeObjectURL(previewAddress);
  previewAddress = photo ? URL.createObjectURL(photo) : "";
  byId("photoPreview").hidden = !photo;
  if (!photo) return;
  byId("photoImage").src = previewAddress;
  byId("photoName").textContent = photo.name;
  say(describePhoto(photo, maxUploadMb), true);
}

function clearResult() {
  byId("result").hidden = true;
  byId("videoLength").hidden = true;
  byId("videoHint").hidden = false;
  byId("videoBox").querySelector("video")?.remove();
}

function showVideo(reel) {
  byId("videoHint").hidden = true;
  const video = add(byId("videoBox"), "video");
  video.controls = true;
  video.playsInline = true;
  video.autoplay = true;
  video.src = reel.video_url;
  const length = byId("videoLength");
  length.textContent = `${reel.total_duration_sec} s · ${reel.aspect_ratio} · ${reel.quality}`;
  length.hidden = false;
  byId("downloadLink").href = reel.video_url;
}

function addPicture(list, preview) {
  const item = add(list, "li");
  const image = add(item, "img");
  image.src = preview.data_uri;
  image.alt = ""; // the words below the picture say the same
  add(item, "span", preview.label);
}

function addScene(list, scene) {
  const item = add(list, "li");
  const head = add(item, "p", "", "scene-head");
  add(head, "span", `${scene.index}. ${scene.title}`);
  add(head, "span", `${scene.focus_label} · ${scene.duration_sec} s`);
  add(item, "p", scene.script, "scene-text");
}

function showResult(reel) {
  clearResult();
  showVideo(reel);
  const warnings = [describeVoice(reel), describeQuality(reel.dressed_previews)].filter(Boolean);
  fill(byId("warnings"), warnings, (box, text) => add(box, "p", text, "notice"));
  fill(byId("details"), describeDetails(reel), (list, text) => add(list, "li", text));
  byId("picturesPart").hidden = reel.dressed_previews.length === 0;
  byId("picturesTitle").textContent = describePictures(reel);
  fill(byId("pictures"), reel.dressed_previews, addPicture);
  fill(byId("scenes"), reel.storyboard, addScene);
  byId("result").hidden = false;
}

async function requestVideo(choices) {
  let response;
  try {
    response = await fetch("/api/v1/reels/generate", { method: "POST", body: choices });
  } catch {
    throw new Error("The server could not be reached. Please check your connection and try again.");
  }
  const answer = await response.json().catch(() => null);
  if (!response.ok || !answer) throw new Error(describeProblem(response.status, answer));
  return answer;
}

function setBusy(isBusy) {
  makeButton.disabled = isBusy;
  makeButton.textContent = isBusy ? "Making your video…" : "Make video";
}

async function makeVideo(event) {
  event.preventDefault();
  const problem = describePhoto(photoInput.files[0], maxUploadMb);
  if (problem) {
    say(problem, true);
    return;
  }
  clearResult();
  setBusy(true);
  say("Making your video. Please keep this page open.");
  try {
    showResult(await requestVideo(new FormData(form)));
    say("Your video is ready.");
  } catch (error) {
    say(error.message, true);
  } finally {
    setBusy(false);
  }
}

/** The next garment may be another type, and a chosen type wins over the text. */
function forgetGarmentType() {
  byId("typeSelect").value = "auto";
}

function startAgain() {
  photoInput.value = "";
  forgetGarmentType();
  showPhoto();
  clearResult();
  say("");
  photoInput.focus();
}

async function showStatus() {
  const engine = byId("engine");
  try {
    const response = await fetch("/api/v1/status");
    if (!response.ok) throw new Error(`The status answered ${response.status}`);
    const status = await response.json();
    maxUploadMb = status.max_upload_mb;
    byId("photoLimit").textContent = `At most ${maxUploadMb} MB.`;
    engine.textContent = `Pictures: ${status.engine}`;
    engine.classList.add(status.ready ? "ok" : "warn");
    fill(byId("notes"), status.notes, (list, note) => add(list, "li", note));
  } catch {
    engine.textContent = "The server does not answer";
    engine.classList.add("warn");
  }
}

function takeDroppedPhoto(event) {
  event.preventDefault();
  dropzone.classList.remove("is-target");
  if (!event.dataTransfer.files.length) return;
  photoInput.files = event.dataTransfer.files;
  showPhoto();
}

form.addEventListener("submit", makeVideo);
photoInput.addEventListener("change", showPhoto);
byId("againButton").addEventListener("click", startAgain);
dropzone.addEventListener("dragover", (event) => {
  event.preventDefault();
  dropzone.classList.add("is-target");
});
dropzone.addEventListener("dragleave", () => dropzone.classList.remove("is-target"));
dropzone.addEventListener("drop", takeDroppedPhoto);
document.querySelectorAll("[data-example]").forEach((button) => {
  button.addEventListener("click", () => {
    byId("instructionInput").value = button.dataset.example;
    forgetGarmentType();
  });
});
byId("themeButton").addEventListener("click", (event) => {
  const isLight = document.documentElement.classList.toggle("light");
  event.currentTarget.textContent = isLight ? "Dark" : "Light";
});

showStatus();
