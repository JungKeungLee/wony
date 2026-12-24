"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { ArchiveItem, ArchiveMonth } from "@/data/archive";
import type { ArchiveComment, ArchiveEntryInput, ArchiveEntryRow, ArchiveImage } from "@/lib/types";
import {
  deleteArchiveImage,
  fetchArchiveImages,
  replaceArchiveImage,
  uploadArchiveImage,
} from "@/lib/archiveImages";
import {
  createArchiveComment,
  deleteArchiveComment,
  fetchArchiveComments,
  updateArchiveComment,
} from "@/lib/archiveComments";
import {
  archiveEntryToItem,
  createArchiveEntry,
  deleteArchiveEntry,
  fetchArchiveEntries,
  updateArchiveEntry,
} from "@/lib/archiveEntries";
import { parseArchiveMonth, parseArchiveSortKey } from "@/lib/archiveDate";
import { toErrorMessage } from "@/lib/letters";
import { prepareThumbnailForUpload, validateImageFile } from "@/lib/imageProcessing";
import ArchiveMonthSection from "./ArchiveMonthSection";
import ArchiveImageModal from "./ArchiveImageModal";
import ArchiveEntryForm, { type ArchiveEntryMedia } from "./ArchiveEntryForm";
import StatusToast from "@/components/ui/StatusToast";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import ChapterNote from "@/components/narrative/ChapterNote";
import { useIsAdmin } from "@/lib/useIsAdmin";
import RandomMemoryTeaser from "@/components/home/RandomMemoryTeaser";

const MONTH_LABELS = [
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER",
];

type EntryFormState =
  | null
  | { mode: "create" }
  | {
      mode: "edit";
      archiveId: string;
      initial: ArchiveEntryInput;
      initialImage: ArchiveImage | null;
      initialComment: ArchiveComment | null;
    };

/** 진입 즉시 그리는 달 수 - 나머지는 한 프레임에 한 달씩 순서대로 이어 그린다(DeferredMount). */
const INITIAL_MONTHS = 2;

/** 순서(order)가 낮은 것부터 한 프레임에 하나씩 실행하는 대기열. */
const mountQueue: { order: number; run: () => void }[] = [];
let mountPumpScheduled = false;
function pumpMountQueue() {
  if (mountPumpScheduled || mountQueue.length === 0) return;
  mountPumpScheduled = true;
  // 화면이 한 번 그려진 뒤에(rAF → setTimeout) 다음 하나를 붙인다.
  requestAnimationFrame(() => {
    window.setTimeout(() => {
      mountPumpScheduled = false;
      mountQueue.sort((a, b) => a.order - b.order);
      mountQueue.shift()?.run();
      pumpMountQueue();
    }, 0);
  });
}

/**
 * 자기 차례가 올 때까지 children을 그리지 않는다. force면 즉시 그린다.
 * 각 달이 자기 상태만 바꾸므로 한 달이 붙을 때 다른 달은 다시 그려지지 않는다.
 */
function DeferredMount({ order, force, children }: { order: number; force: boolean; children: ReactNode }) {
  const [ready, setReady] = useState(order < INITIAL_MONTHS);
  useEffect(() => {
    if (ready || force) return;
    const entry = { order, run: () => setReady(true) };
    mountQueue.push(entry);
    pumpMountQueue();
    return () => {
      const index = mountQueue.indexOf(entry);
      if (index >= 0) mountQueue.splice(index, 1);
    };
  }, [ready, force, order]);
  return ready || force ? <>{children}</> : null;
}

