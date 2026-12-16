// Copyright 2026 Adobe. All rights reserved.
import {
  Content,
  Heading,
  InlineAlert,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
} from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { TaxonomyView } from "../views/registry/TaxonomyView";
import { useAtomValue } from "jotai";
import { persistenceIssuesAtom } from "../state/persist";
import { editModeAtom } from "../state/view/editMode";
import { CategoryIcon } from "../components/CategoryIcon";
import { PAGE_BODY_CLASS, PageHeader } from "../components/PageHeader";

const pageStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 24,
  height: "full",
  minHeight: 0,
  overflow: "auto",
});
const tabPanelStyles = style({ marginTop: 16, minWidth: 0 });
// In View mode the Token terms page scrolls itself, so the tabs fill the page height.
const viewTabsStyles = style({ flexGrow: 1, minHeight: 0 });

export default function Registry() {
  const issues = useAtomValue(persistenceIssuesAtom);
  const editing = useAtomValue(editModeAtom);
  return (
    <div className="pageMainContent" data-component="Registry">
      <div className={`${pageStyles} ${PAGE_BODY_CLASS}`}>
        <PageHeader
          title="Registry"
          description="Categories and terms used to name and organize your tokens."
        />
        {issues.map((issue) => (
          <InlineAlert key={issue} variant="negative">
            <Heading>Stored data needs attention</Heading>
            <Content>{issue}</Content>
          </InlineAlert>
        ))}
        <Tabs
          density="compact"
          aria-label="Registry sections"
          disabledKeys={["components"]}
          styles={editing ? undefined : viewTabsStyles}
        >
          <TabList>
            <Tab id="taxonomy">
              <CategoryIcon category="tokens" />
              <Text>Token terms</Text>
            </Tab>
            <Tab id="components">
              <CategoryIcon category="components" />
              <Text>Component terms</Text>
            </Tab>
          </TabList>
          <TabPanel styles={tabPanelStyles} id="taxonomy">
            <TaxonomyView />
          </TabPanel>
        </Tabs>
      </div>
    </div>
  );
}
