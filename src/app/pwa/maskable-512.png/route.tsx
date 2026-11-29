import { appIcon } from "@/lib/pwa/icon";

export function GET() {
  return appIcon(512, "maskable");
}
