/*
Copyright 2026 Adobe. All rights reserved.
This file is licensed to you under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License. You may obtain a copy
of the License at http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software distributed under
the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
OF ANY KIND, either express or implied. See the License for the specific language
governing permissions and limitations under the License.
*/

/**
 * Add the Spectrum CSS table classes to every table in the HTML. A tag that
 * already has a class attribute (for example a page that styles its own
 * table) ends up with one merged class attribute, never two.
 */
export function spectrumTables(content) {
  return content
    .replace(
      /<table(\s|>)/g,
      '<table class="spectrum-Table spectrum-Table--sizeM"$1',
    )
    .replace(/<thead(\s|>)/g, '<thead class="spectrum-Table-head"$1')
    .replace(/<th(\s|>)/g, '<th class="spectrum-Table-headCell"$1')
    .replace(/<tbody(\s|>)/g, '<tbody class="spectrum-Table-body"$1')
    .replace(/<td(\s|>)/g, '<td class="spectrum-Table-cell"$1')
    .replace(
      /<tbody class="spectrum-Table-body">\s*<tr>(\s*)<td/g,
      '<tbody class="spectrum-Table-body">\n<tr class="spectrum-Table-row">$1<td',
    )
    .replace(
      /(<\/tr>\s*)<tr>(\s*)<td/g,
      '$1<tr class="spectrum-Table-row">$2<td',
    )
    .replace(
      /<(table|thead|tbody|tr|th|td)\b([^>]*?)\sclass="([^"]*)"([^>]*?)\sclass="([^"]*)"/g,
      '<$1$2 class="$3 $5"$4',
    );
}
