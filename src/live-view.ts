/** What a running session shows: the tempo as large as it goes, or the paper strip. */
export type LiveView = "number" | "paper";

const STORAGE_KEY = "liveView";

/** The view used last on this device. */
export function rememberedLiveView(): LiveView {
  return localStorage.getItem(STORAGE_KEY) === "paper" ? "paper" : "number";
}

export function rememberLiveView(view: LiveView) {
  localStorage.setItem(STORAGE_KEY, view);
}
