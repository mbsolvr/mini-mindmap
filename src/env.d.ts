/// <reference types="vite/client" />
interface SaveResult {
  path: string;
  warning: string | null;
}
interface OpenedFile {
  name: string;
  contents: string;
}

interface TauriCommands {
  open_copy(): OpenedFile | null;
  recent_files(): string[];
  forget_recent(args: { path: string | null }): string[];
  open_recent(args: { path: string }): OpenedFile;
  import_xmind(): OpenedFile | null;
  open_launched(): { Ok: OpenedFile } | { Err: string } | null;
  accept_open(): string;
  clear_target(): void;
  save_as(args: { contents: string; title?: string }): SaveResult | null;
  save_current(args: { contents: string }): SaveResult;
  read_recovery(): string | null;
  write_recovery(args: { contents: string }): void;
  clear_recovery(): void;
  export_file(args: { format: "minimap" | "xmind" | "md" | "svg" | "png"; data: string }): boolean;
  copy_png(args: { data: string }): void;
  copy_text(args: { text: string }): void;
  read_text(): string;
  open_link(args: { url: string }): void;
}

type TauriInvoke = <K extends keyof TauriCommands>(
  command: K,
  ...args: Parameters<TauriCommands[K]>
) => Promise<ReturnType<TauriCommands[K]>>;

interface TauriWindow {
  setTitle(title: string): Promise<void>;
  destroy(): Promise<void>;
  isFullscreen?(): Promise<boolean>;
  setFullscreen?(fullscreen: boolean): Promise<void>;
  onCloseRequested(
    handler: (event: { preventDefault(): void }) => void,
  ): Promise<() => void>;
}
interface Window {
  __TAURI__?: {
    core: {
      invoke: TauriInvoke;
    };
    event?: {
      listen(event: string, handler: () => void): Promise<() => void>;
    };
    window: { getCurrentWindow(): TauriWindow };
  };
}
