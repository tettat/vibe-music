import { useEffect, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
export function usePwa() {
  const [prompt, setPrompt] = useState<InstallPrompt>(),
    [online, setOnline] = useState(navigator.onLine);
  const [installed, setInstalled] = useState(
    window.matchMedia("(display-mode: standalone)").matches,
  );
  const sw = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (registration) void registration.update().catch(() => {});
    },
  });
  useEffect(() => {
    const capture = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const finish = () => {
      setInstalled(true);
      setPrompt(undefined);
    };
    const status = () => setOnline(navigator.onLine);
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", finish);
    window.addEventListener("online", status);
    window.addEventListener("offline", status);
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", finish);
      window.removeEventListener("online", status);
      window.removeEventListener("offline", status);
    };
  }, []);
  return {
    ...sw,
    online,
    installed,
    canInstall: !!prompt,
    install: async () => {
      if (prompt) {
        await prompt.prompt();
        await prompt.userChoice;
        setPrompt(undefined);
      }
    },
  };
}
