"use client";

import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

type Student = { id: string; fullName: string; department: string; level: string; profileImageUrl: string | null };
type Story = {
  id: string;
  caption: string | null;
  createdAt: string;
  expiresAt: string;
  viewedByMe: boolean;
  viewCount: number;
  myReaction: string | null;
  reactionCounts: Record<string, number>;
};
type Group = { author: Student; stories: Story[]; latestAt: string };
type Viewer = { createdAt: string; viewer: Student };

const REACTIONS = ["❤️", "😂", "😮", "😢", "👍", "🔥", "🙏"];

function Avatar({ student, large = false }: { student: Student; large?: boolean }) {
  const size = large ? "h-16 w-16" : "h-14 w-14";
  return student.profileImageUrl
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={student.profileImageUrl} alt="" className={`${size} rounded-full object-cover`} />
    : <span className={`${size} flex items-center justify-center rounded-full bg-indigo-100 text-xl font-black text-indigo-700`}>{student.fullName.slice(0, 1).toUpperCase()}</span>;
}

function timeLabel(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  return "Expired";
}

export default function StoriesBar() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [currentStudentId, setCurrentStudentId] = useState("");
  const [activeGroup, setActiveGroup] = useState<number | null>(null);
  const [activeStory, setActiveStory] = useState(0);
  const [caption, setCaption] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [viewers, setViewers] = useState<Viewer[]>([]);
  const [showViewers, setShowViewers] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/stories", { cache: "no-store" });
      const data = await response.json();
      if (response.status === 401) { window.location.href = "/login"; return; }
      if (!response.ok) throw new Error(data.message || "Unable to load stories.");
      setGroups(data.groups ?? []);
      setCurrentStudentId(data.currentStudentId ?? "");
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load stories.");
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const ownGroup = groups.find((group) => group.author.id === currentStudentId);
  const otherGroups = groups.filter((group) => group.author.id !== currentStudentId);
  const orderedGroups = useMemo(() => [...(ownGroup ? [ownGroup] : []), ...otherGroups], [ownGroup, otherGroups]);
  const selectedGroup = activeGroup === null ? null : orderedGroups[activeGroup] ?? null;
  const selectedStory = selectedGroup?.stories[activeStory] ?? null;
  const isOwnStory = selectedGroup?.author.id === currentStudentId;

  useEffect(() => {
    if (!selectedStory || isOwnStory) return;
    void fetch(`/api/stories/${selectedStory.id}/view`, { method: "POST" }).then(() => refresh()).catch(() => undefined);
  }, [selectedStory?.id, isOwnStory, refresh]);

  useEffect(() => {
    if (!selectedStory || showViewers) return;
    const timer = window.setTimeout(() => moveNext(), 6000);
    return () => window.clearTimeout(timer);
  }, [activeGroup, activeStory, selectedStory?.id, showViewers]);

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(selected.type) || selected.size > 5 * 1024 * 1024) {
      setError("Choose a JPEG, PNG, WebP, or GIF image up to 5 MB.");
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setFile(selected);
    setPreview(URL.createObjectURL(selected));
    setError("");
  }

  function clearSelected() {
    if (preview) URL.revokeObjectURL(preview);
    setFile(null);
    setPreview("");
  }

  async function publish() {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("image", file);
      form.append("caption", caption.trim());
      const response = await fetch("/api/stories", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to publish story.");
      clearSelected();
      setCaption("");
      setCreating(false);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to publish story.");
    } finally {
      setBusy(false);
    }
  }

  function moveNext() {
    if (!selectedGroup) return;
    if (activeStory < selectedGroup.stories.length - 1) {
      setActiveStory((value) => value + 1);
    } else if (activeGroup !== null && activeGroup < orderedGroups.length - 1) {
      setActiveGroup(activeGroup + 1);
      setActiveStory(0);
    } else {
      setActiveGroup(null);
      setActiveStory(0);
    }
    setShowViewers(false);
  }

  function movePrevious() {
    if (activeStory > 0) setActiveStory((value) => value - 1);
    else if (activeGroup !== null && activeGroup > 0) {
      setActiveGroup(activeGroup - 1);
      setActiveStory(Math.max(0, orderedGroups[activeGroup - 1].stories.length - 1));
    }
    setShowViewers(false);
  }

  async function loadViewers() {
    if (!selectedStory) return;
    try {
      const response = await fetch(`/api/stories/${selectedStory.id}/views`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to load viewers.");
      setViewers(data.views ?? []);
      setShowViewers(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load viewers.");
    }
  }

  async function react(emoji: string) {
    if (!selectedStory || isOwnStory || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/stories/${selectedStory.id}/reaction`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emoji }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to react.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to react.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteStory() {
    if (!selectedStory || !isOwnStory || !window.confirm("Delete this story?")) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/stories/${selectedStory.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to delete story.");
      setActiveGroup(null);
      setActiveStory(0);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete story.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-label="BOUESTI Stories">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div><h2 className="text-lg font-black text-slate-900">Stories <span className="text-sm">✨</span></h2><p className="text-xs text-slate-500">Moments from your friends · disappear in 24 hours</p></div>
          <button type="button" onClick={() => setCreating(true)} className="rounded-full bg-indigo-600 px-3 py-2 text-xs font-black text-white hover:bg-indigo-700">＋ Add story</button>
        </div>
        {error && <p role="alert" className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
        <div className="flex gap-4 overflow-x-auto pb-1">
          <button type="button" onClick={() => ownGroup ? (setActiveGroup(0), setActiveStory(0)) : setCreating(true)} className="flex w-16 shrink-0 flex-col items-center gap-2">
            <span className="relative rounded-full border-2 border-dashed border-indigo-400 p-1"><span className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-50 text-2xl">{ownGroup ? "👤" : "＋"}</span><span className="absolute -bottom-1 -right-1 rounded-full border-2 border-white bg-indigo-600 px-1.5 text-xs font-black text-white">＋</span></span>
            <span className="w-full truncate text-center text-[11px] font-bold text-slate-700">Your story</span>
          </button>
          {otherGroups.map((group) => {
            const index = orderedGroups.findIndex((item) => item.author.id === group.author.id);
            const unseen = group.stories.some((story) => !story.viewedByMe);
            return <button key={group.author.id} type="button" onClick={() => { setActiveGroup(index); setActiveStory(0); }} className="flex w-16 shrink-0 flex-col items-center gap-2">
              <span className={`rounded-full p-1 ${unseen ? "bg-gradient-to-tr from-amber-400 via-fuchsia-500 to-indigo-600" : "bg-slate-200"}`}><span className="block rounded-full border-2 border-white"><Avatar student={group.author} /></span></span>
              <span className="w-full truncate text-center text-[11px] font-bold text-slate-700">{group.author.fullName.split(" ")[0]}</span>
            </button>;
          })}
          {otherGroups.length === 0 && <p className="self-center py-4 text-xs text-slate-400">Your friends&apos; new moments will appear here.</p>}
        </div>
      </section>

      {creating && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/70 p-4">
        <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl">
          <div className="flex items-center justify-between"><h2 className="text-lg font-black text-slate-900">Create a story</h2><button type="button" onClick={() => { setCreating(false); clearSelected(); }} className="rounded-full px-3 py-1 text-xl text-slate-500" aria-label="Close">×</button></div>
          <p className="mt-1 text-xs text-slate-500">Share a campus moment. It disappears after 24 hours.</p>
          {preview ? <div className="relative mt-4 overflow-hidden rounded-2xl bg-slate-100"><img src={preview} alt="Story preview" className="max-h-[55vh] w-full object-contain" /><button type="button" onClick={clearSelected} className="absolute right-2 top-2 rounded-full bg-black/70 px-3 py-1 text-xs font-bold text-white">Remove</button></div> : <button type="button" onClick={() => inputRef.current?.click()} className="mt-4 flex h-48 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-indigo-200 bg-indigo-50 text-indigo-700"><span className="text-4xl">📸</span><span className="mt-2 text-sm font-black">Choose a photo</span><span className="mt-1 text-xs">JPEG, PNG, WebP or GIF · max 5 MB</span></button>}
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={chooseFile} className="hidden" />
          <input value={caption} onChange={(event) => setCaption(event.target.value.slice(0, 140))} placeholder="Add a caption (optional)" className="mt-4 w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-400" />
          <div className="mt-1 text-right text-[10px] text-slate-400">{caption.length}/140</div>
          <button type="button" disabled={!file || busy} onClick={() => void publish()} className="mt-3 w-full rounded-xl bg-indigo-600 py-3 text-sm font-black text-white disabled:opacity-50">{busy ? "Publishing..." : "Share story"}</button>
        </div>
      </div>}

      {selectedGroup && selectedStory && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Story viewer">
        <div className="relative flex h-full w-full max-w-lg flex-col overflow-hidden bg-slate-950 sm:h-[min(92vh,850px)] sm:rounded-3xl">
          <div className="absolute inset-x-0 top-0 z-20 p-3">
            <div className="mb-3 flex gap-1">{selectedGroup.stories.map((story, index) => <span key={story.id} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30"><span className={`block h-full ${index < activeStory ? "w-full" : index === activeStory ? "w-1/3" : "w-0"} bg-white`} /></span>)}</div>
            <div className="flex items-center gap-3 text-white"><Avatar student={selectedGroup.author} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-black">{selectedGroup.author.fullName}</p><p className="text-xs text-white/70">{timeLabel(selectedStory.createdAt)} ago</p></div>{isOwnStory && <button type="button" onClick={() => void loadViewers()} className="rounded-full bg-white/15 px-3 py-2 text-xs font-bold">{selectedStory.viewCount} views</button>}<button type="button" onClick={() => { setActiveGroup(null); setShowViewers(false); }} className="rounded-full px-2 text-2xl text-white" aria-label="Close story">×</button></div>
          </div>
          <img src={`/api/stories/media/${selectedStory.id}`} alt={selectedStory.caption || "Student story"} className="h-full w-full object-contain" />
          <button type="button" onClick={movePrevious} className="absolute inset-y-20 left-0 w-1/3" aria-label="Previous story" />
          <button type="button" onClick={moveNext} className="absolute inset-y-20 right-0 w-1/3" aria-label="Next story" />
          {selectedStory.caption && <p className="absolute inset-x-0 bottom-24 z-10 bg-gradient-to-t from-black/80 to-transparent px-5 pb-4 pt-10 text-center text-base font-semibold text-white">{selectedStory.caption}</p>}
          <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-center gap-2 bg-gradient-to-t from-black/90 to-transparent p-4">
            {isOwnStory ? <><button type="button" onClick={() => void loadViewers()} className="rounded-full bg-white/15 px-4 py-2 text-xs font-bold text-white">👀 Viewers ({selectedStory.viewCount})</button><button type="button" disabled={busy} onClick={() => void deleteStory()} className="rounded-full bg-rose-600 px-4 py-2 text-xs font-bold text-white">Delete</button></> : REACTIONS.map((emoji) => <button key={emoji} type="button" disabled={busy} onClick={() => void react(emoji)} className={`rounded-full p-2 text-xl ${selectedStory.myReaction === emoji ? "bg-white/30" : "bg-white/10"}`} aria-label={`React ${emoji}`}>{emoji}</button>)}
          </div>
          {showViewers && <div className="absolute inset-x-0 bottom-0 z-30 max-h-[65%] overflow-y-auto rounded-t-3xl bg-white p-5 text-slate-900"><div className="mb-4 flex items-center justify-between"><h3 className="font-black">Story viewers</h3><button type="button" onClick={() => setShowViewers(false)} className="text-xl">×</button></div>{viewers.length ? viewers.map((item) => <div key={item.viewer.id} className="flex items-center gap-3 border-b border-slate-100 py-3"><Avatar student={item.viewer} /><div className="min-w-0 flex-1"><p className="text-sm font-bold">{item.viewer.fullName}</p><p className="text-xs text-slate-500">{item.viewer.department} · {item.viewer.level}</p></div><span className="text-xs text-slate-400">{timeLabel(item.createdAt)} ago</span></div>) : <p className="py-8 text-center text-sm text-slate-500">No views yet.</p>}</div>}
        </div>
      </div>}
    </>
  );
}
