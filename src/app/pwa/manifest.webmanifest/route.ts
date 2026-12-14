/**
 * Web app manifest for the installable HR app. Linked only from HR pages
 * (see the workspace layout and login page), so candidates browsing the
 * careers site are not offered an HR app.
 */
export function GET() {
  return Response.json(
    {
      name: "Al-Farhain Career",
      short_name: "Al-Farhain Career",
      description: "Jobs, candidates and your hiring pipeline.",
      id: "/app",
      start_url: "/app",
      scope: "/",
      display: "standalone",
      background_color: "#ffffff",
      theme_color: "#0A7C8A",
      categories: ["business", "productivity"],
      icons: [
        { src: "/pwa/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/pwa/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/pwa/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
      shortcuts: [
        { name: "Candidates", url: "/app/candidates" },
        { name: "Jobs", url: "/app/jobs" },
        { name: "Notifications", url: "/app/notifications" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } },
  );
}
