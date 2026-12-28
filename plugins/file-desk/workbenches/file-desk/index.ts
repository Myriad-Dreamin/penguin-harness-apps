import type { WorkbenchPackage } from "@prismshadow/penguin-server/plugin";

export default {
  modules: {
    Workbench: {
      create() {
        return { api: { main: { async handle() { return { status: 404 }; } } } };
      }
    }
  }
} satisfies WorkbenchPackage;
