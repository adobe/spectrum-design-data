// Copyright 2026 Adobe. All rights reserved.

//! Markdown rendering of a built spec-sheet model (the JSON `build_sheet` returns). Reads the
//! model only: no dataset, no clock, so the same sheet gives the same text.

use serde_json::Value;

fn text<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(Value::as_str).unwrap_or("")
}

fn list<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    v.get(key)
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
}

fn prose(s: &str) -> String {
    s.replace('[', "\\[").replace('*', "\\*")
}

fn cell(s: &str) -> String {
    let flat = s.split_whitespace().collect::<Vec<_>>().join(" ");
    flat.replace('\\', "\\\\")
        .replace('|', "\\|")
        .replace('<', "&lt;")
}

fn scalar(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Object(m) if m.len() == 1 && m.contains_key("alias") => {
            format!("alias {}", scalar(&m["alias"]))
        }
        Value::Object(m) => m
            .iter()
            .map(|(k, x)| format!("{k}: {}", scalar(x)))
            .collect::<Vec<_>>()
            .join(", "),
        other => other.to_string(),
    }
}

fn table(out: &mut String, columns: &[String], rows: &[Vec<String>]) {
    out.push_str(&format!("| {} |\n", columns.join(" | ")));
    out.push_str(&format!("| {} |\n", vec!["---"; columns.len()].join(" | ")));
    for row in rows {
        let cells: Vec<String> = row.iter().map(|c| cell(c)).collect();
        out.push_str(&format!("| {} |\n", cells.join(" | ")));
    }
    out.push('\n');
}

fn bullets(out: &mut String, label: Option<&str>, items: &[Value]) {
    if items.is_empty() {
        return;
    }
    if let Some(l) = label {
        out.push_str(&format!("**{l}**\n\n"));
    }
    for i in items {
        out.push_str(&format!("* {}\n", prose(i.as_str().unwrap_or(""))));
    }
    out.push('\n');
}

fn section_block(out: &mut String, b: &Value) {
    let title = text(b, "title");
    if !title.is_empty() {
        out.push_str(&format!("### {title}\n\n"));
    }
    match text(b, "kind") {
        "prose" => {
            for p in list(b, "paragraphs") {
                out.push_str(&format!("{}\n\n", prose(p.as_str().unwrap_or(""))));
            }
            bullets(out, None, list(b, "bullets"));
            bullets(out, Some("Do"), list(b, "do"));
            bullets(out, Some("Don't"), list(b, "dont"));
        }
        "table" => {
            let cols: Vec<String> = list(b, "columns")
                .iter()
                .map(|c| cell(c.as_str().unwrap_or("")))
                .collect();
            let rows: Vec<Vec<String>> = list(b, "rows")
                .iter()
                .map(|r| {
                    r.as_array()
                        .map(|r| r.iter().map(|c| c.as_str().unwrap_or("").into()).collect())
                        .unwrap_or_default()
                })
                .collect();
            table(out, &cols, &rows);
        }
        "gallery" => {
            if !text(b, "caption").is_empty() {
                out.push_str(&format!("{}\n\n", prose(text(b, "caption"))));
            }
            let titles: Vec<Value> = list(b, "items")
                .iter()
                .map(|i| Value::String(text(i, "title").into()))
                .collect();
            bullets(out, None, &titles);
        }
        "diagram" => {
            if !text(b, "caption").is_empty() {
                out.push_str(&format!("{}\n\n", prose(text(b, "caption"))));
            }
        }
        "placeholder" => out.push_str(&format!("*Placeholder: {}*\n\n", text(b, "hint"))),
        _ => {}
    }
}

