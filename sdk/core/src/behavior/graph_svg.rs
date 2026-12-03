// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! A layered SVG drawing of a [`Graph`]: nodes in columns by their distance from a start state,
//! edges as curves with their label, host edges dashed, self-loops above the node. Text is
//! measured by an average glyph width, so the drawing is deterministic and needs no font.

use std::collections::HashMap;
use std::fmt::Write;

use super::explore::{Edge, Graph};

const CHAR_W: f64 = 6.6;
const SMALL_W: f64 = 5.8;
const NODE_H: f64 = 34.0;
const MIN_ROW_GAP: f64 = 90.0;
const STAGGER: f64 = 34.0;
const PAD: f64 = 36.0;
const LINE_H: f64 = 13.0;
const NOTE_COLS: usize = 110;

fn esc(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn text_w(s: &str) -> f64 {
    s.chars().count() as f64 * CHAR_W
}

/// An edge's label on up to two lines: `intent / emit`, then `[guard]`.
fn lines(e: &Edge) -> (String, Option<String>) {
    if e.kind == "host" {
        return (e.label.clone(), None);
    }
    let mut first = e.intent.clone();
    if let Some(i) = e.item {
        first.push_str(&format!(" (item {i})"));
    }
    if let Some(a) = &e.axis {
        first.push_str(&format!(" ({a})"));
    }
    if let Some(w) = &e.when {
        first.push_str(&format!(" when {w}"));
    }
    if !e.emit.is_empty() {
        first.push_str(&format!(" / {}", e.emit.join(", ")));
    }
    (first, e.guard.as_ref().map(|g| format!("[{g}]")))
}

fn wrap(line: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    for word in line.split(' ') {
        if !cur.is_empty() && cur.len() + 1 + word.len() > NOTE_COLS {
            out.push(std::mem::take(&mut cur));
        }
        if !cur.is_empty() {
            cur.push(' ');
        }
        cur.push_str(word);
    }
    out.push(cur);
    out
}

struct Bounds {
    min: (f64, f64),
    max: (f64, f64),
}

impl Bounds {
    fn add(&mut self, x: f64, y: f64) {
        self.min = (self.min.0.min(x), self.min.1.min(y));
        self.max = (self.max.0.max(x), self.max.1.max(y));
    }
}

impl Graph {
    /// The drawing as a standalone `<svg>` element. Notes (including truncation) are drawn under it.
    pub fn to_svg(&self) -> String {
        let index: HashMap<&str, usize> = self
            .nodes
            .iter()
            .enumerate()
            .map(|(i, n)| (n.id.as_str(), i))
            .collect();
        let mut layer = vec![usize::MAX; self.nodes.len()];
        let mut queue: Vec<usize> = Vec::new();
        for (i, n) in self.nodes.iter().enumerate() {
            if n.start {
                layer[i] = 0;
                queue.push(i);
            }
        }
        let mut head = 0;
        while head < queue.len() {
            let n = queue[head];
            head += 1;
            for e in self
                .edges
                .iter()
                .filter(|e| index.get(e.from.as_str()) == Some(&n))
            {
                if let Some(&t) = index.get(e.to.as_str()) {
                    if layer[t] == usize::MAX {
                        layer[t] = layer[n] + 1;
                        queue.push(t);
                    }
                }
            }
        }
        for l in layer.iter_mut().filter(|l| **l == usize::MAX) {
            *l = 0;
        }
        let layers = layer.iter().copied().max().unwrap_or(0) + 1;
        let mut same: HashMap<(usize, usize), usize> = HashMap::new();
        for e in &self.edges {
            if let (Some(&a), Some(&b)) = (index.get(e.from.as_str()), index.get(e.to.as_str())) {
                if a != b && layer[a] == layer[b] {
                    *same.entry((a.min(b), a.max(b))).or_insert(0) += 1;
                }
            }
        }
        let widest = same.values().copied().max().unwrap_or(0) as f64;
        let row_gap = MIN_ROW_GAP.max(60.0 + STAGGER * widest);
        let widths: Vec<f64> = self
            .nodes
            .iter()
            .map(|n| (text_w(&n.label) + 28.0).max(96.0))
            .collect();
        let label_w = self
            .edges
            .iter()
            .map(|e| {
                let (a, b) = lines(e);
                text_w(&a).max(b.map_or(0.0, |b| b.chars().count() as f64 * SMALL_W))
            })
            .fold(0.0, f64::max);
        let col_gap = 70.0 + label_w;
        let mut col_w = vec![0.0f64; layers];
        let mut rows = vec![0usize; layers];
        let mut slot = vec![0usize; self.nodes.len()];
        for (i, &l) in layer.iter().enumerate() {
            col_w[l] = col_w[l].max(widths[i]);
            slot[i] = rows[l];
            rows[l] += 1;
        }
        let tallest = rows.iter().copied().max().unwrap_or(1).max(1);
        let mut col_x = vec![PAD + 30.0; layers];
        for l in 1..layers {
            col_x[l] = col_x[l - 1] + col_w[l - 1] + col_gap;
        }
        let span_of = |l: usize| (rows[l] as f64 - 1.0) * row_gap;
        let center: Vec<(f64, f64)> = (0..self.nodes.len())
            .map(|i| {
                let l = layer[i];
                let all = (tallest as f64 - 1.0) * row_gap;
                let first = PAD + (all - span_of(l)) / 2.0 + NODE_H / 2.0;
                (col_x[l] + col_w[l] / 2.0, first + slot[i] as f64 * row_gap)
            })
            .collect();
        let mut bounds = Bounds {
            min: (0.0, 0.0),
            max: (
                col_x[layers - 1] + col_w[layers - 1] + PAD,
                PAD * 2.0 + (tallest as f64 - 1.0) * row_gap + NODE_H,
            ),
        };
        for (i, c) in center.iter().enumerate() {
            bounds.add(c.0 - widths[i] / 2.0 - 40.0, c.1 - NODE_H / 2.0);
            bounds.add(c.0 + widths[i] / 2.0, c.1 + NODE_H / 2.0);
        }

        let rect_edge = |i: usize, toward: (f64, f64)| {
            let (cx, cy) = center[i];
            let (hw, hh) = (widths[i] / 2.0, NODE_H / 2.0);
            let (dx, dy) = (toward.0 - cx, toward.1 - cy);
            let s = if dx == 0.0 && dy == 0.0 {
                0.0
            } else {
                (hw / dx.abs().max(1e-9)).min(hh / dy.abs().max(1e-9))
            };
            (cx + dx * s, cy + dy * s)
        };
        // Every edge between two nodes (either direction) gets its own bend, so labels stay apart.
        let mut count: HashMap<(usize, usize), usize> = HashMap::new();
        let key = |a: usize, b: usize| (a.min(b), a.max(b));
        for e in &self.edges {
            if let (Some(&a), Some(&b)) = (index.get(e.from.as_str()), index.get(e.to.as_str())) {
                if a != b {
                    *count.entry(key(a, b)).or_insert(0) += 1;
                }
            }
        }
        let mut used: HashMap<(usize, usize), usize> = HashMap::new();
        let mut loops: HashMap<usize, usize> = HashMap::new();
        let mut paths = String::new();
        let mut labels = String::new();
        let mut label = |bounds: &mut Bounds, x: f64, y: f64, e: &Edge, ei: usize| {
            let (a, b) = lines(e);
            let color = if e.kind == "host" { "#2f7d4f" } else { "#222" };
            let n = 1 + usize::from(b.is_some());
            let w = text_w(&a).max(
                b.as_ref()
                    .map_or(0.0, |b| b.chars().count() as f64 * SMALL_W),
            );
            bounds.add(x - w / 2.0, y - LINE_H * n as f64);
            bounds.add(x + w / 2.0, y + 4.0);
            let top = y - LINE_H * (n as f64 - 1.0);
            let _ = write!(
                labels,
                "<text data-edge=\"{ei}\" x=\"{x:.1}\" y=\"{top:.1}\" text-anchor=\"middle\" fill=\"{color}\" stroke=\"#fff\" stroke-width=\"4\" paint-order=\"stroke\">{}</text>",
                esc(&a)
            );
            if let Some(b) = b {
                let _ = write!(
                    labels,
                    "<text data-edge=\"{ei}\" x=\"{x:.1}\" y=\"{:.1}\" text-anchor=\"middle\" font-size=\"10\" fill=\"#666\" stroke=\"#fff\" stroke-width=\"4\" paint-order=\"stroke\">{}</text>",
                    top + LINE_H,
                    esc(&b)
                );
            }
        };
        for (ei, e) in self.edges.iter().enumerate() {
            let (Some(&a), Some(&b)) = (index.get(e.from.as_str()), index.get(e.to.as_str()))
            else {
                continue;
            };
            let dash = if e.kind == "host" {
                " stroke-dasharray=\"5 3\" stroke=\"#2f7d4f\""
            } else {
                " stroke=\"#555\""
            };
            if a == b {
                let k = loops.entry(a).or_insert(0);
                let lift = 26.0 + *k as f64 * 34.0;
                *k += 1;
                let (cx, cy) = center[a];
                let top = cy - NODE_H / 2.0;
                let _ = write!(
                    paths,
                    "<path data-edge=\"{ei}\" d=\"M{:.1} {:.1}C{:.1} {:.1} {:.1} {:.1} {:.1} {:.1}\" fill=\"none\"{dash} marker-end=\"url(#arrow)\"/>",
                    cx - 12.0, top, cx - 22.0, top - lift, cx + 22.0, top - lift, cx + 12.0, top
                );
                label(&mut bounds, cx, top - lift - 6.0, e, ei);
                continue;
            }
            let pair = key(a, b);
            let n = count[&pair];
            let k = used.entry(pair).or_insert(0);
            let spread = (*k as f64 - (n as f64 - 1.0) / 2.0) * 38.0;
            *k += 1;
            let (lo, hi) = (center[pair.0], center[pair.1]);
            let (dx, dy) = (hi.0 - lo.0, hi.1 - lo.1);
            let len = (dx * dx + dy * dy).sqrt().max(1.0);
            let (nx, ny) = (-dy / len, dx / len);
            let mid_c = (
                (lo.0 + hi.0) / 2.0 + nx * spread * 2.0,
                (lo.1 + hi.1) / 2.0 + ny * spread * 2.0,
            );
            let p0 = rect_edge(a, mid_c);
            let p2 = rect_edge(b, mid_c);
            let _ = write!(
                paths,
                "<path data-edge=\"{ei}\" d=\"M{:.1} {:.1}Q{:.1} {:.1} {:.1} {:.1}\" fill=\"none\"{dash} marker-end=\"url(#arrow)\"/>",
                p0.0, p0.1, mid_c.0, mid_c.1, p2.0, p2.1
            );
            let mid = (
                0.25 * p0.0 + 0.5 * mid_c.0 + 0.25 * p2.0,
                0.25 * p0.1 + 0.5 * mid_c.1 + 0.25 * p2.1,
            );
            if dy.abs() > dx.abs() {
                let stagger = (*k as f64 - 1.0 - (n as f64 - 1.0) / 2.0) * STAGGER;
                label(&mut bounds, mid.0, (lo.1 + hi.1) / 2.0 + stagger, e, ei);
            } else {
                label(&mut bounds, mid.0, mid.1 - 2.0, e, ei);
            }
        }

        let mut note_lines: Vec<String> = Vec::new();
        for n in &self.notes {
            note_lines.extend(wrap(n));
        }
        for b in &self.blocked {
            note_lines.extend(wrap(&format!("Ignored unless {}: {}.", b.unless, b.intent)));
        }
        let notes_top = bounds.max.1 + 14.0;
        let notes_w = note_lines
            .iter()
            .map(|l| l.chars().count() as f64 * SMALL_W)
            .fold(0.0, f64::max);
        bounds.add(PAD, notes_top + note_lines.len() as f64 * 16.0);
        bounds.add(PAD + notes_w, notes_top);
        let (x0, y0) = (bounds.min.0 - 12.0, bounds.min.1 - 12.0);
        let (w, h) = (bounds.max.0 - x0 + 12.0, bounds.max.1 - y0 + 12.0);

        let title = esc(&format!("State diagram of {}", self.component));
        let mut o = String::new();
        let _ = write!(
            o,
            "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"{x0:.0} {y0:.0} {w:.0} {h:.0}\" width=\"{w:.0}\" height=\"{h:.0}\" role=\"img\" aria-label=\"{title}\" font-family=\"system-ui, sans-serif\" font-size=\"11\"><title>{title}</title><defs><marker id=\"arrow\" viewBox=\"0 0 10 10\" refX=\"9\" refY=\"5\" markerWidth=\"7\" markerHeight=\"7\" orient=\"auto-start-reverse\"><path d=\"M0 0L10 5L0 10z\" fill=\"#555\"/></marker></defs>"
        );
        o.push_str(&paths);
        for (i, n) in self.nodes.iter().enumerate() {
            let (cx, cy) = center[i];
            let left = cx - widths[i] / 2.0;
            let id = esc(&n.id);
            let _ = write!(
                o,
                "<rect data-node=\"{id}\" x=\"{left:.1}\" y=\"{:.1}\" width=\"{:.1}\" height=\"{NODE_H}\" rx=\"8\" fill=\"{}\" stroke=\"#222\" stroke-width=\"{}\"/><text data-node=\"{id}\" x=\"{cx:.1}\" y=\"{:.1}\" text-anchor=\"middle\" font-size=\"12\" font-weight=\"600\" fill=\"#111\">{}</text>",
                cy - NODE_H / 2.0,
                widths[i],
                if n.start { "#e8f0fe" } else { "#fff" },
                if n.start { 2 } else { 1 },
                cy + 4.0,
                esc(&n.label)
            );
            if n.start {
                let _ = write!(
                    o,
                    "<circle cx=\"{:.1}\" cy=\"{cy:.1}\" r=\"4\" fill=\"#222\"/><path d=\"M{:.1} {cy:.1}L{left:.1} {cy:.1}\" stroke=\"#222\" marker-end=\"url(#arrow)\"/>",
                    left - 28.0,
                    left - 28.0
                );
            }
        }
        o.push_str(&labels);
        for (i, line) in note_lines.iter().enumerate() {
            let _ = write!(
                o,
                "<text x=\"{PAD}\" y=\"{:.1}\" font-size=\"11\" fill=\"{}\">{}</text>",
                notes_top + 12.0 + i as f64 * 16.0,
                if line.starts_with("Truncated") {
                    "#b3261e"
                } else {
                    "#555"
                },
                esc(line)
            );
        }
        o.push_str("</svg>");
        o
    }
}
