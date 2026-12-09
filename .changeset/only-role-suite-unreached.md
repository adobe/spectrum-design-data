---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-spec": patch
---

`design-data behavior test <component>` now still reports a role-suite vector that
names that component when no part of its contract has the suite's role.
Selecting another component still skips the check. The behavior contract spec
now says so.
