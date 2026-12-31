// Finds the right words for an answer of the server. Nothing here touches the page, so tests can run it alone.

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const VOICES = { bn_female: "Bangla", en_female: "English", none: "none" };

/**
 * What is wrong with the chosen photo; empty when nothing is. The server checks the photo again.
 * @param {{ type: string, size: number } | null | undefined} photo
 * @param {number} maxUploadMb
 * @returns {string}
 */
export function describePhoto(photo, maxUploadMb) {
  if (!photo) return "Please choose a garment photo first.";
  if (photo.type && !PHOTO_TYPES.includes(photo.type)) return "Please choose a JPEG, PNG or WebP photo.";
  if (photo.size > maxUploadMb * 1024 * 1024) {
    return `The photo is too big. It may have at most ${maxUploadMb} MB.`;
  }
  return "";
}

/**
 * What staff confirm before their photo leaves this server, and who gets it.
 * @param {string} engine
 * @returns {string}
 */
export function describeConfirmation(engine) {
  return `I confirm: this photo shows only clothes, no underwear and no person. It will be sent to ${engine}.`;
}

/**
 * Why there is no video.
 * @param {number} status
 * @param {{ detail?: unknown } | null} answer null when the server did not send JSON
 * @returns {string}
 */
export function describeProblem(status, answer) {
  if (typeof answer?.detail === "string") return answer.detail;
  if (status === 422) return "One of the choices was not accepted.";
  return `The server answered with an error (${status}). Please try again later.`;
}

function isSilent(reel) {
  return reel.scenes_without_voice === reel.storyboard.length;
}

/**
 * Says when scenes have no voice although one was wanted.
 * @param {{ voice: string, voice_note: string | null, scenes_without_voice: number, storyboard: unknown[] }} reel
 * @returns {string}
 */
export function describeVoice(reel) {
  if (!reel.voice_note || reel.voice === "none") return "";
  if (isSilent(reel)) return `This video has no voice. ${reel.voice_note}`;
  return `${reel.scenes_without_voice} of ${reel.storyboard.length} scenes have no voice. ${reel.voice_note}`;
}

/**
 * @param {{ quality: { reasons: string[] } }[]} previews
 * @returns {string}
 */
export function describeQuality(previews) {
  const reasons = new Set(previews.flatMap((preview) => preview.quality.reasons));
  return reasons.size ? `Please check the pictures: ${[...reasons].join("; ")}.` : "";
}

/**
 * Underwear is shown on a display card, never on the model, and the heading must say so.
 * @param {{ presentation_mode: string }} reel
 * @returns {string}
 */
export function describePictures(reel) {
  const onDisplay = reel.presentation_mode === "boutique_mannequin";
  return onDisplay ? "Pictures on the display card" : "Pictures on the studio model";
}

/**
 * @param {{ garment_case_label: string, engine: string, voice: string, scenes_without_voice: number,
 *   storyboard: unknown[], end_card_text: string }} reel
 * @returns {string[]}
 */
export function describeDetails(reel) {
  return [
    `Type: ${reel.garment_case_label}`,
    `Made with: ${reel.engine}`,
    `Voice: ${isSilent(reel) ? VOICES.none : VOICES[reel.voice]}`,
    `Closing text: ${reel.end_card_text}`,
  ];
}
