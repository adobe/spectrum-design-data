// Copyright 2026 Adobe. All rights reserved.
import { SITE_BASE_PATH } from "../scripts/site-config.mjs";
import type { SiteLocation } from "./location.ts";

export const APP_BASE_PATH = SITE_BASE_PATH;

function normalizedBasePath(basePath: string): string {
  const segments = basePath.split("/").filter(Boolean);
  return segments.length ? `/${segments.join("/")}/` : "/";
}

function setParam(
  params: URLSearchParams,
  key: string,
  value: string | number | boolean | undefined,
) {
  if (value === undefined || value === "" || value === false) return;
  params.set(key, value === true ? "1" : String(value));
}

export function formatLocation(
  location: SiteLocation,
  basePath = APP_BASE_PATH,
): string {
  const params = new URLSearchParams();
  const segments: string[] = [];

  if (location.scene === "component") {
    segments.push("components");
    if (location.component) segments.push(location.component);
    setParam(params, "part", location.part);
    setParam(params, "q", location.query);
    setParam(params, "g", location.guideline);
    setParam(params, "arch", location.archived);
    setParam(params, "sec", location.section);
    setParam(params, "size", location.draw?.size);
    setParam(params, "scale", location.draw?.scale);
    setParam(params, "state", location.draw?.state);
    for (const [key, value] of Object.entries(location.draw?.options ?? {})) {
      params.set(`o.${key}`, String(value));
    }
  } else if (location.scene === "tokens") {
    segments.push("tokens");
    if (location.token) {
      segments.push(location.token);
      setParam(
        params,
        "view",
        location.view === "list" ? undefined : location.view,
      );
    } else if (location.view && location.view !== "list") {
      segments.push(location.view);
    }
    setParam(params, "q", location.filter?.query);
    setParam(params, "job", location.filter?.job);
    setParam(params, "kind", location.filter?.kind);
    setParam(params, "tier", location.filter?.tier);
    setParam(params, "comp", location.filter?.component);
    setParam(params, "priv", location.filter?.includePrivate);
    setParam(params, "dep", location.filter?.deprecated);
  } else if (location.scene === "ai") {
    segments.push("ai");
    if (location.install === "skill" && !location.client) {
      segments.push("skill");
    } else {
      if (location.client) segments.push(location.client);
      if (location.install !== "mcp")
        setParam(params, "install", location.install);
    }
  } else if (location.scene === "vocab") {
    segments.push("registry");
    if (location.file) segments.push(location.file);
    if (location.term) segments.push(location.term);
  } else if (location.scene === "platforms") {
    segments.push(
      location.view === "releases" ? "release-timeline" : "platform-alignment",
    );
    setParam(params, "r", location.release);
  } else if (location.scene === "guides") {
    segments.push(location.collection === "articles" ? "articles" : "guides");
    if (location.guide) segments.push(location.guide);
  } else if (location.scene === "spec") {
    segments.push("spec");
    const rulesView = location.view === "rules" || Boolean(location.rule);
    if (location.rule) {
      segments.push("rules", location.rule);
    } else if (rulesView) {
      segments.push("rules");
    } else if (location.view === "schemas") {
      segments.push("schemas");
    } else if (location.chapter) {
      segments.push(location.chapter);
    }
    setParam(params, "q", location.query);
    if (rulesView) {
      setParam(params, "sev", location.severity);
      setParam(params, "ch", location.chapter);
    }
  }

  setParam(params, "scheme", location.colorScheme);
  const base = normalizedBasePath(basePath);
  const route = segments.map(encodeURIComponent).join("/");
  const pathname = route ? `${base}${route}/` : base;
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}
