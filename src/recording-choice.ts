const STORAGE_KEY = "recordAudio";

/** Whether sessions record audio on this device. They do until it is turned off. */
export function rememberedRecordingChoice(): boolean {
  return localStorage.getItem(STORAGE_KEY) !== "off";
}

export function rememberRecordingChoice(isOn: boolean) {
  localStorage.setItem(STORAGE_KEY, isOn ? "on" : "off");
}
