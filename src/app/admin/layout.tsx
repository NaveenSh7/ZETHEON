import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s, admin | Zetheon" },
  robots: { index: false, follow: false },
};

/** Every admin page checks access itself; see requireAdmin in src/server/admin.ts. */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return children;
}
