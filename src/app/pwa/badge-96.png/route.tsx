import { appIcon } from "@/lib/pwa/icon";

export function GET() {
  return appIcon(96, "badge");
}
