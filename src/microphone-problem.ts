/** Says why the microphone didn't open, and what to do about it. */
export function microphoneProblem(error: unknown): string {
  if (!(error instanceof Error)) return "The microphone could not be opened.";
  switch (error.name) {
    case "NotAllowedError":
      return "The microphone is blocked. Allow it for this site in your browser's settings, then try again.";
    case "NotFoundError":
      return "No microphone was found. Connect one, then try again.";
    case "NotReadableError":
      return "The microphone is busy. Close other apps that use it, then try again.";
    default:
      return error.message;
  }
}
