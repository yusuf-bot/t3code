import { createFileRoute } from "@tanstack/react-router";

import { PluginsPage } from "../components/sidebar/SidebarExtensions";

export const Route = createFileRoute("/_chat/plugins")({
  component: PluginsPage,
});
