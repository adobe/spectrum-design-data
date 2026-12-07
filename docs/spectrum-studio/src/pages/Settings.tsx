// Copyright 2026 Adobe. All rights reserved.
import { PAGE_BODY_CLASS, PageHeader } from "../components/PageHeader";
import { ContentArea } from "../views/ContentArea";

export default function Settings() {
  return (
    <div className="pageMainContent">
      <div className={PAGE_BODY_CLASS}>
        <PageHeader title="Settings" />
        <ContentArea />
      </div>
    </div>
  );
}
