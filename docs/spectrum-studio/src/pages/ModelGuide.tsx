// Copyright 2026 Adobe. All rights reserved.
import guideHtml from "../views/model-guide/component-model-guide.html?raw";

export default function ModelGuide() {
  return (
    <div className="pageMainContent" data-component="ModelGuide">
      <iframe
        title="Component model guide"
        srcDoc={guideHtml}
        sandbox="allow-scripts"
        style={{ border: 0, width: "100%", height: "100%", minHeight: "100vh" }}
      />
    </div>
  );
}
