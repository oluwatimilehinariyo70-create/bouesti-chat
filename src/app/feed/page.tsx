"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import MobileNav from "@/components/MobileNav";
import StoriesBar from "@/components/StoriesBar";

type Student = {
  id: string;
  fullName: string;
  department: string;
  level: string;
  profileImageUrl: string | null;
};

type Comment = {
  id: string;
  content: string;
  createdAt: string;
  author: Student;
};

type Post = {
  id: string;
  content: string;
  type: "POST" | "POLL";
  imageUrl: boolean;
  createdAt: string;
  author: Student;
  comments: Comment[];
  commentCount: number;
  likeCount: number;
  likedByCurrentStudent: boolean;
};

function timeAgo(date: string) {
  const timestamp = new Date(date).getTime();
  if (Number.isNaN(timestamp)) return "Recently";
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return "Just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  return new Date(date).toLocaleDateString([], { day: "numeric", month: "short" });
}

function Avatar({ student, small = false }: { student: Student; small?: boolean }) {
  const size = small ? "h-8 w-8 text-xs" : "h-11 w-11 text-sm";
  return student.profileImageUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={student.profileImageUrl} alt="" className={`${size} shrink-0 rounded-full object-cover`} />
  ) : (
    <div className={`${size} flex shrink-0 items-center justify-center rounded-full bg-indigo-100 font-black text-indigo-700`}>
      {student.fullName.trim().charAt(0).toUpperCase() || "S"}
    </div>
  );
}

function SkeletonPost() {
  return (
    <div className="animate-pulse rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex gap-3"><div className="h-11 w-11 rounded-full bg-slate-200" /><div className="space-y-2"><div className="h-3 w-32 rounded bg-slate-200" /><div className="h-2 w-20 rounded bg-slate-100" /></div></div>
      <div className="mt-5 space-y-2"><div className="h-3 w-full rounded bg-slate-100" /><div className="h-3 w-4/5 rounded bg-slate-100" /></div>
    </div>
  );
}

