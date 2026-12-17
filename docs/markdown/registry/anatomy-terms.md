---
title: Anatomy terms
description: "Visible, named parts of components as defined by designers. These are the parts called out in component specification diagrams. Styling surfaces (background, border, etc.) belong in token-objects.json; positional terms (top, bottom, etc.) belong in positions.json. Note: some terms (e.g. button, checkbox, accordion) share an ID with a component registry entry — this is intentional when the same element appears as both a standalone component and a named anatomy part within another component."
source_url: https://opensource.adobe.com/spectrum-design-data/registry/anatomy-terms/
tags:
  - registry
  - anatomy-terms
---


| ID | Label | Description | Aliases |
| --- | --- | --- | --- |
| text | Text | Text content or labels | - |
| control | Control | Interactive control elements like checkboxes or radio buttons | - |
| icon | Icon | Icon elements | alert-icon |
| label | Label | Text labels | - |
| body | Body | Main body or content container | - |
| header | Header | Header section | - |
| footer | Footer | Footer section: the area at the bottom of a component that holds its closing text or controls | - |
| divider | Divider | Dividing line or separator | small-divider |
| handle | Handle | Draggable handle element | - |
| indicator | Indicator | Visual indicator or marker | - |
| track | Track | Track or rail element (e.g., in sliders) | - |
| thumb | Thumb | Draggable thumb element (e.g., in sliders) | - |
| avatar | Avatar | User avatar or profile image | - |
| badge | Badge | Badge or notification indicator | - |
| pill | Pill | Pill-shaped element | - |
| title | Title | Title text element within a component. In a calendar it is the month and year text of each month. | month-and-year, calendar-heading |
| description | Description | Descriptive text element within a component | - |
| row | Row | Table or list row element | - |
| step | Step | Individual step element in a step list or wizard | - |
| counter | Counter | Numeric counter or badge element | - |
| preview | Preview | Preview area or thumbnail within a component | - |
| tip | Tip | Tooltip tip or arrow element | arrow, popover-tip |
| tip-top | Tip (top) | Tip drawn on the top edge of the container, shown for the placement that faces the source from that edge | - |
| tip-bottom | Tip (bottom) | Tip drawn on the bottom edge of the container, shown for the placement that faces the source from that edge | - |
| tip-start | Tip (start) | Tip drawn on the start edge of the container, shown for the placement that faces the source from that edge | - |
| tip-end | Tip (end) | Tip drawn on the end edge of the container, shown for the placement that faces the source from that edge | - |
| selection | Selection | Region of a component that holds selection controls (the plate that holds a card's selection checkbox). The marker on a selected item is selection-indicator | - |
| selection-indicator | Selection indicator | Marker drawn inside an item to show it is selected: the underline of a tab, the selection bar of a side navigation item, the fill and border of a selected segment | underline, selection-bar, indicator, selection |
| media | Media | Media container (image, video) within a component | - |
| ring | Ring | Focus ring or outline indicator | - |
| field | Field | The box of an input component: the bordered or filled area that holds the value and its in-field icons and buttons (text-field, number-field, combo-box, picker, etc.). The labeled whole is the container. | - |
| fill | Fill | Active/completed portion of a track-based component (slider, meter, progress-bar, progress-circle), or the color a color control or preview shows (color handle, color loupe, color slider gradient, swatch) | - |
| value | Value | Displayed data value within a component (numeric readout, selected text, menu item value) | - |
| container | Container | Outer wrapper element of a component (cards, swatch, thumbnail, avatar) | popover-content |
| chevron | Chevron | Directional arrow indicator (disclosure, navigation, drill-in) | - |
| color-loupe | Color Loupe | The color-loupe component when used as an anatomy part of the color handle: a floating magnified preview of the sampled color | - |
| tooltip | Tooltip | The tooltip component when used as an anatomy part of another component (swatch): a floating label shown on hover | - |
| dot | Dot | Small circular indicator element (status-light) | light |
| separator | Separator | Visual separator between items (breadcrumbs) | - |
| line | Line | A one-dimensional mark that divides adjacent content (divider) | - |
| checkmark | Checkmark | Check or confirmation icon element within a component | - |
| box | Box | Rounded square that holds a mark (e.g., a checkbox) | - |
| dash | Dash | Short horizontal bar icon element, e.g. the indeterminate mark of a checkbox | - |
| area | Area | Interactive surface region (color-area gradient surface) | - |
| illustration | Illustration | Decorative or explanatory illustration within a component | - |
| heading | Heading | Heading text element within a component section | - |
| focus-indicator | Focus Indicator | Visual indicator showing keyboard focus state on a component. Named for its intent, not its shape: it may be a ring or a side indicator. Its tokens are focus-indicator color, gap and thickness. | - |
| workflow-icon | Workflow Icon | Standard workflow icon element within a component (distinct from UI icons) | - |
| ui-icon | UI Icon | System UI icon element (chevrons, checkmarks, close icons) within a component | - |
| action-button | Action Button | An action button used as a named part within another component (e.g. tag-group toolbar, tree-view item actions) | - |
| action-menu | Action Menu | Overflow action menu within a component (e.g. action-group overflow) | - |
| button | Button | A button element used as a named anatomy part within another component (e.g. drop-zone CTA, alert-banner action) | - |
| button-group | Button Group | A grouped set of action buttons, typically in dialog footers or coach-mark controls | actions |
| clear-button | Clear Button | Button that removes or clears a value inside a component (the remove control on a tag, the clear control in a search field). React Spectrum ClearButton; an in-field button. | - |
| close-button | Close Button | Dismiss or close button element within a component (dialogs, alerts, tags, panels) | - |
| back-button | Back Button | Back-navigation button within a panel or multi-step component | - |
| hold-icon | Hold Icon | Small indicator icon on action-button signaling a hold interaction is available | - |
| actions | Actions | Group of action controls within a list item, tree node, accordion header or tag group (action buttons, icon buttons) | direct-actions |
| list-item | List Item | Individual row within a list-view component | - |
| menu-item | Menu Item | Individual selectable item within a menu | - |
| section-header | Section Header | Label separating a named group of items within a menu or list-view | - |
| section-divider | Section Divider | Visual line separating sections within a menu or list | - |
| section-description | Section Description | Optional descriptive text accompanying a menu or list section header | - |
| drill-in-chevron | Drill-in Chevron | Chevron icon indicating a sub-menu or drill-in navigation action on a menu item | - |
| link-out-icon | Link-out Icon | Icon indicating a menu item opens an external link in a new context | - |
| thumbnail | Thumbnail | Small image preview element used as a named part within list, menu, or card components | - |
| checkbox | Checkbox | Checkbox control used as a named anatomy part within another component (list-view, cards, tree-view) | - |
| switch | Switch | Toggle switch used as a named anatomy part within another component (e.g. menu item) | - |
| popover | Popover | Popover shell used as a named anatomy part within another component (menu, contextual-help, date-picker) | - |
| help-text | Help Text | Instructional or error message text displayed below a form field | - |
| character-count | Character Count | Remaining-character counter shown in text-field and text-area components | - |
| necessity-indicator | Necessity Indicator | Label or asterisk indicating whether a field is required or optional (field-label, combo-box) | required-asterisk, required-text |
| validation-marker | Validation Marker | Icon or mark indicating valid input state on a form field | validation-icon |
| error-icon | Error Icon | Icon indicating an error state on a form field (text-field, picker, number-field) | - |
| placeholder | Placeholder | Placeholder text shown in a form field before a value is selected or entered | - |
| in-field-button | In-field Button | Button rendered inside a field element (e.g. clear button in search-field, calendar trigger in date-picker) | - |
| in-field-progress-circle | In-field Progress Circle | Progress circle rendered inside a field element to indicate a loading state (e.g. in picker, combo-box, text-field) | - |
| leading-icon | Leading Icon | Icon placed at the leading (start) edge inside a field (e.g. search icon in search-field) | - |
| opacity-checkerboard | Opacity checkerboard | Checkerboard pattern drawn behind transparent content (a color handle fill, a color slider track, a thumbnail image). Also a component of its own | - |
| prefix | Prefix | Non-interactive text placed before the value inside a field (e.g. a currency symbol or protocol) | - |
| field-label | Field Label | Field label component used as a named anatomy part within a group component (checkbox-group, radio-group, tag-field) | - |
| number-field | Number Field | Number field component used as a named anatomy part (slider editable value) | - |
| input | Input | The actual input control(s) associated with a field-label component | - |
| menu-container | Menu Container | Container element that holds the dropdown menu in picker and combo-box | - |
| date-field | Date Field | Date input component. date-picker keeps its own copy of the field parts rather than embedding a date-field | - |
| time-field | Time Field | Time input component. date-picker keeps its own copy of the field parts rather than embedding a time-field | - |
| calendar | Calendar | Calendar component used as an anatomy part within a date-picker (nested in its popover). Also called RangeCalendar when it selects a range, or the calendar popover when it sits in a date-picker's popover. | range-calendar, calendar-popover |
| day | Day | One date cell of a calendar | - |
| month | Month | One month of a calendar: its header, weekday grid and day grid | calendar-grid |
| month-header | Month Header | Row above a calendar month's grids: the previous button, the month title and the next button | - |
| weekday-grid | Weekday Grid | Grid of the weekday labels above a calendar month's day grid | calendar-grid-header |
| day-grid | Day Grid | Grid of the day cells of one calendar month | calendar-grid-body |
| weekday-label | Weekday Label | Single-letter weekday heading above a calendar's day grid | - |
| range-fill | Range Fill | Highlight band behind the days between the two ends of a selected date range | highlight-fill, selection-background |
| day-fill | Day Fill | Circle behind the day number of a calendar day: the selected, hover, keyboard-focus and error fill | day-circle, day-background |
| current-day-indicator | Current Day Indicator | Marker that sets today's cell apart in a calendar | - |
| unavailable-indicator | Unavailable Indicator | Line struck through the day number of an unavailable calendar day | strikethrough |
| previous-button | Previous Button | Quiet action button that moves a calendar to the previous month | - |
| next-button | Next Button | Quiet action button that moves a calendar to the next month | - |
| segmented-control-item | Segmented Control Item | Individual selectable item within a segmented-control component | - |
| color-area | Color Area | The color-area component when used as an embedded anatomy part within another component (e.g. the color gradient area inside a color-wheel) | - |
| color-handle | Color Handle | Draggable handle element in color picker components (color-area, color-slider, color-wheel) | - |
| swatch | Swatch | Individual color swatch element used as an anatomy part within a swatch-group | - |
| tag | Tag | Tag element used as an anatomy part within tag-group and tag-field | - |
| text-area | Text Area | Scrollable text input region used as an anatomy part within tag-field | - |
| image | Image | Image element used as a named anatomy part within thumbnail, avatar, or dialog components. A gradient or photo that fills the same area is the same part | - |
| link | Link | Inline link element used as a named anatomy part within contextual-help or similar components | - |
| overlay | Overlay | Semi-transparent backdrop behind a modal dialog (alert-dialog, standard-dialog, takeover-dialog); a top-level part that owns the overlay color and opacity | underlay, modal-overlay |
| header-area | Header Area | Distinct header region within a dialog or panel component | - |
| body-area | Body Area | Main content region within a dialog, panel, or in-line-alert component | - |
| footer-area | Footer Area | Distinct footer region within a dialog or card component | - |
| header-content | Header Content | Optional content placed within the header area of a dialog or panel | - |
| footer-content | Footer Content | Optional content placed within the footer area of a dialog | - |
| cover-image | Cover Image | Large decorative image at the top of a standard dialog or coach mark | - |
| keyboard-shortcut | Keyboard Shortcut | Hint that shows the keyboard shortcut of an action (coach-mark) | - |
| primary-action | Primary Action | Primary call-to-action button within a dialog or alert component | - |
| secondary-action | Secondary Action | Secondary action button within a dialog component | - |
| cancel-action | Cancel Action | Cancel or dismiss action button within a dialog component | - |
| column-header | Column Header | Header cell of a table column, typically containing a label and optional sort control | - |
| sort-icon | Sort Icon | Icon indicating sort direction on a table column header | - |
| column-divider | Column Divider | Vertical separator between table columns | - |
| row-divider | Row Divider | Horizontal separator between table rows | - |
| cell | Cell | Individual data cell within a table row | - |
| preview-well | Preview Well | Preview/asset display area within a card component | - |
| metadata | Metadata | Supplemental metadata content area within a card component | - |
| accordion | Accordion | Accordion component used as an anatomy part within a panel (standard-panel) | - |
| tab-item | Tab Item | Individual tab button within a tabs component | tab |
| breadcrumb-item | Breadcrumb Item | Individual item in a breadcrumbs navigation trail | - |
| breadcrumb-title | Breadcrumb Title | Current-page title element at the end of a breadcrumbs trail | - |
| truncated-menu | Truncated Menu | Overflow menu replacing collapsed breadcrumb items when space is limited | - |
| container-divider | Container Divider | Divider that opens a list of items, drawn once on the container above the first item (distinct from the divider each item draws at its own end) | - |
| accordion-item | Accordion Item | Individual collapsible section within an accordion component | - |
| item | Item | Generic individual item element within a list, navigation, or container component (use a more specific term such as accordion-item, list-item, or tab-item where available) | - |
| tree-view-item | Tree View Item | Individual node element within a tree-view component | - |
| disclosure-button | Disclosure Button | Interactive collapse/expand button on a tree-view or side-navigation item, with its own states | - |
| context-area | Context Area | Optional icon or thumbnail context slot on the leading edge of a tree-view item | - |
| user-image | User Image | User profile photo displayed within an avatar component | - |
| initials | Initials | Text initials displayed in an avatar when no image is available | - |
| guest-icon | Guest Icon | Icon displayed in an avatar representing an unauthenticated guest user | - |
| disclosure-triangle | Disclosure Triangle | Expand/collapse indicator for accordion, tree, or disclosure components | - |
| picker | Picker | Dropdown trigger area — the visible affordance, not the overlay | - |
| progress-bar | Progress Bar | Visual progress fill track indicating completion level | - |
| content | Content | The main content area of a component | - |
| visual | Visual | A leading visual element such as an icon or thumbnail | - |
| action | Action | An interactive action affordance | - |
| navigation | Navigation | A navigation control or affordance | - |
| disclosure | Disclosure | An expand/collapse affordance | - |
| content-area | Content area | The container region that wraps a component's main content | - |
| disclosure-indicator | Disclosure indicator | A visual affordance showing expand/collapse state | - |
| disclosure-icon | Disclosure icon | An icon affordance showing expand/collapse state | - |
| segment | Segment | One editable unit of a segmented field (the day, month or year of a date; the hour or minute of a time) | Placeholder cell, DateSegment |
| drag-handle | Drag handle | A grip affordance for dragging: moves a panel or bar (standard-panel, bar-panel) or reorders an item in a list | gripper |
| in-field-stepper | In-field stepper | A stepper control embedded within a field element (e.g. number-field) | stepper |
| banner | Banner | A pill or strip of text drawn over a component to announce a state (drop-zone replace message); not the alert-banner component | Drop info, replace message |
| pagination | Pagination | Paged-navigation indicator element (e.g. step dots, step count text or a page indicator) | - |
| slash | Slash | Diagonal line element indicating an unavailable or crossed-out state (e.g. swatch) | - |
| light-tile | Light tile | The lighter of the two alternating tiles of an opacity checkerboard | - |
| dark-tile | Dark tile | The darker of the two alternating tiles of an opacity checkerboard | - |
| square | Square | Square-shaped anatomy element (e.g. checkerboard tile) | - |
| well | Well | Recessed background area within a component (e.g. card) | - |
| bar | Bar | Linear anatomy element used to represent a value or range | - |
| action-group | Action Group | Group of action buttons as a named part of a larger component (action-bar) | - |
| avatars | Avatars | Host of the overlapping avatars in an avatar-group | - |
| item-counter | Item Counter | Text showing how many items are selected (action-bar) | - |
| options | Options | Host of the repeated checkbox or radio button options in checkbox-group and radio-group | - |
| tags | Tags | Host of the wrapping row of tags in a tag-group | - |
| column-header-row | Column Header Row | Header row of a table that holds the column headers | - |
| row-checkbox | Row Checkbox | Selection checkbox within a table row | - |
| header-row-checkbox | Header Row Checkbox | Select-all checkbox within the header row of a table | - |
| trailing-accessory-area | Trailing Accessory Area | Trailing area of an item for accessory content such as counts or actions | - |

