/** Browsers tune the mic for speech by default, which smears or removes music. */
const FOR_MUSIC: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
};

export interface Microphone {
  /** Rejects if the user refuses, or if `close` is called before they answer. */
  stream: Promise<MediaStream>;
  close: () => void;
}

interface SharedMicrophone {
  request: Promise<MediaStream>;
  stream: MediaStream | null;
  users: number;
}

let current: SharedMicrophone | null = null;

function askForMicrophone(): SharedMicrophone {
  const opened: SharedMicrophone = {
    request: navigator.mediaDevices.getUserMedia({ audio: FOR_MUSIC }),
    stream: null,
    users: 0,
  };
  opened.request.then(
    (stream) => (opened.stream = stream),
    () => {},
  );
  return opened;
}

/**
 * Opens the microphone, or joins it if another page has it open: on a phone, a
 * second request can cut off the first. It turns off when everyone has closed it.
 */
export function openMicrophone(): Microphone {
  // The browser can end a stream by itself, such as when a headset is unplugged.
  if (!current || current.stream?.active === false) current = askForMicrophone();
  const opened = current;
  opened.users++;
  let closed = false;

  return {
    stream: opened.request.then((stream) => {
      if (closed) throw new Error("The microphone was closed before it opened");
      return stream;
    }),
    close() {
      if (closed) return;
      closed = true;
      if (--opened.users > 0) return;
      if (current === opened) current = null;
      opened.request.then(
        (stream) => stream.getTracks().forEach((track) => track.stop()),
        () => {},
      );
    },
  };
}
