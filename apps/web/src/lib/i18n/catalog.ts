import BASE from "./it-strings.json";
import WEB1 from "./it-web-1.json";
import WEB2 from "./it-web-2.json";
import WEB3 from "./it-web-3.json";
import WEB4 from "./it-web-4.json";
import WEB5 from "./it-web-5.json";
import WEB6 from "./it-web-6.json";
import WEB7 from "./it-web-7.json";
import WEB8 from "./it-web-8.json";
import WEB9 from "./it-web-9.json";
import WEB10 from "./it-web-10.json";
import WEB11 from "./it-web-11.json";
import WEB12 from "./it-web-12.json";
import FLEET_FUEL from "./it-fleet-fuel.json";
import APPS from "./it-apps.json";
import API from "./it-api.json";

/** Single FR → IT catalog consumed by useUiT and the DOM overlay. */
export const IT_CATALOG: Record<string, string> = {
  ...(BASE as Record<string, string>),
  ...(WEB1 as Record<string, string>),
  ...(WEB2 as Record<string, string>),
  ...(WEB3 as Record<string, string>),
  ...(WEB4 as Record<string, string>),
  ...(WEB5 as Record<string, string>),
  ...(WEB6 as Record<string, string>),
  ...(WEB7 as Record<string, string>),
  ...(WEB8 as Record<string, string>),
  ...(WEB9 as Record<string, string>),
  ...(WEB10 as Record<string, string>),
  ...(WEB11 as Record<string, string>),
  ...(WEB12 as Record<string, string>),
  ...(FLEET_FUEL as Record<string, string>),
  ...(APPS as Record<string, string>),
  ...(API as Record<string, string>),
};
