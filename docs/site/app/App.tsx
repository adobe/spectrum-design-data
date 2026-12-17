// Copyright 2026 Adobe. All rights reserved.
import { lazy, Suspense, useEffect, useState } from "react";
import { STORAGE_SCOPE } from "../scripts/site-config.mjs";
import type { ColorScheme } from "./contract";
import { createStorage } from "./storage";

const storage = createStorage(STORAGE_SCOPE);
const QuietBlueprint = lazy(() => import("./index"));

function storedColorScheme(): ColorScheme {
  const fromUrl = new URLSearchParams(window.location.search).get("scheme");
  if (fromUrl === "light" || fromUrl === "dark") return fromUrl;
  return storage.get("scheme") === "dark" ? "dark" : "light";
}

export default function App() {
  const [colorScheme, setColorScheme] =
    useState<ColorScheme>(storedColorScheme);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("swc-theme");
    root.classList.toggle("swc-theme--light", colorScheme === "light");
    root.classList.toggle("swc-theme--dark", colorScheme === "dark");

    const syncColorScheme = () => {
      const fromUrl = new URLSearchParams(window.location.search).get("scheme");
      setColorScheme(
        fromUrl === "light" || fromUrl === "dark"
          ? fromUrl
          : storage.get("scheme") === "dark"
            ? "dark"
            : "light",
      );
    };
    window.addEventListener("popstate", syncColorScheme);
    return () => window.removeEventListener("popstate", syncColorScheme);
  }, [colorScheme]);

  const updateColorScheme = (next: ColorScheme) => {
    storage.set("scheme", next);
    setColorScheme(next);
  };

  return (
    <div className="app-product-shell">
      <Suspense
        fallback={
          <div className="app-loading" role="status">
            Loading Spectrum Design Data
          </div>
        }
      >
        <QuietBlueprint
          colorScheme={colorScheme}
          onColorSchemeChange={updateColorScheme}
        />
      </Suspense>
    </div>
  );
}