fn measurement_block(out: &mut String, b: &Value) {
    out.push_str(&format!("### {}\n\n", text(b, "title")));
    bullets(out, None, list(b, "notes"));
    let rows: Vec<Vec<String>> = list(b, "rows")
        .iter()
        .flat_map(|row| {
            let when = row
                .get("conditions")
                .map(scalar)
                .filter(|s| !s.is_empty())
                .unwrap_or_default();
            list(row, "items")
                .iter()
                .map(|i| {
                    let t = &i["token"];
                    let values = i
                        .get("values")
                        .and_then(Value::as_object)
                        .map(|m| {
                            if m.len() == 1 && m.contains_key("value") {
                                return scalar(&m["value"]);
                            }
                            m.iter()
                                .map(|(k, v)| format!("{k}: {}", scalar(v)))
                                .collect::<Vec<_>>()
                                .join(", ")
                        })
                        .unwrap_or_default();
                    let states: Vec<&str> =
                        list(i, "states").iter().filter_map(Value::as_str).collect();
                    vec![
                        when.clone(),
                        text(i, "label").into(),
                        text(t, "property").into(),
                        format!("`{}`", text(t, "name")),
                        text(i, "size").into(),
                        states.join(", "),
                        values,
                    ]
                })
                .collect::<Vec<_>>()
        })
        .collect();
    if rows.is_empty() {
        out.push_str("No token rows.\n\n");
        return;
    }
    let cols: Vec<String> = [
        "When", "Label", "Property", "Token", "Size", "States", "Values",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    table(out, &cols, &rows);
}

/// Render one sheet as Markdown: title, sections in template order, then the token tables per page.
pub fn render_markdown(sheet: &Value) -> String {
    let name = match text(sheet, "displayName") {
        "" => text(sheet, "component"),
        n => n,
    };
    let mut out = format!("# {name} spec sheet\n\n");
    out.push_str(&format!(
        "* Component: `{}`\n* Size: {}\n* Visual recipe: {}\n",
        text(sheet, "component"),
        text(sheet, "size"),
        if sheet["visual"].as_bool().unwrap_or(false) {
            "yes"
        } else {
            "no"
        }
    ));
    if sheet["subcomponent"].as_bool().unwrap_or(false) {
        out.push_str("* Subcomponent: yes\n");
    }
    let used: Vec<&str> = list(sheet, "usedIn")
        .iter()
        .filter_map(Value::as_str)
        .collect();
    if !used.is_empty() {
        out.push_str(&format!("* Used in: {}\n", used.join(", ")));
    }
    out.push('\n');
    for s in list(sheet, "sections") {
        out.push_str(&format!("## {}\n\n", text(s, "title")));
        for b in list(s, "blocks") {
            section_block(&mut out, b);
        }
    }
    for p in list(sheet, "pages") {
        out.push_str(&format!("## {}\n\n", text(p, "title")));
        for b in list(p, "blocks") {
            measurement_block(&mut out, b);
        }
    }
    while out.ends_with("\n\n") {
        out.pop();
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn sample() -> Value {
        json!({
            "component": "x-button", "displayName": "X button", "visual": true, "size": "m",
            "sections": [{"key": "usage", "title": "Usage", "blocks": [
                {"kind": "prose", "title": "When", "paragraphs": ["Use it."], "do": ["Label it"], "dont": ["Nest it"]},
                {"kind": "placeholder", "title": "Hand", "hint": "Fill in."}]}],
            "pages": [{"title": "Color", "blocks": [{
                "title": "default", "notes": ["n1"],
                "rows": [{"conditions": {"variant": "accent"}, "items": [{
                    "label": "Fill", "size": null, "states": ["hover"],
                    "token": {"name": "a|b", "uuid": null, "property": "background-color"},
                    "values": {"light": "#fff", "dark": {"alias": "gray-100"}}}]}]}]}]
        })
    }

    #[test]
    fn renders_sections_and_token_rows() {
        let md = render_markdown(&sample());
        assert!(md.starts_with("# X button spec sheet\n"));
        assert!(md.contains("**Do**\n\n* Label it\n"));
        assert!(md.contains("*Placeholder: Fill in.*"));
        assert!(md.contains(
            "| variant: accent | Fill | background-color | `a\\|b` |  | hover | light: #fff, dark: alias gray-100 |"
        ));
        assert!(md.ends_with("|\n"));
    }

    fn full() -> Value {
        json!({
            "component": "y", "visual": false, "size": "m", "subcomponent": true,
            "usedIn": ["a", "b"],
            "sections": [{"key": "usage", "title": "Usage", "blocks": [
                {"kind": "gallery", "title": "Gal", "caption": "Cap [x] *y*",
                 "items": [{"title": "One"}, {"title": "Two"}]},
                {"kind": "table", "title": "T", "columns": ["A|B"],
                 "rows": [["line one\n  line two <b>"]]},
                {"kind": "prose", "title": "P", "paragraphs": ["see [a] and *b*"],
                 "bullets": ["[c] *d*"]}]}],
            "pages": [{"title": "Pg", "blocks": [
                {"title": "Empty", "rows": []},
                {"title": "Single", "rows": [{"conditions": {}, "items": [{
                    "label": "L", "token": {"name": "n", "uuid": null, "property": "p"},
                    "values": {"value": "4px"}}]}]}]}]
        })
    }

    #[test]
    fn escapes_flattens_and_covers_every_block_kind() {
        let md = render_markdown(&full());
        assert!(md.starts_with("# y spec sheet\n"));
        assert!(md.contains("* Subcomponent: yes\n"));
        assert!(md.contains("* Used in: a, b\n"));
        assert!(md.contains("* One\n* Two\n"));
        assert!(md.contains("Cap \\[x] \\*y\\*\n"));
        assert!(md.contains("see \\[a] and \\*b\\*\n"));
        assert!(md.contains("* \\[c] \\*d\\*\n"));
        assert!(md.contains("| A\\|B |\n"));
        assert!(md.contains("| line one line two &lt;b> |\n"));
        assert!(md.contains("### Empty\n\nNo token rows.\n"));
        assert!(md.contains("|  | L | p | `n` |  |  | 4px |\n"));
    }

    #[test]
    fn is_deterministic() {
        assert_eq!(render_markdown(&sample()), render_markdown(&sample()));
    }
}
