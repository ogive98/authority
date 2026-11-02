import BASE from "./it-strings.json";
import WEB1 from "./it-web-1.json";
import WEB2 from "./it-web-2.json";
import WEB3 from "./it-web-3.json";
import WEB4 from "./it-web-4.json";
import APPS from "./it-apps.json";
import API from "./it-api.json";

/** Single FR → IT catalog consumed by useUiT and the DOM overlay. */
export const IT_CATALOG: Record<string, string> = {
  ...(BASE as Record<string, string>),
  ...(WEB1 as Record<string, string>),
  ...(WEB2 as Record<string, string>),
  ...(WEB3 as Record<string, string>),
  ...(WEB4 as Record<string, string>),
  ...(APPS as Record<string, string>),
  ...(API as Record<string, string>),
};
