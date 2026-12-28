import { Component, type Plugin } from "@prismshadow/penguin-core/plugin";

@Component({
  contributes: {
    "PluginLibraryModule.cards": [{
      id: "file-desk.card", title: "File Desk", titleZh: "文件台",
      shortDescription: "Compare screenshots, edit tables and cite a region, page or timestamp.",
      shortDescriptionZh: "对照截图、编辑表格，把选区、页码或时间点带回对话。",
      category: "utilities",
      icon: "workbenches/file-desk/ui/mark.svg",
      colorIcon: "workbenches/file-desk/ui/icon.svg"
    }],
    "PluginLibraryModule.workbenches": [
      { id: "file-desk.workbench.main", name: "file-desk", path: "workbenches/file-desk" }
    ]
  }
})
export class FileDesk {}
export default { modules: [FileDesk] } satisfies Plugin;
