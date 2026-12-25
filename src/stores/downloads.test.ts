import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { downloadManager } from "@/services/download/DownloadManager";
import { useDownloadsStore } from "@/stores/downloads";
import type { DownloadProgress } from "@/services/download/types";

vi.mock("@/services/download/DownloadManager", () => ({
  downloadManager: {
    getProgress: vi.fn(),
    getModuleSize: vi.fn(),
    getDownloadedSize: vi.fn(),
    getEstimatedSize: vi.fn(),
    saveEstimatedSize: vi.fn(),
    dismissError: vi.fn(),
    getUpdateSize: vi.fn(),
    subscribe: vi.fn(),
    isDownloaded: vi.fn(),
    startDownload: vi.fn(),
    checkForUpdate: vi.fn(),
    cancelDownload: vi.fn(),
    deleteDownload: vi.fn(),
  },
}));

describe("useDownloadsStore", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("progress реактивно обновляется по onProgress из startDownload", async () => {
    vi.mocked(downloadManager.startDownload).mockImplementation(async (moduleId, onProgress) => {
      onProgress?.({
        moduleId,
        status: "downloading",
        downloadedBytes: 40,
        totalBytes: 100,
        updatedAt: 1,
      });
    });

    const store = useDownloadsStore();
    await store.startDownload("saints");

    expect(store.progress.saints?.downloadedBytes).toBe(40);
    expect(store.progress.saints?.status).toBe("downloading");
  });

  it("checkForUpdate реактивно обновляет progress и пробрасывает since", async () => {
    const since = new Date("2026-01-01T00:00:00.000Z");
    vi.mocked(downloadManager.checkForUpdate).mockImplementation(async (moduleId, onProgress, passedSince) => {
      expect(passedSince).toBe(since);
      onProgress?.({
        moduleId,
        status: "downloading",
        downloadedBytes: 8,
        totalBytes: 20,
        updatedAt: 1,
      });
    });

    const store = useDownloadsStore();
    await store.checkForUpdate("molitvoslov", since);

    expect(store.progress.molitvoslov?.downloadedBytes).toBe(8);
    expect(downloadManager.checkForUpdate).toHaveBeenCalledWith("molitvoslov", expect.any(Function), since);
  });

  it("cancelDownload чистит progress[moduleId]", async () => {
    const store = useDownloadsStore();
    store.progress.saints = {
      moduleId: "saints",
      status: "downloading",
      downloadedBytes: 10,
      totalBytes: 100,
      updatedAt: 1,
    };

    await store.cancelDownload("saints");

    expect(store.progress.saints).toBeUndefined();
    expect(downloadManager.cancelDownload).toHaveBeenCalledWith("saints");
  });

  it("deleteDownload чистит progress[moduleId]", async () => {
    const store = useDownloadsStore();
    store.progress.calendar = {
      moduleId: "calendar",
      status: "completed",
      downloadedBytes: 100,
      totalBytes: 100,
      updatedAt: 1,
    };

    await store.deleteDownload("calendar");

    expect(store.progress.calendar).toBeUndefined();
    expect(downloadManager.deleteDownload).toHaveBeenCalledWith("calendar");
  });

  it("initStore подписывается на менеджер и progress обновляется по его уведомлениям", async () => {
    let listener: ((progress: DownloadProgress) => void) | undefined;
    vi.mocked(downloadManager.subscribe).mockImplementation((fn) => {
      listener = fn;
      return () => {};
    });
    vi.mocked(downloadManager.getProgress).mockResolvedValue(null);

    const store = useDownloadsStore();
    await store.initStore();
    listener?.({
      moduleId: "saintIcons",
      status: "downloading",
      downloadedBytes: 5,
      totalBytes: 50,
      updatedAt: 1,
    });

    expect(store.progress.saintIcons?.downloadedBytes).toBe(5);
  });

  it("getDownloadedSize и getUpdateSize проксируются в менеджер", async () => {
    vi.mocked(downloadManager.getDownloadedSize).mockResolvedValue(21);
    vi.mocked(downloadManager.getUpdateSize).mockResolvedValue(5);

    const store = useDownloadsStore();

    expect(await store.getDownloadedSize("calendar")).toBe(21);
    expect(await store.getUpdateSize("calendar")).toBe(5);
    expect(downloadManager.getDownloadedSize).toHaveBeenCalledWith("calendar");
    expect(downloadManager.getUpdateSize).toHaveBeenCalledWith("calendar");
  });

  it("dismissError переводит progress в idle и вызывает менеджер", async () => {
    vi.mocked(downloadManager.dismissError).mockResolvedValue(undefined);
    const store = useDownloadsStore();
    store.progress.saints = {
      moduleId: "saints",
      status: "error",
      downloadedBytes: 0,
      totalBytes: 0,
      error: "Failed to fetch",
      updatedAt: 1,
    };

    await store.dismissError("saints");

    expect(store.progress.saints?.status).toBe("idle");
    expect(store.progress.saints?.error).toBeUndefined();
    expect(downloadManager.dismissError).toHaveBeenCalledWith("saints");
  });

  it("getEstimatedSize и saveEstimatedSize проксируются в менеджер", async () => {
    vi.mocked(downloadManager.getEstimatedSize).mockResolvedValue(30);
    vi.mocked(downloadManager.saveEstimatedSize).mockResolvedValue(undefined);

    const store = useDownloadsStore();

    expect(await store.getEstimatedSize("molitvoslov")).toBe(30);
    await store.saveEstimatedSize("molitvoslov", 40);
    expect(downloadManager.getEstimatedSize).toHaveBeenCalledWith("molitvoslov");
    expect(downloadManager.saveEstimatedSize).toHaveBeenCalledWith("molitvoslov", 40);
  });

  it("перечитывает прогресс при возврате вкладки в видимое состояние (visibilitychange)", async () => {
    vi.mocked(downloadManager.subscribe).mockReturnValue(() => {});
    vi.mocked(downloadManager.getProgress).mockResolvedValue(null);

    const store = useDownloadsStore();
    await store.initStore();

    vi.mocked(downloadManager.getProgress).mockImplementation(async (moduleId) =>
      moduleId === "liturgicalBooks"
        ? {
            moduleId,
            status: "completed",
            downloadedBytes: 100,
            totalBytes: 100,
            updatedAt: 2,
          }
        : null
    );

    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));

    await vi.waitFor(() => {
      expect(store.progress.liturgicalBooks?.status).toBe("completed");
    });
  });
});
