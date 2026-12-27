import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

// Native fullscreen only paints descendants of the fullscreen element. When
// the window itself is fullscreen, the body remains the correct portal root.
export default function PlayerDialogs({ children }) {
  const [target, setTarget] = useState(() => document.fullscreenElement || document.body);
  useEffect(() => {
    const sync = () => setTarget(document.fullscreenElement || document.body);
    document.addEventListener("fullscreenchange", sync);
    sync();
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  return createPortal(children, target);
}
