// DSH-build modification: probe optional distributions and scope provider credentials.
// Capability catalog: pure data describing the Qwen-MM-Plugins capabilities.
export const CAPABILITIES = [
  {
    id: 'core',
    name: 'Core',
    desc: '读取图片和视频；可视化文档、代码、数据、3D 文件等（无需 API key）',
    deps: ['ffmpeg'],
    probe: ['pypdfium2', 'resvg-py', 'lxml', 'pandas', 'matplotlib', 'openpyxl', 'tabulate', 'numpy', 'nbformat', 'geopandas', 'trimesh', 'pyrender', 'cascadio', 'playwright'],
  },
  {
    id: 'api',
    name: 'API',
    desc: 'Qwen VL/Omni 视觉理解、OCR、grounding、ASR、分割与音视频理解（需 DashScope key）',
    deps: ['ffmpeg'],
    core: true,
    needsDashScope: true,
    probe: ['openai', 'dashscope', 'httpx', 'socksio', 'requests', 'PySocks'],
  },
  {
    id: 'search',
    probe: ['requests', 'PySocks'],
    name: 'Search',
    desc: '网页搜索、页面抽取和反向图像搜索（需 Serper/Exa/Tavily key；反向图搜需 Serper）',
    deps: [],
  },
  {
    id: 'video-memory',
    name: 'Video Memory',
    desc: '为长视频问答构建层次化记忆（需 DashScope key）',
    deps: ['ffmpeg'],
    needsDashScope: true,
    probe: ['numpy', 'requests'],
  },
  {
    id: 'video-edit',
    needsDashScope: true,
    probe: ['dashscope', 'requests'],
    name: 'Video Edit',
    desc: '图片、视频、音频生成与剪辑工作流（需 DashScope key；完整剪辑需 Node/Chromium）',
    deps: ['ffmpeg', 'node'],
  },
  {
    id: 'blender',
    name: 'Blender',
    desc: '在 Blender 中完成建模、材质、灯光与渲染（需运行中的 Blender）',
    deps: ['blender'],
  },
  {
    id: 'freecad',
    name: 'FreeCAD',
    desc: '参数化 CAD、STEP/STL 与 FEM 工作流（需运行中的 FreeCAD；FEM 需 CalculiX）',
    deps: ['freecad'],
  },
  {
    id: 'edu-agent',
    name: 'Edu Agent',
    desc: '生成中文数理讲解视频与交互页面（纯 Skill，本插件未随包分发，可用原仓库手动安装）',
    deps: [],
    skillOnly: true,
  },
];

const CAPS_BY_ID = new Map(CAPABILITIES.map((c) => [c.id, c]));

export const capOf = (id) => CAPS_BY_ID.get(id);
