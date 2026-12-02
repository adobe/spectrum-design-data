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

use super::explore::Graph;

const CHAR_W: f64 = 6.6;
const NODE_H: f64 = 34.0;
const ROW_GAP: f64 = 70.0;
const PAD: f64 = 40.0;

fn esc(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn text_w(s: &str) -> f64 {
    s.chars().count() as f64 * CHAR_W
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
            for e in self.edges.iter().filter(|e| index.get(e.from.as_str()) == Some(&n)) {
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
        let widths: Vec<f64> = self
            .nodes
            .iter()
            .map(|n| (text_w(&n.label) + 28.0).max(96.0))
            .collect();
        let label_w = self
            .edges
            .iter()
            .map(|e| text_w(&e.label))
            .fold(0.0, f64::max)
            .min(300.0);
        let col_gap = 90.0 + label_w * 0.6;
        let mut col_w = vec![0.0f64; layers];
        let mut rows = vec![0usize; layers];
        let mut slot = vec![0usize; self.nodes.len()];
        for (i, &l) in layer.iter().enumerate() {
            col_w[l] = col_w[l].max(widths[i]);
            slot[i] = rows[l];
            rows[l] += 1;
        }
        let tallest = rows.iter().copied().max().unwrap_or(1).max(1);
        let mut col_x = vec![PAD; layers];
        for l in 1..layers {
            col_x[l] = col_x[l - 1] + col_w[l - 1] + col_gap;
        }
        let height = PAD * 2.0 + 30.0 + (tallest as f64 - 1.0) * ROW_GAP * 1.4 + NODE_H;
        let center: Vec<(f64, f64)> = (0..self.nodes.len())
            .map(|i| {
                let l = layer[i];
                let span = (rows[l] as f64 - 1.0) * ROW_GAP * 1.4;
                let top = PAD + 30.0 + ((tallest as f64 - 1.0) * ROW_GAP * 1.4 - span) / 2.0;
                (
                    col_x[l] + col_w[l] / 2.0,
                    top + slot[i] as f64 * ROW_GAP * 1.4 + NODE_H / 2.0,
                )
            })
            .collect();
        let width = col_x[layers - 1] + col_w[layers - 1] + PAD;
        let width = width.max(320.0);

        let mut note_lines: Vec<String> = self.notes.clone();
        for b in &self.blocked {
            note_lines.push(format!("Ignored unless {}: {}.", b.unless, b.intent));
        }
        let notes_h = note_lines.len() as f64 * 18.0 + if note_lines.is_empty() { 0.0 } else { 16.0 };
        let total_h = height + notes_h;

        let mut o = String::new();
        let _ = write!(
            o,
            "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 {w:.0} {h:.0}\" width=\"{w:.0}\" height=\"{h:.0}\" role=\"img\" aria-label=\"{t}\" font-family=\"system-ui, sans-serif\" font-size=\"11\">",
            w = width,
            h = total_h,
            t = esc(&format!("State diagram of {}", self.component)),
        );
        let _ = write!(
            o,
            "<title>{}</title><defs><marker id=\"arrow\" viewBox=\"0 0 10 10\" refX=\"9\" refY=\"5\" markerWidth=\"7\" markerHeight=\"7\" orient=\"auto-start-reverse\"><path d=\"M0 0L10 5L0 10z\" fill=\"#555\"/></marker></defs>",
            esc(&format!("State diagram of {}", self.component))
        );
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
        let mut pair: HashMap<(usize, usize), usize> = HashMap::new();
        let mut labels = String::new();
        for e in &self.edges {
            let (Some(&a), Some(&b)) = (index.get(e.from.as_str()), index.get(e.to.as_str())) else {
                continue;
            };
            let n = pair.entry((a, b)).or_insert(0);
            let k = *n;
            *n += 1;
            let dash = if e.kind == "host" {
                " stroke-dasharray=\"5 3\" stroke=\"#2f7d4f\""
            } else {
                " stroke=\"#555\""
            };
            let color = if e.kind == "host" { "#2f7d4f" } else { "#222" };
            if a == b {
                let (cx, cy) = center[a];
                let top = cy - NODE_H / 2.0;
                let lift = 26.0 + k as f64 * 16.0;
                let _ = write!(
                    o,
                    "<path d=\"M{:.1} {:.1}C{:.1} {:.1} {:.1} {:.1} {:.1} {:.1}\" fill=\"none\"{} marker-end=\"url(#arrow)\"/>",
                    cx - 12.0,
                    top,
                    cx - 22.0,
                    top - lift,
                    cx + 22.0,
                    top - lift,
                    cx + 12.0,
                    top,
                    dash
                );
                let _ = write!(
                    labels,
                    "<text x=\"{:.1}\" y=\"{:.1}\" text-anchor=\"middle\" fill=\"{}\" stroke=\"#fff\" stroke-width=\"3\" paint-order=\"stroke\">{}</text>",
                    cx,
                    top - lift - 4.0,
                    color,
                    esc(&e.label)
                );
                continue;
            }
            let (ca, cb) = (center[a], center[b]);
            let p0 = rect_edge(a, cb);
            let p2 = rect_edge(b, ca);
            let (dx, dy) = (p2.0 - p0.0, p2.1 - p0.1);
            let len = (dx * dx + dy * dy).sqrt().max(1.0);
            let (nx, ny) = (-dy / len, dx / len);
            let side = if k % 2 == 0 { 1.0 } else { -1.0 };
            let bend = 28.0 + (k as f64 / 2.0).floor() * 22.0;
            let bend = if a > b { bend } else { bend };
            let off = side * bend;
            let c = ((p0.0 + p2.0) / 2.0 + nx * off * 2.0, (p0.1 + p2.1) / 2.0 + ny * off * 2.0);
            let _ = write!(
                o,
                "<path d=\"M{:.1} {:.1}Q{:.1} {:.1} {:.1} {:.1}\" fill=\"none\"{} marker-end=\"url(#arrow)\"/>",
                p0.0, p0.1, c.0, c.1, p2.0, p2.1, dash
            );
            let mid = (
                0.25 * p0.0 + 0.5 * c.0 + 0.25 * p2.0,
                0.25 * p0.1 + 0.5 * c.1 + 0.25 * p2.1,
            );
            let _ = write!(
                labels,
                "<text x=\"{:.1}\" y=\"{:.1}\" text-anchor=\"middle\" fill=\"{}\" stroke=\"#fff\" stroke-width=\"3\" paint-order=\"stroke\">{}</text>",
                mid.0,
                mid.1 - 3.0,
                color,
                esc(&e.label)
            );
        }
        for (i, n) in self.nodes.iter().enumerate() {
            let (cx, cy) = center[i];
            let _ = write!(
                o,
                "<rect x=\"{:.1}\" y=\"{:.1}\" width=\"{:.1}\" height=\"{}\" rx=\"8\" fill=\"{}\" stroke=\"#222\" stroke-width=\"{}\"/><text x=\"{:.1}\" y=\"{:.1}\" text-anchor=\"middle\" font-size=\"12\" font-weight=\"600\" fill=\"#111\">{}</text>",
                cx - widths[i] / 2.0,
                cy - NODE_H / 2.0,
                widths[i],
                NODE_H,
                if n.start { "#e8f0fe" } else { "#fff" },
                if n.start { 2 } else { 1 },
                cx,
                cy + 4.0,
                esc(&n.label)
            );
            if n.start {
                let _ = write!(
                    o,
                    "<circle cx=\"{:.1}\" cy=\"{:.1}\" r=\"4\" fill=\"#222\"/><path d=\"M{:.1} {:.1}L{:.1} {:.1}\" stroke=\"#222\" marker-end=\"url(#arrow)\"/>",
                    cx - widths[i] / 2.0 - 24.0,
                    cy,
                    cx - widths[i] / 2.0 - 24.0,
                    cy,
                    cx - widths[i] / 2.0,
                    cy
                );
            }
        }
        o.push_str(&labels);
        for (i, line) in note_lines.iter().enumerate() {
            let _ = write!(
                o,
                "<text x=\"{PAD}\" y=\"{:.1}\" fill=\"{}\">{}</text>",
                height + 8.0 + i as f64 * 18.0,
                if line.starts_with("Truncated") { "#b3261e" } else { "#555" },
                esc(line)
            );
        }
        o.push_str("</svg>");
        o
    }
}
