import type { Language } from "./i18n.ts";

const prompts: Record<Language, string> = {
  zh: [
    "请将下面的内容整理成一份适合导入思维导图的 Markdown 大纲，严格遵守以下规则：",
    "1. 只输出纯 Markdown 大纲，不要包含开场白、解释或结束语。",
    "2. 用 `# 标题` 表示中心主题，用 `## 分支` 和缩进 `- 要点` 表示层级（建议 3～4 层），每个节点精炼在 20 字以内。",
    "3. 如需补充细节、论据、示例或原文摘录，请在紧跟该节点的下一行使用 `> 备注内容`（可多行）。",
    "4. 对重点、分类或状态，可在节点末尾用反引号添加 1～2 个简短标签，例如 `核心观点` `待确认`。",
    "5. 如有明确参考链接，请在节点后附上 `[链接名](https://...)`。",
    "",
    "以下是需要整理的内容：",
  ].join("\n"),
  en: [
    "Summarize the following content into a clean Markdown outline for a mind map. Follow these rules strictly:",
    "1. Output only pure Markdown with no greeting, explanation, or closing remarks.",
    "2. Use `# Title` for the central topic, `## Branch` and indented `- Point` for sub-levels (3-4 levels max). Keep each topic concise (under ~12 words).",
    "3. Put detailed explanations, examples, or quotes right below a topic using `> note` lines (multi-line allowed).",
    "4. Add 1-2 short category or priority tags at the end of key topics in backticks, e.g. `Key Idea` `Todo`.",
    "5. Attach reference URLs as `[Label](https://...)` when available.",
    "",
    "Content to summarize:",
  ].join("\n"),
  ja: [
    "以下の内容をマインドマップに取り込むための Markdown アウトラインに整理してください。次のルールを厳守してください：",
    "1. 前置きや締めくくりを含めず、純粋な Markdown のみを出力してください。",
    "2. `# タイトル` を中心トピック、`## ブランチ` とインデントした `- 要点` で階層（3〜4階層目安）を表現し、各トピックは簡潔（20文字以内目安）にしてください。",
    "3. 詳細な説明や具体例、引用は直下の行に `> メモ内容` として記載してください。",
    "4. 重要度や分類はトピック末尾にバッククォートで 1〜2 個の短いラベル（例：`重要` `要確認`）を付けてください。",
    "5. 参照リンクがある場合は `[リンク名](https://...)` を添えてください。",
    "",
    "整理する内容：",
  ].join("\n"),
  ko: [
    "아래 내용을 마인드맵으로 가져오기 적합한 Markdown 개요로 정리해 주세요. 다음 규칙을 엄격히 지켜 주세요:",
    "1. 인사말이나 부가 설명 없이 순수한 Markdown만 출력하세요.",
    "2. `# 제목`을 중심 주제로, `## 가지`와 들여쓰기한 `- 요점`으로 계층(3~4단계 권장)을 표현하고 각 주제는 20자 이내로 간결하게 작성하세요.",
    "3. 세부 설명, 예시, 인용문은 해당 주제 바로 다음 줄에 `> 메모 내용` 형식으로 작성하세요.",
    "4. 핵심 분류나 상태는 주제 끝에 백틱으로 1~2개의 짧은 라벨(예: `핵심` `확인필요`)을 붙이세요.",
    "5. 참고 링크가 있으면 `[링크 이름](https://...)` 형식으로 함께 표시하세요.",
    "",
    "정리할 내용:",
  ].join("\n"),
};

export function aiMindmapPrompt(language: Language): string {
  return prompts[language] || prompts.en;
}