export default function FeedPage() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [currentStudentId, setCurrentStudentId] = useState("");
  const [content, setContent] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [posting, setPosting] = useState(false);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [commentsOpen, setCommentsOpen] = useState<Record<string, boolean>>({});
  const [commentsLoading, setCommentsLoading] = useState<Record<string, boolean>>({});
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const imageInputRef = useRef<HTMLInputElement>(null);

  const loadPosts = useCallback(async (cursor?: string, append = false) => {
    try {
      const response = await fetch(`/api/feed/posts?limit=10${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { cache: "no-store" });
      const data = await response.json();
      if (response.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (!response.ok) throw new Error(data.message || "Unable to load the feed.");
      setCurrentStudentId(data.currentStudentId ?? "");
      setPosts((previous) => append ? [...previous, ...(data.posts ?? [])] : (data.posts ?? []));
      setNextCursor(data.nextCursor ?? null);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load the feed.");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => { void loadPosts(); }, [loadPosts]);

  useEffect(() => () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  function chooseImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
      setError("Choose a JPEG, PNG, WebP, or GIF image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Images must be 5 MB or smaller.");
      return;
    }
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImage(file);
    setImagePreview(URL.createObjectURL(file));
    setError("");
  }

  function clearImage() {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImage(null);
    setImagePreview(null);
  }

  async function createPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!content.trim() || posting) return;
    setPosting(true);
    setError("");
    setNotice("");
    try {
      const formData = new FormData();
      formData.append("content", content.trim());
      if (image) formData.append("image", image);
      const response = await fetch("/api/feed/posts", { method: "POST", body: formData });
      const data = await response.json();
      if (response.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (!response.ok) throw new Error(data.message || "Unable to publish your post.");
      setContent("");
      clearImage();
      setNotice("Your post is live! 🎉");
      await loadPosts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to publish your post.");
    } finally {
      setPosting(false);
    }
  }

  async function toggleLike(post: Post) {
    if (busyPostId) return;
    const previous = posts;
    const nextLiked = !post.likedByCurrentStudent;
    setPosts((items) => items.map((item) => item.id === post.id ? {
      ...item,
      likedByCurrentStudent: nextLiked,
      likeCount: Math.max(0, item.likeCount + (nextLiked ? 1 : -1)),
    } : item));
    setBusyPostId(post.id);
    try {
      const response = await fetch("/api/feed/likes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId: post.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to update like.");
      setPosts((items) => items.map((item) => item.id === post.id ? { ...item, likedByCurrentStudent: data.liked, likeCount: data.likeCount } : item));
    } catch (err) {
      setPosts(previous);
      setError(err instanceof Error ? err.message : "Unable to update like.");
    } finally {
      setBusyPostId(null);
    }
  }

  async function openComments(post: Post) {
    const open = !commentsOpen[post.id];
    setCommentsOpen((items) => ({ ...items, [post.id]: open }));
    if (!open || post.comments.length >= post.commentCount) return;
    setCommentsLoading((items) => ({ ...items, [post.id]: true }));
    try {
      const response = await fetch(`/api/feed/comments?postId=${encodeURIComponent(post.id)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to load comments.");
      setPosts((items) => items.map((item) => item.id === post.id ? { ...item, comments: data.comments ?? [] } : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load comments.");
    } finally {
      setCommentsLoading((items) => ({ ...items, [post.id]: false }));
    }
  }

  async function addComment(post: Post) {
    const value = (commentInputs[post.id] ?? "").trim();
    if (!value || busyPostId) return;
    setBusyPostId(post.id);
    try {
      const response = await fetch("/api/feed/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId: post.id, content: value }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to add comment.");
      setCommentInputs((items) => ({ ...items, [post.id]: "" }));
      setPosts((items) => items.map((item) => item.id === post.id ? { ...item, comments: [...item.comments, data.comment], commentCount: item.commentCount + 1 } : item));
      setCommentsOpen((items) => ({ ...items, [post.id]: true }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to add comment.");
    } finally {
      setBusyPostId(null);
    }
  }

  async function sharePost(post: Post) {
    const url = `${window.location.origin}/feed?post=${encodeURIComponent(post.id)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${post.author.fullName} on BOUESTI`, text: post.content.slice(0, 120), url });
        setNotice("Post shared successfully.");
      } else {
        await navigator.clipboard.writeText(url);
        setNotice("Post link copied to your clipboard.");
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError("Unable to share this post.");
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f8fc] pb-24 md:pb-8">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 shadow-sm backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/students" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-lg font-black text-white shadow-lg shadow-indigo-200">B</span>
            <span className="hidden sm:block"><span className="block text-sm font-black text-slate-900">BOUESTI CHAT</span><span className="block text-xs text-slate-500">Your campus. Your people.</span></span>
          </Link>
          <nav className="hidden items-center gap-2 md:flex">
            <Link href="/feed" className="rounded-xl bg-indigo-50 px-4 py-2 text-sm font-bold text-indigo-700">🏠 Feed</Link>
            <Link href="/messages" className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">💬 Messages</Link>
            <Link href="/campus-wahala" className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">🔥 Campus Wahala</Link>
            <Link href="/profile" className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">Profile</Link>
          </nav>
          <Link href="/campus-wahala" className="rounded-full bg-violet-100 px-3 py-2 text-xs font-bold text-violet-700 hover:bg-violet-200">🔥 Campus Wahala</Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 px-3 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_280px] lg:py-8">
        <section className="min-w-0 space-y-5">
          <div className="overflow-hidden rounded-[2rem] bg-gradient-to-br from-indigo-700 via-violet-700 to-fuchsia-700 p-6 text-white shadow-xl shadow-indigo-100 sm:p-8">
            <p className="text-xs font-black uppercase tracking-[0.24em] text-indigo-200">BOUESTI community</p>
            <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">What&apos;s happening on campus? ✨</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-indigo-100">Share moments, celebrate your people, and stay in the loop with the BOUESTI community.</p>
          </div>

          {error && <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"><span>{error}</span><button type="button" onClick={() => { setError(""); void loadPosts(); }} className="font-bold underline">Retry</button></div>}
          {notice && <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">{notice}</div>}

          <StoriesBar />

          <form onSubmit={createPost} className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex gap-3"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xl">💭</div><div className="min-w-0 flex-1"><label htmlFor="feed-post" className="mb-2 block text-sm font-black text-slate-900">Share with your campus</label><textarea id="feed-post" value={content} onChange={(event) => setContent(event.target.value)} maxLength={2000} rows={3} placeholder="What&apos;s on your mind?" className="w-full resize-y rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-50" /><div className="mt-1 text-right text-xs text-slate-400">{content.length}/2000</div></div></div>
            {imagePreview && <div className="relative mt-4 overflow-hidden rounded-2xl bg-slate-100"><img src={imagePreview} alt="Selected post" className="max-h-80 w-full object-contain" /><button type="button" onClick={clearImage} className="absolute right-3 top-3 rounded-full bg-slate-900/75 px-3 py-1 text-sm font-bold text-white" aria-label="Remove selected image">× Remove</button></div>}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3"><input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={chooseImage} className="hidden" /><button type="button" onClick={() => imageInputRef.current?.click()} className="rounded-xl px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100">🖼️ Add image</button><button type="submit" disabled={posting || !content.trim()} className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white shadow-lg shadow-indigo-200 hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">{posting ? "Publishing..." : "Publish post"}</button></div>
          </form>

          <div className="flex items-end justify-between gap-3"><div><h2 className="text-xl font-black text-slate-900">Campus updates</h2><p className="mt-1 text-sm text-slate-500">Fresh from your BOUESTI people.</p></div><Link href="/campus-wahala" className="text-xs font-bold text-violet-700 hover:underline">Polls & gist →</Link></div>

          {loading ? <div className="space-y-4"><SkeletonPost /><SkeletonPost /></div> : posts.length === 0 ? <div className="rounded-3xl border border-dashed border-indigo-200 bg-white p-12 text-center"><div className="text-5xl">🌱</div><h2 className="mt-4 text-xl font-black text-slate-900">Be the first to post</h2><p className="mt-2 text-sm text-slate-500">Your campus story belongs here.</p></div> : <div className="space-y-4">
            {posts.map((post) => <article key={post.id} className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md"><div className="p-4 sm:p-5"><div className="flex items-start gap-3"><Avatar student={post.author} /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="font-black text-slate-900">{post.author.fullName}</span>{post.author.id === currentStudentId && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-black text-indigo-700">YOU</span>}<span className="text-xs text-slate-400">· {timeAgo(post.createdAt)}</span></div><p className="mt-1 text-xs text-slate-500">{post.author.department} · {post.author.level}</p></div></div><p className="mt-4 whitespace-pre-wrap break-words text-[15px] leading-7 text-slate-800">{post.content}</p>{post.imageUrl && <img src={`/api/feed/media/${post.id}`} alt="Student post" loading="lazy" className="mt-4 max-h-[30rem] w-full rounded-2xl bg-slate-100 object-contain" />}
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500"><span>{post.likeCount} like{post.likeCount === 1 ? "" : "s"} · {post.commentCount} comment{post.commentCount === 1 ? "" : "s"}</span><button type="button" onClick={() => void sharePost(post)} className="font-bold text-slate-500 hover:text-indigo-700">↗ Share</button></div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3"><button type="button" disabled={busyPostId === post.id} onClick={() => void toggleLike(post)} className={`rounded-xl border px-3 py-2.5 text-sm font-bold transition ${post.likedByCurrentStudent ? "border-rose-200 bg-rose-50 text-rose-600" : "border-slate-200 text-slate-600 hover:border-rose-200 hover:bg-rose-50"}`}>{post.likedByCurrentStudent ? "♥ Liked" : "♡ Like"}</button><button type="button" onClick={() => void openComments(post)} className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-bold text-slate-600 hover:border-indigo-200 hover:bg-indigo-50">💬 Comment</button><button type="button" onClick={() => void sharePost(post)} className="hidden rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-bold text-slate-600 hover:border-indigo-200 hover:bg-indigo-50 sm:block">↗ Share</button></div>
              {commentsOpen[post.id] && <div className="mt-4 border-t border-slate-100 pt-4"><h3 className="mb-3 text-sm font-black text-slate-800">Comments</h3>{commentsLoading[post.id] ? <p className="py-3 text-sm text-slate-400">Loading comments...</p> : post.comments.length === 0 ? <p className="mb-3 text-sm text-slate-400">No comments yet. Start the conversation.</p> : <div className="mb-4 space-y-3">{post.comments.map((comment) => <div key={comment.id} className="flex items-start gap-2"><Avatar student={comment.author} small /><div className="min-w-0 flex-1 rounded-2xl bg-slate-50 px-3 py-2"><div className="flex flex-wrap items-center gap-2"><span className="text-xs font-black text-slate-900">{comment.author.fullName}</span><span className="text-[10px] text-slate-400">{timeAgo(comment.createdAt)}</span></div><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{comment.content}</p></div></div>)}</div>}<form onSubmit={(event) => { event.preventDefault(); void addComment(post); }} className="flex gap-2"><input value={commentInputs[post.id] ?? ""} onChange={(event) => setCommentInputs((items) => ({ ...items, [post.id]: event.target.value }))} maxLength={1000} placeholder="Write a comment..." className="min-w-0 flex-1 rounded-full border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /><button type="submit" disabled={busyPostId === post.id || !(commentInputs[post.id] ?? "").trim()} className="rounded-full bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">Send</button></form></div>}
            </div></article>)}
            {nextCursor && <button type="button" disabled={loadingMore} onClick={() => { setLoadingMore(true); void loadPosts(nextCursor, true); }} className="mx-auto block rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-bold text-indigo-700 shadow-sm hover:bg-indigo-50">{loadingMore ? "Loading..." : "Load more posts"}</button>}
          </div>}
        </section>

        <aside className="hidden space-y-4 lg:block"><div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-xs font-black uppercase tracking-[0.18em] text-indigo-600">Explore BOUESTI</p><div className="mt-4 space-y-2"><Link href="/messages" className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 text-sm font-bold text-slate-700 hover:bg-indigo-50">💬 <span>Message your friends</span></Link><Link href="/campus-wahala" className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 text-sm font-bold text-slate-700 hover:bg-violet-50">🔥 <span>Campus Wahala</span></Link><Link href="/students" className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 text-sm font-bold text-slate-700 hover:bg-cyan-50">👥 <span>Find students</span></Link></div></div><div className="rounded-3xl bg-slate-900 p-5 text-white"><p className="text-2xl">🌍</p><h2 className="mt-3 font-black">Keep it kind.</h2><p className="mt-2 text-sm leading-6 text-slate-300">This is our shared campus corner. Post responsibly and respect fellow students.</p></div></aside>
      </div>
      <MobileNav />
    </main>
  );
}