export default function ArchiveContent() {
  const isAdmin = useIsAdmin();
  const [entries, setEntries] = useState<ArchiveEntryRow[]>([]);
  const [entriesStatus, setEntriesStatus] = useState<"loading" | "success" | "error">("loading");
  const [images, setImages] = useState<Map<string, ArchiveImage>>(new Map());
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [viewingArchiveId, setViewingArchiveId] = useState<string | null>(null);
  const [comments, setComments] = useState<Map<string, ArchiveComment>>(new Map());
  const [entryForm, setEntryForm] = useState<EntryFormState>(null);
  const [confirmDeleteEntryId, setConfirmDeleteEntryId] = useState<string | null>(null);
  const [isDeletingEntry, setIsDeletingEntry] = useState(false);
  const [deleteEntryError, setDeleteEntryError] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef<{ archiveId: string; month: number } | null>(null);

  // 성능: 12개월(기록 100여 개, DOM 수천 개)을 한 번에 그리면 모바일에서 진입 직후 0.5초 이상 멈춘다(측정).
  // 처음 두 달만 바로 그리고 나머지는 한 프레임에 한 달씩 이어 붙인다 - 화면 아래쪽에 붙으므로 보이는
  // 모양과 최종 결과는 같다. 월 바로가기(#month-N)를 누르거나 그 주소로 들어오면 남은 달을 즉시 모두 그린다.
  // 각 달은 DeferredMount가 스스로 차례를 기다려 붙는다(부모가 매번 전체를 다시 그리지 않도록).
  const [mountAllMonths, setMountAllMonths] = useState(
    () => typeof window !== "undefined" && window.location.hash.startsWith("#month-")
  );

  // ARCHIVE 기본 데이터(날짜/메인주제/서브주제/해시태그)를 archive_entries에서 불러와
  // 1~12월이 항상 존재하는 구조로 묶는다. 데이터가 없는 달도 섹션은 그대로 보여준다.
  const months: ArchiveMonth[] = useMemo(() => {
    const grouped = new Map<number, ArchiveItem[]>();
    for (const entry of entries) {
      const month = parseArchiveMonth(entry.date);
      const list = grouped.get(month) ?? [];
      list.push(archiveEntryToItem(entry));
      grouped.set(month, list);
    }
    for (const list of grouped.values()) {
      list.sort((a, b) => parseArchiveSortKey(a.date) - parseArchiveSortKey(b.date));
    }
    return MONTH_LABELS.map((monthLabel, i) => {
      const month = i + 1;
      return { month, monthLabel, items: grouped.get(month) ?? [] };
    });
  }, [entries]);
  // "오늘의 추억 열기"가 같은 기록 목록을 다시 조회하지 않도록 이 화면의 목록을 그대로 넘긴다.
  const allItems = useMemo(() => months.flatMap((m) => m.items), [months]);

  const archiveIdToMonth = useMemo(() => {
    const map = new Map<string, number>();
    for (const monthData of months) {
      for (const item of monthData.items) {
        map.set(item.id, monthData.month);
      }
    }
    return map;
  }, [months]);

  // 화면 밖 카드는 배치를 건너뛰어(ArchiveCard의 content-visibility) 실제 높이를 모른다. 월 바로가기로 멀리 뛰면
  // 지나가는 카드들이 그려지며 높이가 바뀌어 목표 위치가 어긋나므로, 월 바로가기를 누르거나 그 주소로 들어오면
  // 이동 전에(캡처 단계, 동기) 모든 카드를 그리게 한다 - 기존처럼 남은 달을 즉시 모두 그리는 것과 같은 동작이다.
  useEffect(() => {
    const root = document.documentElement;
    const renderAll = () => (root.dataset.archiveFull = "1");
    if (window.location.hash.startsWith("#month-")) renderAll();
    const onClick = (event: MouseEvent) => {
      if ((event.target as Element | null)?.closest?.('a[href^="#month-"]')) renderAll();
    };
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      delete root.dataset.archiveFull;
    };
  }, []);

  useEffect(() => {
    if (mountAllMonths) return;
    // 월 바로가기 클릭은 브라우저가 앵커로 이동하기 전에(캡처 단계) 아직 안 붙은 달을 동기적으로 모두 그린다.
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a[href^="#month-"]');
      if (!link) return;
      if (document.querySelectorAll('section[id^="month-"]').length >= MONTH_LABELS.length) return;
      flushSync(() => setMountAllMonths(true));
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [mountAllMonths]);

  useEffect(() => {
    let cancelled = false;

    fetchArchiveEntries()
      .then((rows) => {
        if (cancelled) return;
        setEntries(rows);
        setEntriesStatus("success");
      })
      .catch(() => {
        if (!cancelled) setEntriesStatus("error");
      });

    fetchArchiveImages()
      .then((map) => {
        if (!cancelled) setImages(map);
      })
      .catch(() => {
        // 대표 이미지 조회 실패는 방송 기록 열람 자체를 막을 정도는 아니므로 조용히
        // 무시하고, 각 기록은 그냥 "사진 추가" 상태로 보인다.
      });

    fetchArchiveComments()
      .then((map) => {
        if (!cancelled) setComments(map);
      })
      .catch(() => {
        // 코멘트 조회 실패도 마찬가지로 조용히 무시하고, 각 기록은 그냥
        // "코멘트 추가" 상태로 보인다.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function requestPhoto(archiveId: string) {
    const month = archiveIdToMonth.get(archiveId);
    if (!month) return;
    pendingRef.current = { archiveId, month };
    fileInputRef.current?.click();
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const pending = pendingRef.current;
    e.target.value = "";
    pendingRef.current = null;
    if (!file || !pending) return;

    const validationError = validateImageFile(file);
    if (validationError) {
      setStatusMessage(validationError);
      return;
    }

    const { archiveId, month } = pending;
    const existing = images.get(archiveId);

    setUploadingId(archiveId);
    try {
      const blob = await prepareThumbnailForUpload(file);
      const saved = existing
        ? await replaceArchiveImage({ existing, month, image: blob })
        : await uploadArchiveImage({ archiveId, month, image: blob });

      setImages((prev) => {
        const next = new Map(prev);
        next.set(archiveId, saved);
        return next;
      });
      setStatusMessage(
        existing ? "대표 이미지가 변경되었습니다." : "대표 이미지가 등록되었습니다."
      );
    } catch (err) {
      setStatusMessage(toErrorMessage(err, "이미지를 등록하지 못했습니다."));
    } finally {
      setUploadingId(null);
    }
  }

  async function handleDeleteImage(archiveId: string): Promise<void> {
    const existing = images.get(archiveId);
    if (!existing) return;

    await deleteArchiveImage(existing);

    setImages((prev) => {
      const next = new Map(prev);
      next.delete(archiveId);
      return next;
    });
    setStatusMessage("대표 이미지가 삭제되었습니다.");
    setViewingArchiveId(null);
  }

  /** 저장 성공 시 반환된 행으로 Map만 갱신한다 - 새로고침이나 refetch 없이 해당
   * archive_id의 카드만 즉시 다시 그려지고, 스크롤 위치도 그대로 유지된다. */
  async function handleSaveComment(archiveId: string, text: string): Promise<void> {
    const existing = comments.get(archiveId);
    const saved = existing
      ? await updateArchiveComment(archiveId, text)
      : await createArchiveComment(archiveId, text);

    setComments((prev) => {
      const next = new Map(prev);
      next.set(archiveId, saved);
      return next;
    });
  }

  async function handleDeleteComment(archiveId: string): Promise<void> {
    await deleteArchiveComment(archiveId);

    setComments((prev) => {
      const next = new Map(prev);
      next.delete(archiveId);
      return next;
    });
  }

  // ---- 기록(날짜/메인주제/서브주제/해시태그/대표 이미지/MEMORY NOTE) 통합 등록/수정 ----

  /**
   * 등록/수정 Modal 하나에서 기록 본문 + 대표 이미지 + MEMORY NOTE를 한 번에 저장한다.
   * 순서: ① archive_entries 저장(실패하면 전체를 실패로 처리하고 중단) -> ② 대표
   * 이미지 처리 -> ③ MEMORY NOTE 처리. ②③은 서로 독립적으로 시도해서, 하나가 실패해도
   * 나머지는 계속 진행하고 실패한 단계만 사용자에게 알려준다(본문은 이미 저장됐으므로).
   */
  async function handleEntrySubmit(input: ArchiveEntryInput, media: ArchiveEntryMedia): Promise<void> {
    const isEdit = entryForm?.mode === "edit";
    let archiveId: string;

    if (isEdit && entryForm?.mode === "edit") {
      archiveId = entryForm.archiveId;
      const saved = await updateArchiveEntry(archiveId, input);
      setEntries((prev) => prev.map((e) => (e.archive_id === archiveId ? saved : e)));
    } else {
      const saved = await createArchiveEntry(input);
      archiveId = saved.archive_id;
      setEntries((prev) => [...prev, saved]);
    }

    const month = parseArchiveMonth(input.date);
    const failedSteps: string[] = [];

    if (media.imageFile) {
      try {
        const blob = await prepareThumbnailForUpload(media.imageFile);
        const existing = images.get(archiveId);
        const savedImage = existing
          ? await replaceArchiveImage({ existing, month, image: blob })
          : await uploadArchiveImage({ archiveId, month, image: blob });
        setImages((prev) => new Map(prev).set(archiveId, savedImage));
      } catch {
        failedSteps.push("대표 이미지 저장");
      }
    } else if (media.removeImage) {
      const existing = images.get(archiveId);
      if (existing) {
        try {
          await deleteArchiveImage(existing);
          setImages((prev) => {
            const next = new Map(prev);
            next.delete(archiveId);
            return next;
          });
        } catch {
          failedSteps.push("대표 이미지 삭제");
        }
      }
    }

    const existingComment = comments.get(archiveId);
    if (media.note) {
      try {
        const savedComment = existingComment
          ? await updateArchiveComment(archiveId, media.note)
          : await createArchiveComment(archiveId, media.note);
        setComments((prev) => new Map(prev).set(archiveId, savedComment));
      } catch {
        failedSteps.push("MEMORY NOTE 저장");
      }
    } else if (existingComment) {
      try {
        await deleteArchiveComment(archiveId);
        setComments((prev) => {
          const next = new Map(prev);
          next.delete(archiveId);
          return next;
        });
      } catch {
        failedSteps.push("MEMORY NOTE 삭제");
      }
    }

    if (failedSteps.length > 0) {
      setStatusMessage(
        `기록은 저장됐지만 다음 처리에 실패했습니다: ${failedSteps.join(", ")}. 다시 [수정]에서 시도해주세요.`
      );
    } else {
      setStatusMessage(isEdit ? "기록이 수정되었습니다." : "기록이 등록되었습니다.");
    }
  }

  function openCreateEntry() {
    setEntryForm({ mode: "create" });
  }

  function openEditEntry(archiveId: string) {
    const entry = entries.find((e) => e.archive_id === archiveId);
    if (!entry) return;
    setEntryForm({
      mode: "edit",
      archiveId,
      initial: {
        date: entry.date,
        title: entry.title,
        description: entry.description,
        tags: entry.tags,
      },
      initialImage: images.get(archiveId) ?? null,
      initialComment: comments.get(archiveId) ?? null,
    });
  }

  async function handleConfirmDeleteEntry() {
    if (!confirmDeleteEntryId) return;
    const archiveId = confirmDeleteEntryId;
    setIsDeletingEntry(true);
    setDeleteEntryError("");
    try {
      await deleteArchiveEntry(archiveId);
      setEntries((prev) => prev.filter((e) => e.archive_id !== archiveId));
      setConfirmDeleteEntryId(null);
      setStatusMessage("기록이 삭제되었습니다.");
    } catch (err) {
      setDeleteEntryError(toErrorMessage(err, "기록을 삭제하지 못했습니다."));
    } finally {
      setIsDeletingEntry(false);
    }
  }

  const viewingImage = viewingArchiveId ? (images.get(viewingArchiveId) ?? null) : null;

  const deletingHasLinkedData =
    confirmDeleteEntryId !== null &&
    (images.has(confirmDeleteEntryId) || comments.has(confirmDeleteEntryId));
  const deleteEntryMessage = deletingHasLinkedData
    ? "이 Archive 기록을 삭제하시겠습니까?\n\n메인주제, 서브주제, 해시태그가 목록에서 제거됩니다.\n\n이 기록에는 대표 이미지 또는 MEMORY NOTE가 연결되어 있습니다."
    : "이 Archive 기록을 삭제하시겠습니까?\n\n메인주제, 서브주제, 해시태그가 목록에서 제거됩니다.";

  return (
    <>
      {/* display:none 대신 sr-only를 써서, OS 파일 선택창이 닫힌 뒤 브라우저가 포커스를
          이 input으로 되돌리려다 실패해 다른 곳으로 튀는 것을 방지한다. */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFileChange}
        className="sr-only"
      />

      {/* 기록 추가(등록)는 관리자 화면에서만 - 일반 방문자에게는 그리지 않는다. */}
      {isAdmin && (
      <div className="mx-auto flex max-w-[1000px] justify-end px-6 pt-2">
        <button
          type="button"
          onClick={openCreateEntry}
          className="border border-white/15 px-4 py-2 text-[11px] tracking-[0.15em] text-text-soft/70 transition-colors hover:border-star hover:text-star"
        >
          [ + 기록 추가 ]
        </button>
      </div>
      )}

      {entriesStatus === "loading" && (
        <div className="flex flex-col items-center gap-4 py-24 text-text-soft">
          <span className="animate-pulse text-2xl text-star">✦</span>
          <p className="text-sm tracking-[0.2em]">기록을 불러오는 중...</p>
        </div>
      )}

      {entriesStatus === "error" && (
        <div className="mx-auto max-w-md px-6 py-24 text-center">
          <p className="font-serif-kr text-text-soft">기록을 불러오지 못했습니다.</p>
        </div>
      )}

      {entriesStatus === "success" &&
        months.map((monthData, i) => (
          <DeferredMount key={monthData.month} order={i} force={mountAllMonths}>
            <ArchiveMonthSection
              {...monthData}
              isFirst={i === 0}
              images={images}
              uploadingId={uploadingId}
              comments={comments}
              onAddPhoto={requestPhoto}
              onOpenPhoto={setViewingArchiveId}
              onSaveComment={handleSaveComment}
              onDeleteComment={handleDeleteComment}
              onEditEntry={openEditEntry}
              onDeleteEntry={setConfirmDeleteEntryId}
            />
            {/* 정식 사이트 챕터 연출: 6월 자리(중간쯤)에서 한 번만 감성 문구를
                끼워 넣는다. ChapterNote가 contribute 모드에서는 스스로 숨는다. */}
            {i === 5 && (
              <ChapterNote lines={["어떤 기억은", "짧은 한 장면만으로도 다시 떠오릅니다."]} />
            )}
          </DeferredMount>
        ))}

      {entriesStatus === "success" && (
        <DeferredMount order={MONTH_LABELS.length} force={mountAllMonths}>
          <RandomMemoryTeaser memories={allItems} images={images} comments={comments} />
        </DeferredMount>
      )}

      <ArchiveImageModal
        archiveId={viewingArchiveId}
        image={viewingImage}
        onClose={() => setViewingArchiveId(null)}
        onReplace={requestPhoto}
        onDelete={handleDeleteImage}
      />

      <ArchiveEntryForm state={entryForm} onSubmit={handleEntrySubmit} onClose={() => setEntryForm(null)} />

      <ConfirmDialog
        open={confirmDeleteEntryId !== null}
        message={deleteEntryMessage}
        confirmLabel="기록 전체 삭제"
        isProcessing={isDeletingEntry}
        onConfirm={handleConfirmDeleteEntry}
        onCancel={() => {
          setConfirmDeleteEntryId(null);
          setDeleteEntryError("");
        }}
      />
      {deleteEntryError && (
        <p className="mx-auto max-w-xs px-6 pt-2 text-center text-xs text-pink">{deleteEntryError}</p>
      )}

      <StatusToast message={statusMessage} onDismiss={() => setStatusMessage(null)} />
    </>
  );
}
