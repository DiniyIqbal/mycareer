import { SettingsNav } from "./settings-nav";

export default function SettingsLayout({ children }: LayoutProps<"/app/settings">) {
  return (
    <div>
      <SettingsNav />
      {children}
    </div>
  );
}
