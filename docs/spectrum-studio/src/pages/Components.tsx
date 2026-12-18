// Copyright 2026 Adobe. All rights reserved.
import { useAtom, useAtomValue } from "jotai";
import { useCallback, useState } from "react";
import {
  AuthoringBreadcrumbs,
  AuthoringCardView,
} from "../components/AuthoringCards";
import {
  EditablePageDescription,
  PAGE_BODY_CLASS,
  PageHeader,
} from "../components/PageHeader";
import { componentsDocumentAtom } from "../features/components/documentState";
import { componentDetailOpenAtom } from "../features/components/visualState";
import { ComponentEditor } from "../views/components/ComponentEditor";
import { ComponentViewPage } from "../views/components/ComponentViewPage";
import { editModeAtom } from "../state/view/editMode";
import "./AuthoringPages.css";

export default function Components() {
  const document = useAtomValue(componentsDocumentAtom);
  const [detailOpen, setDetailOpen] = useAtom(componentDetailOpenAtom);
  const [returnFocus, setReturnFocus] = useState<string | null>(null);
  const editMode = useAtomValue(editModeAtom);
  const clearFocus = useCallback(() => setReturnFocus(null), []);
  const component = document.components.find(
    (entry) => entry.declaration.name === "action-button",
  );
  if (detailOpen && component) {
    const header = (
      <AuthoringBreadcrumbs
        root="Components"
        current={component.declaration.displayName}
        onBack={() => {
          setReturnFocus(component.id);
          setDetailOpen(false);
        }}
      />
    );
    return (
      <div className="authoringPage">
        {editMode ? (
          <ComponentEditor component={component} header={header} />
        ) : (
          <ComponentViewPage component={component} header={header} />
        )}
      </div>
    );
  }
  return (
    <div className={`authoringPage authoringLanding ${PAGE_BODY_CLASS}`}>
      <PageHeader
        title="Components"
        description={
          <EditablePageDescription page="components" title="Components" />
        }
      />
      {component ? (
        <AuthoringCardView
          label="Components"
          focusId={returnFocus}
          onFocused={clearFocus}
          onOpen={() => setDetailOpen(true)}
          cards={[
            {
              id: component.id,
              title: component.declaration.displayName,
              preview: (
                <div className="authoringStructurePreview">
                  {component.declaration.description}
                </div>
              ),
            },
          ]}
        />
      ) : (
        <p>Action button is not present in the current component data.</p>
      )}
    </div>
  );
}
