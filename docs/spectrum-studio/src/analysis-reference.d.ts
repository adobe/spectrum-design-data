// Copyright 2026 Adobe. All rights reserved.
declare module "virtual:analysis-reference" {
  const url: string;
  export default url;
}
declare module "virtual:analysis-report" {
  /** Undefined in a production build made before the report was generated. */
  const url: string | undefined;
  export default url;
}
declare module "virtual:studio-manifest" {
  const url: string;
  export default url;
}
