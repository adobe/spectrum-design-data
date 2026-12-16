// Copyright 2026 Adobe. All rights reserved.
import { Skeleton, Text } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { PAGE_BODY_CLASS } from "./PageHeader";
import "./PageSkeleton.css";

const titleStyles = style({ font: "heading-xl" });
const lineStyles = style({ font: "body" });

/**
 * Placeholder shapes shown while a page or part of a page loads. It fades in after a short delay,
 * so loads that finish quickly never show it. `page` matches a top-level page's padding and
 * header; `content` fills a region inside a page.
 */
export function PageSkeleton({
  variant = "page",
  label = "Loading page",
}: {
  variant?: "page" | "content";
  label?: string;
}) {
  const pageClass = variant === "page" ? ` ${PAGE_BODY_CLASS}` : "";
  return (
    <div
      className={`pageSkeleton${pageClass}`}
      data-component="PageSkeleton"
      data-variant={variant}
      role="status"
      aria-label={label}
    >
      <Skeleton isLoading>
        {variant === "page" && (
          <div className="studioPageHeader">
            <div className="studioPageHeading">
              <Text styles={titleStyles}>Page title placeholder</Text>
              <Text styles={lineStyles}>
                A short description of this page and what it holds
              </Text>
            </div>
          </div>
        )}
        <Text styles={lineStyles}>Section heading placeholder</Text>
      </Skeleton>
      <div className="pageSkeletonBlocks">
        <div className="pageSkeletonBlock" />
        <div className="pageSkeletonBlock" />
        <div className="pageSkeletonBlock" />
      </div>
    </div>
  );
}
