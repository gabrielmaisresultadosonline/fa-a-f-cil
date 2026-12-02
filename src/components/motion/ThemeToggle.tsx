import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

type Theme = "dark" | "light";
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.classList.toggle("light", theme === "light");
  try { localStorage.setItem("mro-theme", theme); } catch { /* storage unavailable */ }
}

/** Switches between the dark studio theme and the white professional theme; the choice is kept on this device. */
export function ThemeToggle({ withLabel = false }: { withLabel?: boolean }) {
  const [theme, setTheme] = useState<Theme>("dark");
  useEffect(() => { setTheme(document.documentElement.classList.contains("light") ? "light" : "dark"); }, []);
  const next: Theme = theme === "dark" ? "light" : "dark";
  const label = next === "light" ? "Tema claro" : "Tema escuro";
  return <Button type="button" variant={withLabel ? "outline" : "ghost"} size={withLabel ? "sm" : "icon"} aria-label={label} title={label}
    onClick={() => { applyTheme(next); setTheme(next); }}>
    {next === "light" ? <Sun /> : <Moon />}{withLabel && label}
  </Button>;
}
